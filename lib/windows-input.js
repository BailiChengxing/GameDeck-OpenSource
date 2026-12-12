'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');

const REQUEST_TIMEOUT_MS = 5000;

let worker = null;
let nextId = 0;
let stdoutBuffer = '';
let stderrBuffer = '';
const pending = new Map();

function bridgePath() {
  const development = path.resolve(
    __dirname,
    '..',
    'resources',
    'native',
    'GameDeck.InputBridge.exe',
  );
  if (fs.existsSync(development)) return development;
  return path.join(process.resourcesPath || '', 'native', 'GameDeck.InputBridge.exe');
}

function rejectPending(error) {
  for (const request of pending.values()) {
    clearTimeout(request.timer);
    request.reject(error);
  }
  pending.clear();
}

function stopWorker(error = new Error('Windows input helper stopped')) {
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
  const request = pending.get(response.id);
  if (!request) return;
  pending.delete(response.id);
  clearTimeout(request.timer);
  if (response.ok) request.resolve(response);
  else request.reject(new Error(response.error || 'Windows 输入操作失败'));
}

function startWorker() {
  if (worker && !worker.killed) return worker;
  const executable = bridgePath();
  if (!fs.existsSync(executable)) {
    throw new Error(`Windows 输入辅助程序缺失：${executable}`);
  }
  const child = spawn(executable, [], {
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
        detail || `Windows input helper exited with code ${code == null ? 'unknown' : code}`,
      ),
    );
  });
  return child;
}

function writeRequest(payload) {
  const child = startWorker();
  try {
    child.stdin.write(`${JSON.stringify(payload)}\n`, 'utf8');
    return true;
  } catch {
    return false;
  }
}

function request(payload) {
  const id = String(++nextId);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      stopWorker(new Error('Windows 输入操作超时'));
    }, REQUEST_TIMEOUT_MS);
    pending.set(id, { resolve, reject, timer });
    if (!writeRequest({ ...payload, id })) {
      pending.delete(id);
      clearTimeout(timer);
      reject(new Error('无法连接 Windows 输入辅助进程'));
    }
  });
}

function send(payload) {
  return writeRequest(payload);
}

function shutdownWorker() {
  const current = worker;
  if (!current) return;
  try {
    if (current.stdin.writable) current.stdin.end();
  } catch {
    stopWorker(new Error('Windows input helper shutdown failed'));
  }
  const timer = setTimeout(() => {
    if (worker === current) stopWorker();
  }, 250);
  timer.unref?.();
}

module.exports = { request, send, stopWorker, shutdownWorker };
