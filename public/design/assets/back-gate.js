// A playful goodbye before leaving the Design Hub for the Volunteers Hub.
(function () {
  var LINES = [
    'Leaving so soon? The pixels will miss you. 🥲',
    'Off to the Volunteers Hub. Don\'t forget to save your masterpiece! 🎨',
    'Designers never really leave, they just change tabs. 😉',
    'Going back to the party planners? Tell them the designers said hi. 👋',
    'Your themes will be right here, looking fabulous, when you return. ✨'
  ];
  function show(href) {
    var old = document.getElementById('bkg'); if (old) old.remove();
    var w = document.createElement('div');
    w.id = 'bkg';
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'bkg-t');
    var line = LINES[Math.floor(Math.random() * LINES.length)];
    w.innerHTML = '<div class="bkg-b"><div class="bkg-i" aria-hidden="true">🚪</div><h2 id="bkg-t">Back to the Volunteers Hub?</h2><p></p>' +
      '<div class="bkg-a"><button type="button" class="bkg-n">Keep designing</button><button type="button" class="bkg-y">Take me back</button></div></div>';
    w.querySelector('p').textContent = line;
    document.body.appendChild(w);
    var close = function () { w.remove(); document.removeEventListener('keydown', esc); };
    function esc(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', esc);
    w.querySelector('.bkg-n').onclick = close;
    w.addEventListener('click', function (e) { if (e.target === w) close(); });
    w.querySelector('.bkg-y').onclick = function () { location.href = href || '/'; };
    w.querySelector('.bkg-y').focus();
  }
  document.addEventListener('click', function (e) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var t = e.target.closest && e.target.closest('a.vh-back, .vh-bar a[href="/"]');
    if (!t) return;
    // People who were refused access just go back, no joke needed.
    if (t.closest('#welcome')) return;
    e.preventDefault(); e.stopPropagation();
    show(t.getAttribute('href'));
  }, true);
})();
