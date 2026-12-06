// Volunteers Hub side menu on wide screens, matching the Design Hub layout.
(function () {
  function init() {
    var tabs = document.getElementById('nav'), w = document.querySelector('.w');
    if (!tabs || !w) return;
    var side = document.createElement('aside');
    side.className = 'vh-side';
    side.setAttribute('aria-label', 'Volunteers Hub menu');
    side.innerHTML = '<a class="vh-side-dh dh-only" href="/design/">🎨 Design Hub <span aria-hidden="true">→</span></a>' +
      '<img class="vh-side-logo" src="/logo.png" alt="IMVU Volunteers"><nav class="vh-side-nav" aria-label="Pages"></nav>';
    document.body.insertBefore(side, w);
    var copy = side.querySelector('.vh-side-nav');
    function mirror() { copy.innerHTML = tabs.innerHTML; }
    new MutationObserver(mirror).observe(tabs, { childList: true, subtree: true, attributes: true });
    mirror();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
