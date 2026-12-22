(function () {
  try {
    var ios =
      /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios) document.documentElement.dataset.platform = 'ios';
    var raw = localStorage.getItem('linearThemeOption');
    var mode = 'dark';
    if (raw === 'light' || raw === '1') {
      mode = 'light';
    } else if (raw === 'system' || raw === '0') {
      mode = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
    }
    document.documentElement.setAttribute('data-theme', mode);
    var meta = document.getElementById('meta-theme-color');
    if (meta) {
      meta.setAttribute('content', mode === 'light' ? '#f8f9fd' : '#17181f');
    }
  } catch (_) {}
})();
