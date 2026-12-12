'use strict';

const path = require('node:path');
const { spawn } = require('node:child_process');

const REQUEST_TIMEOUT_MS = 8000;
const EXECUTABLE = path.join(
  __dirname.includes(`${path.sep}app.asar${path.sep}`)
    ? process.resourcesPath
    : path.resolve(__dirname, '..', 'resources'),
  'native',
  'GameDeck.IconExtractor.exe',
);

let worker = null;
let requestId = 0;
let stdoutBuffer = '';
let stderrBuffer = '';
const pending = new Map();

function rejectPending(error) {
  for (const request of pending.values()) {
    clearTimeout(request.timer);
    request.reject(error);
  }
  pending.clear();
}

function stopWorker(error = new Error('Windows icon extractor stopped')) {
  const current = worker;
  worker = null;
  stdoutBuffer = '';
  stderrBuffer = '';
  rejectPending(error);
  if (current && !current.killed) {
    try {
      current.kill();
    } catch {
      // The process may already have exited.
    }
  }
}

function handleLine(line) {
  if (!line.trim()) return;
  let response;
  try {
    response = JSON.parse(line);
  } catch {
    return;
  }
  const id = String(response.id);
  const request = pending.get(id);
  if (!request) return;
  pending.delete(id);
  clearTimeout(request.timer);
  if (response.ok) request.resolve();
  else request.reject(new Error(response.error || '无法提取 Windows 图标'));
}

function startWorker() {
  if (worker && !worker.killed) return worker;
  const child = spawn(EXECUTABLE, [], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  worker = child;
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    stdoutBuffer += chunk;
    let newline = stdoutBuffer.indexOf('\n');
    while (newline >= 0) {
      handleLine(stdoutBuffer.slice(0, newline).replace(/\r$/, ''));
      stdoutBuffer = stdoutBuffer.slice(newline + 1);
      newline = stdoutBuffer.indexOf('\n');
    }
  });
  child.stderr.on('data', (chunk) => {
    stderrBuffer = `${stderrBuffer}${chunk}`.slice(-4000);
  });
  child.once('error', (error) => stopWorker(error));
  child.once('exit', (code) => {
    if (worker !== child) return;
    const detail = stderrBuffer.trim();
    stopWorker(
      new Error(
        detail || `Windows icon extractor exited with code ${code == null ? 'unknown' : code}`,
      ),
    );
  });
  return child;
}

function extractWindowsIcon(source, output, size = 256) {
  const child = startWorker();
  const id = String(++requestId);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      stopWorker(new Error('Windows 图标提取超时'));
    }, REQUEST_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    try {
      child.stdin.write(
        `${JSON.stringify({
          id,
          source,
          output,
          size: Math.min(256, Math.max(16, Number(size) || 256)),
        })}\n`,
        'utf8',
      );
    } catch (error) {
      pending.delete(id);
      clearTimeout(timer);
      reject(error);
    }
  });
}

module.exports = { extractWindowsIcon, stopWorker };
