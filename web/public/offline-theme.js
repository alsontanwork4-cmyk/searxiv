// Cached pages are shared across readers. Resolve the device preference before CSS can paint.
{
  const theme = document.cookie.match(/(?:^|;\s*)offline-theme=(light|dark|system)(?:;|$)/)?.[1];
  if (theme) document.documentElement.dataset.theme = theme;
}
