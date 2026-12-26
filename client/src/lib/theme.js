// public/theme.js applies the saved choice when the page opens.
export const isDark = () => document.documentElement.dataset.theme === 'dark';

export function setDark(dark) {
  const theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = dark ? '#1d120c' : '#f6ecd6';
  try {
    localStorage.setItem('krikbuzz-theme', theme);
  } catch { /* storage is blocked, so the choice lasts until the page closes */ }
}
