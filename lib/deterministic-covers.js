'use strict';

const fs = require('node:fs');
const path = require('node:path');

const COVER_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.gif', '.webp', '.bmp']);

function scanDeterministicCovers(directory) {
  const covers = new Map();
  let entries = [];
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return covers;
  }

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const key = entry.name.slice(0, 20);
    if (entry.name[20] !== '.' || !/^[0-9a-f]{20}$/i.test(key)) continue;
    if (!COVER_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    const filePath = path.join(directory, entry.name);
    let stat = null;
    try {
      stat = fs.statSync(filePath);
    } catch {
      continue;
    }
    const previous = covers.get(key);
    if (!previous || stat.mtimeMs > previous.mtimeMs) {
      covers.set(key, { path: filePath, mtimeMs: stat.mtimeMs });
    }
  }
  return covers;
}

function removeDeterministicCoverFiles(directory, key, keepPath = null) {
  if (!/^[0-9a-f]{20}$/i.test(String(key || ''))) return 0;
  let removed = 0;
  let entries = [];
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const candidateKey = entry.name.slice(0, 20);
    if (candidateKey !== key || entry.name[20] !== '.') continue;
    if (!COVER_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) continue;
    const filePath = path.join(directory, entry.name);
    if (keepPath && path.resolve(filePath) === path.resolve(keepPath)) continue;
    try {
      fs.rmSync(filePath, { force: true });
      removed += 1;
    } catch {
      // A concurrent writer may replace the file between scan and removal.
    }
  }
  return removed;
}

module.exports = { removeDeterministicCoverFiles, scanDeterministicCovers };
