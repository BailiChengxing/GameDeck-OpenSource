'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');

if (process.env.GAMEDECK_COOP_UI_GPU !== '1') app.disableHardwareAcceleration();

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
  await new Promise((resolve) => setTimeout(resolve, 900));

  const pageResult = await win.webContents.executeJavaScript(`
    (async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const rows = [...document.querySelectorAll('.setting-row')];
      const mame = rows.findIndex((row) => row.textContent.includes('MAME 显示方式'));
      const coop = rows.findIndex((row) => row.textContent.includes('分屏预设'));
      const mapping = rows.findIndex((row) => row.textContent.includes('手柄映射'));
      const coopRow = rows[coop];
      if (!coopRow) {
        return { stage: 'missing-row', rows: rows.map((row) => row.textContent.trim()) };
      }
      const button = [...coopRow.querySelectorAll('button')]
        .find((item) => item.textContent.includes('管理预设'));
      if (!button) return { stage: 'missing-button', row: coopRow.textContent };
      button.click();
      await wait(180);
      const page = document.querySelector('.coop-page');
      if (!page) return { stage: 'missing-page' };
      const layoutButtons = [...page.querySelectorAll('.coop-choice')];
      const policyButtons = [...page.querySelectorAll('.coop-policy')];
      const selectedGame = page.querySelector('.coop-game-row.selected strong')?.textContent || '';
      const runtime = page.querySelector('.coop-runtime-pill')?.textContent || '';
      const gameRows = [...page.querySelectorAll('.coop-game-row')];
      const rowByName = (name) =>
        gameRows.find((row) => row.querySelector('strong')?.textContent === name);
      rowByName('星露谷物语')?.click();
      await wait(80);
      const handlerActionCountWithoutHandler =
        page.querySelectorAll('.coop-handler-actions .btn').length === 1;
      rowByName('泰拉瑞亚')?.click();
      await wait(80);
      const handlerButtonLabels = [
        ...page.querySelectorAll('.coop-handler-actions .btn'),
      ].map((button) => button.textContent.trim());
      let openedHandlerId = '';
      window.api.openCoopHandler = async (gameId) => {
        openedHandlerId = gameId;
        return true;
      };
      const viewHandlerButton = [...page.querySelectorAll('.coop-handler-actions .btn')]
        .find((item) => item.textContent.includes('查看handler'));
      viewHandlerButton?.click();
      await wait(80);
      window.api.chooseCoopHandler = async () => ({
        canceled: false,
        filePath: 'D:\\\\Handlers\\\\Terraria-new.js',
        replacing: true,
        existingHandler: { gameName: 'Terraria' },
      });
      const replaceHandlerButton = [...page.querySelectorAll('.coop-handler-actions .btn')]
        .find((item) => item.textContent.includes('更换handler'));
      replaceHandlerButton?.click();
      await wait(120);
      const replaceModal = page.querySelector('.coop-confirm');
      const replaceRect = replaceModal?.getBoundingClientRect();
      const replaceDialogCentered = !!replaceRect &&
        Math.abs(replaceRect.left + replaceRect.width / 2 - window.innerWidth / 2) <= 2 &&
        Math.abs(replaceRect.top + replaceRect.height / 2 - window.innerHeight / 2) <= 2;
      replaceModal?.querySelector('.modal-actions .btn')?.click();
      await wait(80);
      const handlerIconVisible = !!page.querySelector(
        '.coop-handler-card .coop-profile-icon img, .coop-handler-card .coop-profile-letter',
      );
      const handlerArt = page.querySelector('.coop-handler-card .coop-profile-icon img');
      const themeState = {
        resolved: document.documentElement.dataset.theme,
        preference: localStorage.getItem('gamedeck-theme-preference'),
        cachedResolved: localStorage.getItem('gamedeck-theme-resolved'),
      };
      return {
        stage: 'page',
        order: mame >= 0 && coop > mame && mapping > coop,
        selectedGame,
        runtime,
        handlerActionCountWithoutHandler,
        exportRemoved: !page.innerText.includes('导出handler'),
        handlerButtonLabels,
        viewHandlerBeforeReplace:
          handlerButtonLabels.indexOf('查看handler') === 0,
        openedHandlerId,
        replaceDialogCentered,
        themeState,
        handlerIconVisible,
        handlerArt: handlerArt
          ? {
              complete: handlerArt.complete,
              naturalWidth: handlerArt.naturalWidth,
              naturalHeight: handlerArt.naturalHeight,
              src: handlerArt.src.slice(0, 32),
            }
          : null,
        layouts: layoutButtons.map((item) => item.textContent.trim()),
        policies: policyButtons.map((item) => item.textContent.trim()),
        policyRects: policyButtons.map((item) => {
          const rect = item.getBoundingClientRect();
          return {
            x: rect.x,
            y: rect.y,
            width: rect.width,
            height: rect.height,
          };
        }),
      };
    })()
  `);

  const outDir = path.join(__dirname, '..', 'dist');
  fs.mkdirSync(outDir, { recursive: true });
  win.show();
  win.focus();
  await new Promise((resolve) => setTimeout(resolve, 220));
  await win.webContents.capturePage();
  await new Promise((resolve) => setTimeout(resolve, 80));
  const hoverTarget = pageResult.policyRects?.[2];
  let hoveredPolicy = null;
  if (hoverTarget) {
    win.webContents.sendInputEvent({
      type: 'mouseMove',
      x: Math.round(hoverTarget.x + hoverTarget.width / 2),
      y: Math.round(hoverTarget.y + hoverTarget.height / 2),
    });
    await new Promise((resolve) => setTimeout(resolve, 80));
    hoveredPolicy = await win.webContents.executeJavaScript(`
      (() => {
        const item = document.querySelectorAll('.coop-policy')[2];
        if (!item) return null;
        const style = getComputedStyle(item);
        return {
          hovered: item.matches(':hover'),
          focusVisible: item.matches(':focus-visible'),
          boxShadow: style.boxShadow,
          borderColor: style.borderColor,
          backgroundColor: style.backgroundColor,
          overflow: style.overflow,
          backgroundClip: style.backgroundClip,
        };
      })()
    `);
  }
  const pageScreenshot = path.join(outDir, 'coop-presets.png');
  fs.writeFileSync(pageScreenshot, (await win.webContents.capturePage()).toPNG());
  if (pageResult.stage !== 'page') {
    console.log(JSON.stringify({ ...pageResult, pageScreenshot }));
    app.exit(1);
    return;
  }

  const launchResult = await win.webContents.executeJavaScript(`
    (async () => {
      const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const page = document.querySelector('.coop-page');
      const save = [...page.querySelectorAll('button')]
        .find((item) => item.textContent.includes('保存预设'));
      save.click();
      await wait(80);
      const saveMessage = page.querySelector('.coop-message')?.textContent || '';
      page.querySelector('.cm-head button')?.click();
      await wait(120);
      document.querySelector('.settings-drawer .drawer-close')?.click();
      await wait(80);
      window.__selftest.openCategory('indie');
      await wait(160);
      const tile = document.querySelector('[data-game="i3"]');
      if (!tile) return { stage: 'missing-tile', body: document.body.innerText.slice(0, 600) };
      tile.click();
      await wait(180);
      const launchDialog = document.querySelector('.coop-launch-menu');
      if (!launchDialog) return { stage: 'missing-dialog', body: document.body.innerText.slice(0, 800) };
      const initialOptions = [...launchDialog.querySelectorAll('.power-option')];
      const initialSplitDisabled = initialOptions.find(
        (item) => item.textContent.includes('分屏启动'),
      )?.disabled;
      const makePad = (index) => ({
        id: 'Fake XInput Controller ' + index,
        index,
        connected: true,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 16 }, () => ({
          pressed: false,
          value: 0,
          touched: false,
        })),
      });
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => [makePad(0), makePad(1)],
      });
      window.dispatchEvent(new Event('gamepadconnected'));
      await wait(650);
      const refreshedOptions = [...launchDialog.querySelectorAll('.power-option')];
      const enabledAfterConnect =
        initialSplitDisabled === true &&
        refreshedOptions.find((item) => item.textContent.includes('分屏启动'))?.disabled === false;
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => [],
      });
      window.dispatchEvent(new Event('gamepaddisconnected'));
      await wait(400);
      const disabledAfterDisconnect =
        launchDialog.querySelectorAll('.power-option')[1]?.disabled === true;
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => [makePad(0), makePad(1)],
      });
      window.dispatchEvent(new Event('gamepadconnected'));
      await wait(400);
      const finalOptions = [...launchDialog.querySelectorAll('.power-option')];
      const enabledAfterReconnect =
        finalOptions.find((item) => item.textContent.includes('分屏启动'))?.disabled === false;
      return {
        stage: 'ok',
        saveMessage,
        toastText: document.querySelector('.toast.on')?.textContent || '',
        options: finalOptions.map((item) => ({
          text: item.textContent.trim(),
          disabled: item.disabled,
        })),
        dynamicSplitEnabled:
          enabledAfterConnect &&
          disabledAfterDisconnect &&
          enabledAfterReconnect,
        reason: launchDialog.querySelector('.coop-launch-reason')?.textContent || '',
      };
    })()
  `);
  await new Promise((resolve) => setTimeout(resolve, 220));
  await win.webContents.capturePage();
  await new Promise((resolve) => setTimeout(resolve, 80));
  const dialogScreenshot = path.join(outDir, 'coop-launch-dialog.png');
  fs.writeFileSync(dialogScreenshot, (await win.webContents.capturePage()).toPNG());
  const result = {
    ...pageResult,
    ...launchResult,
    hoveredPolicy,
    pageScreenshot,
    dialogScreenshot,
  };
  console.log(JSON.stringify(result));
  if (launchResult.stage !== 'ok') {
    app.exit(1);
    return;
  }
  const passed =
    result.order === true &&
    result.selectedGame === '泰拉瑞亚' &&
    result.runtime.includes('正常') &&
    pageResult.handlerActionCountWithoutHandler === true &&
    pageResult.exportRemoved === true &&
    pageResult.handlerButtonLabels.length === 2 &&
    pageResult.handlerButtonLabels[0].includes('查看handler') &&
    pageResult.handlerButtonLabels[1].includes('更换handler') &&
    pageResult.viewHandlerBeforeReplace === true &&
    pageResult.openedHandlerId === 'i3' &&
    pageResult.replaceDialogCentered === true &&
    pageResult.themeState?.preference === 'system' &&
    pageResult.themeState?.cachedResolved === pageResult.themeState?.resolved &&
    pageResult.handlerIconVisible === true &&
    result.layouts.some((text) => text.includes('左右分屏')) &&
    result.layouts.some((text) => text.includes('上下分屏')) &&
    result.policies.length === 3 &&
    launchResult.saveMessage.includes('已保存') &&
    launchResult.toastText.includes('保存成功') &&
    result.options.map((item) => item.text).join('|').includes('直接启动') &&
    result.options.map((item) => item.text).join('|').includes('分屏启动') &&
    result.dynamicSplitEnabled === true &&
    result.reason === '';
  const policyPaintContained =
    result.hoveredPolicy?.hovered === true &&
    result.hoveredPolicy.boxShadow.includes('inset') &&
    result.hoveredPolicy.overflow === 'hidden' &&
    result.hoveredPolicy.backgroundClip === 'padding-box';
  app.exit(passed && policyPaintContained ? 0 : 1);
}

app.whenReady().then(main).catch((error) => {
  console.error(error);
  app.exit(2);
});
