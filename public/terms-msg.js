// "Hub administrator" link on the Small Print page: opens a message box that sends a private note to the owner.
(function () {
  var QUIPS = [
    'Pear-shaped? Wonky? Mildly cursed? Tell us everything. 🍐',
    'The administrator has read the small print so you don’t have to. Ask away. 📜',
    'Bugs, worries, takedown requests or a strongly worded compliment. All welcome. 🐞',
    'No telepathy required. Just type. 🔮',
  ];
  function pkey(n) { return String(n || '').toLowerCase().replace(/[^a-z0-9_-]/g, ''); }
  function el(html) { var d = document.createElement('div'); d.innerHTML = html; return d.firstChild; }
  function open() {
    var box = el('<div class="tm-bg" role="dialog" aria-modal="true" aria-labelledby="tm-h"><div class="tm">' +
      '<button type="button" class="tm-x" aria-label="Close">×</button>' +
      '<h2 id="tm-h">💌 Message the Hub administrator</h2>' +
      '<p class="quip">' + QUIPS[Math.floor(Math.random() * QUIPS.length)] + '</p>' +
      '<div class="tm-body"><p>Checking you’re logged in…</p></div></div></div>');
    document.body.appendChild(box);
    function close() { box.remove(); document.removeEventListener('keydown', esc); }
    function esc(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', esc);
    box.addEventListener('click', function (e) { if (e.target === box || e.target.closest('.tm-x')) close(); });
    var body = box.querySelector('.tm-body');
    fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }).then(function (me) {
      if (!me || !pkey(me.name)) {
        body.innerHTML = '<p>You’ll need to log in to the hub first, then come back here.</p><p><a class="tm-go" href="/api/login?next=/terms">Log in with Discord</a></p>';
        return;
      }
      body.innerHTML = '<label class="tm-l">Your message<textarea id="tm-t" rows="5" maxlength="1000"></textarea></label>' +
        '<div class="tm-a"><button type="button" class="tm-go" id="tm-s">Send</button></div><p class="tm-st" role="status"></p>';
      var t = body.querySelector('#tm-t'), b = body.querySelector('#tm-s'), st = body.querySelector('.tm-st');
      t.focus();
      b.addEventListener('click', function () {
        var x = t.value.trim();
        if (!x) { st.textContent = 'Write a message first.'; return; }
        b.disabled = true; b.textContent = 'Sending…';
        fetch('/api/vh/doc', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ collection: 'msgs', id: Date.now() + '__' + pkey(me.name), data: { to: 'admin', who: me.name, x: x } }) })
          .then(function (r) { if (!r.ok) throw new Error(); body.innerHTML = '<p>Sent ✓ The administrator will get back to you. Kettle’s on. ☕</p>'; setTimeout(close, 2500); })
          .catch(function () { b.disabled = false; b.textContent = 'Send'; st.textContent = 'Could not send the message. Please try again.'; });
      });
    });
  }
  function init() {
    var a = document.getElementById('adm'); if (a) a.addEventListener('click', open);
    fetch('/api/vh/seen', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page: 'terms' }) }).catch(function () {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
