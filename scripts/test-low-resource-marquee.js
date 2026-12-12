'use strict';

const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'gamedeck-marquee-test-'));
const resultFile = process.env.GAMEDECK_MARQUEE_RESULT || null;

function cleanupStaleTestDirectories() {
  try {
    for (const entry of fs.readdirSync(os.tmpdir(), { withFileTypes: true })) {
      if (
        !entry.isDirectory() ||
        !entry.name.startsWith('gamedeck-marquee-test-') ||
        path.join(os.tmpdir(), entry.name) === temp
      ) {
        continue;
      }
      try {
        fs.rmSync(path.join(os.tmpdir(), entry.name), {
          recursive: true,
          force: true,
        });
      } catch {
        // Chromium may still hold a previous run's cache briefly. Retry next run.
      }
    }
  } catch {
    // Temporary cleanup must never fail the UI regression itself.
  }
}

cleanupStaleTestDirectories();
app.setPath('userData', temp);
app.disableHardwareAcceleration();

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function run() {
  const win = new BrowserWindow({
    width: 960,
    height: 640,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  try {
    await win.loadFile(path.join(root, 'renderer', 'index.html'), {
      query: { preview: '1', view: 'arcade' },
    });
    await wait(1600);
    win.setPosition(-10000, 0);
    win.showInactive();

    const point = await win.webContents.executeJavaScript(`(() => {
      const tile =
        [...document.querySelectorAll('main.main [data-game]')].find((item) =>
          item.querySelector('.tile-name.marquee-overflow'),
        ) || document.querySelector('main.main [data-game]');
      const name = tile?.querySelector('.tile-name');
      if (!tile || !name) return null;
      document.body.classList.add('low-resource-mode');
      if (!name.classList.contains('marquee-overflow')) {
        name.classList.add('marquee-overflow');
      }
      tile.focus();
      tile.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      const rect = tile.getBoundingClientRect();
      return { x: Math.round(rect.x + rect.width / 2), y: Math.round(rect.y + rect.height / 2) };
    })()`);
    if (!point) throw new Error('No game tile was rendered');

    win.webContents.sendInputEvent({
      type: 'mouseMove',
      x: point.x,
      y: point.y,
    });
    await wait(260);
    const state = await win.webContents.executeJavaScript(`(() => {
      const tile = document.querySelector('main.main [data-game]');
      const name = tile?.querySelector('.tile-name');
      const text = name?.querySelector('.marquee-static');
      const track = name?.querySelector('.marquee-track');
      const selected = document.querySelector('.selected-game-highlight strong');
      const selectedText = selected?.querySelector('.marquee-static');
      const selectedTrack = selected?.querySelector('.marquee-track');
      return {
        tileNameClass: name?.className || null,
        hovered: tile?.matches(':hover') || false,
        staticOpacity: text ? getComputedStyle(text).opacity : null,
        staticVisibility: text ? getComputedStyle(text).visibility : null,
        trackDisplay: track ? getComputedStyle(track).display : null,
        trackVisibility: track ? getComputedStyle(track).visibility : null,
        selectedText: selectedText?.textContent || null,
        selectedStaticVisibility: selectedText
          ? getComputedStyle(selectedText).visibility
          : null,
        selectedTrackDisplay: selectedTrack
          ? getComputedStyle(selectedTrack).display
          : null,
        selectedTrackVisibility: selectedTrack
          ? getComputedStyle(selectedTrack).visibility
          : null,
      };
    })()`);
    console.log('LOW_RESOURCE_MARQUEE', JSON.stringify(state));
    const passed =
      !!state.tileNameClass?.includes('marquee-overflow') &&
      state.hovered &&
      state.staticOpacity === '1' &&
      state.staticVisibility === 'visible' &&
      state.trackDisplay === 'flex' &&
      state.trackVisibility === 'hidden' &&
      !!state.selectedText &&
      state.selectedStaticVisibility === 'visible' &&
      state.selectedTrackDisplay === 'flex' &&
      state.selectedTrackVisibility === 'hidden';
    const result = { ...state, passed };
    if (resultFile) {
      fs.writeFileSync(resultFile, JSON.stringify(result, null, 2), 'utf8');
    }
    if (!passed) {
      process.exitCode = 1;
    }
  } finally {
    win.destroy();
    app.quit();
  }
}

app.whenReady().then(run).catch((error) => {
  console.error(error?.stack || error);
  process.exitCode = 1;
  app.quit();
});

