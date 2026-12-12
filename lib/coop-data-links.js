'use strict';

const fs = require('node:fs');
const path = require('node:path');

function ensureDirectoryRedirect(linkPath, targetPath) {
  const link = path.resolve(linkPath);
  const target = path.resolve(targetPath);
  fs.mkdirSync(target, { recursive: true });

  let stat = null;
  try {
    stat = fs.lstatSync(link);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  if (stat?.isSymbolicLink()) {
    let current = null;
    try {
      current = path.resolve(fs.realpathSync(link));
    } catch {
      current = null;
    }
    if (current === target) {
      return { changed: false, link, target, fallback: null };
    }
    fs.rmSync(link, { recursive: true, force: true });
  } else if (stat) {
    if (!stat.isDirectory()) {
      throw new Error(`Cannot redirect non-directory path: ${link}`);
    }
    if (fs.readdirSync(link).length) {
      fs.cpSync(link, target, {
        recursive: true,
        force: true,
        errorOnExist: false,
      });
    }
    fs.rmSync(link, { recursive: true, force: true });
  }

  try {
    fs.symlinkSync(
      target,
      link,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
  } catch (error) {
    try {
      const failed = fs.lstatSync(link);
      if (failed.isSymbolicLink()) fs.unlinkSync(link);
      else fs.rmSync(link, { recursive: true, force: true });
    } catch {
      // The failed link may already have been removed.
    }
    fs.mkdirSync(link, { recursive: true });
    fs.cpSync(target, link, {
      recursive: true,
      force: true,
      errorOnExist: false,
    });
    return {
      changed: true,
      link,
      target,
      fallback: 'copy',
      error,
    };
  }

  return { changed: true, link, target, fallback: null };
}

module.exports = { ensureDirectoryRedirect };
