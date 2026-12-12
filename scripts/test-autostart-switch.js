'use strict';

const path = require('node:path');
const { app, BrowserWindow } = require('electron');

app.disableHardwareAcceleration();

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
  await win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'), {
    query: {
      preview: '1',
      noanim: '1',
      panel: 'settings',
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 900));

  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      let calls = 0;
      window.api.setAutoStart = async (enabled) => {
        calls += 1;
        await wait(400);
        return {
          __statePatch: true,
          patch: { config: { autoStart: !!enabled } },
        };
      };
      const row = [...document.querySelectorAll('.setting-row')].find((item) =>
        item.textContent.includes('开机自启动'),
      );
      const toggle = row?.querySelector('.settings-toggle');
      if (!toggle) throw new Error('未找到开机自启动开关');
      const before = toggle.getAttribute('aria-pressed');
      toggle.focus();
      toggle.click();
      await wait(80);
      const focusedDuringEnable = document.activeElement === toggle;
      const busyDuringEnable = toggle.getAttribute('aria-disabled');
      toggle.click();
      await wait(400);
      const focusedAfterEnable = document.activeElement === toggle;
      const busyAfterEnable = toggle.getAttribute('aria-disabled');
      const afterEnable = toggle.getAttribute('aria-pressed');
      const enableToast = document.querySelector('.toast')?.textContent || '';
      toggle.click();
      await wait(80);
      const focusedDuringDisable = document.activeElement === toggle;
      const busyDuringDisable = toggle.getAttribute('aria-disabled');
      toggle.click();
      await wait(400);
      const focusedAfterDisable = document.activeElement === toggle;
      const busyAfterDisable = toggle.getAttribute('aria-disabled');
      const afterDisable = toggle.getAttribute('aria-pressed');
      const disableToast = document.querySelector('.toast')?.textContent || '';
      return {
        before,
        focusedDuringEnable,
        focusedAfterEnable,
        focusedDuringDisable,
        focusedAfterDisable,
        busyDuringEnable,
        busyAfterEnable,
        busyDuringDisable,
        busyAfterDisable,
        afterEnable,
        afterDisable,
        enableToast,
        disableToast,
        calls,
      };
    })()
  `);

  console.log(JSON.stringify(result));
  const passed =
    result.before === 'false' &&
    result.focusedDuringEnable === true &&
    result.focusedAfterEnable === true &&
    result.focusedDuringDisable === true &&
    result.focusedAfterDisable === true &&
    result.busyDuringEnable === 'true' &&
    result.busyAfterEnable === 'false' &&
    result.busyDuringDisable === 'true' &&
    result.busyAfterDisable === 'false' &&
    result.afterEnable === 'true' &&
    result.afterDisable === 'false' &&
    result.enableToast.includes('已开启') &&
    result.disableToast.includes('已关闭') &&
    result.calls === 2;
  app.exit(passed ? 0 : 1);
}

app.whenReady().then(main).catch((error) => {
  console.error(error);
  app.exit(2);
});
