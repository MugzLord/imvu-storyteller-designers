// Connects the Volunteer Hub page to this site's own server (it used to run inside claude.ai).
// It offers the same small "window.claude" interface the page already uses: user, db, assets and downloads.
(() => {
  const HUB = window.HUB = { me: null, error: '', design: null };
  const api = async (path, options = {}) => {
    const response = await fetch(path, { credentials: 'same-origin', cache: 'no-store', ...options });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(body.error || 'Request failed'); error.status = response.status; throw error; }
    return body;
  };
  const post = (path, body) => api(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  HUB.ready = api('/api/me').then((me) => {
    HUB.me = me;
    document.documentElement.classList.toggle('designer', !!me.designer);
    document.documentElement.classList.toggle('guest', !!me.guest);
    if (me.designer) api('/api/my-design').then((data) => { HUB.design = data; dispatchEvent(new Event('hub-design')); }).catch(() => {});
    return me;
  }).catch((error) => {
    HUB.error = error.status === 403 ? 'Your Discord account doesn’t have a volunteer role in the VU server. Ask Toci or Jurye.' : '';
    return null;
  });

  // Shared data: loaded once, then refreshed only when someone comes back to the page or taps (at most once a minute),
  // and right after their own changes. This keeps the free database quiet.
  const listeners = {};
  let data = null, loading = null, lastLoad = 0;
  const snapshot = (name) => ({ docs: (data?.[name] || []).map((doc) => ({ id: doc.id, data: () => doc.data })) });
  const emit = () => Object.entries(listeners).forEach(([name, list]) => list.forEach((fn) => { try { fn(snapshot(name)); } catch (_) {} }));
  const load = (force) => {
    if (!HUB.me) return Promise.resolve();
    if (!force && (loading || Date.now() - lastLoad < 60_000)) return loading || Promise.resolve();
    lastLoad = Date.now();
    loading = api('/api/vh/state').then((next) => { data = next; emit(); }).catch(() => {}).finally(() => { loading = null; });
    return loading;
  };
  const wake = () => { if (document.visibilityState === 'visible') load(false); };
  document.addEventListener('visibilitychange', wake);
  document.addEventListener('pointerdown', wake, { passive: true });

  const collection = (name) => ({
    onSnapshot(fn) {
      (listeners[name] ||= []).push(fn);
      if (data) fn(snapshot(name)); else HUB.ready.then(() => load(true));
      return () => { listeners[name] = listeners[name].filter((item) => item !== fn); };
    },
    doc(id) {
      return {
        set: async (value) => { await post('/api/vh/doc', { collection: name, id, data: value }); await load(true); },
        delete: async () => { await post('/api/vh/doc', { collection: name, id, remove: true }); await load(true); },
      };
    },
  });

  const services = {
    user: async () => {
      const me = await HUB.ready;
      if (!me) return null;
      return { id: async () => me.id, isOwner: async () => !!me.owner, canEdit: async () => !!me.admin };
    },
    db: async () => ((await HUB.ready) ? { collection } : null),
    assets: async () => ((await HUB.ready) ? {
      upload: async (blob) => api('/api/vh/asset', { method: 'POST', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob }),
      delete: async (id) => post('/api/vh/asset-delete', { id }),
    } : null),
    downloads: async () => ({
      save: async ({ filename, data: content }) => {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([content], { type: 'text/calendar' }));
        link.download = filename;
        document.body.appendChild(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 2000);
      },
    }),
  };
  window.claude = { use: (name) => (services[name] ? services[name]() : Promise.resolve(null)) };
  // Page views for the owner's activity log; the same page is counted at most once every 5 minutes per tab.
  HUB.seen = (page) => {
    if (!HUB.me || !/^[a-z0-9:_-]{1,40}$/.test(page || '')) return;
    const key = 'vh_seen_' + page;
    try { if (Date.now() - Number(sessionStorage.getItem(key) || 0) < 300_000) return; sessionStorage.setItem(key, String(Date.now())); } catch (_) {}
    post('/api/vh/seen', { page }).catch(() => {});
  };
  HUB.logout = () => fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).finally(() => location.replace('/'));
})();
