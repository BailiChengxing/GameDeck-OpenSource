'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const { resolveShortcutNative } = require('./library-scanner');

function splitArgs(text) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      quoted = !quoted;
      continue;
    }
    if (!quoted && /\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
      continue;
    }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

async function resolveShortcut(lnkPath) {
  const result = await resolveShortcutNative(lnkPath);
  return {
    target: String(result?.targetPath || '').trim(),
    args: splitArgs(String(result?.arguments || '').trim()),
    workingDir: String(result?.workingDirectory || '').trim(),
    iconLocation: String(result?.iconLocation || '').trim(),
    iconIndex: Number(result?.iconIndex) || 0,
  };
}

function spawnDetached(exe, args, cwd) {
  return spawn(exe, args, {
    cwd: cwd || undefined,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
}

function resolveSwfLaunch(game, flashPlayer, override) {
  const overridePath = override && override.launchPath ? override.launchPath : '';
  const overrideExt = overridePath ? path.extname(overridePath).toLowerCase() : '';
  if (overrideExt === '.swf') {
    return { player: flashPlayer, swfPath: overridePath };
  }
  if (overrideExt === '.exe') {
    return { player: overridePath, swfPath: game.path };
  }
  return { player: flashPlayer, swfPath: game.path };
}

function mameLaunchArgs(romset, displayMode, inputConfig = null) {
  const args = [
    String(romset),
    '-skip_gameinfo',
    displayMode === 'window' ? '-window' : '-nowindow',
  ];
  if (inputConfig?.directory && inputConfig?.name) {
    args.push(
      '-ctrlrpath',
      String(inputConfig.directory),
      '-ctrlr',
      String(inputConfig.name),
      '-joystickprovider',
      'winhybrid',
    );
  }
  return args;
}

async function launchGame(game, options) {
  const { flashPlayer, override, mameDisplayMode, mameInputConfig } = options;

  if (game.kind === 'mame') {
    const displayMode = mameDisplayMode === 'window' ? 'window' : 'fullscreen';
    const child = spawnDetached(
      game.mameExe,
      mameLaunchArgs(game.romset, displayMode, mameInputConfig),
      game.cwd,
    );
    return { child, mode: 'mame' };
  }

  if (game.kind === 'swf') {
    const launch = resolveSwfLaunch(game, flashPlayer, override);
    const child = spawnDetached(launch.player, [launch.swfPath], game.cwd);
    return { child, mode: 'swf' };
  }

  if (override && override.launchPath) {
    const child = spawnDetached(override.launchPath, [], game.cwd);
    return { child, mode: 'custom' };
  }

  if (game.kind === 'exe') {
    const child = spawnDetached(game.path, [], game.cwd);
    return { child, mode: 'exe' };
  }

  if (game.kind === 'lnk') {
    const link = await resolveShortcut(game.path);
    if (link.target) {
      const cwd = link.workingDir || game.cwd;
      const child = spawnDetached(link.target, link.args, cwd);
      return { child, mode: 'lnk' };
    }
    const { shell } = require('electron');
    const err = await shell.openPath(game.path);
    if (err) throw new Error(err);
    return { child: null, mode: 'lnk-shell' };
  }

  throw new Error('不支持的启动类型');
}

module.exports = {
  launchGame,
  mameLaunchArgs,
  resolveShortcut,
  resolveSwfLaunch,
  splitArgs,
};
