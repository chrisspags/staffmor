try {
  const root = document.documentElement;
  const theme = JSON.parse(localStorage.getItem('staffmor.theme'));
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  if (metaScheme) metaScheme.content = (theme === 'light' || theme === 'dark') ? theme : 'light dark';
  const mode = root.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  root.dataset.mode = mode;

  const paint = JSON.parse(localStorage.getItem('staffmor.paint.v1'));
  const p = paint && paint[mode];
  const preset = paint && typeof paint.preset === 'string' && /^(staffmor|splash|neutral|harbor|plum)$/.test(paint.preset) ? paint.preset : null;
  if (preset) root.dataset.preset = preset;
  const ok = (c) => typeof c === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\))$/i.test(c);
  if (p && ok(p.paper) && ok(p.ink)) {
    root.dataset.bootPaint = mode;
    if (!preset) {
      root.style.setProperty('--ground', p.paper);
      root.style.setProperty('--design-paper', p.paper);
      root.style.setProperty('--ink', p.ink);
      if (ok(p.muted)) root.style.setProperty('--muted', p.muted);
    }
    const bar = document.querySelector('meta[name="theme-color"]');
    if (bar) bar.content = mode === 'dark' ? p.paper : (ok(p.field) ? p.field : p.paper);
  }
} catch {
}
