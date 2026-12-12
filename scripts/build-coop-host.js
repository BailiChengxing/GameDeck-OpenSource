'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'native', 'GameDeck.CoopHost', 'Program.cs');
const runtimeDir = path.join(root, 'resources', 'coop');
const output = path.join(runtimeDir, 'GameDeck.CoopHost.exe');
const requiredRuntimeFiles = [
  'Nucleus.Gaming.dll',
  'Newtonsoft.Json.dll',
  'StartGame.exe',
  'LICENSE-NUCLEUS-GPL-3.0.txt',
  'gui/theme/classic/fullscreen.png',
  'gui/theme/classic/2horizontal.png',
  'gui/theme/classic/2vertical.png',
];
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

const inputs = [
  source,
  path.join(runtimeDir, 'Nucleus.Gaming.dll'),
  path.join(runtimeDir, 'Newtonsoft.Json.dll'),
];
for (const name of requiredRuntimeFiles) {
  const file = path.join(runtimeDir, name);
  if (!fs.existsSync(file)) {
    throw new Error(`Required co-op runtime file is missing: ${name}`);
  }
}
if (
  fs.existsSync(output) &&
  fs.statSync(output).mtimeMs >= Math.max(...inputs.map((item) => fs.statSync(item).mtimeMs)) &&
  !process.argv.includes('--force')
) {
  console.log(`Co-op host is up to date: ${output}`);
  process.exit(0);
}

const compiler = findRoslynCompiler() ||
  path.join(frameworkDir, 'csc.exe');
if (!fs.existsSync(compiler)) {
  throw new Error('C# compiler not found. Install Visual Studio Build Tools or .NET Framework.');
}

const references = [
  'mscorlib.dll',
  'System.dll',
  'System.Core.dll',
  'System.Drawing.dll',
  'System.Windows.Forms.dll',
  'System.Xaml.dll',
  'WindowsBase.dll',
  'PresentationCore.dll',
  'PresentationFramework.dll',
];
function resolveReference(assembly) {
  const frameworkPath = path.join(frameworkDir, assembly);
  if (fs.existsSync(frameworkPath)) return frameworkPath;
  const gac = path.join(
    process.env.SystemRoot || process.env.windir || 'C:\\Windows',
    'Microsoft.NET',
    'assembly',
  );
  const matches = [];
  function walk(directory) {
    if (!fs.existsSync(directory)) return;
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const target = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.name.toLowerCase() === assembly.toLowerCase()) matches.push(target);
    }
  }
  walk(gac);
  return matches.find((item) => item.includes('GAC_64')) || matches[0] || null;
}

const referencePaths = [];
for (const assembly of references) {
  const resolved = resolveReference(assembly);
  if (!resolved) {
    throw new Error(`Required .NET Framework assembly is missing: ${assembly}`);
  }
  referencePaths.push(resolved);
}

const args = [
  '/nologo',
  '/target:exe',
  '/platform:x64',
  '/optimize+',
  '/debug-',
  '/langversion:7.3',
  `/out:${output}`,
  ...referencePaths.map((assembly) => `/r:${assembly}`),
  `/r:${path.join(runtimeDir, 'Nucleus.Gaming.dll')}`,
  `/r:${path.join(runtimeDir, 'Newtonsoft.Json.dll')}`,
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
