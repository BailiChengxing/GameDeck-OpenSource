'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { CATEGORIES, resolveCategoryDirs } = require('./scanner');

const IMPORTABLE_CATEGORIES = new Set(['indie', 'flash']);
const ALLOWED_EXTENSIONS = {
  indie: new Set(['.exe', '.lnk']),
  flash: new Set(['.swf', '.exe', '.lnk']),
};
const MAX_DROP_FILES = 200;

function statFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    return stat.isFile() ? stat : null;
  } catch {
    return null;
  }
}

function shortcutTargetKind(targetPath) {
  try {
    const stat = fs.statSync(targetPath);
    if (stat.isDirectory()) return 'directory';
    if (!stat.isFile()) return null;
    return path.extname(targetPath).toLowerCase();
  } catch {
    return null;
  }
}

function sameDirectory(a, b) {
  try {
    return fs.realpathSync(a).toLowerCase() === fs.realpathSync(b).toLowerCase();
  } catch {
    return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  }
}

function uniqueDestination(directory, fileName) {
  const ext = path.extname(fileName);
  const base = path.basename(fileName, ext);
  let candidate = path.join(directory, fileName);
  let suffix = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${base} (${suffix})${ext}`);
    suffix += 1;
  }
  return candidate;
}

function resolveImportDirectory(root, categoryKey) {
  if (!IMPORTABLE_CATEGORIES.has(categoryKey)) {
    throw new Error('这个页面不支持拖拽添加游戏');
  }
  const resolvedRoot = path.resolve(String(root || ''));
  const rootStat = fs.statSync(resolvedRoot);
  if (!rootStat.isDirectory()) throw new Error('游戏库目录不可用');

  const existing = resolveCategoryDirs(resolvedRoot)[categoryKey];
  if (existing) return existing;

  const category = CATEGORIES.find((item) => item.key === categoryKey);
  const directory = path.join(resolvedRoot, category.folder);
  fs.mkdirSync(directory, { recursive: true });
  return directory;
}

async function importDroppedGames({
  root,
  categoryKey,
  sourcePaths,
  writeShortcut,
  resolveShortcut,
}) {
  const directory = resolveImportDirectory(root, categoryKey);
  const allowed = ALLOWED_EXTENSIONS[categoryKey];
  const added = [];
  const skipped = [];
  const seen = new Set();

  for (const rawPath of Array.isArray(sourcePaths) ? sourcePaths : []) {
    if (added.length + skipped.length >= MAX_DROP_FILES) {
      skipped.push({ source: '', reason: `一次最多添加 ${MAX_DROP_FILES} 个文件` });
      break;
    }
    const source = typeof rawPath === 'string' ? path.resolve(rawPath) : '';
    const sourceKey = source.toLowerCase();
    if (!source || !path.isAbsolute(rawPath) || !statFile(source) || seen.has(sourceKey)) {
      continue;
    }
    seen.add(sourceKey);

    const ext = path.extname(source).toLowerCase();
    if (!allowed.has(ext)) {
      skipped.push({
        source,
        reason: '该页面不支持这个文件类型',
      });
      continue;
    }
    if (sameDirectory(path.dirname(source), directory)) {
      skipped.push({ source, reason: '文件已经位于这个分类目录' });
      continue;
    }

    try {
      if (ext === '.lnk') {
        if (typeof resolveShortcut !== 'function') {
          throw new Error('快捷方式无法解析');
        }
        const link = await resolveShortcut(source);
        const targetKind = shortcutTargetKind(link?.target);
        if (!targetKind) throw new Error('快捷方式目标不存在');
        const validTarget =
          targetKind === 'directory' ||
          (categoryKey === 'flash'
            ? targetKind === '.swf' || targetKind === '.exe'
            : targetKind === '.exe');
        if (!validTarget) throw new Error('快捷方式目标类型不支持');
        const destination = uniqueDestination(directory, path.basename(source));
        fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
        added.push({ source, destination, type: 'shortcut' });
        continue;
      }

      if (typeof writeShortcut !== 'function') {
        throw new Error('无法创建快捷方式');
      }
      const destination = uniqueDestination(
        directory,
        `${path.basename(source, ext)}.lnk`,
      );
      const created = await writeShortcut(destination, {
        target: source,
        cwd: path.dirname(source),
        description: path.basename(source, ext),
      });
      if (created === false) throw new Error('创建快捷方式失败');
      added.push({ source, destination, type: ext.slice(1) });
    } catch (error) {
      skipped.push({
        source,
        reason: error?.message || '添加失败',
      });
    }
  }

  return {
    category: categoryKey,
    directory,
    added,
    skipped,
  };
}

module.exports = {
  ALLOWED_EXTENSIONS,
  IMPORTABLE_CATEGORIES,
  MAX_DROP_FILES,
  importDroppedGames,
  resolveImportDirectory,
};
