'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { linkHandlerFile } = require('../lib/coop');

function argument(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const root = path.resolve(__dirname, '..');
const handlerPath = path.resolve(argument('handler', ''));
const gamePath = path.resolve(argument('game', ''));
const layout = argument('layout', 'left-right');
const displayIndex = Number(argument('display', '0')) || 0;
const holdOpen = process.argv.includes('--hold');
const holdSeconds = Math.max(0, Number(argument('hold-seconds', '240')) || 0);
const holdDurationMs = holdOpen ? holdSeconds * 1000 : 0;
if (!fs.existsSync(handlerPath) || !fs.existsSync(gamePath)) {
  throw new Error('Usage: node scripts/smoke-coop-host.js --handler <Terraria.js> --game <Terraria.exe>');
}

const sourceRuntime = path.join(root, 'resources', 'coop');
const runtime = {
  directory: sourceRuntime,
  host: path.join(sourceRuntime, 'GameDeck.CoopHost.exe'),
};
const runtimeHandlers = path.join(runtime.directory, 'handlers');
fs.mkdirSync(runtimeHandlers, { recursive: true });
linkHandlerFile(handlerPath, path.join(runtimeHandlers, 'GameDeck.js'));

const presetDir = path.join(root, 'data', 'coop');
fs.mkdirSync(presetDir, { recursive: true });
const presetFile = path.join(presetDir, 'smoke-session.json');
fs.writeFileSync(
  presetFile,
  JSON.stringify({
    gameId: 'smoke:Terraria',
    gamePath,
    displayIndex,
    layout,
    borderless: true,
    players: [
      { nickname: 'Player 1', steamId: 76561199023125438 },
      { nickname: 'Player 2', steamId: 76561199023125439 },
    ],
  }, null, 2),
  'utf8',
);

const child = spawn(
  runtime.host,
  ['--preset', presetFile],
  {
    cwd: runtime.directory,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);
let ready = false;
let readyAt = 0;
let readyProcessIds = [];
let stableHold = false;
let buffer = '';
let holdTimeout = null;
const startupTimeout = setTimeout(() => {
  console.error('Co-op host smoke test timed out before becoming ready.');
  child.kill();
  process.exitCode = 1;
}, 90000);

child.stdout.setEncoding('utf8');
child.stdout.on('data', (chunk) => {
  process.stdout.write(chunk);
  buffer += chunk;
  const lines = buffer.split(/\r?\n/);
  buffer = lines.pop() || '';
  for (const line of lines) {
    if (!line.startsWith('@@GAMEDECK@@')) continue;
    const event = JSON.parse(line.slice('@@GAMEDECK@@'.length));
    if (event.event === 'ready' && !ready) {
      ready = true;
      readyAt = Date.now();
      readyProcessIds = event.processIds || [];
      console.log(`READY processes=${readyProcessIds.join(',')}`);
      clearTimeout(startupTimeout);
      if (holdOpen) {
        holdTimeout = setTimeout(() => {
          stableHold = true;
          console.log(
            `STABLE for ${holdSeconds}s processes=${readyProcessIds.join(',')}`,
          );
          child.kill();
        }, holdDurationMs);
      } else {
        setTimeout(() => child.kill(), 2500);
      }
    } else if (event.event === 'error') {
      clearTimeout(startupTimeout);
      clearTimeout(holdTimeout);
      child.kill();
      process.exitCode = 1;
    }
  }
});
child.stderr.on('data', (chunk) => process.stderr.write(chunk));
child.on('exit', (code, signal) => {
  clearTimeout(startupTimeout);
  clearTimeout(holdTimeout);
  fs.rmSync(presetFile, { force: true });
  const activeMs = readyAt ? Date.now() - readyAt : 0;
  console.log(
    `HOST_EXIT code=${code} signal=${signal || ''} ready=${ready} ` +
      `activeMs=${activeMs} stableHold=${stableHold}`,
  );
  if (!ready) process.exitCode = 1;
  if (holdOpen && ready && !stableHold) {
    console.error(`Co-op host exited before the ${holdSeconds}s stability window.`);
    process.exitCode = 1;
  }
});
