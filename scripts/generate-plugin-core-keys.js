'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'ui', 'src', 'i18n.js'), 'utf8');
const match = source.match(/const EN = (\{[\s\S]*?\n\});\n\nconst EN_REPLACEMENTS/);
if (!match) throw new Error('Unable to find the renderer EN translation map');
const translations = Function(`"use strict"; return (${match[1]});`)();
const keys = Object.keys(translations).sort((a, b) => a.localeCompare(b, 'zh-CN'));
fs.writeFileSync(
  path.join(root, 'lib', 'plugin-core-keys.json'),
  `${JSON.stringify(keys, null, 2)}\n`,
  'utf8',
);
console.log(`Wrote ${keys.length} plugin translation keys.`);
