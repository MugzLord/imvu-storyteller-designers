// Bell with unread count for personal alerts (mod/edit request results, admin queues, party reminders).
(function () {
  var KEY = 'imvu_nb_seen';
  function seen() { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch (_) { return new Set(); } }
  function keyOf(el) {
    var x = el.querySelector('[data-rqx]');
    if (x) return 'x:' + x.dataset.rqx;
    if (el.dataset.i) return 'r:' + el.dataset.i + (el.classList.contains('u') ? ':1' : ':24');
    return 't:' + el.textContent.trim();
  }
  function init() {
    var b = document.getElementById('nbb'), p = document.getElementById('nbp'), c = document.getElementById('nbc');
    if (!b || !p) return;
    function items() { return [].slice.call(p.querySelectorAll('.rmi')); }
    function count() {
      var S = seen(), n = items().filter(function (e) { return !S.has(keyOf(e)); }).length;
      c.hidden = false; c.textContent = n > 9 ? '9+' : n;
      b.setAttribute('aria-label', n ? 'Notifications, ' + n + ' new' : 'Notifications');
    }
    function markSeen() {
      var S = seen(); items().forEach(function (e) { S.add(keyOf(e)); });
      try { localStorage.setItem(KEY, JSON.stringify(Array.from(S).slice(-300))); } catch (_) {}
      count();
    }
    function close() { p.hidden = true; b.setAttribute('aria-expanded', 'false'); }
    b.addEventListener('click', function (ev) {
      ev.stopPropagation();
      p.hidden = !p.hidden; b.setAttribute('aria-expanded', String(!p.hidden));
      if (!p.hidden) { place(); markSeen(); }
    });
    function place() {
      var r = b.getBoundingClientRect(), w = Math.min(340, window.innerWidth - 24);
      p.style.width = w + 'px';
      p.style.top = (r.bottom + 10) + 'px';
      p.style.left = Math.max(12, Math.min(r.right - w, window.innerWidth - w - 12)) + 'px';
    }
    window.addEventListener('resize', function () { if (!p.hidden) place(); });
    window.addEventListener('scroll', function () { if (!p.hidden) place(); }, { passive: true });
    document.addEventListener('click', function (ev) {
      if (p.hidden) return;
      if (ev.target.closest('[data-rqx]')) return;
      if (!p.contains(ev.target) || ev.target.closest('[data-t],[data-i]')) close();
    }, true);
    document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') close(); });
    new MutationObserver(function () { if (!p.hidden) markSeen(); else count(); }).observe(p, { childList: true, subtree: true });
    count();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
