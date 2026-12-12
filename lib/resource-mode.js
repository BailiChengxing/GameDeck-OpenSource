'use strict';

const os = require('node:os');

const RESOURCE_MODES = new Set(['auto', 'normal', 'low']);
const MEMORY_THRESHOLD_BYTES = 6 * 1024 ** 3;
const CPU_THRESHOLD = 4;

function normalizeResourceMode(value) {
  return RESOURCE_MODES.has(value) ? value : 'auto';
}

function resolveResourceMode(selected, system = {}) {
  const resourceMode = normalizeResourceMode(selected);
  const totalMemory =
    Number.isFinite(system.totalMemory) && system.totalMemory > 0
      ? system.totalMemory
      : os.totalmem();
  const logicalProcessors =
    Number.isFinite(system.logicalProcessors) && system.logicalProcessors > 0
      ? Math.floor(system.logicalProcessors)
      : os.cpus().length;
  const memoryGb = Math.round((totalMemory / 1024 ** 3) * 10) / 10;

  if (resourceMode !== 'auto') {
    return {
      selected: resourceMode,
      effective: resourceMode,
      reason: 'manual',
      memoryGb,
      logicalProcessors,
    };
  }

  if (totalMemory <= MEMORY_THRESHOLD_BYTES) {
    return {
      selected: resourceMode,
      effective: 'low',
      reason: 'memory',
      memoryGb,
      logicalProcessors,
    };
  }

  if (logicalProcessors <= CPU_THRESHOLD) {
    return {
      selected: resourceMode,
      effective: 'low',
      reason: 'cpu',
      memoryGb,
      logicalProcessors,
    };
  }

  return {
    selected: resourceMode,
    effective: 'normal',
    reason: 'standard',
    memoryGb,
    logicalProcessors,
  };
}

module.exports = {
  CPU_THRESHOLD,
  MEMORY_THRESHOLD_BYTES,
  RESOURCE_MODES,
  normalizeResourceMode,
  resolveResourceMode,
};
