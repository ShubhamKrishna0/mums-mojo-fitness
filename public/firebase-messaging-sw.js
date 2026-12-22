// Firebase Cloud Messaging Service Worker
// This file is required by Firebase Cloud Messaging SDK
// It handles background push notifications when the app is not in focus

importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.7.1/firebase-messaging-compat.js');

const parameters = new URL(self.location.href).searchParams;
const firebaseConfig = Object.fromEntries(
  ['apiKey', 'appId', 'messagingSenderId', 'projectId'].map(key => [key, parameters.get(key)])
);

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Retrieve an instance of Firebase Messaging so that it can handle background messages
const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Received background message ', payload);
  
  const notificationTitle = payload.notification?.title || 'Moms Fitness Mojo';
  const notificationOptions = {
    body: payload.notification?.body || 'You have a new notification',
    icon: payload.notification?.icon || '/logo-small.png',
    badge: '/logo-small.png',
    data: payload.data || {},
    ...payload.notification
  };

  return self.registration.showNotification(notificationTitle, notificationOptions);
});
