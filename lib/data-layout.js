'use strict';

const fs = require('node:fs');
const path = require('node:path');

const DATA_LAYOUT_VERSION = 2;
const LEGACY_BROWSER_ENTRIES = [
  'blob_storage',
  'Cache',
  'Code Cache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'Dictionaries',
  'DIPS',
  'GPUCache',
  'GPUPersistentCache',
  'GrShaderCache',
  'Local State',
  'Local Storage',
  'Network',
  'Preferences',
  'Session Storage',
  'ShaderCache',
  'Shared Dictionary',
  'declarative_performance_observer.db',
  'declarative_performance_observer.db-journal',
];

function moveEntry(source, destination, moves) {
  if (!fs.existsSync(source) || fs.existsSync(destination)) return;
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.renameSync(source, destination);
  moves.push({ source, destination });
}

function rollbackMoves(moves) {
  for (const move of [...moves].reverse()) {
    try {
      if (fs.existsSync(move.destination) && !fs.existsSync(move.source)) {
        fs.renameSync(move.destination, move.source);
      }
    } catch {
      // Keep the original migration marker for a later repair attempt.
    }
  }
}

function ensureDirectories(root) {
  for (const name of [
    'state',
    'plugins',
    'covers',
    'saves',
    'runtime',
    'runtime/electron',
  ]) {
    fs.mkdirSync(path.join(root, name), { recursive: true });
  }
}

function prepareDataLayout(inputRoot) {
  const root = path.resolve(inputRoot);
  fs.mkdirSync(root, { recursive: true });
  ensureDirectories(root);

  const marker = path.join(root, 'layout.json');
  if (fs.existsSync(marker)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(marker, 'utf8'));
      if (parsed?.version === DATA_LAYOUT_VERSION) {
        fs.mkdirSync(path.join(root, 'cache'), { recursive: true });
        return layoutPaths(root);
      }
    } catch {
      // Rewrite an invalid marker after migration.
    }
  }

  const moves = [];
  try {
    for (const name of LEGACY_BROWSER_ENTRIES) {
      moveEntry(
        path.join(root, name),
        path.join(root, 'runtime', 'electron', name),
        moves,
      );
    }
    fs.mkdirSync(path.join(root, 'cache'), { recursive: true });
    moveEntry(path.join(root, 'config.json'), path.join(root, 'state', 'config.json'), moves);
    moveEntry(
      path.join(root, 'plugin-config.json'),
      path.join(root, 'state', 'plugin-config.json'),
      moves,
    );
    moveEntry(path.join(root, 'icons'), path.join(root, 'cache', 'icons'), moves);
    moveEntry(
      path.join(root, 'arcade-cache.json'),
      path.join(root, 'cache', 'arcade.json'),
      moves,
    );
    moveEntry(
      path.join(root, 'mame-input-schemas.json'),
      path.join(root, 'cache', 'mame-schemas.json'),
      moves,
    );
    moveEntry(
      path.join(root, 'ruffle-profile'),
      path.join(root, 'saves', 'ruffle-profile'),
      moves,
    );
    moveEntry(
      path.join(root, 'mame-input-runtime'),
      path.join(root, 'runtime', 'mame-input'),
      moves,
    );
    moveEntry(
      path.join(root, 'mame-probe-runtime'),
      path.join(root, 'runtime', 'mame-probe'),
      moves,
    );
    moveEntry(
      path.join(root, 'selftest-layout'),
      path.join(root, 'runtime', 'selftest'),
      moves,
    );
    moveEntry(
      path.join(root, 'plugin-data'),
      path.join(root, 'runtime', 'legacy-plugin-data'),
      moves,
    );
    moveEntry(
      path.join(root, '.cleanup-pending.json'),
      path.join(root, 'runtime', '.cleanup-pending.json'),
      moves,
    );
    ensureDirectories(root);
    const result = layoutPaths(root);
    fs.writeFileSync(
      marker,
      `${JSON.stringify(
        {
          version: DATA_LAYOUT_VERSION,
          migratedAt: new Date().toISOString(),
          moved: moves.map((move) => path.relative(root, move.destination)),
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
    return result;
  } catch (error) {
    rollbackMoves(moves);
    throw error;
  }
}

function layoutPaths(root) {
  return {
    root,
    stateDir: path.join(root, 'state'),
    cacheDir: path.join(root, 'cache'),
    iconsDir: path.join(root, 'cache', 'icons'),
    pluginsDir: path.join(root, 'plugins'),
    coversDir: path.join(root, 'covers'),
    savesDir: path.join(root, 'saves'),
    ruffleProfileDir: path.join(root, 'saves', 'ruffle-profile'),
    runtimeDir: path.join(root, 'runtime'),
    electronDir: path.join(root, 'runtime', 'electron'),
    mameInputRuntimeDir: path.join(root, 'runtime', 'mame-input'),
    mameProbeRuntimeDir: path.join(root, 'runtime', 'mame-probe'),
    cleanupMarker: path.join(root, 'runtime', '.cleanup-pending.json'),
  };
}

module.exports = {
  DATA_LAYOUT_VERSION,
  layoutPaths,
  prepareDataLayout,
};
