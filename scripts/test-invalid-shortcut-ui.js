'use strict';

const path = require('node:path');
const { app, BrowserWindow } = require('electron');

if (process.env.GAMEDECK_COOP_UI_GPU !== '1') app.disableHardwareAcceleration();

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
    },
  });
  await new Promise((resolve) => setTimeout(resolve, 700));

  const result = await win.webContents.executeJavaScript(`
    (async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const openMenu = async (id) => {
        const tile = document.querySelector('[data-game="' + id + '"]');
        if (!tile) return { tile: false, menuText: '' };
        tile.dispatchEvent(new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          clientX: 520,
          clientY: 320,
        }));
        await wait(80);
        return {
          tile: true,
          menuText: document.querySelector('.ctx')?.innerText || '',
        };
      };
      const closeMenu = async () => {
        document.querySelector('.ctx-backdrop')?.click();
        await wait(80);
      };
      const deleteInvalid = async (id) => {
        const menu = await openMenu(id);
        const action = [...document.querySelectorAll('.ctx button')]
          .find((button) => button.textContent.includes('删除无效快捷方式'));
        if (!action) return { menu, stage: 'missing-action' };
        action.click();
        await wait(100);
        const dialogTitle = document.querySelector('.modal h3')?.textContent || '';
        const dialogText = document.querySelector('.modal-sub')?.textContent || '';
        document.querySelector('.modal-actions .btn.delete')?.click();
        await wait(220);
        return {
          menu,
          stage: 'ok',
          dialogTitle,
          dialogText,
          removed: !document.querySelector('[data-game="' + id + '"]'),
          toast: document.querySelector('.toast.on')?.textContent || '',
        };
      };

      window.__selftest.openCategory('flash');
      await wait(160);
      const validMenu = await openMenu('f1');
      await closeMenu();
      const flash = await deleteInvalid('f18');

      window.__selftest.openCategory('indie');
      await wait(160);
      const indie = await deleteInvalid('i4');
      return { validMenu, flash, indie };
    })()
  `);
  console.log(JSON.stringify(result));
  const validHasNoDelete = !result.validMenu.menuText.includes('删除无效快捷方式');
  const passed =
    result.validMenu.tile === true &&
    validHasNoDelete &&
    result.flash.stage === 'ok' &&
    result.flash.menu.menuText.includes('删除无效快捷方式') &&
    result.flash.dialogTitle === '删除无效快捷方式？' &&
    result.flash.dialogText.includes('.lnk') &&
    result.flash.removed === true &&
    result.flash.toast.includes('已删除无效快捷方式') &&
    result.indie.stage === 'ok' &&
    result.indie.menu.menuText.includes('删除无效快捷方式') &&
    result.indie.removed === true;
  app.exit(passed ? 0 : 1);
}

app.whenReady().then(main).catch((error) => {
  console.error(error);
  app.exit(2);
});
