'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'native', 'GameDeck.InputBridge', 'Program.cs');
const outputDir = path.join(root, 'resources', 'native');
const output = path.join(outputDir, 'GameDeck.InputBridge.exe');
const frameworkDir = path.join(
  process.env.SystemRoot || process.env.windir || 'C:\\Windows',
  'Microsoft.NET',
  'Framework64',
  'v4.0.30319',
);

function findRoslynCompiler() {
  const vswhere = path.join(
    process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
    'Microsoft Visual Studio',
    'Installer',
    'vswhere.exe',
  );
  if (!fs.existsSync(vswhere)) return null;
  const result = spawnSync(
    vswhere,
    [
      '-latest',
      '-products',
      '*',
      '-requires',
      'Microsoft.Component.MSBuild',
      '-find',
      'MSBuild\\**\\Bin\\Roslyn\\csc.exe',
    ],
    { encoding: 'utf8', windowsHide: true },
  );
  const candidate = String(result.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);
  return candidate && fs.existsSync(candidate) ? candidate : null;
}

function newestInputMtime() {
  return Math.max(
    fs.statSync(source).mtimeMs,
    fs.statSync(__filename).mtimeMs,
  );
}

if (
  fs.existsSync(output) &&
  fs.statSync(output).mtimeMs >= newestInputMtime() &&
  !process.argv.includes('--force')
) {
  console.log(`Input bridge is up to date: ${output}`);
  process.exit(0);
}

const compiler = findRoslynCompiler() ||
  path.join(frameworkDir, 'csc.exe');
if (!fs.existsSync(compiler)) {
  throw new Error('C# compiler not found. Install Visual Studio Build Tools or .NET Framework.');
}

for (const assembly of ['mscorlib.dll', 'System.dll', 'System.Core.dll', 'System.Web.Extensions.dll']) {
  if (!fs.existsSync(path.join(frameworkDir, assembly))) {
    throw new Error(`Required .NET Framework assembly is missing: ${assembly}`);
  }
}

fs.mkdirSync(outputDir, { recursive: true });
const args = [
  '/nologo',
  '/target:exe',
  '/platform:x64',
  '/optimize+',
  '/debug-',
  '/langversion:5',
  `/out:${output}`,
  `/r:${path.join(frameworkDir, 'mscorlib.dll')}`,
  `/r:${path.join(frameworkDir, 'System.dll')}`,
  `/r:${path.join(frameworkDir, 'System.Core.dll')}`,
  `/r:${path.join(frameworkDir, 'System.Web.Extensions.dll')}`,
  source,
];
const result = spawnSync(compiler, args, {
  cwd: root,
  encoding: 'utf8',
  windowsHide: true,
});
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.status !== 0) {
  throw new Error(`C# compilation failed with exit code ${result.status}`);
}
console.log(`Built ${output}`);
