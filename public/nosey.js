// While the hub is closed, everyone but the owner gets this pop-up. The server refuses their data too.
(function () {
  var shown = false;
  function show(loggedOut) {
    if (shown) return; shown = true;
    var css = document.createElement('style');
    css.textContent =
      '#nosey{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;padding:20px;' +
      'background:rgba(16,12,24,.72);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}' +
      '#nosey .nz{max-width:400px;width:100%;box-sizing:border-box;background:#fff;color:#241b30;border-radius:20px;padding:30px 26px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.35)}' +
      '#nosey .nz-i{font-size:52px;line-height:1}' +
      '#nosey h2{margin:12px 0 10px;font-size:24px;line-height:1.25}' +
      '#nosey p{margin:0 0 10px;color:#5b5068}' +
      '#nosey .nz-j{font-style:italic}' +
      '#nosey .nz-b{display:inline-block;margin-top:8px;background:#7c3aed;color:#fff;border:0;border-radius:12px;padding:12px 22px;font:inherit;font-weight:700;cursor:pointer;text-decoration:none;transition:background .2s}' +
      '#nosey .nz-b:hover{background:#6d28d9}' +
      '#nosey .nz-o{display:block;margin-top:16px;font-size:12px;color:#a99dbd;text-decoration:none}' +
      '#nosey .nz-o:hover{color:#7c3aed}' +
      '@media (prefers-color-scheme:dark){#nosey .nz{background:#221b2e;color:#f1ecf8}#nosey p{color:#a99dbd}}' +
      'html.nosey-on,html.nosey-on body{overflow:hidden!important}';
    document.head.appendChild(css);
    var w = document.createElement('div');
    w.id = 'nosey';
    w.setAttribute('role', 'alertdialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'nz-t');
    w.innerHTML = '<div class="nz"><div class="nz-i" aria-hidden="true">🕵️</div>' +
      '<h2 id="nz-t">Well, well, well… look who’s being nosey 👀</h2>' +
      '<p>This link is <b>not available for you</b>. Not today, not with your fancy Discord roles, not even if you ask nicely.</p>' +
      '<p class="nz-j">There’s nothing to see here anyway. Just an empty room, a suspicious potted plant 🪴 and a very tired bouncer who already saw you peeking.</p>' +
      '<button type="button" class="nz-b">Okay, okay, I’m leaving 🏃💨</button>' +
      (loggedOut ? '<a class="nz-o" href="/api/login?next=/">Not nosey, I’m the boss</a>' : '') +
      '</div>';
    document.documentElement.classList.add('nosey-on');
    document.body.appendChild(w);
    w.querySelector('.nz-b').onclick = function () {
      w.querySelector('p').innerHTML = 'Bye! 👋 And no sneaking back in. We’ll know. 😏';
      w.querySelector('.nz-j').remove();
      this.remove();
    };
  }
  function check() {
    fetch('/api/me', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) {
      if (r.status !== 423) return;
      return r.json().catch(function () { return {}; }).then(function (b) { show(!b.signedIn); });
    }).catch(function () {});
  }
  if (document.body) check(); else document.addEventListener('DOMContentLoaded', check);
})();
