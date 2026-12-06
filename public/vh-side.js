// Volunteers Hub side menu on wide screens, matching the Design Hub layout.
(function () {
  function init() {
    var tabs = document.getElementById('nav'), w = document.querySelector('.w');
    if (!tabs || !w) return;
    var Q = ['Where the gossip is fast and the mods are faster. 💬', 'The party before the party. 🪩', 'Pop in, say hi, stay for the chaos. 🎉', 'Your roles live here. Be nice to them. 🛡️', 'All the announcements, half the memes. 📣'];
    var side = document.createElement('aside');
    side.className = 'vh-side';
    side.setAttribute('aria-label', 'Volunteers Hub menu');
    side.innerHTML = '<a class="vh-side-dh dh-only" href="/design/">🎨 Design Hub <span aria-hidden="true">→</span></a>' +
      '<img class="vh-side-logo" src="/logo.png" alt="IMVU Volunteers"><nav class="vh-side-nav" aria-label="Pages"></nav>' +
      '<a class="vh-dc" href="https://discord.com/channels/982013505827909652" target="_blank" rel="noopener">' +
      '<img class="vh-dc-b" src="/discord-banner.jpg" alt=""><span class="vh-dc-t"><img class="vh-dc-i" src="/discord-icon.png" alt=""><b>IMVU Discord</b></span>' +
      '<small>' + Q[Math.floor(Math.random() * Q.length)] + '</small></a>';
    document.body.insertBefore(side, w);
    var copy = side.querySelector('.vh-side-nav');
    function mirror() { copy.innerHTML = tabs.innerHTML; }
    new MutationObserver(mirror).observe(tabs, { childList: true, subtree: true, attributes: true });
    mirror();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
