'use strict';

const fs = require('node:fs');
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
      const row = [...document.querySelectorAll('.setting-row')].find((item) =>
        item.textContent.includes('街机键位'),
      );
      if (!row) return { stage: 'missing-setting-row' };
      const manageSettingButton = [...row.querySelectorAll('button')].find((item) =>
        item.textContent.includes('管理方案'),
      );
      if (!manageSettingButton) return { stage: 'missing-setting-button' };
      const settingButtonText = manageSettingButton.textContent.replace(/\\s+/g, ' ').trim();
      manageSettingButton.click();
      await wait(220);

      const page = document.querySelector('.mame-input-page');
      if (!page) return { stage: 'missing-page' };
      const headerButtons = [...page.querySelectorAll('.cm-head-actions button')].map((item) =>
        item.textContent.replace(/\\s+/g, ' ').trim(),
      );
      const hasCreateButton = headerButtons.some((text) => text.includes('新建方案'));
      const hasDetailTrigger =
        !!page.querySelector('.mame-game-open') ||
        page.textContent.includes('点击打开键位详情');
      const makeDragOver = () => {
        const data = new DataTransfer();
        data.items.add(new File(['{}'], 'arcade-profile.json', { type: 'application/json' }));
        return new DragEvent('dragover', {
          bubbles: true,
          cancelable: true,
          dataTransfer: data,
        });
      };
      const entryDrag = makeDragOver();
      page.dispatchEvent(entryDrag);
      await wait(40);
      const entryDropAccepted = entryDrag.defaultPrevented;
      const entryDropOverlay = !!page.querySelector('.plugin-file-drop-overlay');
      const dropdown = page.querySelector('.mame-profile-select .settings-select-trigger');
      if (!dropdown) return { stage: 'missing-profile-dropdown', headerButtons };
      const dropdownValueBefore = dropdown.textContent.replace(/\\s+/g, ' ').trim();
      dropdown.click();
      await wait(80);
      const profileOptions = [...document.querySelectorAll('.mame-profile-select .settings-select-menu [role="option"]')]
        .map((item) => item.textContent.replace(/\\s+/g, ' ').trim());
      const noneOption = [...document.querySelectorAll('.mame-profile-select .settings-select-menu [role="option"]')]
        .find((item) => item.textContent.includes('不使用方案'));
      noneOption?.click();
      await wait(120);
      const dropdownValueAfter = page
        ?.querySelector('.mame-profile-select .settings-select-trigger')
        ?.textContent.replace(/\\s+/g, ' ').trim();

      const manageButton = [...page.querySelectorAll('.cm-head-actions button')]
        .find((item) => item.textContent.includes('管理方案'));
      manageButton?.click();
      await wait(380);
      const managerPage = document.querySelector('.mame-input-page');
      const managerText = managerPage?.textContent || '';
      const managerTitle = managerPage
        ?.querySelector('.cm-title-block h2')
        ?.textContent.trim();
      const managerSubtitle = managerPage
        ?.querySelector('.cm-title-block p')
        ?.textContent.trim();
      const managerHeaderButtons = [
        ...(managerPage?.querySelectorAll('.cm-head-actions button') || []),
      ].map((item) => item.textContent.replace(/\\s+/g, ' ').trim());
      const managerDrag = makeDragOver();
      managerPage?.dispatchEvent(managerDrag);
      await wait(40);
      const managerDropAccepted = managerDrag.defaultPrevented;
      const managerDropOverlay = !!managerPage?.querySelector('.plugin-file-drop-overlay');
      const assignmentRowRemoved =
        !managerPage?.querySelector('.mame-assignment-card') &&
        !managerText.includes('此游戏使用的方案');

      const createButton = [...(managerPage?.querySelectorAll('.cm-head-actions button') || [])]
        .find((item) => item.textContent.includes('新建方案'));
      createButton?.click();
      await wait(220);
      const saveButton = [...(document.querySelectorAll('.mame-input-editor .cm-head-actions button') || [])]
        .find((item) => item.textContent.includes('保存'));
      saveButton?.click();
      await wait(260);
      const managerAfterSave = document.querySelector('.mame-input-page');
      const refreshButton = [...(managerAfterSave?.querySelectorAll('.cm-head-actions button') || [])]
        .find((item) => item.textContent.includes('重新读取'));
      refreshButton?.click();
      await wait(380);
      const managerReady = document.querySelector('.mame-input-page');
      const profileCountBeforeDelete =
        managerReady?.querySelectorAll('.cm-list .cm-profile-card').length || 0;
      const customCard = [...(managerReady?.querySelectorAll('.cm-list .cm-profile-card') || [])]
        .find((item) => item.querySelector('.btn.danger'));
      customCard?.querySelector('.btn.danger')?.click();
      await wait(100);
      const confirmDelete = [...document.querySelectorAll('.modal-actions button')]
        .find((item) => item.textContent.trim() === '删除');
      confirmDelete?.click();
      await wait(280);
      const profileCountAfterDelete =
        document.querySelectorAll('.mame-input-page .cm-list .cm-profile-card').length;

      const editButton = [
        ...(document.querySelectorAll('.mame-input-page .cm-profile-actions button') || []),
      ]
        .find((item) => item.textContent.includes('编辑'));
      editButton?.click();
      await wait(220);
      const editor = document.querySelector('.mame-input-editor');
      if (!editor) return { stage: 'missing-editor', headerButtons };
      const keyboardRows = editor.querySelectorAll('.mame-physical-keyboard .cm-key-row').length;
      const numpadKeys = editor.querySelectorAll('.mame-physical-keyboard .cm-numpad-pad .cm-key').length;
      const arrowKeys = editor.querySelectorAll('.mame-physical-keyboard .cm-arrow-pad .cm-key').length;

      return {
        stage: 'ok',
        settingButtonText,
        headerButtons,
        hasCreateButton,
        hasDetailTrigger,
        entryDropAccepted,
        entryDropOverlay,
        managerTitle,
        managerSubtitle,
        managerHeaderButtons,
        managerDropAccepted,
        managerDropOverlay,
        assignmentRowRemoved,
        profileCountBeforeDelete,
        profileCountAfterDelete,
        keyboardRows,
        numpadKeys,
        arrowKeys,
        dropdownValueBefore,
        dropdownValueAfter,
        profileOptions,
      };
    })()
  `);

  const outDir = path.join(__dirname, '..', 'dist');
  fs.mkdirSync(outDir, { recursive: true });
  win.showInactive();
  await new Promise((resolve) => setTimeout(resolve, 180));
  const screenshot = path.join(outDir, 'mame-input-page.png');
  fs.writeFileSync(screenshot, (await win.webContents.capturePage()).toPNG());

  const passed =
    result.stage === 'ok' &&
    !result.settingButtonText.includes('（') &&
    result.headerButtons.length === 1 &&
    result.headerButtons[0] === '管理方案' &&
    result.hasCreateButton === false &&
    result.hasDetailTrigger === false &&
    result.entryDropAccepted === false &&
    result.entryDropOverlay === false &&
    result.managerTitle === '管理方案' &&
    result.managerSubtitle === '管理街机游戏的键位方案；为游戏选择方案或编辑现有方案。' &&
    ['新建方案', '重新读取', '导入', '导出全部'].every((label) =>
      result.managerHeaderButtons.some((text) => text.includes(label)),
    ) &&
    result.managerDropAccepted === true &&
    result.managerDropOverlay === true &&
    result.assignmentRowRemoved === true &&
    result.profileCountAfterDelete === result.profileCountBeforeDelete - 1 &&
    result.keyboardRows === 5 &&
    result.numpadKeys === 16 &&
    result.arrowKeys === 4 &&
    result.dropdownValueBefore.includes('默认方案') &&
    result.dropdownValueAfter.includes('不使用方案') &&
    result.profileOptions.some((text) => text.includes('默认方案')) &&
    result.profileOptions.some((text) => text.includes('不使用方案'));

  console.log(JSON.stringify({ ...result, screenshot, passed }));
  app.exit(passed ? 0 : 1);
}

app.whenReady().then(main).catch((error) => {
  console.error(error);
  app.exit(2);
});
