'use strict';

const path = require('node:path');
const { app, BrowserWindow } = require('electron');

app.disableHardwareAcceleration();

async function main() {
  const win = new BrowserWindow({
    show: false,
    width: 1440,
    height: 900,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), {
    query: {
      preview: '1',
      noanim: '1',
      panel: 'settings',
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 700));

  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const rows = [...document.querySelectorAll('.setting-row')];
      const languageRow = rows.find(
        (row) => row.querySelector('.setting-title')?.textContent.trim() === '界面语言',
      );
      languageRow?.querySelector('.settings-select-trigger')?.click();
      await wait(50);
      [...(languageRow?.querySelectorAll('[role="option"]') || [])]
        .find((item) => item.textContent.trim() === 'English')
        ?.click();
      await wait(260);

      const mameRow = [...document.querySelectorAll('.setting-row')].find(
        (row) => row.querySelector('.setting-title')?.textContent.trim() === 'Arcade input mapping',
      );
      const manageButton = [...(mameRow?.querySelectorAll('button') || [])]
        .find((item) => item.textContent.includes('Manage profiles'));
      if (!manageButton) return { stage: 'missing-manage-button' };
      manageButton.click();
      await wait(240);

      const page = document.querySelector('.mame-input-page');
      if (!page) return { stage: 'missing-page' };
      const dropdown = page.querySelector('.mame-profile-select .settings-select-trigger');
      dropdown?.click();
      await wait(50);
      const options = [...document.querySelectorAll('.mame-profile-select [role="option"]')]
        .map((item) => item.textContent.replace(/\\s+/g, ' ').trim());
      const managerButton = [...page.querySelectorAll('.cm-head-actions button')]
        .find((item) => item.textContent.includes('Manage profiles'));
      managerButton?.click();
      await wait(380);
      const managerButtons = [...document.querySelectorAll('.mame-input-page .cm-head-actions button')]
        .map((item) => item.textContent.replace(/\\s+/g, ' ').trim());
      return {
        stage: 'ok',
        language: document.documentElement.dataset.language,
        options,
        managerButtons,
      };
    })()
  `);

  const passed =
    result.stage === 'ok' &&
    result.language === 'en' &&
    result.options.some((text) => text.includes('Default profile')) &&
    result.options.some((text) => text.includes('Do not use a profile')) &&
    result.managerButtons.some((text) => text.includes('New profile'));

  console.log(JSON.stringify({ ...result, passed }));
  app.exit(passed ? 0 : 1);
}

app.whenReady().then(main).catch((error) => {
  console.error(error);
  app.exit(2);
});
