// Design Hub look: light/dark theme (shared with the Volunteers Hub) and the side menu.
(function () {
  var root = document.documentElement;
  function stored() { try { return localStorage.getItem('imvu_theme'); } catch (e) { return null; } }
  function current() { var t = stored(); if (t === 'light' || t === 'dark') return t; return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; }
  function apply(t) { root.dataset.theme = t; var b = document.getElementById('dh-theme'); if (b) { b.setAttribute('aria-checked', String(t === 'dark')); b.title = t === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'; } }
  apply(current());
  addEventListener('DOMContentLoaded', function () {
    var hub = document.getElementById('hub');
    if (!hub) return;
    // Theme switch in the header.
    var sw = document.createElement('button');
    sw.type = 'button'; sw.id = 'dh-theme'; sw.className = 'dh-theme'; sw.setAttribute('role', 'switch'); sw.setAttribute('aria-label', 'Dark mode');
    sw.innerHTML = '<span aria-hidden="true">☀️</span><span aria-hidden="true">🌙</span><i aria-hidden="true"></i>';
    sw.addEventListener('click', function () { var t = root.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('imvu_theme', t); } catch (e) {} apply(t); });
    var bell = hub.querySelector('header [data-action="notice"]');
    if (bell) bell.parentNode.insertBefore(sw, bell); else hub.querySelector('header').appendChild(sw);
    apply(root.dataset.theme);
    // Side menu (desktop): back button, logo and the same pages as the tab bar.
    var side = document.createElement('aside');
    side.className = 'dh-side';
    side.setAttribute('aria-label', 'Design Hub menu');
    side.innerHTML = '<a class="vh-back dh-side-back" href="/"><span aria-hidden="true">←</span> Back to Volunteers Hub</a>' +
      '<img class="dh-side-logo" src="/logo.png" alt="IMVU Volunteers"><nav class="dh-side-nav" aria-label="Pages"></nav>';
    hub.insertBefore(side, hub.firstChild);
    var tabs = document.getElementById('navigation'), copy = side.querySelector('.dh-side-nav');
    function mirror() { copy.innerHTML = tabs.innerHTML; copy.querySelectorAll('[aria-current]').forEach(function (n) { n.removeAttribute('aria-current'); }); }
    new MutationObserver(mirror).observe(tabs, { childList: true, subtree: true, attributes: true });
    mirror();
  });
})();
