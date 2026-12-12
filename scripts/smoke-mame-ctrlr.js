'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const {
  buildFallbackSchema,
  buildMameControllerConfig,
  createDefaultProfile,
} = require('../lib/mame-input-profiles');

const mameExe = process.argv[2];
const packageRoot = process.argv[3];
const romset = process.argv[4] || '3countb';
if (!mameExe || !packageRoot) {
  console.error('Usage: node scripts/smoke-mame-ctrlr.js <mame.exe> <package-root> [romset]');
  process.exit(2);
}

const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'gamedeck-mame-ctrlr-'));
try {
  const profile = createDefaultProfile('GameDeck smoke');
  const generated = buildMameControllerConfig({
    defaultProfile: profile,
    game: { romset },
    schema: buildFallbackSchema({ romset, players: 2, coins: 2, service: true }),
  });
  fs.writeFileSync(path.join(temporary, 'gamedeck-smoke.cfg'), generated.xml, 'utf8');
  const result = spawnSync(
    mameExe,
    [
      romset,
      '-validate',
      '-ctrlrpath',
      temporary,
      '-ctrlr',
      'gamedeck-smoke',
      '-joystickprovider',
      'winhybrid',
    ],
    {
      cwd: packageRoot,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 20000,
    },
  );
  const output = `${result.stdout || ''}${result.stderr || ''}`.trim();
  if (output) console.log(output);
  console.log(
    JSON.stringify({
      ok: result.status === 0,
      status: result.status,
      signal: result.signal,
      xmlBytes: Buffer.byteLength(generated.xml),
    }),
  );
  process.exitCode = result.status === 0 ? 0 : 1;
} finally {
  fs.rmSync(temporary, { recursive: true, force: true });
}
