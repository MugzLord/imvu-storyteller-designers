self.addEventListener('push', (event) => {
  let payload;
  try { payload = event.data?.json(); } catch {}
  event.waitUntil(self.registration.showNotification(payload?.title || 'IMVU Storytellers Designers Hub', {
    body: payload?.body || 'You have new notifications. Sign in to view them.', icon: '/design/assets/hub-logo.png',
    tag: payload?.tag || 'storytellers-hub', data: { target: payload?.target },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = event.notification.data?.target;
  const publication = /^\/design\/\?board=(dtod|shopping)&period=\d{4}-(0[1-9]|1[0-2])$/.test(target);
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
    const match = windows.find((window) => new URL(window.url).origin === self.location.origin);
    if (publication) {
      const client = match ? await match.navigate(target).catch(() => null) : null;
      return client ? client.focus() : self.clients.openWindow(target);
    }
    return match ? match.focus() : self.clients.openWindow('/design/');
  }));
});
