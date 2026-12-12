'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { resolveShortcut } = require('./launcher');

const ARCADE_CACHE_VERSION = 2;
const ART_DIRECTORIES = ['snap', 'titles', 'flyers', 'covers'];
const ART_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp']);
const VERIFY_TIMEOUT_MS = 90_000;
const activeArcadeChildren = new Set();

function trackArcadeChild(child) {
  activeArcadeChildren.add(child);
  child.once('close', () => activeArcadeChildren.delete(child));
  return child;
}

function stopArcadeProcesses() {
  for (const child of activeArcadeChildren) {
    try {
      child.kill();
    } catch {
      // The process may already have exited.
    }
  }
  activeArcadeChildren.clear();
}

function statSafe(target) {
  try {
    return fs.statSync(target);
  } catch {
    return null;
  }
}

function readDirSafe(target) {
  try {
    return fs.readdirSync(target, { withFileTypes: true });
  } catch {
    return [];
  }
}

function findChildIgnoreCase(dir, name) {
  const wanted = String(name || '').toLowerCase();
  return readDirSafe(dir).find((entry) => entry.name.toLowerCase() === wanted) || null;
}

function packageFiles(root) {
  const mameEntry =
    findChildIgnoreCase(root, 'mame.exe') ||
    findChildIgnoreCase(root, 'mameui.exe');
  if (!mameEntry || !mameEntry.isFile()) return { ok: false, reason: 'missing-mame' };
  const mameExe = path.join(root, mameEntry.name);
  const romsEntry = findChildIgnoreCase(root, 'roms');
  if (!romsEntry) return { ok: false, reason: 'missing-roms' };
  const romsStat = statSafe(path.join(root, romsEntry.name));
  if (!romsStat?.isDirectory()) return { ok: false, reason: 'missing-roms' };
  return {
    ok: true,
    mameExe,
    romsDir: path.join(root, romsEntry.name),
  };
}

function realPathSafe(target) {
  try {
    return fs.realpathSync(target);
  } catch {
    return path.resolve(target);
  }
}

async function mapLimit(items, limit, run) {
  if (!items.length) return [];
  const results = new Array(items.length);
  let cursor = 0;
  const workers = [];
  const count = Math.min(Math.max(1, limit), items.length);
  for (let index = 0; index < count; index += 1) {
    workers.push(
      (async () => {
        while (true) {
          const current = cursor;
          cursor += 1;
          if (current >= items.length) return;
          results[current] = await run(items[current], current);
        }
      })(),
    );
  }
  await Promise.all(workers);
  return results;
}

function entrySort(a, b) {
  const kindScore = (entry) => (entry.kind === 'directory' ? 0 : 1);
  const kindDelta = kindScore(a) - kindScore(b);
  if (kindDelta) return kindDelta;
  const exactScore = (entry) => {
    const name = entry.entryName.toLowerCase();
    if (name === 'mame') return 0;
    if (name === 'mameui64_plus') return 1;
    return 2;
  };
  const exactA = exactScore(a);
  const exactB = exactScore(b);
  if (exactA !== exactB) return exactA - exactB;
  return a.entryName.localeCompare(b.entryName, undefined, { sensitivity: 'base' });
}

async function discoverArcadePackages(arcadeDir, options = {}) {
  const resolveShortcutFn = options.resolveShortcutFn || resolveShortcut;
  const directory = arcadeDir ? path.resolve(arcadeDir) : null;
  if (!directory || !statSafe(directory)?.isDirectory()) {
    return {
      exists: false,
      directory,
      packages: [],
      issues: [],
      entries: [],
    };
  }

  const entries = readDirSafe(directory);
  const candidates = await mapLimit(entries, 4, async (entry) => {
    const sourcePath = path.join(directory, entry.name);
    const ext = path.extname(entry.name).toLowerCase();
    const directStat = statSafe(sourcePath);
    if (!directStat) {
      return {
        issue: {
          entryName: entry.name,
          sourcePath,
          root: null,
          reason: 'entry-missing',
        },
      };
    }

    let kind = null;
    let root = null;
    if (directStat.isDirectory()) {
      kind = 'directory';
      root = realPathSafe(sourcePath);
    } else if (directStat.isFile() && ext === '.lnk') {
      kind = 'shortcut';
      let link = null;
      try {
        link = await resolveShortcutFn(sourcePath);
      } catch {
        link = null;
      }
      if (link?.target && statSafe(link.target)?.isDirectory()) {
        root = realPathSafe(link.target);
      }
    } else {
      return null;
    }

    const entryName =
      kind === 'shortcut' ? path.basename(entry.name, path.extname(entry.name)) : entry.name;
    if (!root) {
      return {
        issue: {
          entryName,
          sourcePath,
          root: null,
          reason: 'shortcut-unresolved',
        },
      };
    }

    const files = packageFiles(root);
    if (!files.ok) {
      return {
        issue: {
          entryName,
          sourcePath,
          root,
          reason: files.reason,
        },
      };
    }

    return {
      candidate: {
        kind,
        entryName,
        sourcePath,
        root,
        mameExe: files.mameExe,
        romsDir: files.romsDir,
      },
    };
  });

  const groups = new Map();
  const issues = [];
  for (const item of candidates.filter(Boolean)) {
    if (item.issue) {
      issues.push(item.issue);
      continue;
    }
    const key = item.candidate.root.toLowerCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item.candidate);
  }

  const packages = [];
  for (const group of groups.values()) {
    group.sort(entrySort);
    const canonical = group[0];
    packages.push({
      ...canonical,
      duplicateEntries: group.slice(1).map((entry) => entry.entryName),
    });
  }
  packages.sort((a, b) =>
    a.entryName.localeCompare(b.entryName, undefined, { sensitivity: 'base' }),
  );

  return {
    exists: true,
    directory,
    packages,
    issues,
    entries: candidates.filter(Boolean),
  };
}

function cacheFile(dataDir) {
  return path.join(dataDir, 'arcade-cache.json');
}

function emptyCache() {
  return {
    version: ARCADE_CACHE_VERSION,
    metadata: {},
    packageSnapshots: {},
    verifications: {},
  };
}

function loadArcadeCache(dataDir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(cacheFile(dataDir), 'utf8'));
    if (parsed?.version !== ARCADE_CACHE_VERSION) return emptyCache();
    return {
      version: ARCADE_CACHE_VERSION,
      metadata: parsed.metadata && typeof parsed.metadata === 'object' ? parsed.metadata : {},
      packageSnapshots:
        parsed.packageSnapshots && typeof parsed.packageSnapshots === 'object'
          ? parsed.packageSnapshots
          : {},
      verifications:
        parsed.verifications && typeof parsed.verifications === 'object'
          ? parsed.verifications
          : {},
    };
  } catch {
    return emptyCache();
  }
}

function saveArcadeCache(dataDir, cache) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const target = cacheFile(dataDir);
    const temporary = `${target}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(cache), 'utf8');
    fs.renameSync(temporary, target);
    return true;
  } catch {
    return false;
  }
}

function executableSignature(mameExe) {
  const stat = statSafe(mameExe);
  if (!stat?.isFile()) return '';
  return `${stat.size}:${Math.round(stat.mtimeMs)}`;
}

function xmlDecode(text) {
  return String(text || '')
    .replace(/&#x([0-9a-f]+);/gi, (_match, value) =>
      String.fromCodePoint(Number.parseInt(value, 16)),
    )
    .replace(/&#(\d+);/g, (_match, value) => String.fromCodePoint(Number(value)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function attributes(source) {
  const output = {};
  const pattern = /([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g;
  let match;
  while ((match = pattern.exec(source))) output[match[1]] = xmlDecode(match[2]);
  return output;
}

function parseMameListXml(xml) {
  const machines = {};
  const machinePattern = /<machine\b([^>]*)>([\s\S]*?)<\/machine>/gi;
  let match;
  while ((match = machinePattern.exec(String(xml || '')))) {
    const machineAttributes = attributes(match[1]);
    const name = String(machineAttributes.name || '').trim().toLowerCase();
    if (!name) continue;
    const body = match[2];
    const descriptionMatch = body.match(/<description>([\s\S]*?)<\/description>/i);
    const yearMatch = body.match(/<year>([\s\S]*?)<\/year>/i);
    const manufacturerMatch = body.match(/<manufacturer>([\s\S]*?)<\/manufacturer>/i);
    const driverMatch = body.match(/<driver\b([^>]*)\/?>/i);
    const driver = driverMatch ? attributes(driverMatch[1]) : {};
    const inputMatch = body.match(/<input\b([^>]*)>([\s\S]*?)<\/input>/i);
    const input = inputMatch ? attributes(inputMatch[1]) : {};
    const controls = [];
    const controlPattern = /<control\b([^>]*)\/?>/gi;
    let controlMatch;
    while ((controlMatch = controlPattern.exec(inputMatch?.[2] || ''))) {
      const control = attributes(controlMatch[1]);
      controls.push({
        type: String(control.type || '').toLowerCase(),
        player: Number(control.player) || 0,
        buttons: Number(control.buttons) || 0,
        ways: Number(control.ways) || 0,
      });
    }
    machines[name] = {
      name,
      description: xmlDecode(descriptionMatch?.[1] || '').trim() || name,
      year: xmlDecode(yearMatch?.[1] || '').trim(),
      manufacturer: xmlDecode(manufacturerMatch?.[1] || '').trim(),
      isBios: machineAttributes.isbios === 'yes',
      isDevice: machineAttributes.isdevice === 'yes',
      isMechanical: machineAttributes.ismechanical === 'yes',
      runnable: machineAttributes.runnable !== 'no',
      cloneOf: machineAttributes.cloneof || null,
      romOf: machineAttributes.romof || null,
      driverStatus: driver.status || '',
      emulation: driver.emulation || '',
      players: Number(input.players) || 0,
      coins: Number(input.coins) || 0,
      service: input.service === 'yes',
      tilt: input.tilt === 'yes',
      controls,
    };
  }
  return machines;
}

function isPlayableMachine(machine) {
  return Boolean(
    machine &&
      !machine.isBios &&
      !machine.isDevice &&
      !machine.isMechanical &&
      machine.runnable !== false,
  );
}

function runMameListXmlBatch(mameExe, packageRoot, names) {
  return new Promise((resolve) => {
    let child;
    try {
      child = trackArcadeChild(spawn(
        mameExe,
        ['-listxml', ...names, '-noreadconfig', '-nowriteconfig'],
        {
          cwd: packageRoot,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      ));
    } catch (error) {
      resolve({ ok: false, error });
      return;
    }
    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(value);
    };
    const timeout = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // The process may already have exited.
      }
      finish({ ok: false, error: new Error('读取 MAME 元数据超时') });
    }, 120_000);
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => finish({ ok: false, error }));
    child.on('close', (code) => {
      const machines = parseMameListXml(stdout);
      if (!Object.keys(machines).length) {
        finish({
          ok: false,
          error: new Error(stderr.trim() || 'MAME 未返回机器元数据'),
        });
        return;
      }
      finish({ ok: true, machines });
    });
  });
}

async function runMameListXml(mameExe, packageRoot, names) {
  const requested = [...new Set((names || []).map((name) => String(name).toLowerCase()))];
  if (!requested.length) return { ok: true, machines: {} };
  const machines = {};
  let lastError = null;
  for (let index = 0; index < requested.length; index += 80) {
    const batch = requested.slice(index, index + 80);
    const result = await runMameListXmlBatch(mameExe, packageRoot, batch);
    if (result.ok) Object.assign(machines, result.machines);
    else lastError = result.error;
  }
  if (Object.keys(machines).length) return { ok: true, machines };
  return {
    ok: false,
    error: lastError || new Error('MAME 未返回机器元数据'),
  };
}

function listRomSets(romsDir) {
  const output = new Map();
  for (const entry of readDirSafe(romsDir)) {
    if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== '.zip') continue;
    const full = path.join(romsDir, entry.name);
    const stat = statSafe(full);
    if (!stat?.isFile()) continue;
    const romset = path.basename(entry.name, path.extname(entry.name)).toLowerCase();
    output.set(romset, {
      romset,
      path: full,
      size: stat.size,
      mtimeMs: stat.mtimeMs,
    });
  }
  return output;
}

function findLocalArt(packageRoot, romset) {
  const basename = String(romset || '').toLowerCase();
  for (const directory of ART_DIRECTORIES) {
    const dir = path.join(packageRoot, directory);
    for (const entry of readDirSafe(dir)) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!ART_EXTENSIONS.has(ext)) continue;
      if (path.basename(entry.name, ext).toLowerCase() === basename) {
        return path.join(dir, entry.name);
      }
    }
  }
  return null;
}

function indexLocalArt(packageRoot) {
  const output = new Map();
  for (const directory of ART_DIRECTORIES) {
    const dir = path.join(packageRoot, directory);
    for (const entry of readDirSafe(dir)) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!ART_EXTENSIONS.has(ext)) continue;
      const romset = path.basename(entry.name, ext).toLowerCase();
      if (!output.has(romset)) output.set(romset, path.join(dir, entry.name));
    }
  }
  return output;
}

function verificationKey(signature, game) {
  return crypto
    .createHash('sha1')
    .update(`${signature}|${game.romset}|${game.size}|${Math.round(game.mtimeMs)}`)
    .digest('hex')
    .slice(0, 24);
}

function packageDisplay(entry) {
  return {
    entryName: entry.entryName,
    host: entry.host,
    sourcePath: entry.sourcePath,
    root: entry.root,
    state: entry.state,
    reason: entry.reason || null,
    gameCount: entry.gameCount || 0,
    hiddenCount: entry.hiddenCount || 0,
  };
}

async function scanArcadeLibrary(arcadeDir, options = {}) {
  const dataDir = options.dataDir;
  const cache = options.cache || (dataDir ? loadArcadeCache(dataDir) : emptyCache());
  const discovery = await discoverArcadePackages(
    arcadeDir,
    options.resolveShortcutFn ? { resolveShortcutFn: options.resolveShortcutFn } : {},
  );
  const games = [];
  const pending = [];
  const packageStatuses = discovery.issues.map((issue) => ({
    entryName: issue.entryName,
    sourcePath: issue.sourcePath,
    root: issue.root,
    state: 'invalid',
    reason: issue.reason,
    gameCount: 0,
    hiddenCount: 0,
  }));

  let processed = 0;
  const report = (entryName) => {
    processed += 1;
    options.onProgress?.({
      done: processed,
      total: discovery.packages.length + discovery.issues.length,
      message: `正在读取 MAME 包 · ${entryName}`,
    });
  };

  const packageResults = await mapLimit(discovery.packages, 2, async (packageInfo) => {
    const signature = executableSignature(packageInfo.mameExe);
    const cachedMachines = cache.metadata[signature]?.machines || {};
    const romSets = listRomSets(packageInfo.romsDir);
    const requestedMachines = [...romSets.keys()];
    const missingMachines = requestedMachines.filter((name) => !cachedMachines[name]);
    let machines = { ...cachedMachines };
    let state = 'ok';
    let reason = null;

    if (missingMachines.length) {
      const metadata = await runMameListXml(
        packageInfo.mameExe,
        packageInfo.root,
        missingMachines,
      );
      if (metadata.ok) {
        Object.assign(machines, metadata.machines);
        cache.metadata[signature] = {
          signature,
          savedAt: new Date().toISOString(),
          machines,
        };
      } else if (
        !Object.keys(machines).length &&
        cache.packageSnapshots[packageInfo.entryName]?.machines
      ) {
        machines = cache.packageSnapshots[packageInfo.entryName].machines;
        state = 'stale';
        reason = 'metadata-error';
      } else if (Object.keys(machines).length) {
        state = 'stale';
        reason = 'metadata-error';
      } else {
        report(packageInfo.entryName);
        return {
          status: {
            entryName: packageInfo.entryName,
            sourcePath: packageInfo.sourcePath,
            root: packageInfo.root,
            state: 'invalid',
            reason: 'metadata-error',
            gameCount: 0,
            hiddenCount: 0,
          },
          games: [],
          pending: [],
        };
      }
    }

    const packageMachines = {};
    for (const name of requestedMachines) {
      if (machines[name]) packageMachines[name] = machines[name];
    }
    if (state === 'ok' && Object.keys(packageMachines).length) {
      cache.packageSnapshots[packageInfo.entryName] = {
        signature,
        savedAt: new Date().toISOString(),
        machines: packageMachines,
      };
    }

    const localArt = indexLocalArt(packageInfo.root);
    const packageGames = [];
    const packagePending = [];
    let hiddenCount = 0;
    for (const [romset, rom] of romSets) {
      const machine = packageMachines[romset];
      if (!isPlayableMachine(machine)) continue;
      const baseGame = {
        id: `arcade/${packageInfo.entryName}/${romset}`,
        name: machine.description || romset,
        kind: 'mame',
        category: 'arcade',
        categoryName: '街机游戏',
        path: rom.path,
        cwd: packageInfo.root,
        size: rom.size,
        mtimeMs: rom.mtimeMs,
        folderTags: [],
        rel: `arcade/${packageInfo.entryName}/${romset}`,
        romset,
        packageEntryName: packageInfo.entryName,
        packageRoot: packageInfo.root,
        mameExe: packageInfo.mameExe,
        year: machine.year || '',
        manufacturer: machine.manufacturer || '',
        cloneOf: machine.cloneOf || null,
        driverStatus: machine.driverStatus || '',
        emulation: machine.emulation || '',
        players: machine.players || 0,
        coins: machine.coins || 0,
        service: machine.service === true,
        controls: Array.isArray(machine.controls) ? machine.controls : [],
        driverSourceFile: machine.sourceFile || '',
        artPath: localArt.get(romset) || null,
      };
      const key = verificationKey(signature, baseGame);
      const verified = cache.verifications[key];
      baseGame.verificationKey = key;
      if (verified?.ok === true) {
        baseGame.verification = 'verified';
      } else if (verified?.ok === false) {
        hiddenCount += 1;
        continue;
      } else {
        baseGame.verification = 'pending';
        packagePending.push({
          key,
          signature,
          entryName: packageInfo.entryName,
          packageRoot: packageInfo.root,
          mameExe: packageInfo.mameExe,
          romset,
          gameId: baseGame.id,
        });
      }
      packageGames.push(baseGame);
    }

    report(packageInfo.entryName);
    return {
      status: {
        entryName: packageInfo.entryName,
        sourcePath: packageInfo.sourcePath,
        root: packageInfo.root,
        state,
        reason,
        gameCount: packageGames.length,
        hiddenCount,
      },
      games: packageGames,
      pending: packagePending,
    };
  });

  for (const result of packageResults) {
    packageStatuses.push(result.status);
    games.push(...result.games);
    pending.push(...result.pending);
  }
  games.sort((a, b) => {
    const byName = a.name.localeCompare(b.name, 'zh-Hans-CN');
    if (byName) return byName;
    const byPackage = a.packageEntryName.localeCompare(b.packageEntryName);
    if (byPackage) return byPackage;
    return a.romset.localeCompare(b.romset);
  });

  const validStates = new Set(['ok', 'stale']);
  const usablePackages = packageStatuses.filter((item) => validStates.has(item.state)).length;
  const result = {
    exists: discovery.exists,
    directory: discovery.directory,
    packages: packageStatuses.map(packageDisplay),
    summary: {
      total: packageStatuses.length,
      usable: usablePackages,
      problems: packageStatuses.length - usablePackages,
      hidden: packageStatuses.reduce((sum, item) => sum + (item.hiddenCount || 0), 0),
      verifying: pending.length,
    },
    games,
    pending,
    cache,
    cacheChanged: Boolean(dataDir && discovery.packages.length),
  };
  return result;
}

function parseVerificationOutput(output, exitCode) {
  const text = String(output || '');
  if (/\b(?:is|are) (?:good|best available)\b/i.test(text)) return true;
  if (
    /\b(?:is|are) (?:bad|not found)\b/i.test(text) ||
    /\b(?:missing|incorrect|invalid|no good dump|required rom|not found)\b/i.test(text)
  ) {
    return false;
  }
  return exitCode === 0 ? null : false;
}

function verifyArcadeRom(mameExe, packageRoot, romset) {
  return new Promise((resolve) => {
    let child;
    try {
      child = trackArcadeChild(spawn(
        mameExe,
        ['-verifyroms', romset, '-noreadconfig', '-nowriteconfig'],
        {
          cwd: packageRoot,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      ));
    } catch (error) {
      resolve({ ok: null, output: '', error });
      return;
    }
    let output = '';
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve({ ...value, output });
    };
    const timeout = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // The process may already have exited.
      }
      finish({ ok: null, error: new Error('ROM 校验超时') });
    }, VERIFY_TIMEOUT_MS);
    child.stdout.on('data', (chunk) => {
      output += chunk.toString('utf8');
      const parsed = parseVerificationOutput(output, null);
      if (parsed !== null) {
        try {
          child.kill();
        } catch {
          // The process may already have exited.
        }
        finish({ ok: parsed });
      }
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString('utf8');
      const parsed = parseVerificationOutput(output, null);
      if (parsed !== null) {
        try {
          child.kill();
        } catch {
          // The process may already have exited.
        }
        finish({ ok: parsed });
      }
    });
    child.on('error', (error) => finish({ ok: null, error }));
    child.on('close', (code) => {
      finish({ ok: parseVerificationOutput(output, code) });
    });
  });
}

function recordVerification(cache, key, signature, result) {
  if (result.ok !== true && result.ok !== false) return;
  cache.verifications[key] = {
    ok: result.ok,
    signature,
    checkedAt: new Date().toISOString(),
  };
}

module.exports = {
  ARCADE_CACHE_VERSION,
  discoverArcadePackages,
  executableSignature,
  findLocalArt,
  isPlayableMachine,
  listRomSets,
  loadArcadeCache,
  parseMameListXml,
  parseVerificationOutput,
  recordVerification,
  saveArcadeCache,
  scanArcadeLibrary,
  stopArcadeProcesses,
  verifyArcadeRom,
};
