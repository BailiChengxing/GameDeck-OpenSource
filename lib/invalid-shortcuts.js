'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { resolveShortcut: resolveShortcutDefault } = require('./launcher');

const DELETABLE_CATEGORIES = new Set(['indie', 'flash']);
const VALID_TARGET_EXTENSIONS = new Set(['.exe', '.swf']);

function statSafe(target, statSync) {
  try {
    return statSync(target);
  } catch {
    return null;
  }
}

function isPathInside(parent, child) {
  if (!parent || !child) return false;
  const relative = path.relative(path.resolve(parent), path.resolve(child));
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

async function inspectInvalidShortcut(
  game,
  {
    resolveShortcut = resolveShortcutDefault,
    statSync = fs.statSync,
    lstatSync = fs.lstatSync,
  } = {},
) {
  const shortcutPath =
    game && typeof game.path === 'string' ? path.resolve(game.path) : '';
  const eligible =
    !!game &&
    DELETABLE_CATEGORIES.has(game.category) &&
    game.kind === 'lnk' &&
    path.extname(shortcutPath).toLowerCase() === '.lnk';

  if (!eligible) {
    return {
      eligible: false,
      invalid: false,
      shortcutPath,
      target: null,
      reason: '不是可删除的独立游戏或 Flash 快捷方式。',
    };
  }

  const shortcutStat = statSafe(shortcutPath, lstatSync);
  if (!shortcutStat?.isFile() || shortcutStat.isSymbolicLink()) {
    return {
      eligible: true,
      invalid: false,
      shortcutPath,
      target: null,
      reason: '快捷方式文件已经不存在。',
    };
  }

  let link;
  try {
    link = await resolveShortcut(shortcutPath);
  } catch {
    return {
      eligible: true,
      invalid: true,
      shortcutPath,
      target: null,
      reason: '快捷方式无法解析。',
    };
  }

  const target = String(link?.target || '').trim();
  if (!target) {
    return {
      eligible: true,
      invalid: true,
      shortcutPath,
      target: null,
      reason: '快捷方式没有有效目标。',
    };
  }

  const targetStat = statSafe(target, statSync);
  if (!targetStat) {
    return {
      eligible: true,
      invalid: true,
      shortcutPath,
      target,
      reason: '快捷方式目标不存在。',
    };
  }
  if (targetStat.isDirectory()) {
    return {
      eligible: true,
      invalid: false,
      shortcutPath,
      target,
      reason: '快捷方式指向有效目录。',
    };
  }
  if (
    targetStat.isFile() &&
    VALID_TARGET_EXTENSIONS.has(path.extname(target).toLowerCase())
  ) {
    return {
      eligible: true,
      invalid: false,
      shortcutPath,
      target,
      reason: '快捷方式目标有效。',
    };
  }

  return {
    eligible: true,
    invalid: true,
    shortcutPath,
    target,
    reason: '快捷方式目标类型不支持。',
  };
}

async function deleteInvalidShortcut(game, options = {}) {
  const { categoryDirectory, unlinkSync = fs.unlinkSync } = options;
  const result = await inspectInvalidShortcut(game, options);
  if (
    categoryDirectory &&
    result.eligible &&
    !isPathInside(categoryDirectory, result.shortcutPath)
  ) {
    throw new Error('快捷方式不在对应的游戏分类目录中。');
  }
  if (!result.eligible) throw new Error(result.reason);
  if (!result.invalid) throw new Error(result.reason);
  unlinkSync(result.shortcutPath);
  return result;
}

module.exports = {
  deleteInvalidShortcut,
  inspectInvalidShortcut,
  isPathInside,
};
