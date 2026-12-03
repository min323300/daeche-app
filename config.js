// =====================================================================
// 대체근무 앱 설정 — 설치 가이드를 보며 아래 값만 채우면 됩니다.
// API_URL을 비워두면 "데모 모드"로 동작합니다 (휴대폰 안에만 임시 저장).
// =====================================================================
self.APP_CONFIG = {
  // ③단계: Apps Script 웹 앱 URL (https://script.google.com/macros/s/.../exec)
  API_URL: 'https://script.google.com/macros/s/AKfycbydqliQkzf0bSWgwS0L2t_Sl-mBWgOGfHIKS8KQIf_RqDA0tkiMA2ivtSL_CfNitSOUTw/exec',

  // ④단계: Firebase 콘솔 → 프로젝트 설정 → 내 앱(웹) → SDK 설정의 firebaseConfig
  FIREBASE: {
    apiKey: 'AIzaSyBzLO2BeJoytJ_e2vk6BH-ZL3qlF83YBpc',
    authDomain: 'daeche-app.firebaseapp.com',
    projectId: 'daeche-app',
    storageBucket: 'daeche-app.firebasestorage.app',
    messagingSenderId: '58496900766',
    appId: '1:58496900766:web:6701025154142c92b0e58f'
  },

  // ④단계: Firebase 콘솔 → 클라우드 메시징 → 웹 푸시 인증서 → 키 쌍
  VAPID_KEY: 'BEWutD6uS4PSGiJLGluFv5pmwjbe5ujGs75AYuDkg5zpYHbu3bZA3MuB9AwIDNjMAq43CdsdXenwJgjxrkOMgNY'
};
