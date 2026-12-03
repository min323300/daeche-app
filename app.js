/* 대체근무 앱 — 화면 (깃허브 페이지용) */
(function () {
'use strict';

const CFG = self.APP_CONFIG || {};
const DEMO = !CFG.API_URL;
const FB_VER = '10.12.2';

// ------------------------------------------------------------------ 유틸
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());
const WK = ['일', '월', '화', '수', '목', '금', '토'];
const parseD = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const dLabel = s => { const d = parseD(s); return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WK[d.getDay()]})`; };
const dShort = s => { const d = parseD(s); return `${d.getMonth() + 1}/${d.getDate()}(${WK[d.getDay()]})`; };
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
const won = n => Number(n || 0).toLocaleString() + '원';
const fmtPhone = p => String(p || '').replace(/^(\d{3})(\d{3,4})(\d{4})$/, '$1-$2-$3');
const dtLabel = s => { if (!s) return ''; const t = String(s); return dShort(t) + (t.length > 10 ? ' ' + t.slice(11, 16) : ''); };
const ago = s => {
  if (!s) return '';
  const t = new Date(String(s).length === 19 ? s + '+09:00' : s).getTime();
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return '방금'; if (m < 60) return m + '분 전';
  const h = Math.floor(m / 60); if (h < 24) return h + '시간 전';
  return dShort(s);
};
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const loadScript = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); });

// ------------------------------------------------------------------ 상태
const S = {
  token: localStorage.getItem('dc_token') || '',
  d: null,
  cal: (() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); })(),
  listTab: 'avail',
  adminTab: 'members',
  settleMonth: today().slice(0, 7),
  rec: null,
  draft: null
};

// ------------------------------------------------------------------ API
async function api(action, params = {}) {
  let j;
  if (DEMO) {
    j = await window.DemoBackend.call({ action, params, token: S.token });
  } else {
    const res = await fetch(CFG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, params, token: S.token }) });
    j = await res.json();
  }
  if (!j.ok) {
    if (/로그인이 필요|사용할 수 없는 계정|승인을 기다/.test(j.error) && S.token) { logout(true); }
    throw new Error(j.error);
  }
  return j.data;
}

async function refresh() {
  S.d = await api('bootstrap');
  updateBadge();
  return S.d;
}

const me = () => S.d.me;
const isAdmin = () => me().role === 'admin' || me().role === 'subadmin';
const member = id => S.d.members.find(m => m.id === id);
const mname = id => (member(id) || {}).name || '(탈퇴 회원)';
const activeMembers = () => S.d.members.filter(m => m.status === 'active');
const reqById = id => S.d.requests.find(r => r.id === id);
const applicantsOf = r => S.d.applicants.filter(a => a.requestId === r.id);
const myApp = r => applicantsOf(r).find(a => a.memberId === me().id);
const canApply = r => r.status === 'open' && r.requesterId !== me().id && (r.mode === 'all' || r.designatedId === me().id);
const roleLabel = r => ({ admin: '관리자', subadmin: '부관리자', member: '회원' }[r] || '회원');

function settleState(r) {
  if (r.status !== 'done') return null;
  if (Number(r.feeAmount) <= 0) return { key: 'ok', label: '정산 완료' };
  if (!r.sentAt) return { key: 'send', label: '송금 대기' };
  if (!r.receivedAt) return { key: 'recv', label: '입금 확인 대기' };
  return { key: 'ok', label: '정산 완료' };
}
function statusChip(r) {
  if (r.status === 'open') {
    const n = applicantsOf(r).filter(a => a.status === 'applied').length;
    return `<span class="chip chip-yellow">${n ? '신청 ' + n + '명' : '모집 중'}</span>`;
  }
  if (r.status === 'confirmed') return `<span class="chip chip-red">확정</span>`;
  if (r.status === 'done') { const s = settleState(r); return `<span class="chip ${s.key === 'ok' ? 'chip-green' : 'chip-orange'}">${s.label}</span>`; }
  return `<span class="chip chip-gray">취소</span>`;
}
const typeChip = r => r.type === 'urgent' ? '<span class="chip chip-urgent">긴급</span>' : '<span class="chip chip-normal">일반</span>';

// ------------------------------------------------------------------ 공통 UI
function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, ms);
}

function modal(html, { full = false } = {}) {
  closeModal();
  const m = document.createElement('div');
  m.className = 'modal-bg'; m.id = 'modal';
  m.innerHTML = `<div class="modal ${full ? 'modal-full' : ''}">${html}</div>`;
  m.addEventListener('click', e => { if (e.target === m) closeModal(); });
  document.body.appendChild(m);
  return m;
}
function closeModal() { const m = $('#modal'); if (m) m.remove(); }

function ask(msg, okLabel = '확인', danger = false) {
  return new Promise(res => {
    const m = modal(`<div class="modal-body"><p class="ask-msg">${msg}</p>
      <div class="row2"><button class="btn btn-ghost" data-x="no">닫기</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-x="ok">${esc(okLabel)}</button></div></div>`);
    m.addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (!x) return; closeModal(); res(x.dataset.x === 'ok'); });
  });
}
function askInput(msg, { placeholder = '', type = 'text', okLabel = '확인', inputmode = '' } = {}) {
  return new Promise(res => {
    const m = modal(`<div class="modal-body"><p class="ask-msg">${msg}</p>
      <input class="input" id="ask-in" type="${type}" placeholder="${esc(placeholder)}" ${inputmode ? `inputmode="${inputmode}"` : ''}>
      <div class="row2 mt"><button class="btn btn-ghost" data-x="no">닫기</button><button class="btn btn-primary" data-x="ok">${esc(okLabel)}</button></div></div>`);
    setTimeout(() => $('#ask-in').focus(), 50);
    m.addEventListener('click', e => { const x = e.target.closest('[data-x]'); if (!x) return; const v = $('#ask-in').value; closeModal(); res(x.dataset.x === 'ok' ? v : null); });
  });
}

async function run(fn, okMsg) {
  const btns = $$('button'); btns.forEach(b => b.disabled = true);
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
  catch (e) { toast('⚠️ ' + e.message, 3500); throw e; }
  finally { btns.forEach(b => b.disabled = false); }
}

function updateBadge() {
  const b = $('#badge-noti');
  if (b) { b.textContent = S.d.unread || ''; b.style.display = S.d && S.d.unread ? '' : 'none'; }
}

function page({ title, back, tab, body, right = '' }) {
  const demoBar = DEMO ? demoBarHtml() : '';
  const tabs = [
    ['home', '#/', '🏠', '홈'], ['cal', '#/cal', '📅', '달력'], ['list', '#/list', '📝', '요청/신청'], ['me', '#/me', '👤', '내 정보']
  ];
  $('#app').innerHTML = `${demoBar}
  <header class="top">
    ${back ? `<button class="icon-btn" data-act="back" aria-label="뒤로">‹</button>` : '<span class="w36"></span>'}
    <h1>${esc(title)}</h1>
    <div class="top-right">${right}<a class="icon-btn bell" href="#/notifications" aria-label="알림">🔔<b id="badge-noti" class="badge"></b></a></div>
  </header>
  <main class="content">${body}</main>
  <nav class="tabbar">${tabs.map(t => `<a href="${t[1]}" class="${tab === t[0] ? 'on' : ''}"><span>${t[2]}</span>${t[3]}</a>`).join('')}</nav>`;
  updateBadge();
  window.scrollTo(0, 0);
}

function loading() { $('#app').innerHTML = (DEMO ? demoBarHtml() : '') + '<div class="loading"><div class="spin"></div></div>'; }

// ------------------------------------------------------------------ 데모 바
function demoBarHtml() {
  if (!DEMO || !window.DemoBackend) return '';
  const list = window.DemoBackend.people();
  const cur = window.DemoBackend.currentPhone(S.token);
  return `<div class="demo-bar">🧪 데모 · 이 사람으로 보기
    <select data-change="demo-switch">${list.map(p => `<option value="${p.phone}" ${p.phone === cur ? 'selected' : ''}>${esc(p.name)}${p.role !== 'member' ? ' (' + roleLabel(p.role) + ')' : ''}</option>`).join('')}</select>
    <button data-act="demo-reset">초기화</button></div>`;
}

// ------------------------------------------------------------------ 라우터
async function route() {
  closeModal();
  if (!S.token) return renderAuth();
  try { if (!S.d) { loading(); await refresh(); } }
  catch (e) { if (!S.token) return renderAuth(); $('#app').innerHTML = `<div class="loading"><p>${esc(e.message)}</p><button class="btn btn-primary" onclick="location.reload()">다시 시도</button></div>`; return; }
  const [path, qs] = location.hash.replace(/^#/, '').split('?');
  const parts = path.split('/').filter(Boolean);
  const q = new URLSearchParams(qs || '');
  const v = parts[0] || '';
  try {
    if (v === '') return viewHome();
    if (v === 'cal') return viewCal();
    if (v === 'new') return viewNew(q);
    if (v === 'req') return viewReq(parts[1]);
    if (v === 'list') return viewList();
    if (v === 'rec') return viewRecForm(parts[1], parts[2]);
    if (v === 'note') return viewNoteForm(parts[1], parts[2]);
    if (v === 'notes') return viewNotesHome();
    if (v === 'notifications') return viewNoti();
    if (v === 'settle') return viewSettle();
    if (v === 'members') return viewMembers();
    if (v === 'me') return viewMe();
    if (v === 'admin') return isAdmin() ? viewAdmin() : (location.hash = '#/');
    if (v === 'animal') return viewAnimal(parts[1]);
    location.hash = '#/';
  } catch (e) { toast('⚠️ ' + e.message); }
}
window.addEventListener('hashchange', route);

// ------------------------------------------------------------------ 로그인 / 가입
async function renderAuth(mode) {
  let info = { appName: '대체근무', hasMembers: true };
  try { info = await api('publicInfo'); } catch (e) {}
  mode = mode || (info.hasMembers ? 'login' : 'join');
  $('#app').innerHTML = `${DEMO ? demoBarHtml() : ''}
  <div class="auth">
    <div class="auth-hero"><div class="logo">🐄</div><h1>${esc(info.appName)}</h1><p>농장 기술자 대체근무</p></div>
    ${info.hasMembers ? `<div class="seg"><button class="${mode === 'login' ? 'on' : ''}" data-act="auth-mode" data-m="login">로그인</button><button class="${mode === 'join' ? 'on' : ''}" data-act="auth-mode" data-m="join">가입 신청</button></div>`
      : `<div class="notice-box">처음 가입하는 분이 <b>관리자</b>가 됩니다.</div>`}
    <form id="auth-form" class="card form">
      ${mode === 'join' ? `<label>이름<input class="input" name="name" autocomplete="name" required></label>` : ''}
      <label>휴대폰 번호<input class="input" name="phone" type="tel" inputmode="tel" autocomplete="off" placeholder="010-0000-0000" required></label>
      <label>비밀번호 (숫자 4~6자리)<input class="input" name="pin" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{4,6}" autocomplete="new-password" required></label>
      ${mode === 'join' && info.hasMembers ? `<label>초대코드<input class="input" name="inviteCode" inputmode="numeric" placeholder="관리자에게 받은 코드" required></label>` : ''}
      <button class="btn btn-primary btn-lg" type="submit">${mode === 'join' ? '가입 신청' : '로그인'}</button>
    </form>
  </div>`;
  // 크롬이 다른 사이트의 저장된 아이디/비밀번호를 채워 넣으면 지웁니다.
  const clearAutofill = () => {
    const f = $('#auth-form'); if (!f) return;
    if (f.phone.value && !/^[0-9\-\s]+$/.test(f.phone.value)) { f.phone.value = ''; f.pin.value = ''; }
    if (f.pin.value && !/^[0-9]{0,6}$/.test(f.pin.value)) f.pin.value = '';
  };
  [100, 500, 1200].forEach(ms => setTimeout(clearAutofill, ms));
  $('#auth-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    try {
      if (mode === 'join') {
        const r = await run(() => api('auth.join', f));
        if (r.status === 'pending') { await ask('가입 신청이 완료됐습니다.<br>관리자가 승인하면 로그인할 수 있어요.', '확인'); return renderAuth('login'); }
      }
      const r = await run(() => api('auth.login', { phone: f.phone, pin: f.pin }));
      if (r.pending) return ask('아직 관리자 승인 전입니다.<br>승인되면 알려드릴게요.', '확인');
      S.token = r.token; localStorage.setItem('dc_token', r.token);
      S.d = null; location.hash = '#/'; await route();
      autoPush();
    } catch (err) {}
  });
}

function logout(silent) {
  S.token = ''; S.d = null; localStorage.removeItem('dc_token');
  if (!silent) api('auth.logout').catch(() => {});
  location.hash = '#/'; renderAuth('login');
}

// ------------------------------------------------------------------ 홈
function viewHome() {
  const m = me(); const t = today();
  const rs = S.d.requests;
  const myWork = rs.filter(r => r.workerId === m.id && r.status === 'confirmed' && r.date >= t).sort((a, b) => a.date.localeCompare(b.date));
  const waiting = rs.filter(r => r.requesterId === m.id && r.status === 'open' && applicantsOf(r).some(a => a.status === 'applied'));
  const avail = rs.filter(r => canApply(r) && r.date >= t && !(myApp(r) && myApp(r).status === 'applied'));
  const settleTodo = rs.filter(r => { const s = settleState(r); return s && ((s.key === 'send' && r.workerId === m.id) || (s.key === 'recv' && r.requesterId === m.id)); });
  const notice = S.d.notices[0];
  const pending = isAdmin() ? S.d.members.filter(x => x.status === 'pending').length : 0;
  const alerts = [];
  if (pending) alerts.push(`<a class="alert alert-blue" href="#/admin">👥 가입 승인 대기 ${pending}명</a>`);
  avail.filter(r => r.type === 'urgent').forEach(r => alerts.push(`<a class="alert alert-red" href="#/req/${r.id}">🚨 긴급 요청 · ${dShort(r.date)} ${esc(r.farmName)} <b>신청하기 ›</b></a>`));
  waiting.forEach(r => alerts.push(`<a class="alert alert-yellow" href="#/req/${r.id}">🙋 ${dShort(r.date)} 요청에 신청자가 있어요 <b>선택하기 ›</b></a>`));
  settleTodo.forEach(r => alerts.push(`<a class="alert alert-orange" href="#/req/${r.id}">💰 ${dShort(r.date)} ${settleState(r).key === 'send' ? mname(r.requesterId) + '님께 ' + won(r.feeAmount) + ' 송금' : '입금 확인'} <b>처리 ›</b></a>`));
  page({ title: S.d.settings.appName, tab: 'home', body: `
    <div class="hero"><div><small>안녕하세요</small><h2>${esc(m.name)}님 ${m.role !== 'member' ? `<span class="chip chip-blue">${roleLabel(m.role)}</span>` : ''}</h2></div><div class="hero-ico">🌾</div></div>
    ${notice ? `<div class="notice-box">📢 <b>${esc(notice.title)}</b> ${esc(notice.body)}</div>` : ''}
    ${alerts.join('')}
    ${myWork.length ? `<div class="card card-blue"><div class="card-h">다가오는 내 대체근무</div>${myWork.slice(0, 3).map(r => `<a class="mini" href="#/req/${r.id}"><b>${dShort(r.date)}</b> ${r.start}~${r.end} · ${esc(r.farmName)} <span class="muted">(${esc(mname(r.requesterId))}님 대신)</span></a>`).join('')}</div>` : ''}
    <a href="#/notes" class="memo-cta"><span>📝</span><div><b>근무 메모 남기기</b><small>${myWorksForNote().filter(r => r.date === t).length ? '오늘 근무 ' + myWorksForNote().filter(r => r.date === t).length + '건 · ' : ''}글 + 사진으로 농장 상황 기록</small></div><i>›</i></a>
    <div class="tiles">
      <a href="#/cal" class="tile"><span>📅</span>달력 보기<small>(2개월)</small></a>
      <a href="#/new" class="tile"><span class="plus">✚</span>대체 근무 요청<small>(쉬는 날 등록)</small></a>
      <a href="#/notifications" class="tile"><span>🔔</span>내 알림${S.d.unread ? `<b class="tile-badge">${S.d.unread}</b>` : ''}</a>
      <a href="#/list" class="tile"><span>📋</span>요청·신청 현황${avail.length ? `<b class="tile-badge">${avail.length}</b>` : ''}</a>
      <a href="#/settle" class="tile"><span>💰</span>정산 내역</a>
      <a href="#/members" class="tile"><span>👥</span>회원 목록</a>
    </div>
    ${installBtnHtml()}
    ${isAdmin() ? `<a class="btn btn-dark btn-block mt" href="#/admin">⚙️ 관리자 페이지</a>` : ''}
  ` });
}

// ------------------------------------------------------------------ 달력
function dayInfo(date) {
  const id = me().id;
  const R = S.d.requests.filter(r => r.date === date && r.status !== 'cancelled');
  const mine = R.filter(r => r.requesterId === id);
  let cls = '';
  if (mine.some(r => r.status !== 'open')) cls = 'd-red';
  else if (mine.length) cls = 'd-yellow';
  else if (R.some(r => r.workerId === id)) cls = 'd-blue';
  else if (S.d.shifts.some(s => s.memberId === id && s.date === date)) cls = 'd-green';
  const dot = R.some(r => canApply(r));
  return { cls, dot };
}
function monthHtml(base) {
  const y = base.getFullYear(), mo = base.getMonth();
  const first = new Date(y, mo, 1).getDay(), days = new Date(y, mo + 1, 0).getDate();
  const t = today();
  let cells = '';
  for (let i = 0; i < first; i++) cells += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const date = `${y}-${pad(mo + 1)}-${pad(d)}`;
    const { cls, dot } = dayInfo(date);
    const wd = (first + d - 1) % 7;
    cells += `<button class="day ${cls} ${wd === 0 ? 'sun' : wd === 6 ? 'sat' : ''} ${date === t ? 'today' : ''}" data-act="day" data-date="${date}">${d}${dot ? '<i class="dot"></i>' : ''}</button>`;
  }
  return `<div class="card cal"><div class="cal-h">${y}년 ${mo + 1}월</div>
    <div class="cal-grid wk">${WK.map((w, i) => `<span class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</span>`).join('')}</div>
    <div class="cal-grid">${cells}</div></div>`;
}
function viewCal() {
  const b = S.cal, b2 = new Date(b.getFullYear(), b.getMonth() + 1, 1);
  page({ title: '달력 (2개월)', back: true, tab: 'cal', body: `
    <div class="cal-nav"><button class="icon-btn" data-act="cal-move" data-n="-1">‹</button><b>${b.getFullYear()}.${b.getMonth() + 1} ~ ${b2.getFullYear()}.${b2.getMonth() + 1}</b><button class="icon-btn" data-act="cal-move" data-n="1">›</button></div>
    ${monthHtml(b)}${monthHtml(b2)}
    <div class="legend"><span><i class="lg d-green"></i>내 근무</span><span><i class="lg d-blue"></i>대체 근무(내가 일함)</span><span><i class="lg d-yellow"></i>대체 요청(신청 중)</span><span><i class="lg d-red"></i>대체 확정</span><span><i class="dot dot-inline"></i>신청 가능한 요청</span></div>
    <p class="hint">날짜를 누르면 내 근무일 표시, 그날 요청 보기, 대체 요청을 할 수 있어요.</p>` });
}
function daySheet(date) {
  const id = me().id;
  const R = S.d.requests.filter(r => r.date === date && r.status !== 'cancelled');
  const shift = S.d.shifts.some(s => s.memberId === id && s.date === date);
  modal(`<div class="modal-body"><h3>${dLabel(date)}</h3>
    <button class="btn ${shift ? 'btn-green' : 'btn-ghost'} btn-block" data-act="shift" data-date="${date}">${shift ? '✓ 내 근무일 (누르면 해제)' : '내 근무일로 표시'}</button>
    ${R.length ? `<div class="list mt">${R.map(reqItem).join('')}</div>` : '<p class="muted center mt">이 날 요청이 없습니다.</p>'}
    ${date >= today() ? `<a class="btn btn-primary btn-block mt" href="#/new?date=${date}">＋ 이 날 대체 근무 요청</a>` : ''}
  </div>`);
}

// ------------------------------------------------------------------ 요청 등록
function farmOptions(sel) {
  return S.d.farms.map(f => `<option value="${f.id}" ${f.id === sel ? 'selected' : ''}>${esc(f.name)}${f.roadAddr || f.jibunAddr ? ' (' + esc(shortAddr(f)) + ')' : ''}</option>`).join('');
}
function shortAddr(f) { const a = (f.roadAddr || f.jibunAddr || '').split(' '); return a.slice(0, 2).join(' '); }
function addrBlock(f) {
  if (!f) return '';
  return `<div class="addr">
    ${f.zonecode ? `<div><span class="tag">우편번호</span> ${esc(f.zonecode)}</div>` : ''}
    ${f.roadAddr ? `<div><span class="tag">도로명</span> ${esc(f.roadAddr)}</div>` : ''}
    ${f.jibunAddr ? `<div><span class="tag">지번</span> ${esc(f.jibunAddr)}</div>` : ''}
    ${f.detail ? `<div class="addr-detail">📍 ${esc(f.detail)}</div>` : ''}
  </div>`;
}
function viewNew(q) {
  const d = S.draft || { type: 'normal', mode: 'all', date: q.get('date') || addDays(today(), 1), start: '08:00', end: '17:00', farmId: (S.d.farms[0] || {}).id || '', memo: '', designatedId: '' };
  S.draft = d;
  const others = activeMembers().filter(x => x.id !== me().id);
  page({ title: '대체 근무 요청', back: true, tab: 'list', body: `
  <form id="req-form" class="form">
    <div class="card"><div class="card-h">요청 유형</div>
      <label class="opt ${d.type === 'normal' ? 'on' : ''}"><input type="radio" name="type" value="normal" ${d.type === 'normal' ? 'checked' : ''}> <b>일반 요청</b> <small>(미리 쉬는 날 등록)</small></label>
      <label class="opt opt-red ${d.type === 'urgent' ? 'on' : ''}"><input type="radio" name="type" value="urgent" ${d.type === 'urgent' ? 'checked' : ''}> <b>긴급 요청</b> <small>(급한 대체 인력 필요 · 푸시 알림)</small></label>
    </div>
    <div class="card"><div class="card-h">요청 방식</div>
      <label class="opt ${d.mode === 'all' ? 'on' : ''}"><input type="radio" name="mode" value="all" ${d.mode === 'all' ? 'checked' : ''}> <b>전체 회원에게 요청</b> <small>(회원 모두에게 알림)</small></label>
      <label class="opt ${d.mode === 'designate' ? 'on' : ''}"><input type="radio" name="mode" value="designate" ${d.mode === 'designate' ? 'checked' : ''}> <b>특정 기술자 지목</b> <small>(한 명에게 먼저 요청)</small></label>
      <select class="input ${d.mode === 'designate' ? '' : 'hide'}" name="designatedId" id="desig"><option value="">기술자 선택</option>${others.map(o => `<option value="${o.id}" ${o.id === d.designatedId ? 'selected' : ''}>${esc(o.name)}</option>`).join('')}</select>
    </div>
    <div class="card"><div class="card-h">요청 정보</div>
      <label>📅 날짜<input class="input" type="date" name="date" value="${d.date}" min="${today()}" required></label>
      <div class="row2"><label>🕗 시작<input class="input" type="time" name="start" value="${d.start}" required></label><label>🕔 종료<input class="input" type="time" name="end" value="${d.end}" required></label></div>
      <label>📍 농장
        <div class="row-sel"><select class="input" name="farmId" id="farm-sel" required><option value="">농장 선택</option>${farmOptions(d.farmId)}</select>
        <button type="button" class="btn btn-ghost" data-act="farm-new">＋ 새 농장</button></div></label>
      <div id="farm-preview">${addrBlock(S.d.farms.find(f => f.id === d.farmId))}</div>
      <label>메모 (선택)<textarea class="input" name="memo" rows="2" placeholder="예: 3번 축사 위주, 정액은 냉장고 보관">${esc(d.memo)}</textarea></label>
    </div>
    <button class="btn btn-primary btn-lg btn-block" type="submit">요청 등록</button>
  </form>` });
  const form = $('#req-form');
  form.addEventListener('change', () => {
    const f = Object.fromEntries(new FormData(form));
    Object.assign(d, f);
    $$('.opt', form).forEach(l => l.classList.toggle('on', $('input', l).checked));
    $('#desig').classList.toggle('hide', f.mode !== 'designate');
    $('#farm-preview').innerHTML = addrBlock(S.d.farms.find(x => x.id === f.farmId));
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    if (f.end <= f.start) return toast('종료 시간이 시작보다 늦어야 해요.');
    const ok = await ask(`${f.type === 'urgent' ? '<b class="red">긴급</b> ' : ''}${dLabel(f.date)} ${f.start}~${f.end}<br>${esc((S.d.farms.find(x => x.id === f.farmId) || {}).name || '')}<br><br>${f.mode === 'all' ? '전체 회원에게' : esc(mname(f.designatedId)) + '님께'} 요청할까요?`, '요청 등록');
    if (!ok) return;
    try {
      const r = await run(() => api('request.create', f), '요청을 등록했습니다.');
      S.draft = null; await refresh(); location.hash = '#/req/' + r.id;
    } catch (err) {}
  });
}

// ------------------------------------------------------------------ 농장 등록 (우편번호 검색)
function farmModal(farm, onSaved) {
  const f = Object.assign({ name: '', ownerName: '', ownerPhone: '', zonecode: '', roadAddr: '', jibunAddr: '', detail: '', memo: '' }, farm || {});
  const hasPostcode = !!(window.daum && window.daum.Postcode);
  const m = modal(`<div class="modal-body"><h3>${f.id ? '농장 수정' : '새 농장 등록'}</h3>
    <form id="farm-form" class="form">
      <label>농장 이름<input class="input" name="name" value="${esc(f.name)}" placeholder="예: 행복한우농장" required></label>
      <div class="addr-box">
        <button type="button" class="btn btn-primary btn-block" id="pc-btn">🔍 주소 검색 (우편번호)</button>
        <div id="pc-wrap" class="pc-wrap hide"></div>
        <div class="row2 mt"><input class="input" name="zonecode" value="${esc(f.zonecode)}" placeholder="우편번호" ${hasPostcode ? 'readonly' : ''}><span></span></div>
        <input class="input" name="roadAddr" value="${esc(f.roadAddr)}" placeholder="도로명 주소" ${hasPostcode ? 'readonly' : ''}>
        <input class="input" name="jibunAddr" value="${esc(f.jibunAddr)}" placeholder="지번 주소" ${hasPostcode ? 'readonly' : ''}>
        ${hasPostcode ? '' : '<p class="hint red">주소 검색을 불러오지 못했어요(데모 미리보기 환경). 실제 앱에서는 검색으로만 입력됩니다.</p>'}
      </div>
      <label>상세 위치 (찾아가는 방법)<input class="input" name="detail" value="${esc(f.detail)}" placeholder="예: 파란 지붕 축사, 마을회관 지나 두 번째 길"></label>
      <div class="row2"><label>농장주<input class="input" name="ownerName" value="${esc(f.ownerName)}"></label><label>농장 연락처<input class="input" name="ownerPhone" inputmode="tel" value="${esc(fmtPhone(f.ownerPhone))}"></label></div>
      <label>메모<input class="input" name="memo" value="${esc(f.memo)}" placeholder="예: 개 조심, 정액 보관 위치"></label>
      <div class="row2 mt"><button type="button" class="btn btn-ghost" data-x="close">닫기</button><button class="btn btn-primary" type="submit">저장</button></div>
    </form></div>`, { full: true });
  const form = $('#farm-form');
  $('[data-x=close]', m).onclick = closeModal;
  $('#pc-btn').onclick = () => {
    if (!(window.daum && window.daum.Postcode)) return toast('주소 검색을 불러오지 못했습니다. 인터넷 연결을 확인하세요.');
    const wrap = $('#pc-wrap'); wrap.classList.remove('hide'); wrap.innerHTML = '';
    new window.daum.Postcode({
      oncomplete: data => {
        form.zonecode.value = data.zonecode;
        form.roadAddr.value = data.roadAddress || data.autoRoadAddress || '';
        form.jibunAddr.value = data.jibunAddress || data.autoJibunAddress || '';
        wrap.classList.add('hide'); wrap.innerHTML = '';
        form.detail.focus();
      },
      width: '100%', height: '100%'
    }).embed(wrap);
  };
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(form));
    if (f.id) v.id = f.id;
    try {
      const saved = await run(() => api('farm.save', { farm: v }), '농장을 저장했습니다.');
      closeModal(); await refresh(); onSaved && onSaved(saved);
    } catch (err) {}
  });
}

// ------------------------------------------------------------------ 요청 상세
function navButtons(r) {
  const addr = r.roadAddr || r.jibunAddr;
  if (!addr) return '';
  const q = encodeURIComponent(addr);
  return `<div class="row2 mt"><a class="btn btn-kakao" href="https://map.kakao.com/link/search/${q}" target="_blank" rel="noopener">카카오맵 길찾기</a><a class="btn btn-naver" href="https://map.naver.com/p/search/${q}" target="_blank" rel="noopener">네이버지도 길찾기</a></div>`;
}
function callBtn(phone, label) { return phone ? `<a class="btn btn-ghost btn-sm" href="tel:${esc(phone)}">📞 ${esc(label)}</a>` : ''; }

async function viewReq(id) {
  if (!reqById(id)) await refresh();
  const r = reqById(id);
  if (!r) { toast('요청을 찾을 수 없습니다.'); location.hash = '#/list'; return; }
  const m = me(), mine = r.requesterId === m.id, worker = r.workerId === m.id, admin = isAdmin();
  const apps = applicantsOf(r);
  const applied = apps.filter(a => a.status === 'applied');
  const myA = myApp(r);
  const involved = mine || worker || admin;
  let records = [], notes = [];
  if ((r.status === 'confirmed' || r.status === 'done') && involved) {
    [records, notes] = await Promise.all([api('records.list', { requestId: r.id }).catch(() => []), api('notes.list', { requestId: r.id }).catch(() => [])]);
  }
  const reqer = member(r.requesterId) || {}, wk = member(r.workerId) || {};
  let action = '';

  if (r.status === 'open') {
    if (mine || admin) {
      action += `<div class="card"><div class="card-h">신청자 (${applied.length}명)</div>
        ${applied.length ? applied.map(a => `<div class="app-row"><span class="avatar">${esc(mname(a.memberId)[0])}</span><b>${esc(mname(a.memberId))}님</b><span class="muted small">${ago(a.createdAt)}</span><button class="btn btn-primary btn-sm" data-act="select" data-id="${r.id}" data-m="${a.memberId}">선택</button></div>`).join('')
          : `<p class="muted">아직 신청자가 없습니다.${r.mode === 'designate' ? ' 지목한 기술자의 답을 기다리는 중이에요.' : ''}</p>`}
        ${apps.filter(a => a.status === 'declined').map(a => `<p class="small red">✕ ${esc(mname(a.memberId))}님이 거절했습니다.</p>`).join('')}
        ${r.mode === 'designate' ? `<button class="btn btn-ghost btn-block mt" data-act="openAll" data-id="${r.id}">전체 회원에게 요청으로 바꾸기</button>` : ''}
      </div>`;
    }
    if (!mine) {
      if (canApply(r)) {
        if (myA && myA.status === 'applied') action += `<div class="card center"><p>✅ 신청했습니다. 요청자의 선택을 기다리는 중이에요.</p><button class="btn btn-ghost" data-act="unapply" data-id="${r.id}">신청 취소</button></div>`;
        else action += `<div class="row2">${r.mode === 'designate' ? `<button class="btn btn-ghost btn-lg" data-act="decline" data-id="${r.id}">거절</button>` : ''}<button class="btn btn-primary btn-lg ${r.mode === 'designate' ? '' : 'btn-block'}" data-act="apply" data-id="${r.id}">대체근무 신청하기</button></div>`;
      } else if (!admin) action += `<p class="muted center">다른 기술자에게 지목된 요청입니다.</p>`;
    }
    if (mine || admin) action += `<button class="btn btn-ghost-red btn-block mt" data-act="cancel" data-id="${r.id}">요청 취소${!mine ? ' (관리자)' : ''}</button>`;
  }

  if (r.status === 'confirmed' || r.status === 'done') {
    action += `<div class="card card-green"><div class="card-h">✅ 대체 근무 확정</div>
      <div class="kv"><span>근무자</span><b>${esc(wk.name || '')}</b>${!worker ? callBtn(wk.phone, '전화') : ''}</div>
      <div class="kv"><span>요청자</span><b>${esc(reqer.name || '')}</b>${!mine ? callBtn(reqer.phone, '전화') : ''}</div>
    </div>`;
    const st = settleState(r);
    action += `<div class="card"><div class="card-h">💰 정산 ${st ? `<span class="chip ${st.key === 'ok' ? 'chip-green' : 'chip-orange'}">${st.label}</span>` : '(근무 후)'}</div>
      <div class="settle-line">${esc(wk.name)} <b>${won(r.payAmount)}</b> 수령 → ${esc(reqer.name)}님께 <b>${won(r.feeAmount)}</b> 송금</div>
      ${(mine || worker || admin) && !r.sentAt ? `<button class="link-btn" data-act="amounts" data-id="${r.id}">금액 수정</button>` : ''}
      ${r.status === 'done' && Number(r.feeAmount) > 0 ? `<div class="steps">
        <div class="step on">① 근무 완료<small>${dtLabel(r.doneAt)}</small></div>
        <div class="step ${r.sentAt ? 'on' : ''}">② 송금 완료<small>${r.sentAt ? dtLabel(r.sentAt) : '근무자'}</small></div>
        <div class="step ${r.receivedAt ? 'on' : ''}">③ 입금 확인<small>${r.receivedAt ? dtLabel(r.receivedAt) : '요청자'}</small></div></div>` : ''}
      ${r.status === 'confirmed' && (mine || worker || admin) ? `<button class="btn btn-primary btn-block mt" data-act="complete" data-id="${r.id}">근무 완료 처리</button>` : ''}
      ${r.status === 'done' && !r.sentAt && Number(r.feeAmount) > 0 && (worker || admin) ? `<button class="btn btn-orange btn-block mt" data-act="sent" data-id="${r.id}">${esc(reqer.name)}님께 ${won(r.feeAmount)} 송금했어요${!worker ? ' (관리자)' : ''}</button>` : ''}
      ${r.status === 'done' && r.sentAt && !r.receivedAt && (mine || admin) ? `<button class="btn btn-green btn-block mt" data-act="received" data-id="${r.id}">입금 확인했어요${!mine ? ' (관리자)' : ''}</button>` : ''}
    </div>`;
    if (involved) {
      action += `<div class="card"><div class="card-h">📝 근무 메모 (${notes.length}건)</div>
        ${notes.map(noteCard).join('') || '<p class="muted">농장 상황, 전달사항, 특이사항을 사진과 함께 남겨 주세요.</p>'}
        <a class="btn btn-ghost btn-block mt" href="#/note/${r.id}">＋ 근무 메모 남기기</a></div>`;
      action += `<div class="card"><div class="card-h">🐄 인공수정 기록 (${records.length}건)</div>
        ${records.map(recCard).join('') || '<p class="muted">아직 기록이 없습니다.</p>'}
        <a class="btn btn-primary btn-block mt" href="#/rec/${r.id}">＋ 수정 기록 추가</a></div>`;
    }
    if (r.status === 'confirmed' && (mine || admin)) action += `<button class="btn btn-ghost-red btn-block" data-act="cancel" data-id="${r.id}">확정 취소${!mine ? ' (관리자)' : ''}</button>`;
    if (r.status === 'done' && admin) action += `<button class="btn btn-ghost-red btn-block" data-act="cancel" data-id="${r.id}">근무 기록 취소 (관리자)</button>`;
  }
  if (r.status === 'cancelled') action += `<div class="card center muted">취소된 요청입니다.${r.cancelReason ? '<br>사유: ' + esc(r.cancelReason) : ''}</div>`;

  page({ title: '대체 요청 상세', back: true, tab: 'list', body: `
    <div class="card">
      <div class="chips">${typeChip(r)} ${statusChip(r)} ${r.mode === 'designate' ? `<span class="chip chip-gray">지목: ${esc(mname(r.designatedId))}</span>` : ''}</div>
      <h2 class="big-date">${dLabel(r.date)}</h2>
      <div class="big-time">${r.start} ~ ${r.end}</div>
      <div class="farm-name">📍 ${esc(r.farmName)}</div>
      ${addrBlock(r)}
      ${navButtons(r)}
      <div class="row-wrap mt">${callBtn(r.ownerPhone, '농장 전화')}</div>
      ${r.memo ? `<div class="memo">📝 ${esc(r.memo)}</div>` : ''}
      <div class="kv mt"><span>요청자</span><b>${esc(reqer.name || '')}</b><span class="muted small">${ago(r.createdAt)}</span></div>
    </div>
    ${action}` });
}

function myWorksForNote() {
  const id = me().id;
  return S.d.requests.filter(r => (r.status === 'confirmed' || r.status === 'done') && (r.workerId === id || r.requesterId === id));
}
function viewNotesHome() {
  const t = today();
  const list = myWorksForNote();
  const todays = list.filter(r => r.date === t);
  const upcoming = list.filter(r => r.date > t).sort((a, b) => a.date.localeCompare(b.date));
  const past = list.filter(r => r.date < t).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 20);
  const row = r => `<div class="item"><div class="item-l"><b>${dShort(r.date)}</b><small>${r.start}~${r.end}</small></div>
    <div class="item-m"><div>${esc(r.farmName)}</div><small class="muted">${r.workerId === me().id ? esc(mname(r.requesterId)) + '님 대신 근무' : esc(mname(r.workerId)) + '님이 근무'}</small></div>
    <div class="item-r"><a class="btn btn-primary btn-sm" href="#/note/${r.id}">메모 쓰기</a></div></div>`;
  const sec = (title, arr) => arr.length ? `<div class="card-h mt">${title}</div>${arr.map(row).join('')}` : '';
  page({ title: '근무 메모', back: true, tab: 'home', body: `
    <p class="hint">메모를 남길 근무를 고르세요. 확정된 근무만 보여요. 저장한 메모는 근무 상세 화면에서 볼 수 있어요.</p>
    ${sec('📍 오늘 근무', todays)}${sec('다가오는 근무', upcoming)}${sec('지난 근무', past)}
    ${list.length ? '' : '<div class="card center muted pad">아직 확정된 근무가 없어요.<br>대체 근무가 확정되면 여기에서 메모를 남길 수 있어요.</div>'}` });
}

function noteCard(n) {
  const photos = Array.isArray(n.photos) ? n.photos : [];
  const canEdit = n.authorId === me().id || isAdmin();
  return `<div class="rec">
    ${n.body ? `<div class="note-body">${esc(n.body)}</div>` : ''}
    ${photos.length ? `<div class="thumbs">${photos.map(p => `<img src="${esc(p.url)}" loading="lazy" data-act="photo" data-src="${esc(p.url)}" alt="사진">`).join('')}</div>` : ''}
    <div class="rec-f"><span class="muted small">${esc(mname(n.authorId))} · ${ago(n.createdAt)}${n.updatedAt ? ' (수정됨)' : ''}</span>${canEdit ? `<a class="link-btn" href="#/note/${n.requestId}/${n.id}">수정</a><button class="link-btn red" data-act="note-del" data-id="${n.id}">삭제</button>` : ''}</div>
  </div>`;
}

async function viewNoteForm(reqId, noteId) {
  const r = reqById(reqId);
  if (!r) { location.hash = '#/'; return; }
  let x = null;
  if (noteId) { try { x = (await api('notes.list', { requestId: reqId })).find(n => n.id === noteId); } catch (e) {} }
  S.rec = { keep: x ? (x.photos || []).slice() : [], add: [] };
  page({ title: x ? '근무 메모 수정' : '근무 메모', back: true, tab: 'list', body: `
  <div class="card small muted">📍 ${esc(r.farmName)} · ${dLabel(r.date)}</div>
  <form id="note-form" class="form">
    <div class="card">
      <label>메모<textarea class="input" name="body" rows="6" placeholder="예: 3번 축사 물그릇 고장 → 농장주께 전달함. 내일 사료 들어온다고 함.">${esc(x ? x.body : '')}</textarea></label>
      <div class="chips-sel mt" id="quick">${['농장주 전달사항', '시설 고장', '사료·약품', '이상 개체', '특이사항 없음'].map(t => `<label data-q="${t}">＋ ${t}</label>`).join('')}</div>
    </div>
    <div class="card"><div class="card-h">📷 사진 (최대 6장)</div>
      <div class="photo-grid" id="photo-grid"></div>
      <label class="btn btn-ghost btn-block"><input type="file" accept="image/*" multiple id="photo-in" hidden>📷 촬영 / 앨범에서 선택</label>
    </div>
    <button class="btn btn-primary btn-lg btn-block" type="submit">${x ? '수정 저장' : '메모 저장'}</button>
  </form>` });
  const form = $('#note-form');
  drawPhotos();
  $('#quick').addEventListener('click', e => {
    const q = e.target.closest('[data-q]'); if (!q) return;
    e.preventDefault();
    const ta = form.body; ta.value = (ta.value ? ta.value.replace(/\s*$/, '') + '\n' : '') + '[' + q.dataset.q + '] '; ta.focus();
  });
  $('#photo-in').addEventListener('change', async e => {
    for (const file of Array.from(e.target.files || [])) {
      if (S.rec.keep.length + S.rec.add.length >= 6) { toast('사진은 최대 6장입니다.'); break; }
      try { S.rec.add.push(await compress(file)); } catch (err) { toast('사진을 읽지 못했습니다.'); }
    }
    e.target.value = ''; drawPhotos();
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const note = { requestId: r.id, body: form.body.value };
    if (x) note.id = x.id;
    try {
      await run(() => api('note.save', { note, keepPhotos: S.rec.keep, newPhotos: S.rec.add }), '메모를 저장했습니다.');
      location.hash = '#/req/' + r.id;
    } catch (err) {}
  });
}

function recCard(x) {
  const preg = x.animalType === '젖소' ? 280 : 285;
  const d = String(x.datetime).slice(0, 10);
  const photos = Array.isArray(x.photos) ? x.photos : [];
  const canEdit = x.recorderId === me().id || isAdmin();
  return `<div class="rec">
    <div class="rec-h"><span class="chip ${x.animalType === '젖소' ? 'chip-gray' : 'chip-brown'}">${esc(x.animalType)}</span> <a href="#/animal/${esc(x.animalId)}"><b>${esc(x.animalId)}</b></a> <span class="chip chip-blue">${esc(x.round)}차</span></div>
    <div class="small">🕘 ${dtLabel(x.datetime)}${x.semen ? ' · 정액 <b>' + esc(x.semen) + '</b>' : ''}${x.heat ? ' · ' + esc(x.heat) : ''}</div>
    ${x.memo ? `<div class="small muted">${esc(x.memo)}</div>` : ''}
    <div class="small rec-dates">🔁 재발정 확인 <b>${dShort(addDays(d, 21))}</b> · 🍼 분만 예정 <b>${dShort(addDays(d, preg))}</b></div>
    ${photos.length ? `<div class="thumbs">${photos.map(p => `<img src="${esc(p.url)}" loading="lazy" data-act="photo" data-src="${esc(p.url)}" alt="사진">`).join('')}</div>` : ''}
    <div class="rec-f"><span class="muted small">기록 ${esc(mname(x.recorderId))}</span>${canEdit ? `<a class="link-btn" href="#/rec/${x.requestId}/${x.id}">수정</a><button class="link-btn red" data-act="rec-del" data-id="${x.id}">삭제</button>` : ''}</div>
  </div>`;
}

// ------------------------------------------------------------------ 인공수정 기록 입력
async function viewRecForm(reqId, recId) {
  const r = reqById(reqId);
  if (!r) { location.hash = '#/'; return; }
  let all = [];
  try { all = await api('records.list', {}); } catch (e) {}
  const x = recId ? all.find(z => z.id === recId) : null;
  const now = new Date();
  const defDt = r.date === today() ? `${today()}T${pad(now.getHours())}:${pad(now.getMinutes())}` : `${r.date}T${r.start}`;
  S.rec = { keep: x ? (x.photos || []).slice() : [], add: [] };
  const v = x || { animalType: '한우', animalId: '', semen: '', datetime: defDt, round: '1', heat: '', memo: '' };
  const semens = [...new Set(all.map(z => z.semen).filter(Boolean))].slice(0, 30);
  const heats = ['정상 발정', '약발정', '점액 이상', '재발정'];
  page({ title: x ? '수정 기록 고치기' : '인공수정 기록', back: true, tab: 'list', body: `
  <div class="card small muted">📍 ${esc(r.farmName)} · ${dLabel(r.date)}</div>
  <form id="rec-form" class="form">
    <div class="card">
      <div class="seg seg-sm">${['한우', '젖소'].map(t => `<label class="${v.animalType === t ? 'on' : ''}"><input type="radio" name="animalType" value="${t}" ${v.animalType === t ? 'checked' : ''}>${t}</label>`).join('')}</div>
      <label>개체번호 (이력번호 12자리)<input class="input input-lg" name="animalId" inputmode="numeric" value="${esc(v.animalId)}" placeholder="002 0000 0000 0" required></label>
      <div id="hist"></div>
      <label>정액 (종모우 번호)<input class="input" name="semen" list="semen-list" value="${esc(v.semen)}" placeholder="예: KPN1234"><datalist id="semen-list">${semens.map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>
      <label>수정 일시<input class="input" type="datetime-local" name="datetime" value="${esc(String(v.datetime).slice(0, 16))}" required></label>
      <div class="lbl">수정 회차</div>
      <div class="seg seg-sm">${['1', '2', '3', '4'].map(n => `<label class="${String(v.round) === n ? 'on' : ''}"><input type="radio" name="round" value="${n}" ${String(v.round) === n ? 'checked' : ''}>${n}차</label>`).join('')}</div>
      <div class="lbl">발정 상태</div>
      <div class="chips-sel">${heats.map(h => `<label class="${v.heat === h ? 'on' : ''}"><input type="radio" name="heat" value="${h}" ${v.heat === h ? 'checked' : ''}>${h}</label>`).join('')}</div>
      <label>특이사항<textarea class="input" name="memo" rows="2" placeholder="예: 우측 난소, 농장주 입회">${esc(v.memo)}</textarea></label>
      <div class="auto-dates" id="auto-dates"></div>
    </div>
    <div class="card"><div class="card-h">📷 사진 (최대 6장)</div>
      <p class="hint">이표(귀표), 정액 스트로, 수정증명서 등을 찍어 두세요.</p>
      <div class="photo-grid" id="photo-grid"></div>
      <label class="btn btn-ghost btn-block"><input type="file" accept="image/*" multiple id="photo-in" hidden>📷 촬영 / 앨범에서 선택</label>
    </div>
    <button class="btn btn-primary btn-lg btn-block" type="submit">${x ? '수정 저장' : '기록 저장'}</button>
  </form>` });
  const form = $('#rec-form');
  const upd = () => {
    const f = Object.fromEntries(new FormData(form));
    $$('.seg label, .chips-sel label', form).forEach(l => l.classList.toggle('on', $('input', l).checked));
    if (f.datetime) {
      const d = f.datetime.slice(0, 10);
      $('#auto-dates').innerHTML = `🔁 재발정 확인 예정 <b>${dLabel(addDays(d, 21))}</b><br>🍼 분만 예정 <b>${dLabel(addDays(d, f.animalType === '젖소' ? 280 : 285))}</b> <span class="muted small">(${f.animalType === '젖소' ? '약 280일' : '약 285일'} 기준)</span>`;
    }
  };
  const hist = () => {
    const id = form.animalId.value.replace(/[^0-9]/g, '');
    const prev = all.filter(z => z.animalId === id && z.id !== (x && x.id));
    $('#hist').innerHTML = id && prev.length ? `<div class="hist">📖 이 개체 이전 기록 ${prev.length}건: ${prev.slice(0, 3).map(z => `${dShort(z.datetime)} ${z.round}차${z.semen ? '(' + esc(z.semen) + ')' : ''}`).join(', ')}</div>` : '';
    if (!x && prev.length && !form.dataset.roundTouched) {
      const next = String(Math.min(4, Number(prev[0].round || 1) + 1));
      const radio = $(`input[name=round][value="${next}"]`, form); if (radio) radio.checked = true;
      upd();
    }
  };
  form.addEventListener('change', e => { if (e.target.name === 'round') form.dataset.roundTouched = '1'; upd(); });
  form.animalId.addEventListener('blur', hist);
  upd(); hist(); drawPhotos();
  $('#photo-in').addEventListener('change', async e => {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      if (S.rec.keep.length + S.rec.add.length >= 6) { toast('사진은 최대 6장입니다.'); break; }
      try { S.rec.add.push(await compress(file)); } catch (err) { toast('사진을 읽지 못했습니다.'); }
    }
    e.target.value = ''; drawPhotos();
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(form));
    f.requestId = r.id; if (x) f.id = x.id;
    try {
      await run(() => api('record.save', { record: f, keepPhotos: S.rec.keep, newPhotos: S.rec.add }), S.rec.add.length ? '사진과 함께 저장했습니다.' : '저장했습니다.');
      location.hash = '#/req/' + r.id;
    } catch (err) {}
  });
}
function drawPhotos() {
  const g = $('#photo-grid'); if (!g) return;
  const items = S.rec.keep.map((p, i) => ({ src: p.url, k: 'keep', i })).concat(S.rec.add.map((p, i) => ({ src: p, k: 'add', i })));
  g.innerHTML = items.map(it => `<div class="ph"><img src="${esc(it.src)}" alt=""><button type="button" data-act="ph-del" data-k="${it.k}" data-i="${it.i}">✕</button></div>`).join('') || '<p class="muted small">첨부된 사진이 없습니다.</p>';
}
function compress(file, max = 1280, q = 0.72) {
  return new Promise((ok, no) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      let { width: w, height: h } = img;
      const s = Math.min(1, max / Math.max(w, h)); w = Math.round(w * s); h = Math.round(h * s);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      ok(c.toDataURL('image/jpeg', q));
    };
    img.onerror = no; img.src = url;
  });
}

async function viewAnimal(id) {
  let list = [];
  try { list = await api('records.list', { animalId: id }); } catch (e) {}
  page({ title: '개체 ' + id, back: true, tab: 'list', body: `<div class="card"><div class="card-h">수정 이력 ${list.length}건</div>${list.map(x => `<div class="small muted">${esc(x.farmName)}</div>` + recCard(x)).join('') || '<p class="muted">볼 수 있는 기록이 없습니다.</p>'}</div>` });
}

// ------------------------------------------------------------------ 요청·신청 현황
function reqItem(r) {
  const who = r.workerId ? `${esc(mname(r.requesterId))} → ${esc(mname(r.workerId))}` : `요청 ${esc(mname(r.requesterId))}`;
  return `<a class="item" href="#/req/${r.id}">
    <div class="item-l"><b>${dShort(r.date)}</b><small>${r.start}~${r.end}</small></div>
    <div class="item-m"><div>${typeChip(r)} ${esc(r.farmName)}</div><small class="muted">${who}</small></div>
    <div class="item-r">${statusChip(r)}</div></a>`;
}
function viewList() {
  const id = me().id, t = today();
  const rs = S.d.requests.slice().sort((a, b) => a.date.localeCompare(b.date));
  const tabs = {
    avail: ['신청 가능', rs.filter(r => canApply(r) && r.date >= t)],
    mine: ['내 요청', rs.filter(r => r.requesterId === id && r.status !== 'cancelled').reverse()],
    work: ['내 대체근무', rs.filter(r => r.workerId === id && r.status !== 'cancelled').reverse()],
    all: ['전체', rs.filter(r => r.date >= addDays(t, -30)).reverse()]
  };
  const cur = tabs[S.listTab] ? S.listTab : 'avail';
  page({ title: '요청·신청 현황', back: true, tab: 'list', right: `<a class="icon-btn" href="#/new" aria-label="새 요청">＋</a>`, body: `
    <div class="seg">${Object.keys(tabs).map(k => `<button class="${k === cur ? 'on' : ''}" data-act="list-tab" data-t="${k}">${tabs[k][0]}${k === 'avail' && tabs[k][1].length ? ` <b class="cnt">${tabs[k][1].length}</b>` : ''}</button>`).join('')}</div>
    <div class="list">${tabs[cur][1].map(reqItem).join('') || '<p class="muted center pad">해당하는 요청이 없습니다.</p>'}</div>
    <a class="btn btn-primary btn-block mt" href="#/new">＋ 대체 근무 요청하기</a>` });
}

// ------------------------------------------------------------------ 알림
async function viewNoti() {
  loading();
  const list = await api('notifications.list');
  page({ title: '내 알림', back: true, tab: 'home', body: `<div class="list">${list.map(n => `<a class="noti ${n.read ? '' : 'unread'}" href="${esc(n.link || '#/')}"><b>${esc(n.title)}</b><p>${esc(n.body)}</p><small>${ago(n.createdAt)}</small></a>`).join('') || '<p class="muted center pad">알림이 없습니다.</p>'}</div>` });
  if (list.some(n => !n.read)) { await api('notifications.readAll'); S.d.unread = 0; updateBadge(); }
}

// ------------------------------------------------------------------ 정산 내역
function viewSettle() {
  const id = me().id, mo = S.settleMonth;
  const rs = S.d.requests.filter(r => r.status === 'done' && (r.workerId === id || r.requesterId === id));
  const month = rs.filter(r => r.date.slice(0, 7) === mo).sort((a, b) => b.date.localeCompare(a.date));
  const todo = rs.filter(r => { const s = settleState(r); return s && s.key !== 'ok'; });
  const sum = (arr, f) => arr.reduce((a, r) => a + Number(f(r) || 0), 0);
  const asWorker = month.filter(r => r.workerId === id), asReq = month.filter(r => r.requesterId === id);
  const [y, m] = mo.split('-').map(Number);
  const prev = ymd(new Date(y, m - 2, 1)).slice(0, 7), next = ymd(new Date(y, m, 1)).slice(0, 7);
  page({ title: '정산 내역', back: true, tab: 'home', body: `
    ${todo.length ? `<div class="card card-orange"><div class="card-h">처리할 정산 ${todo.length}건</div>${todo.map(r => { const s = settleState(r); return `<a class="mini" href="#/req/${r.id}"><b>${dShort(r.date)}</b> ${esc(mname(r.workerId))} → ${esc(mname(r.requesterId))} ${won(r.feeAmount)} · <span class="red">${s.label}</span></a>`; }).join('')}</div>` : ''}
    <div class="cal-nav"><button class="icon-btn" data-act="settle-move" data-m="${prev}">‹</button><b>${y}년 ${m}월</b><button class="icon-btn" data-act="settle-move" data-m="${next}">›</button></div>
    <div class="stats">
      <div><small>대신 일하고 받은 금액</small><b>${won(sum(asWorker, r => r.payAmount))}</b><small>${asWorker.length}건</small></div>
      <div><small>내가 보낸 송금</small><b>${won(sum(asWorker, r => r.feeAmount))}</b></div>
      <div><small>내가 받은 송금</small><b>${won(sum(asReq, r => r.feeAmount))}</b><small>${asReq.length}건</small></div>
    </div>
    <div class="list">${month.map(r => `<a class="item" href="#/req/${r.id}"><div class="item-l"><b>${dShort(r.date)}</b></div>
      <div class="item-m"><div>${esc(r.farmName)}</div><small class="muted">${r.workerId === id ? '내가 근무 · ' + won(r.payAmount) + ' 수령, ' + esc(mname(r.requesterId)) + '님께 ' + won(r.feeAmount) : esc(mname(r.workerId)) + '님 근무 · 나에게 ' + won(r.feeAmount)}</small></div>
      <div class="item-r">${statusChip(r)}</div></a>`).join('') || '<p class="muted center pad">이 달 정산 내역이 없습니다.</p>'}</div>` });
}

// ------------------------------------------------------------------ 회원 목록
function viewMembers() {
  page({ title: '회원 목록', back: true, tab: 'home', body: `<div class="list">${activeMembers().map(x => `<div class="item"><span class="avatar">${esc(x.name[0])}</span>
    <div class="item-m"><b>${esc(x.name)}</b> ${x.role !== 'member' ? `<span class="chip chip-blue">${roleLabel(x.role)}</span>` : ''}<br><small class="muted">${fmtPhone(x.phone)}</small></div>
    <div class="item-r">${x.id !== me().id ? `<a class="btn btn-ghost btn-sm" href="tel:${x.phone}">📞</a>` : '<small class="muted">나</small>'}</div></div>`).join('')}</div>
    <p class="hint center">${activeMembers().length} / ${S.d.settings.maxMembers}명</p>` });
}

// ------------------------------------------------------------------ 내 정보 + 푸시
function pushStatus() {
  if (DEMO) return { ok: false, text: '데모에서는 앱 안 알림(🔔)만 표시됩니다.' };
  if (!CFG.FIREBASE || !CFG.FIREBASE.apiKey) return { ok: false, text: '관리자가 아직 푸시(Firebase)를 설정하지 않았습니다.' };
  if (isIOS() && !isStandalone()) return { ok: false, ios: true, text: '아이폰은 홈 화면에 추가한 앱에서만 알림을 받을 수 있어요.' };
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return { ok: false, text: '이 브라우저는 알림을 지원하지 않습니다. 크롬(안드로이드) 또는 사파리 홈 화면 앱(아이폰)을 사용하세요.' };
  if (Notification.permission === 'granted') return { ok: true, text: '알림이 켜져 있습니다.' };
  if (Notification.permission === 'denied') return { ok: false, text: '알림이 차단되어 있습니다. 휴대폰 설정 → 앱/사이트 알림에서 허용해 주세요.' };
  return { ok: false, can: true, text: '알림이 꺼져 있습니다.' };
}
function iosGuide() {
  return `<div class="guide"><b>아이폰 설치 방법</b><ol><li>사파리로 이 주소를 엽니다</li><li>아래쪽 <b>공유 버튼(□↑)</b>을 누릅니다</li><li><b>홈 화면에 추가</b>를 누릅니다</li><li>홈 화면의 아이콘으로 앱을 열고 다시 로그인한 뒤 <b>알림 켜기</b>를 누릅니다</li></ol></div>`;
}
function viewMe() {
  const m = me(), ps = pushStatus();
  page({ title: '내 정보', back: true, tab: 'me', body: `
    <div class="card"><div class="kv"><span>이름</span><b>${esc(m.name)}</b></div><div class="kv"><span>휴대폰</span><b>${fmtPhone(m.phone)}</b></div><div class="kv"><span>역할</span><b>${roleLabel(m.role)}</b></div></div>
    <div class="card"><div class="card-h">🔔 푸시 알림</div><p class="${ps.ok ? 'green' : ''}">${ps.text}</p>
      ${ps.ios ? iosGuide() : ''}
      ${ps.can || ps.ok ? `<button class="btn btn-primary btn-block" data-act="push-on">${ps.ok ? '알림 다시 연결' : '알림 켜기'}</button>` : ''}
      <button class="btn btn-ghost btn-block mt" data-act="push-test">테스트 알림 보내기</button>
    </div>
    ${installBtnHtml()}
    <button class="btn btn-ghost btn-block" data-act="pin-change">비밀번호 변경</button>
    ${isAdmin() ? `<a class="btn btn-dark btn-block mt" href="#/admin">⚙️ 관리자 페이지</a>` : ''}
    <button class="btn btn-ghost-red btn-block mt" data-act="logout">로그아웃</button>` });
}

// ------------------------------------------------------------------ 홈 화면 설치 (바로가기)
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; const b = $('#install-btn'); if (b) b.classList.remove('hide'); });
window.addEventListener('appinstalled', () => { installEvt = null; toast('홈 화면에 설치됐어요 👍'); const b = $('#install-btn'); if (b) b.remove(); });
function installBtnHtml() {
  if (isStandalone()) return '';
  return `<button id="install-btn" class="btn btn-install btn-block" data-act="install">📲 휴대폰 홈 화면에 앱 아이콘 만들기</button>`;
}
async function doInstall() {
  if (installEvt) {
    installEvt.prompt();
    const r = await installEvt.userChoice.catch(() => null);
    if (r && r.outcome === 'accepted') toast('설치 중이에요. 홈 화면을 확인해 주세요.');
    installEvt = null;
    return;
  }
  const ios = isIOS();
  const samsung = /SamsungBrowser/i.test(navigator.userAgent);
  const inapp = /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line/i.test(navigator.userAgent);
  let guide;
  if (inapp) guide = `<p>카카오톡·네이버 안에서 연 화면이라 바로 설치가 안 돼요.</p><ol><li>오른쪽 위(또는 아래) <b>⋮ / 공유</b> 버튼</li><li><b>다른 브라우저로 열기</b> → ${ios ? '사파리' : '크롬'} 선택</li><li>열린 화면에서 이 버튼을 다시 누르세요</li></ol>`;
  else if (ios) guide = `<ol><li>아래쪽 가운데 <b>공유 버튼(□↑)</b>을 누르세요<br><small class="muted">사파리에서만 됩니다</small></li><li>목록을 내려 <b>홈 화면에 추가</b>를 누르세요</li><li>오른쪽 위 <b>추가</b>를 누르면 홈 화면에 <b>대체근무</b> 아이콘이 생겨요</li></ol>`;
  else if (samsung) guide = `<ol><li>아래쪽 <b>≡ 메뉴</b>를 누르세요</li><li><b>현재 페이지 추가 → 홈 화면</b>을 누르세요</li></ol>`;
  else guide = `<ol><li>크롬 오른쪽 위 <b>⋮ 메뉴</b>를 누르세요</li><li><b>앱 설치</b> 또는 <b>홈 화면에 추가</b>를 누르세요</li><li><b>설치</b>를 누르면 홈 화면에 <b>대체근무</b> 아이콘이 생겨요</li></ol>`;
  const m = modal(`<div class="modal-body"><h3>📲 홈 화면에 앱 아이콘 만들기</h3><div class="guide">${guide}</div><p class="hint">아이콘으로 열면 주소창 없이 앱처럼 열리고, 휴대폰 알림도 받을 수 있어요.</p><button class="btn btn-primary btn-block" data-x="c">확인</button></div>`);
  $('[data-x=c]', m).onclick = closeModal;
}

let fbMessaging = null;
async function initPush(interactive) {
  const ps = pushStatus();
  if (DEMO || !CFG.FIREBASE || !CFG.FIREBASE.apiKey) return;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return;
  if (interactive && Notification.permission !== 'granted') {
    const p = await Notification.requestPermission();
    if (p !== 'granted') { toast('알림이 허용되지 않았습니다.'); return; }
  }
  if (Notification.permission !== 'granted') return;
  if (!window.firebase) {
    await loadScript(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-app-compat.js`);
    await loadScript(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-messaging-compat.js`);
  }
  if (!firebase.apps.length) firebase.initializeApp(CFG.FIREBASE);
  const reg = await navigator.serviceWorker.register('./sw.js');
  await navigator.serviceWorker.ready;
  if (!fbMessaging) {
    fbMessaging = firebase.messaging();
    fbMessaging.onMessage(p => {
      const n = p.notification || p.data || {};
      toast('🔔 ' + (n.title || '새 알림') + (n.body ? ' — ' + n.body : ''), 4500);
      refresh().then(() => { if (/^#\/(|req|list|cal)/.test(location.hash || '#/')) route(); }).catch(() => {});
    });
  }
  const token = await fbMessaging.getToken({ vapidKey: CFG.VAPID_KEY, serviceWorkerRegistration: reg });
  if (token) {
    const last = localStorage.getItem('dc_fcm');
    if (interactive || last !== token) { await api('push.register', { token }); localStorage.setItem('dc_fcm', token); }
    if (interactive) toast('알림이 켜졌습니다 👍');
  }
}
function autoPush() { initPush(false).catch(() => {}); }

// ------------------------------------------------------------------ 관리자
async function viewAdmin() {
  loading();
  const tab = S.adminTab;
  const tabs = { members: '회원', settle: '정산', reqs: '요청', farms: '농장', notice: '공지', settings: '설정', audit: '변경 이력' };
  let body = '';
  if (tab === 'members') {
    const list = await api('admin.members');
    const isMain = me().role === 'admin';
    const pend = list.filter(x => x.status === 'pending'), act = list.filter(x => x.status === 'active'), sus = list.filter(x => x.status === 'suspended'), out = list.filter(x => x.status === 'withdrawn');
    const row = (x, btns) => `<div class="adm-row"><div><b>${esc(x.name)}</b> ${x.role !== 'member' ? `<span class="chip chip-blue">${roleLabel(x.role)}</span>` : ''}<br><small class="muted">${fmtPhone(x.phone)} · ${x.lastLoginAt ? '최근 ' + ago(x.lastLoginAt) : '로그인 기록 없음'}${x.status === 'active' ? ' · 알림기기 ' + (x.pushCount || 0) : ''}</small></div><div class="adm-btns">${btns}</div></div>`;
    body = `
      ${pend.length ? `<div class="card card-yellow"><div class="card-h">가입 승인 대기 ${pend.length}명</div>${pend.map(x => row(x, `<button class="btn btn-primary btn-sm" data-act="m-status" data-id="${x.id}" data-s="active">승인</button><button class="btn btn-ghost btn-sm" data-act="m-status" data-id="${x.id}" data-s="withdrawn">거절</button>`)).join('')}</div>` : ''}
      <div class="card"><div class="card-h">활동 회원 ${act.length} / ${S.d.settings.maxMembers}명</div>${act.map(x => row(x, `
        ${isMain && x.id !== me().id ? `<select class="input input-sm" data-change="m-role" data-id="${x.id}">${['member', 'subadmin', 'admin'].map(r => `<option value="${r}" ${x.role === r ? 'selected' : ''}>${roleLabel(r)}</option>`).join('')}</select>` : ''}
        <button class="btn btn-ghost btn-sm" data-act="m-more" data-id="${x.id}" data-name="${esc(x.name)}">⋯</button>`)).join('')}</div>
      ${sus.length ? `<div class="card"><div class="card-h">일시 정지</div>${sus.map(x => row(x, `<button class="btn btn-ghost btn-sm" data-act="m-status" data-id="${x.id}" data-s="active">재개</button><button class="btn btn-ghost-red btn-sm" data-act="m-status" data-id="${x.id}" data-s="withdrawn">탈퇴</button>`)).join('')}</div>` : ''}
      ${out.length ? `<details class="card"><summary>탈퇴 회원 ${out.length}명</summary>${out.map(x => row(x, '')).join('')}</details>` : ''}
      <div class="card small">초대코드 <b class="code">${esc(S.d.settings.inviteCode || '')}</b> — 새 회원에게 앱 주소와 함께 알려주세요. ${isMain ? '' : '<br>※ 관리자 지정은 관리자만 할 수 있어요.'}</div>`;
  } else if (tab === 'settle') {
    const rs = S.d.requests.filter(r => r.status === 'done').sort((a, b) => b.date.localeCompare(a.date));
    const todo = rs.filter(r => settleState(r).key !== 'ok');
    body = `<div class="card ${todo.length ? 'card-orange' : ''}"><div class="card-h">미완료 정산 ${todo.length}건</div>
      ${todo.map(r => `<div class="adm-row"><a href="#/req/${r.id}"><b>${dShort(r.date)}</b> ${esc(mname(r.workerId))} → ${esc(mname(r.requesterId))} ${won(r.feeAmount)}<br><small class="red">${settleState(r).label}</small></a>
        <div class="adm-btns">${!r.sentAt ? `<button class="btn btn-ghost btn-sm" data-act="sent" data-id="${r.id}">송금 처리</button>` : `<button class="btn btn-ghost btn-sm" data-act="received" data-id="${r.id}">입금 확인</button>`}</div></div>`).join('') || '<p class="muted">모든 정산이 끝났습니다 👍</p>'}</div>
      <p class="hint">관리자는 돈을 직접 주고받지 않습니다. 당사자가 버튼을 못 누른 경우에만 대신 처리하세요 (변경 이력에 남습니다).</p>
      <div class="card"><div class="card-h">최근 완료 근무</div>${rs.slice(0, 30).map(r => `<a class="mini" href="#/req/${r.id}"><b>${dShort(r.date)}</b> ${esc(r.farmName)} · ${esc(mname(r.workerId))} ${won(r.payAmount)} / 송금 ${won(r.feeAmount)} · ${settleState(r).label}</a>`).join('') || '<p class="muted">없음</p>'}</div>`;
  } else if (tab === 'reqs') {
    const rs = S.d.requests.filter(r => r.status === 'open' || r.status === 'confirmed').sort((a, b) => a.date.localeCompare(b.date));
    body = `<div class="card"><div class="card-h">진행 중인 요청 ${rs.length}건</div><div class="list">${rs.map(reqItem).join('') || '<p class="muted">없음</p>'}</div></div>
      <p class="hint">요청을 눌러 들어가면 대신 선택·강제 취소·금액 수정을 할 수 있어요 (모두 변경 이력에 남습니다).</p>`;
  } else if (tab === 'farms') {
    body = `<button class="btn btn-primary btn-block" data-act="farm-new-admin">＋ 농장 등록</button>
      <div class="list mt">${S.d.farms.map(f => `<div class="card"><div class="adm-row"><b>${esc(f.name)}</b><div class="adm-btns"><button class="btn btn-ghost btn-sm" data-act="farm-edit" data-id="${f.id}">수정</button><button class="btn btn-ghost-red btn-sm" data-act="farm-del" data-id="${f.id}">삭제</button></div></div>${addrBlock(f)}${f.ownerName || f.ownerPhone ? `<div class="small">농장주 ${esc(f.ownerName)} ${fmtPhone(f.ownerPhone)}</div>` : ''}${f.memo ? `<div class="small muted">${esc(f.memo)}</div>` : ''}</div>`).join('') || '<p class="muted center">등록된 농장이 없습니다.</p>'}</div>`;
  } else if (tab === 'notice') {
    body = `<form id="notice-form" class="card form"><div class="card-h">전체 공지 (푸시 발송)</div>
      <label>제목<input class="input" name="title" required></label><label>내용<textarea class="input" name="body" rows="3"></textarea></label>
      <button class="btn btn-primary btn-block">공지 보내기</button></form>
      <div class="card"><div class="card-h">최근 공지</div>${S.d.notices.map(n => `<div class="mini"><b>${esc(n.title)}</b> ${esc(n.body)} <small class="muted">${ago(n.createdAt)}</small></div>`).join('') || '<p class="muted">없음</p>'}</div>`;
  } else if (tab === 'settings') {
    const s = S.d.settings;
    body = `<form id="set-form" class="card form">
      <label>앱 이름<input class="input" name="appName" value="${esc(s.appName)}"></label>
      <label>초대코드<input class="input" name="inviteCode" value="${esc(s.inviteCode)}"></label>
      <label>최대 인원<input class="input" name="maxMembers" type="number" min="2" max="30" value="${esc(s.maxMembers)}"></label>
      <div class="row2"><label>근무자 수령액 기본값<input class="input" name="defaultPay" inputmode="numeric" value="${esc(s.defaultPay)}"></label><label>요청자 송금액 기본값<input class="input" name="defaultFee" inputmode="numeric" value="${esc(s.defaultFee)}"></label></div>
      <p class="hint">정산 금액은 확정될 때 기본값이 들어가고, 건마다 당사자가 수정할 수 있습니다.</p>
      <button class="btn btn-primary btn-block">설정 저장</button></form>`;
  } else if (tab === 'audit') {
    const list = await api('admin.audit');
    body = `<div class="card"><div class="card-h">관리자 변경 이력</div>${list.map(a => `<div class="mini"><small class="muted">${dtLabel(a.createdAt)}</small> <b>${esc(a.actorName)}</b> · ${esc(a.action)} ${esc(a.target && !/^R/.test(a.target) ? a.target : '')} <span class="muted">${esc(a.detail)}</span></div>`).join('') || '<p class="muted">기록이 없습니다.</p>'}</div>`;
  }
  page({ title: '관리자 페이지', back: true, tab: 'me', body: `<div class="seg seg-scroll">${Object.keys(tabs).map(k => `<button class="${k === tab ? 'on' : ''}" data-act="admin-tab" data-t="${k}">${tabs[k]}</button>`).join('')}</div>${body}` });
  const nf = $('#notice-form');
  if (nf) nf.addEventListener('submit', async e => { e.preventDefault(); const v = Object.fromEntries(new FormData(nf)); try { await run(() => api('admin.notice', v), '공지를 보냈습니다.'); await refresh(); viewAdmin(); } catch (err) {} });
  const sf = $('#set-form');
  if (sf) sf.addEventListener('submit', async e => { e.preventDefault(); try { await run(() => api('admin.saveSettings', { values: Object.fromEntries(new FormData(sf)) }), '설정을 저장했습니다.'); await refresh(); viewAdmin(); } catch (err) {} });
}

// ------------------------------------------------------------------ 클릭 처리
const ACT = {
  back: () => history.length > 1 ? history.back() : (location.hash = '#/'),
  'auth-mode': el => renderAuth(el.dataset.m),
  logout: async () => { if (await ask('로그아웃할까요?', '로그아웃')) logout(); },
  'cal-move': el => { S.cal = new Date(S.cal.getFullYear(), S.cal.getMonth() + Number(el.dataset.n), 1); viewCal(); },
  day: el => daySheet(el.dataset.date),
  shift: async el => { try { await run(() => api('shift.toggle', { date: el.dataset.date })); await refresh(); closeModal(); viewCal(); daySheet(el.dataset.date); } catch (e) {} },
  'list-tab': el => { S.listTab = el.dataset.t; viewList(); },
  'admin-tab': el => { S.adminTab = el.dataset.t; viewAdmin(); },
  'settle-move': el => { S.settleMonth = el.dataset.m; viewSettle(); },
  'farm-new': () => farmModal(null, f => { S.draft = Object.assign(S.draft || {}, { farmId: f.id }); viewNew(new URLSearchParams()); }),
  'farm-new-admin': () => farmModal(null, () => viewAdmin()),
  'farm-edit': el => farmModal(S.d.farms.find(f => f.id === el.dataset.id), () => viewAdmin()),
  'farm-del': async el => { if (!await ask('이 농장을 목록에서 삭제할까요?<br><small>지난 요청 기록은 그대로 남습니다.</small>', '삭제', true)) return; try { await run(() => api('admin.farmDeactivate', { id: el.dataset.id }), '삭제했습니다.'); await refresh(); viewAdmin(); } catch (e) {} },
  apply: el => reqAct('request.apply', el.dataset.id, '신청할까요?<br>요청자가 선택하면 확정 알림이 와요.', '신청하기', '신청했습니다.'),
  unapply: el => reqAct('request.unapply', el.dataset.id, '신청을 취소할까요?', '신청 취소', '취소했습니다.'),
  decline: el => reqAct('request.decline', el.dataset.id, '이 요청을 거절할까요?', '거절', '거절했습니다.'),
  openAll: el => reqAct('request.openAll', el.dataset.id, '전체 회원에게 다시 알릴까요?', '전체 요청', '전체 회원에게 알렸습니다.'),
  select: el => reqAct('request.select', el.dataset.id, `<b>${esc(mname(el.dataset.m))}</b>님으로 대체 근무를 확정할까요?`, '확정', '확정했습니다.', { memberId: el.dataset.m }),
  complete: el => { const r = reqById(el.dataset.id); reqAct('request.complete', r.id, `근무 완료 처리할까요?<br><br>${esc(mname(r.workerId))}님 <b>${won(r.payAmount)}</b> 수령<br>→ ${esc(mname(r.requesterId))}님께 <b>${won(r.feeAmount)}</b> 송금`, '완료 처리', '완료 처리했습니다.'); },
  sent: el => { const r = reqById(el.dataset.id); reqAct('settle.sent', r.id, `${esc(mname(r.requesterId))}님께 <b>${won(r.feeAmount)}</b>을 보냈나요?`, '송금했어요', '송금 완료를 알렸습니다.'); },
  received: el => { const r = reqById(el.dataset.id); reqAct('settle.received', r.id, `${esc(mname(r.workerId))}님이 보낸 <b>${won(r.feeAmount)}</b> 입금을 확인했나요?`, '확인했어요', '정산이 완료됐습니다.'); },
  cancel: async el => {
    const reason = await askInput('요청을 취소합니다. 사유를 적어주세요 (선택)', { placeholder: '예: 일정 변경', okLabel: '요청 취소' });
    if (reason === null) return;
    try { await run(() => api('request.cancel', { id: el.dataset.id, reason }), '취소했습니다.'); await refresh(); route(); } catch (e) {}
  },
  amounts: async el => {
    const r = reqById(el.dataset.id);
    const m = modal(`<div class="modal-body"><h3>정산 금액 수정</h3><form id="amt" class="form">
      <label>${esc(mname(r.workerId))}님 수령액<input class="input" name="payAmount" inputmode="numeric" value="${r.payAmount}"></label>
      <label>${esc(mname(r.requesterId))}님께 송금액<input class="input" name="feeAmount" inputmode="numeric" value="${r.feeAmount}"></label>
      <div class="row2"><button type="button" class="btn btn-ghost" data-x="c">닫기</button><button class="btn btn-primary">저장</button></div></form></div>`);
    $('[data-x=c]', m).onclick = closeModal;
    $('#amt').addEventListener('submit', async e => { e.preventDefault(); const v = Object.fromEntries(new FormData(e.target)); v.id = r.id; try { await run(() => api('request.setAmounts', v), '금액을 바꿨습니다.'); closeModal(); await refresh(); route(); } catch (err) {} });
  },
  install: () => doInstall(),
  'note-del': async el => { if (!await ask('이 근무 메모를 삭제할까요?', '삭제', true)) return; try { await run(() => api('note.delete', { id: el.dataset.id }), '삭제했습니다.'); route(); } catch (e) {} },
  'rec-del': async el => { if (!await ask('이 수정 기록을 삭제할까요?', '삭제', true)) return; try { await run(() => api('record.delete', { id: el.dataset.id }), '삭제했습니다.'); route(); } catch (e) {} },
  'ph-del': el => { S.rec[el.dataset.k].splice(Number(el.dataset.i), 1); drawPhotos(); },
  photo: el => modal(`<img class="photo-full" src="${esc(el.dataset.src)}" alt=""><div class="modal-body"><button class="btn btn-ghost btn-block" data-x="c">닫기</button></div>`).querySelector('[data-x]').onclick = closeModal,
  'push-on': async () => { try { await initPush(true); viewMe(); } catch (e) { toast('⚠️ 알림 연결 실패: ' + e.message, 4000); } },
  'push-test': async () => { try { await run(() => api('push.test'), DEMO ? '🔔 알림함에 테스트 알림이 들어왔어요.' : '테스트 알림을 보냈습니다. 잠시 후 도착해요.'); await refresh(); } catch (e) {} },
  'pin-change': async () => {
    const o = await askInput('현재 비밀번호', { type: 'password', inputmode: 'numeric' }); if (o === null) return;
    const n = await askInput('새 비밀번호 (숫자 4~6자리)', { type: 'password', inputmode: 'numeric' }); if (n === null) return;
    try { await run(() => api('me.changePin', { oldPin: o, newPin: n }), '비밀번호를 바꿨습니다.'); } catch (e) {}
  },
  'm-status': async el => {
    const label = { active: '승인(활동)', suspended: '일시 정지', withdrawn: '탈퇴/거절' }[el.dataset.s];
    if (!await ask(`${label} 처리할까요?`, label, el.dataset.s !== 'active')) return;
    try { await run(() => api('admin.setStatus', { id: el.dataset.id, status: el.dataset.s }), '처리했습니다.'); await refresh(); viewAdmin(); } catch (e) {}
  },
  'm-more': el => {
    const m = modal(`<div class="modal-body"><h3>${esc(el.dataset.name)}</h3>
      <button class="btn btn-ghost btn-block" data-x="pin">비밀번호 초기화</button>
      <button class="btn btn-ghost btn-block mt" data-x="suspended">일시 정지</button>
      <button class="btn btn-ghost-red btn-block mt" data-x="withdrawn">탈퇴 처리</button>
      <button class="btn btn-ghost btn-block mt" data-x="close">닫기</button></div>`);
    m.addEventListener('click', async e => {
      const x = e.target.closest('[data-x]'); if (!x) return; const k = x.dataset.x; closeModal();
      if (k === 'pin') {
        const pin = await askInput('새 비밀번호 (숫자 4~6자리)를 정해 본인에게 알려주세요', { inputmode: 'numeric' }); if (!pin) return;
        try { await run(() => api('admin.resetPin', { id: el.dataset.id, pin }), '초기화했습니다.'); } catch (err) {}
      } else if (k === 'suspended' || k === 'withdrawn') { ACT['m-status']({ dataset: { id: el.dataset.id, s: k } }); }
    });
  },
  'demo-reset': async () => { if (await ask('데모 데이터를 처음 상태로 되돌릴까요?', '초기화')) { window.DemoBackend.reset(); S.token = window.DemoBackend.loginAs(window.DemoBackend.people()[0].phone); localStorage.setItem('dc_token', S.token); S.d = null; location.hash = '#/'; route(); } }
};
async function reqAct(action, id, msg, okLabel, done, extra) {
  if (!await ask(msg, okLabel)) return;
  try { await run(() => api(action, Object.assign({ id }, extra || {})), done); await refresh(); route(); } catch (e) {}
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  e.preventDefault();
  const fn = ACT[el.dataset.act];
  if (fn) fn(el);
});
document.addEventListener('change', async e => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  if (el.dataset.change === 'demo-switch') {
    S.token = window.DemoBackend.loginAs(el.value); localStorage.setItem('dc_token', S.token); S.d = null; route();
  } else if (el.dataset.change === 'm-role') {
    const role = el.value;
    if (!await ask(`역할을 <b>${roleLabel(role)}</b>(으)로 바꿀까요?`, '변경')) { viewAdmin(); return; }
    try { await run(() => api('admin.setRole', { id: el.dataset.id, role }), '역할을 바꿨습니다.'); await refresh(); viewAdmin(); } catch (err) { viewAdmin(); }
  }
});

// 화면에 돌아오면 새로고침 (알림·요청 최신화)
let lastSync = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && S.token && S.d && Date.now() - lastSync > 20000) {
    lastSync = Date.now();
    refresh().then(() => { if (!$('#modal') && !/^#\/(new|rec|admin)/.test(location.hash)) route(); }).catch(() => {});
  }
});
setInterval(() => { if (document.visibilityState === 'visible' && S.token && S.d) refresh().catch(() => {}); }, 60000);

// ------------------------------------------------------------------ 시작
async function start() {
  if (!DEMO && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  if (DEMO && window.DemoBackend && !S.token) { S.token = window.DemoBackend.loginAs(window.DemoBackend.people()[0].phone); localStorage.setItem('dc_token', S.token); }
  await route();
  if (S.token) autoPush();
}
start();
})();
