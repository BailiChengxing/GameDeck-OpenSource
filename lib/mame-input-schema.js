'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const {
  MAME_INPUT_SCHEMA_FORMAT,
  MAME_INPUT_SCHEMA_VERSION,
  buildFallbackSchema,
  fieldFingerprint,
  schemaFields,
} = require('./mame-input-profiles');

const SCHEMA_CACHE_VERSION = 1;
const PROBE_TIMEOUT_MS = 12000;
const activeProbeChildren = new Set();

function emptySchemaCache() {
  return {
    version: SCHEMA_CACHE_VERSION,
    schemas: {},
  };
}

function cacheFile(dataDir) {
  return path.join(dataDir, 'mame-input-schemas.json');
}

function loadSchemaCache(dataDir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(cacheFile(dataDir), 'utf8'));
    if (parsed?.version !== SCHEMA_CACHE_VERSION || !parsed.schemas || typeof parsed.schemas !== 'object') {
      return emptySchemaCache();
    }
    return {
      version: SCHEMA_CACHE_VERSION,
      schemas: parsed.schemas,
    };
  } catch {
    return emptySchemaCache();
  }
}

function saveSchemaCache(dataDir, cache) {
  fs.mkdirSync(dataDir, { recursive: true });
  const target = cacheFile(dataDir);
  const temporary = `${target}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(temporary, JSON.stringify(cache, null, 2), 'utf8');
    fs.renameSync(temporary, target);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function executableSignature(mameExe) {
  try {
    const resolved = path.resolve(mameExe);
    const stat = fs.statSync(resolved);
    return crypto
      .createHash('sha256')
      .update(`${resolved}\n${stat.size}\n${stat.mtimeMs}`)
      .digest('hex')
      .slice(0, 24);
  } catch {
    return '';
  }
}

function schemaCacheKey(mameExe, romset, game = null) {
  const signature = executableSignature(mameExe);
  if (!signature) return '';
  const metadata = crypto
    .createHash('sha256')
    .update(JSON.stringify({
      players: Number(game?.players) || 0,
      coins: Number(game?.coins) || 0,
      service: game?.service === true,
      controls: Array.isArray(game?.controls) ? game.controls : [],
    }))
    .digest('hex')
    .slice(0, 12);
  return `${signature}:${String(romset || '').toLowerCase()}:${metadata}`;
}

function copyProbePlugin(runtimeDir) {
  const source = path.join(__dirname, 'mame-probe', 'gamedeckio');
  const root = runtimeDir;
  const target = path.join(root, 'gamedeckio');
  fs.mkdirSync(target, { recursive: true });
  for (const name of ['init.lua', 'plugin.json']) {
    fs.copyFileSync(path.join(source, name), path.join(target, name));
  }
  return root;
}

function stopProbeProcesses() {
  for (const child of activeProbeChildren) {
    try {
      child.kill();
    } catch {
      // The probe may have already exited.
    }
  }
  activeProbeChildren.clear();
}

function probeRuntimeSupported(mameExe) {
  return !/^mameui(?:64)?(?:plus)?\.exe$/i.test(path.basename(String(mameExe || '')));
}

function validateSchema(payload, expectedRomset) {
  if (
    !payload ||
    payload.format !== MAME_INPUT_SCHEMA_FORMAT ||
    payload.version !== MAME_INPUT_SCHEMA_VERSION ||
    String(payload.romset || '').toLowerCase() !== String(expectedRomset || '').toLowerCase() ||
    !Array.isArray(payload.ports)
  ) {
    return null;
  }
  const fields = schemaFields(payload);
  if (!fields.length) return null;
  return {
    ...payload,
    source: payload.source || 'runtime',
    fields,
    fieldFingerprint: fieldFingerprint(fields),
    cachedAt: new Date().toISOString(),
  };
}

function runMameInputProbe(options) {
  const {
    mameExe,
    packageRoot,
    romset,
    runtimeDir,
    timeoutMs = PROBE_TIMEOUT_MS,
  } = options;
  if (!probeRuntimeSupported(mameExe)) {
    return Promise.resolve({ ok: false, reason: 'runtime-probe-unsupported' });
  }
  return new Promise((resolve) => {
    let settled = false;
    let child;
    let outputPath;
    let timer = null;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };
    try {
      const pluginRoot = copyProbePlugin(runtimeDir);
      outputPath = path.join(
        runtimeDir,
        `mame-input-probe-${process.pid}-${Date.now()}.json`,
      );
      child = spawn(
        mameExe,
        [
          String(romset),
          '-skip_gameinfo',
          '-skip_disclaimer',
          '-skip_warning',
          '-nowindow',
          '-video',
          'none',
          '-sound',
          'none',
          '-seconds_to_run',
          '3',
          '-pluginspath',
          pluginRoot,
          '-plugin',
          'gamedeckio',
        ],
        {
          cwd: packageRoot,
          windowsHide: true,
          stdio: ['ignore', 'ignore', 'ignore'],
          env: {
            ...process.env,
            GAMEDECK_IOPORT_OUTPUT: outputPath,
          },
        },
      );
      activeProbeChildren.add(child);
    } catch (error) {
      finish({ ok: false, reason: 'probe-launch-failed', message: error.message });
      return;
    }
    timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // Ignore a process that exited while the timeout fired.
      }
      finish({ ok: false, reason: 'probe-timeout' });
    }, timeoutMs);
    child.once('error', (error) => {
      activeProbeChildren.delete(child);
      finish({ ok: false, reason: 'probe-launch-failed', message: error.message });
    });
    child.once('exit', () => {
      activeProbeChildren.delete(child);
      try {
        const payload = JSON.parse(fs.readFileSync(outputPath, 'utf8'));
        const schema = validateSchema(payload, romset);
        if (!schema) {
          finish({
            ok: false,
            reason: payload?.error ? 'probe-error' : 'probe-invalid-output',
            message: payload?.error || '',
          });
          return;
        }
        finish({ ok: true, schema });
      } catch {
        finish({ ok: false, reason: 'probe-no-output' });
      } finally {
        try {
          fs.rmSync(outputPath, { force: true });
        } catch {
          // The cache can still be written without deleting this diagnostic file.
        }
      }
    });
  });
}

async function resolveMameInputSchema(options) {
  const {
    game,
    dataDir,
    cacheDir = dataDir,
    runtimeDir = path.join(dataDir, 'mame-probe-runtime'),
    force = false,
  } = options;
  if (!game?.romset || !game?.mameExe) throw new Error('街机游戏缺少 MAME 输入信息');
  const key = schemaCacheKey(game.mameExe, game.romset, game);
  const cache = loadSchemaCache(cacheDir);
  if (!force && key && cache.schemas[key]?.fields?.length) {
    return { schema: cache.schemas[key], cache, cacheChanged: false, key };
  }
  const probe = await runMameInputProbe({
    mameExe: game.mameExe,
    packageRoot: game.cwd,
    romset: game.romset,
    runtimeDir,
  });
  const schema = probe.ok
    ? probe.schema
    : {
        ...buildFallbackSchema(game),
        probeFailure: probe.reason,
      };
  schema.fields = schemaFields(schema);
  schema.fieldFingerprint = fieldFingerprint(schema.fields);
  schema.cachedAt = new Date().toISOString();
  if (key) cache.schemas[key] = schema;
  if (key) saveSchemaCache(cacheDir, cache);
  return {
    schema,
    cache,
    cacheChanged: Boolean(key),
    key,
    probeFailure: probe.ok ? null : probe.reason,
  };
}

module.exports = {
  PROBE_TIMEOUT_MS,
  SCHEMA_CACHE_VERSION,
  emptySchemaCache,
  executableSignature,
  loadSchemaCache,
  probeRuntimeSupported,
  resolveMameInputSchema,
  runMameInputProbe,
  saveSchemaCache,
  schemaCacheKey,
  stopProbeProcesses,
  validateSchema,
};
