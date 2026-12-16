self.addEventListener('push', event => {
  const data = event.data?.json() || {};
  const aviso = Number.isSafeInteger(data.aviso) && data.aviso > 0 ? data.aviso : null;
  event.waitUntil(self.registration.showNotification('Plan Bacon', {
    body: data.texto || 'Tienes novedades en tu bandeja.',
    icon: '/brand/avisos-192.png', tag: data.tag, data: { aviso },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const aviso = event.notification.data?.aviso;
  const hash = Number.isSafeInteger(aviso) && aviso > 0 ? '#/notificaciones/' + aviso : '#/notificaciones';
  const url = new URL('/' + hash, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const target = windows.find(client => client.url === url);
    if (target) return target.focus();
    return self.clients.openWindow(url);
  })());
});
