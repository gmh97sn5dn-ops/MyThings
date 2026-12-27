/* Dark or light, chosen per device. Runs before the page is drawn, so that it never flashes in the other one. */
const theme = { // the bar colour equals --bg in style.css
  get: () => { try { return localStorage.getItem('mythings-theme') === 'light' ? 'light' : 'dark' } catch { return 'dark' } },
  apply(name) { document.documentElement.dataset.theme = name; document.querySelector('meta[name=theme-color]').content = name === 'light' ? '#f4f4f2' : '#1f2023' },
  set(name) { try { localStorage.setItem('mythings-theme', name) } catch { } theme.apply(name) }
};
theme.apply(theme.get()); globalThis.theme = theme;
addEventListener('storage', e => { if (e.key === 'mythings-theme') theme.apply(theme.get()) });
