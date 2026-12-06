// New members (not on the list yet) add their IMVU username once, from their card, the bell or their profile.
(function () {
  var QUIPS = [
    'New face! 👋 Tell us who you are on IMVU so your card links to your profile.',
    'Fresh volunteer detected. Please state your IMVU name for the records. 📋',
    'Your card is feeling a bit naked without your IMVU profile. Let’s fix that. 👗',
  ];
  function claimM() {
    var old = document.getElementById('nmq'); if (old) old.remove();
    var w = document.createElement('div');
    w.id = 'nmq'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'nmq-h');
    w.innerHTML = '<div class="nmq-b"><button type="button" class="nmq-x" aria-label="Close">×</button>' +
      '<h2 id="nmq-h">Complete your profile</h2><p class="nmq-j">' + QUIPS[Math.floor(Math.random() * QUIPS.length)] + '</p>' +
      '<label class="nmq-l">Your IMVU username<input id="nmq-i" maxlength="30" autocomplete="off" spellcheck="false" placeholder="e.g. YourAvatarName"></label>' +
      '<p class="nmq-p" id="nmq-p">Your profile link will be: <span>imvu.com/next/av/…</span></p>' +
      '<p class="nmq-w">Double-check the spelling. Once saved, only the admin can change it.</p>' +
      '<div class="nmq-a"><button type="button" class="nmq-s" id="nmq-s">Save</button></div><p class="nmq-e" role="status"></p></div>';
    document.body.appendChild(w);
    var input = w.querySelector('#nmq-i'), prev = w.querySelector('#nmq-p span'), btn = w.querySelector('#nmq-s'), err = w.querySelector('.nmq-e');
    function close() { w.remove(); }
    w.addEventListener('click', function (e) { if (e.target === w || e.target.closest('.nmq-x')) close(); });
    input.addEventListener('input', function () { var v = input.value.trim().replace(/^@/, ''); prev.textContent = 'imvu.com/next/av/' + (v || '…'); });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') btn.click(); if (e.key === 'Escape') close(); });
    btn.addEventListener('click', function () {
      var v = input.value.trim().replace(/^@/, '');
      if (!/^[A-Za-z0-9_-]{2,30}$/.test(v)) { err.textContent = 'Use your IMVU username: 2–30 letters, numbers, _ or -.'; return; }
      btn.disabled = true; btn.textContent = 'Saving…'; err.textContent = '';
      fetch('/api/vh/claim', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ imvu: v }) })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { if (!r.ok) throw new Error(b.error || 'Could not save.'); return b; }); })
        .then(function () { w.querySelector('.nmq-b').innerHTML = '<h2>All set ✓</h2><p class="nmq-j">Welcome aboard, ' + v.replace(/[<>&]/g, '') + '! Refreshing your card…</p>'; setTimeout(function () { location.reload(); }, 1200); })
        .catch(function (e) { btn.disabled = false; btn.textContent = 'Save'; err.textContent = e.message; });
    });
    setTimeout(function () { input.focus(); }, 50);
  }
  window.claimM = claimM;
  var css = document.createElement('style');
  css.textContent = '#nmq{position:fixed;inset:0;z-index:9999;background:rgba(10,8,30,.6);display:grid;place-items:center;padding:16px}' +
    '.nmq-b{position:relative;width:100%;max-width:420px;background:var(--card);color:var(--tx);border:1px solid var(--bd);border-radius:18px;padding:22px;box-shadow:0 20px 50px rgba(0,0,0,.4)}' +
    '.nmq-b h2{margin:0 0 6px;font-size:19px}.nmq-j{font-style:italic;color:var(--mu);margin:0 0 14px}' +
    '.nmq-x{position:absolute;top:12px;right:12px;width:32px;height:32px;border-radius:50%;border:1px solid var(--bd);background:var(--bg);color:var(--tx);font-size:18px;cursor:pointer}' +
    '.nmq-l{display:grid;gap:4px;font-size:13px;color:var(--mu)}.nmq-l input{font:inherit;font-size:15px;color:var(--tx);background:var(--bg);border:1px solid var(--bd);border-radius:10px;padding:9px 11px}' +
    '.nmq-p{font-size:12.5px;color:var(--mu);margin:8px 0 0}.nmq-p span{color:var(--ac)}.nmq-w{font-size:12px;color:var(--wn);margin:6px 0 0}' +
    '.nmq-a{display:flex;justify-content:flex-end;margin-top:14px}.nmq-s{background:#7c3aed;color:#fff;border:0;border-radius:99px;padding:9px 22px;font:inherit;font-weight:600;cursor:pointer}' +
    '.nmq-e{font-size:13px;color:#dc2626;min-height:1em;margin:8px 0 0}';
  document.head.appendChild(css);
})();
