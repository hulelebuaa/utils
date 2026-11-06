(function() {
  'use strict';
  const key = 'devbench.theme';
  const valid = mode => ['system','light','dark'].includes(mode);
  const system = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  let preference = 'system';
  try { const saved = window.localStorage.getItem(key); if (valid(saved)) preference = saved; } catch (_) { /* Storage may be disabled; switching still works. */ }
  function apply() {
    const resolved = preference === 'system' ? (system && system.matches ? 'dark' : 'light') : preference;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = preference;
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = resolved === 'dark' ? '#141518' : '#f6f7fb';
    const control = document.getElementById('theme-choice'); if (control) control.value = preference;
  }
  window.DevTheme = Object.freeze({
    getPreference:() => preference,
    setPreference(mode) {
      if (!valid(mode)) throw new Error('不支持的界面主题。');
      preference = mode; let persisted = false;
      try { window.localStorage.setItem(key,mode); persisted = true; } catch (_) { /* Session-only fallback. */ }
      apply(); return persisted;
    }
  });
  if (system) {
    const changed = () => { if (preference === 'system') apply(); };
    if (system.addEventListener) system.addEventListener('change',changed);
    else if (system.addListener) system.addListener(changed);
  }
  window.addEventListener('storage',event => { if (event.key === key || event.key === null) { preference = valid(event.newValue) ? event.newValue : 'system'; apply(); } });
  document.addEventListener('DOMContentLoaded',apply);
  apply();

  function detectFlexGap() {
    var probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;left:-9999px;display:flex;flex-direction:column;row-gap:1px;padding:0;border:0;';
    for (var i = 0; i < 2; i++) {
      var child = document.createElement('div');
      child.style.cssText = 'height:1px;min-height:1px;flex:none;padding:0;border:0;margin:0;';
      probe.appendChild(child);
    }
    document.body.appendChild(probe);
    document.documentElement.classList.toggle('no-flex-gap', probe.scrollHeight !== 3);
    document.body.removeChild(probe);
  }
  document.addEventListener('DOMContentLoaded', detectFlexGap);
})();
