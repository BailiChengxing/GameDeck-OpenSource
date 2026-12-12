(() => {
  const root = document.documentElement;
  root.dataset.theme = 'light';
  try {
    const preferenceKey = 'gamedeck-theme-preference';
    const resolvedKey = 'gamedeck-theme-resolved';
    const stored = localStorage.getItem(preferenceKey);
    const hasStoredPreference = ['system', 'light', 'dark'].includes(stored);
    if (!hasStoredPreference) {
      localStorage.setItem(preferenceKey, 'system');
      localStorage.setItem(resolvedKey, 'light');
      return;
    }
    const preference = stored;
    const systemDark =
      typeof matchMedia === 'function' &&
      matchMedia('(prefers-color-scheme: dark)').matches;
    const resolved =
      preference === 'system' ? (systemDark ? 'dark' : 'light') : preference;
    root.dataset.theme = resolved;
    localStorage.setItem(resolvedKey, resolved);
  } catch {
    root.dataset.theme = 'light';
  }
})();
