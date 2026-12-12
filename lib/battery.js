'use strict';

const { readBatteryStatusNative } = require('./library-scanner');

function normalizePowerStatus(raw) {
  const chargeStatus = Number.isFinite(Number(raw?.chargeStatus))
    ? Math.max(0, Math.floor(Number(raw.chargeStatus)))
    : 0;
  const rawPercent = Number(raw?.lifePercent);
  const powerLine = String(raw?.powerLine || 'Unknown').toLowerCase();

  // Windows uses flag 128 for "no system battery" and 255 when the state is unknown.
  const noBattery = (chargeStatus & 128) !== 0 || chargeStatus === 255;
  let level = null;
  if (Number.isFinite(rawPercent) && rawPercent >= 0) {
    const percent = rawPercent <= 1 ? rawPercent * 100 : rawPercent;
    if (percent <= 100) level = Math.round(percent);
  }

  const available =
    !noBattery &&
    (level !== null || powerLine === 'offline' || (chargeStatus > 0 && chargeStatus !== 128));

  return {
    available,
    level: available ? level : null,
    charging: available && (chargeStatus & 8) !== 0,
    powerLine: available ? powerLine : 'unknown',
  };
}

async function readBatteryStatus() {
  if (process.platform !== 'win32') {
    return { available: false, level: null, charging: false, powerLine: 'unknown' };
  }
  return normalizePowerStatus(await readBatteryStatusNative());
}

module.exports = { normalizePowerStatus, readBatteryStatus };
