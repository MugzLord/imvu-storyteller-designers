// Keep the hub open in one tab only. A new tab asks if another one is open;
// if so it offers to switch there (or to use this tab instead).
(function () {
  if (!('BroadcastChannel' in window)) return;
  var ch = new BroadcastChannel('imvu-hub-one-tab');
  var id = Math.random().toString(36).slice(2);
  var active = true, box = null;
  function hide() { if (box) { box.remove(); box = null; } }
  function show(kind) {
    hide();
    box = document.createElement('div');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    box.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:grid;place-items:center;padding:20px;background:rgba(12,8,32,.82);font:15px/1.5 system-ui,sans-serif';
    var first = kind === 'new';
    box.innerHTML = '<div style="max-width:380px;width:100%;background:#1b1640;color:#f1ecf8;border:1px solid rgba(167,139,250,.55);border-radius:18px;padding:26px;text-align:center;box-shadow:0 0 30px rgba(124,58,237,.45)">' +
      '<div style="font-size:38px">' + (first ? '👯' : '🚪') + '</div>' +
      '<h2 style="margin:6px 0 10px;font-size:20px">' + (first ? 'Already open in another tab' : 'Opened in another tab') + '</h2>' +
      '<p style="margin:0 0 18px;color:#c9c1e6">' + (first ? 'Easy, tiger. One hub at a time. 🐯 It\'s already open in another tab.' : 'You opened the hub in a newer tab, so this one is taking a nap. 😴 You can close it.') + '</p>' +
      '<div style="display:flex;gap:10px">' +
      ('<button type="button" data-k="close" style="flex:1;padding:11px;border-radius:10px;border:1px solid rgba(167,139,250,.55);background:transparent;color:#f1ecf8;font:inherit;font-weight:600;cursor:pointer">Close this tab</button>') +
      '<button type="button" data-k="here" style="flex:1;padding:11px;border-radius:10px;border:0;background:linear-gradient(135deg,#a855f7,#7c3aed);color:#fff;font:inherit;font-weight:600;cursor:pointer">Use this tab' + (first ? ' instead' : '') + '</button></div>' +
      '<p data-k="msg" style="margin:12px 0 0;font-size:12px;color:#a99dbd"></p></div>';
    box.querySelector('[data-k=here]').onclick = function () { active = true; ch.postMessage({ t: 'take', id: id }); hide(); };
    var c = box.querySelector('[data-k=close]');
    if (c) c.onclick = function () { window.close(); setTimeout(function () { box.querySelector('[data-k=msg]').textContent = 'Your browser won\'t let a website close tabs. Close it with the ✕ on the tab (or Ctrl+W).'; }, 300); };
    (document.body || document.documentElement).appendChild(box);
  }
  ch.onmessage = function (e) {
    var m = e.data || {};
    if (m.id === id) return;
    if (m.t === 'hello' && active) ch.postMessage({ t: 'here', id: id, to: m.id });
    else if (m.t === 'here' && m.to === id && active && pending) { pending = false; active = false; show('new'); }
    else if (m.t === 'take' && active) { active = false; try { window.close(); } catch (x) {} setTimeout(function () { show('old'); }, 150); }
  };
  var pending = true;
  ch.postMessage({ t: 'hello', id: id });
  setTimeout(function () { pending = false; }, 800);
})();
