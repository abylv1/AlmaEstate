// Applies the saved (or system) colour theme before the page paints.
try {
  var th = localStorage.getItem('theme');
  if (th !== 'light' && th !== 'dark') th = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = th;
} catch (e) {}
