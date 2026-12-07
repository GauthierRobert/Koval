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
  apiKey: 'AIzaSyBc3qpgJZwfLHS7Vsv9EP1nAptS3G6g0zo',
  authDomain: 'koval-prod.firebaseapp.com',
  projectId: 'koval-prod',
  storageBucket: 'koval-prod.firebasestorage.app',
  messagingSenderId: '111644463684',
  appId: '1:111644463684:web:94a5e449360ddd01836211',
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
