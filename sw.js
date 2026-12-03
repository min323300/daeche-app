/* 서비스워커 — 앱 설치(PWA)와 Firebase 푸시 수신 */
importScripts('./config.js');
var C = self.APP_CONFIG || {};
if (C.FIREBASE && C.FIREBASE.apiKey) {
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js', 'https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
  firebase.initializeApp(C.FIREBASE);
  firebase.messaging();
}
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function () { /* 항상 최신 화면을 네트워크에서 받습니다 */ });
