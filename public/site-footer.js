// Shared footer for the Volunteers Hub and the Design Hub.
(function () {
  function add() {
    if (document.querySelector('.site-footer')) return;
    var f = document.createElement('footer');
    f.className = 'site-footer';
    f.innerHTML = '<div class="sf-in"><strong>IMVU Volunteers Hub</strong>' +
      '<p>An independent, community-managed platform. Not an official IMVU product.</p>' +
      '<nav aria-label="Legal"><a href="/terms#disclaimer">Disclaimer</a> · <a href="/terms#privacy">Privacy Policy</a> · <a href="/terms#terms">Terms of Use</a></nav>' +
      '<hr><small>All trademarks and branding belong to their respective owners.</small></div>';
    var host = document.getElementById('hub') || document.querySelector('.w') || document.body;
    host.appendChild(f);
    var css = document.createElement('style');
    css.textContent = '.site-footer{position:relative;z-index:1;margin:28px 0 14px;padding:0 12px;font:11.5px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
      '.sf-in{max-width:900px;margin:0 auto;text-align:center;padding:8px 0;opacity:.85}' +
      '.sf-in strong{display:block;font-size:12.5px;margin-bottom:3px}' +
      '.sf-in p{margin:0 0 4px;opacity:.8}' +
      '.sf-in nav{display:block;background:none;padding:0;margin:0}' +
      '.sf-in a{color:#8b5cf6;text-decoration:none}.sf-in a:hover{text-decoration:underline}' +
      ':root[data-theme="dark"] .sf-in a{color:#c4b5fd}' +
      '.sf-in hr{border:0;border-top:1px solid rgba(139,92,246,.25);margin:8px auto 6px;max-width:420px}' +
      '.sf-in small{opacity:.65}' +
      '@media (min-width:1100px){#hub > .site-footer{margin-left:250px}}';
    document.head.appendChild(css);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
})();
