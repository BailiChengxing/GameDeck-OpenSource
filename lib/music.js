'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MUSIC_EXTENSIONS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.m4a', '.aac', '.opus']);
const collator = new Intl.Collator('zh-Hans-CN', { numeric: true, sensitivity: 'base' });

function findMusicDirectory(libraryRoot) {
  if (!libraryRoot) return null;
  try {
    const entries = fs.readdirSync(libraryRoot, { withFileTypes: true });
    const music = entries.find(
      (entry) => entry.isDirectory() && entry.name.toLowerCase() === 'music',
    );
    return music ? path.join(libraryRoot, music.name) : null;
  } catch {
    return null;
  }
}

function ensureMusicDirectory(libraryRoot) {
  if (!libraryRoot) throw new Error('请先设置游戏库');
  const stat = fs.statSync(libraryRoot, { throwIfNoEntry: false });
  if (!stat?.isDirectory()) throw new Error('游戏库文件夹不存在');
  const existing = findMusicDirectory(libraryRoot);
  if (existing) return { path: existing, created: false };
  const target = path.join(libraryRoot, 'music');
  fs.mkdirSync(target, { recursive: true });
  return { path: target, created: true };
}

async function walkMusic(root, dir, seen, output) {
  let realDir;
  try {
    realDir = await fs.promises.realpath(dir);
  } catch {
    return;
  }
  if (seen.has(realDir)) return;
  seen.add(realDir);

  let entries;
  try {
    entries = await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }

  entries.sort((a, b) => collator.compare(a.name, b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walkMusic(root, full, seen, output);
      continue;
    }
    if (!entry.isFile() || !MUSIC_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      continue;
    }
    let stat;
    try {
      stat = await fs.promises.stat(full);
    } catch {
      continue;
    }
    output.push({
      path: full,
      name: path.basename(entry.name, path.extname(entry.name)),
      fileName: entry.name,
      relative: path.relative(root, full).split(path.sep).join('/'),
      size: stat.size,
      mtimeMs: stat.mtimeMs,
    });
  }
}

async function scanMusic(libraryRoot) {
  const root = findMusicDirectory(libraryRoot);
  if (!root) {
    return {
      root: null,
      folderFound: false,
      tracks: [],
    };
  }

  const tracks = [];
  await walkMusic(root, root, new Set(), tracks);
  tracks.sort((a, b) => collator.compare(a.relative, b.relative));
  return {
    root,
    folderFound: true,
    tracks,
  };
}

function mediaTypeFor(filePath) {
  return (
    {
      '.mp3': 'audio/mpeg',
      '.flac': 'audio/flac',
      '.wav': 'audio/wav',
      '.ogg': 'audio/ogg',
      '.m4a': 'audio/mp4',
      '.aac': 'audio/aac',
      '.opus': 'audio/ogg',
    }[path.extname(filePath).toLowerCase()] || 'application/octet-stream'
  );
}

module.exports = {
  MUSIC_EXTENSIONS,
  ensureMusicDirectory,
  findMusicDirectory,
  mediaTypeFor,
  scanMusic,
};
