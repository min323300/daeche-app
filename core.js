// =====================================================================
// 대체근무 앱 — 공통 로직 (core)
// Apps Script 백엔드와 브라우저 데모가 똑같은 이 코드를 사용합니다.
// db 어댑터: all(t), insert(t,obj), update(t,keyField,keyVal,patch), remove(t,keyField,keyVal)
// hooks: now(), uuid(), hash(str), saveImage(dataUrl,name)->{id,url}, push(tokens,msg)->invalidTokens[]
// =====================================================================

var CORE_TABLES = {
  Members: ['id', 'name', 'phone', 'pinHash', 'role', 'status', 'createdAt', 'lastLoginAt', 'fcmTokens'],
  Sessions: ['token', 'memberId', 'createdAt'],
  Farms: ['id', 'name', 'ownerName', 'ownerPhone', 'zonecode', 'roadAddr', 'jibunAddr', 'detail', 'memo', 'active', 'createdBy', 'createdAt'],
  Shifts: ['id', 'memberId', 'date', 'createdAt'],
  Requests: ['id', 'requesterId', 'type', 'mode', 'designatedId', 'date', 'start', 'end', 'farmId', 'farmName', 'zonecode', 'roadAddr', 'jibunAddr', 'detail', 'ownerPhone', 'memo', 'status', 'workerId', 'createdAt', 'confirmedAt', 'doneAt', 'cancelledAt', 'cancelReason', 'payAmount', 'feeAmount', 'sentAt', 'receivedAt'],
  Applicants: ['id', 'requestId', 'memberId', 'status', 'createdAt'],
  Records: ['id', 'requestId', 'recorderId', 'farmId', 'farmName', 'animalType', 'animalId', 'semen', 'datetime', 'round', 'heat', 'memo', 'photos', 'createdAt', 'updatedAt'],
  WorkNotes: ['id', 'requestId', 'authorId', 'body', 'photos', 'createdAt', 'updatedAt'],
  Notifications: ['id', 'memberId', 'title', 'body', 'link', 'read', 'createdAt'],
  Notices: ['id', 'authorId', 'title', 'body', 'createdAt'],
  Audit: ['id', 'actorId', 'action', 'target', 'detail', 'createdAt'],
  Settings: ['key', 'value']
};

var CORE_DEFAULT_SETTINGS = {
  appName: '대체근무',
  inviteCode: '1234',
  maxMembers: '7',
  defaultPay: '60000',
  defaultFee: '10000'
};

var CORE_WEEK = ['일', '월', '화', '수', '목', '금', '토'];

function coreHandle(req, db, hooks) {
  try {
    var C = coreCtx(db, hooks);
    var action = req.action, p = req.params || {};
    if (action === 'publicInfo') return { ok: true, data: { appName: C.setting('appName'), hasMembers: db.all('Members').length > 0 } };
    if (action === 'auth.join') return { ok: true, data: CORE_PUBLIC.join(C, p) };
    if (action === 'auth.login') return { ok: true, data: CORE_PUBLIC.login(C, p) };
    var me = C.auth(req.token);
    var fn = CORE_ACTIONS[action];
    if (!fn) throw new Error('알 수 없는 요청입니다: ' + action);
    if (action.indexOf('admin.') === 0 && !C.isAdmin(me)) throw new Error('관리자만 할 수 있습니다.');
    return { ok: true, data: fn(C, me, p) };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

function coreCtx(db, hooks) {
  var C = { db: db, hooks: hooks };
  var settingsCache = null;
  C.now = function () { return hooks.now(); };
  C.id = function (prefix) { return prefix + hooks.uuid().replace(/-/g, '').slice(0, 10); };
  C.settings = function () {
    if (!settingsCache) {
      settingsCache = {};
      for (var k in CORE_DEFAULT_SETTINGS) settingsCache[k] = CORE_DEFAULT_SETTINGS[k];
      db.all('Settings').forEach(function (r) { if (r.key) settingsCache[r.key] = String(r.value); });
    }
    return settingsCache;
  };
  C.setting = function (k) { return C.settings()[k]; };
  C.find = function (t, id, key) {
    key = key || 'id';
    var rows = db.all(t);
    for (var i = 0; i < rows.length; i++) if (String(rows[i][key]) === String(id)) return rows[i];
    return null;
  };
  C.must = function (t, id, label) {
    var r = C.find(t, id);
    if (!r) throw new Error((label || '항목') + '을(를) 찾을 수 없습니다.');
    return r;
  };
  C.member = function (id) { return C.find('Members', id); };
  C.name = function (id) { var m = C.member(id); return m ? m.name : '(알 수 없음)'; };
  C.isAdmin = function (m) { return m && (m.role === 'admin' || m.role === 'subadmin'); };
  C.activeMembers = function () { return db.all('Members').filter(function (m) { return m.status === 'active'; }); };
  C.auth = function (token) {
    if (!token) throw new Error('로그인이 필요합니다.');
    var s = C.find('Sessions', token, 'token');
    if (!s) throw new Error('로그인이 필요합니다.');
    var m = C.member(s.memberId);
    if (!m) throw new Error('로그인이 필요합니다.');
    if (m.status === 'pending') throw new Error('관리자 승인을 기다리고 있습니다.');
    if (m.status !== 'active') throw new Error('사용할 수 없는 계정입니다. 관리자에게 문의하세요.');
    return m;
  };
  C.audit = function (actor, action, target, detail) {
    db.insert('Audit', { id: C.id('L'), actorId: actor.id, action: action, target: target || '', detail: detail || '', createdAt: C.now() });
  };
  C.notify = function (ids, title, body, link) {
    var seen = {};
    ids.forEach(function (id) {
      if (!id || seen[id]) return;
      seen[id] = true;
      var m = C.member(id);
      if (!m || m.status !== 'active') return;
      db.insert('Notifications', { id: C.id('N'), memberId: id, title: title, body: body, link: link || '', read: '', createdAt: C.now() });
      var tokens = coreJson(m.fcmTokens, []);
      if (tokens.length && hooks.push) {
        var invalid = [];
        try { invalid = hooks.push(tokens, { title: title, body: body, link: link || '' }) || []; } catch (e) { invalid = []; }
        if (invalid.length) {
          var left = tokens.filter(function (t) { return invalid.indexOf(t) < 0; });
          db.update('Members', 'id', id, { fcmTokens: JSON.stringify(left) });
        }
      }
    });
  };
  C.dateLabel = function (d) {
    var parts = String(d).split('-');
    var dt = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return Number(parts[1]) + '/' + Number(parts[2]) + '(' + CORE_WEEK[dt.getDay()] + ')';
  };
  C.reqSummary = function (r) {
    return C.dateLabel(r.date) + ' ' + r.start + '~' + r.end + ', ' + r.farmName;
  };
  return C;
}

function coreJson(s, def) {
  if (s === null || s === undefined || s === '') return def;
  if (typeof s !== 'string') return s;
  try { return JSON.parse(s); } catch (e) { return def; }
}

function coreNum(v, def) {
  if (v === undefined || v === null || String(v).trim() === '') return def;
  var n = Number(String(v).replace(/[^0-9.-]/g, ''));
  return isNaN(n) ? def : n;
}

function corePublicMember(m, full) {
  var o = { id: m.id, name: m.name, phone: m.phone, role: m.role, status: m.status };
  if (full) { o.createdAt = m.createdAt; o.lastLoginAt = m.lastLoginAt; o.pushCount = coreJson(m.fcmTokens, []).length; }
  return o;
}

function coreCheckDate(d) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(d))) throw new Error('날짜 형식이 올바르지 않습니다.');
}
function coreCheckTime(t) {
  if (!/^\d{2}:\d{2}$/.test(String(t))) throw new Error('시간 형식이 올바르지 않습니다.');
}
function coreCleanPhone(p) { return String(p || '').replace(/[^0-9]/g, ''); }

// ---------------------------------------------------------------------
// 로그인 없이 가능한 요청
// ---------------------------------------------------------------------
var CORE_PUBLIC = {
  join: function (C, p) {
    var name = String(p.name || '').trim();
    var phone = coreCleanPhone(p.phone);
    var pin = String(p.pin || '');
    if (!name) throw new Error('이름을 입력하세요.');
    if (phone.length < 10 || phone.length > 11) throw new Error('휴대폰 번호를 확인하세요.');
    if (!/^\d{4,6}$/.test(pin)) throw new Error('비밀번호는 숫자 4~6자리입니다.');
    var members = C.db.all('Members');
    var first = members.length === 0;
    if (!first && String(p.inviteCode || '').trim() !== String(C.setting('inviteCode'))) throw new Error('초대코드가 맞지 않습니다.');
    var exist = members.filter(function (m) { return m.phone === phone; })[0];
    if (exist && exist.status !== 'withdrawn') throw new Error('이미 가입된 번호입니다. 로그인해 주세요.');
    var data = { name: name, phone: phone, pinHash: C.hooks.hash(phone + ':' + pin), role: first ? 'admin' : 'member', status: first ? 'active' : 'pending', createdAt: C.now() };
    var id;
    if (exist) { id = exist.id; data.role = 'member'; C.db.update('Members', 'id', id, data); }
    else { id = C.id('M'); data.id = id; data.fcmTokens = '[]'; data.lastLoginAt = ''; C.db.insert('Members', data); }
    if (first) return { first: true, status: 'active' };
    var admins = C.activeMembers().filter(function (m) { return C.isAdmin(m); }).map(function (m) { return m.id; });
    C.notify(admins, '가입 신청', name + '님이 가입을 신청했습니다. 승인해 주세요.', '#/admin');
    return { status: 'pending' };
  },
  login: function (C, p) {
    var phone = coreCleanPhone(p.phone);
    var m = C.db.all('Members').filter(function (x) { return x.phone === phone; })[0];
    if (!m || m.pinHash !== C.hooks.hash(phone + ':' + String(p.pin || ''))) throw new Error('휴대폰 번호 또는 비밀번호가 맞지 않습니다.');
    if (m.status === 'pending') return { pending: true };
    if (m.status !== 'active') throw new Error('사용할 수 없는 계정입니다. 관리자에게 문의하세요.');
    var token = C.hooks.uuid() + C.hooks.uuid().slice(0, 8);
    C.db.insert('Sessions', { token: token, memberId: m.id, createdAt: C.now() });
    C.db.update('Members', 'id', m.id, { lastLoginAt: C.now() });
    return { token: token, me: corePublicMember(m) };
  }
};

// ---------------------------------------------------------------------
// 로그인 후 요청
// ---------------------------------------------------------------------
var CORE_ACTIONS = {};

CORE_ACTIONS['auth.logout'] = function (C, me, p) {
  return { done: true };
};

CORE_ACTIONS['bootstrap'] = function (C, me, p) {
  var admin = C.isAdmin(me);
  var s = C.settings();
  var settings = { appName: s.appName, maxMembers: s.maxMembers, defaultPay: s.defaultPay, defaultFee: s.defaultFee };
  if (admin) settings.inviteCode = s.inviteCode;
  var unread = C.db.all('Notifications').filter(function (n) { return n.memberId === me.id && !n.read; }).length;
  return {
    me: corePublicMember(me, true),
    settings: settings,
    members: C.db.all('Members').filter(function (m) { return m.status === 'active' || (admin && m.status !== 'withdrawn'); }).map(function (m) { return corePublicMember(m); }),
    farms: C.db.all('Farms').filter(function (f) { return String(f.active) !== 'false'; }),
    requests: C.db.all('Requests').map(function (r) { r.payAmount = coreNum(r.payAmount, 0); r.feeAmount = coreNum(r.feeAmount, 0); return r; }),
    applicants: C.db.all('Applicants'),
    shifts: C.db.all('Shifts'),
    notices: C.db.all('Notices').slice(-10).reverse(),
    unread: unread,
    myRecordCount: C.db.all('Records').filter(function (r) { return r.recorderId === me.id; }).length,
    serverTime: C.now()
  };
};

CORE_ACTIONS['shift.toggle'] = function (C, me, p) {
  coreCheckDate(p.date);
  var ex = C.db.all('Shifts').filter(function (s) { return s.memberId === me.id && s.date === p.date; })[0];
  if (ex) { C.db.remove('Shifts', 'id', ex.id); return { on: false }; }
  C.db.insert('Shifts', { id: C.id('S'), memberId: me.id, date: p.date, createdAt: C.now() });
  return { on: true };
};

CORE_ACTIONS['farm.save'] = function (C, me, p) {
  var f = p.farm || {};
  var name = String(f.name || '').trim();
  if (!name) throw new Error('농장 이름을 입력하세요.');
  if (!f.roadAddr && !f.jibunAddr) throw new Error('주소 검색으로 주소를 입력하세요.');
  var data = {
    name: name, ownerName: String(f.ownerName || '').trim(), ownerPhone: coreCleanPhone(f.ownerPhone),
    zonecode: String(f.zonecode || ''), roadAddr: String(f.roadAddr || ''), jibunAddr: String(f.jibunAddr || ''),
    detail: String(f.detail || '').trim(), memo: String(f.memo || '').trim()
  };
  if (f.id) {
    var old = C.must('Farms', f.id, '농장');
    if (old.createdBy !== me.id && !C.isAdmin(me)) throw new Error('등록한 사람이나 관리자만 수정할 수 있습니다.');
    C.db.update('Farms', 'id', f.id, data);
    if (old.createdBy !== me.id) C.audit(me, '농장 수정', name, '');
    return C.find('Farms', f.id);
  }
  data.id = C.id('F'); data.active = 'true'; data.createdBy = me.id; data.createdAt = C.now();
  C.db.insert('Farms', data);
  return data;
};

CORE_ACTIONS['admin.farmDeactivate'] = function (C, me, p) {
  var f = C.must('Farms', p.id, '농장');
  C.db.update('Farms', 'id', f.id, { active: 'false' });
  C.audit(me, '농장 삭제', f.name, '');
  return { done: true };
};

CORE_ACTIONS['request.create'] = function (C, me, p) {
  var type = p.type === 'urgent' ? 'urgent' : 'normal';
  var mode = p.mode === 'designate' ? 'designate' : 'all';
  coreCheckDate(p.date); coreCheckTime(p.start); coreCheckTime(p.end);
  var farm = C.must('Farms', p.farmId, '농장');
  var designatedId = '';
  if (mode === 'designate') {
    var d = C.member(p.designatedId);
    if (!d || d.status !== 'active' || d.id === me.id) throw new Error('지목할 기술자를 선택하세요.');
    designatedId = d.id;
  }
  var r = {
    id: C.id('R'), requesterId: me.id, type: type, mode: mode, designatedId: designatedId,
    date: p.date, start: p.start, end: p.end, farmId: farm.id, farmName: farm.name,
    zonecode: farm.zonecode, roadAddr: farm.roadAddr, jibunAddr: farm.jibunAddr, detail: farm.detail, ownerPhone: farm.ownerPhone,
    memo: String(p.memo || '').trim(), status: 'open', workerId: '', createdAt: C.now(),
    confirmedAt: '', doneAt: '', cancelledAt: '', cancelReason: '', payAmount: '', feeAmount: '', sentAt: '', receivedAt: ''
  };
  C.db.insert('Requests', r);
  var title = (type === 'urgent' ? '🚨 긴급 ' : '') + '대체근무 요청';
  var body = C.reqSummary(r) + ' · 요청자 ' + me.name;
  if (mode === 'designate') C.notify([designatedId], title + ' (지목)', body + ' · ' + C.name(designatedId) + '님께 먼저 요청했습니다.', '#/req/' + r.id);
  else C.notify(C.activeMembers().filter(function (m) { return m.id !== me.id; }).map(function (m) { return m.id; }), title, body, '#/req/' + r.id);
  return r;
};

function coreOpenReq(C, id) {
  var r = C.must('Requests', id, '요청');
  if (r.status !== 'open') throw new Error('이미 마감되었거나 취소된 요청입니다.');
  return r;
}
function coreMyApplicant(C, rid, mid) {
  return C.db.all('Applicants').filter(function (a) { return a.requestId === rid && a.memberId === mid; })[0];
}

CORE_ACTIONS['request.apply'] = function (C, me, p) {
  var r = coreOpenReq(C, p.id);
  if (r.requesterId === me.id) throw new Error('내 요청에는 신청할 수 없습니다.');
  if (r.mode === 'designate' && r.designatedId !== me.id) throw new Error('지목된 기술자만 신청할 수 있습니다.');
  var a = coreMyApplicant(C, r.id, me.id);
  if (a && a.status === 'applied') return a;
  if (a) C.db.update('Applicants', 'id', a.id, { status: 'applied', createdAt: C.now() });
  else C.db.insert('Applicants', { id: C.id('A'), requestId: r.id, memberId: me.id, status: 'applied', createdAt: C.now() });
  C.notify([r.requesterId], '신청 도착', me.name + '님이 ' + C.reqSummary(r) + ' 대체근무를 신청했습니다. 선택해 주세요.', '#/req/' + r.id);
  return { done: true };
};

CORE_ACTIONS['request.unapply'] = function (C, me, p) {
  var r = coreOpenReq(C, p.id);
  var a = coreMyApplicant(C, r.id, me.id);
  if (a) C.db.update('Applicants', 'id', a.id, { status: 'withdrawn' });
  C.notify([r.requesterId], '신청 취소', me.name + '님이 ' + C.reqSummary(r) + ' 신청을 취소했습니다.', '#/req/' + r.id);
  return { done: true };
};

CORE_ACTIONS['request.decline'] = function (C, me, p) {
  var r = coreOpenReq(C, p.id);
  if (r.mode !== 'designate' || r.designatedId !== me.id) throw new Error('지목된 요청이 아닙니다.');
  var a = coreMyApplicant(C, r.id, me.id);
  if (a) C.db.update('Applicants', 'id', a.id, { status: 'declined' });
  else C.db.insert('Applicants', { id: C.id('A'), requestId: r.id, memberId: me.id, status: 'declined', createdAt: C.now() });
  C.notify([r.requesterId], '지목 요청 거절', me.name + '님이 ' + C.reqSummary(r) + ' 요청을 거절했습니다. 전체 요청으로 바꿀 수 있어요.', '#/req/' + r.id);
  return { done: true };
};

CORE_ACTIONS['request.openAll'] = function (C, me, p) {
  var r = coreOpenReq(C, p.id);
  if (r.requesterId !== me.id && !C.isAdmin(me)) throw new Error('요청자만 바꿀 수 있습니다.');
  C.db.update('Requests', 'id', r.id, { mode: 'all' });
  var title = (r.type === 'urgent' ? '🚨 긴급 ' : '') + '대체근무 요청';
  C.notify(C.activeMembers().filter(function (m) { return m.id !== r.requesterId && m.id !== r.designatedId; }).map(function (m) { return m.id; }),
    title, C.reqSummary(r) + ' · 요청자 ' + C.name(r.requesterId), '#/req/' + r.id);
  return { done: true };
};

CORE_ACTIONS['request.select'] = function (C, me, p) {
  var r = coreOpenReq(C, p.id);
  var byAdmin = r.requesterId !== me.id;
  if (byAdmin && !C.isAdmin(me)) throw new Error('요청자만 근무자를 선택할 수 있습니다.');
  var a = coreMyApplicant(C, r.id, p.memberId);
  if (!a || a.status !== 'applied') throw new Error('신청자가 아닙니다.');
  C.db.update('Requests', 'id', r.id, {
    status: 'confirmed', workerId: p.memberId, confirmedAt: C.now(),
    payAmount: C.setting('defaultPay'), feeAmount: C.setting('defaultFee')
  });
  C.db.update('Applicants', 'id', a.id, { status: 'selected' });
  if (byAdmin) C.audit(me, '근무자 대신 선택', r.id, C.reqSummary(r) + ' → ' + C.name(p.memberId));
  C.notify([p.memberId], '✅ 대체근무 확정', C.reqSummary(r) + ' 근무가 확정됐습니다. 요청자 ' + C.name(r.requesterId), '#/req/' + r.id);
  var others = C.db.all('Applicants').filter(function (x) { return x.requestId === r.id && x.status === 'applied' && x.memberId !== p.memberId; });
  C.notify(others.map(function (x) { return x.memberId; }), '대체근무 마감', C.reqSummary(r) + ' 요청은 다른 분으로 확정됐습니다. 신청해 주셔서 감사합니다.', '#/req/' + r.id);
  if (byAdmin) C.notify([r.requesterId], '관리자가 근무자를 선택했습니다', C.reqSummary(r) + ' → ' + C.name(p.memberId), '#/req/' + r.id);
  return { done: true };
};

CORE_ACTIONS['request.cancel'] = function (C, me, p) {
  var r = C.must('Requests', p.id, '요청');
  if (r.status === 'cancelled') return { done: true };
  if (r.status === 'done' && !C.isAdmin(me)) throw new Error('완료된 근무는 관리자만 취소할 수 있습니다.');
  var byAdmin = r.requesterId !== me.id;
  if (byAdmin && !C.isAdmin(me)) throw new Error('요청자만 취소할 수 있습니다.');
  var reason = String(p.reason || '').trim();
  C.db.update('Requests', 'id', r.id, { status: 'cancelled', cancelledAt: C.now(), cancelReason: reason });
  if (byAdmin) C.audit(me, '요청 강제 취소', r.id, C.reqSummary(r) + (reason ? ' · 사유: ' + reason : ''));
  var ids = [r.workerId];
  C.db.all('Applicants').forEach(function (a) { if (a.requestId === r.id && a.status === 'applied') ids.push(a.memberId); });
  if (byAdmin) ids.push(r.requesterId);
  C.notify(ids.filter(function (x) { return x && x !== me.id; }), '대체근무 취소', C.reqSummary(r) + ' 요청이 취소됐습니다.' + (reason ? ' 사유: ' + reason : ''), '#/req/' + r.id);
  return { done: true };
};

CORE_ACTIONS['request.complete'] = function (C, me, p) {
  var r = C.must('Requests', p.id, '요청');
  if (r.status !== 'confirmed') throw new Error('확정된 근무만 완료 처리할 수 있습니다.');
  if (me.id !== r.workerId && me.id !== r.requesterId && !C.isAdmin(me)) throw new Error('관련된 사람만 완료 처리할 수 있습니다.');
  var pay = coreNum(p.payAmount, coreNum(r.payAmount, 0));
  var fee = coreNum(p.feeAmount, coreNum(r.feeAmount, 0));
  var patch = { status: 'done', doneAt: C.now(), payAmount: pay, feeAmount: fee };
  if (fee <= 0) { patch.sentAt = C.now(); patch.receivedAt = C.now(); }
  C.db.update('Requests', 'id', r.id, patch);
  if (me.id !== r.workerId && me.id !== r.requesterId) C.audit(me, '근무 완료 대신 처리', r.id, C.reqSummary(r));
  var msg = C.reqSummary(r) + ' 근무 완료. ' + C.name(r.workerId) + '님 ' + pay.toLocaleString() + '원 수령' + (fee > 0 ? ' → ' + C.name(r.requesterId) + '님께 ' + fee.toLocaleString() + '원 송금' : '');
  C.notify([r.workerId, r.requesterId].filter(function (x) { return x !== me.id; }), '근무 완료 · 정산 안내', msg, '#/req/' + r.id);
  return { done: true };
};

CORE_ACTIONS['request.setAmounts'] = function (C, me, p) {
  var r = C.must('Requests', p.id, '요청');
  var involved = me.id === r.workerId || me.id === r.requesterId;
  if (!involved && !C.isAdmin(me)) throw new Error('권한이 없습니다.');
  if (r.sentAt && !C.isAdmin(me)) throw new Error('송금 후에는 관리자만 금액을 바꿀 수 있습니다.');
  var pay = coreNum(p.payAmount, 0), fee = coreNum(p.feeAmount, 0);
  C.db.update('Requests', 'id', r.id, { payAmount: pay, feeAmount: fee });
  var other = me.id === r.workerId ? r.requesterId : r.workerId;
  if (!involved) { C.audit(me, '정산 금액 변경', r.id, C.reqSummary(r) + ' · 수령 ' + pay + ' / 송금 ' + fee); other = null; }
  C.notify([other, !involved ? r.workerId : null, !involved ? r.requesterId : null].filter(Boolean),
    '정산 금액 변경', C.reqSummary(r) + ' · 수령 ' + pay.toLocaleString() + '원 / 송금 ' + fee.toLocaleString() + '원 (변경: ' + me.name + ')', '#/req/' + r.id);
  return { done: true };
};

CORE_ACTIONS['settle.sent'] = function (C, me, p) {
  var r = C.must('Requests', p.id, '요청');
  if (r.status !== 'done') throw new Error('근무 완료 후 송금 처리할 수 있습니다.');
  if (me.id !== r.workerId && !C.isAdmin(me)) throw new Error('근무자만 송금 완료를 누를 수 있습니다.');
  C.db.update('Requests', 'id', r.id, { sentAt: C.now() });
  if (me.id !== r.workerId) C.audit(me, '송금 완료 대신 처리', r.id, C.reqSummary(r));
  C.notify([r.requesterId], '💰 송금 완료', C.name(r.workerId) + '님이 ' + coreNum(r.feeAmount, 0).toLocaleString() + '원을 보냈습니다. 입금을 확인해 주세요.', '#/req/' + r.id);
  return { done: true };
};

CORE_ACTIONS['settle.received'] = function (C, me, p) {
  var r = C.must('Requests', p.id, '요청');
  if (!r.sentAt) throw new Error('근무자가 송금 완료를 누른 뒤 확인할 수 있습니다.');
  if (me.id !== r.requesterId && !C.isAdmin(me)) throw new Error('요청자만 입금 확인을 할 수 있습니다.');
  C.db.update('Requests', 'id', r.id, { receivedAt: C.now() });
  if (me.id !== r.requesterId) C.audit(me, '입금 확인 대신 처리', r.id, C.reqSummary(r));
  C.notify([r.workerId], '입금 확인 완료', C.name(r.requesterId) + '님이 ' + C.reqSummary(r) + ' 정산 입금을 확인했습니다.', '#/req/' + r.id);
  return { done: true };
};

// --- 인공수정 기록 ---------------------------------------------------
function coreCanSeeRecord(C, me, rec, req) {
  if (C.isAdmin(me)) return true;
  if (rec.recorderId === me.id) return true;
  if (req && (req.requesterId === me.id || req.workerId === me.id)) return true;
  return false;
}

CORE_ACTIONS['record.save'] = function (C, me, p) {
  var x = p.record || {};
  var req = C.must('Requests', x.requestId, '근무');
  if (req.status !== 'confirmed' && req.status !== 'done') throw new Error('확정된 근무에만 기록할 수 있습니다.');
  if (me.id !== req.workerId && me.id !== req.requesterId && !C.isAdmin(me)) throw new Error('이 근무의 근무자나 요청자만 기록할 수 있습니다.');
  var animalId = String(x.animalId || '').replace(/[^0-9]/g, '');
  if (!animalId) throw new Error('개체번호(이력번호)를 입력하세요.');
  if (!x.datetime) throw new Error('수정 일시를 입력하세요.');
  var keep = (p.keepPhotos || []).slice(0, 6);
  var add = (p.newPhotos || []).slice(0, Math.max(0, 6 - keep.length));
  var photos = keep.slice();
  add.forEach(function (dataUrl, i) {
    var name = req.date + '_' + animalId + '_' + (photos.length + 1) + '.jpg';
    photos.push(C.hooks.saveImage(dataUrl, name));
  });
  var data = {
    requestId: req.id, farmId: req.farmId, farmName: req.farmName,
    animalType: x.animalType === '젖소' ? '젖소' : '한우', animalId: animalId,
    semen: String(x.semen || '').trim(), datetime: String(x.datetime), round: String(x.round || '1'),
    heat: String(x.heat || ''), memo: String(x.memo || '').trim(), photos: JSON.stringify(photos), updatedAt: C.now()
  };
  var id = x.id;
  if (id) {
    var old = C.must('Records', id, '기록');
    if (old.recorderId !== me.id && !C.isAdmin(me)) throw new Error('기록한 사람이나 관리자만 고칠 수 있습니다.');
    C.db.update('Records', 'id', id, data);
    if (old.recorderId !== me.id) C.audit(me, '수정 기록 정정', id, '개체 ' + animalId);
  } else {
    id = C.id('V'); data.id = id; data.recorderId = me.id; data.createdAt = C.now();
    C.db.insert('Records', data);
  }
  var notifyIds = [req.requesterId, req.workerId].filter(function (m) { return m && m !== me.id; });
  C.notify(notifyIds, '🐄 인공수정 기록 ' + (x.id ? '수정' : '등록'),
    req.farmName + ' · ' + data.animalType + ' ' + animalId + ' · ' + data.round + '차 · 기록 ' + me.name, '#/req/' + req.id);
  return C.find('Records', id);
};

CORE_ACTIONS['record.delete'] = function (C, me, p) {
  var rec = C.must('Records', p.id, '기록');
  if (rec.recorderId !== me.id && !C.isAdmin(me)) throw new Error('기록한 사람이나 관리자만 삭제할 수 있습니다.');
  C.db.remove('Records', 'id', rec.id);
  C.audit(me, '수정 기록 삭제', rec.id, rec.farmName + ' · 개체 ' + rec.animalId);
  return { done: true };
};

CORE_ACTIONS['records.list'] = function (C, me, p) {
  var reqs = {};
  C.db.all('Requests').forEach(function (r) { reqs[r.id] = r; });
  var animal = p.animalId ? String(p.animalId).replace(/[^0-9]/g, '') : '';
  return C.db.all('Records').filter(function (rec) {
    if (p.requestId && rec.requestId !== p.requestId) return false;
    if (animal && rec.animalId !== animal) return false;
    return coreCanSeeRecord(C, me, rec, reqs[rec.requestId]);
  }).map(function (rec) { rec.photos = coreJson(rec.photos, []); return rec; })
    .sort(function (a, b) { return String(b.datetime).localeCompare(String(a.datetime)); });
};

// --- 근무 메모 (글 + 사진) ---------------------------------------------
function coreNoteReq(C, me, requestId) {
  var req = C.must('Requests', requestId, '근무');
  if (req.status !== 'confirmed' && req.status !== 'done') throw new Error('확정된 근무에만 메모를 남길 수 있습니다.');
  if (me.id !== req.workerId && me.id !== req.requesterId && !C.isAdmin(me)) throw new Error('이 근무의 근무자나 요청자만 볼 수 있습니다.');
  return req;
}

CORE_ACTIONS['note.save'] = function (C, me, p) {
  var x = p.note || {};
  var req = coreNoteReq(C, me, x.requestId);
  var body = String(x.body || '').trim();
  var keep = (p.keepPhotos || []).slice(0, 6);
  var add = (p.newPhotos || []).slice(0, Math.max(0, 6 - keep.length));
  if (!body && !keep.length && !add.length) throw new Error('메모나 사진을 넣어 주세요.');
  var photos = keep.slice();
  add.forEach(function (dataUrl) {
    photos.push(C.hooks.saveImage(dataUrl, req.date + '_메모_' + (photos.length + 1) + '.jpg'));
  });
  var id = x.id;
  if (id) {
    var old = C.must('WorkNotes', id, '메모');
    if (old.authorId !== me.id && !C.isAdmin(me)) throw new Error('작성한 사람이나 관리자만 고칠 수 있습니다.');
    C.db.update('WorkNotes', 'id', id, { body: body, photos: JSON.stringify(photos), updatedAt: C.now() });
    if (old.authorId !== me.id) C.audit(me, '근무 메모 정정', id, C.reqSummary(req));
  } else {
    id = C.id('W');
    C.db.insert('WorkNotes', { id: id, requestId: req.id, authorId: me.id, body: body, photos: JSON.stringify(photos), createdAt: C.now(), updatedAt: '' });
  }
  C.notify([req.requesterId, req.workerId].filter(function (m) { return m && m !== me.id; }),
    '📝 근무 메모 ' + (x.id ? '수정' : '도착'),
    req.farmName + ' · ' + me.name + ': ' + (body ? body.slice(0, 40) : '사진 ' + photos.length + '장'), '#/req/' + req.id);
  var n = C.find('WorkNotes', id); n.photos = coreJson(n.photos, []); return n;
};

CORE_ACTIONS['note.delete'] = function (C, me, p) {
  var n = C.must('WorkNotes', p.id, '메모');
  if (n.authorId !== me.id && !C.isAdmin(me)) throw new Error('작성한 사람이나 관리자만 삭제할 수 있습니다.');
  C.db.remove('WorkNotes', 'id', n.id);
  if (n.authorId !== me.id) C.audit(me, '근무 메모 삭제', n.id, '');
  return { done: true };
};

CORE_ACTIONS['notes.list'] = function (C, me, p) {
  coreNoteReq(C, me, p.requestId);
  return C.db.all('WorkNotes').filter(function (n) { return n.requestId === p.requestId; })
    .map(function (n) { n.photos = coreJson(n.photos, []); return n; })
    .sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); });
};

// --- 알림 -----------------------------------------------------------
CORE_ACTIONS['notifications.list'] = function (C, me, p) {
  return C.db.all('Notifications').filter(function (n) { return n.memberId === me.id; }).slice(-60).reverse();
};
CORE_ACTIONS['notifications.readAll'] = function (C, me, p) {
  C.db.all('Notifications').forEach(function (n) { if (n.memberId === me.id && !n.read) C.db.update('Notifications', 'id', n.id, { read: '1' }); });
  return { done: true };
};
CORE_ACTIONS['push.register'] = function (C, me, p) {
  var t = String(p.token || '');
  if (!t) throw new Error('토큰이 없습니다.');
  var tokens = coreJson(me.fcmTokens, []).filter(function (x) { return x !== t; });
  tokens.push(t);
  C.db.update('Members', 'id', me.id, { fcmTokens: JSON.stringify(tokens.slice(-5)) });
  return { count: Math.min(tokens.length, 5) };
};
CORE_ACTIONS['push.test'] = function (C, me, p) {
  C.notify([me.id], '알림 테스트', '알림이 정상적으로 도착했습니다 👍', '#/notifications');
  return { done: true };
};
CORE_ACTIONS['me.changePin'] = function (C, me, p) {
  if (me.pinHash !== C.hooks.hash(me.phone + ':' + String(p.oldPin || ''))) throw new Error('현재 비밀번호가 맞지 않습니다.');
  if (!/^\d{4,6}$/.test(String(p.newPin || ''))) throw new Error('새 비밀번호는 숫자 4~6자리입니다.');
  C.db.update('Members', 'id', me.id, { pinHash: C.hooks.hash(me.phone + ':' + p.newPin) });
  return { done: true };
};

// --- 관리자 -----------------------------------------------------------
CORE_ACTIONS['admin.members'] = function (C, me, p) {
  return C.db.all('Members').map(function (m) { return corePublicMember(m, true); });
};

CORE_ACTIONS['admin.setStatus'] = function (C, me, p) {
  var m = C.must('Members', p.id, '회원');
  var st = p.status;
  if (['active', 'suspended', 'withdrawn'].indexOf(st) < 0) throw new Error('잘못된 상태입니다.');
  if (st === 'active' && m.status !== 'active') {
    var max = coreNum(C.setting('maxMembers'), 7);
    if (C.activeMembers().length >= max) throw new Error('최대 인원(' + max + '명)이 찼습니다. 설정에서 인원을 늘리거나 다른 회원을 정리하세요.');
  }
  if (st !== 'active' && m.role === 'admin') {
    var admins = C.activeMembers().filter(function (x) { return x.role === 'admin'; });
    if (admins.length <= 1) throw new Error('관리자가 한 명뿐입니다. 다른 회원을 관리자로 지정한 뒤 진행하세요.');
  }
  var patch = { status: st };
  if (st !== 'active') {
    patch.fcmTokens = '[]';
    C.db.all('Sessions').forEach(function (s) { if (s.memberId === m.id) C.db.remove('Sessions', 'token', s.token); });
    if (st === 'withdrawn' && m.role !== 'member') patch.role = 'member';
  }
  var before = m.status;
  C.db.update('Members', 'id', m.id, patch);
  var label = { active: before === 'pending' ? '가입 승인' : '활동 재개', suspended: '일시 정지', withdrawn: '탈퇴 처리' }[st];
  C.audit(me, label, m.name, '');
  if (st === 'active') C.notify([m.id], before === 'pending' ? '가입 승인 완료' : '계정 재개', '이제 대체근무 앱을 사용할 수 있습니다.', '#/');
  return { done: true };
};

CORE_ACTIONS['admin.setRole'] = function (C, me, p) {
  if (me.role !== 'admin') throw new Error('관리자 지정은 관리자만 할 수 있습니다.');
  var m = C.must('Members', p.id, '회원');
  if (['admin', 'subadmin', 'member'].indexOf(p.role) < 0) throw new Error('잘못된 역할입니다.');
  if (m.status !== 'active') throw new Error('활동 중인 회원만 지정할 수 있습니다.');
  if (m.role === 'admin' && p.role !== 'admin') {
    var admins = C.activeMembers().filter(function (x) { return x.role === 'admin'; });
    if (admins.length <= 1) throw new Error('관리자가 최소 한 명은 있어야 합니다.');
  }
  C.db.update('Members', 'id', m.id, { role: p.role });
  var label = { admin: '관리자', subadmin: '부관리자', member: '일반 회원' }[p.role];
  C.audit(me, '역할 변경', m.name, label);
  C.notify([m.id], '역할 변경', '회원님의 역할이 ' + label + '(으)로 바뀌었습니다.', '#/me');
  return { done: true };
};

CORE_ACTIONS['admin.resetPin'] = function (C, me, p) {
  var m = C.must('Members', p.id, '회원');
  if (!/^\d{4,6}$/.test(String(p.pin || ''))) throw new Error('비밀번호는 숫자 4~6자리입니다.');
  C.db.update('Members', 'id', m.id, { pinHash: C.hooks.hash(m.phone + ':' + p.pin) });
  C.audit(me, '비밀번호 초기화', m.name, '');
  return { done: true };
};

CORE_ACTIONS['admin.saveSettings'] = function (C, me, p) {
  var v = p.values || {};
  var allowed = ['appName', 'inviteCode', 'maxMembers', 'defaultPay', 'defaultFee'];
  var changed = [];
  var cur = C.settings();
  allowed.forEach(function (k) {
    if (v[k] === undefined || String(v[k]) === String(cur[k])) return;
    var val = String(v[k]).trim();
    if (k !== 'appName' && k !== 'inviteCode') val = String(coreNum(val, 0));
    if (k === 'maxMembers' && (Number(val) < 2 || Number(val) > 30)) throw new Error('최대 인원은 2~30명 사이로 정하세요.');
    if (C.find('Settings', k, 'key')) C.db.update('Settings', 'key', k, { value: val });
    else C.db.insert('Settings', { key: k, value: val });
    changed.push(k + '=' + (k === 'inviteCode' ? '****' : val));
  });
  if (changed.length) C.audit(me, '설정 변경', '', changed.join(', '));
  return { done: true };
};

CORE_ACTIONS['admin.notice'] = function (C, me, p) {
  var title = String(p.title || '').trim(), body = String(p.body || '').trim();
  if (!title) throw new Error('공지 제목을 입력하세요.');
  C.db.insert('Notices', { id: C.id('T'), authorId: me.id, title: title, body: body, createdAt: C.now() });
  C.notify(C.activeMembers().map(function (m) { return m.id; }), '📢 ' + title, body, '#/');
  return { done: true };
};

CORE_ACTIONS['admin.audit'] = function (C, me, p) {
  return C.db.all('Audit').slice(-150).reverse().map(function (a) { a.actorName = C.name(a.actorId); return a; });
};
