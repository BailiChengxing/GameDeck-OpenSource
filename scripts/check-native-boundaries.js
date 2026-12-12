'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const ignoredDirectories = new Set([
  '.git',
  'data',
  'dist',
  'node_modules',
  'renderer',
]);
const sourceExtensions = new Set([
  '.cjs',
  '.cs',
  '.js',
  '.json',
  '.jsx',
  '.mjs',
  '.ps1',
  '.psm1',
]);
const powershellPattern =
  /\bpowershell(?:\.exe)?\b|\bEncodedCommand\b|\bExecutionPolicy\b|\bConvertFrom-Json\b|\.ps(?:1|m1)\b/i;
const legacyPowerShellLimits = new Map([
  ['lib/autostart.js', 6],
]);
const violations = [];

function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!ignoredDirectories.has(entry.name)) walk(path.join(directory, entry.name));
      continue;
    }
    if (!entry.isFile()) continue;
    const file = path.join(directory, entry.name);
    const relative = path.relative(root, file).split(path.sep).join('/');
    const extension = path.extname(entry.name).toLowerCase();
    if (extension === '.bat' || extension === '.cmd') {
      violations.push(`${relative}: BAT/CMD script files are not allowed`);
      continue;
    }
    if (extension === '.ps1' || extension === '.psm1') {
      violations.push(`${relative}: PowerShell script files are not allowed`);
      continue;
    }
    if (!sourceExtensions.has(extension)) continue;
    if (relative === 'scripts/check-native-boundaries.js') continue;
    const text = fs.readFileSync(file, 'utf8');
    const matches = text.match(new RegExp(powershellPattern.source, 'gi')) || [];
    if (!matches.length) continue;
    const limit = legacyPowerShellLimits.get(relative);
    if (limit === undefined) {
      violations.push(
        `${relative}: PowerShell invocation found; implement native functionality in C# or Node.js`,
      );
    } else if (matches.length > limit) {
      violations.push(
        `${relative}: legacy PowerShell usage grew from ${limit} to ${matches.length}; do not add new PowerShell logic`,
      );
    }
  }
}

walk(root);
if (violations.length) {
  process.stderr.write(`Native boundary violations:\n${violations.join('\n')}\n`);
  process.exit(1);
}
console.log('Native boundaries OK: no new PowerShell scripts or runtime logic.');
