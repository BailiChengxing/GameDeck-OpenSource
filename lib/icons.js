'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { app } = require('electron');
const { resolveShortcut } = require('./launcher');
const { extractWindowsIcon } = require('./windows-icon');

const ICON_CACHE_VERSION = 6;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function hashId(id) {
  return crypto.createHash('sha1').update(id).digest('hex').slice(0, 20);
}

function iconFile(game, dataDir) {
  return path.join(dataDir, 'icons', `icon-v${ICON_CACHE_VERSION}-${hashId(game.id)}.png`);
}

function iconMetaFile(game, dataDir) {
  return path.join(
    dataDir,
    'icons',
    `icon-v${ICON_CACHE_VERSION}-${hashId(game.id)}.json`,
  );
}

function loadCachedIconFile(game, dataDir) {
  if (game.kind === 'swf') return null;
  const file = iconFile(game, dataDir);
  try {
    if (!fs.existsSync(file)) return null;
    const metadata = JSON.parse(fs.readFileSync(iconMetaFile(game, dataDir), 'utf8'));
    if (
      metadata.version !== ICON_CACHE_VERSION ||
      typeof metadata.sourcePath !== 'string' ||
      !Number.isFinite(metadata.sourceSize) ||
      !Number.isFinite(metadata.sourceMtimeMs)
    ) {
      return null;
    }
    const source = fs.statSync(metadata.sourcePath);
    if (
      source.size !== metadata.sourceSize ||
      Math.abs(source.mtimeMs - metadata.sourceMtimeMs) > 1
    ) {
      return null;
    }
    const header = Buffer.alloc(PNG_SIGNATURE.length);
    const descriptor = fs.openSync(file, 'r');
    let read = 0;
    try {
      read = fs.readSync(descriptor, header, 0, header.length, 0);
    } finally {
      fs.closeSync(descriptor);
    }
    if (read < PNG_SIGNATURE.length || !header.equals(PNG_SIGNATURE)) {
      return null;
    }
    return file;
  } catch {
    return null;
  }
}

function loadCachedIcon(game, dataDir) {
  const file = loadCachedIconFile(game, dataDir);
  if (!file) return null;
  try {
    return `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
  } catch {
    return null;
  }
}

function saveIconCache(game, dataDir, png, sourcePath, extractor) {
  const dir = path.join(dataDir, 'icons');
  const file = iconFile(game, dataDir);
  const metaFile = iconMetaFile(game, dataDir);
  const source = fs.statSync(sourcePath);
  fs.mkdirSync(dir, { recursive: true });
  fs.rmSync(file, { force: true });
  fs.writeFileSync(file, png);
  fs.writeFileSync(
    metaFile,
    JSON.stringify(
      {
        version: ICON_CACHE_VERSION,
        sourcePath,
        sourceSize: source.size,
        sourceMtimeMs: source.mtimeMs,
        extractor,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    'utf8',
  );
  fs.rmSync(path.join(dir, `icon-v2-${hashId(game.id)}.png`), { force: true });
  fs.rmSync(path.join(dir, `icon-v3-${hashId(game.id)}.png`), { force: true });
  fs.rmSync(path.join(dir, `icon-v3-${hashId(game.id)}.json`), { force: true });
  fs.rmSync(path.join(dir, `icon-v4-${hashId(game.id)}.png`), { force: true });
  fs.rmSync(path.join(dir, `icon-v4-${hashId(game.id)}.json`), { force: true });
  fs.rmSync(path.join(dir, `icon-v5-${hashId(game.id)}.png`), { force: true });
  fs.rmSync(path.join(dir, `icon-v5-${hashId(game.id)}.json`), { force: true });
  return file;
}

async function ensureIconFile(game, dataDir) {
  if (game.kind === 'swf') return null;
  const dir = path.join(dataDir, 'icons');
  const cached = loadCachedIconFile(game, dataDir);
  if (cached) return cached;

  let iconSource = game.path;
  if (game.kind === 'lnk') {
    try {
      const link = await resolveShortcut(game.path);
      if (link && link.target && fs.existsSync(link.target)) {
        iconSource = link.target;
      }
    } catch {
      // fall back to the shortcut itself
    }
  }

  try {
    fs.mkdirSync(dir, { recursive: true });
    const candidates = [...new Set([iconSource, game.path])].filter(Boolean);
    for (const candidate of candidates) {
      if (!fs.existsSync(candidate)) continue;
      const temporary = path.join(
        dir,
        `icon-v${ICON_CACHE_VERSION}-${hashId(game.id)}-${crypto.randomUUID()}.png`,
      );
      try {
        await extractWindowsIcon(candidate, temporary, 256);
        const png = fs.readFileSync(temporary);
        if (!png.subarray(0, 8).equals(PNG_SIGNATURE)) continue;
        return saveIconCache(game, dataDir, png, candidate, 'windows-shell-csharp');
      } catch {
        // Try the shortcut or Electron shell fallback below.
      } finally {
        fs.rmSync(temporary, { force: true });
      }
    }

    let fallbackSource = null;
    let img = null;
    for (const candidate of candidates) {
      try {
        const next = await app.getFileIcon(candidate, { size: 'large' });
        if (next && !next.isEmpty()) {
          img = next;
          fallbackSource = candidate;
          break;
        }
      } catch {
        // Try the next candidate.
      }
    }
    if (!img || !fallbackSource) return null;
    const png = img.toPNG();
    return saveIconCache(game, dataDir, png, fallbackSource, 'electron-shell');
  } catch {
    return null;
  }
}

async function ensureIcon(game, dataDir) {
  const file = await ensureIconFile(game, dataDir);
  if (!file) return null;
  try {
    return `data:image/png;base64,${fs.readFileSync(file).toString('base64')}`;
  } catch {
    return null;
  }
}

function imageFileToDataUrl(file) {
  try {
    if (!file || !fs.existsSync(file)) return null;
    const ext = path.extname(file).toLowerCase().replace('.', '') || 'png';
    const mime = ext === 'jpg' ? 'jpeg' : ext;
    return `data:image/${mime};base64,${fs.readFileSync(file).toString('base64')}`;
  } catch {
    return null;
  }
}

module.exports = {
  ensureIcon,
  ensureIconFile,
  iconFile,
  iconMetaFile,
  loadCachedIcon,
  loadCachedIconFile,
  imageFileToDataUrl,
  hashId,
};
