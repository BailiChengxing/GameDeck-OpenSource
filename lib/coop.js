'use strict';

const fs = require('node:fs');
const path = require('node:path');

const COOP_LAYOUTS = new Set(['left-right', 'top-bottom']);
const COOP_LAUNCH_POLICIES = new Set(['ask', 'direct', 'split']);
const COOP_HANDLER_LIMIT = 2 * 1024 * 1024;
const COOP_MIN_PLAYER_SIZE = 600;

function stringValue(source, property) {
  const expression = new RegExp(
    String.raw`Game\.${property}\s*=\s*(["'])(.*?)\1`,
    'm',
  );
  const match = expression.exec(source);
  return match ? match[2] : null;
}

function numberValue(source, property) {
  const expression = new RegExp(
    String.raw`Game\.${property}\s*=\s*(-?\d+)`,
    'm',
  );
  const match = expression.exec(source);
  return match ? Number(match[1]) : null;
}

function parseHandler(source, expectedExecutableName) {
  const text = String(source || '').replace(/^\uFEFF/, '');
  if (!text.trim()) throw new Error('分屏handler文件为空。');
  if (Buffer.byteLength(text, 'utf8') > COOP_HANDLER_LIMIT) {
    throw new Error('分屏handler超过 2 MB 限制。');
  }

  const executableName = stringValue(text, 'ExecutableName');
  const guid = stringValue(text, 'GUID');
  const gameName = stringValue(text, 'GameName');
  const maxPlayers = numberValue(text, 'MaxPlayers');
  if (!executableName || !guid || !gameName) {
    throw new Error('分屏handler缺少 ExecutableName、GUID 或 GameName。');
  }
  if (expectedExecutableName &&
      executableName.toLowerCase() !== expectedExecutableName.toLowerCase()) {
    throw new Error(
      `分屏handler面向 ${executableName}，不能用于 ${expectedExecutableName}。`,
    );
  }
  if (!Number.isFinite(maxPlayers) || maxPlayers < 2) {
    throw new Error('分屏handler必须支持至少两名玩家。');
  }
  if (!/Game\.Play\s*=\s*function\s*\(/m.test(text)) {
    throw new Error('分屏handler没有可用的 Game.Play 入口。');
  }

  const versionMatch = /Hub\.Handler\.Version\s*=\s*(\d+)/m.exec(text);
  const handlerIdMatch = /Hub\.Handler\.Id\s*=\s*(["'])(.*?)\1/m.exec(text);
  return {
    executableName,
    guid: guid.trim(),
    gameName: gameName.trim(),
    maxPlayers,
    version: versionMatch ? Number(versionMatch[1]) : null,
    handlerId: handlerIdMatch ? handlerIdMatch[2] : null,
  };
}

function normalizeCoopPreset(value, gameId, handlerExists = true) {
  if (!value || typeof value !== 'object' || !value.handler) return null;
  const handler = value.handler;
  if (
    !handler ||
    typeof handler.guid !== 'string' ||
    typeof handler.executableName !== 'string' ||
    typeof handler.gameName !== 'string'
  ) {
    return null;
  }
  const playerNames = Array.isArray(value.playerNames)
    ? value.playerNames.map((item) => String(item || '').trim()).slice(0, 2)
    : [];
  while (playerNames.length < 2) playerNames.push(`Player ${playerNames.length + 1}`);
  return {
    gameId: String(gameId),
    layout: COOP_LAYOUTS.has(value.layout) ? value.layout : 'left-right',
    launchPolicy: COOP_LAUNCH_POLICIES.has(value.launchPolicy)
      ? value.launchPolicy
      : 'ask',
    borderless: value.borderless !== false,
    playerNames: playerNames.map((name, index) => name || `Player ${index + 1}`),
    handler: {
      guid: handler.guid,
      gameName: handler.gameName,
      executableName: handler.executableName,
      maxPlayers: Math.max(2, Number(handler.maxPlayers) || 2),
      version: Number.isFinite(handler.version) ? handler.version : null,
      handlerId: typeof handler.handlerId === 'string' ? handler.handlerId : null,
      sourcePath:
        typeof handler.sourcePath === 'string' && handler.sourcePath
          ? path.resolve(handler.sourcePath)
          : null,
    },
    handlerReady: handlerExists === true,
  };
}

function normalizeCoopPresets(value, exists = () => true) {
  const output = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return output;
  for (const [gameId, item] of Object.entries(value)) {
    const preset = normalizeCoopPreset(item, gameId, exists(gameId, item?.handler));
    if (preset) output[gameId] = preset;
  }
  return output;
}

function launchAvailability({ preset, display, controllerCount = 0 }) {
  if (!preset) return { available: false, reason: '尚未配置分屏预设。' };
  if (!preset.handlerReady) {
    return { available: false, reason: '分屏handler缺失，请重新导入。' };
  }
  if (Number(controllerCount) < 2) {
    return { available: false, reason: '分屏启动需要至少两个已连接手柄。' };
  }
  const width = Number(display?.width) || 0;
  const height = Number(display?.height) || 0;
  const playerWidth = preset.layout === 'top-bottom' ? width : Math.floor(width / 2);
  const playerHeight = preset.layout === 'top-bottom' ? Math.floor(height / 2) : height;
  if (playerWidth < COOP_MIN_PLAYER_SIZE || playerHeight < COOP_MIN_PLAYER_SIZE) {
    return {
      available: false,
      reason:
        `当前${preset.layout === 'top-bottom' ? '上下' : '左右'}分屏每名玩家只有 ` +
        `${playerWidth}×${playerHeight}，低于 ${COOP_MIN_PLAYER_SIZE}×${COOP_MIN_PLAYER_SIZE}。`,
      playerWidth,
      playerHeight,
    };
  }
  return { available: true, reason: '', playerWidth, playerHeight };
}

function handlerFileName(gameId) {
  return `${Buffer.from(String(gameId), 'utf8').toString('base64url')}.js`;
}

function inspectHandlerFile(filePath, expectedExecutableName) {
  const stat = fs.statSync(filePath);
  if (!stat.isFile()) throw new Error('请选择一个分屏handler文件。');
  if (path.extname(filePath).toLowerCase() !== '.js') {
    throw new Error('首版只支持导入单个 .js 分屏handler。');
  }
  if (stat.size > COOP_HANDLER_LIMIT) {
    throw new Error('分屏handler超过 2 MB 限制。');
  }
  return parseHandler(fs.readFileSync(filePath, 'utf8'), expectedExecutableName);
}

function linkHandlerFile(sourcePath, destinationPath) {
  const source = path.resolve(String(sourcePath || ''));
  const destination = path.resolve(String(destinationPath || ''));
  const sourceStat = fs.statSync(source);
  if (!sourceStat.isFile()) throw new Error('分屏handler原文件无效。');
  if (source === destination) return { source, destination, mode: 'same-path' };

  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.rmSync(destination, { force: true });
  try {
    fs.linkSync(source, destination);
    return { source, destination, mode: 'hardlink' };
  } catch (hardLinkError) {
    try {
      fs.symlinkSync(source, destination, 'file');
      return { source, destination, mode: 'symlink' };
    } catch (symbolicLinkError) {
      const error = new Error(
        '无法从原目录读取分屏handler。请将handler与GameDeck放在同一磁盘，或启用Windows符号链接权限。',
      );
      error.cause = symbolicLinkError;
      error.hardLinkError = hardLinkError;
      throw error;
    }
  }
}

module.exports = {
  COOP_LAYOUTS,
  COOP_LAUNCH_POLICIES,
  COOP_MIN_PLAYER_SIZE,
  handlerFileName,
  inspectHandlerFile,
  launchAvailability,
  linkHandlerFile,
  normalizeCoopPreset,
  normalizeCoopPresets,
  parseHandler,
};
