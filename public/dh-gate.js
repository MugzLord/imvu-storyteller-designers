// Warning before opening the Design Hub: it is for Storytellers Designers only.
(function () {
  var KEY = 'dh_gate_ok';
  function go(href) { location.href = href || '/design/'; }
  function show(href) {
    var old = document.getElementById('dhg'); if (old) old.remove();
    var w = document.createElement('div');
    w.id = 'dhg';
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'dhg-t');
    w.innerHTML = '<div class="dhg-b"><div class="dhg-i" aria-hidden="true">🎨</div>' +
      '<h2 id="dhg-t">Storytellers Designers only</h2>' +
      '<p>The Design Hub is for members with the <b>Storytellers Designer</b> role.</p>' +
      '<p class="dhg-j">No role, no entry. The door has a bouncer and he doesn\'t take bribes. 😎</p>' +
      '<label class="dhg-c"><input type="checkbox" id="dhg-k"> Don\'t show this again</label>' +
      '<div class="dhg-a"><button type="button" class="dhg-n">Stay here</button><button type="button" class="dhg-y">Open Design Hub</button></div></div>';
    document.body.appendChild(w);
    var close = function () { w.remove(); };
    w.querySelector('.dhg-n').onclick = close;
    w.addEventListener('click', function (e) { if (e.target === w) close(); });
    w.querySelector('.dhg-y').onclick = function () {
      try { if (document.getElementById('dhg-k').checked) localStorage.setItem(KEY, '1'); } catch (e) {}
      go(href);
    };
    document.addEventListener('keydown', function esc(e) { if (e.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
    w.querySelector('.dhg-y').focus();
  }
  document.addEventListener('click', function (e) {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
    var t = e.target.closest && e.target.closest('a[href^="/design/"], [data-t="design"]');
    if (!t) return;
    var seen = false; try { seen = localStorage.getItem(KEY) === '1'; } catch (x) {}
    if (seen) return;
    e.preventDefault(); e.stopPropagation();
    show(t.getAttribute('href'));
  }, true);
  var css = document.createElement('style');
  css.textContent = '#dhg{position:fixed;inset:0;z-index:9999;background:rgba(20,14,30,.6);display:grid;place-items:center;padding:20px}' +
    '.dhg-b{background:var(--card,#fff);color:var(--tx,#241b30);border:1px solid var(--bd,#e6dff0);border-radius:16px;max-width:380px;width:100%;padding:24px;text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.3)}' +
    '.dhg-i{font-size:34px}.dhg-b h2{margin:6px 0 10px;font-size:20px}.dhg-b p{margin:0 0 8px;color:var(--mu,#6e6480);font-size:14px;line-height:1.5}' +
    '.dhg-b p b{color:var(--tx,#241b30)}.dhg-j{font-style:italic}.dhg-c{display:flex;gap:8px;justify-content:center;align-items:center;font-size:13px;color:var(--mu,#6e6480);margin:12px 0 4px}' +
    '.dhg-a{display:flex;gap:10px;margin-top:14px}.dhg-a button{flex:1;padding:11px 12px;border-radius:10px;font:inherit;font-weight:600;cursor:pointer;border:1px solid var(--bd,#e6dff0)}' +
    '.dhg-n{background:transparent;color:var(--tx,#241b30)}.dhg-y{background:#1e3a5f;color:#fff;border-color:#1e3a5f}';
  document.head.appendChild(css);
})();
