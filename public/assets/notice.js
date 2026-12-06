// Notice about the new combined site (still a preview, not official yet).
(function () {
  var NEW = 'https://imvu-volunteers-hub.pages.dev/';
  var bar = document.createElement('div');
  bar.className = 'mv-bar';
  bar.innerHTML = '🚧 A new home is being built: <a target="_blank" rel="noopener"></a> · preview only, not official yet';
  bar.querySelector('a').href = NEW; bar.querySelector('a').textContent = 'imvu-volunteers-hub.pages.dev';
  document.body.prepend(bar);
  var seen = false; try { seen = sessionStorage.getItem('mv_seen') === '1'; } catch (e) {}
  if (seen) return;
  var w = document.createElement('div');
  w.className = 'mv-wrap';
  w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-labelledby', 'mv-t');
  w.innerHTML = '<div class="mv-box"><div class="mv-i" aria-hidden="true">🚧</div>' +
    '<h2 id="mv-t">Psst… we\'re moving house!</h2>' +
    '<p>The Design Hub and the IMVU Volunteers Hub are moving in together at <b>imvu-volunteers-hub.pages.dev</b>.</p>' +
    '<p>It\'s still <b>under construction</b> and waiting for <b>admin approval</b>, so <b>this site stays the official one until further notice</b>.</p>' +
    '<p class="mv-j">Feel free to wander around the new place and suggest things. Just mind the wet paint. 🎨</p>' +
    '<div class="mv-a"><button type="button" class="mv-n">Stay here for now</button><a class="mv-y" target="_blank" rel="noopener">Take a peek →</a></div></div>';
  w.querySelector('.mv-y').href = NEW;
  document.body.appendChild(w);
  var close = function () { try { sessionStorage.setItem('mv_seen', '1'); } catch (e) {} w.remove(); };
  w.querySelector('.mv-n').onclick = close;
  w.querySelector('.mv-y').addEventListener('click', close);
  w.addEventListener('click', function (e) { if (e.target === w) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
})();
