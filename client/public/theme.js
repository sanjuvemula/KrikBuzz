// Runs before the page is drawn, so fans who chose the dark theme never see a cream flash.
try {
  if (localStorage.getItem('krikbuzz-theme') === 'dark') {
    document.documentElement.dataset.theme = 'dark';
    document.querySelector('meta[name="theme-color"]').content = '#1d120c';
  }
} catch { /* storage is blocked, so the page stays cream */ }
