const KEY = 'jmcTheme';
export const getTheme = () => { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; } };
export function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.setAttribute('content', t === 'light' ? '#F5F1E8' : '#0E1116');
}
export function setTheme(t) { try { localStorage.setItem(KEY, t); } catch { /* 저장 실패는 무시 */ } applyTheme(t); }
