'use strict';

const { spawn } = require('node:child_process');
const path = require('node:path');
const { app } = require('electron');

const TASK_NAME = 'GameDeck';

function run(file, args) {
  return new Promise((resolve) => {
    const child = spawn(file, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d.toString()));
    child.stderr.on('data', (d) => (stderr += d.toString()));
    child.on('error', (err) => resolve({ code: -1, stdout, stderr: err.message }));
    child.on('exit', (code) => resolve({ code, stdout, stderr }));
  });
}

async function isEnabled() {
  if (process.platform !== 'win32') return false;
  const result = await run('schtasks.exe', ['/Query', '/TN', TASK_NAME]);
  return result.code === 0;
}

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function encodePowerShell(script) {
  return Buffer.from(script, 'utf16le').toString('base64');
}

function createScript() {
  const exe = process.execPath;
  const args = app.isPackaged ? '' : `"${app.getAppPath()}"`;
  const workDir = app.isPackaged ? path.dirname(exe) : app.getAppPath();
  return [
    '$ErrorActionPreference = "Stop"',
    'try {',
    `  $exe = ${psQuote(exe)}`,
    `  $arg = ${psQuote(args)}`,
    `  $dir = ${psQuote(workDir)}`,
    '  $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name',
    '  if ([string]::IsNullOrWhiteSpace($arg)) {',
    '    $action = New-ScheduledTaskAction -Execute $exe -WorkingDirectory $dir',
    '  } else {',
    '    $action = New-ScheduledTaskAction -Execute $exe -Argument $arg -WorkingDirectory $dir',
    '  }',
    '  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user',
    '  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest',
    `  Register-ScheduledTask -TaskName '${TASK_NAME}' -Action $action -Trigger $trigger -Principal $principal -Force | Out-Null`,
    '  exit 0',
    '} catch {',
    '  Write-Error $_',
    '  exit 1',
    '}',
  ].join('\n');
}

function deleteScript() {
  return [
    '$ErrorActionPreference = "Stop"',
    'try {',
    `  $p = Start-Process -FilePath 'schtasks.exe' -Verb RunAs -WindowStyle Hidden -PassThru -Wait -ArgumentList '/Delete','/TN','${TASK_NAME}','/F'`,
    '  exit $p.ExitCode',
    '} catch {',
    '  Write-Error $_',
    '  exit 1',
    '}',
  ].join('\n');
}

async function runElevated(innerScript) {
  const encoded = encodePowerShell(innerScript);
  const outer = [
    '$ErrorActionPreference = "Stop"',
    'try {',
    `  $p = Start-Process -FilePath 'powershell.exe' -Verb RunAs -WindowStyle Hidden -PassThru -Wait -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','${encoded}'`,
    '  exit $p.ExitCode',
    '} catch {',
    '  Write-Error $_',
    '  exit 1',
    '}',
  ].join('\n');
  return run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-EncodedCommand',
    encodePowerShell(outer),
  ]);
}

async function setEnabled(enabled) {
  if (process.platform !== 'win32') throw new Error('开机自启动仅支持 Windows');
  if (enabled) {
    const result = await runElevated(createScript());
    if (result.code !== 0) {
      throw new Error('创建开机自启动失败，请确认已允许管理员权限（UAC）');
    }
    if (!(await isEnabled())) {
      throw new Error('计划任务没有创建成功，请检查管理员权限');
    }
    return true;
  }

  const result = await runElevated(deleteScript());
  if (await isEnabled()) {
    throw new Error(
      result.code === 0
        ? '开机自启动仍然存在，请重试'
        : '关闭开机自启动失败，请确认已允许管理员权限（UAC）',
    );
  }
  return false;
}

module.exports = { isEnabled, setEnabled, TASK_NAME };
