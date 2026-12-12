'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = path.join(root, 'native', 'GameDeck.IconExtractor', 'Program.cs');
const outputDir = path.join(root, 'resources', 'native');
const output = path.join(outputDir, 'GameDeck.IconExtractor.exe');
const frameworkDir = path.join(
  process.env.SystemRoot || process.env.windir || 'C:\\Windows',
  'Microsoft.NET',
  'Framework64',
  'v4.0.30319',
);
const assemblyRoot = path.join(
  process.env.SystemRoot || process.env.windir || 'C:\\Windows',
  'Microsoft.NET',
  'assembly',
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
  return String(result.stdout || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((candidate) => candidate && fs.existsSync(candidate)) || null;
}

function findAssembly(name, gacFolder = 'GAC_MSIL') {
  const frameworkAssembly = path.join(frameworkDir, name);
  if (fs.existsSync(frameworkAssembly)) return frameworkAssembly;
  const assemblyName = path.basename(name, '.dll');
  const versionsDir = path.join(assemblyRoot, gacFolder, assemblyName);
  if (!fs.existsSync(versionsDir)) return null;
  for (const version of fs.readdirSync(versionsDir)) {
    if (!version.startsWith('v4.0_')) continue;
    const candidate = path.join(versionsDir, version, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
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
  console.log(`Icon extractor is up to date: ${output}`);
  process.exit(0);
}

const compiler = findRoslynCompiler() || path.join(frameworkDir, 'csc.exe');
if (!fs.existsSync(compiler)) {
  throw new Error('C# compiler not found. Install Visual Studio Build Tools or .NET Framework.');
}

const references = [
  findAssembly('mscorlib.dll'),
  findAssembly('System.dll'),
  findAssembly('System.Core.dll'),
  findAssembly('System.Drawing.dll'),
  findAssembly('System.Web.Extensions.dll'),
  findAssembly('PresentationCore.dll', 'GAC_64'),
  findAssembly('WindowsBase.dll'),
  findAssembly('System.Xaml.dll'),
].filter(Boolean);
const required = [
  'mscorlib.dll',
  'System.dll',
  'System.Core.dll',
  'System.Drawing.dll',
  'System.Web.Extensions.dll',
  'PresentationCore.dll',
  'WindowsBase.dll',
  'System.Xaml.dll',
];
const missing = required.filter(
  (name) => !references.some((reference) => path.basename(reference) === name),
);
if (missing.length) {
  throw new Error(`Required .NET Framework assembly is missing: ${missing.join(', ')}`);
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
  ...references.map((reference) => `/r:${reference}`),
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
  throw new Error(`C# icon extractor compilation failed with exit code ${result.status}`);
}
console.log(`Built ${output}`);
