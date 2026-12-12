'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');
const { resolveShortcut } = require('./launcher');
const { scanDirectoryNative } = require('./library-scanner');
const { scanArcadeLibrary } = require('./arcade');

const CATEGORIES = [
  {
    key: 'indie',
    name: '独立游戏',
    folder: '独立游戏',
    match: [/独立/i, /indie/i],
    desc: '单机 · 大型 · 独立',
  },
  {
    key: 'flash',
    name: 'Flash游戏',
    folder: 'Flash游戏',
    match: [/flash/i, /闪/i],
    desc: 'SWF · 童年 · 00后',
  },
  {
    key: 'arcade',
    name: '街机游戏',
    folder: '街机游戏',
    match: [/街机/i, /arcade/i],
    desc: '模拟器 · 街机 · 经典',
  },
];

const EXT_KIND = { '.swf': 'swf', '.exe': 'exe', '.lnk': 'lnk' };
const SCAN_CACHE_VERSION = 6;
const SHORTCUT_EXECUTABLE_EXTENSIONS = new Set(['.exe', '.swf']);

function statSafe(p) {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

function listFiles(dir) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    const full = path.join(dir, ent.name);
    const ext = path.extname(ent.name).toLowerCase();
    const kind = EXT_KIND[ext];
    if (!kind) continue;
    const st = statSafe(full);
    if (!st) continue;
    out.push({ name: ent.name, path: full, ext, kind, size: st.size, mtime: st.mtimeMs });
  }
  return out;
}

function scoreName(fileBase, folderName) {
  if (fileBase.toLowerCase() === folderName.toLowerCase()) return 4;
  const a = fileBase.toLowerCase();
  const b = folderName.toLowerCase();
  if (a.startsWith(b) || b.startsWith(a)) return 2;
  return 0;
}

function pickMain(candidates, folderName) {
  return [...candidates].sort((a, b) => {
    const s = scoreName(path.basename(b.name, b.ext), folderName) - scoreName(path.basename(a.name, a.ext), folderName);
    if (s !== 0) return s;
    return b.size - a.size;
  })[0];
}

function resolveCategoryDirs(root) {
  const dirs = {};
  const entries = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory());
  for (const cat of CATEGORIES) {
    const exact = entries.find((e) => e.name === cat.folder);
    const fuzzy = exact || entries.find((e) => cat.match.some((re) => re.test(e.name)));
    if (fuzzy) dirs[cat.key] = path.join(root, fuzzy.name);
  }
  return dirs;
}

function makeGame({
  id,
  cat,
  kind,
  filePath,
  cwd,
  label,
  size,
  folderTags,
  invalidShortcut,
}) {
  return {
    id,
    name: label,
    kind,
    category: cat.key,
    categoryName: cat.name,
    path: filePath,
    cwd,
    size,
    folderTags: folderTags || [],
    rel: id,
    invalidShortcut: invalidShortcut === true,
  };
}

function realDirectoryKey(dir) {
  try {
    return fs.realpathSync(dir).toLowerCase();
  } catch {
    return path.resolve(dir).toLowerCase();
  }
}

function joinTags(...groups) {
  const tags = [];
  for (const group of groups) {
    for (const tag of group || []) {
      if (tag && !tags.includes(tag)) tags.push(tag);
    }
  }
  return tags;
}

function readEntries(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

async function mapLimit(items, limit, run) {
  if (!items.length) return [];
  const results = new Array(items.length);
  let cursor = 0;
  const workers = [];
  const count = Math.min(Math.max(1, limit), items.length);
  for (let i = 0; i < count; i += 1) {
    workers.push(
      (async () => {
        while (true) {
          const index = cursor;
          cursor += 1;
          if (index >= items.length) return;
          results[index] = await run(items[index], index);
        }
      })(),
    );
  }
  await Promise.all(workers);
  return results;
}

async function buildDirectorySnapshot(
  dir,
  onShortcut,
  shortcutCache,
  nextShortcutCache,
  resolveShortcutFn,
  preferNative,
) {
  if (preferNative) {
    try {
      return await scanDirectoryNative(dir);
    } catch {
      // Fall back to the Node traversal with the same native LNK resolver.
    }
  }
  const directoryStat = statSafe(dir);
  if (!directoryStat || !directoryStat.isDirectory()) return null;
  const mapped = await mapLimit(readEntries(dir), 16, async (ent) => {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      const st = statSafe(full);
      if (!st?.isDirectory()) return null;
      return { type: 'directory', name: ent.name, path: full, mtimeMs: st.mtimeMs };
    }
    if (!ent.isFile()) return null;
    const ext = path.extname(ent.name).toLowerCase();
    const kind = EXT_KIND[ext];
    if (!kind) return null;
    const st = statSafe(full);
    if (!st?.isFile()) return null;
    if (kind === 'lnk') {
      onShortcut?.(ent.name);
      const cached = shortcutCache[full];
      let link = null;
      if (
        cached &&
        Number(cached.sourceSize) === st.size &&
        Math.abs(Number(cached.sourceMtimeMs) - st.mtimeMs) <= 0.5
      ) {
        link = cached.link;
      } else {
        link = await resolveShortcutFn(full).catch(() => null);
      }
      if (link) {
        nextShortcutCache[full] = {
          sourceSize: st.size,
          sourceMtimeMs: st.mtimeMs,
          link,
        };
      }
      const targetStat = link && link.target ? statSafe(link.target) : null;
      const targetExt = link && link.target ? path.extname(link.target).toLowerCase() : '';
      const shortcutInvalid =
        !targetStat?.isDirectory() &&
        !(
          targetStat?.isFile() &&
          SHORTCUT_EXECUTABLE_EXTENSIONS.has(targetExt)
        );
      return {
        type: targetStat?.isDirectory() ? 'shortcut-directory' : 'game',
        name: ent.name,
        path: full,
        kind: targetStat?.isFile() && targetExt === '.swf' ? 'swf' : kind,
        shortcutInvalid,
        shortcutTarget: link?.target || null,
        target:
          targetStat?.isDirectory() || (targetStat?.isFile() && targetExt === '.swf')
            ? link.target
            : null,
        size: targetStat?.isFile() && targetExt === '.swf' ? targetStat.size : st.size,
        workingDir: link?.workingDir || null,
        mtimeMs: st.mtimeMs,
      };
    }
    return {
      type: 'game',
      name: ent.name,
      path: full,
      kind,
      size: st.size,
      mtimeMs: st.mtimeMs,
    };
  });
  const entries = mapped.filter(Boolean);
  return { mtimeMs: directoryStat.mtimeMs, entries };
}

function cachedDirectoryIsValid(snapshot) {
  if (!snapshot || !Array.isArray(snapshot.entries)) return false;
  for (const entry of snapshot.entries) {
    if (!entry || !entry.path) return false;
    if (path.extname(entry.path).toLowerCase() !== '.lnk') continue;
    const st = statSafe(entry.path);
    if (!st || Math.abs(st.mtimeMs - entry.mtimeMs) > 0.5) return false;
    if (entry.type === 'shortcut-directory' && !statSafe(entry.target)?.isDirectory()) {
      return false;
    }
    if (entry.type === 'game' && entry.kind === 'swf' && !statSafe(entry.target)?.isFile()) {
      return false;
    }
    const targetStat = statSafe(entry.shortcutTarget);
    const targetExt = path.extname(entry.shortcutTarget || '').toLowerCase();
    const shortcutInvalid =
      !targetStat?.isDirectory() &&
      !(targetStat?.isFile() && SHORTCUT_EXECUTABLE_EXTENSIONS.has(targetExt));
    if (shortcutInvalid !== (entry.shortcutInvalid === true)) return false;
  }
  return true;
}

async function scanLibrary(root, config, onProgress, options = {}) {
  const games = [];
  if (!root || !fs.existsSync(root)) return { games, missing: [], categoryDirs: {} };

  let categoryDirs = {};
  try {
    categoryDirs = resolveCategoryDirs(root);
  } catch {
    categoryDirs = {};
  }

  const cacheRoot = path.resolve(root).toLowerCase();
  const resolveShortcutFn = options.resolveShortcutFn || resolveShortcut;
  const preferNative = !options.resolveShortcutFn;
  const oldCache =
    config.scanCache &&
    config.scanCache.version === SCAN_CACHE_VERSION &&
    config.scanCache.root === cacheRoot
      ? config.scanCache.directories || {}
      : {};
  const oldShortcutCache =
    config.scanCache &&
    config.scanCache.version === SCAN_CACHE_VERSION &&
    config.scanCache.root === cacheRoot
      ? config.scanCache.shortcuts || {}
      : {};
  const nextShortcutCache = {};
  const nextCache = {};
  let cacheChanged = false;
  let reusedDirectories = 0;
  let refreshedDirectories = 0;

  const getSnapshot = async (dir) => {
    const key = realDirectoryKey(dir);
    const currentStat = statSafe(dir);
    if (!currentStat?.isDirectory()) return null;
    const cached = oldCache[key];
    if (
      cached &&
      Math.abs(cached.mtimeMs - currentStat.mtimeMs) <= 0.5 &&
      cachedDirectoryIsValid(cached)
    ) {
      nextCache[key] = cached;
      reusedDirectories += 1;
      return cached;
    }
    const snapshot = await buildDirectorySnapshot(
      dir,
      (name) => {
        onProgress?.({ done: 0, total: 0, message: `正在解析快捷方式 · ${name}` });
      },
      oldShortcutCache,
      nextShortcutCache,
      resolveShortcutFn,
      preferNative,
    );
    if (!snapshot) return null;
    nextCache[key] = snapshot;
    refreshedDirectories += 1;
    cacheChanged = true;
    return snapshot;
  };

  const queue = [];
  let total = 0;
  const roots = CATEGORIES.filter((cat) => cat.key !== 'arcade').map((cat) => {
    const dir = categoryDirs[cat.key];
    return dir && fs.existsSync(dir) ? { cat, dir } : null;
  }).filter(Boolean);
  const rootSnapshots = await Promise.all(
    roots.map(async (root) => ({ ...root, snapshot: await getSnapshot(root.dir) })),
  );
  for (const root of rootSnapshots) {
    if (!root.snapshot) continue;
    queue.push({
      cat: root.cat,
      dir: root.dir,
      snapshot: root.snapshot,
      tags: [],
      relative: [],
    });
    total += root.snapshot.entries.length;
  }

  onProgress?.({
    done: 0,
    total,
    message: total ? `准备扫描 ${total} 个项目…` : '正在检查游戏库…',
  });
  let done = 0;
  let lastYieldAt = performance.now();
  const visited = new Set();
  const enqueueDirectory = async (cat, dir, tags, relative) => {
    const snapshot = await getSnapshot(dir);
    if (!snapshot) return null;
    const next = { cat, dir, snapshot, tags: joinTags(tags), relative };
    queue.push(next);
    total += snapshot.entries.length;
    return next;
  };

  while (queue.length) {
    const source = queue.shift();
    const dirKey = realDirectoryKey(source.dir);
    if (visited.has(dirKey)) {
      done += source.snapshot.entries.length;
      continue;
    }
    visited.add(dirKey);
    for (const ent of source.snapshot.entries) {
      const full = ent.path;
      const ext = path.extname(ent.name).toLowerCase();
      if (ent.type === 'directory') {
        await enqueueDirectory(
          source.cat,
          full,
          joinTags(source.tags, [ent.name]),
          [...source.relative, ent.name],
        );
      } else if (ent.type === 'shortcut-directory') {
        const shortcutName = path.basename(ent.name, ext);
        await enqueueDirectory(
          source.cat,
          ent.target,
          joinTags(source.tags, [shortcutName]),
          [...source.relative, shortcutName],
        );
      } else if (ent.type === 'game') {
        const swfTarget = ent.kind === 'swf' && ent.target ? ent.target : null;
        games.push(
          makeGame({
            id: `${source.cat.key}/${[...source.relative, ent.name].join('/')}`,
            cat: source.cat,
            kind: ent.kind,
            filePath: swfTarget || full,
            cwd: ent.kind === 'swf' && ent.workingDir ? ent.workingDir : source.dir,
            label: path.basename(ent.name, ext),
            size: ent.size,
            folderTags: joinTags(source.tags),
            invalidShortcut: ent.shortcutInvalid === true,
          }),
        );
      }
      done += 1;
      onProgress?.({
        done,
        total,
        message: `正在扫描 ${source.cat.name} · ${ent.name}`,
      });
      if (done % 128 === 0 || performance.now() - lastYieldAt >= 8) {
        await new Promise((resolve) => setImmediate(resolve));
        lastYieldAt = performance.now();
      }
    }
  }

  const arcadeDirectory = categoryDirs.arcade || null;
  const arcade = options.includeArcade === false
    ? {
        exists: !!arcadeDirectory && fs.existsSync(arcadeDirectory),
        directory: arcadeDirectory,
        packages: [],
        summary: {
          total: 0,
          usable: 0,
          problems: 0,
          hidden: 0,
          verifying: 0,
          verificationErrors: 0,
        },
        games: [],
        pending: [],
        cache: null,
        cacheChanged: false,
        loaded: false,
        deferred: true,
      }
    : {
        ...(await scanArcadeLibrary(arcadeDirectory, {
          dataDir: options.dataDir,
          onProgress,
        })),
        loaded: true,
        deferred: false,
      };
  games.push(...arcade.games);

  const strip = (g) => ({
    id: g.id,
    name: g.name,
    kind: g.kind,
    category: g.category,
    categoryName: g.categoryName,
    path: g.path,
    cwd: g.cwd,
    size: g.size,
    folderTags: g.folderTags || [],
    invalidShortcut: g.invalidShortcut === true,
  });
  config.lastScan = games.map(strip);
  config.scanCache = {
    version: SCAN_CACHE_VERSION,
    root: cacheRoot,
    directories: nextCache,
    shortcuts: nextShortcutCache,
  };

  return {
    games,
    missing: [],
    categoryDirs,
    scanCacheChanged: cacheChanged,
    reusedDirectories,
    refreshedDirectories,
    arcade,
    arcadeCacheChanged: arcade.cacheChanged,
  };
}

module.exports = { CATEGORIES, resolveCategoryDirs, scanLibrary };
