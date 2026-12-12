'use strict';

const fs = require('node:fs');
const path = require('node:path');

const LIBRARY_DIRECTORY_NAME = 'GameDeck游戏库';
const LIBRARY_FOLDERS = Object.freeze([
  '独立游戏',
  'Flash游戏',
  '街机游戏',
  'music',
]);

function createLibraryLayout(parentDirectory) {
  if (typeof parentDirectory !== 'string' || !parentDirectory.trim()) {
    throw new Error('所选目录不能为空');
  }

  const parentRoot = path.resolve(parentDirectory);
  let parentStat = null;
  try {
    parentStat = fs.statSync(parentRoot);
  } catch (error) {
    if (error?.code === 'ENOENT') throw new Error('所选目录不存在');
    throw error;
  }

  if (!parentStat.isDirectory()) {
    throw new Error('所选路径不是文件夹');
  }

  const libraryRoot = path.join(parentRoot, LIBRARY_DIRECTORY_NAME);
  try {
    fs.mkdirSync(libraryRoot);
  } catch (error) {
    if (error?.code === 'EEXIST') {
      throw new Error('所选目录中已存在「GameDeck游戏库」，请使用“选择已存在游戏库”');
    }
    throw error;
  }

  const created = [];
  try {
    for (const folder of LIBRARY_FOLDERS) {
      fs.mkdirSync(path.join(libraryRoot, folder));
      created.push(folder);
    }
  } catch (error) {
    fs.rmSync(libraryRoot, { recursive: true, force: true });
    throw error;
  }

  return {
    parentDirectory: parentRoot,
    root: libraryRoot,
    name: LIBRARY_DIRECTORY_NAME,
    folders: LIBRARY_FOLDERS,
    created,
  };
}

module.exports = {
  LIBRARY_DIRECTORY_NAME,
  LIBRARY_FOLDERS,
  createLibraryLayout,
};
