'use strict';

const path = require('node:path');
const { app, BrowserWindow } = require('electron');

if (process.env.GAMEDECK_COOP_UI_GPU !== '1') app.disableHardwareAcceleration();

async function inspectPage(win, notools) {
  await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), {
    query: {
      preview: '1',
      noanim: '1',
      panel: 'settings',
      ...(notools ? { notools: '1' } : {}),
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 700));
  return win.webContents.executeJavaScript(`
    (() => {
      const section = [...document.querySelectorAll('.settings-group')]
        .find((item) => item.querySelector('.drawer-label')?.textContent === '游戏播放');
      const rows = [...(section?.querySelectorAll('.setting-row') || [])];
      const row = rows.find(
        (item) => item.querySelector('.setting-title')?.textContent === 'GameDeck 辅助工具',
      );
      const arcadeIndex = rows.findIndex(
        (item) => item.querySelector('.setting-title')?.textContent === '街机键位',
      );
      const toolsIndex = rows.indexOf(row);
      const button = row?.querySelector('button');
      const style = button ? getComputedStyle(button) : null;
      return {
        sectionFound: !!section,
        belowArcadeInput: arcadeIndex >= 0 && toolsIndex > arcadeIndex,
        title: row?.querySelector('.setting-title')?.textContent || '',
        description: row?.querySelector('.setting-sub')?.textContent || '',
        buttonText: button?.textContent.trim() || '',
        disabled: button?.disabled === true,
        focusable: button?.hasAttribute('data-focusable') === true,
        opacity: style?.opacity || '',
        filter: style?.filter || '',
      };
    })()
  `);
}

async function main() {
  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 800,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  const available = await inspectPage(win, false);
  const missing = await inspectPage(win, true);
  const result = { available, missing };
  console.log(JSON.stringify(result));

  const passed =
    available.sectionFound &&
    available.belowArcadeInput === true &&
    available.description === '获取封面和同屏预设handler' &&
    available.buttonText === '打开工具' &&
    available.disabled === false &&
    available.focusable === true &&
    missing.sectionFound &&
    missing.belowArcadeInput === true &&
    missing.description === '获取封面和同屏预设handler' &&
    missing.buttonText === '打开工具' &&
    missing.disabled === true &&
    missing.focusable === false &&
    Number(missing.opacity) < 1 &&
    missing.filter.includes('grayscale');
  app.exit(passed ? 0 : 1);
}

app.whenReady().then(main).catch((error) => {
  console.error(error);
  app.exit(2);
});
