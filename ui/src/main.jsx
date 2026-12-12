import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tailwind.generated.css';
import './styles/app.css';
import App from './App.jsx';
import RuffleMenu from './RuffleMenu.jsx';
import ExternalTrayMenu from './ExternalTrayMenu.jsx';

async function start() {
  const params = new URLSearchParams(location.search);
  if (!window.api && params.has('preview')) {
    const { installMockApi } = await import('./previewMock.js');
    installMockApi(params);
  }
  if (params.has('noanim')) {
    const style = document.createElement('style');
    style.textContent = '*,*::before,*::after{transition:none!important;animation:none!important}';
    document.head.appendChild(style);
  }
  const isRuffleMenu = params.has('ruffle-menu');
  const isExternalTrayMenu = params.has('external-tray-menu');
  createRoot(document.getElementById('root')).render(
    isRuffleMenu ? <RuffleMenu /> : isExternalTrayMenu ? <ExternalTrayMenu /> : <App />,
  );
  if (isRuffleMenu || isExternalTrayMenu) return;
  if (params.has('padtest')) {
    setTimeout(() => {
      document.body.classList.add('pad-mode');
      const items = [...document.querySelectorAll('main.main [data-focusable]')];
      const target = items[1] || items[0];
      if (target) target.focus();
    }, 1200);
    if (window.__fakePad) {
      setTimeout(() => {
        window.__fakePad.buttons[15].pressed = true;
      }, 600);
      setTimeout(() => {
        window.__fakePad.buttons[15].pressed = false;
      }, 850);
    }
  }
  if (params.has('padmoveonly') && window.__fakePad) {
    setTimeout(() => {
      window.__fakePad.buttons[15].pressed = true;
    }, 400);
    setTimeout(() => {
      window.__fakePad.buttons[15].pressed = false;
    }, 700);
  }
  if (params.has('padopen')) {
    setTimeout(() => {
      document.querySelector('.category-card')?.click();
    }, 700);
    setTimeout(() => {
      document.body.classList.add('pad-mode');
      document.querySelector('main.main [data-pad-first]')?.focus();
    }, 1300);
  }
  if (params.has('keyboard')) {
    setTimeout(() => {
      document.querySelector('.home-search')?.click();
    }, 600);
  }
  if (params.has('padsearch')) {
    setTimeout(() => {
      document.body.classList.add('pad-mode');
      document.querySelector('.home-search')?.focus();
    }, 1200);
  }
  if (params.has('padkey')) {
    setTimeout(() => {
      document.body.classList.add('pad-mode');
      document.querySelector('.kb-key')?.focus();
    }, 1300);
  }
  if (params.has('testdown')) {
    setTimeout(() => {
      document.querySelector('.home-search')?.focus();
    }, 800);
    setTimeout(() => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
      window.dispatchEvent(
        new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true, cancelable: true }),
      );
    }, 1200);
    setTimeout(() => {
      document.body.classList.add('pad-mode');
    }, 1400);
  }
  if (params.has('stickright') && window.__fakePad) {
    setTimeout(() => {
      window.__fakePad.axes[0] = 1;
    }, 400);
    setTimeout(() => {
      window.__fakePad.axes[0] = 0;
    }, 750);
  }
  if (params.has('padfilter')) {
    setTimeout(() => {
      document.body.classList.add('pad-mode');
      document.querySelector('.drawer [data-pad-first]')?.focus();
    }, 1200);
    if (params.has('padfilterdown')) {
      setTimeout(() => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }),
        );
        window.dispatchEvent(
          new KeyboardEvent('keyup', { key: 'ArrowDown', bubbles: true, cancelable: true }),
        );
      }, 1500);
    }
  }
  if (params.has('powermenu')) {
    setTimeout(() => {
      document.querySelector('.power-chip')?.click();
    }, 600);
  }
  if (params.has('xtest')) {
    setTimeout(() => {
      const games = document.querySelectorAll('main.main [data-game]');
      (games[1] || games[0])?.focus();
    }, 900);
    if (window.__fakePad) {
      setTimeout(() => {
        window.__fakePad.buttons[2].pressed = true;
      }, 1200);
      setTimeout(() => {
        window.__fakePad.buttons[2].pressed = false;
      }, 1500);
    }
  }
  if (params.has('edgepaging')) {
    const direction = params.get('edgepaging') === 'left' ? 'ArrowLeft' : 'ArrowRight';
    setTimeout(() => {
      const games = document.querySelectorAll('main.main [data-game]');
      const target = direction === 'ArrowLeft' ? games[0] : games[games.length - 1];
      document.body.classList.add('pad-mode');
      target?.focus();
    }, 900);
    setTimeout(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: direction, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keyup', { key: direction, bubbles: true }));
    }, 1200);
  }
  if (params.has('clocktoggle')) {
    setTimeout(() => {
      document.querySelector('[title="设置"]')?.click();
    }, 500);
    setTimeout(() => {
      const row = [...document.querySelectorAll('.setting-row')].find((r) =>
        r.textContent.includes('首页显示时钟'),
      );
      row?.querySelectorAll('.segmented button')[0]?.click();
    }, 900);
    setTimeout(() => {
      document.querySelector('.drawer-close')?.click();
    }, 1400);
  }
  if (params.has('cleardata')) {
    setTimeout(() => {
      document.querySelector('[title="设置"]')?.click();
    }, 500);
    setTimeout(() => {
      const row = [...document.querySelectorAll('.setting-row')].find((r) =>
        r.textContent.includes('清除全部数据'),
      );
      row?.querySelector('.btn.danger')?.click();
    }, 900);
  }
}

start();
