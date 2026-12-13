'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { ensureDirectoryRedirect } = require('./coop-data-links');
const { linkHandlerFile } = require('./coop');

function prepareCoopRuntimeHandler({
  sourcePath,
  runtimeHandlersPath,
  handlerDataDirectory,
}) {
  fs.mkdirSync(handlerDataDirectory, { recursive: true });
  for (const entry of fs.readdirSync(handlerDataDirectory)) {
    if (entry.toLowerCase().endsWith('.js')) {
      const existing = path.resolve(handlerDataDirectory, entry);
      if (existing !== path.resolve(sourcePath)) {
        fs.rmSync(existing, { force: true });
      }
    }
  }
  const redirect = ensureDirectoryRedirect(runtimeHandlersPath, handlerDataDirectory);
  const effectiveHandlerDirectory = redirect.fallback
    ? runtimeHandlersPath
    : handlerDataDirectory;
  for (const entry of fs.readdirSync(effectiveHandlerDirectory)) {
    if (entry.toLowerCase().endsWith('.js')) {
      fs.rmSync(path.join(effectiveHandlerDirectory, entry), { force: true });
    }
  }
  const linked = linkHandlerFile(
    sourcePath,
    path.join(effectiveHandlerDirectory, 'GameDeck.js'),
  );
  const runtimeDestination = path.join(runtimeHandlersPath, 'GameDeck.js');
  if (!fs.existsSync(runtimeDestination)) {
    throw new Error('分屏handler准备失败，无法访问运行时 handler 目录。');
  }
  return {
    ...linked,
    runtimeDestination,
    fallback: redirect.fallback,
  };
}

module.exports = {
  prepareCoopRuntimeHandler,
};
