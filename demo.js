/* 데모 모드 — config.js의 API_URL이 비어 있을 때만 사용됩니다. 데이터는 이 기기 안에만 저장됩니다. */
window.DemoBackend = (function () {
  'use strict';
  const KEY = 'dc_demo_db_v1';
  let mem = null;
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const day = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  const nowStr = () => { const d = new Date(); return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const uuid = () => (self.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return 'd' + (h >>> 0).toString(16); };

  function seed() {
    const s = {}; for (const t in CORE_TABLES) s[t] = [];
    const ppl = [['M1', '김민수', '01011110001', 'admin'], ['M2', '이준호', '01022220002', 'subadmin'], ['M3', '박성철', '01033330003', 'member'], ['M4', '최영수', '01044440004', 'member']];
    ppl.forEach(p => s.Members.push({ id: p[0], name: p[1], phone: p[2], pinHash: hash(p[2] + ':1234'), role: p[3], status: 'active', createdAt: day(-60) + 'T09:00:00', lastLoginAt: day(-1) + 'T08:00:00', fcmTokens: '[]' }));
    s.Members.push({ id: 'M5', name: '정다운', phone: '01055550005', pinHash: hash('01055550005:1234'), role: 'member', status: 'pending', createdAt: day(-1) + 'T19:20:00', lastLoginAt: '', fcmTokens: '[]' });
    s.Farms.push({ id: 'F1', name: '행복한우농장', ownerName: '홍농부', ownerPhone: '01090001111', zonecode: '17379', roadAddr: '경기 이천시 설성면 예시로 123', jibunAddr: '경기 이천시 설성면 예시리 45-1', detail: '파란 지붕 축사, 마을회관 지나 두 번째 길', memo: '개 조심 · 정액 보관함은 사무실 냉장고', active: 'true', createdBy: 'M1', createdAt: day(-50) });
    s.Farms.push({ id: 'F2', name: '청솔목장', ownerName: '김목장', ownerPhone: '01090002222', zonecode: '59036', roadAddr: '', jibunAddr: '전남 해남군 황산면 예시리 210', detail: '저수지 옆 흰색 우사', memo: '젖소 위주', active: 'true', createdBy: 'M2', createdAt: day(-40) });
    const farm = id => s.Farms.find(f => f.id === id);
    const R = (o) => { const f = farm(o.farmId); s.Requests.push(Object.assign({ mode: 'all', designatedId: '', start: '08:00', end: '17:00', farmName: f.name, zonecode: f.zonecode, roadAddr: f.roadAddr, jibunAddr: f.jibunAddr, detail: f.detail, ownerPhone: f.ownerPhone, memo: '', workerId: '', createdAt: day(-3) + 'T10:00:00', confirmedAt: '', doneAt: '', cancelledAt: '', cancelReason: '', payAmount: '', feeAmount: '', sentAt: '', receivedAt: '' }, o)); };
    R({ id: 'R1', requesterId: 'M1', type: 'urgent', date: day(12), farmId: 'F1', status: 'open', memo: '3번 축사 위주로 봐주세요', createdAt: nowStr() });
    s.Applicants.push({ id: 'A1', requestId: 'R1', memberId: 'M2', status: 'applied', createdAt: nowStr() });
    s.Applicants.push({ id: 'A2', requestId: 'R1', memberId: 'M3', status: 'applied', createdAt: nowStr() });
    R({ id: 'R2', requesterId: 'M2', type: 'normal', date: day(4), farmId: 'F2', status: 'open' });
    R({ id: 'R3', requesterId: 'M3', type: 'normal', date: day(20), farmId: 'F2', status: 'confirmed', workerId: 'M1', confirmedAt: day(-2) + 'T12:00:00', payAmount: '60000', feeAmount: '10000' });
    s.Applicants.push({ id: 'A3', requestId: 'R3', memberId: 'M1', status: 'selected', createdAt: day(-2) + 'T11:00:00' });
    R({ id: 'R4', requesterId: 'M1', type: 'normal', date: day(-5), farmId: 'F1', status: 'done', workerId: 'M4', confirmedAt: day(-8) + 'T12:00:00', doneAt: day(-5) + 'T17:10:00', payAmount: '60000', feeAmount: '10000', sentAt: day(-5) + 'T18:00:00' });
    R({ id: 'R5', requesterId: 'M4', type: 'urgent', date: day(-10), farmId: 'F2', status: 'done', workerId: 'M1', confirmedAt: day(-11) + 'T07:00:00', doneAt: day(-10) + 'T17:00:00', payAmount: '60000', feeAmount: '10000', sentAt: day(-10) + 'T18:00:00', receivedAt: day(-10) + 'T19:00:00' });
    s.Records.push({ id: 'V1', requestId: 'R4', recorderId: 'M4', farmId: 'F1', farmName: '행복한우농장', animalType: '한우', animalId: '002123456789', semen: 'KPN1385', datetime: day(-5) + 'T09:20', round: '1', heat: '정상 발정', memo: '농장주 입회', photos: '[]', createdAt: day(-5) + 'T09:30:00', updatedAt: '' });
    s.Records.push({ id: 'V2', requestId: 'R5', recorderId: 'M1', farmId: 'F2', farmName: '청솔목장', animalType: '젖소', animalId: '002987654321', semen: 'HO-7721', datetime: day(-10) + 'T10:05', round: '2', heat: '약발정', memo: '', photos: '[]', createdAt: day(-10) + 'T10:10:00', updatedAt: '' });
    [-1, 1, 2, 3, 8, 9, 10].forEach((n, i) => s.Shifts.push({ id: 'S' + i, memberId: 'M1', date: day(n), createdAt: day(-20) }));
    s.Notices.push({ id: 'T1', authorId: 'M1', title: '정액 재고 확인', body: '이번 주까지 각자 보유 정액 수량을 단톡에 올려주세요.', createdAt: day(-2) + 'T08:00:00' });
    s.Notifications.push({ id: 'N1', memberId: 'M1', title: '신청 도착', body: '이준호님이 대체근무를 신청했습니다. 선택해 주세요.', link: '#/req/R1', read: '', createdAt: nowStr() });
    s.Notifications.push({ id: 'N2', memberId: 'M1', title: '💰 송금 완료', body: '최영수님이 10,000원을 보냈습니다. 입금을 확인해 주세요.', link: '#/req/R4', read: '', createdAt: day(-5) + 'T18:00:00' });
    s.Notifications.push({ id: 'N3', memberId: 'M1', title: '가입 신청', body: '정다운님이 가입을 신청했습니다. 승인해 주세요.', link: '#/admin', read: '', createdAt: day(-1) + 'T19:20:00' });
    for (const k in CORE_DEFAULT_SETTINGS) s.Settings.push({ key: k, value: CORE_DEFAULT_SETTINGS[k] });
    return s;
  }
  function load() {
    if (mem) return mem;
    try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.Members) { for (const t in CORE_TABLES) s[t] = s[t] || []; mem = s; return mem; } } catch (e) {}
    mem = seed(); save(); return mem;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(mem)); }
    catch (e) { /* 저장 공간 부족 시 메모리에서만 유지 */ }
  }
  const db = {
    all: t => load()[t].map(r => Object.assign({}, r)),
    insert: (t, o) => { load()[t].push(Object.assign({}, o)); save(); },
    update: (t, k, v, p) => { const r = load()[t].find(x => String(x[k]) === String(v)); if (r) { Object.assign(r, p); save(); } },
    remove: (t, k, v) => { const s = load(); s[t] = s[t].filter(x => String(x[k]) !== String(v)); save(); }
  };
  const hooks = { now: nowStr, uuid, hash, saveImage: (d, n) => ({ id: n, url: d }), push: () => [] };
  return {
    call: req => new Promise(res => setTimeout(() => res(coreHandle(req, db, hooks)), 120)),
    people: () => load().Members.filter(m => m.status === 'active').map(m => ({ name: m.name, phone: m.phone, role: m.role })),
    loginAs: phone => { const m = load().Members.find(x => x.phone === phone); const token = uuid(); db.insert('Sessions', { token, memberId: m.id, createdAt: nowStr() }); return token; },
    currentPhone: token => { const s = load().Sessions.find(x => x.token === token); const m = s && load().Members.find(x => x.id === s.memberId); return m ? m.phone : ''; },
    reset: () => { mem = seed(); save(); }
  };
})();
