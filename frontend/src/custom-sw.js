/* Import Angular service worker (only present in production builds) */
try {
  importScripts('./ngsw-worker.js');
} catch (e) {
  /* ngsw-worker.js not available in dev mode — ignore */
}

/* Firebase messaging for push notifications */
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/11.0.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'ci',
  authDomain: 'ci',
  projectId: 'ci',
  storageBucket: 'ci',
  messagingSenderId: 'ci',
  appId: 'ci',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  /* The backend sends data-only messages so this handler is the single display
     path. A "notification" payload would also be auto-displayed by the FCM SDK
     and the Angular service worker, duplicating every push. */
  const data = payload.data || {};
  const notificationTitle = data.title || payload.notification?.title || 'Training Planner';
  const notificationOptions = {
    body: data.body || payload.notification?.body || '',
    icon: '/assets/icons/icon-192x192.png',
    data: data,
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  let url = '/';
  if (data.type === 'SESSION_IMPORTED' && data.sessionId) {
    url = '/history/' + data.sessionId;
  } else if (data.type === 'TRAINING_ASSIGNED') {
    url = '/calendar';
  } else if (data.clubId) {
    url = '/clubs/' + data.clubId;
  }

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      const client = windowClients.find((c) => 'focus' in c);
      if (client) {
        client.focus();
        if ('navigate' in client) return client.navigate(url);
        return undefined;
      }
      return clients.openWindow(url);
    }),
  );
});
