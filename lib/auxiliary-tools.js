'use strict';

const fs = require('node:fs');
const path = require('node:path');

function auxiliaryDownloadDirectory(toolPath) {
  try {
    if (!fs.statSync(toolPath).isFile()) return null;
    const directory = path.join(path.dirname(toolPath), 'download');
    return fs.statSync(directory).isDirectory() ? directory : null;
  } catch {
    return null;
  }
}

module.exports = { auxiliaryDownloadDirectory };
