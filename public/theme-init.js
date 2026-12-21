// Applied before first paint so the saved theme is never repainted.
// Kept as a file rather than an inline script so the Content Security Policy
// can forbid inline scripts entirely.
try {
  var saved = localStorage.getItem('alcove.theme');
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.setAttribute('data-theme', saved);
  }
} catch (e) {}
