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
    css.textContent = '.site-footer{position:relative;z-index:1;margin:36px 0 18px;padding:0 12px;font:13px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}' +
      '.sf-in{max-width:900px;margin:0 auto;text-align:center;padding:20px 18px 16px;border-radius:16px;background:rgba(20,16,52,.06);border:1px solid rgba(139,92,246,.25)}' +
      ':root[data-theme="dark"] .sf-in{background:rgba(20,16,52,.75)}' +
      '@media (prefers-color-scheme:dark){:root:not([data-theme="light"]) .sf-in{background:rgba(20,16,52,.75)}}' +
      '.sf-in strong{display:block;font-size:15px;margin-bottom:6px}' +
      '.sf-in p{margin:0 0 8px;opacity:.8}' +
      '.sf-in nav{display:block;background:none;padding:0;margin:0}' +
      '.sf-in a{color:#8b5cf6;text-decoration:none}.sf-in a:hover{text-decoration:underline}' +
      ':root[data-theme="dark"] .sf-in a{color:#c4b5fd}' +
      '.sf-in hr{border:0;border-top:1px solid rgba(139,92,246,.25);margin:14px 0 10px}' +
      '.sf-in small{opacity:.65}' +
      '@media (min-width:1100px){#hub > .site-footer{margin-left:250px}}';
    document.head.appendChild(css);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
})();
