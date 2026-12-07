// Volunteers Hub side menu on wide screens, matching the Design Hub layout.
(function () {
  function init() {
    var tabs = document.getElementById('nav'), w = document.querySelector('.w');
    if (!tabs || !w) return;
    var side = document.createElement('aside');
    side.className = 'vh-side';
    side.setAttribute('aria-label', 'Volunteers Hub menu');
    side.innerHTML = '<a class="vh-side-dh dh-only" href="/design/">🎨 Design Hub <span aria-hidden="true">→</span></a>' +
      '<img class="vh-side-logo" src="/logo.png" alt="IMVU Volunteers"><nav class="vh-side-nav" aria-label="Pages"></nav>' +
      '<a class="vh-dc" href="https://discord.com/channels/982013505827909652" target="_blank" rel="noopener">' +
      '<img class="vh-dc-b" src="/discord-banner.jpg" alt=""><span class="vh-dc-t"><img class="vh-dc-i" src="/discord-icon.png" alt=""><b>IMVU Discord</b></span>' +
      '<small>Pop in, say hi, stay for the chaos. 🎉</small></a>';
    document.body.insertBefore(side, w);
    // Rail of spaces (only shown for people with two or more volunteer roles).
    var rail = document.createElement('nav');
    rail.className = 'vh-rail';
    rail.setAttribute('aria-label', 'Spaces');
    document.body.insertBefore(rail, side);
    var copy = side.querySelector('.vh-side-nav');
    function mirror() {
      copy.innerHTML = tabs.innerHTML;
      var spc = tabs.querySelector('.spc');
      rail.innerHTML = spc ? spc.innerHTML : '';
    }
    new MutationObserver(mirror).observe(tabs, { childList: true, subtree: true, attributes: true });
    mirror();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
