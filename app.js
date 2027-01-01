(function () {
  'use strict';

  var N = window.Native || null;
  /* 아이패드 · 컴퓨터의 브라우저로 여는 웹 판이면 그 판 번호(tools/web/build.py 가 web.js 에 적음). 휴대폰 앱과 미리보기에서는 빈 글. */
  var WEB = !N && window.SURVIVAL_WEB ? String(window.SURVIVAL_WEB) : '';
  /* 화면이 멈추는 문제가 생기면 적어 두었다가 「문제 보내기」로 보낼 수 있게 한다. 내역 내용은 담지 않는다. */
  var ERRS = [];
  try { ERRS = JSON.parse(localStorage.getItem('survival-errs') || '[]') || []; } catch (e) { ERRS = []; }
  function noteErr(msg) {
    ERRS.unshift({ at: Date.now(), m: String(msg).slice(0, 300) }); ERRS = ERRS.slice(0, 8);
    try { localStorage.setItem('survival-errs', JSON.stringify(ERRS)); } catch (e) {}
  }
  window.addEventListener('error', function (e) { noteErr((e.message || '오류') + ' @' + String(e.filename || '').split('/').pop() + ':' + e.lineno + ':' + e.colno); });
  window.addEventListener('unhandledrejection', function (e) { noteErr('promise: ' + (e.reason && e.reason.message || e.reason)); });
  var KEY = 'survival-data-v1';
  var DEF_OUT = [['장보기', '🛒'], ['외식·배달', '🍚'], ['카페·간식', '☕'], ['편의점', '🏪'], ['술·모임', '🍺'], ['교통·차', '🚌'],
    ['생활·쇼핑', '🧴'], ['미용·옷', '👕'], ['의료·건강', '💊'], ['주거·공과금', '🏠'], ['문화·여가', '🎬'], ['여행', '✈️'],
    ['아이·교육', '📚'], ['반려동물', '🐾'], ['경조사·선물', '🎁'], ['저축·투자', '🏦'], ['대출·이자', '💳'], ['이체·송금', '🔁'],
    ['현금 인출', '🏧'], ['기타', '💸']];
  var DEF_IN = [['급여', '💰'], ['부수입', '🧾'], ['용돈', '🎀'], ['환급', '↩️'], ['이자', '📈'], ['기타수입', '🪙']];
  /* 두 사람이 쓰는 분류. 나간 돈은 생활비 · 고정비 · 용돈 셋이고, 용돈은 누구 것인지 이름과 그림으로 나눈다. */
  function alName(p) { return '용돈(' + p + ')'; }
  function isAl(c) { return /^용돈(\s*\(.*\))?$/.test(c || ''); }
  function cats3(people) {
    var a = function () { return [[alName(people[0]), '💙'], [alName(people[1]), '💝']]; };
    return { out: [['생활비', '🛒'], ['고정비', '🏠']].concat(a()), in: [['급여', '💰'], ['부수입', '🧾']].concat(a(), [['기타수입', '🪙']]) };
  }
  var pictureNames = {
    '🛒': 'grocery', '🍚': 'meal', '☕': 'cafe', '🏪': 'store', '🍺': 'drinks', '🚌': 'bus',
    '🧴': 'shopping', '👕': 'clothes', '💊': 'health', '🏠': 'house', '🎬': 'cinema', '✈️': 'travel',
    '📚': 'books', '🐾': 'pet', '🎁': 'gift', '🏦': 'saving', '💳': 'credit', '🔁': 'transfer',
    '🏧': 'atm', '💸': 'misc', '💰': 'salary', '🧾': 'sidejob', '🎀': 'allowance', '↩️': 'refund',
    '📈': 'interest', '🪙': 'coin', '💙': 'allow-a', '💝': 'allow-b'
  };
  var OLD_ICON = { '수입': '🪙' };
  var METHODS = ['카드', '현금', '계좌', '삼성페이', '기타'];
  var DAYS = ['일', '월', '화', '수', '목', '금', '토'];
  var PALETTE = ['#12b76a', '#3182f6', '#f59f00', '#f04452', '#8b5cf6', '#14b8a6', '#ec4899', '#84cc16'];
  var DAY = 86400000;
  /* 한 건이 이만큼을 넘으면 「큰돈」: 월말 예상에서 날마다 쓰는 돈으로 치지 않는다 */
  var BIG_ONE = 100000;

  var broken = '';
  var S = load();
  var cur = periodOf(new Date());
  var tab = 'list';
  var who = '전체';
  var catF = '';
  var q = '';
  var searching = false;
  var form = null;
  var fixForm = null;
  var syncing = false, syncMsg = '', syncErr = false, syncT = 0;
  var askCb = null;
  var saving = false;
  var shots = null;
  var pressT = 0, pressAt = null, pressed = false;
  var sel = null;
  var detail = null;
  var calDay = 0;
  var presetTs = 0;
  var typeF = '';
  var catSort = 'ts';
  var statsMode = 'm';
  var listLimit = 300, listKey = '';
  var searchScope = 'all', resLimit = 200;
  var backScroll = 0;
  var pickY = 0;
  var catForm = null;
  var ACT = {}, DO = {};

  /* ---------- 저장 ---------- */
  function fresh() {
    return {
      v: 2, me: '남편', people: ['남편', '아내'], budget: 0, startDay: 1, tx: [], pending: [], rules: {}, log: [],
      cats: cats3(['남편', '아내']), cat3: 1,
      fixed: [], sync: null, metaU: 0, metaDirty: false, theme: 'auto', big: false, lastMethod: {}, lastAutoAt: 0, quietUntil: 0, catBudget: {},
      /* 캡처에서 틀리게 읽힌 이름을 사용자가 고친 것: 읽힌 글 → 고친 글. 다음 캡처부터 저절로 고친다. */
      fixes: {},
      /* 사람마다 캡처 · 파일로 마지막으로 넣은 때(누구 → 시각). 두 휴대폰이 같이 본다. impQuiet: 「넣어 주세요」 알림을 닫아 둔 때까지. */
      imp: {}, impQuiet: 0,
      /* catMap: 캡처 · 파일에서 온 분류 이름 → 내가 합쳐 둔 분류(다음에 넣을 때도 그 분류로). ver: 두 휴대폰 가운데 가장 높은 판 번호. */
      catMap: {}, ver: '',
      /* 한 주에 한 번 「내역 넣을 때」 알림(이 휴대폰에만). dow: 0 일요일 ~ 6 토요일. asked: 켤지 한 번 물어봤는지. */
      remind: { on: false, dow: 0, hour: 20 },
      /* 용돈 규칙 안내에서 [확인]한 내역(이 기기에만) */
      alSeen: {},
      /* 겹친 내역을 저절로 정리한 날과, 정리한 것을 보고 닫은 때(이 기기에만) */
      tidyDay: '', tidySeen: 0, tidyV: 2,
      /* 바꾸기 전 이름 → 바꾼 이름. 늦게 올라온 내역의 옛 이름을 옮길 때 쓴다(이 기기에만) */
      was: {}
    };
  }
  function load() {
    var raw = '';
    try { raw = N ? N.loadData() : localStorage.getItem(KEY); } catch (e) {}
    var d = null;
    try { d = raw ? JSON.parse(raw) : null; } catch (e) {}
    var f = fresh();
    if (raw && String(raw).length > 2 && (!d || typeof d !== 'object' || Array.isArray(d))) broken = String(raw);
    if (!d || typeof d !== 'object' || Array.isArray(d)) return f;
    if (d.tidyV === undefined) d.tidyV = 0;
    if (d.cat3 === undefined) d.cat3 = 0;   /* 분류가 스무 개이던 때의 자료: settle3() 이 세 가지로 옮긴다 */
    for (var k in f) if (d[k] === undefined || (d[k] === null && k !== 'sync')) d[k] = f[k];
    ['tx', 'pending', 'log', 'fixed'].forEach(function (a) { if (!Array.isArray(d[a])) d[a] = []; });
    ['rules', 'lastMethod', 'catBudget', 'fixes', 'imp', 'catMap', 'alSeen', 'was'].forEach(function (a) { if (!d[a] || typeof d[a] !== 'object' || Array.isArray(d[a])) d[a] = {}; });
    if (!d.remind || typeof d.remind !== 'object') d.remind = { on: false, dow: 0, hour: 20 };
    d.tx = d.tx.filter(function (t) { return t && typeof t === 'object' && t.id && typeof t.amount === 'number' && typeof t.ts === 'number'; });
    d.fixed = d.fixed.filter(function (x) { return x && x.id && x.name; });
    if (!Array.isArray(d.people) || d.people.length !== 2 || !d.people[0] || !d.people[1]) d.people = f.people;
    if (d.people.indexOf(d.me) < 0) d.me = d.people[0];
    if (!d.cats || !Array.isArray(d.cats.out) || !d.cats.out.length) d.cats = f.cats;
    if (!Array.isArray(d.cats.in) || !d.cats.in.length) d.cats.in = f.cats.in;
    cleanCats(d.cats);
    d.v = 2;
    return d;
  }
  /* 분류의 그림은 화면에 그대로 그리므로 꾸밈 글(<, &, 따옴표)이 들어오지 못하게 한다. 직접 적은 것 · 보관 파일 · 다른 휴대폰에서 온 것 모두 저장할 때 여기를 지난다. */
  function cleanIcon(v) { return String(v == null ? '' : v).replace(/[<>&"'`]/g, '').trim().slice(0, 8) || '🏷️'; }
  function cleanCats(cats) { ['out', 'in'].forEach(function (k) { (cats[k] || []).forEach(function (c) { if (Array.isArray(c) && c[1] !== cleanIcon(c[1])) c[1] = cleanIcon(c[1]); }); }); }
  /* 브라우저는 저장할 수 있는 양이 작다(5MB 쯤). 모자라면 오래된 자동 보관부터 지우고 다시 저장한다. */
  function storeWeb(k, v) {
    for (;;) {
      try { localStorage.setItem(k, v); return; } catch (e) {
        var old = Object.keys(localStorage).filter(function (x) { return x.indexOf('survival-snap-') === 0 && x !== k; }).sort(function (a, b) { return a.slice(-15) < b.slice(-15) ? -1 : 1; })[0];
        if (!old) throw e;
        localStorage.removeItem(old);
      }
    }
  }
  function save() {
    cleanCats(S.cats);
    var raw = JSON.stringify(S), ok = true;
    try { if (N) ok = N.saveData(raw) !== false; else storeWeb(KEY, raw); } catch (e) { ok = false; }
    if (!ok) toast('휴대폰에 저장하지 못했습니다. 저장 공간을 확인해 주세요.');
  }
  /* 고친 때는 늘 앞의 것보다 뒤여야 한다. 다른 휴대폰의 시계가 앞서 있어도 방금 고친 것이 지지 않게. */
  var lastU = 0;
  function touch(t) { lastU = Math.max(Date.now(), lastU + 1, (+t.u || 0) + 1); t.u = lastU; t.dirty = 1; return t; }
  function touchMeta() { S.metaU = Date.now(); S.metaDirty = true; }
  function live() { return S.tx.filter(function (t) { return !t.d; }); }

  /* ---------- 작은 도구 ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function won(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function manNum(v) { v = v / 10000; return String(v >= 10 ? Math.round(v) : Math.round(v * 10) / 10); }
  function man(v) { v = Math.round(v); if (v >= 100000000) return (Math.round(v / 10000000) / 10) + '억'; if (v >= 10000000) return Math.round(v / 10000) + '만'; if (v >= 10000) return (Math.round(v / 1000) / 10) + '만'; return won(v); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function num(v) { return parseInt(String(v).replace(/[^0-9]/g, ''), 10) || 0; }
  function localISO(ts) { var d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function hm(ts) { var d = new Date(ts); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function day0(ts) { var d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }
  function eul(w) { return iga(w) === '이' ? '을' : '를'; }
  function eun(w) { return iga(w) === '이' ? '은' : '는'; }
  /* 「~(으)로」: 받침이 없거나 ㄹ 받침이면 「로」, 다른 받침이면 「으로」. 한글로 끝나지 않으면 알 수 없으니 「(으)로」 */
  function euro(w) { var c = String(w).charCodeAt(String(w).length - 1); if (!(c >= 0xAC00 && c <= 0xD7A3)) return '(으)로'; var j = (c - 0xAC00) % 28; return j === 0 || j === 8 ? '로' : '으로'; }
  function iga(w) { var c = String(w).charCodeAt(String(w).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '이' : '가'; }
  function allCats() { return S.cats.out.concat(S.cats.in); }
  function icon(cat) {
    var all = allCats();
    for (var i = 0; i < all.length; i++) if (all[i][0] === cat) return all[i][1];
    var d = cats3(S.people).out.concat(cats3(S.people).in, DEF_OUT, DEF_IN);
    for (var j = 0; j < d.length; j++) if (d[j][0] === cat) return d[j][1];
    return OLD_ICON[cat] || '💸';
  }

  /* SVG 그림틀은 작은 분류 칩과 큰 삽화에서 같은 PNG를 비율 그대로 표시한다. */
  function picture(file, cls, fallback) {
    return '<svg class="' + cls + '" aria-hidden="true" focusable="false" data-fallback="' + esc(fallback || '') + '">' +
      '<image href="' + file + '.png" width="100%" height="100%"/></svg>';
  }
  document.addEventListener('error', function (event) {
    var frame = event.target.parentNode;
    if (event.target.localName === 'image' && frame && frame.hasAttribute('data-fallback')) {
      frame.replaceWith(document.createTextNode(frame.getAttribute('data-fallback')));
    }
  }, true);
  var uiPictureNames = {
    '📈': 'forecast', '🌿': 'leaf', '🔺': 'rise', '👍': 'less', '📅': 'calendar', '🔒': 'lock',
    '✏️': 'write', '🖼️': 'capture', '📄': 'file', '🔔': 'bell'
  };
  function uiPicture(mark) {
    var name = uiPictureNames[mark];
    return name ? picture('ui-' + name, 'cat-picture', mark) : esc(mark);
  }
  function catPicture(cat, type, glyph) {
    var side = type === 'in' ? S.cats.in : type === 'out' ? S.cats.out : allCats();
    var pair = side.find(function (c) { return c[0] === cat; });
    if (!pair) return esc(glyph || icon(cat));
    var defs = (S.cats.in.indexOf(pair) >= 0 ? DEF_IN.concat(cats3(S.people).in) : DEF_OUT.concat(cats3(S.people).out));
    var mark = pair[1];
    if (defs.some(function (c) { return c[0] === cat && c[1] === mark; }) && pictureNames[mark]) {
      return picture('ic-' + pictureNames[mark], 'cat-picture', mark);
    }
    return esc(mark);
  }

  var toastT = 0, toastFn = null;
  function toast(msg, actLabel, fn) {
    var t = $('toast');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (actLabel ? '<button data-act="toastact">' + esc(actLabel) + '</button>' : '');
    toastFn = fn || null; t.hidden = false; clearTimeout(toastT);
    toastT = setTimeout(function () { t.hidden = true; toastFn = null; }, (actLabel ? 5000 : 2200) + Math.max(0, String(msg || '').length - 18) * 60);   /* 긴 글은 읽을 만큼 더 둔다 */
  }
  function ask(msg, yes, cb, danger) {
    askCb = cb;
    $('dlg').innerHTML = '<div class="dbox"><p>' + esc(msg) + '</p><div class="rowbtn"><button class="btn ghost" data-act="no">취소</button><button class="btn' + (danger ? ' danger' : '') + '" data-act="yes">' + esc(yes) + '</button></div></div>';
    $('dlg').hidden = false;
  }
  function closeAsk() { $('dlg').hidden = true; askCb = null; }

  /* ---------- 달(기간) ---------- */
  function range(c) {
    var d = S.startDay || 1;
    if (d <= 1) return [new Date(c.y, c.m, 1).getTime(), new Date(c.y, c.m + 1, 1).getTime()];
    if (d <= 15) return [new Date(c.y, c.m, d).getTime(), new Date(c.y, c.m + 1, d).getTime()];
    return [new Date(c.y, c.m - 1, d).getTime(), new Date(c.y, c.m, d).getTime()];
  }
  function norm(c) { var d = new Date(c.y, c.m, 1); return { y: d.getFullYear(), m: d.getMonth() }; }
  function periodOf(date) {
    var t = date.getTime();
    for (var k = -1; k <= 1; k++) {
      var c = norm({ y: date.getFullYear(), m: date.getMonth() + k }), r = range(c);
      if (t >= r[0] && t < r[1]) return c;
    }
    return { y: date.getFullYear(), m: date.getMonth() };
  }
  function shift(c, k) { return norm({ y: c.y, m: c.m + k }); }
  function isNow(c) { var n = periodOf(new Date()); return n.y === c.y && n.m === c.m; }
  function periodLabel(c) {
    var s = c.y + '년 ' + (c.m + 1) + '월';
    if ((S.startDay || 1) > 1) { var r = range(c), a = new Date(r[0]), b = new Date(r[1] - DAY); s += ' (' + (a.getMonth() + 1) + '/' + a.getDate() + '~' + (b.getMonth() + 1) + '/' + b.getDate() + ')'; }
    return s;
  }
  /* 합계에서 빼기로 한 내역(이체 · 저축 등)은 all 을 주지 않으면 빠진다. 목록에 보여 줄 때만 all 로 부른다. */
  function inPeriod(c, upTo, all) {
    var r = range(c), end = Math.min(upTo || r[1], r[1]);   /* 「지난달 이맘때」가 짧은 달(2월)을 넘어 이번 달까지 세지 않게 */
    return live().filter(function (t) { return t.ts >= r[0] && t.ts < end && (who === '전체' || t.who === who) && (all || !t.x); });
  }
  function sums(list) {
    var o = { out: 0, inn: 0 };
    list.forEach(function (t) { if (t.x) return; if (t.type === 'in') o.inn += t.amount; else o.out += t.amount; });
    return o;
  }

  /* ---------- 공유 ---------- */
  function shared() { return window.Sync.ready() && S.sync && S.sync.refresh; }
  function waiting() { return S.tx.filter(function (t) { return t.dirty; }).length + (S.metaDirty ? 1 : 0); }
  function syncSoon() { paintDot(); if (!shared()) return; clearTimeout(syncT); syncT = setTimeout(doSync, 800); }
  function paintDot() {
    var d = $('dot');
    if (!shared()) { d.hidden = true; return; }
    d.hidden = false;
    d.className = 'dot ' + (syncing ? 'busy' : syncErr ? 'err' : waiting() ? 'wait' : 'ok');
  }
  function doSync(loud) {
    if (!shared() || syncing) return;
    syncing = true; paintDot();
    window.Sync.sync(S).then(function (r) {
      syncing = false; syncErr = false;
      syncMsg = '마지막으로 맞춘 때 ' + hm(Date.now()); S.lastSyncAt = Date.now();
      var fxMade = runFixed(), c3 = settle3(), td = nightly();
      save();
      if (r.down || fxMade || c3 || td || loud || tab === 'set') softRender();
      if (loud) toast('맞췄습니다 (올림 ' + r.up + ' · 받음 ' + r.down + ')');
      paintDot();
      if (waiting()) syncSoon();
    }).catch(function (e) {
      syncing = false;
      /* 올리다 끊겼어도 이미 받은 것은 남긴다. 고정 지출은 인터넷이 없어도 제날짜에 적는다. */
      var fxOff = runFixed();
      save();
      var off = /Failed to fetch|NetworkError|Load failed/i.test(e.message);
      syncErr = !off;
      syncMsg = off ? '인터넷에 연결되지 않아 나중에 맞춥니다' : window.Sync.nice(e.message);
      if (/TOKEN_EXPIRED|USER_NOT_FOUND|INVALID_REFRESH_TOKEN|USER_DISABLED/.test(e.message)) syncMsg = '로그인이 풀렸습니다. 로그아웃한 뒤 다시 로그인해 주세요.';
      if (loud) toast(syncMsg);
      paintDot();
      if (fxOff || tab === 'set') softRender();
    });
  }
  function login(isNew) {
    var em = $('sEmail').value.trim(), pw = $('sPw').value;
    if (!em || !pw) { toast('이메일과 비밀번호를 적어 주세요'); return; }
    toast(isNew ? '만드는 중…' : '로그인하는 중…');
    window.Sync.signIn(em, pw, isNew).then(function (a) {
      S.sync = a;
      S.tx.forEach(function (t) { if (!t.u) t.u = t.ts || Date.now(); t.dirty = 1; });
      /* 이미 있는 계정에 로그인할 때는 서버의 설정(분류 · 예산 · 고정 지출)을 따른다. 새 기기에서 처음 안내에 예산을 적은 것만으로
         이 기기의 기본 분류가 두 사람이 쓰던 설정을 통째로 덮으면 안 된다. */
      if (isNew) touchMeta(); else { S.metaDirty = false; S.metaU = 0; }
      save(); render(); doSync(true);
    }).catch(function (e) { toast(window.Sync.nice(e.message)); });
  }

  /* ---------- 알림 받아 넣기 ---------- */
  function fromNotification(n) {
    var p = window.Parser.parseNotification(n);
    if (!p) return null;
    var t = {
      id: uid(), ts: n.time || Date.now(), amount: p.cancel ? -p.amount : p.amount, type: p.type,
      cat: p.cat, memo: p.merchant || (p.issuer ? p.issuer + ' ' : '') + (p.type === 'in' ? '입금' : p.cancel ? '취소' : '결제'),
      method: p.method, card: p.issuer || '', who: S.me, auto: true, src: n.pkg || '', raw: ((n.title || '') + '\n' + (n.text || '')).trim()
    };
    if (p.bill) t.x = 1;   /* 카드값: 카드로 쓸 때 이미 적었다. 캡처의 「카드대금」과 같이 합계에서 뺀 채로 묻는다 */
    if (p.merchant && S.rules[p.merchant]) t.cat = S.rules[p.merchant];
    setCat(t, t.cat);
    t._sure = p.sure;
    return t;
  }
  function isDuplicate(t) {
    for (var i = S.tx.length - 1; i >= 0 && i >= S.tx.length - 300; i--) {
      var o = S.tx[i];
      if (!o.auto || o.amount !== t.amount || o.type !== t.type) continue;
      if (Math.abs(o.ts - t.ts) > 120000) continue;
      if (o.src !== t.src || o.raw === t.raw) return true;
    }
    for (var j = 0; j < S.pending.length; j++) if (S.pending[j].raw === t.raw && Math.abs(S.pending[j].ts - t.ts) < 120000) return true;
    return false;
  }
  function takeIn(n) {
    S.log.unshift({ time: n.time || Date.now(), pkg: n.pkg || '', title: n.title || '', text: n.text || '' });
    if (S.log.length > 30) S.log.length = 30;
    var t = fromNotification(n);
    if (!t) return 0;
    var sure = t._sure; delete t._sure;
    if (isDuplicate(t)) return 0;
    S.lastAutoAt = Date.now();
    if (S.tx.some(function (o) { return o.fix && !o.d && o.type === t.type && o.amount === t.amount && Math.abs(o.ts - t.ts) < 4 * DAY; })) return 0;
    if (sure && !S.askAll) { S.tx.push(touch(t)); return 1; }
    S.pending.push(t);
    return 0;
  }
  function ingest() {
    if (!N) return;
    var arr = [];
    try { arr = JSON.parse(N.peekInbox() || '[]'); } catch (e) {}
    if (!arr.length) return;
    var added = 0;
    for (var i = 0; i < arr.length; i++) added += takeIn(arr[i]);
    save();
    try { N.ackInbox(arr.length); } catch (e) {}
    if (added) { toast('결제 알림 ' + added + '건을 자동으로 적었습니다'); syncSoon(); }
    softRender();
  }

  /* ---------- 용돈 규칙 ----------
     월급 말고 들어온 돈(성과급 · 부수입)에서 얼마를 받은 사람의 용돈으로 돌릴지. 세금처럼 구간마다 비율이 다르고, 한 번에 가져갈 수 있는 최대가 있다.
     내역의 al: 1 이면 규칙을 쓰고 0 이면 안 쓴다(사용자가 고른 것, 함께 맞춤). 없으면 분류와 이름을 보고 정한다.
     S.alSeen: 이 기기에서 [확인]한 것(id → 그때의 금액). 두 사람이 저마다 봐야 하므로 맞추지 않는다. */
  var AL_STEPS = [[300000, 30], [2000000, 15], [10000000, 10], [Infinity, 5]], AL_MAX = 1000000;
  var AL_FROM = new Date(2026, 11, 27).getTime();
  var AL_WORD = /성과|상여|보너스|인센티브|부수입|알바|아르바이트|강의료|원고료/;
  var AL_PAY = /명절|휴가비|정근|연가|수당|월급|봉급/;   /* 정해진 때 나오는 것은 월급처럼 가계에 넣기로 했다 */
  function alShare(amount) {
    var sum = 0, lo = 0;
    AL_STEPS.forEach(function (s) { if (amount > lo) sum += (Math.min(amount, s[0]) - lo) * s[1]; lo = s[0]; });
    return Math.min(AL_MAX, Math.floor(sum / 100));
  }
  function alAuto(t) {
    if (t.fix || t.x) return false;
    var c = t.c0 || t.cat, m = t.memo || '';
    if (/용돈|환급|환불|이자|캐시백|취소/.test(c + ' ' + m) || AL_PAY.test(m)) return false;
    if (AL_WORD.test(m) || AL_WORD.test(c)) return true;
    /* 토스처럼 분류가 없는 캡처에서 온 입금(모임비 정산 등)은 부수입인지 알 수 없어 알리지 않는다 */
    return (!t.shot || !!t.c0) && /^(기타\s*수입|사업\s*수입)$/.test(c);
  }
  function alOn(t) { return t.type === 'in' && t.amount > 0 && (t.al === 1 || (t.al !== 0 && alAuto(t))); }
  function alNew() {
    var since = Math.max(AL_FROM, day0(Date.now()) - 60 * DAY);
    return live().filter(function (t) { return t.ts >= since && alOn(t) && S.alSeen[t.id] !== t.amount; }).sort(function (a, b) { return b.ts - a.ts; });
  }
  function alCards() {
    var l = alNew(), h = '';
    l.slice(0, 3).forEach(function (t) {
      var a = alShare(t.amount), d = new Date(t.ts);
      h += '<div class="notice two alw"><span><b>' + esc(t.who) + '</b> 용돈으로 <b>' + won(a) + '원</b><small>' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + esc(t.memo || t.cat) + ' ' + won(t.amount) + '원 · 가계에 ' + won(t.amount - a) + '원</small></span>' +
        '<button data-do="alno:' + esc(t.id) + '">용돈 규칙 아님</button><button data-do="alok:' + esc(t.id) + '">확인</button></div>';
    });
    if (l.length > 3) h += '<p class="help">용돈 규칙으로 볼 것이 ' + (l.length - 3) + '건 더 있습니다. 확인하면 이어서 나옵니다.</p>';
    return h;
  }
  DO.alok = function (id) {
    var t = live().filter(function (x) { return x.id === id; })[0]; if (!t) return;
    S.alSeen[id] = t.amount;
    var ids = {}; S.tx.forEach(function (x) { if (!x.d) ids[x.id] = 1; });
    Object.keys(S.alSeen).forEach(function (k) { if (!ids[k]) delete S.alSeen[k]; });
    save(); render();
  };
  DO.alno = function (id) {
    var t = live().filter(function (x) { return x.id === id; })[0]; if (!t) return;
    var was = t.al;
    t.al = 0; touch(t); save(); render(); syncSoon();
    toast('이 돈에는 용돈 규칙을 쓰지 않습니다', '되돌리기', function () { S.tx.forEach(function (x) { if (x.id === id) { if (was === undefined) delete x.al; else x.al = was; touch(x); } }); save(); render(); syncSoon(); });
  };
  /* 적는 창: 들어온 돈이면 용돈으로 얼마인지 바로 보여 준다 */
  function alForm() {
    var b = $('fAl'); if (!b || !form) return;
    b.hidden = form.type !== 'in'; if (b.hidden) return;
    var amt = num($('fAmt').value), x = form.excl !== undefined ? form.excl === '1' : !!form.x;
    var on = alOn({ type: 'in', amount: 1, cat: form.cat, memo: $('fMemo').value, fix: form.fix, x: x, al: form.al, shot: form.shot, c0: form.cat === form._cat0 ? form.c0 : '' }), a = alShare(amt);
    var h = '<label class="f">용돈 규칙</label><div class="chips"><button class="chip' + (on ? ' on' : '') + '" data-do="alset:1">쓰기</button><button class="chip' + (on ? '' : ' on') + '" data-do="alset:0">안 쓰기</button></div>' +
      '<p class="help">' + (on ? (amt ? '용돈으로 <b>' + won(a) + '원</b>, 가계에 <b>' + won(amt - a) + '원</b>입니다.' : '금액을 적으면 용돈으로 얼마인지 나옵니다.') : '월급 · 수당이나 돌려받은 돈으로 보고 뺐습니다. 성과급 · 부수입이면 [쓰기]를 눌러 주세요.') + '</p>';
    if (b.innerHTML !== h) b.innerHTML = h;
  }
  DO.alset = function (v) { if (form) { form.al = +v; alForm(); } };
  function alRuleCard() {
    var lo = 0, rows = AL_STEPS.map(function (s) {
      var n = s[0] === Infinity ? man(lo) + '원 넘는 부분' : lo ? man(lo) + ' ~ ' + man(s[0]) + '원 부분' : man(s[0]) + '원까지'; lo = s[0];
      return '<div class="kv"><span>' + n + '</span><b>' + s[1] + '%</b></div>';
    }).join('');
    return '<div class="card" id="sec-allow"><h3>용돈 규칙</h3><p class="help">월급 말고 들어온 돈(성과급 · 부수입)에서 받은 사람이 용돈으로 가져가는 몫입니다. 나머지는 가계에 넣습니다.</p>' + rows +
      '<div class="kv"><span>한 번에 가져가는 최대</span><b>' + man(AL_MAX) + '원</b></div>' +
      '<label class="f">얼마인지 셈해 보기</label><div class="amount sm"><input id="alCalc" inputmode="numeric" placeholder="예: 200,000"><span>원</span></div><p class="help" id="alOut">들어온 금액을 적어 보세요.</p>' +
      '<p class="help">해당하는 돈이 들어온 것으로 적히면 두 사람의 첫 화면에 저마다 알려 줍니다. 월급과 명절 휴가비 같은 정해진 수당, 환급, 이자는 빼고 봅니다.</p></div>';
  }

  /* ---------- 고정 지출 ---------- */
  function fixDue(f, y, m) { return new Date(y, m, Math.min(f.day || 1, new Date(y, m + 1, 0).getDate())); }
  function fixId(f, d) { return 'fx-' + f.id + '-' + d.getFullYear() + pad(d.getMonth() + 1); }
  /* 그 무렵(앞뒤 나흘)에 알림 · 캡처로 이미 들어온 것이 있는지. 금액이 같거나, 이름이 같고 2할 안이면(통신비) 같은 것이다. */
  function fixSeen(f, due) {
    var ty = f.type === 'in' ? 'in' : 'out';
    return S.tx.some(function (t) {
      return !t.d && !t.fix && (t.auto || t.shot) && t.type === ty && Math.abs(t.ts - due) < 4 * DAY &&
        (t.amount === f.amount || t.a0 === f.amount || ((t.memo === f.name || t.shop === f.name) && Math.abs(t.amount - f.amount) <= f.amount * 0.2));
    });
  }
  function runFixed() {
    var now = new Date(), t0 = day0(now.getTime()), made = 0, was = S.fxAt || 0;
    S.fxAt = now.getTime();
    var have = {};
    if (S.fixed.length) S.tx.forEach(function (t) { have[t.id] = 1; });
    /* 이번 달 것. 그리고 지난번에 본 뒤로 앱을 안 연 사이에 날짜가 지나간 지난 두 달 것
       (30일에 나갈 것을 다음 달 2일에 열면 그 달 치가 영영 빠지던 것). 본 적이 없으면(새 판으로 처음) 이번 달만 본다. */
    [-2, -1, 0].forEach(function (k) {
      S.fixed.forEach(function (f) {
        var d = fixDue(f, now.getFullYear(), now.getMonth() + k), dd = d.getTime(), id = fixId(f, d);
        if (f.off || have[id] || dd > t0 || (k < 0 && (!was || dd <= was)) || (f.from && f.from > dd + 23 * 3600000)) return;
        /* 같은 것이 그 무렵에 알림이나 캡처로 이미 들어와 있으면 두 번 적지 않는다. */
        if (fixSeen(f, dd + 9 * 3600000)) return;
        /* 고친 때(u)는 그날 0시로 둔다. 지금으로 두면, 다른 휴대폰에서 먼저 지우거나 금액을 고친 것을 며칠 만에 켠 휴대폰이 되돌려 버린다. */
        S.tx.push({ u: dd, dirty: 1, id: id, ts: dd + 9 * 3600000, amount: f.amount, type: f.type === 'in' ? 'in' : 'out', cat: f.cat, memo: f.name, method: f.method, who: f.who, auto: false, fix: 1 });
        made++;
      });
    });
    if (!made && day0(was) !== t0) save();
    return made;
  }
  /* 공유를 켜 두었으면 먼저 맞춘 뒤에(맞추지 못했으면 그때) 적는다. 다른 휴대폰이 이미 캡처로 넣은 것을 모르고 또 적지 않게. */
  function runFixedSoon() { if (!shared() && runFixed()) save(); }

  /* 이번 기간이 끝날 때까지 아직 내역으로 들어가지 않은 고정 지출 · 수입 (날짜가 오지 않은 것).
     시작일이 25일이면 이번 기간은 다음 달 24일까지이므로 다음 달 것도 본다. 이미 캡처로 들어온 것은 뺀다. */
  function upcomingFixed() {
    var now = new Date(), t0 = day0(now.getTime()), end = range(periodOf(now))[1], have = {}, out = [];
    if (!S.fixed.length) return out;
    S.tx.forEach(function (t) { have[t.id] = 1; });
    [0, 1].forEach(function (k) {
      S.fixed.forEach(function (f, i) {
        var d = fixDue(f, now.getFullYear(), now.getMonth() + k), ts = d.getTime();
        if (f.off || have[fixId(f, d)] || ts <= t0 || ts >= end || (f.from && f.from > ts + 23 * 3600000) || (who !== '전체' && f.who !== who) || fixSeen(f, ts + 9 * 3600000)) return;
        out.push({ f: f, i: i, day: d.getDate(), ts: ts, left: Math.round((ts - t0) / DAY) });
      });
    });
    return out.sort(function (a, b) { return a.ts - b.ts; });
  }

  /* ---------- 읽는 중 ---------- */
  var busyT = 0;
  function showBusy(msg, sub) {
    var b = $('busy');
    b.innerHTML = '<div class="bbox"><div class="spin"></div><p>' + esc(msg) + '</p><small id="busySub">' + esc(sub || '') + '</small></div>';
    b.hidden = false; busyArm();
  }
  /* 3분 동안 아무 소식이 없을 때만 멈춘 것으로 본다. 아주 긴 그림은 조각마다 소식이 오므로 읽는 동안에는 끊지 않는다. */
  function busyArm() {
    clearTimeout(busyT);
    busyT = setTimeout(function () { hideBusy(); toast('읽는 데 너무 오래 걸려 멈췄습니다. 그림 수를 줄여 다시 해 주세요.'); }, 180000);
  }
  function hideBusy() { clearTimeout(busyT); $('busy').hidden = true; }

  /* ---------- 한꺼번에 넣기: 캡처한 그림, 엑셀 · CSV 파일 ---------- */
  var SHOT_MAX = 150;
  var NEWICON = { '생활': '🧺', '고정비 지출': '📌', '변동비 지출': '🧾', '용돈': '🎀', '급여': '💰', '식비': '🍚', '교통': '🚌', '자동차': '🚗', '온라인쇼핑': '📦', '금융': '🏦', '미분류': '❔', '카페/간식': '☕', '술/유흥': '🍺', '패션/쇼핑': '👕', '뷰티/미용': '💇', '주거/통신': '🏠', '의료/건강': '💊', '문화/여가': '🎬', '여행/숙박': '✈️', '교육/학습': '📚', '자녀/육아': '🧸', '경조/선물': '🎁', '저축/투자': '🏦', '이체': '🔁', '카드대금': '💳', '금융수입': '📈', '사업수입': '🧾', '기타수입': '🪙' };
  /* 넣으려는 것들(list: { t, loose })이 이미 적힌 내역과 겹치는지. 차례대로 true/false 를 돌려준다. 적힌 내역 하나는 한 번만 짝이 된다.
     확실한 짝부터 목록 전체를 훑는다. 하나씩 차례로 보면, 지난번에 4,500원 커피를 넣은 날에 4,500원 빵이 더해졌을 때
     먼저 나온 빵이 커피와 짝지어져 빵은 빠지고 커피가 두 번 적힌다.
       1. 같은 날 · 같은 금액 · 같은 이름   2. 매달 나가는 돈(앞뒤 나흘)   3. 하루 차이 · 같은 이름   4. 같은 날 · 같은 금액 · 다른 이름
     a0: 적은 뒤에 금액을 고치거나 둘로 나눈 내역의 처음 금액. n0: 고치기 전 이름. pt: 나누면서 떼어 낸 것(원래 것에 a0 가 있으므로 짝짓지 않는다). */
  function markDups(list) {
    var map = {}, fx = [], used = [], res = list.map(function () { return false; });
    var keyOf = function (type, amt, d) { return type + '|' + Math.abs(amt) + '|' + d; };
    live().forEach(function (o) {
      if (o.pt) return;
      var d = day0(o.ts);
      [o.amount].concat(o.a0 && Math.abs(o.a0) !== Math.abs(o.amount) ? [o.a0] : []).forEach(function (v) { var k = keyOf(o.type, v, d); (map[k] = map[k] || []).push(o); });
      if (o.fix) fx.push(o);
    });
    var named = function (o, t) { return [o.memo, o.shop, o.n0].some(function (n) { return n && (n === t.memo || n === t.shop || n === t.n0); }); };
    var pass = function (find) {
      list.forEach(function (x, i) {
        if (res[i]) return;
        var o = find(x.t, x.loose);
        if (o) { res[i] = o; used.push(o); }   /* 줄마다 짝지어진 이미 있는 내역(없으면 false) */
      });
    };
    var pick = function (t, d, fit) { return (map[keyOf(t.type, t.amount, d)] || []).filter(function (o) { return used.indexOf(o) < 0 && fit(o); })[0]; };
    pass(function (t) { return pick(t, day0(t.ts), function (o) { return named(o, t) && o.who === t.who; }); });
    /* 이름까지 같아도 다른 사람의 캡처에서 온 것이면 따로 쓴 것이다(둘 다 탄 지하철 1,500원).
       다만 목록이 거의 통째로 겹치면, 전에 「누가」를 잘못 골라 넣은 같은 캡처를 다시 넣는 것으로 본다. */
    var others = function (o, t) { return named(o, t) && o.shot && o.who !== t.who; }, open = 0, hit = 0, seenO = [];
    list.forEach(function (x, i) { if (res[i]) return; open++; var o = pick(x.t, day0(x.t.ts), function (y) { return others(y, x.t) && seenO.indexOf(y) < 0; }); if (o) { hit++; seenO.push(o); } });
    var whole = hit >= 3 && hit >= open * 0.7 && open >= list.length * 0.7;
    pass(function (t) { return pick(t, day0(t.ts), function (o) { return named(o, t) && (whole || !others(o, t)); }); });
    /* 「매달 나가는 돈」으로 이미 적혀 있는 것. 결제일이 주말 · 공휴일로 며칠 밀려도 같은 것으로 본다(앞뒤 나흘).
       금액이 조금 달라도(통신비처럼) 이름이 같고 2할 안이면 같은 것이다. 이것이 없으면 고정 지출을 넣어 둔 사람이 캡처를 넣을 때 두 번 적힌다. */
    pass(function (t) {
      return fx.filter(function (o) {
        if (used.indexOf(o) >= 0 || o.type !== t.type || Math.abs(day0(o.ts) - day0(t.ts)) > 4 * DAY) return false;
        return o.amount === t.amount || (named(o, t) && Math.abs(o.amount - t.amount) <= o.amount * 0.2);
      })[0];
    });
    /* 하루 차이는 이름까지 같을 때만. 캡처 · 파일로 넣은 것은 날짜가 또렷하므로 보지 않는다(날마다 타는 지하철이 어제 것과 짝지어지면 안 된다). */
    pass(function (t, loose) {
      var fit = function (o) { return named(o, t) && (loose || !o.shot); }, d0 = day0(t.ts);
      return pick(t, d0 - DAY, fit) || pick(t, d0 + DAY, fit);
    });
    /* 이름이 다른 것: 다른 사람의 캡처에서 온 내역이면 우연히 금액이 같은 것이다. */
    pass(function (t) { return pick(t, day0(t.ts), function (o) { return !(o.shot && o.who !== t.who); }); });
    return res;
  }
  /* 겹친 것 표시를 다시 매긴다. 표시가 바뀐 것만 고름을 바꾼다(사용자가 손으로 고른 것은 그대로). */
  function remarkDups(items) {
    var res = markDups(items.map(function (x) { return { t: x.t, loose: x.guess || (x.noDate && !x.dateSet) }; })), gone = goneMarks(items, res);
    res.forEach(function (d, i) {
      var x = items[i]; x.old = d ? d.id : ''; if (x.dup === !!d && !!x.gone === gone[i]) return;
      x.dup = !!d; x.gone = gone[i]; x.on = !d && !x.gone && !x.tr && !x.noAmt;
    });
  }
  /* 사용자가 손으로 지운 내역(dl)이 캡처에 또 있는지. 겹치는 날을 다시 올릴 때마다 지운 것이 되살아나지 않게 빼 둔다(눌러서 넣을 수 있다).
     같은 날 · 금액 · 이름 · 사람일 때만. 새로 넣을 것의 절반이 넘으면, 잘못 넣은 것을 통째로 지우고 다시 넣는 것이므로 빼지 않는다. */
  function goneMarks(items, res) {
    var dead = S.tx.filter(function (o) { return o.d && o.dl && !o.pt; }), none = items.map(function () { return false; }), open = 0, n = 0;
    if (!dead.length) return none;
    var out = items.map(function (x, i) {
      if (res[i] || x.noAmt) return false;
      var t = x.t; open++;
      for (var k = 0; k < dead.length; k++) {
        var o = dead[k];
        if (o && o.type === t.type && o.who === t.who && (o.amount === t.amount || o.a0 === t.amount) && day0(o.ts) === day0(t.ts) && [o.memo, o.shop, o.n0].some(function (m) { return m && (m === t.memo || m === t.shop || m === t.n0); })) { dead[k] = null; n++; return true; }
      }
      return false;
    });
    return n > 2 && n * 2 > open ? none : out;
  }
  /* 두 글이 「틀리게 읽힌 것을 바로잡은」 사이인지: 한두 글자만 다르고 길이의 3분의 1을 넘지 않는다(겟돈 → 곗돈, 한솔도시락 → 한솥도시락).
     「쿠팡」을 「기저귀」로 바꾸는 것처럼 뜻을 바꾼 것은 배우지 않는다(다음 쿠팡 내역까지 기저귀가 되면 안 된다). */
  function looksMisread(a, b) {
    a = String(a || ''); b = String(b || '');
    if (!a || !b || a === b || Math.abs(a.length - b.length) > 2) return false;
    var prev = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      var row = [i];
      for (j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      prev = row;
    }
    var d = prev[b.length];
    return d >= 1 && d <= 2 && d <= Math.max(1, Math.floor(Math.max(a.length, b.length) * 0.34));
  }
  function importItems(found, who) {
    var names = allCats().map(function (c) { return c[0]; });
    var items = found.map(function (f) {
      /* read0: 읽힌 그대로의 이름. 전에 사용자가 고쳐 준 적이 있는 글이면 그 이름으로 바꿔 둔다. */
      var read0 = f.noName ? '' : f.memo || '', memo = f.noName ? f.memo : (S.fixes && Object.prototype.hasOwnProperty.call(S.fixes, read0) && S.fixes[read0]) || read0;
      var cat = f.cat, kind = f.type === 'in' ? 'in' : 'out', catFrom = '';
      var mine = !!(f.who && S.people.indexOf(f.who) >= 0), w = mine ? f.who : who, c0 = '';
      if (cat) { var mc = mapCat(kind, cat, w, memo); if (mc !== cat) { catFrom = three() ? '' : cat; c0 = cat; cat = mc; } }
      else {
        cat = mapCat(kind, f.type === 'in' ? window.Parser.guessIncome(memo + ' ' + (f.raw || '')) : (S.rules[memo] || window.Parser.guessCategory(memo + ' ' + (f.shop || ''))), w, memo);
        if (names.indexOf(cat) < 0) cat = f.type === 'in' ? S.cats.in[0][0] : defOut();
      }
      var t = { id: uid(), ts: f.ts, amount: f.amount, type: f.type, cat: cat, memo: memo, method: f.method, who: w, auto: false, shot: 1 };
      if (c0) t.c0 = c0;
      if (!f.hasTime) t.nt = 1;
      if (f.via && (f.method === '카드' || f.method === '계좌')) t.card = f.via.replace(/[-…. ]+$/, '').slice(0, 14);
      if (f.shop && f.shop !== memo) t.shop = f.shop;
      if (f.transfer || f.excl || window.Shots.isMoved(f)) t.x = 1;
      if (read0 && memo !== read0) t.n0 = read0;
      /* sumFix: 금액을 하루 합계에 맞춰 채우거나 고친 것(twice: 줄이 그어진 금액을 두 번 읽은 값이 달랐고 합계로 가리지 못한 것),
         noAmt: 금액을 못 읽은 것. 모두 사용자가 봐야 한다. */
      return { t: t, dup: false, on: !f.transfer && !f.noAmt, noDate: !f.hasDate, chk: f.chk || '', guess: !!f.guess, tr: !!f.transfer, mine: mine, sumFix: f.chk === 'fix', twice: f.fix === 'strike', noAmt: !!f.noAmt, read0: read0, noName: !!f.noName, dayGuess: !!f.dayGuess, autoName: !f.noName && memo !== read0, catFrom: catFrom };
    });
    remarkDups(items);
    return items;
  }
  /* 읽을 때 알아야 할 분류 이름: 앱의 분류와, 전에 캡처에 적혀 있던 분류(셋으로 옮기기 전 이름) */
  function knownCats() {
    var m = Object.create(null);
    allCats().forEach(function (c) { m[c[0]] = 1; });
    S.tx.forEach(function (t) { if (t.c0) m[t.c0] = 1; });
    Object.keys(S.catMap).forEach(function (k) { if (S.catMap[k]) m[k.slice(k.indexOf(':') + 1)] = 1; });
    return Object.keys(m);
  }
  function takeShots(json) {
    var data;
    try { data = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { data = null; }
    hideBusy();
    if (!data || !data.length) { toast('그림을 읽지 못했습니다. 다시 해 주세요.'); return; }
    var r = window.Shots.read(data, Date.now(), { cats: knownCats() });
    shots = {
      kind: 'shot', data: data, bad: data.filter(function (x) { return x.err; }).length,
      blank: data.filter(function (x) { return !x.err && !(x.lines || []).length; }).length,
      lost: data.filter(function (x) { return x.lost; }).length,
      days: r.days, low: r.low, who: S.me, items: importItems(r.items, S.me), limit: SHOT_MAX
    };
    showShots();
  }
  var fileFail = null;
  function takeFile(json) {
    hideBusy();
    var o;
    try { o = typeof json === 'string' ? JSON.parse(json) : json; } catch (e) { o = null; }
    if (!o) return;
    var fail = function (msg) { openSheet('<h2>파일로 넣기<button data-act="close" aria-label="닫기">×</button></h2><p class="help" style="font-size:15px">' + esc(msg) + '</p><p class="help">읽을 수 있는 파일: 뱅크샐러드의 「엑셀 내보내기」 파일(.xlsx), 카드사 · 은행에서 내려받은 엑셀(.xlsx)이나 CSV, 이 앱에서 만든 표와 보관 파일.</p><div class="rowbtn"><button class="btn wide" data-act="pickfile">다른 파일 고르기</button></div>' +
      (fileFail ? '<div class="rowbtn"><button class="btn ghost wide" data-act="filesend">읽지 못한 까닭 보내기</button></div><p class="help">파일이 어떻게 생겼는지(칸 이름, 줄 수)만 글로 보냅니다. 금액 · 가게 이름 같은 내용은 숫자는 0, 글자는 「가」로 바꿔서 담지 않습니다. 보내기 전에 글을 볼 수 있습니다.</p>' : '')); };
    fileFail = null;
    if (o.err) { fail(o.err === 'big' ? '파일이 너무 큽니다. 15MB 까지 읽을 수 있습니다.' : '파일을 열지 못했습니다.'); return; }
    var fbytes = window.Files.fromBase64(o.b64 || ''), r = window.Files.open(o.name || '', fbytes, Date.now());
    if (r.err || (r.kind !== 'backup' && !r.items.length)) fileFail = { name: o.name || '', bytes: fbytes, msg: r.err || '표는 찾았지만 내역으로 읽을 줄이 없음' };
    if (r.err) { fail(r.err); return; }
    if (r.kind === 'backup') { ask('보관 파일에 든 내역 ' + r.data.tx.length + '건을 지금 내역에 합칠까요?', '합치기', function () { restore(r.data); }); return; }
    if (!r.items.length) { fail('파일에서 표는 찾았지만 내역으로 읽을 줄이 없습니다.'); return; }
    shots = { kind: 'file', name: o.name || '', fkind: r.kind, skipped: r.skipped || 0, days: [], who: S.me, items: importItems(r.items, S.me), limit: SHOT_MAX };
    showShots();
  }
  /* 날마다 화면에 적힌 합계(want)와 지금 목록의 합(got)을 견준 것. 사용자가 금액을 고치면 그날은 다시 셈한다
     (합계에 맞춰 넣은 금액을 화면대로 고쳤더니 합계가 안 맞으면, 그날 빠진 내역이 더 있다는 뜻이라 알려야 한다). */
  function shotDays() {
    var sum = {}, no = {}, fx = {}, map = {};
    shots.items.forEach(function (x) {
      var k = day0(x.t.ts);
      if (x.sumFix) fx[k] = (fx[k] || 0) + 1;
      if (x.noAmt) { no[k] = 1; return; }
      sum[k] = (sum[k] || 0) + (x.t.type === 'in' ? 1 : -1) * x.t.amount;
    });
    (shots.days || []).forEach(function (d) {
      var k = day0(d.date), got = sum[k] || 0;
      if (d.sum0 === undefined) { d.sum0 = got; d.no0 = !!no[k]; }
      var same = got === d.sum0 && !!no[k] === d.no0;
      map[k] = { date: d.date, want: d.want, got: same ? d.got : got, ok: same ? d.ok : (got === d.want && !no[k]), fixed: fx[k] || 0 };
    });
    return map;
  }
  /* 캡처 목록에서 봐야 하는 내역: 금액을 못 읽었거나, 합계에 맞춰 넣었거나, 그날 합계가 다르거나, 날짜를 못 읽은 것 */
  function shotNeeds(it, st) { var s = st[day0(it.t.ts)]; return !!(it.noAmt || it.sumFix || ((it.noName || it.dayGuess) && !it.dup) || (s && !s.ok) || (it.noDate && !it.dateSet)); }
  /* 맨 아래 날은 화면이 거기서 잘렸을 수 있어 틀렸다고 하지 않는다. 다만 화면의 합계와 얼마 다른지는 말해 준다(예전에는 말없이 넘어갔다).
     가계부에 이미 있는 그날 내역까지 더해 합계가 맞으면 빠진 것이 없으므로 말하지 않는다. */
  function lowNote() {
    var l = shots.low; if (!l) return '';
    var k = day0(l.date), net = function (t) { return (t.type === 'in' ? 1 : -1) * t.amount; }, all = 0, fresh = 0, no = false;
    shots.items.forEach(function (x) { if (day0(x.t.ts) !== k) return; if (x.noAmt) { no = true; return; } all += net(x.t); if (!x.dup) fresh += net(x.t); });
    if (no) return '';
    live().forEach(function (t) { if (t.who === shots.who && !t.fix && day0(t.ts) === k) fresh += net(t); });
    if (l.wants.indexOf(all) >= 0 || l.wants.indexOf(fresh) >= 0) return '';
    var d = new Date(k);
    return '<p class="help" id="shotLow">맨 아래 <b>' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일</b>은 화면에 적힌 합계와 <b>' + won(Math.abs(l.wants[0] - all)) + '원</b> 차이가 납니다. 화면이 거기서 잘려 그날 것이 더 있을 수 있습니다. 그날이 끝까지 보이게 다시 찍어 올리면 빠진 것만 들어갑니다.</p>';
  }
  function shotRows() {
    var lim = shots.limit || SHOT_MAX, only = shots.view === 'check', st = shotDays(), heads = shots.kind === 'shot' && (shots.days || []).length > 0;
    var h = '', shown = 0, more = 0, lastDay = -1;
    shots.items.forEach(function (it, i) {
      if (only && !shotNeeds(it, st)) return;
      if (shown >= lim) { more++; return; }
      shown++;
      var t = it.t, d = new Date(t.ts), k = day0(t.ts), s = st[k];
      /* 뱅크샐러드 캡처는 날짜마다 머리글을 두고 그날 합계가 맞는지 적는다: 수백 건이어도 어느 날을 봐야 하는지 보인다. */
      if (heads && k !== lastDay && !(it.noDate && !it.dateSet)) {
        lastDay = k;
        h += '<div class="shday"><span>' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + DAYS[d.getDay()] + '요일</span>' +
          (!s ? '<small>합계와 견주지 못함</small>' : !s.ok ? '<small class="neg">⚠ 합계와 ' + won(Math.abs(s.want - s.got)) + '원 차이</small>' : s.fixed ? '<small class="in">합계에 맞춰 넣음 · 확인</small>' : '<small class="good">✓ 합계 맞음</small>') + '</div>';
      }
      /* 표시(이미 있음 · 금액 확인 …)는 이름이 길어도 잘리지 않게 한다: 이름 쪽이 먼저 줄어든다 */
      var tags = (it.dup ? '<span class="tag dup">이미 있음</span>' : it.gone ? '<span class="tag off">전에 지움</span>' : '') + (it.tr ? '<span class="tag fix">이체</span>' : t.x ? '<span class="tag off">합계 제외</span>' : '') + (it.noAmt ? '<span class="tag dup">금액 못 읽음</span>' : it.sumFix ? '<span class="tag fix">금액 확인</span>' : it.noName && !it.dup ? '<span class="tag fix">이름 확인</span>' : it.dayGuess && !it.dup ? '<span class="tag fix">날짜 확인</span>' : s && !s.ok ? '<span class="tag dup">합계 확인</span>' : '');
      h += '<div class="tx shot' + (it.on ? ' on' : '') + '"><button class="pick" data-shot="' + i + '"><div class="chk">' + (it.on ? '✓' : '') + '</div><div class="mid">' +
        (tags ? '<div class="name tg"><span class="nm">' + esc(t.memo) + '</span>' + tags + '</div>' : '<div class="name">' + esc(t.memo) + '</div>') + '<div class="meta">' +
        /* 날짜가 위 머리글에 있으면 또 적지 않는다(좁은 화면에서 정작 볼 분류가 가려졌음) */
        [(heads && k === lastDay ? '' : (d.getMonth() + 1) + '월 ' + d.getDate() + '일(' + DAYS[d.getDay()] + ')') + (t.nt ? '' : ' ' + hm(t.ts)) + (it.noDate && !it.dateSet ? ' <b class="neg">날짜 못 읽음</b>' : it.guess ? ' (날짜 짐작)' : '')].filter(Boolean).map(function (x) { return x.trim() + ' · '; }).join('') + catPicture(t.cat, t.type || 'out', icon(t.cat) === '💸' ? NEWICON[t.cat] : '') + ' ' + esc(t.cat) + ' · ' + esc(t.method) +
        '</div></div><div class="amt ' + (t.type === 'in' ? 'in' : 'out') + '">' + (it.noAmt ? '?' : (t.type === 'in' ? '+' : '') + won(t.amount)) + '원</div></button><button class="pen" data-do="shotedit:' + i + '" aria-label="고치기">✎</button></div>';
    });
    if (only && !shown) h = '<p class="help" style="padding:14px 16px">확인할 것이 없습니다.</p>';
    return h + (more ? '<button class="more" data-do="shotmore" style="padding-bottom:14px">아래에 ' + more + '건 더 있습니다 · 더 보기</button>' : '');
  }
  /* 이번에 넣는 것이 며칠부터 며칠까지인지. 지난번에 넣은 날과 사이가 비면 알려 준다(그 사이를 빼먹고 캡처한 것일 수 있다). */
  function shotSpan() {
    var days = shots.items.filter(function (x) { return !x.noDate || x.dateSet; }).map(function (x) { return day0(x.t.ts); });
    if (!days.length) return '';
    var a = Math.min.apply(null, days), b = Math.max.apply(null, days), up = importedUpTo()[shots.who];
    var h = '<p class="help" id="shotSpan">' + (a === b ? mdText(a) : mdText(a) + ' ~ ' + mdText(b)) + ' 내역 ' + shots.items.length + '건</p>';
    if (up && a > up + DAY) {
      var g0 = up + DAY, g1 = a - DAY;
      h += '<div class="chkbox warn" id="shotGap">⚠ ' + esc(shots.who) + ' 내역은 지금 <b>' + mdText(up) + '</b> 것까지 들어 있는데, 이번 것은 <b>' + mdText(a) + '</b>부터입니다. <b>' + (g0 >= g1 ? mdText(g0) : mdText(g0) + ' ~ ' + mdText(g1)) + '</b>이 비어 있습니다. 그 사이에 쓴 것이 없으면 그대로 넣으시면 됩니다.</div>';
    }
    return h;
  }
  function shotCount() { return shots.items.filter(function (x) { return x.on; }).length; }
  /* 금액을 못 읽은 것은 ✎ 로 금액을 적기 전에는 고를 수 없다. */
  function shotCan() { return shots.items.filter(function (x) { return !x.noAmt; }).length; }
  function shotSumText() {
    var o = 0, inn = 0, n = 0;
    shots.items.forEach(function (x) { if (!x.on) return; n++; if (x.t.x) return; if (x.t.type === 'in') inn += x.t.amount; else o += x.t.amount; });
    return '고른 <b>' + n + '건</b>' + (o ? ' · 나간 돈 <b>' + won(o) + '원</b>' : '') + (inn ? ' · 들어온 돈 <b class="in">' + won(inn) + '원</b>' : '');
  }
  function paintShots() {
    var l = $('shotList'); if (!l) return;
    l.innerHTML = shotRows(); $('shotAdd').textContent = '고른 ' + shotCount() + '건 넣기'; $('shotSum').innerHTML = shotSumText();
    var a = $('shotAll'); if (a) a.textContent = shotCount() === shotCan() ? '모두 빼기' : '모두 고르기';
  }
  /* 이미 있는 내역인데, 그때는 가게 이름으로 넣었고 이번 캡처에는 메모가 있는 것(뱅크샐러드에서 메모를 나중에 적었거나, 예전 판이 짧은 메모를 놓친 것).
     앱에서 이름을 고친 것(n0)은 건드리지 않는다. 저절로 바꾸지 않고 단추를 눌렀을 때만 바꾼다. */
  function lateMemos() {
    var by = {}, out = [];
    if (!shots) return out;
    S.tx.forEach(function (o) { by[o.id] = o; });
    shots.items.forEach(function (x) {
      var o = x.old && by[x.old], t = x.t;
      if (o && !o.d && o.shot && !o.n0 && !o.fix && !x.noAmt && t.shop && t.memo && t.memo !== t.shop && o.memo === t.shop && o.who === t.who && o.amount === t.amount && day0(o.ts) === day0(t.ts)) out.push({ o: o, memo: t.memo });
    });
    return out;
  }
  DO.shotmemo = function () {
    var l = lateMemos(), was = l.map(function (x) { return { id: x.o.id, memo: x.o.memo, shop: x.o.shop }; }); if (!l.length) return;
    l.forEach(function (x) { x.o.shop = x.o.memo; x.o.memo = x.memo; touch(x.o); });
    save(); showShots(); syncSoon();
    toast(l.length + '건의 이름을 메모로 바꿨습니다', '되돌리기', function () {
      S.tx.forEach(function (t) { was.forEach(function (w) { if (w.id === t.id) { t.memo = w.memo; t.shop = w.shop; touch(t); } }); });
      save(); render(); syncSoon(); if (shots && $('shotList')) showShots();
    });
  };
  function showShots() {
    var n = shots.items.length, file = shots.kind === 'file', keep = $('sheet').hidden ? 0 : $('sheet').scrollTop;
    var h = '<h2>' + (file ? '파일에서 찾은 내역' : '캡처에서 찾은 내역') + '<button data-act="close" aria-label="닫기">×</button></h2>';
    if (file) h += '<p class="help">' + esc(shots.name) + (shots.fkind === 'banksalad' ? ' · 뱅크샐러드 엑셀' : shots.fkind === 'own' ? ' · 이 앱에서 내보낸 표' : '') + ' · ' + n + '건' + (shots.skipped ? ' · 내역이 아닌 줄 ' + shots.skipped + '개는 뺌' : '') + '</p>';
    if (shots.bad) h += '<p class="help">그림 ' + shots.bad + '장은 열지 못했습니다.</p>';
    if (shots.lost) h += '<div class="chkbox bad" id="shotLost">⚠ 그림 ' + shots.lost + '장은 일부를 읽지 못했습니다. 빠진 내역이 있을 수 있으니 그림을 나누어 다시 올려 주세요. 이미 넣은 것은 두 번 들어가지 않게 빼 둡니다.</div>';
    if (shots.blank) h += '<p class="help">그림 ' + shots.blank + '장에서는 글자를 찾지 못했습니다.</p>';
    if (!n) {
      h += '<p class="help" style="font-size:15px">그림에서 결제 내역을 찾지 못했습니다.</p><p class="help"><b>이렇게 해 보세요</b><br>· 카드 · 은행 · 뱅크샐러드 앱의 <b>내역 목록</b>이 보이는 화면을 캡처합니다.<br>· 가게 이름과 금액이 한 화면에 같이 보여야 합니다.<br>· 글자가 너무 작으면 한 화면씩 나눠 찍어 주세요.</p>' +
        '<p class="help">내역이 보이는 화면인데도 못 찾았다면 아래 단추로 읽은 글자를 보내 주세요. 읽는 규칙을 고치는 데 씁니다.</p>';
    } else {
      var st = shotDays();
      h += shotSpan();
      if (shots.days && shots.days.length) {
        var badD = Object.keys(st).map(function (k) { return st[k]; }).filter(function (d) { return !d.ok; }).sort(function (a, b) { return b.date - a.date; });
        h += '<div class="chkbox ' + (badD.length ? 'bad' : 'ok') + '">' + (badD.length
          ? '⚠ ' + badD.slice(0, 6).map(function (d) { var x = new Date(d.date); return (x.getMonth() + 1) + '월 ' + x.getDate() + '일(' + won(Math.abs(d.want - d.got)) + '원 차이)'; }).join(', ') + (badD.length > 6 ? ' 밖에 ' + (badD.length - 6) + '일' : '') + '은 화면에 적힌 하루 합계와 읽은 내역의 합이 다릅니다. 빠지거나 잘못 읽은 것이 있는지 봐 주세요.'
          : '✓ 화면에 적힌 하루 합계와 읽은 내역의 합이 모두 맞습니다 (' + shots.days.length + '일).') + '</div>';
      }
      h += lowNote();
      var nFix = shots.items.filter(function (x) { return x.sumFix; }).length, nNo = shots.items.filter(function (x) { return x.noAmt; }).length;
      var nTwice = shots.items.filter(function (x) { return x.sumFix && x.twice; }).length;
      if (nFix - nTwice) h += '<p class="help"><b>금액 확인</b> 표시가 붙은 ' + (nFix - nTwice) + '건은 금액이 또렷이 읽히지 않아 그날 합계에 맞춰 넣은 것입니다. 화면의 금액과 같은지 봐 주세요. 다르면 그날 빠진 내역이 더 있는 것입니다.</p>';
      if (nTwice) h += '<p class="help"><b>금액 확인</b> ' + nTwice + '건은 줄이 그어진 「결제 취소」 금액입니다. 두 번 읽은 값이 서로 달랐고 그날 합계로도 가릴 수 없었습니다. 화면의 금액과 같은지 봐 주세요.</p>';
      var nName = shots.items.filter(function (x) { return x.noName && !x.dup; }).length;
      if (nName) h += '<p class="help"><b>이름 확인</b> ' + nName + '건은 이름을 읽지 못해 분류를 이름으로 넣었습니다. 오른쪽 ✎ 로 고칠 수 있습니다.</p>';
      var nDay = shots.items.filter(function (x) { return x.dayGuess && !x.dup; }).length;
      if (nDay) h += '<p class="help"><b>날짜 확인</b> ' + nDay + '건은 화면의 날짜를 읽지 못해, 바로 위에 적힌 날의 전날로 넣었습니다. 다르면 오른쪽 ✎ 로 고쳐 주세요.</p>';
      if (nNo) h += '<p class="help"><b class="neg">금액 못 읽음</b> ' + nNo + '건은 오른쪽 ✎ 로 금액을 적어야 넣을 수 있습니다.</p>';
      var nGone = shots.items.filter(function (x) { return x.gone; }).length;
      if (nGone) h += '<p class="help" id="shotGone"><b>전에 지움</b> ' + nGone + '건은 전에 지우신 내역과 같아서 빼 두었습니다. 다시 넣으려면 눌러서 고르세요.</p>';
      var late = lateMemos();
      if (late.length) h += '<div class="chkbox ok" id="shotLate">이미 있는 내역 ' + late.length + '건에 메모가 새로 있습니다(' + esc(late[0].o.memo) + ' → <b>' + esc(late[0].memo) + '</b>' + (late.length > 1 ? ' 등' : '') + ').<div class="rowbtn"><button class="btn" data-do="shotmemo">이름을 메모로 바꾸기</button></div></div>';
      var auto = shots.items.filter(function (x) { return x.autoName; });
      if (auto.length) h += '<p class="help">전에 고쳐 주신 대로 이름 ' + auto.length + '건을 바꿔 두었습니다(' + esc(auto[0].read0) + ' → ' + esc(auto[0].t.memo) + ').</p>';
      var mapped = shots.items.filter(function (x) { return x.catFrom && !x.catEdited; });
      if (mapped.length) h += '<p class="help" id="shotMapped">전에 합쳐 두신 대로 분류 ' + mapped.length + '건을 바꿔 두었습니다(' + esc(mapped[0].catFrom) + ' → ' + esc(mapped[0].t.cat) + '). 설정의 「분류 고치기」에서 그만둘 수 있습니다.</p>';
      h += '<label class="f">누가 쓴 것으로 넣을까요</label><div class="chips">' + S.people.map(function (p) { return '<button class="chip' + (shots.who === p ? ' on' : '') + '" data-do="shotwho:' + esc(p) + '">' + esc(p) + '</button>'; }).join('') + '</div>';
      var nd = shots.items.filter(function (x) { return x.noDate; }).length;
      if (nd) h += '<label class="f">날짜를 못 읽은 ' + nd + '건의 날짜</label><input class="t" type="date" id="shotDate" value="' + localISO(shots.items.filter(function (x) { return x.noDate; })[0].t.ts).slice(0, 10) + '">';
      h += '<p class="help">눌러서 넣을 것을 고르고, 오른쪽 ✎ 로 이름 · 분류 · 금액을 고칩니다.' + (shots.items.some(function (x) { return x.dup; }) ? ' 같은 날 같은 금액이 이미 있는 것은 빼 두었습니다.' : '') + (shots.items.some(function (x) { return x.tr; }) ? ' 내 통장끼리 옮긴 「이체」는 빼 두었습니다(넣으면 합계에는 들어가지 않습니다).' : '') + '</p>';
      /* 내역이 많을 때: 봐야 하는 것만 추려 보기 */
      var nCheck = shots.items.filter(function (x) { return shotNeeds(x, st); }).length;
      if (!nCheck) shots.view = 'all';
      else h += '<div class="chips" id="shotView" style="margin-top:10px"><button class="chip' + (shots.view === 'check' ? '' : ' on') + '" data-do="shotview:all">전체 ' + n + '</button><button class="chip' + (shots.view === 'check' ? ' on' : '') + '" data-do="shotview:check">확인할 것 ' + nCheck + '</button></div>';
      h += '<div class="pend" id="shotList">' + shotRows() + '</div><div class="sumline" id="shotSum">' + shotSumText() + '</div>' +
        '<button class="btn wide" id="shotAdd" data-act="addshots" style="margin-top:12px">고른 ' + shotCount() + '건 넣기</button>';
    }
    h += '<div class="rowbtn">' + (file ? '' : '<button class="btn ghost" style="flex:1" data-act="shottext">읽은 글자 보내기</button>') + (n ? '<button class="btn ghost" style="flex:1" id="shotAll" data-act="shotall">' + (shotCount() === shotCan() ? '모두 빼기' : '모두 고르기') + '</button>' : '<button class="btn ghost" style="flex:1" data-act="' + (file ? 'pickfile' : 'pickshots') + '">다시 고르기</button>') + '</div>';
    openSheet(h);
    if (keep) $('sheet').scrollTop = keep;
  }
  DO.shotwho = function (p) { shots.who = p; shots.items.forEach(function (x) { if (!x.mine) { x.t.who = p; followWho(x.t); } }); remarkDups(shots.items); showShots(); };
  DO.shotmore = function () { shots.limit = (shots.limit || SHOT_MAX) + 300; paintShots(); };
  DO.shotview = function (v) { shots.view = v === 'check' ? 'check' : 'all'; shots.limit = SHOT_MAX; shots.at = 0; showShots(); };
  DO.shotedit = function (i) { shots.at = $('sheet').scrollTop; editTx(shots.items[+i].t, null, +i); };
  /* 넣지 않고 닫은 목록: 다시 읽히려면 몇 분이 걸리므로, 버리거나 넣을 때까지 첫 화면에서 이어서 할 수 있게 한다(앱을 끄면 사라짐). */
  function shotsLeft() { return shots && shots.items.length && shotCount() > 0 ? '<div class="notice two" id="shotsLeft"><span>' + (shots.kind === 'file' ? '파일' : '캡처') + '에서 찾은 내역 <b>' + shotCount() + '건</b>을 아직 넣지 않았습니다.</span><button data-do="shotsback">이어서 넣기</button><button data-do="shotsdrop">버리기</button></div>' : ''; }
  DO.shotsback = function () { if (!shots) return; remarkDups(shots.items); shots.at = 0; showShots(); };
  DO.shotsdrop = function () { var was = shots; shots = null; render(); toast('찾은 내역을 버렸습니다', '되돌리기', function () { shots = was; render(); }); };
  /* 창을 닫는다. 캡처 목록을 넣지 않고 닫았으면 첫 화면에 남긴다. */
  function dismiss() {
    if (form && form._shot != null && shots) { backToShots(); return; }
    var was = shots && $('shotList'); closeSheet(); if (was) render();
  }
  function backToShots() { form = null; showShots(); if (shots.at) $('sheet').scrollTop = shots.at; }
  function addShots() {
    var picked = shots.items.filter(function (x) { return x.on && !x.noAmt && x.t.amount; }), list = picked.map(function (x) { return x.t; });
    if (!list.length) { toast('넣을 내역을 골라 주세요'); return; }
    picked.forEach(function (x) {
      if (x.catEdited && x.t.memo && x.t.type === 'out' && S.rules[x.t.memo] !== ruleOf(x.t.cat)) { S.rules[x.t.memo] = ruleOf(x.t.cat); touchMeta(); }
      /* 「이미 있음」인데도 넣기로 고른 것은 따로 쓴 돈이다. 밤에 겹친 것으로 보고 지우지 않는다. */
      if (x.dup) x.t.kp = 1;
      if (x.learn && x.read0 && x.t.memo === x.learn && S.fixes[x.read0] !== x.learn) { S.fixes[x.read0] = x.learn; touchMeta(); }
      if (x.unlearn && x.read0 && S.fixes[x.read0]) { S.fixes[x.read0] = ''; touchMeta(); }
    });
    /* 지운 것은 빈 글로 남겨 둔다(그냥 없애면 다른 휴대폰과 맞출 때 되살아난다). 300개를 넘으면 오래된 것부터 버린다. */
    var fixKeys = Object.keys(S.fixes);
    if (fixKeys.length > 300) fixKeys.slice(0, fixKeys.length - 300).forEach(function (k) { delete S.fixes[k]; });
    list.forEach(function (t) {
      var side = t.type === 'in' ? S.cats.in : S.cats.out;
      if (!side.some(function (c) { return c[0] === t.cat; })) { side.push([t.cat, NEWICON[t.cat] || (icon(t.cat) !== '💸' ? icon(t.cat) : '🏷️')]); touchMeta(); }
      S.tx.push(touch(t));
      S.imp[t.who] = Date.now();
    });
    /* 넣은 때(S.imp)도 설정을 고친 것이 아니므로 touchMeta 를 부르지 않는다(맞출 때 서버와 다르면 저절로 올라간다). */
    S.impQuiet = 0;
    var ids = list.map(function (t) { return t.id; }), newest = list.reduce(function (a, t) { return Math.max(a, t.ts); }, 0);
    shots = null; cur = periodOf(new Date(newest)); tab = 'list'; detail = null; typeF = '';
    save(); closeSheet(); render(); syncSoon();
    /* 월초에 지난달 것과 함께 넣으면 이번 달 것만 보여서 나머지가 빠진 줄 안다. 달마다 몇 건인지 적는다. */
    var perM = {}; list.forEach(function (t) { var c = periodOf(new Date(t.ts)), k = c.y * 12 + c.m; perM[k] = (perM[k] || 0) + 1; });
    var ms = Object.keys(perM).sort(function (a, b) { return a - b; });
    toast(list.length + '건을 넣었습니다' + (ms.length > 1 && ms.length < 4 ? ' (' + ms.map(function (k) { return (k % 12 + 1) + '월 ' + perM[k] + '건'; }).join(' · ') + ')' : ''), '되돌리기', function () { S.tx.forEach(function (x) { if (ids.indexOf(x.id) >= 0) { x.d = 1; touch(x); } }); save(); render(); syncSoon(); });
    pushRemind();
    if (canRemind() && !S.remind.on && !S.remind.asked) {
      S.remind.asked = 1; save();
      ask('한 주에 한 번, 내역 넣을 때를 휴대폰 알림으로 알려 드릴까요? ' + remindWhen() + '쯤 알려 드립니다. 설정의 「알림」에서 바꾸거나 끌 수 있습니다.', '알려 주세요', function () { DO.remind('on'); });
    }
  }
  function pickShots() {
    if (N && N.pickShots) N.pickShots();
    else toast('캡처는 휴대폰에 깐 앱에서 넣어 주세요. 넣은 내역은 여기에도 나옵니다');
  }
  function pickFile() {
    if (N && N.pickFile) N.pickFile();
    else if (N) toast('앱을 새 판으로 바꾸면 쓸 수 있습니다');
    else {
      /* 미리보기(브라우저)에서는 브라우저의 파일 고르기를 쓴다 */
      var inp = document.createElement('input'); inp.type = 'file';
      inp.onchange = function () {
        var f = inp.files[0]; if (!f) return;
        var fr = new FileReader();
        fr.onload = function () { var b = new Uint8Array(fr.result), bin = ''; for (var i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]); takeFile({ name: f.name, b64: btoa(bin) }); };
        fr.readAsArrayBuffer(f);
      };
      inp.click();
    }
  }
  function showAddMenu() {
    openSheet('<h2>한꺼번에 넣기<button data-act="close" aria-label="닫기">×</button></h2>' +
      (WEB ? '' : '<button class="opt" data-act="pickshots"><span class="ico">' + uiPicture('🖼️') + '</span><span><b>캡처한 그림으로</b><small>카드 · 은행 · 뱅크샐러드 앱의 내역 화면을 캡처해서 올립니다. 길게 이어 찍은 한 장이 가장 정확합니다.</small></span></button>') +
      '<button class="opt" data-act="pickfile"><span class="ico">' + uiPicture('📄') + '</span><span><b>엑셀 · CSV 파일로</b><small>뱅크샐러드의 「엑셀 내보내기」 파일이나 카드사 · 은행에서 내려받은 표. 글자를 읽는 것이 아니라서 그림보다 정확합니다.</small></span></button>' +
      '<button class="opt" data-act="addone"><span class="ico">' + uiPicture('✏️') + '</span><span><b>직접 적기</b><small>한 건씩 손으로 적습니다. 아래 ＋ 단추와 같습니다.</small></span></button>' +
      (WEB ? '<p class="help"><b>캡처한 그림</b>은 휴대폰에 깐 앱에서 넣어 주세요. 넣은 내역은 공유로 여기에도 나옵니다.</p>' : '') + '<p class="help">' + (WEB ? '파일은 이 기기' : '그림과 파일은 이 휴대폰') + ' 안에서만 읽고 밖으로 보내지 않습니다. 넣기 전에 목록을 보여 주므로 틀린 것은 고치거나 뺄 수 있습니다.</p>');
  }

  /* ---------- 화면: 내역 ---------- */
  /* 이름 아래 작은 글: 좁은 휴대폰에서는 끝이 잘리므로 분류를 맨 앞에 둔다. 「용돈(아내)」이면 누가인지 이미 알 수 있어 이름을 또 적지 않는다. */
  function metaText(t) { return esc(t.cat) + (three() && t.cat === alName(t.who) && alCat(t.type === 'in' ? 'in' : 'out', t.who) === t.cat ? '' : ' · ' + esc(t.who)) + ' · ' + esc(t.method) + (t.card ? '(' + esc(t.card) + ')' : ''); }
  function txRow(t, extra) {
    var cls = t.type === 'in' ? 'in' : t.amount < 0 ? 'neg' : 'out';
    var amt = t.type === 'in' ? '+' + won(t.amount) : t.amount < 0 ? '취소 ' + won(-t.amount) : won(t.amount);
    var tag = (t.auto ? '<span class="tag">자동</span>' : '') + (t.fix ? '<span class="tag fix">고정</span>' : '') + (t.x ? '<span class="tag off">합계 제외</span>' : '');
    return '<button class="tx' + (t.x ? ' xcl' : '') + (!extra && sel && sel[t.id] ? ' sel' : '') + '" ' + (extra || 'data-id="' + esc(t.id) + '"') + '><div class="ico">' + catPicture(t.cat, t.type || 'out') + '</div><div class="mid">' + (tag ? '<div class="name tg"><span class="nm">' + esc(t.memo || t.cat) + '</span>' + tag + '</div>' : '<div class="name">' + esc(t.memo || t.cat) + '</div>') + '<div class="meta">' +
      metaText(t) + (t.fix || t.nt ? '' : ' · ' + hm(t.ts)) + '</div></div><div class="amt ' + cls + '">' + amt + '원</div></button>';
  }
  function groups(list, full) {
    var g = {}, order = [], h = '', t0 = day0(Date.now());
    list.forEach(function (t) { var k = day0(t.ts); if (!g[k]) { g[k] = []; order.push(k); } g[k].push(t); });
    order.forEach(function (k) {
      var d = new Date(+k), ds = sums(g[k]), wd = d.getDay();
      var name = +k === t0 ? '오늘' : +k === t0 - DAY ? '어제' : '';
      var label = (full ? d.getFullYear() + '. ' : '') + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 <b class="' + (wd === 0 ? 'sun' : wd === 6 ? 'sat' : '') + '">(' + DAYS[wd] + ')</b>' + (name ? ' · ' + name : '');
      h += '<div class="day"><span>' + label + '</span><span>' + (ds.out ? '-' + won(ds.out) + '원' : '') + (ds.inn ? ' +' + won(ds.inn) + '원' : '') + '</span></div><div class="grp">' + g[k].map(function (t) { return txRow(t); }).join('') + '</div>';
    });
    return h;
  }
  /* ---------- 어디까지 넣었나 ----------
     두 사람은 캡처 · 파일을 모아서 넣는다. 그래서 「며칠 것까지 들어 있는지」를 모르면 오늘 쓸 수 있는 돈이 실제보다 넉넉해 보이고,
     다음에 어느 날부터 캡처해야 하는지도 알 수 없다. 넣은 내역(shot)의 가장 늦은 날을 사람마다 센다. */
  function myVer() { try { return N && N.version ? String(N.version() || '') : WEB; } catch (e) { return ''; } }
  function verNum(v) { var p = String(v || '').split('.'), n = 0; for (var i = 0; i < 3; i++) n = n * 100000 + (parseInt(p[i], 10) || 0); return n; }
  function importedUpTo() {
    var m = {}, lim = day0(Date.now()) + DAY;
    live().forEach(function (t) { if (t.shot && t.ts < lim) { var k = day0(t.ts); if (!(m[t.who] >= k)) m[t.who] = k; } });
    return m;
  }
  function mdText(ts) { var d = new Date(ts); return (d.getMonth() + 1) + '월 ' + d.getDate() + '일'; }
  /* 넣은 지 오래된 사람: 가장 늦은 내역이 7일 넘게 지났고, 그 뒤로 넣은 적도 없다(넣었는데 쓴 것이 없었을 수도 있으므로 넣은 때도 본다). */
  function staleImports() {
    var up = importedUpTo(), t0 = day0(Date.now()), out = [];
    S.people.forEach(function (p) {
      if (!up[p]) return;
      var gap = Math.round((t0 - up[p]) / DAY), at = (S.imp && +S.imp[p]) || 0;
      if (gap >= 7 && Date.now() - at >= 7 * DAY) out.push({ who: p, upTo: up[p], gap: gap });
    });
    return out;
  }
  function whoChips(withType) {
    return '<div class="chips scroll">' + ['전체'].concat(S.people).map(function (p) { return '<button class="chip' + (who === p ? ' on' : '') + '" data-who="' + esc(p) + '">' + esc(p) + '</button>'; }).join('') +
      (withType ? '<i class="vsep"></i><button class="chip' + (typeF === 'out' ? ' on' : '') + '" data-do="typef:out">나간 돈만</button><button class="chip' + (typeF === 'in' ? ' on' : '') + '" data-do="typef:in">들어온 돈만</button>' : '') +
      (catF ? '<button class="chip on" data-act="clearcat">' + catPicture(catF, typeF) + ' ' + esc(catF) + ' ✕</button>' : '') + '</div>';
  }
  function hero(list, s) {
    var now = isNow(cur), r = range(cur), h = '<div class="card hero ledger-hero"><div class="ledger-head">' + picture('art-home', 'river-scene') + '<div class="ledger-total"><div class="lbl">' + (cur.m + 1) + '월에 ' + (who === '전체' ? '우리가' : esc(who) + iga(who)) + ' 쓴 돈</div>';
    h += '<div class="big' + (String(Math.round(s.out)).length > 8 ? ' sm' : '') + '">' + won(s.out) + '<small>원</small></div></div></div>';
    if (S.budget > 0 && who === '전체') {
      var left = S.budget - s.out, pct = Math.max(0, Math.min(100, s.out / S.budget * 100));
      h += '<div class="bar' + (left < 0 ? ' over' : pct >= 80 ? ' warn' : '') + '"><i style="width:' + pct + '%"></i></div>';
      var daysLeft = now ? Math.max(1, Math.ceil((r[1] - day0(Date.now())) / DAY)) : 0;
      h += '<div class="survive">' + (left >= 0 ? '남은 생존 자금 <b>' + won(left) + '원</b>' : '<b class="neg">' + won(-left) + '원 초과</b>');
      if (left > 0 && daysLeft > 0) h += ' · ' + daysLeft + '일 남음';
      h += '</div>';
      if (now && left > 0) {
        var d0 = day0(Date.now()), spentToday = 0, later = 0, fixToday = 0;   /* 오늘 나간 대출 이자 · 관리비는 오늘 쓸 돈에서 빼지 않는다(남은 날에 고루 나눔) */
        list.forEach(function (t) { if (t.type !== 'in' && !t.x && t.ts >= d0 && t.ts < d0 + DAY) { if (isFixed(t)) fixToday += t.amount; else spentToday += t.amount; } });
        upcomingFixed().forEach(function (u) { if (u.f.type !== 'in' && u.ts < r[1]) later += u.f.amount; });
        var free = left + spentToday - later, perDay = free / daysLeft, can = perDay - spentToday;
        if (free <= 0) h += '<div class="todaybox over"><span>곧 나갈 고정 지출까지 치면</span><b>' + won(later - left) + '원 모자람</b><small>남은 돈 ' + won(left) + '원 · 이번 달에 더 나갈 고정 지출 ' + won(later) + '원</small></div>';
        else h += '<div class="todaybox' + (can < 0 ? ' over' : '') + '"><span>' + (can >= 0 ? '오늘 쓸 수 있는 돈' : '오늘 쓰기로 한 것보다') + '</span><b>' + won(Math.abs(can)) + '원' + (can < 0 ? ' 더 씀' : '') + '</b>' +
          '<small>하루 ' + won(perDay) + '원꼴' + (spentToday ? ' · 오늘 ' + won(spentToday) + '원 씀' : '') + (fixToday ? ' · 오늘 나간 고정비 ' + won(fixToday) + '원은 따로 셈' : '') + (later ? ' · 곧 나갈 고정 지출 ' + won(later) + '원은 빼고 셈' : '') + '</small></div>';
      }
    }
    h += '<div class="row3">';
    if (now) {
      var t0 = day0(Date.now()), wd = (new Date().getDay() + 6) % 7, w0 = t0 - wd * DAY, today = 0, week = 0;
      live().forEach(function (t) { if (t.type === 'in' || t.x || (who !== '전체' && t.who !== who)) return; if (t.ts >= t0 && t.ts < t0 + DAY) today += t.amount; if (t.ts >= w0 && t.ts < w0 + 7 * DAY) week += t.amount; });
      h += '<div><span>오늘</span><b>' + won(today) + '원</b></div><div><span>이번 주</span><b>' + won(week) + '원</b></div>';
    } else {
      h += '<div><span>건수</span><b>' + list.length + '건</b></div><div><span>남은 돈</span><b class="' + (s.inn - s.out < 0 ? 'neg' : '') + '">' + won(s.inn - s.out) + '원</b></div>';
    }
    h += '<div><span>들어온 돈</span><b class="in">' + won(s.inn) + '원</b></div></div>';
    if (who === '전체') {
      var per = S.people.map(function (p) { var x = 0; list.forEach(function (t) { if (t.type !== 'in' && !t.x && t.who === p) x += t.amount; }); return esc(p) + ' ' + won(x) + '원'; });
      h += '<div class="split">' + per.join(' · ') + '</div>';
      if (now) {
        var up = importedUpTo(), ups = S.people.filter(function (p) { return up[p]; }).map(function (p) { return esc(p) + ' ' + mdText(up[p]); });
        if (ups.length) h += '<div class="split upto">넣은 내역: ' + ups.join(' · ') + ' 것까지</div>';
      }
    }
    if (now) {
      var prev = shift(cur, -1), pr = range(prev), upTo = pr[0] + (Date.now() - r[0]), ps = sums(inPeriod(prev, upTo)).out;
      if (ps > 0) { var diff = s.out - ps; h += '<div class="pill ' + (diff > 0 ? 'neg' : 'good') + '">' + (diff ? '지난달 이맘때보다 ' + won(Math.abs(diff)) + '원 ' + (diff > 0 ? '더 씀' : '덜 씀') : '지난달 이맘때와 똑같이 씀') + '</div>'; }
    }
    return h + '</div>';
  }
  function catRows(list, total, limit) {
    var by = {}, cnt = {};
    list.forEach(function (t) { if (t.type === 'in' || t.x) return; by[t.cat] = (by[t.cat] || 0) + t.amount; cnt[t.cat] = (cnt[t.cat] || 0) + 1; });
    var keys = Object.keys(by).filter(function (k) { return by[k] > 0; }).sort(function (a, b) { return by[b] - by[a]; });
    var h = '';
    keys.slice(0, limit || 99).forEach(function (k, i) {
      var b = S.catBudget[k] || 0, pct = b ? Math.min(100, by[k] / b * 100) : by[k] / total * 100;
      h += '<button class="leg" data-cat="' + esc(k) + '"><span class="ico">' + catPicture(k, 'out') + (limit ? '' : '<i style="background:' + (i < 7 ? PALETTE[i] : '#9aa7a0') + '"></i>') + '</span><span class="ln"><b>' + esc(k) + '</b>' +
        '<small>' + (b ? '예산 ' + man(b) + '원 중 ' + Math.round(by[k] / b * 100) + '%' : Math.round(by[k] / total * 100) + '% · ' + cnt[k] + '건') + '</small>' +
        '<span class="mini' + (b && by[k] > b ? ' over' : b && by[k] > b * 0.8 ? ' warn' : '') + '"><u style="width:' + pct + '%"></u></span></span>' +
        '<span class="lv">' + won(by[k]) + '원</span><span class="go">›</span></button>';
    });
    return { html: h, n: keys.length };
  }
  function budgetNotes() {
    if (!isNow(cur) || who !== '전체') return '';
    var by = {}, h = '', n = 0;
    inPeriod(cur).forEach(function (t) { if (t.type !== 'in') by[t.cat] = (by[t.cat] || 0) + t.amount; });
    Object.keys(S.catBudget).map(function (k) { return { k: k, b: S.catBudget[k], v: by[k] || 0 }; }).filter(function (o) { return o.b > 0 && o.v >= o.b * 0.8; })
      .sort(function (a, b) { return b.v / b.b - a.v / a.b; }).forEach(function (o) {
        if (n++ >= 3) return;
        h += '<div class="notice' + (o.v > o.b ? ' red' : '') + '"><span><b>' + esc(o.k) + '</b> 예산' + (o.v > o.b ? '을 <b class="neg">' + won(o.v - o.b) + '원</b> 넘겼습니다.' : '의 ' + Math.round(o.v / o.b * 100) + '%를 썼습니다. ' + won(o.b - o.v) + '원 남음.') + '</span><button data-cat="' + esc(o.k) + '">보기</button></div>';
      });
    return h;
  }
  function upcomingCard() {
    if (!isNow(cur)) return '';
    var up = upcomingFixed(); if (!up.length) return '';
    var o = 0, inn = 0;
    up.forEach(function (u) { if (u.f.type === 'in') inn += u.f.amount; else o += u.f.amount; });
    var h = '<div class="card"><h3>이번 달에 더 오갈 돈<small>' + (o ? '<span class="nb">나갈 돈 ' + won(o) + '원</span>' : '') + (o && inn ? ' · ' : '') + (inn ? '<span class="nb">들어올 돈 ' + won(inn) + '원</span>' : '') + '</small></h3>';
    up.slice(0, 4).forEach(function (u) { h += '<button class="li" data-do="fixedit:' + u.i + '"><span class="ico sm">' + catPicture(u.f.cat, u.f.type || 'out') + '</span><span class="lt">' + esc(u.f.name) + '<small>' + u.day + '일 · ' + u.left + '일 뒤 · ' + esc(u.f.who) + '</small></span><b class="' + (u.f.type === 'in' ? 'in' : '') + '">' + (u.f.type === 'in' ? '+' : '') + won(u.f.amount) + '원</b></button>'; });
    return h + (up.length > 4 ? '<p class="help">그 밖에 ' + (up.length - 4) + '건이 더 있습니다. 설정의 「매달 오가는 돈」에서 모두 봅니다.</p>' : '') + '</div>';
  }
  function emptyBox(msg) { return '<div class="empty illustrated-empty"><div class="empty-message">' + picture('art-empty', 'empty-scene') + msg + '</div><div class="rowbtn mid"><button class="btn" data-act="addone">직접 적기</button><button class="btn ghost" data-do="addmenu">캡처 · 파일로 넣기</button></div></div>'; }
  function viewList() {
    var h = '';
    if (searching) {
      return '<div class="search"><input class="t" id="q" placeholder="가게, 금액, 날짜" value="' + esc(q) + '"><button class="btn ghost" data-act="searchoff">닫기</button></div>' +
        '<div class="chips scroll"><button class="chip' + (searchScope === 'all' ? ' on' : '') + '" data-do="scope:all">모든 달에서</button><button class="chip' + (searchScope === 'month' ? ' on' : '') + '" data-do="scope:month">' + (cur.m + 1) + '월에서만</button></div><div id="results">' + results() + '</div>';
    }
    var list = inPeriod(cur, 0, true).sort(function (a, b) { return b.ts - a.ts; }), s = sums(list);
    h += alCards() + tidiedCard() + hero(list, s) + shotsLeft();
    if (N && N.hasListener() && !N.listenerEnabled()) h += '<div class="notice"><span>결제 알림 자동 저장이 꺼져 있습니다.</span><button data-act="goset">켜기</button></div>';
    if (S.lastAutoAt && Date.now() - S.lastAutoAt > 5 * DAY && Date.now() > (S.quietUntil || 0)) h += '<div class="notice"><span>5일 넘게 자동으로 들어온 결제가 없습니다. MacroDroid 기간이 끝났는지 확인해 보세요.</span><button data-act="quiet">닫기</button></div>';
    if (S.pending.length) h += '<div class="notice"><span>결제인지 확인할 알림이 ' + S.pending.length + '건 있습니다.</span><button data-act="pending">보기</button></div>';
    h += screenNote();
    if (!canScreens() && !WEB && myVer() && verNum(S.ver) > verNum(myVer())) h += '<div class="notice"><span>새 판(' + esc(S.ver) + ')이 나왔습니다. 다른 휴대폰은 이미 바꿨습니다. 이 휴대폰은 ' + esc(myVer()) + ' 입니다.</span><button data-act="update">받기</button></div>';
    if (isNow(cur) && Date.now() > (S.impQuiet || 0)) staleImports().forEach(function (o) {
      h += '<div class="notice two"><span><b>' + esc(o.who) + '</b> 내역이 ' + mdText(o.upTo) + ' 것까지만 들어 있습니다(' + o.gap + '일 전). 그 뒤에 쓴 것을 넣어 주세요.</span><button data-do="addmenu">넣기</button><button data-act="impquiet">닫기</button></div>';
    });
    h += budgetNotes();
    h += '<!--cats-->' + upcomingCard() + whoChips(true);
    if (s.out > 0) { var cr = catRows(list, s.out, 4); h = h.replace('<!--cats-->', '<div class="card"><h3>어디에 썼나<small>눌러서 자세히</small></h3>' + cr.html + (cr.n > 4 ? '<button class="more" data-act="gostats">분류 ' + cr.n + '개 모두 보기</button>' : '') + '</div>'); }
    if (catF) list = list.filter(function (t) { return t.cat === catF; });
    if (typeF) list = list.filter(function (t) { return (t.type === 'in') === (typeF === 'in'); });
    if (!list.length) {
      if (catF || typeF) return h + '<div class="empty">' + (catF ? '이 분류로 적힌 내역이 없습니다.' : typeF === 'in' ? '이 달에 들어온 돈이 없습니다.' : '이 달에 나간 돈이 없습니다.') + '</div>';
      var empty = emptyBox(isNow(cur) ? '아직 적힌 내역이 없습니다.' : (cur.m + 1) + '월에는 적힌 내역이 없습니다.');
      return isWide() ? h + empty : empty + h;
    }
    if (catF || typeF) { var cs = sums(list); h += '<div class="day"><span>' + esc(catF || (typeF === 'in' ? '들어온 돈' : '나간 돈')) + ' ' + list.length + '건</span><span>' + (cs.out ? '-' + won(cs.out) + '원' : '') + (cs.inn ? ' +' + won(cs.inn) + '원' : '') + '</span></div>'; }
    var key = cur.y + '-' + cur.m + '-' + who + '-' + catF + '-' + typeF;
    if (key !== listKey) { listKey = key; listLimit = 300; }
    return h + groups(list.slice(0, listLimit)) + (list.length > listLimit ? '<button class="more card" data-do="listmore">아래에 ' + (list.length - listLimit) + '건 더 있습니다 · 더 보기</button>' : '');
  }
  /* 찾는 말을 푼다. 띄어쓰기는 보지 않고(「대출이자」 = 「대출 이자」), 낱말이 여럿이면 모두 맞는 것만 찾는다(「이마트 12월 아내」).
     날짜는 12/5 · 12월 5일 · 12월 · 2026년 · 오늘 · 어제. 적은 말이 통째로 이름에 있으면 날짜처럼 보여도 그것도 찾는다(「12월 회비」). */
  function finder(text) {
    var sq = function (x) { return String(x || '').toLowerCase().replace(/\s+/g, ''); }, nums = function (x) { x = x.replace(/[,원]/g, ''); return /^\d+$/.test(x) ? x : ''; };
    var whole = sq(text), wn = nums(whole), y = 0, m = 0, d = 0, day = 0, rest = String(text).toLowerCase();
    var cut = function (re, f) { rest = rest.replace(re, function () { return f.apply(null, arguments) ? ' ' : arguments[0]; }); };
    cut(/(^|\s)(20\d\d)\s*년(?=\s|\d|$)/, function (a, b, c) { y = +c; return true; });
    cut(/(^|\s)(\d{1,2})\s*(?:월\s*|[\/.]\s*)(\d{1,2})\s*일?(?=\s|$)/, function (a, b, c, e) { if (+c < 1 || +c > 12 || +e < 1 || +e > 31) return false; m = +c; d = +e; return true; });
    if (!m) cut(/(^|\s)(\d{1,2})\s*월(?=\s|$)/, function (a, b, c) { if (+c < 1 || +c > 12) return false; m = +c; return true; });
    if (!m && !y) cut(/(^|\s)(오늘|어제)(?=\s|$)/, function (a, b, c) { day = day0(day0(Date.now()) - (c === '어제' ? DAY / 2 : 0)); return true; });
    var words = rest.split(/\s+/).filter(Boolean), dated = y || m || day;
    return function (t) {
      var hay = [t.memo, t.cat, t.who, t.method, t.card, t.shop].map(sq).join('|'), amt = String(Math.abs(t.amount));
      if (hay.indexOf(whole) >= 0 || (wn && amt.indexOf(wn) >= 0)) return true;
      if (!dated && words.length < 2) return false;
      var a = new Date(t.ts);
      if ((y && a.getFullYear() !== y) || (m && a.getMonth() + 1 !== m) || (d && a.getDate() !== d) || (day && day0(t.ts) !== day)) return false;
      return words.every(function (w) { var n = nums(w); return hay.indexOf(w) >= 0 || (n && amt.indexOf(n) >= 0); });
    };
  }
  function results() {
    var k = q.trim();
    if (!k) return '<div class="empty">찾을 말을 적어 주세요.<br>가게 이름, 분류, 금액, 날짜(12/5, 12월)로 찾습니다.<br>「이마트 12월」처럼 함께 적어도 됩니다.</div>';
    var r = range(cur);
    var pool = searchScope === 'month' ? live().filter(function (t) { return t.ts >= r[0] && t.ts < r[1]; }) : live();
    var list = pool.filter(finder(k)).sort(function (a, b) { return b.ts - a.ts; });
    if (!list.length) return '<div class="empty illustrated-empty">' + picture('art-search', 'empty-scene') + '찾는 내역이 없습니다.' + (searchScope === 'month' ? '<br>위에서 「모든 달에서」를 눌러 보세요.' : '') + '</div>';
    var s = sums(list);
    return '<div class="day"><span>' + list.length + '건</span><span>' + (s.out ? '-' + won(s.out) + '원' : '') + (s.inn ? ' +' + won(s.inn) + '원' : '') + '</span></div>' + groups(list.slice(0, resLimit), true) +
      (list.length > resLimit ? '<button class="more card" data-do="resmore">아래에 ' + (list.length - resLimit) + '건 더 있습니다 · 더 보기</button>' : '');
  }
  DO.typef = function (v) { typeF = typeF === v ? '' : v; sel = null; render(); };
  DO.scope = function (v) { searchScope = v; resLimit = 200; render(); var e = $('q'); if (e) { e.focus(); e.setSelectionRange(q.length, q.length); } };
  DO.resmore = function () { resLimit += 300; $('results').innerHTML = results(); };
  DO.listmore = function () { listLimit += 500; var sc = $('view').scrollTop; render(); $('view').scrollTop = sc; };
  DO.addmenu = function () { showAddMenu(); };

  /* ---------- 달 고르기 ---------- */
  function showMonths(y) {
    pickY = y || cur.y;
    var nowC = periodOf(new Date()), h = '<h2>달 고르기<button data-act="close" aria-label="닫기">×</button></h2><div class="yrow"><button data-do="pickyear:-1" aria-label="이전 해">‹</button><b>' + pickY + '년</b><button data-do="pickyear:1" aria-label="다음 해">›</button></div><div class="mgrid">';
    for (var m = 0; m < 12; m++) {
      var c = { y: pickY, m: m }, v = sums(inPeriod(c)).out, future = c.y > nowC.y || (c.y === nowC.y && c.m > nowC.m);
      h += '<button class="' + (c.y === cur.y && c.m === cur.m ? 'on' : '') + (c.y === nowC.y && c.m === nowC.m ? ' now' : '') + (future ? ' dim' : '') + '" data-do="pickmonth:' + m + '"><b>' + (m + 1) + '월</b><small>' + (v > 0 ? man(v) : '·') + '</small></button>';
    }
    openSheet(h + '</div><div class="rowbtn"><button class="btn wide' + (isNow(cur) ? ' ghost' : '') + '" data-do="pickthis">이번 달로</button></div><p class="help">달 아래 숫자는 그 달에 쓴 돈입니다. 화면을 옆으로 밀어도 달이 바뀝니다.</p>');
  }
  DO.pickyear = function (v) { showMonths(pickY + (+v)); };
  DO.pickmonth = function (v) { if (yearMode()) statsMode = 'm'; cur = norm({ y: pickY, m: +v }); sel = null; closeSheet(); render(); $('view').scrollTop = 0; };
  DO.pickthis = function () { cur = periodOf(new Date()); sel = null; closeSheet(); render(); $('view').scrollTop = 0; };
  DO.goyear = function (v) { cur = norm({ y: +v, m: cur.m }); render(); $('view').scrollTop = 0; };
  DO.gomonth = function (v) { cur = norm({ y: cur.y, m: +v }); statsMode = 'm'; render(); $('view').scrollTop = 0; };

  /* ---------- 화면: 통계 ---------- */
  function donut(items, total) {
    var r = 54, c = 2 * Math.PI * r, off = 0, h = '<svg viewBox="0 0 140 140" class="donut"><circle cx="70" cy="70" r="' + r + '" fill="none" stroke="var(--mint)" stroke-width="20"/>';
    items.forEach(function (it) {
      var len = it.v / total * c, vis = Math.max(0, len - 1.5);
      h += '<circle cx="70" cy="70" r="' + r + '" fill="none" stroke="' + it.c + '" stroke-width="20" stroke-dasharray="' + vis + ' ' + (c - vis) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 70 70)"/>';
      off += len;
    });
    return h + '<text x="70" y="66" text-anchor="middle" class="dl">지출</text><text x="70" y="84" text-anchor="middle" class="dv">' + (total >= 10000 ? won(total / 10000) + '만' : won(total)) + '</text></svg>';
  }
  function bars(title, map, total) {
    var keys = Object.keys(map).filter(function (k) { return map[k] > 0; }).sort(function (a, b) { return map[b] - map[a]; });
    if (!keys.length) return '';
    var max = map[keys[0]], h = '<div class="card"><h3>' + title + '</h3>';
    keys.forEach(function (k) { h += '<div class="stat"><div class="hd"><span>' + esc(k) + '</span><span>' + won(map[k]) + '원 · ' + Math.round(map[k] / total * 100) + '%</span></div><div class="bar"><i style="width:' + (map[k] / max * 100) + '%"></i></div></div>'; });
    return h + '</div>';
  }
  function trend(cat, isIn) {
    var arr = [], mx = 0;
    for (var k = -5; k <= 0; k++) { var c = shift(cur, k), v = cat ? inPeriod(c).filter(function (t) { return t.cat === cat && (t.type === 'in') === !!isIn; }).reduce(function (a, t) { return a + t.amount; }, 0) : sums(inPeriod(c)).out; arr.push({ c: c, v: v }); mx = Math.max(mx, v); }
    if (mx <= 0) return '';
    var h = '<div class="card"><h3>여섯 달 흐름</h3><div class="trend">';
    arr.forEach(function (a, i) { h += '<div class="tcol' + (i === 5 ? ' now' : '') + '"><span class="tv">' + (a.v > 0 ? man(a.v) : '') + '</span><i style="height:' + Math.max(a.v > 0 ? 3 : 0, a.v / mx * 90) + 'px"></i><span class="tm">' + (a.c.m + 1) + '월</span></div>'; });
    return h + '</div></div>';
  }
  /* 날마다 쓰는 돈이 아닌 것: 고정 지출, 고정비로 넣은 것, 한 건 10만 원이 넘는 큰돈 */
  function isFixed(t) { return !!t.fix || (t.type !== 'in' && !!t.cat && t.cat === real('out', '고정비')); }
  function isLump(t) { return isFixed(t) || t.amount >= BIG_ONE; }
  /* 견주는 달의 이름. 지나간 달을 볼 때 「지난달 · 이번 달」이라고 하면 어느 달인지 알 수 없다. */
  function prevName() { return isNow(cur) ? '지난달' : (shift(cur, -1).m + 1) + '월'; }
  function insights(list, total, r, days) {
    var now = isNow(cur), n = Math.round((r[1] - r[0]) / DAY), out = [], fixedSum = 0, byDay = {}, byWd = [0, 0, 0, 0, 0, 0, 0], i;
    list.forEach(function (t) { if (t.fix) fixedSum += t.amount; else { var k = day0(t.ts); byDay[k] = (byDay[k] || 0) + t.amount; if (!isLump(t)) byWd[new Date(t.ts).getDay()] += t.amount; } });
    var varSum = total - fixedSum;
    if (now && days >= 3 && days < n) {
      var later = 0;
      upcomingFixed().forEach(function (u) { if (u.f.type !== 'in') later += u.f.amount; });
      /* 월말 예상. 예전에는 (고정 지출을 뺀) 쓴 돈을 통째로 날수로 나눠 곱했다. 그러면 월세 · 경조사비처럼 한 번 나가는 큰돈까지
         날마다 쓰는 것으로 쳐서 크게 부풀었다(7일에 217만 원을 썼더니 한 달 961만 원).
         이제는 한 건 10만 원이 넘는 것을 「큰돈」으로 따로 떼고, 나머지 평소 씀씀이만 남은 날수에 곱한다.
         큰돈은 지난 석 달에 한 달 평균 얼마나 나갔는지 보고, 이번 달에 아직 덜 나간 만큼만 더한다.
         고정비로 넣은 것은 금액이 작아도(통신비 5만 원) 날마다 쓰는 돈이 아니므로 큰돈과 같이 셈한다.
         견줄 때 고정 지출로 등록한 것과 같은 것은 양쪽에서 뺀다. 곧 나갈 고정 지출로 따로 더하므로, 지난달에 캡처로 넣던 것을 두 번 더하지 않게. */
      var bigSum = 0, bigN = 0, lump = 0, small = false, reg = function (t) { return !!t.fix || S.fixed.some(function (f) { return !f.off && f.type !== 'in' && (t.amount === f.amount || (t.memo === f.name && Math.abs(t.amount - f.amount) <= f.amount * 0.2)); }); }, hist = 0, hmon = 0, k;
      list.forEach(function (t) { if (!isLump(t)) return; if (!reg(t)) lump += t.amount; if (!t.fix) { bigSum += t.amount; bigN++; if (t.amount < BIG_ONE) small = true; } });
      for (k = 1; k <= 3; k++) {
        var pl = inPeriod(shift(cur, -k)).filter(function (t) { return t.type !== 'in'; });
        if (pl.length >= 5) { hmon++; pl.forEach(function (t) { if (isLump(t) && !reg(t)) hist += t.amount; }); }
      }
      var remain = n - days, pace = (varSum - bigSum) / days, bigMore = hmon ? Math.max(0, Math.round((hist / hmon - lump) / 10000) * 10000) : 0;
      var fc = Math.round((total + pace * remain + later + bigMore) / 1000) * 1000;
      var line = '이대로면 이번 달에 <b>약 ' + won(fc) + '원</b>을 쓰게 됩니다.';
      line += '<small class="calc">지금까지 ' + man(total) + '원 + 평소 하루 ' + man(pace) + '원 × 남은 ' + remain + '일' + (bigMore ? ' + 큰돈 약 ' + man(bigMore) + '원' : '') + (later ? ' + 곧 나갈 고정 지출 ' + man(later) + '원' : '') + '</small>';
      if (bigN) line += '<small>한 건 10만 원이 넘는 큰돈' + (small ? '과 고정비 ' : ' ') + bigN + '건(' + man(bigSum) + '원)은 날마다 쓰는 돈으로 치지 않았습니다.' + (bigMore ? ' 큰돈은 지난 ' + hmon + '달 평균만큼 더 나간다고 봤습니다.' : '') + '</small>';
      if (S.budget > 0 && who === '전체') line += fc > S.budget ? '<small>예산보다 <b class="neg">' + won(fc - S.budget) + '원</b> 넘칩니다. 하루 ' + won(Math.max(0, (S.budget - total - later - bigMore) / remain)) + '원 아래로 쓰면 맞출 수 있습니다.</small>' : '<small>예산 안에서 <b class="good">' + won(S.budget - fc) + '원</b>이 남을 것 같습니다.</small>';
      out.push(['📈', line]);
    }
    var zero = 0;
    for (i = 0; i < days; i++) if (!byDay[day0(r[0] + i * DAY + DAY / 2)]) zero++;
    if (days >= 3) out.push(['🌿', !zero ? '하루도 빠짐없이 돈을 썼습니다.<small>' + days + '일 모두 지갑을 열었습니다.</small>' : '돈을 쓰지 않은 날이 <b>' + zero + '일</b>입니다.<small>' + days + '일 가운데 ' + (days - zero) + '일은 지갑을 열었습니다.</small>']);
    var prev = shift(cur, -1), pr = range(prev), upTo = now ? pr[0] + (Date.now() - r[0]) : pr[1], pc = {}, cc = {};
    inPeriod(prev, upTo).forEach(function (t) { if (t.type !== 'in') pc[t.cat] = (pc[t.cat] || 0) + t.amount; });
    list.forEach(function (t) { cc[t.cat] = (cc[t.cat] || 0) + t.amount; });
    var up = '', upV = 0, dn = '', dnV = 0;
    Object.keys(cc).concat(Object.keys(pc)).forEach(function (k) { var d = (cc[k] || 0) - (pc[k] || 0); if (d > upV) { upV = d; up = k; } if (d < dnV) { dnV = d; dn = k; } });
    if (Object.keys(pc).length) {
      if (up && upV >= 5000) out.push(['🔺', '<b>' + esc(up) + '</b>' + iga(up) + ' ' + prevName() + (now ? ' 이맘때' : '') + '보다 <b class="neg">' + won(upV) + '원</b> 늘었습니다.']);
      if (dn && -dnV >= 5000) out.push(['👍', '<b>' + esc(dn) + '</b>' + eun(dn) + ' ' + prevName() + (now ? ' 이맘때' : '') + '보다 <b class="good">' + won(-dnV) + '원</b> 줄었습니다.']);
    }
    var wdN = [0, 0, 0, 0, 0, 0, 0], best = -1, bestV = 0;
    for (i = 0; i < days; i++) wdN[new Date(r[0] + i * DAY + DAY / 2).getDay()]++;
    for (i = 0; i < 7; i++) if (wdN[i] && byWd[i] / wdN[i] > bestV) { bestV = byWd[i] / wdN[i]; best = i; }
    if (days >= 14 && best >= 0) out.push(['📅', '<b>' + DAYS[best] + '요일</b>에 가장 많이 씁니다.<small>' + DAYS[best] + '요일 하루 평균 ' + won(bestV) + '원 · 큰돈과 고정비는 빼고 셈</small>']);
    if (fixedSum > 0) out.push(['🔒', '매달 나가는 돈 <b>' + won(fixedSum) + '원</b>, 그 밖에 쓴 돈 <b>' + won(varSum) + '원</b>입니다.']);
    if (!out.length) return '';
    return '<div class="card"><h3>소비 분석</h3>' + out.map(function (o) { return '<div class="ins"><span class="ico sm">' + uiPicture(o[0]) + '</span><p>' + o[1] + '</p></div>'; }).join('') + '</div>';
  }

  /* ---------- 새는 돈 찾기: 지난 30일에서 수수료 · 구독 · 자주 쓰는 작은 돈을 모아 보여 준다 ----------
     이번 달만 보면 월초에 볼 것이 없으므로 늘 오늘까지 30일을 본다. 내역 하나는 한 줄에만 센다.
     쓸데없는 돈이라고 단정하지 않는다. 필요한 돈이면 「괜찮은 돈(✕)」을 눌러 이 휴대폰에서 다시 묻지 않게 한다. */
  var LEAK_DAYS = 30;
  var LEAK_FEE = /수수료|연체|할부\s*이자|현금\s*서비스|리볼빙|과태료|범칙금/;
  var LEAK_SUB = /구독|정기\s*결제|멤버십|넷플릭스|netflix|유튜브|youtube|디즈니\s*(플러스|\+)|disney|티빙|tving|웨이브|wavve|왓챠|쿠팡\s*와우|와우\s*멤버|멜론|지니뮤직|스포티파이|spotify|애플\s*(뮤직|티비)|apple\.com|icloud|구글\s*(원|플레이)|google\s*(one|play)|openai|chatgpt|claude|anthropic|밀리의\s*서재|어도비|adobe/i;
  var LEAK_KIND = [
    ['배달', '🛵', /배달|배민|우아한\s*형제|쿠팡\s*이츠|요기요|땡겨요/, null],
    ['카페 · 간식', '☕', /카페|커피|스타벅스|투썸|이디야|메가엠지씨|컴포즈|빽다방|폴\s*바셋|할리스|파스쿠찌|공차|더벤티|매머드|탐앤탐스/, /pc|피씨|스터디|키즈|만화/i],
    ['편의점', '🏪', /편의점|(^|[^a-z])cu(?![a-z])|씨유|gs\s*25|지에스\s*25|세븐\s*일레븐|이마트\s*24|미니스톱/i, null],
    ['택시', '🚕', /택시|카카오\s*t(?![a-z])|우버|uber/i, /주차|대리/]
  ];
  /* 자주 가도 줄이라고 할 수 없는 곳은 가게별 줄에서 뺀다 */
  var LEAK_SKIP = /교통|버스|지하철|철도|티머니|캐시비|주차|통행료|하이패스|주유|병원|의원|약국|학원|마트|이체|송금/;
  function leakOff(k) { return (S.leakOff || []).indexOf(k) >= 0; }
  function leakText(t) { return [t.memo, t.shop, t.c0 || t.cat].filter(Boolean).join(' '); }
  function leakKind(t) {
    var s = leakText(t), i;
    if (LEAK_FEE.test(s)) return 'fee';
    if (LEAK_SUB.test(s)) return 'sub';
    if (t.fix) return '';
    for (i = 0; i < LEAK_KIND.length; i++) if (LEAK_KIND[i][2].test(s) && !(LEAK_KIND[i][3] && LEAK_KIND[i][3].test(s))) return 'k:' + LEAK_KIND[i][0];
    return t.memo && !LEAK_SKIP.test(s) ? 'shop:' + t.memo : '';
  }
  /* 달마다 한 번 나가던 돈이 올랐는지. 앞의 두 번이 같은 금액이거나 구독일 때만 본다(전기 · 통신비처럼 늘 달라지는 것은 뺀다). */
  function leakRises(all, end) {
    var by = {}, out = [];
    all.forEach(function (t) { if (t.memo && t.ts >= end - 110 * DAY) (by[t.memo] = by[t.memo] || []).push(t); });
    Object.keys(by).forEach(function (nm) {
      var l = by[nm].sort(function (a, b) { return a.ts - b.ts; }), n = l.length;
      if (n < 2 || n > 4 || l[n - 1].ts < end - 35 * DAY) return;
      for (var i = 1; i < n; i++) { var gap = (l[i].ts - l[i - 1].ts) / DAY; if (gap < 24 || gap > 38) return; }
      var a = l[n - 2].amount, b = l[n - 1].amount, same = n >= 3 && l[n - 3].amount === a;
      if (!(same || LEAK_SUB.test(leakText(l[n - 1]))) || b - a < 500 || b < a * 1.03 || b > a * 1.6) return;
      out.push({ k: 'rise:' + nm + ':' + b, name: nm, was: a, now: b, items: l });
    });
    return out;
  }
  function leaks() {
    var end = day0(Date.now()) + DAY, from = end - LEAK_DAYS * DAY, by = {}, before = {}, seen = 0, oldest = end;
    var all = live().filter(function (t) { return t.type !== 'in' && !t.x && t.amount > 0 && t.ts < end && (who === '전체' || t.who === who); });
    all.forEach(function (t) {
      if (t.ts < oldest) oldest = t.ts;
      if (t.ts >= from) seen++;
      if (t.ts < from - LEAK_DAYS * DAY) return;
      var k = leakKind(t); if (!k) return;
      if (t.ts < from) before[k] = (before[k] || 0) + t.amount;
      else { var o = by[k] = by[k] || { k: k, n: 0, sum: 0, items: [] }; o.n++; o.sum += t.amount; o.items.push(t); }
    });
    var kinds = [], shops = [], rows = leakRises(all, end), old = oldest <= from - (LEAK_DAYS - 3) * DAY;
    Object.keys(by).forEach(function (k) {
      var o = by[k]; o.was = old ? before[k] || 0 : null;
      if (k === 'fee' ? o.sum >= 500 : k === 'sub') rows.push(o);
      else if (k.indexOf('k:') === 0) { if (o.n >= 4 && o.sum >= 20000) kinds.push(o); }
      else if (k.indexOf('shop:') === 0 && o.n >= 5 && o.sum >= 30000 && o.sum / o.n <= 20000) shops.push(o);
    });
    var bySum = function (a, b) { return b.sum - a.sum; };
    rows = rows.concat(kinds.sort(bySum), shops.sort(bySum).slice(0, 2));
    return { seen: seen, rows: rows.filter(function (o) { return !leakOff(o.k); }), hid: rows.filter(function (o) { return leakOff(o.k); }).length };
  }
  /* 구독은 달마다 한 번 나가므로 열두 달로 셈한다. 한 해 치를 한 번에 낸 것은 불리지 않는다. */
  function leakSubYear(o) {
    var y = 0; o.items.forEach(function (t) { y += t.amount * (/연간|(^|[^0-9])(1|일)\s*년/.test(leakText(t)) ? 1 : 12); });
    return '한 해로 치면 약 ' + man(y) + '원';
  }
  function leakSay(o) {
    var yr = '한 해로 치면 약 ' + man(o.sum / LEAK_DAYS * 365) + '원', avg = o.sum / o.n;
    if (o.now) return ['🔺', '<b>' + esc(o.name) + '</b>' + iga(o.name) + ' ' + won(o.was) + '원에서 <b class="neg">' + won(o.now) + '원</b>으로 올랐습니다.<small>한 해에 ' + won((o.now - o.was) * 12) + '원 더 나갑니다.</small>'];
    if (o.k === 'fee') return ['🧾', '수수료 · 연체 · 과태료로 <b>' + won(o.sum) + '원</b>이 나갔습니다.<small>' + o.n + '건. 무엇 때문에 나갔는지 확인해 보세요.</small>'];
    if (o.k === 'sub') return ['🔁', '구독으로 보이는 돈이 <b>' + o.n + '건, ' + won(o.sum) + '원</b>입니다.<small>' + leakSubYear(o) + '. 요즘 쓰지 않는 것이 있는지 보세요.</small>'];
    var nm = o.k.slice(o.k.indexOf(':') + 1), ic = '🏷️';
    LEAK_KIND.forEach(function (x) { if (o.k === 'k:' + x[0]) ic = x[1]; });
    var d = o.was == null || !o.was ? 0 : o.sum - o.was;
    return [ic, '<b>' + esc(nm) + '</b>에 ' + o.n + '번, <b>' + won(o.sum) + '원</b>을 썼습니다.<small>한 번에 평균 ' + won(avg) + '원' + (Math.abs(d) >= 5000 ? ', 그 전 30일보다 ' + won(Math.abs(d)) + '원 ' + (d > 0 ? '많습니다' : '적습니다') : '') + '. ' + (o.n >= 5 ? '일주일에 한 번만 줄이면 한 해에 약 ' + man(avg * 52) + '원이 남습니다.' : yr + '입니다.') + '</small>'];
  }
  function leakCard() {
    if (!isNow(cur)) return '';
    var L = leaks(); if (L.seen < 10) return '';
    var h = '<div class="card" id="leaks"><h3>새는 돈 찾기<small>오늘까지 30일</small></h3>';
    if (!L.rows.length) h += '<p class="help">' + (L.hid ? '새로 살펴볼 돈이 없습니다.' : '눈에 띄게 새는 돈이 없습니다.') + '</p>';
    L.rows.forEach(function (o) { var y = leakSay(o); h += '<div class="ins"><span class="ico sm">' + y[0] + '</span><p>' + y[1] + '<span class="tbtn"><button class="btn" data-do="leak:' + esc(o.k) + '">내역 보기</button><button class="x" data-do="leakoff:' + esc(o.k) + '" aria-label="괜찮은 돈">✕</button></span></p></div>'; });
    if (L.rows.length) h += '<p class="help">이름과 분류를 보고 고른 것이라 틀릴 수 있습니다. 필요한 돈이면 ✕ 를 누르세요. 다시 묻지 않습니다.</p>';
    if (L.hid) h += '<div class="rowbtn mid"><button class="btn ghost" data-do="leakback">✕ 한 것 ' + L.hid + '가지 다시 보기</button></div>';
    return h + '</div>';
  }
  DO.leak = function (k) {
    var o = leaks().rows.filter(function (x) { return x.k === k; })[0]; if (!o) return;
    var l = o.items.slice().sort(function (a, b) { return b.ts - a.ts; }), h = '<h2>새는 돈 찾기<button data-act="close" aria-label="닫기">×</button></h2><div class="ins leaksay"><p>' + leakSay(o)[1] + '</p></div>';
    l.slice(0, 100).forEach(function (t) { h += '<button class="li" data-id="' + esc(t.id) + '"><span class="ico sm">' + catPicture(t.cat, 'out') + '</span><span class="lt">' + esc(t.memo || t.cat) + '<small>' + mdText(t.ts) + ' · ' + esc(t.cat) + ' · ' + esc(t.who) + '</small></span><b>' + won(t.amount) + '원</b></button>'; });
    openSheet(h + (l.length > 100 ? '<p class="help">최근 100건만 보입니다.</p>' : '') + '<div class="rowbtn"><button class="btn wide" data-act="close">닫기</button></div>');
  };
  DO.leakoff = function (k) {
    S.leakOff = (S.leakOff || []).concat([k]).slice(-60); save(); render();
    toast('다시 묻지 않습니다', '되돌리기', function () { S.leakOff = (S.leakOff || []).filter(function (x) { return x !== k; }); save(); render(); });
  };
  DO.leakback = function () { S.leakOff = []; save(); render(); };

  /* ---------- 정리할 것: 분류가 흐트러진 곳을 찾아 고칠 길을 준다 ----------
     가계부가 쓸모 있으려면 같은 가게는 같은 분류에, 「기타」는 적게 있어야 한다. 사용자가 스스로 찾기는 어려우므로 대신 찾아 준다.
     줄마다 고치는 단추 하나와 「그대로 두기(✕)」가 있다. ✕ 를 누른 것은 이 휴대폰에서 다시 묻지 않는다. */
  function tidyOff(k) { return (S.tidyOff || []).indexOf(k) >= 0; }
  function tidyNorm(nm) { return String(nm).replace(/[\s\/·.,&+_\-]/g, ''); }
  function tidyRows(list, total) {
    var rows = [], since = day0(Date.now()) - 90 * DAY;
    var x = function (k) { return '<button class="x" data-do="tidyoff:' + esc(k) + '" aria-label="그대로 두기">✕</button>'; };
    /* 1. 분류를 못 정한 것이 많다(이 달) */
    var etc = {}, etcN = 0, etcSum = 0;
    list.forEach(function (t) { if ((t.cat === '기타' || t.cat === '미분류') && !t.fix && t.amount > 0) { etc[t.cat] = (etc[t.cat] || 0) + 1; etcN++; etcSum += t.amount; } });
    if (etcN >= 3 && total > 0 && (etcSum / total >= 0.1 || etcN >= 8)) {
      var ek = (etc['미분류'] || 0) > (etc['기타'] || 0) ? '미분류' : '기타';
      rows.push({ ico: '🏷️', html: '분류를 못 정한 것(' + (etc['기타'] && etc['미분류'] ? '기타 · 미분류' : ek) + ')이 <b>' + etcN + '건, ' + won(etcSum) + '원</b>입니다.<small>이 달 지출의 ' + Math.max(1, Math.round(etcSum / total * 100)) + '%가 어디에 쓴 것인지 알 수 없습니다. 눌러서 하나씩 분류를 정해 주세요.</small>', btn: '<button class="btn" data-cat="' + esc(ek) + '">' + esc(ek) + ' 보기</button>' });
    }
    /* 2. 같은 가게가 여러 분류에 흩어져 있다(지난 90일, 네 건 이상, 열에 일곱은 한 분류) */
    var byShop = {}, mixed = [];
    live().forEach(function (t) {
      if (t.type === 'in' || t.x || t.fix || t.ts < since || !t.memo) return;
      var o = byShop[t.memo] = byShop[t.memo] || { n: 0, c: {} }; o.n++; o.c[t.cat] = (o.c[t.cat] || 0) + 1;
    });
    if (three()) byShop = {};   /* 같은 가게라도 생활비로 산 것과 용돈으로 산 것은 다르다 */
    Object.keys(byShop).forEach(function (nm) {
      var o = byShop[nm], ks = Object.keys(o.c).sort(function (a, b) { return o.c[b] - o.c[a]; });
      if (o.n < 4 || ks.length < 2 || o.c[ks[0]] / o.n < 0.7 || tidyOff('shop:' + nm) || !S.cats.out.some(function (c) { return c[0] === ks[0]; })) return;
      mixed.push({ name: nm, to: ks[0], n: o.n - o.c[ks[0]], say: ks.map(function (k) { return esc(k) + ' ' + o.c[k] + '건'; }).join(' · ') });
    });
    mixed.sort(function (a, b) { return b.n - a.n; }).slice(0, 2).forEach(function (m) {
      rows.push({ ico: '🔀', html: '<b>' + esc(m.name) + '</b>' + iga(m.name) + ' 여러 분류에 나뉘어 있습니다.<small>' + m.say + ' (지난 석 달)</small>', btn: '<button class="btn" data-do="tidyshop:' + esc(m.name) + '">' + m.n + '건을 ' + esc(m.to) + euro(m.to) + ' 맞추기</button>' + x('shop:' + m.name) });
    });
    /* 3. 이름이 거의 같은 분류가 둘 있다(뱅크샐러드의 「카페/간식」과 처음부터 있던 「카페·간식」). 많이 쓴 쪽으로 합치게 한다. */
    var use = {}, nOut = 0, first = {};
    live().forEach(function (t) { if (t.type !== 'in') { use[t.cat] = (use[t.cat] || 0) + 1; nOut++; } });
    S.cats.out.forEach(function (c) {
      var k = tidyNorm(c[0]), a = first[k], b = c[0];
      if (!a) { first[k] = b; return; }
      var from = (use[a] || 0) >= (use[b] || 0) ? b : a, to = from === a ? b : a;
      if (!(use[a] || use[b]) || tidyOff('twin:' + from) || rows.length >= 5) return;
      rows.push({ ico: '👥', html: '이름이 거의 같은 분류가 둘 있습니다.<small>' + esc(to) + ' ' + (use[to] || 0) + '건 · ' + esc(from) + ' ' + (use[from] || 0) + '건. 합쳐 두면 다음에 넣을 때도 한 분류로 들어갑니다.</small>', btn: '<button class="btn" data-do="tidytwin:' + esc(from) + '">' + esc(to) + euro(to) + ' 합치기</button>' + x('twin:' + from) });
    });
    /* 4. 한두 번만 쓴 분류가 여럿이다(내역이 예순 건은 쌓인 뒤에) */
    var rare = S.cats.out.filter(function (c) { return use[c[0]] >= 1 && use[c[0]] <= 2 && c[0] !== '기타' && c[0] !== '미분류' && !three(); }).map(function (c) { return c[0]; });
    if (nOut >= 60 && rare.length >= 3 && !tidyOff('rare:' + rare.length)) {
      rows.push({ ico: '🧺', html: '한두 번만 쓴 분류가 <b>' + rare.length + '개</b> 있습니다.<small>' + rare.slice(0, 4).map(esc).join(' · ') + (rare.length > 4 ? ' 밖에 ' + (rare.length - 4) + '개' : '') + '. 비슷한 분류에 합치면 한눈에 보기 쉽습니다. 합쳐 두면 다음에 넣을 때도 그대로 따릅니다.</small>', btn: '<button class="btn" data-do="tidycats">분류 고치러 가기</button>' + x('rare:' + rare.length) });
    }
    /* 5. 매달 나가는 것 같은데 「매달 나가는 돈」에 없는 것 */
    if (who === '전체') fixedHints(2).forEach(function (f) {
      rows.push({ ico: '🔁', html: '<b>' + esc(f.name) + ' ' + won(f.amount) + '원</b>이 ' + (f.months === 3 ? '석 달' : '두 달') + ' 내리 비슷한 날에 나갔습니다.<small>매달 나가는 돈이라면 한 해에 약 ' + man(f.amount * 12) + '원입니다. 넣어 두면 월말 예상에 미리 잡힙니다.</small>', btn: '<button class="btn" data-do="fixhintn:' + esc(f.name) + '">매달 나가는 돈에 넣기</button><button class="x" data-do="hintoff:' + esc(f.name) + '" aria-label="아님">✕</button>' });
    });
    return rows;
  }
  function tidy(list, total) {
    var rows = isNow(cur) ? tidyRows(list, total) : [];
    if (!rows.length) return '';
    return '<div class="card" id="tidy"><h3>정리할 것<small>더 정확하게 보려면</small></h3>' + rows.map(function (r) { return '<div class="ins"><span class="ico sm">' + r.ico + '</span><p>' + r.html + '<span class="tbtn">' + r.btn + '</span></p></div>'; }).join('') + '</div>';
  }
  DO.tidyoff = function (k) { S.tidyOff = (S.tidyOff || []).concat([k]).slice(-60); save(); render(); };
  DO.tidycats = function () { setTab('set'); DO.jump('cats'); };
  DO.tidytwin = function (from) {
    var to = '';
    S.cats.out.forEach(function (c) { if (!to && c[0] !== from && tidyNorm(c[0]) === tidyNorm(from)) to = c[0]; });
    if (!to || !S.cats.out.some(function (c) { return c[0] === from; })) return;
    var snap = JSON.stringify({ cats: S.cats.out, cb: S.catBudget, rules: S.rules, map: S.catMap, fixed: S.fixed }), ids = {};
    S.tx.forEach(function (t) { if (t.cat === from && t.type !== 'in') ids[t.id] = 1; });
    var n = renameCat('out', from, to);
    S.cats.out = S.cats.out.filter(function (c) { return c[0] !== from; });
    touchMeta(); save(); render(); syncSoon();
    toast('「' + from + '」' + eul(from) + ' 「' + to + '」에 합쳤습니다 (내역 ' + n + '건)', '되돌리기', function () {
      var o = JSON.parse(snap);
      S.cats.out = o.cats; S.catBudget = o.cb; S.rules = o.rules; S.catMap = o.map; S.fixed = o.fixed;
      S.tx.forEach(function (t) { if (ids[t.id]) { t.cat = from; touch(t); } });
      touchMeta(); save(); render(); syncSoon();
    });
  };
  DO.tidyshop = function (name) {
    var since = day0(Date.now()) - 90 * DAY, c = {}, hit = [];
    live().forEach(function (t) { if (t.type !== 'in' && !t.x && !t.fix && t.ts >= since && t.memo === name) { c[t.cat] = (c[t.cat] || 0) + 1; hit.push(t); } });
    var to = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; })[0], was = {}, n = 0, had = Object.prototype.hasOwnProperty.call(S.rules, name), rule0 = S.rules[name];
    if (!to) return;
    hit.forEach(function (t) { if (t.cat !== to) { was[t.id] = t.cat; t.cat = to; touch(t); n++; } });
    if (!n) return;
    S.rules[name] = ruleOf(to); touchMeta(); save(); render(); syncSoon();
    toast('「' + name + '」 ' + n + '건을 ' + to + euro(to) + ' 맞췄습니다', '되돌리기', function () {
      S.tx.forEach(function (t) { if (was[t.id]) { t.cat = was[t.id]; touch(t); } });
      if (had) S.rules[name] = rule0; else delete S.rules[name];
      touchMeta(); save(); render(); syncSoon();
    });
  };

  /* ---------- 화면: 분류 하나 자세히 ---------- */
  function viewCat() {
    var cat = detail.cat, isIn = S.cats.in.some(function (c) { return c[0] === cat; }) && !S.cats.out.some(function (c) { return c[0] === cat; });
    var all = inPeriod(cur), shown = inPeriod(cur, 0, true).filter(function (t) { return t.cat === cat; }).sort(function (a, b) { return catSort === 'amt' ? b.amount - a.amount : b.ts - a.ts; }), mine = function (t) { return t.cat === cat && (t.type === 'in') === isIn; };
    /* 「용돈」처럼 나간 돈과 들어온 돈 양쪽에 있는 이름이면, 합계는 한쪽만 세고 다른 쪽은 따로 적는다(예전에는 받은 용돈까지 쓴 돈으로 더했다). */
    if (!isIn && shown.length && !shown.some(function (t) { return t.type !== 'in'; }) && S.cats.in.some(function (c) { return c[0] === cat; })) isIn = true;
    var list = shown.filter(function (t) { return !t.x && mine(t); }), other = shown.filter(function (t) { return !t.x && !mine(t); }).reduce(function (a, t) { return a + t.amount; }, 0);
    var total = list.reduce(function (a, t) { return a + t.amount; }, 0), whole = sums(all), base = isIn ? whole.inn : whole.out, now = isNow(cur), r = range(cur);
    var h = '<button class="back" data-act="detailoff">‹ 돌아가기</button>' + whoChips();
    h += '<div class="card hero"><div class="chead"><span class="ico lg">' + catPicture(cat, isIn ? 'in' : 'out') + '</span><div><div class="lbl">' + (cur.m + 1) + '월 ' + esc(cat) + '</div><div class="big" style="margin:0">' + won(total) + '<small>원</small></div></div></div>';
    h += '<div class="cmp">' + list.length + '건' + (base > 0 && total > 0 ? ' · ' + (isIn ? '들어온 돈' : '전체 지출') + '의 <b>' + Math.round(total / base * 100) + '%</b>' : '') + (list.length ? ' · 한 번에 평균 ' + won(total / list.length) + '원' : '') + (other > 0 ? '<br>' + (isIn ? '같은 이름으로 나간 돈 ' : '같은 이름으로 들어온 돈 ') + won(other) + '원은 따로' : '') + '</div>';
    var prev = shift(cur, -1), pr = range(prev), pv = inPeriod(prev, now ? pr[0] + (Date.now() - r[0]) : pr[1]).filter(mine).reduce(function (a, t) { return a + t.amount; }, 0);
    if (pv > 0 || total > 0) { var df = total - pv; if (pv > 0 && df !== 0) h += '<div class="pill ' + ((df > 0) === isIn ? 'good' : 'neg') + '">' + prevName() + (now ? ' 이맘때' : '') + '보다 ' + won(Math.abs(df)) + '원 ' + (df > 0 ? '늘었음' : '줄었음') + '</div>'; else if (!pv) h += '<div class="pill">' + prevName() + (now ? ' 이맘때' : '') + '에는 없던 지출</div>'; }
    if (!isIn) {
      var b = S.catBudget[cat] || 0;
      if (b > 0) {
        var left = b - total, pct = Math.max(0, Math.min(100, total / b * 100));
        h += '<div class="bar' + (left < 0 ? ' over' : pct >= 80 ? ' warn' : '') + '"><i style="width:' + pct + '%"></i></div><div class="survive">' + (left >= 0 ? '이 분류 예산 ' + won(b) + '원 중 <b>' + won(left) + '원</b> 남음' : '이 분류 예산을 <b class="neg">' + won(-left) + '원</b> 넘김') + '</div>';
      }
      h += '<div class="setb"><div class="amount sm"><input id="cbAmt" inputmode="numeric" placeholder="이 분류의 한 달 예산" value="' + (b ? won(b) : '') + '"><span>원</span></div><button class="btn ghost" data-act="catbudget">' + (b ? '바꾸기' : '정하기') + '</button></div>';
    }
    h += '</div>';
    h += trend(cat, isIn).replace('여섯 달 흐름', '여섯 달 동안 ' + esc(cat));
    if (list.length) {
      var shop = {}, shopN = {}, byWho = {};
      list.forEach(function (t) { var k = t.memo || cat; shop[k] = (shop[k] || 0) + t.amount; shopN[k] = (shopN[k] || 0) + 1; byWho[t.who] = (byWho[t.who] || 0) + t.amount; });
      var sk = Object.keys(shop).sort(function (a, b) { return shop[b] - shop[a]; });
      if (sk.length > 1) {
        h += '<div class="card"><h3>어디서<small>' + sk.length + '곳</small></h3>';
        sk.slice(0, 8).forEach(function (k) { h += '<button class="li" data-shop="' + esc(k) + '"><span class="lt">' + esc(k) + '<small>' + shopN[k] + '번 · ' + Math.round(shop[k] / total * 100) + '%</small></span><b>' + won(shop[k]) + '원</b></button>'; });
        h += '</div>';
      }
      if (who === '전체' && Object.keys(byWho).length > 1) h += bars('누가', byWho, total);
    }
    if (shown.length) {
      h += '<div class="day"><span>내역 ' + shown.length + '건</span><span><button class="lnk' + (catSort === 'amt' ? '' : ' on') + '" data-do="catsort:ts">최근순</button> · <button class="lnk' + (catSort === 'amt' ? ' on' : '') + '" data-do="catsort:amt">큰 금액순</button></span></div>' +
        (catSort === 'amt' ? '<div class="grp">' + shown.map(function (t) { return txRow(t); }).join('') + '</div>' : groups(shown));
    } else h += '<div class="empty">이 달에는 ' + esc(cat) + ' 내역이 없습니다.</div>';
    return h;
  }

  /* ---------- 화면: 달력 ---------- */
  function viewCal() {
    var r = range(cur), n = Math.round((r[1] - r[0]) / DAY), list = inPeriod(cur, 0, true), s = sums(list), o = {}, inn = {}, t0 = day0(Date.now()), i;
    list.forEach(function (t) { if (t.x) return; var k = day0(t.ts); if (t.type === 'in') inn[k] = (inn[k] || 0) + t.amount; else o[k] = (o[k] || 0) + t.amount; });
    if (!calDay || calDay < r[0] || calDay >= r[1]) calDay = t0 >= r[0] && t0 < r[1] ? t0 : 0;
    var fx = {}, weeks = [];
    upcomingFixed().forEach(function (u) { (fx[u.ts] = fx[u.ts] || []).push(u); });
    var h = whoChips() + '<div class="card"><div class="csum"><div><span>나간 돈</span><b>' + won(s.out) + '원</b></div><div><span>들어온 돈</span><b class="in">' + won(s.inn) + '원</b></div><div><span>남은 돈</span><b class="' + (s.inn - s.out < 0 ? 'neg' : '') + '">' + won(s.inn - s.out) + '원</b></div></div><div class="cal">';
    DAYS.forEach(function (d, k) { h += '<div class="wd' + (k === 0 ? ' sun' : k === 6 ? ' sat' : '') + '">' + d + '</div>'; });
    var first = new Date(r[0] + DAY / 2).getDay();
    for (i = 0; i < first; i++) h += '<div></div>';
    for (i = 0; i < n; i++) {
      var d = new Date(r[0] + i * DAY + DAY / 2), k = day0(d.getTime()), wd = d.getDay();
      var wi = Math.floor((first + i) / 7);
      if (!weeks[wi]) weeks[wi] = { a: k, b: k, v: 0 };
      weeks[wi].b = k; weeks[wi].v += o[k] || 0;
      h += '<button class="cd' + (wd === 0 ? ' sun' : wd === 6 ? ' sat' : '') + (k === t0 ? ' today' : '') + (k === calDay ? ' on' : '') + (k > t0 ? ' fut' : '') + '" data-cday="' + k + '"><span class="n">' + d.getDate() + '</span>' +
        (o[k] ? '<span class="o"><span class="m">-</span>' + man(o[k]) + '</span>' : '') + (inn[k] ? '<span class="i">+' + man(inn[k]) + '</span>' : '') + (fx[k] ? '<span class="f">고정 ' + fx[k].length + '</span>' : '') + '</button>';
    }
    h += '</div></div>';
    var tail = '', wmax = weeks.reduce(function (a, w) { return Math.max(a, w ? w.v : 0); }, 0);
    if (wmax > 0) {
      tail = '<div class="card"><h3>주마다 쓴 돈</h3>';
      weeks.forEach(function (w) { if (!w) return; var a = new Date(w.a), b = new Date(w.b); tail += '<div class="stat"><div class="hd"><span>' + (a.getMonth() + 1) + '/' + a.getDate() + ' ~ ' + (b.getMonth() + 1) + '/' + b.getDate() + (t0 >= w.a && t0 <= w.b ? ' · 이번 주' : '') + '</span><span>' + won(w.v) + '원</span></div><div class="bar"><i style="width:' + (w.v / wmax * 100) + '%"></i></div></div>'; });
      tail += '</div>';
    }
    if (!calDay) return h + '<div class="empty">날짜를 누르면 그날 내역이 나옵니다.</div>' + tail;
    var dl = list.filter(function (t) { return day0(t.ts) === calDay; }).sort(function (a, b) { return b.ts - a.ts; }), cd = new Date(calDay), dh = '';
    if (fx[calDay]) dh = '<div class="day"><span>' + (cd.getMonth() + 1) + '월 ' + cd.getDate() + '일에 들어갈 고정 내역</span><span></span></div><div class="grp">' + fx[calDay].map(function (u) { return '<button class="tx xcl" data-do="fixedit:' + u.i + '"><div class="ico">' + catPicture(u.f.cat, u.f.type || 'out') + '</div><div class="mid"><div class="name">' + esc(u.f.name) + '<span class="tag fix">고정</span></div><div class="meta">' + esc(u.f.who) + ' · ' + esc(u.f.method) + ' · 그날 저절로 들어갑니다</div></div><div class="amt ' + (u.f.type === 'in' ? 'in' : 'out') + '">' + (u.f.type === 'in' ? '+' : '') + won(u.f.amount) + '원</div></button>'; }).join('') + '</div>';
    if (!dl.length) return h + dh + '<div class="empty">' + (cd.getMonth() + 1) + '월 ' + cd.getDate() + '일에는 적힌 내역이 없습니다.<br>아래 ＋ 단추를 누르면 이 날짜로 적습니다.</div>' + tail;
    return h + dh + groups(dl) + tail;
  }

  function modeSeg() { return '<div class="seg mode"><button class="' + (statsMode === 'm' ? 'on' : '') + '" data-do="smode:m">한 달</button><button class="' + (statsMode === 'y' ? 'on' : '') + '" data-do="smode:y">한 해</button></div>'; }
  DO.smode = function (v) { statsMode = v; render(); $('view').scrollTop = 0; };
  function viewYear() {
    var h = modeSeg() + whoChips(), ms = [], tot = { out: 0, inn: 0 }, byCat = {}, byWho = {}, mx = 0, nowC = periodOf(new Date()), used = 0, best = -1;
    for (var m = 0; m < 12; m++) {
      var l = inPeriod({ y: cur.y, m: m }), sm = sums(l);
      ms.push(sm); tot.out += sm.out; tot.inn += sm.inn; mx = Math.max(mx, sm.out, sm.inn);
      if (sm.out > 0 || sm.inn > 0) used++;
      if (sm.out > 0 && (best < 0 || sm.out > ms[best].out)) best = m;
      l.forEach(function (t) { if (t.type === 'in') return; byCat[t.cat] = (byCat[t.cat] || 0) + t.amount; byWho[t.who] = (byWho[t.who] || 0) + t.amount; });
    }
    h += '<div class="card hero"><div class="lbl">' + cur.y + '년 지출</div><div class="big' + (String(Math.round(tot.out)).length > 8 ? ' sm' : '') + '">' + won(tot.out) + '<small>원</small></div><div class="row3"><div><span>들어온 돈</span><b class="in">' + won(tot.inn) + '원</b></div><div><span>남은 돈</span><b class="' + (tot.inn - tot.out < 0 ? 'neg' : '') + '">' + won(tot.inn - tot.out) + '원</b></div><div><span>한 달 평균</span><b>' + won(used ? tot.out / used : 0) + '원</b></div></div>' +
      (best >= 0 ? '<div class="cmp">가장 많이 쓴 달: <b>' + (best + 1) + '월 ' + won(ms[best].out) + '원</b>' + (tot.inn > 0 && tot.inn > tot.out ? ' · 들어온 돈의 <b>' + Math.round((tot.inn - tot.out) / tot.inn * 100) + '%</b>를 남김' : '') + '</div>' : '') + '</div>';
    if (mx <= 0) {
      /* 새해 첫날에는 볼 것이 없다. 내역이 있는 가장 가까운 지난해로 가는 단추를 둔다. */
      var past = live().reduce(function (a, t) { var y = periodOf(new Date(t.ts)).y; return y < cur.y && y > a ? y : a; }, 0);
      return h + '<div class="empty">' + cur.y + '년에는 적힌 내역이 없습니다.' + (past ? '<div class="rowbtn mid"><button class="btn" data-do="goyear:' + past + '">' + past + '년 보기</button></div>' : '') + '</div>';
    }
    var ybars = function (title, key, cls) {
      var top = ms.reduce(function (a, sm) { return Math.max(a, sm[key]); }, 0);
      if (top <= 0) return '';
      return '<div class="card"><h3>' + title + '<small>만 원 · 눌러서 그 달로</small></h3><div class="ybars ' + cls + '">' + ms.map(function (sm, m) {
        return '<button class="' + (m === nowC.m && cur.y === nowC.y ? 'now' : '') + '" data-do="gomonth:' + m + '"><span class="tv">' + (sm[key] > 0 ? manNum(sm[key]) : '') + '</span><i style="height:' + (sm[key] > 0 ? Math.max(3, sm[key] / top * 96) : 0) + 'px"></i><span class="tm">' + (m + 1) + '</span></button>';
      }).join('') + '</div></div>';
    };
    h += ybars('달마다 쓴 돈', 'out', '') + ybars('달마다 들어온 돈', 'inn', 'inc');
    h += bars('한 해 동안 어디에 썼나', byCat, tot.out);
    if (who === '전체') h += bars('누가 썼나', byWho, tot.out);
    return h;
  }
  function summaryText() {
    var all = inPeriod(cur), s = sums(all), by = {}, lines = [periodLabel(cur) + ' 가계부' + (who === '전체' ? '' : ' (' + who + ')'), '', '나간 돈 ' + won(s.out) + '원', '들어온 돈 ' + won(s.inn) + '원', '남은 돈 ' + won(s.inn - s.out) + '원'];
    if (S.budget > 0 && who === '전체') lines.push('예산 ' + won(S.budget) + '원 중 ' + Math.round(s.out / S.budget * 100) + '% 사용');
    all.forEach(function (t) { if (t.type !== 'in') by[t.cat] = (by[t.cat] || 0) + t.amount; });
    var keys = Object.keys(by).filter(function (k) { return by[k] > 0; }).sort(function (a, b) { return by[b] - by[a]; });
    if (keys.length) { lines.push('', '분류마다'); keys.slice(0, 8).forEach(function (k) { lines.push('· ' + k + ' ' + won(by[k]) + '원 (' + Math.round(by[k] / s.out * 100) + '%)'); }); }
    if (who === '전체') { lines.push('', '누가'); S.people.forEach(function (p) { var v = 0; all.forEach(function (t) { if (t.type !== 'in' && t.who === p) v += t.amount; }); lines.push('· ' + p + ' ' + won(v) + '원'); }); }
    return lines.join('\n');
  }
  ACT.sharesum = function () { share(periodLabel(cur) + ' 가계부', summaryText()); };
  function viewStats() {
    if (statsMode === 'y') return viewYear();
    var all = inPeriod(cur), list = all.filter(function (t) { return t.type !== 'in'; }), s = sums(all), total = s.out, r = range(cur);
    var h = modeSeg() + whoChips();
    var days = Math.round((Math.min(r[1], isNow(cur) ? day0(Date.now()) + DAY : r[1]) - r[0]) / DAY) || 1;
    var big = list.slice().sort(function (a, b) { return b.amount - a.amount; })[0];
    h += '<div class="card hero"><div class="lbl">' + esc(periodLabel(cur)) + ' 지출</div><div class="big">' + won(total) + '<small>원</small></div><div class="row3"><div><span>하루 평균</span><b>' + won(total / days) + '원</b></div><div><span>들어온 돈</span><b class="in">' + won(s.inn) + '원</b></div><div><span>남은 돈</span><b class="' + (s.inn - total < 0 ? 'neg' : '') + '">' + won(s.inn - total) + '원</b></div></div>' +
      (big && big.amount > 0 ? '<div class="cmp">가장 크게 쓴 것: <b>' + esc(big.memo || big.cat) + ' ' + won(big.amount) + '원</b></div>' : '') +
      (s.inn > 0 ? '<div class="pill ' + (s.inn - total >= 0 ? 'good' : 'neg') + '">' + (s.inn - total >= 0 ? (isNow(cur) ? '지금까지 ' : '') + '들어온 돈의 ' + Math.round((s.inn - total) / s.inn * 100) + '%를 남겼습니다' : (isNow(cur) ? '지금까지 ' : '') + '들어온 돈보다 ' + won(total - s.inn) + '원 더 썼습니다') + '</div>' : '') + '</div>';
    if (total <= 0) return h + '<div class="empty">이 달에는 지출이 없습니다.</div>' + leakCard() + trend();
    var byCat = {}, byWho = {}, byM = {}, byShop = {}, byDay = {};
    list.forEach(function (t) {
      byCat[t.cat] = (byCat[t.cat] || 0) + t.amount; byWho[t.who] = (byWho[t.who] || 0) + t.amount; byM[t.method] = (byM[t.method] || 0) + t.amount;
      if (t.memo) byShop[t.memo] = (byShop[t.memo] || 0) + t.amount;
      var k = day0(t.ts); byDay[k] = (byDay[k] || 0) + t.amount;
    });
    h += insights(list, total, r, days) + leakCard();
    var prevCat = {};
    inPeriod(shift(cur, -1)).forEach(function (t) { if (t.type !== 'in') prevCat[t.cat] = (prevCat[t.cat] || 0) + t.amount; });
    var keys = Object.keys(byCat).filter(function (k) { return byCat[k] > 0; }).sort(function (a, b) { return byCat[b] - byCat[a]; });
    var items = keys.slice(0, 7).map(function (k, i) { return { k: k, v: byCat[k], c: PALETTE[i] }; });
    var rest = keys.slice(7).reduce(function (a, k) { return a + byCat[k]; }, 0);
    if (rest > 0) items.push({ k: '', v: rest, c: '#9aa7a0' });
    h += '<div class="card"><h3>어디에 썼나</h3><div class="dwrap">' + donut(items, total) + '</div>';
    h += catRows(list, total).html + '<p class="help">분류를 누르면 그 분류만 자세히 봅니다. 거기서 분류마다 예산도 정할 수 있습니다.</p></div>';
    h += tidy(list, total);

    var n = Math.round((r[1] - r[0]) / DAY), mx = 0, i;
    for (i = 0; i < n; i++) mx = Math.max(mx, byDay[day0(r[0] + i * DAY + DAY / 2)] || 0);
    if (mx > 0) {
      var W = 300, bw = W / n, t0 = day0(Date.now()), sv = '<svg viewBox="0 0 ' + W + ' 96" class="dbars" preserveAspectRatio="none">';
      for (i = 0; i < n; i++) { var dk = day0(r[0] + i * DAY + DAY / 2), v = byDay[dk] || 0, bh = v > 0 ? Math.max(2, v / mx * 80) : 0; sv += '<rect x="' + (i * bw + bw * 0.15) + '" y="' + (84 - bh) + '" width="' + bw * 0.7 + '" height="' + bh + '" rx="1.5" fill="' + (dk === t0 ? 'var(--goldd)' : 'var(--green2)') + '"/>'; }
      sv += '<line x1="0" y1="84.5" x2="' + W + '" y2="84.5" stroke="var(--line)"/></svg>';
      var a = new Date(r[0]), b = new Date(r[1] - DAY);
      h += '<div class="card"><h3>날마다 쓴 돈</h3>' + sv + '<div class="axis"><span>' + (a.getMonth() + 1) + '/' + a.getDate() + '</span><span>가장 많이 쓴 날 ' + won(mx) + '원</span><span>' + (b.getMonth() + 1) + '/' + b.getDate() + '</span></div></div>';
    }
    var wdSum = [0, 0, 0, 0, 0, 0, 0], wdN = [0, 0, 0, 0, 0, 0, 0], wmx = 0, wi, daily = {}, lumps = 0;
    list.forEach(function (t) { if (isLump(t)) lumps++; else { var k = day0(t.ts); daily[k] = (daily[k] || 0) + t.amount; } });
    for (wi = 0; wi < days; wi++) { var wk = r[0] + wi * DAY + DAY / 2, wd = new Date(wk).getDay(); wdN[wd]++; wdSum[wd] += daily[day0(wk)] || 0; }
    for (wi = 0; wi < 7; wi++) wmx = Math.max(wmx, wdN[wi] ? wdSum[wi] / wdN[wi] : 0);
    if (days >= 7 && wmx > 0) {
      h += '<div class="card"><h3>요일마다<small>하루 평균</small></h3><div class="trend wd">';
      [1, 2, 3, 4, 5, 6, 0].forEach(function (d) { var v = wdN[d] ? wdSum[d] / wdN[d] : 0; h += '<div class="tcol' + (v === wmx ? ' now' : '') + '"><span class="tv">' + (v > 0 ? man(v) : '') + '</span><i style="height:' + Math.max(v > 0 ? 3 : 0, v / wmx * 80) + 'px"></i><span class="tm">' + DAYS[d] + '</span></div>'; });
      h += '</div>' + (lumps ? '<p class="help">10만 원이 넘는 큰돈과 고정비 ' + lumps + '건은 빼고 셈합니다.</p>' : '') + '</div>';
    }
    var top5 = list.filter(function (t) { return t.amount > 0; }).sort(function (a, b) { return b.amount - a.amount; }).slice(0, 5);
    if (top5.length >= 3) {
      h += '<div class="card"><h3>크게 쓴 것<small>눌러서 고치기</small></h3>';
      top5.forEach(function (t) { var d = new Date(t.ts); h += '<button class="li" data-id="' + esc(t.id) + '"><span class="ico sm">' + catPicture(t.cat, t.type || 'out') + '</span><span class="lt">' + esc(t.memo || t.cat) + '<small>' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 · ' + esc(t.cat) + ' · ' + esc(t.who) + '</small></span><b>' + won(t.amount) + '원</b></button>'; });
      h += '</div>';
    }
    var nowM = isNow(cur), pr = range(shift(cur, -1)), pc = {}, pTot = 0;
    inPeriod(shift(cur, -1), nowM ? pr[0] + (Date.now() - r[0]) : pr[1]).forEach(function (t) { if (t.type !== 'in') { pc[t.cat] = (pc[t.cat] || 0) + t.amount; pTot += t.amount; } });
    if (pTot > 0) {
      var ck = Object.keys(byCat).concat(Object.keys(pc)).filter(function (k, i, a) { return a.indexOf(k) === i; }).sort(function (a, b) { return Math.max(byCat[b] || 0, pc[b] || 0) - Math.max(byCat[a] || 0, pc[a] || 0); }).slice(0, 6);
      h += '<div class="card"><h3>' + prevName() + '과 견주기<small>' + (nowM ? '지난달 이맘때까지' : prevName() + ' 전체') + '</small></h3><div class="vs head"><span></span><span>' + prevName() + '</span><span>' + (nowM ? '이번 달' : (cur.m + 1) + '월') + '</span><span>차이</span></div>';
      ck.forEach(function (k) { var a = pc[k] || 0, b = byCat[k] || 0, d = b - a; h += '<button class="vs" data-cat="' + esc(k) + '"><span><span class="em">' + catPicture(k, 'out') + ' </span>' + esc(k).replace('(', '<wbr>(') + '</span><span>' + man(a) + '</span><span><b>' + man(b) + '</b></span><span class="' + (d > 0 ? 'neg' : d < 0 ? 'good' : '') + '">' + (d > 0 ? '▲' : d < 0 ? '▼' : '') + man(Math.abs(d)) + '</span></button>'; });
      var dt = total - pTot;
      h += '<div class="vs foot"><span>모두</span><span>' + man(pTot) + '</span><span><b>' + man(total) + '</b></span><span class="' + (dt > 0 ? 'neg' : dt < 0 ? 'good' : '') + '">' + (dt > 0 ? '▲' : dt < 0 ? '▼' : '') + man(Math.abs(dt)) + '</span></div></div>';
    }
    h += trend();
    if (who === '전체') h += bars('누가 썼나', byWho, total);
    h += bars('무엇으로 냈나', byM, total);
    var byCard = {}, cardTot = 0;
    list.forEach(function (t) { if (t.card && t.method !== '현금') { byCard[t.card] = (byCard[t.card] || 0) + t.amount; cardTot += t.amount; } });
    if (Object.keys(byCard).length >= 2) h += bars('카드 · 계좌마다', byCard, cardTot);
    var shops = Object.keys(byShop).sort(function (a, b) { return byShop[b] - byShop[a]; }).slice(0, 5), top = {};
    shops.forEach(function (k) { top[k] = byShop[k]; });
    if (shops.length) { h += '<div class="card"><h3>많이 쓴 곳</h3>'; shops.forEach(function (k) { h += '<button class="li" data-shop="' + esc(k) + '"><span class="lt">' + esc(k) + '</span><b>' + won(byShop[k]) + '원</b></button>'; }); h += '</div>'; }
    return h + '<div class="rowbtn mid"><button class="btn ghost" data-act="sharesum">이 달 요약을 글로 보내기</button></div>';
  }

  /* ---------- 화면: 설정 ---------- */
  function ago(ts) {
    var m = Math.round((Date.now() - ts) / 60000);
    if (m < 1) return '방금'; if (m < 60) return m + '분 전'; if (m < 1440) return Math.round(m / 60) + '시간 전';
    return Math.round(m / 1440) + '일 전';
  }
  function viewShare() {
    var h = '<div class="card" id="sec-share"><h3>둘이 같이 보기 (공유)</h3>';
    if (!window.Sync.ready()) return h + '<p class="help">아직 준비 중입니다.</p></div>';
    if (shared()) {
      var w = waiting();
      return h + '<div class="kv"><span>계정</span><span class="ell">' + esc(S.sync.email) + '</span></div><div class="kv"><span>상태</span><span class="' + (syncErr ? 'no">문제 있음' : 'ok">켜짐') + '</span></div>' +
        '<p class="help">' + esc(syncMsg || (S.lastSyncAt ? '마지막으로 맞춘 때 ' + ago(S.lastSyncAt) : '앱을 열 때와 내역을 적을 때 저절로 맞춥니다.')) + (w ? ' · 아직 못 올린 것 ' + w + '건' : '') + '</p>' +
        '<div class="rowbtn"><button class="btn" data-act="syncnow">지금 맞추기</button><button class="btn ghost" data-act="logout">로그아웃</button>' + (WEB ? '<button class="btn danger" data-do="webwipe">로그아웃하고 이 기기에서 지우기</button>' : '') + '</div></div>';
    }
    return h + '<p class="help">두 휴대폰에서 <b>같은 이메일과 비밀번호</b>로 들어오면 내역을 함께 봅니다. 한 사람이 먼저 [처음 만들기]를 하고, 다른 사람은 [로그인]을 누릅니다.</p>' +
      '<label class="f">이메일</label><input class="t" id="sEmail" type="email" autocomplete="off" placeholder="예: uri@example.com">' +
      '<label class="f">비밀번호 (6자 이상)</label><div class="pw"><input class="t" id="sPw" type="password"><button data-act="showpw">보기</button></div>' +
      '<div class="rowbtn"><button class="btn" data-act="login">로그인</button><button class="btn ghost" data-act="signup">처음 만들기</button><button class="btn ghost" data-act="resetpw">비밀번호를 잊었어요</button></div></div>';
  }
  function viewSet() {
    var h = '<div class="chips scroll jump">' + [['share', '공유'], ['me', '사람'], ['budget', '예산'], ['allow', '용돈'], ['fixed', '고정'], ['cats', '분류'], ['import', '넣기'], ['noti', '알림'], ['look', '화면'], ['keep', '보관'], ['help', '도움말']].map(function (x) { return '<button class="chip" data-do="jump:' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' + viewShare();
    h += '<div class="card" id="sec-me"><h3>이 휴대폰을 쓰는 사람</h3><div class="chips">' + S.people.map(function (p) { return '<button class="chip' + (S.me === p ? ' on' : '') + '" data-me="' + esc(p) + '">' + esc(p) + '</button>'; }).join('') + '</div>' +
      '<p class="help">이 휴대폰에서 적거나 자동으로 들어온 내역은 이 사람이 쓴 것으로 적힙니다.</p>' +
      '<label class="f">두 사람 이름 바꾸기</label><div class="row2"><input class="t" id="p0" maxlength="8" value="' + esc(S.people[0]) + '"><input class="t" id="p1" maxlength="8" value="' + esc(S.people[1]) + '"></div>' +
      '<div class="rowbtn"><button class="btn ghost" data-act="names">이름 저장</button></div></div>';

    h += '<div class="card" id="sec-budget"><h3>한 달 생존 자금 (예산)</h3><div class="amount sm"><input id="budget" inputmode="numeric" placeholder="예: 2,000,000" value="' + (S.budget ? won(S.budget) : '') + '"><span>원</span></div>' +
      '<label class="f">한 달이 시작되는 날 (월급날에 맞추려면 바꿉니다)</label><div class="amount sm"><span>매달</span><input id="startDay" inputmode="numeric" maxlength="2" value="' + (S.startDay || 1) + '"><span>일</span></div>' +
      '<p class="help">예산을 적어 두면 첫 화면에 남은 돈과 하루에 쓸 수 있는 돈이 나옵니다. 시작하는 날은 1~28 사이로 적습니다.</p><div class="rowbtn"><button class="btn ghost" data-act="budget">저장</button><button class="btn ghost" data-act="budgets">분류마다 예산 정하기' + (Object.keys(S.catBudget).length ? ' (' + Object.keys(S.catBudget).length + ')' : '') + '</button></div></div>';

    h += alRuleCard();
    h += '<div class="card" id="sec-fixed"><h3>매달 오가는 돈 (고정 지출 · 수입)</h3>';
    if (!S.fixed.length) h += '<p class="help">월세, 보험, 통신비처럼 매달 같은 날 나가는 돈이나 월급처럼 들어오는 돈을 적어 두면 그날 저절로 내역에 들어갑니다.</p>';
    S.fixed.forEach(function (f, i) { h += '<button class="li' + (f.off ? ' dim' : '') + '" data-do="fixedit:' + i + '"><span class="ico sm">' + catPicture(f.cat, f.type || 'out') + '</span><span class="lt">' + esc(f.name) + (f.off ? ' (멈춤)' : '') + '<small>매달 ' + f.day + '일 · ' + esc(f.who) + ' · ' + esc(f.method) + '</small></span><b class="' + (f.type === 'in' ? 'in' : '') + '">' + (f.type === 'in' ? '+' : '') + won(f.amount) + '원</b><span class="go">›</span></button>'; });
    if (S.fixed.length) { var fo2 = 0, fi2 = 0; S.fixed.forEach(function (f) { if (f.off) return; if (f.type === 'in') fi2 += f.amount; else fo2 += f.amount; }); h += '<p class="help">매달 나가는 돈 <b>' + won(fo2) + '원</b>' + (fi2 ? ' · 들어오는 돈 <b>' + won(fi2) + '원</b>' : '') + ' · 눌러서 고칩니다.</p>'; }
    var hints = fixedHints();
    if (hints.length) h += '<label class="f">매달 나가는 것 같은 지출 (달마다 비슷한 날, 비슷한 금액)</label><div class="chips">' + hints.map(function (x, i) { return '<span class="chip ed"><span data-do="fixhint:' + i + '">' + esc(x.name) + ' ' + won(x.amount) + '원 ＋</span><button data-do="hintoff:' + esc(x.name) + '" aria-label="숨기기">✕</button></span>'; }).join('') + '</div>';
    h += '<div class="rowbtn"><button class="btn ghost" data-act="fixadd">＋ 더하기</button></div></div>';

    h += mapCard();
    h += '<div class="card" id="sec-cats"><h3>분류 고치기</h3><label class="f">나간 돈</label><div class="chips">' + S.cats.out.map(function (c, i) { return '<button class="chip" data-do="catedit:out:' + i + '">' + catPicture(c[0], 'out', c[1]) + ' ' + esc(c[0]) + '</button>'; }).join('') + '</div>' +
      '<label class="f">들어온 돈</label><div class="chips">' + S.cats.in.map(function (c, i) { return '<button class="chip" data-do="catedit:in:' + i + '">' + catPicture(c[0], 'in', c[1]) + ' ' + esc(c[0]) + '</button>'; }).join('') + '</div>' +
      (catMapList().length && !three() ? '<label class="f">합쳐 둔 분류 (넣을 때 이렇게 바꿉니다)</label><div class="chips" id="catMaps">' + catMapList().map(function (m) { return '<span class="chip ed"><span>' + esc(m.from) + ' → ' + esc(m.to) + '</span><button data-do="mapoff:' + esc(m.key) + '" aria-label="그만두기">✕</button></span>'; }).join('') + '</div>' : '') +
      '<label class="f">새 분류 더하기</label><div class="row2"><input class="t" id="cIcon" maxlength="4" placeholder="그림" style="flex:0 0 38%"><input class="t" id="cName" maxlength="10" placeholder="이름"></div>' +
      '<div class="rowbtn"><button class="btn ghost" data-act="catadd-out">나간 돈에 더하기</button><button class="btn ghost" data-act="catadd-in">들어온 돈에 더하기</button><button class="btn ghost" data-act="catreset">처음대로</button></div>' +
      '<p class="help">분류를 누르면 이름과 그림을 바꾸거나, 차례를 옮기거나, 다른 분류와 합치거나, 지울 수 있습니다.</p></div>';

    h += '<div class="card" id="sec-import"><h3>한꺼번에 넣기</h3><p class="help"><b>캡처한 그림</b> 카드 · 은행 · 뱅크샐러드 앱의 내역 목록을 캡처해 올리면 가게 · 금액 · 날짜를 읽습니다. 길게 이어 찍은 한 장이 가장 정확합니다.<br><b>엑셀 · CSV 파일</b> 뱅크샐러드 「엑셀 내보내기」 파일이나 카드사 · 은행에서 내려받은 표를 읽습니다. 글자를 읽는 것이 아니라서 그림보다 정확합니다.</p>' +
      '<p class="help">넣기 전에 목록을 보여 주므로 고치거나 뺄 수 있고, 같은 날 같은 금액이 이미 있으면 빼 둡니다. 그림과 파일은 이 휴대폰 안에서만 읽습니다. 갤러리나 파일 앱에서 [공유] → 「영등포에서 살아남기」를 눌러도 됩니다.</p>' +
      '<div class="rowbtn">' + (WEB ? '' : '<button class="btn" data-act="pickshots">캡처한 그림 고르기</button>') + '<button class="btn ghost" data-act="pickfile">엑셀 · CSV 파일 고르기</button></div>' +
      '<div class="rowbtn"><button class="btn ghost" data-act="dups">겹친 내역 찾기</button></div>';
    /* 캡처에서 고쳐 준 이름: 다음부터 같은 글이 읽히면 저절로 바꾼다 */
    var nk = Object.keys(S.fixes).filter(function (k) { return S.fixes[k]; });
    if (nk.length) {
      h += '<label class="f">캡처에서 고쳐 읽는 이름 (' + nk.length + ')</label><p class="help">캡처에서 틀리게 읽힌 이름을 고쳐 주신 것입니다. 다음부터 같은 글이 읽히면 저절로 바꿉니다.</p>';
      nk.slice(-30).reverse().forEach(function (k) { h += '<div class="li"><span class="lt">' + esc(S.fixes[k]) + '<small>읽힌 글: ' + esc(k) + '</small></span><button data-namefixdel="' + esc(k) + '" aria-label="지우기">✕</button></div>'; });
    }
    h += '</div>';

    h += remindCard();
    h += '<div class="card" id="sec-auto"><h3>결제 알림 자동 저장</h3>';
    if (N && N.hasListener()) {
      var on = N.listenerEnabled();
      h += '<div class="kv"><span>지금 상태</span><span class="' + (on ? 'ok">켜짐' : 'no">꺼짐') + '</span></div><div class="rowbtn"><button class="btn" data-act="listen">알림 접근 허용 열기</button><button class="btn ghost" data-act="appinfo">앱 정보 열기</button></div>';
    } else if (N) {
      h += '<p class="help">자동화 앱(MacroDroid)이 결제 알림을 넘겨 주면 여기서 내역으로 적습니다. 돈과 상관없는 알림은 받자마자 버립니다.</p>' +
        '<div class="kv"><span>마지막으로 받은 때</span><span class="' + (S.log.length ? 'ok">' + esc(ago(S.log[0].time)) : 'no">아직 없음') + '</span></div>' +
        '<p class="help">MacroDroid 무료판은 기간이 끝나면 멈춥니다. MacroDroid 첫 화면의 [기간 연장]을 가끔 눌러 주세요.</p>';
    } else h += '<p class="help">' + (WEB ? '결제 알림 자동 저장은 휴대폰에 깐 앱에서만 됩니다. 휴대폰에서 적힌 내역은 공유로 여기에도 나옵니다.' : '지금은 미리보기 화면이라 자동 저장이 되지 않습니다.') + '</p>';
    if (N) h += '<label class="f">알림이 오면</label><div class="chips"><button class="chip' + (S.askAll ? '' : ' on') + '" data-do="askall:0">확실한 결제는 바로 적기</button><button class="chip' + (S.askAll ? ' on' : '') + '" data-do="askall:1">모두 확인하고 적기</button></div>';
    if (S.pending.length) h += '<div class="rowbtn"><button class="btn ghost" data-act="pending">확인할 알림 ' + S.pending.length + '건 보기</button></div>';
    var rk = Object.keys(S.rules);
    if (rk.length) {
      h += '<label class="f">가게별로 기억한 분류 (' + rk.length + ')</label>';
      rk.slice(0, 30).forEach(function (k) { h += '<div class="li"><span class="lt">' + esc(k) + '<small>' + catPicture(S.rules[k], 'out') + ' ' + esc(S.rules[k]) + '</small></span><button data-ruledel="' + esc(k) + '" aria-label="지우기">✕</button></div>'; });
    }
    h += '<label class="f">알림 글 시험해 보기</label><textarea class="t" id="probe" placeholder="카드사 문자나 알림 글을 붙여 넣어 보세요"></textarea><div class="rowbtn"><button class="btn ghost" data-act="probe">어떻게 읽는지 보기</button></div><div id="probeOut"></div>';
    h += '<label class="f">최근에 받은 돈 관련 알림 (' + S.log.length + ')</label>';
    if (!S.log.length) h += '<p class="help">아직 받은 알림이 없습니다.</p>';
    else h += S.log.slice(0, 3).map(function (l) { return '<div class="raw" style="margin-bottom:6px">' + esc(l.pkg) + ' · ' + esc(ago(l.time)) + '\n' + esc(l.title) + '\n' + esc(l.text) + '</div>'; }).join('') +
      '<p class="help">잘못 적히는 알림이 있으면 이 글을 보내 주세요. 그 모양에 맞게 고칩니다.</p><div class="rowbtn"><button class="btn ghost" data-act="sharelog">알림 원문 보내기</button><button class="btn ghost" data-act="clearlog">원문 지우기</button></div>';
    h += '</div>';

    h += '<div class="card" id="sec-look"><h3>화면</h3><label class="f">밝기</label><div class="chips">' + [['auto', '휴대폰 설정대로'], ['light', '밝게'], ['dark', '어둡게']].map(function (o) { return '<button class="chip' + (S.theme === o[0] ? ' on' : '') + '" data-theme-v="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      '<label class="f">글자 크기</label><div class="chips">' + ['보통', '크게', '아주 크게'].map(function (x, i) { return '<button class="chip' + (fontLevel() === i ? ' on' : '') + '" data-do="font:' + i + '">' + x + '</button>'; }).join('') + '</div>' +
      '<label class="f">강조색</label><div class="chips">' + Object.keys(ACCENTS).map(function (k) { var a = ACCENTS[k]; return '<button class="chip' + ((S.accent || 'green') === k ? ' on' : '') + '" data-do="accent:' + k + '"><i class="sw" style="background:' + (a ? a.l[1] : 'var(--swatch-green)') + '"></i>' + (a ? a.n : '초록') + '</button>'; }).join('') + '</div></div>';

    h += '<div class="card" id="sec-keep"><h3>내보내기와 보관</h3><p class="help">표(CSV)는 엑셀에서 열 수 있습니다. 보관 파일은 모든 내역과 설정을 담은 파일이며, 저장할 곳(내 파일 · 드라이브)을 고르는 화면이 열립니다.</p>' +
      '<div class="rowbtn"><button class="btn ghost" data-act="csv">표로 내보내기 (전체)</button><button class="btn ghost" data-act="csvmonth">' + (cur.m + 1) + '월만 표로</button></div>' +
      '<div class="rowbtn"><button class="btn ghost" data-act="backup">보관 파일 만들기</button><button class="btn ghost" data-act="backupshare">보관 파일을 글로 보내기</button></div>' +
      '<label class="f">보관 파일 되살리기</label><div class="rowbtn" style="margin-top:0"><button class="btn ghost" data-act="pickfile">보관 파일 고르기</button></div><textarea class="t" id="restore" style="margin-top:10px" placeholder="또는 보관 파일의 글을 여기에 붙여 넣습니다"></textarea><div class="rowbtn"><button class="btn ghost" data-act="restore">붙여 넣은 글 되살리기</button></div>';
    var snaps = snapList().filter(function (x) { return snapLabel(x.name); });
    h += '<label class="f">자동 보관 (하루에 한 번, 휴대폰 안에 최근 것만)</label>';
    if (!snaps.length) h += '<p class="help" style="margin-top:0">아직 보관한 것이 없습니다. 내역이 있으면 날마다 처음 열 때 저절로 보관합니다.</p>';
    snaps.slice(0, 8).forEach(function (x) { h += '<button class="li" data-do="snapback:' + esc(x.name) + '"><span class="lt">' + esc(snapLabel(x.name)) + '<small>' + Math.max(1, Math.round(x.size / 1024)) + 'KB · 눌러서 이때 모습으로 되돌리기</small></span><span class="go">›</span></button>'; });
    h += '<div class="rowbtn"><button class="btn ghost" data-act="snapnow">지금 모습 보관해 두기</button></div></div>';

    var hp = function (t, b) { return '<b>' + t + '</b> ' + b + '<br>'; };
    h += '<div class="card" id="sec-help"><h3>도움말</h3><p class="help">' +
      hp('적기', '아래 ＋ 단추. 금액 아래 +1천 · +1만 단추로 빨리 적고, 이름을 적으면 전에 적은 이름이 아래에 나옵니다.') +
      hp('한꺼번에 넣기', '＋ 위의 그림 단추. 캡처한 그림이나 엑셀 · CSV 파일에서 내역을 읽어 넣습니다. 넣기 전에 ✎ 로 고칠 수 있습니다. 파일을 읽지 못하면 [읽지 못한 까닭 보내기]로 파일의 모양(칸 이름)만 보낼 수 있습니다.') +
      hp('어디까지 넣었나', '첫 화면의 「넣은 내역」 줄에 사람마다 며칠 것까지 넣었는지 나옵니다. 넣을 때는 이번에 넣는 것이 며칠부터 며칠까지인지, 지난번과 사이에 빈 날이 있는지 알려 줍니다.') +
      hp('넣을 때 알림', '설정 → 알림에서 켜면 한 주에 한 번, 정한 요일 · 시각 무렵에 휴대폰 알림으로 알려 줍니다. 이틀 안에 넣었으면 알리지 않습니다. 휴대폰마다 따로 켭니다.') +
      hp('캡처 확인하기', '뱅크샐러드 캡처는 날짜마다 그날 합계와 맞는지 적어 줍니다. 내역이 많으면 「확인할 것」을 눌러 봐야 할 것만 봅니다. 틀리게 읽힌 이름을 ✎ 로 고치면 같은 이름이 함께 바뀌고, 다음 캡처부터는 저절로 고쳐 읽습니다(설정 → 한꺼번에 넣기에서 지울 수 있음).') +
      hp('고치기', '내역을 누릅니다. 고친 뒤 아래에 뜨는 [되돌리기]로 바로 되돌릴 수 있습니다. [둘로 나누기]로 한 번 결제한 것을 두 분류로 나눕니다.') +
      hp('여러 건 한꺼번에', '내역을 길게 누르면 골라집니다. 더 눌러 고른 뒤 [바꾸기](분류 · 사람 · 수단 · 날짜 · 합계) 또는 [지우기].') +
      hp('합계에서 빼기', '통장끼리 옮긴 돈 · 저축처럼 쓴 돈이 아닌 것은 고치는 창에서 「합계에서 빼기」로 둡니다. 목록에는 흐리게 남습니다.') +
      hp('달 바꾸기', '위쪽 ‹ › 단추, 화면을 옆으로 밀기, 또는 「○월」 글자를 눌러 달 고르기.') +
      hp('분류별로 보기', '첫 화면이나 분석에서 분류를 누르면 그 분류에 얼마를, 어디서 썼는지 나옵니다.') +
      hp('예산', '설정 → 예산. 한 달 예산과 분류마다 예산을 정하면 첫 화면에 오늘 쓸 수 있는 돈과 예산 알림이 나옵니다.') +
      hp('고정 지출 · 수입', '설정 → 매달 오가는 돈. 그날이 되면 저절로 들어갑니다. 같은 것이 그 무렵(앞뒤 나흘) 알림 · 캡처로 들어오면 두 번 적지 않습니다. 달마다 비슷한 날 비슷한 금액이 나간 것은 「매달 나가는 것 같은 지출」로 알려 줍니다.') +
      hp('달력', '날마다 쓴 돈과 주마다 쓴 돈을 봅니다. 날짜를 누르면 그날 내역이 나오고, ＋ 는 그 날짜로 적습니다.') +
      hp('분석', '「한 달」과 「한 해」를 바꿔 봅니다. 요일마다, 크게 쓴 것, 지난달과 견주기가 있습니다. 월말 예상은 한 건 10만 원이 넘는 큰돈을 날마다 쓰는 돈과 따로 셈합니다.') +
      hp('새는 돈 찾기', '이번 달 분석에 나옵니다. 오늘까지 30일을 봅니다. 수수료, 구독, 자주 쓰는 작은 돈, 오른 구독료를 보여 주고, [내역 보기]로 하나씩 볼 수 있습니다. 위에서 사람을 고르면 그 사람 것만 봅니다. ✕ 를 누른 줄은 이 기기에서 다시 묻지 않습니다.') +
      hp('정리할 것', '이번 달 분석에 나옵니다. 「기타」가 많거나, 같은 가게가 여러 분류에 있거나, 한두 번만 쓴 분류가 여럿이면 알려 줍니다. ✕ 를 누른 줄은 다시 묻지 않습니다.') +
      hp('분류 합치기', '설정 → 분류 고치기에서 분류 이름을 이미 있는 분류 이름으로 바꾸면 합쳐집니다. 합치거나 이름을 바꾼 것은 기억해서 다음에 넣을 때도 따릅니다(「합쳐 둔 분류」의 ✕ 로 그만둠).') +
      hp('찾기', '위쪽 돋보기. 가게 · 분류 · 금액 · 날짜(12/5, 12월, 어제)로 찾습니다. 「이마트 12월」처럼 함께 적으면 모두 맞는 것만 나옵니다.') +
      hp('공유', '위쪽 동그란 점이 초록이면 다 맞춘 것, 노랑이면 올릴 것이 남은 것, 빨강이면 문제가 있는 것입니다. 점을 누르면 바로 맞춥니다. 한쪽 휴대폰만 새 판이면 다른 쪽 첫 화면에 알려 줍니다.') +
      hp('되돌리기', '지우거나 바꾼 직후에는 아래 [되돌리기]. 시간이 지났으면 설정 → 보관의 자동 보관에서 그날 모습으로 되돌립니다.') + '</p>' +
      '<div class="rowbtn"><button class="btn ghost" data-act="news">새로 바뀐 것 보기</button>' + (canScreens() ? '<button class="btn ghost" data-do="screens">새 화면 확인하기</button>' : '') + (WEB ? '' : '<button class="btn ghost" data-act="update">새 판 받으러 가기</button>') + '<button class="btn ghost" data-act="report">문제 보내기</button></div>' +
      '<p class="help">판 번호 ' + esc(N ? N.version() : WEB ? WEB + ' (웹)' : '미리보기') + (canScreens() && N.apkVersion && N.apkVersion() !== N.version() ? ' (설치된 앱 ' + esc(N.apkVersion()) + ')' : '') + ' · 내역 ' + live().length + '건' + (ERRS.length ? ' · 적어 둔 문제 ' + ERRS.length + '건' : '') + '</p></div>';
    return h;
  }

  /* ---------- 적는 창 ---------- */
  /* 창이 열린 뒤 첫 칸으로 옮긴다. 그 사이 사용자가 다른 칸을 눌렀으면 그대로 둔다(빼앗으면 적던 글이 다른 칸으로 샌다). */
  function focusSoon(id) {
    setTimeout(function () {
      var e = $(id), a = document.activeElement;
      if (e && !(a && a !== e && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))) e.focus();
    }, 60);
  }
  function openSheet(html) { $('sheet').innerHTML = html; $('sheet').hidden = false; $('scrim').hidden = false; $('sheet').scrollTop = 0; fit($('sheet')); }
  /* 칸보다 긴 숫자는 글자를 줄여 한 줄에 다 보이게 한다. 말줄임으로 가려지거나 두 줄로 꺾이거나 옆 칸을 넘지 않게. */
  var FIT = '.row3 b, .csum b, .hero .big, .cd .o, .cd .i, .cd .f, .vs:not(.head) > span + span, .tcol .tv, .ybars .tv, .mgrid small';
  function fit(root) {
    try {
      var scope = root || document, pass, again;
      Array.prototype.forEach.call(scope.querySelectorAll('.wrap2, .tight'), function (x) { x.classList.remove('wrap2'); x.classList.remove('tight'); });
      var once = function () {
        var els = scope.querySelectorAll(FIT), hosts = [], groups = [], i, e, max, w, host, gi;
        for (i = 0; i < els.length; i++) if (els[i].style.fontSize) els[i].style.fontSize = '';
        for (i = 0; i < els.length; i++) {
          e = els[i];
          max = e.parentElement.classList.contains('cd') ? e.parentElement.clientWidth - 4 : e.classList.contains('tv') ? e.parentElement.clientWidth + (e.closest('.ybars') ? 0 : 6) : e.clientWidth;
          w = Math.max(e.scrollWidth, e.offsetWidth);
          /* 한 묶음(합계 세 칸, 달력 한 장, 표 하나, 막대 그림 하나)은 같은 비율로 줄여 크기가 들쭉날쭉하지 않게 한다 */
          host = e.classList.contains('big') ? e : e.closest('.row3, .csum, .cal, .trend, .ybars, .mgrid, .card') || e;
          gi = hosts.indexOf(host); if (gi < 0) { gi = hosts.push(host) - 1; groups.push({ h: host, r: 1, a: [] }); }
          groups[gi].a.push(e);
          if (max > 0 && w > max) groups[gi].r = Math.min(groups[gi].r, max / w * 0.985);
        }
        groups.forEach(function (g) {
          if (g.r >= 1) return;
          /* 많이 줄여야 하면 먼저 자리를 넓힌다 (한 번만) */
          if (!pass && g.r < 0.8 && g.h.matches('.row3, .csum, .cal')) { g.h.classList.add(g.h.matches('.cal') ? 'tight' : 'wrap2'); again = true; return; }
          g.a.forEach(function (x) { var fs = parseFloat(getComputedStyle(x).fontSize) || 14; x.style.fontSize = Math.max(x.parentElement.classList.contains('cd') || x.classList.contains('tv') ? 7 : 8, Math.floor(fs * g.r * 10) / 10) + 'px'; });
        });
      };
      for (pass = 0; pass < 2; pass++) { again = false; once(); if (!again) break; }
    } catch (err) { noteErr('fit: ' + err.message); }
  }
  function closeSheet() { $('sheet').hidden = true; $('scrim').hidden = true; form = null; fixForm = null; }
  function chipRow(group, items, sel) {
    return '<div class="chips" data-g="' + group + '">' + items.map(function (it) {
      var v = Array.isArray(it) ? it[0] : it, label = Array.isArray(it) ? catPicture(v, group === 'xcat' ? fixForm.type : form.type, it[1]) + ' ' + esc(v) : esc(it);
      return '<button class="chip' + (v === sel ? ' on' : '') + '" data-v="' + esc(v) + '">' + label + '</button>';
    }).join('') + '</div>';
  }
  function catsFor(type, sel) {
    var list = (type === 'in' ? S.cats.in : S.cats.out).slice();
    if (sel && !list.some(function (c) { return c[0] === sel; })) list.push([sel, icon(sel)]);
    return list;
  }
  function recentMemos(type) {
    var seen = {}, out = [];
    live().sort(function (a, b) { return b.ts - a.ts; }).some(function (t) {
      if (t.type !== type || !t.memo || t.fix || seen[t.memo] || t.amount < 0) return false;
      seen[t.memo] = 1; out.push(t); return out.length >= 6;
    });
    return out;
  }
  function memoChips() {
    var r = recentMemos(form.type);
    return r.length ? '<div class="chips scroll sug">' + r.map(function (t) { return '<button class="chip" data-memo="' + esc(t.id) + '">' + esc(t.memo) + '</button>'; }).join('') + '</div>' : '';
  }
  function memoMatch(k) {
    if (!k) return form._new ? memoChips() : '';
    var seen = {}, out = [], lk = k.toLowerCase();
    live().sort(function (a, b) { return b.ts - a.ts; }).some(function (t) {
      if (t.type !== form.type || !t.memo || t.fix || seen[t.memo] || t.memo === k || t.memo.toLowerCase().indexOf(lk) < 0) return false;
      seen[t.memo] = 1; out.push(t); return out.length >= 5;
    });
    return out.length ? '<div class="chips scroll sug">' + out.map(function (t) { return '<button class="chip" data-memo="' + esc(t.id) + '">' + esc(t.memo) + '</button>'; }).join('') + '</div>' : '';
  }
  function dateChips() {
    var t0 = day0(Date.now()), d = day0(form.ts);
    return '<div class="chips" id="fDates"><button class="chip' + (d === t0 ? ' on' : '') + '" data-day="0">오늘</button><button class="chip' + (d === t0 - DAY ? ' on' : '') + '" data-day="1">어제</button><button class="chip' + (d === t0 - 2 * DAY ? ' on' : '') + '" data-day="2">그저께</button></div>';
  }
  function editTx(t, pendingIdx, shotIdx) {
    var isNew = !t, inShot = shotIdx != null;
    saving = false;
    form = t ? JSON.parse(JSON.stringify(t)) : { id: uid(), ts: presetTs || Date.now(), amount: 0, type: 'out', cat: defOut(), memo: '', method: S.lastMethod[S.me] || '카드', who: S.me, auto: false };
    presetTs = 0;
    form._new = isNew; form._pending = pendingIdx; form._cat0 = form.cat; form._neg = form.amount < 0; form._catTouched = !isNew; form._ts0 = form.ts;
    if (inShot) form._shot = shotIdx;
    var h = '<h2>' + (inShot ? '넣기 전에 고치기' : isNew ? '내역 적기' : pendingIdx != null ? '알림 확인' : '내역 고치기') + '<button data-act="close" aria-label="닫기">×</button></h2>';
    h += '<div class="seg" data-g="type"><button data-v="out" class="' + (form.type === 'out' ? 'on' : '') + '">나간 돈</button><button data-v="in" class="' + (form.type === 'in' ? 'on' : '') + '">들어온 돈</button></div>';
    h += '<div class="amount"><input id="fAmt" inputmode="numeric" enterkeyhint="next" placeholder="0" value="' + (form.amount ? won(Math.abs(form.amount)) : '') + '"><span>원</span></div>';
    h += '<div class="quick">' + [1000, 5000, 10000, 50000].map(function (v) { return '<button data-add="' + v + '">+' + (v >= 10000 ? v / 10000 + '만' : v / 1000 + '천') + '</button>'; }).join('') + '<button data-add="0">지움</button></div>';
    if (form._neg) h += '<p class="help">취소(환불)된 결제입니다. 합계에서 빠집니다.</p>';
    h += '<label class="f">내용 (가게 이름 등)</label><input class="t" id="fMemo" maxlength="40" enterkeyhint="done" value="' + esc(form.memo) + '" placeholder="예: 영등포시장 과일"><div id="fSug">' + (isNew ? memoChips() : '') + '</div>' + (form.shop ? '<p class="help">화면에 적혀 있던 가게 이름: <b>' + esc(form.shop) + '</b></p>' : '');
    h += '<label class="f">분류</label><div id="fCats">' + chipRow('cat', catsFor(form.type, form.cat), form.cat) + '</div>';
    h += '<div id="fAl" hidden></div>';
    h += '<label class="f">무엇으로</label>' + chipRow('method', METHODS, form.method);
    h += '<label class="f">누가</label>' + chipRow('who', S.people, form.who);
    h += '<label class="f">합계</label><div class="chips" data-g="excl"><button class="chip' + (form.x ? '' : ' on') + '" data-v="0">합계에 넣기</button><button class="chip' + (form.x ? ' on' : '') + '" data-v="1">합계에서 빼기</button></div>' +
      '<p class="help" id="exclHelp"' + (form.x ? '' : ' hidden') + '>내 통장끼리 옮긴 돈이나 저축처럼 쓴 돈이 아닌 것은 빼 둡니다. 목록에는 남고 쓴 돈 합계와 분석에는 들어가지 않습니다.</p>';
    h += '<label class="f">날짜와 시간</label>' + dateChips() + '<input class="t" id="fTs" type="datetime-local" style="margin-top:8px" value="' + localISO(form.ts) + '">';
    if (form.raw) h += '<label class="f">받은 알림 원문</label><div class="raw">' + esc(form.raw) + '</div>';
    h += '<div class="rowbtn"><button class="btn wide" data-act="savetx">' + (inShot ? '이대로 넣을 목록에 두기' : pendingIdx != null ? '가계부에 넣기' : '저장') + '</button></div>';
    if (inShot) { openSheet(h + '<div class="rowbtn"><button class="btn ghost wide" data-act="close">고치지 않고 돌아가기</button></div>'); alForm(); return; }
    if (isNew) h += '<div class="rowbtn"><button class="btn ghost wide" data-act="savemore">저장하고 하나 더 적기</button></div>';
    else h += (pendingIdx == null ? '<div class="rowbtn"><button class="btn ghost" style="flex:1" data-act="copytx">똑같이 하나 더</button>' + (form.amount > 1 ? '<button class="btn ghost" style="flex:1" data-act="splittx">둘로 나누기</button>' : '') + '</div>' : '') +
      '<div class="rowbtn"><button class="btn danger wide" data-act="deltx">' + (pendingIdx != null ? '결제가 아님 (버리기)' : '이 내역 지우기') + '</button></div>';
    openSheet(h); alForm();
    if (isNew) focusSoon('fAmt');
  }
  function showPending() {
    var h = '<h2>확인할 알림<button data-act="close" aria-label="닫기">×</button></h2><p class="help">결제 알림인지 확실하지 않은 것들입니다. 눌러서 넣거나 버리세요.</p>';
    S.pending.forEach(function (t, i) { h += '<div class="pend">' + txRow(t, 'data-pending="' + i + '"') + '<div class="raw">' + esc(t.raw) + '</div></div>'; });
    h += '<div class="rowbtn"><button class="btn danger wide" data-act="clearpending">모두 버리기</button></div>';
    openSheet(h);
  }
  /* 숨은 고정비 찾기. 지난 석 달(달력 달)에 같은 이름으로, 달마다 한 번쯤, 비슷한 금액이 비슷한 날(엿새 안)에 나간 것.
     예전에는 금액이 1원도 다르지 않아야 했다(통신비 · 보험료처럼 조금씩 달라지는 것은 못 찾았다). 이제 10% 안이면 같은 것으로 본다.
     같은 금액끼리 먼저 묶고(쿠팡에서 자주 사도 달마다 같은 금액인 구독료는 찾는다) 그다음 이름으로 묶는다.
     석 달 전 자료가 아예 없으면(쓴 지 두 달) 지난 두 달만 보고 알려 준다. */
  function fixedHints(max) {
    var now = new Date(), exact = {}, byName = {}, out = [], got = {}, seen = {}, all = live();
    for (var k = 1; k <= 3; k++) (function (k) {
      var a = new Date(now.getFullYear(), now.getMonth() - k, 1).getTime(), b = new Date(now.getFullYear(), now.getMonth() - k + 1, 1).getTime();
      all.forEach(function (t) {
        if (t.ts < a || t.ts >= b || t.type === 'in' || t.x || t.amount <= 0) return;
        seen[k] = 1;
        if (t.fix || !t.memo) return;
        var k1 = t.memo + '|' + t.amount;
        [exact[k1] = exact[k1] || { name: t.memo, m: {}, list: [] }, byName[t.memo] = byName[t.memo] || { name: t.memo, m: {}, list: [] }].forEach(function (o) { o.m[k] = 1; o.list.push(t); });
      });
    })(k);
    var take = function (o) {
      var months = o.m[3] ? 3 : 2;
      if (got[o.name] || !(o.m[1] && o.m[2]) || (!o.m[3] && seen[3]) || o.list.length > months + 1) return;
      if (S.fixed.some(function (f) { return f.name === o.name; }) || (S.hintOff || []).indexOf(o.name) >= 0) return;
      var amts = o.list.map(function (t) { return t.amount; }), lo = Math.min.apply(null, amts), hi = Math.max.apply(null, amts);
      if (lo < 1000 || (hi > lo * 1.1 && hi - lo > 1000)) return;
      /* 말일과 1일은 가까운 날이다(31일 → 1일). */
      var days = o.list.map(function (t) { return new Date(t.ts).getDate(); }).sort(function (x, y) { return x - y; });
      var wrap = days.map(function (d) { return d <= 6 ? d + 31 : d; }).sort(function (x, y) { return x - y; });
      if (Math.min(days[days.length - 1] - days[0], wrap[wrap.length - 1] - wrap[0]) > 6) return;
      var last = o.list.slice().sort(function (x, y) { return y.ts - x.ts; })[0];
      got[o.name] = 1;
      out.push({ name: o.name, amount: last.amount, day: days[Math.floor(days.length / 2)], cat: last.cat, method: last.method, who: last.who, months: months });
    };
    Object.keys(exact).forEach(function (k2) { take(exact[k2]); });
    Object.keys(byName).forEach(function (k2) { take(byName[k2]); });
    return out.sort(function (x, y) { return y.amount - x.amount; }).slice(0, max || 3);
  }
  DO.fixhint = function (i) { var hnt = fixedHints()[+i]; if (hnt) editFixed(null, hnt); };
  DO.fixhintn = function (name) { var hnt = fixedHints(99).filter(function (x) { return x.name === name; })[0]; if (hnt) editFixed(null, hnt); };
  DO.hintoff = function (name) { S.hintOff = (S.hintOff || []).concat([name]).slice(-30); save(); render(); };
  function editFixed(idx, pre) {
    var f = idx != null ? S.fixed[idx] : null, v = f || pre || null;
    fixForm = f ? { idx: idx, type: f.type === 'in' ? 'in' : 'out', cat: f.cat, method: f.method, who: f.who } : pre ? { type: 'out', cat: pre.cat, method: pre.method, who: pre.who } : { type: 'out', cat: S.cats.out.some(function (c) { return c[0] === '주거·공과금'; }) ? '주거·공과금' : S.cats.out[0][0], method: '계좌', who: S.me };
    var cats = fixForm.type === 'in' ? S.cats.in : S.cats.out;
    if (v && !cats.some(function (c) { return c[0] === v.cat; })) cats = cats.concat([[v.cat, icon(v.cat)]]);
    openSheet('<h2>' + (f ? '매달 오가는 돈 고치기' : '매달 오가는 돈 더하기') + '<button data-act="close" aria-label="닫기">×</button></h2>' +
      '<div class="seg" data-g="xtype"><button data-v="out" class="' + (fixForm.type === 'out' ? 'on' : '') + '">매달 나가는 돈</button><button data-v="in" class="' + (fixForm.type === 'in' ? 'on' : '') + '">매달 들어오는 돈</button></div>' +
      '<label class="f">이름</label><input class="t" id="xName" maxlength="20" placeholder="예: 월세, 통신비, 월급" value="' + esc(v ? v.name : '') + '">' +
      '<div class="amount"><input id="xAmt" inputmode="numeric" placeholder="0" value="' + (v ? won(v.amount) : '') + '"><span>원</span></div>' +
      '<label class="f">매달 며칠에</label><div class="amount sm"><span>매달</span><input id="xDay" inputmode="numeric" maxlength="2" value="' + (v ? v.day : new Date().getDate()) + '"><span>일</span></div>' +
      '<label class="f">분류</label><div id="xCats">' + chipRow('xcat', cats, fixForm.cat) + '</div><label class="f">무엇으로</label>' + chipRow('xmethod', METHODS, fixForm.method) + '<label class="f">누가</label>' + chipRow('xwho', S.people, fixForm.who) +
      '<p class="help">그 날짜가 되면 저절로 내역에 들어갑니다. 이번 달 그 날짜가 이미 지났으면 다음 달부터 들어갑니다. 들어간 내역은 여느 내역처럼 고치거나 지울 수 있습니다.' + (f ? ' 여기서 고친 것은 앞으로 들어갈 것에만 쓰이고, 이미 들어간 내역은 그대로입니다.' : '') + '</p>' +
      '<div class="rowbtn"><button class="btn wide" data-act="fixsave">저장</button></div>' +
      (f ? '<div class="rowbtn"><button class="btn ghost" style="flex:1" data-do="fixpause:' + idx + '">' + (f.off ? '다시 넣기 시작' : '잠시 멈춤') + '</button><button class="btn danger" style="flex:1" data-fixdel="' + idx + '">지우기</button></div>' : ''));
  }
  DO.fixedit = function (i) { editFixed(+i); };
  DO.fixpause = function (i) { var f = S.fixed[+i]; if (!f) return; if (f.off) { delete f.off; f.from = day0(Date.now()); } else f.off = 1; touchMeta(); save(); closeSheet(); render(); syncSoon(); toast(f.off ? '「' + f.name + '」' + eul(f.name) + ' 멈췄습니다' : '「' + f.name + '」' + eul(f.name) + ' 다시 넣습니다'); };
  function saveForm(more) {
    if (saving) return;
    var amt = num($('fAmt').value);
    if (!amt) { toast('금액을 적어 주세요'); $('fAmt').focus(); return; }
    saving = true; setTimeout(function () { saving = false; }, 400);
    form.amount = form._neg && form.type === 'out' ? -amt : amt;
    form.memo = $('fMemo').value.trim();
    if (form.excl !== undefined) { form.xk = 1; /* 사용자가 고른 것: 저절로 바꾸지 않는다 */ if (form.excl === '1') form.x = 1; else delete form.x; delete form.excl; }
    var ts = new Date($('fTs').value).getTime();
    if (!isNaN(ts)) form.ts = ts;
    if (form.memo && form.type === 'out' && form.cat !== form._cat0 && !form._new && form._shot == null) { S.rules[form.memo] = ruleOf(form.cat); touchMeta(); }
    if (form.cat !== form._cat0) delete form.c0;   /* 손으로 고른 분류는 나중에 묶음을 바꿔도 따라가지 않는다 */
    S.lastMethod[form.who] = form.method;
    var prevJson = '';
    var isNew = form._new, pi = form._pending, si = form._shot, keep = { type: form.type, who: form.who, method: form.method };
    /* 시각을 모르던 내역(캡처 · 파일)의 시각을 고쳤으면 이제 아는 것으로 친다. */
    if (form.nt && hm(form.ts) !== hm(form._ts0)) delete form.nt;
    if (si != null) {
      var it = shots.items[si], who0 = it.t.who, cat0 = form._cat0, memo0 = it.t.memo, twins = 0;
      ['_new', '_pending', '_cat0', '_neg', '_catTouched', '_shot', '_ts0'].forEach(function (k) { delete form[k]; });
      if (form.who !== who0) it.mine = true;
      if (form.cat !== cat0) it.catEdited = true;
      if (day0(form.ts) !== day0(it.t.ts)) { it.noDate = false; it.guess = false; it.dayGuess = false; }
      it.t = form; it.on = true; it.noAmt = false; it.sumFix = false; it.noName = false; saving = false;
      /* 틀리게 읽힌 이름을 바로잡은 것이면(겟돈 → 곗돈) 같은 글로 읽힌 나머지도 함께 바꾸고, 넣을 때 기억해 둔다.
         저절로 바꿔 둔 이름을 읽힌 대로 되돌렸으면 기억한 것을 잊는다. */
      if (it.read0 && form.memo !== it.read0) form.n0 = it.read0; else delete form.n0;
      if (form.memo !== memo0 && it.read0) {
        delete it.learn; delete it.unlearn;
        if (looksMisread(it.read0, form.memo)) {
          it.learn = form.memo;
          shots.items.forEach(function (x) { if (x !== it && x.read0 === it.read0 && x.t.memo === memo0) { x.t.memo = form.memo; x.t.n0 = x.read0; x.learn = form.memo; delete x.unlearn; twins++; } });
        } else if (form.memo === it.read0 && it.autoName) it.unlearn = true;
      }
      backToShots(); toast(twins ? '고쳤습니다 · 같은 이름 ' + twins + '건도 함께 바꿨습니다' : '고쳤습니다');
      return;
    }
    ['_new', '_pending', '_cat0', '_neg', '_catTouched', '_shot', '_ts0'].forEach(function (k) { delete form[k]; });
    touch(form);
    if (pi != null) { S.pending.splice(pi, 1); S.tx.push(form); }
    else if (isNew) S.tx.push(form);
    else { for (var i = 0; i < S.tx.length; i++) if (S.tx[i].id === form.id) { prevJson = JSON.stringify(S.tx[i]); keepOrig(S.tx[i], form); S.tx[i] = form; } }
    var savedId = form.id;
    cur = periodOf(new Date(form.ts));
    save(); closeSheet(); render(); syncSoon();
    if (prevJson) toast('고쳤습니다', '되돌리기', function () { S.tx.forEach(function (x, k) { if (x.id === savedId) S.tx[k] = touch(JSON.parse(prevJson)); }); save(); render(); syncSoon(); });
    else toast('저장했습니다');
    if (more) {
      editTx(null);
      if (keep.type === 'in') { var b = document.querySelector('#sheet [data-g=type] [data-v=in]'); if (b) b.click(); }
      form.who = keep.who; form.method = keep.method;
      Array.prototype.forEach.call(document.querySelectorAll('#sheet [data-g=method] .chip'), function (c) { c.classList.toggle('on', c.dataset.v === keep.method); });
      Array.prototype.forEach.call(document.querySelectorAll('#sheet [data-g=who] .chip'), function (c) { c.classList.toggle('on', c.dataset.v === keep.who); });
    } else if (pi != null && S.pending.length) showPending();
  }
  /* 캡처 · 알림으로 들어온 내역의 금액이나 이름을 고치면 처음 것을 남겨 둔다. 겹친 날을 다시 캡처해 넣을 때 같은 것인 줄 알아보는 데 쓴다. */
  function keepOrig(was, now) {
    if (was.pt || !(was.shot || was.auto)) return;
    if (was.amount !== now.amount && !was.a0) now.a0 = was.amount;
    if (was.memo && was.memo !== now.memo && !was.n0) now.n0 = was.memo;
  }
  ACT.splittx = function () {
    var t = S.tx.filter(function (x) { return form && x.id === form.id; })[0]; if (!t) return;
    form = null; catForm = { id: t.id, cat: t.cat };
    openSheet('<h2>둘로 나누기<button data-act="close" aria-label="닫기">×</button></h2><p class="help">「' + esc(t.memo || t.cat) + '」 ' + won(t.amount) + '원에서 일부를 떼어 다른 분류로 적습니다. 예: 마트에서 산 것 가운데 생활용품만 따로.</p>' +
      '<label class="f">떼어 낼 금액</label><div class="amount"><input id="spAmt" inputmode="numeric" placeholder="0"><span>원</span></div>' +
      '<label class="f">떼어 낸 것의 이름</label><input class="t" id="spMemo" maxlength="40" value="' + esc(t.memo) + '">' +
      '<label class="f">떼어 낸 것의 분류</label><div class="chips">' + catsFor(t.type, t.cat).map(function (c) { return '<button class="chip' + (c[0] === t.cat ? ' on' : '') + '" data-do="splitcat:' + esc(c[0]) + '">' + catPicture(c[0], t.type, c[1]) + ' ' + esc(c[0]) + '</button>'; }).join('') + '</div>' +
      '<div class="rowbtn"><button class="btn wide" data-do="splitsave">나누기</button></div>');
    focusSoon('spAmt');
  };
  DO.splitcat = function (v, el) { catForm.cat = v; Array.prototype.forEach.call(el.parentNode.children, function (c) { c.classList.toggle('on', c === el); }); };
  DO.splitsave = function () {
    var t = S.tx.filter(function (x) { return x.id === catForm.id; })[0], amt = num($('spAmt').value);
    if (!t) { closeSheet(); return; }
    if (!amt || amt >= t.amount) { toast('0원보다 크고 ' + won(t.amount) + '원보다 작게 적어 주세요'); return; }
    var before = JSON.stringify(t), part = JSON.parse(before);
    ['raw', 'src', 'fix', 'dirty'].forEach(function (k) { delete part[k]; });
    part.id = uid(); part.amount = amt; part.cat = catForm.cat; part.memo = $('spMemo').value.trim() || t.memo; part.auto = false; part.ts = t.ts + 1000;
    part.pt = 1; delete part.a0; if (!t.pt && !t.a0) t.a0 = t.amount;
    t.amount -= amt; touch(t); S.tx.push(touch(part));
    save(); closeSheet(); render(); syncSoon();
    toast(won(amt) + '원을 떼어 「' + part.cat + '」' + euro(part.cat) + ' 적었습니다', '되돌리기', function () { S.tx.forEach(function (x, k) { if (x.id === t.id) S.tx[k] = touch(JSON.parse(before)); if (x.id === part.id) { x.d = 1; touch(x); } }); save(); render(); syncSoon(); });
  };
  function removeTx(id) {
    S.tx.forEach(function (x) { if (x.id === id) { x.d = 1; x.dl = 1; touch(x); } });
    save(); closeSheet(); render(); syncSoon();
    toast('지웠습니다', '되돌리기', function () { S.tx.forEach(function (x) { if (x.id === id) { delete x.d; delete x.dl; touch(x); } }); save(); render(); syncSoon(); });
  }

  /* ---------- 여러 개 골라 지우기 ---------- */
  function selIds() { return sel ? Object.keys(sel).filter(function (id) { return S.tx.some(function (x) { return x.id === id && !x.d; }); }) : []; }
  function paintSel() {
    var bar = $('selbar');
    document.body.classList.toggle('picking', !!sel);
    if (!sel) { bar.hidden = true; return; }
    var ids = selIds(), sum = 0;
    S.tx.forEach(function (x) { if (sel[x.id] && !x.d) sum += x.type === 'in' ? 0 : x.amount; });
    var shown = document.querySelectorAll('#view .tx[data-id]').length;
    bar.hidden = false;
    bar.innerHTML = '<div class="sinfo"><b>' + ids.length + '건 고름</b><small>' + (ids.length ? '나간 돈 ' + won(sum) + '원' : '내역을 눌러 고르세요') + '</small></div>' +
      '<div class="sbtn"><button data-act="selall">' + (shown && ids.length >= shown ? '모두 빼기' : '모두') + '</button><button data-act="selchange"' + (ids.length ? '' : ' disabled') + '>바꾸기</button><button class="del" data-act="seldel"' + (ids.length ? '' : ' disabled') + '>지우기</button><button data-act="seloff" aria-label="취소">✕</button></div>';
  }
  function selOff() { if (!sel) return; sel = null; Array.prototype.forEach.call(document.querySelectorAll('.tx.sel'), function (e) { e.classList.remove('sel'); }); paintSel(); }
  function removeMany(ids) {
    S.tx.forEach(function (x) { if (ids.indexOf(x.id) >= 0) { x.d = 1; x.dl = 1; touch(x); } });
    sel = null; save(); render(); syncSoon();
    toast(ids.length + '건을 지웠습니다', '되돌리기', function () { S.tx.forEach(function (x) { if (ids.indexOf(x.id) >= 0) { delete x.d; delete x.dl; touch(x); } }); save(); render(); syncSoon(); });
  }

  function changeMany(fn, label) {
    var ids = selIds(), before = {};
    S.tx.forEach(function (x) { if (ids.indexOf(x.id) >= 0) { before[x.id] = JSON.stringify(x); fn(x); touch(x); } });
    sel = null; save(); closeSheet(); render(); syncSoon();
    toast(ids.length + '건' + label, '되돌리기', function () { S.tx.forEach(function (x, i) { if (before[x.id]) S.tx[i] = touch(JSON.parse(before[x.id])); }); save(); render(); syncSoon(); });
  }
  ACT.selchange = function () {
    var ids = selIds(); if (!ids.length) return;
    var list = S.tx.filter(function (x) { return sel[x.id] && !x.d; }), allIn = list.every(function (t) { return t.type === 'in'; }), allOut = list.every(function (t) { return t.type !== 'in'; });
    var chips = function (name, items) { return '<div class="chips">' + items.map(function (it) { var v = Array.isArray(it) ? it[0] : it; return '<button class="chip" data-do="' + name + ':' + esc(v) + '">' + (Array.isArray(it) ? catPicture(v, allIn ? 'in' : 'out', it[1]) + ' ' : '') + esc(v) + '</button>'; }).join('') + '</div>'; };
    openSheet('<h2>고른 ' + ids.length + '건 바꾸기<button data-act="close" aria-label="닫기">×</button></h2><p class="help">바꿀 것을 누르면 고른 내역에 한꺼번에 들어갑니다. 바꾼 뒤 바로 되돌릴 수 있습니다.</p>' +
      '<label class="f">분류</label>' + (allIn || allOut ? chips('selcat', allIn ? S.cats.in : S.cats.out) : '<p class="help">나간 돈과 들어온 돈을 섞어 골라서 분류는 한꺼번에 바꿀 수 없습니다.</p>') +
      '<label class="f">누가</label>' + chips('selwho', S.people) + '<label class="f">무엇으로</label>' + chips('selmethod', METHODS) +
      '<label class="f">합계</label><div class="chips"><button class="chip" data-do="selx:0">합계에 넣기</button><button class="chip" data-do="selx:1">합계에서 빼기</button></div>' +
      '<label class="f">날짜</label><div class="row2"><input class="t" type="date" id="selDate" value="' + localISO(list[0].ts).slice(0, 10) + '"><button class="btn ghost" style="flex:0 0 auto" data-do="seldate">이 날짜로</button></div>');
  };
  DO.selcat = function (c) { changeMany(function (x) { x.cat = c; }, '의 분류를 「' + c + '」' + euro(c) + ' 바꿨습니다'); };
  DO.selwho = function (p) { changeMany(function (x) { x.who = p; followWho(x); }, '을 ' + p + iga(p) + ' 쓴 것으로 바꿨습니다'); };
  DO.selmethod = function (m) { changeMany(function (x) { x.method = m; }, '의 수단을 ' + m + euro(m) + ' 바꿨습니다'); };
  DO.selx = function (v) { changeMany(function (x) { if (v === '1') x.x = 1; else delete x.x; }, v === '1' ? '을 합계에서 뺐습니다' : '을 합계에 넣었습니다'); };
  DO.seldate = function () {
    var v = $('selDate').value.split('-'); if (v.length !== 3) { toast('날짜를 골라 주세요'); return; }
    changeMany(function (x) { var o = new Date(x.ts); x.ts = new Date(+v[0], +v[1] - 1, +v[2], o.getHours(), o.getMinutes()).getTime(); }, '의 날짜를 바꿨습니다');
  };
  DO.catsort = function (v) { catSort = v; var sc = $('view').scrollTop; render(); $('view').scrollTop = sc; };

  /* ---------- 분류 고치기: 이름 · 그림 바꾸기, 합치기, 내역을 옮기고 지우기 ---------- */
  var EMOJI = ['🛒', '🍚', '☕', '🏪', '🍺', '🚌', '🚗', '⛽', '🧴', '👕', '💊', '🏠', '📱', '🎬', '✈️', '📚', '🧸', '🐾', '🎁', '🏦', '💳', '🔁', '🏧', '💸', '💰', '🧾', '🎀', '📈', '🪙', '📌', '🧺', '💇', '🏋️', '🎮', '🍰', '🍜', '🍱', '🏥', '💡', '🚕'];
  function usedCount(name, kind) { return live().filter(function (t) { return t.cat === name && (kind === 'in') === (t.type === 'in'); }).length; }
  function editCat(kind, idx) {
    var c = S.cats[kind][idx]; if (!c) return;
    catForm = { kind: kind, idx: idx, move: '' };
    var n = usedCount(c[0], kind), others = S.cats[kind].filter(function (x, i) { return i !== idx; });
    openSheet('<h2>분류 고치기<button data-act="close" aria-label="닫기">×</button></h2>' +
      '<label class="f">이름</label><input class="t" id="ceName" maxlength="10" value="' + esc(c[0]) + '">' +
      '<label class="f">그림</label><div class="row2"><input class="t" id="ceIcon" maxlength="4" value="' + esc(c[1]) + '" style="flex:0 0 30%;text-align:center;font-size:20px"><span class="help" style="margin:0 0 0 12px;align-self:center">아래에서 고릅니다</span></div>' +
      '<div class="emo">' + EMOJI.map(function (e) { return '<button data-do="catemo:' + e + '">' + e + '</button>'; }).join('') + '</div>' +
      '<p class="help">이 분류로 적힌 내역 <b>' + n + '건</b>. 이름을 바꾸면 적힌 내역 · 예산 · 고정 지출도 함께 바뀝니다. 이미 있는 분류 이름으로 바꾸면 두 분류가 합쳐집니다.</p>' +
      '<div class="rowbtn"><button class="btn wide" data-do="catsave">저장</button></div>' +
      '<div class="rowbtn"><button class="btn ghost" style="flex:1" data-do="catup"' + (idx ? '' : ' disabled') + '>앞으로 옮기기</button><button class="btn ghost" style="flex:1" data-do="catdown"' + (idx < S.cats[kind].length - 1 ? '' : ' disabled') + '>뒤로 옮기기</button></div>' +
      (others.length ? '<label class="f">지우기</label>' + (n ? '<p class="help" style="margin-top:0">적힌 내역 ' + n + '건을 옮길 분류를 고르세요. 고르지 않으면 내역은 지금 이름 그대로 남습니다.</p><div class="chips" id="ceMove">' + others.map(function (x) { return '<button class="chip" data-do="catmove:' + esc(x[0]) + '">' + catPicture(x[0], kind, x[1]) + ' ' + esc(x[0]) + '</button>'; }).join('') + '</div>' : '') +
        '<div class="rowbtn"><button class="btn danger wide" data-do="catdel">이 분류 지우기</button></div>' : ''));
  }
  function renameCat(kind, from, to) {
    var n = 0;
    S.tx.forEach(function (t) { if (t.cat === from && (kind === 'in') === (t.type === 'in')) { t.cat = to; nudge(t); n++; } });
    S.pending.forEach(function (t) { if (t.cat === from && (kind === 'in') === (t.type === 'in')) t.cat = to; });
    S.fixed.forEach(function (f) { if (f.cat === from && (kind === 'in') === (f.type === 'in')) f.cat = to; });
    if (kind === 'out') {
      for (var k in S.rules) if (S.rules[k] === from) S.rules[k] = to;
      if (S.catBudget[from]) { S.catBudget[to] = (S.catBudget[to] || 0) + S.catBudget[from]; delete S.catBudget[from]; }
    }
    /* 합치거나 이름을 바꾼 것을 기억해 둔다. 뱅크샐러드 캡처는 늘 제 분류 이름(카페/간식)으로 오므로,
       기억해 두지 않으면 합쳐도 다음에 넣을 때 그 분류가 다시 생긴다. */
    delete S.catMap[kind + ':' + to];
    S.catMap[kind + ':' + from] = to;
    var mks = Object.keys(S.catMap);
    if (mks.length > 200) mks.slice(0, mks.length - 200).forEach(function (k) { delete S.catMap[k]; });
    return n;
  }
  /* 넣을 때: 합쳐 둔 분류면 합친 쪽 이름으로 바꾼다. 그 이름의 분류가 지금 있으면(다시 만들었으면) 그대로 두고,
     합친 쪽 분류가 지금은 없으면(지웠으면) 그것도 그대로 둔다. */
  function mapCat(kind, name, w, memo) {
    var has = function (nm) { return S.cats[kind].some(function (c) { return c[0] === nm; }); };
    if (three() && isAl(name)) { var mineAl = alCat(kind, w || S.me); if (mineAl && (name === '용돈' || !has(name))) return mineAl; }
    var at = name, seen = {};
    for (var i = 0; i < 6 && !has(at); i++) {
      var to = S.catMap[kind + ':' + at];
      if (!to || seen[to]) break;
      seen[at] = 1; at = to;
    }
    if (three() && !has(at)) {
      at = isAl(at) ? '용돈' : base3(kind, at, memo);
      at = (at === '용돈' ? alCat(kind, w || S.me) : real(kind, at)) || real(kind, kind === 'in' ? '기타수입' : '생활비') || S.cats[kind][0][0];
    }
    return at !== name && has(at) ? at : name;
  }
  /* ---------- 분류 세 가지(생활비 · 고정비 · 용돈) ----------
     사용자가 정한 것: 나간 돈은 이 셋으로만 본다. 경조사비 · 선물은 용돈이다. 애매한 것은 생활비.
     내역의 c0: 옮기기 전(또는 캡처에 적힌) 분류. 설정의 「분류 묶음」에서 묶음을 바꾸면 c0 가 같은 내역을 함께 옮긴다. */
  var FIX3 = /고정비|고정\s*지출|주거|공과금|통신|대출|이자|보험|저축|투자|적금|관리비|월세|세금|카드대금|구독/, ALW3 = /용돈|경조|축의|부의|조의|선물/;
  /* 처음 이름(생활비 · 고정비 · 용돈(남편) …)이 지금 어느 분류인지. 사용자가 이름을 바꾸거나 합쳤으면 S.catMap 을 따라간다. 없으면 ''. */
  function real(kind, name) {
    var seen = {};
    for (var i = 0; i < 8 && name && !seen[name]; i++) { if (S.cats[kind].some(function (c) { return c[0] === name; })) return name; seen[name] = 1; name = S.catMap[kind + ':' + name]; }
    return '';
  }
  /* 분류 셋으로 쓰고 있는지: 옮겼고(cat3), 처음 분류 가운데 하나라도 남아 있다. 이름을 바꾼 것만으로 「옛 자료」로 보면 안 된다. */
  function three() { return S.cat3 === 1 && ['생활비', '고정비', alName(S.people[0]), alName(S.people[1])].some(function (n) { return real('out', n); }); }
  function alCat(kind, who) { return real(kind, alName(who)); }
  function isAlCat(kind, c) { return isAl(c) || S.people.some(function (p) { return alCat(kind, p) === c; }); }
  function defOut() { return S.cats.out.some(function (c) { return c[0] === '기타'; }) ? '기타' : S.cats.out[0][0]; }
  function base3(kind, name, memo) {
    var n = String(name || ''), blank = !n || /^(기타|미분류)$/.test(n), t = blank ? n + ' ' + (memo || '') : n;
    if (kind === 'in') return ALW3.test(t) ? '용돈' : /급여|월급|상여/.test(t) ? '급여' : /부수입|사업\s*수입|아르바이트|알바|강의료|원고료/.test(t) ? '부수입' : '기타수입';
    /* 뱅크샐러드의 「금융」에는 보험료 · 이자와 수수료가 섞여 있다. 이름에 적힌 것이 분명할 때만 고정비로 본다. */
    return ALW3.test(t) ? '용돈' : FIX3.test(t) || (/^금융$/.test(n.trim()) && FIX3.test(memo || '')) ? '고정비' : '생활비';
  }
  function setCat(t, name) { var c = mapCat(t.type === 'in' ? 'in' : 'out', name, t.who, t.memo); if (c !== name && three()) t.c0 = name; t.cat = c; }
  /* 「누가」를 바꾸면 용돈도 그 사람 것으로 */
  function followWho(t) { var k = t.type === 'in' ? 'in' : 'out'; if (three() && isAlCat(k, t.cat)) t.cat = alCat(k, t.who) || t.cat; }
  /* 가게마다 기억하는 분류에는 누구의 용돈인지 적지 않는다(넣는 사람 것으로 들어가게) */
  function ruleOf(cat) { return three() && isAlCat('out', cat) ? '용돈' : cat; }
  /* 한꺼번에 · 저절로 옮긴 것은 고친 때를 1 만 올린다. 지금으로 올리면, 다른 휴대폰에서 고치고 아직 못 올린 것을 이겨 버린다. */
  function nudge(t) { t.u = (+t.u || 0) + 1; t.dirty = 1; }
  /* 이름을 바꾼 뒤에 옛 이름으로 들어온 내역(다른 기기에서 그 전에 적은 것)을 새 이름으로 */
  function fixWho() {
    var n = 0, now = function (w) { for (var i = 0; i < 6 && w && S.people.indexOf(w) < 0 && S.was[w]; i++) w = S.was[w]; return S.people.indexOf(w) >= 0 ? w : ''; };
    var go = function (t) {
      var w = S.people.indexOf(t.who) < 0 ? now(t.who) : '', m = /^용돈\((.+)\)$/.exec(t.cat || ''), c = m && S.people.indexOf(m[1]) < 0 ? now(m[1]) : '';
      if (w) t.who = w; if (c) t.cat = alName(c);
      return !!(w || c);
    };
    S.tx.forEach(function (t) { if (!t.d && go(t)) { nudge(t); n++; } });
    S.pending.forEach(function (t) { if (go(t)) n++; }); S.fixed.forEach(function (f) { if (go(f)) n++; });
    return n;
  }
  function settle3() {
    var n = fixWho();
    if (S.cat3 === 'off') return n;
    if (S.cat3 !== 1 || !three()) {
      if (live().length && S.cat3 !== 1) handSnap();
      var bud = {}, add = function (k, v) { if (v > 0) bud[k] = (bud[k] || 0) + v; }, k, b;
      for (k in S.catBudget) { b = isAl(k) && k !== '용돈' ? k : base3('out', k); if (b === '용돈') { add(alName(S.people[0]), Math.round(S.catBudget[k] / 2)); add(alName(S.people[1]), Math.round(S.catBudget[k] / 2)); } else add(b, S.catBudget[k]); }
      for (k in S.rules) S.rules[k] = isAl(S.rules[k]) ? '용돈' : base3('out', S.rules[k], k);
      /* 전에 합쳐 둔 것(카페/간식 → 카페·간식)은 이제 셋으로 바로 간다 */
      for (k in S.catMap) if (!/^(생활비|고정비|용돈|급여|부수입|기타수입)$/.test(S.catMap[k])) delete S.catMap[k];
      ['out', 'in'].forEach(function (kd) { cats3(S.people)[kd].forEach(function (c) { delete S.catMap[kd + ':' + c[0]]; }); });
      S.catBudget = bud; S.cats = cats3(S.people); S.cat3 = 1; catF = ''; n++;
    }
    var each = function (t) {
      var kind = t.type === 'in' ? 'in' : 'out', old = t.cat;
      if (S.cats[kind].some(function (c) { return c[0] === old; })) return false;
      var c = mapCat(kind, old, t.who, t.memo);
      if (kind === 'out' && t.fix && !isAlCat(kind, c)) c = real('out', '고정비') || c;
      if (c === old) return false;
      if (!t.c0 && old) t.c0 = old;
      t.cat = c; return true;
    };
    if (three()) {
      S.tx.forEach(function (t) { if (!t.d && each(t)) { nudge(t); n++; } });
      /* 카드대금 · 이체는 쓴 돈 합계에서 뺀다(2026-12-28 사용자가 정함). 전에 캡처로 넣은 것도. xk: 합계에 넣을지 사용자가 직접 고른 것. */
      S.tx.forEach(function (t) { if (!t.d && t.shot && !t.x && !t.xk && window.Shots.isTransfer(t.c0)) { t.x = 1; nudge(t); n++; } });
      S.pending.forEach(function (t) { if (each(t)) n++; });
      S.fixed.forEach(function (f) { var kind = f.type === 'in' ? 'in' : 'out', c; if (S.cats[kind].some(function (x) { return x[0] === f.cat; })) return; c = mapCat(kind, f.cat, f.who, f.name); f.cat = kind === 'out' && !isAlCat(kind, c) ? real('out', '고정비') || c : c; n++; });
    }
    return n;
  }
  /* 설정의 「분류 묶음」: 캡처에 적혀 온 분류가 어디로 가는지 */
  function mapRows() {
    var m = {}, o;
    live().forEach(function (t) { if (!t.c0) return; var k = (t.type === 'in' ? 'in:' : 'out:') + t.c0; m[k] = (m[k] || 0) + 1; });
    for (o in S.catMap) if (!m[o] && S.catMap[o]) m[o] = 0;
    return Object.keys(m).filter(function (k) { return k.indexOf('out:') === 0 && !isAl(k.slice(4)) && !/^(생활비|고정비)$/.test(k.slice(4)); }).map(function (k) { var nm = k.slice(4), c = mapCat('out', nm, S.me); return { k: k, name: nm, n: m[k], to: isAlCat('out', c) ? '용돈' : c === real('out', '고정비') && c !== real('out', '생활비') ? '고정비' : '생활비' }; })
      .sort(function (a, b) { return b.n - a.n || (a.name < b.name ? -1 : 1); });
  }
  DO.map3 = function (v) {
    var i = v.lastIndexOf(':'), key = v.slice(0, i), to = v.slice(i + 1), nm = key.slice(4), n = 0;
    S.catMap[key] = to;
    S.tx.forEach(function (t) { if (t.d || t.type === 'in' || t.c0 !== nm) return; var c = mapCat('out', nm, t.who, t.memo); if (c !== t.cat) { t.cat = c; nudge(t); n++; } });
    touchMeta(); save(); var y = $('view').scrollTop; render(); $('view').scrollTop = y; syncSoon();
    toast('「' + nm + '」' + eun(nm) + ' 이제 ' + to + '입니다' + (n ? ' (내역 ' + n + '건을 옮김)' : ''));
  };
  function mapCard() {
    if (!three()) return '';
    var rows = mapRows();
    if (!rows.length) return '';
    return '<div class="card" id="sec-map3"><h3>분류 묶음<small>눌러서 바꾸기</small></h3><p class="help">캡처에 적혀 온 분류를 어디에 넣을지입니다. 바꾸면 이미 적힌 내역도 함께 옮깁니다. 용돈은 쓴 사람 것으로 들어갑니다.</p>' + rows.slice(0, 40).map(function (r) {
      return '<div class="m3"><span>' + esc(r.name) + '<small>' + (r.n ? r.n + '건' : '아직 없음') + '</small></span><div class="chips">' + ['생활비', '고정비', '용돈'].map(function (c) { return '<button class="chip' + (r.to === c ? ' on' : '') + '" data-do="map3:' + esc(r.k) + ':' + c + '">' + c + '</button>'; }).join('') + '</div></div>';
    }).join('') + '</div>';
  }

  function catMapList() {
    return Object.keys(S.catMap).map(function (k) { var i = k.indexOf(':'); return { key: k, kind: k.slice(0, i), from: k.slice(i + 1), to: S.catMap[k] }; })
      .filter(function (m) { return (m.kind === 'out' || m.kind === 'in') && m.to && mapCat(m.kind, m.from) !== m.from; });
  }
  DO.mapoff = function (k) {
    var was = S.catMap[k]; if (!was) return;
    delete S.catMap[k]; touchMeta(); save(); render(); syncSoon();
    toast('이제 「' + k.slice(k.indexOf(':') + 1) + '」' + eun(k.slice(k.indexOf(':') + 1)) + ' 넣을 때 바꾸지 않습니다', '되돌리기', function () { S.catMap[k] = was; touchMeta(); save(); render(); syncSoon(); });
  };
  DO.catedit = function (v) { var p = v.split(':'); editCat(p[0], +p[1]); };
  DO.catemo = function (e) { $('ceIcon').value = e; };
  DO.catmove = function (v, el) { catForm.move = catForm.move === v ? '' : v; Array.prototype.forEach.call(el.parentNode.children, function (c) { c.classList.toggle('on', c === el && catForm.move === v); }); };
  DO.catup = function () { var a = S.cats[catForm.kind], i = catForm.idx; if (i < 1) return; a.splice(i - 1, 0, a.splice(i, 1)[0]); touchMeta(); save(); render(); syncSoon(); editCat(catForm.kind, i - 1); };
  DO.catdown = function () { var a = S.cats[catForm.kind], i = catForm.idx; if (i >= a.length - 1) return; a.splice(i + 1, 0, a.splice(i, 1)[0]); touchMeta(); save(); render(); syncSoon(); editCat(catForm.kind, i + 1); };
  DO.catsave = function () {
    var kind = catForm.kind, arr = S.cats[kind], c = arr[catForm.idx], nm = $('ceName').value.trim(), ic = $('ceIcon').value.trim() || c[1];
    if (!nm) { toast('분류 이름을 적어 주세요'); return; }
    var done = function (msg) { touchMeta(); save(); closeSheet(); render(); syncSoon(); toast(msg); };
    if (nm === c[0]) { c[1] = ic; done('저장했습니다'); return; }
    var other = -1; arr.forEach(function (x, i) { if (x[0] === nm && i !== catForm.idx) other = i; });
    if (other >= 0) {
      ask('「' + c[0] + '」' + eul(c[0]) + ' 「' + nm + '」에 합칠까요? 적힌 내역도 모두 「' + nm + '」' + euro(nm) + ' 바뀝니다.', '합치기', function () { var n = renameCat(kind, c[0], nm); arr.splice(catForm.idx, 1); done('합쳤습니다 (내역 ' + n + '건)'); });
      return;
    }
    if (S.cats[kind === 'in' ? 'out' : 'in'].some(function (x) { return x[0] === nm; })) { toast('다른 쪽에 같은 이름의 분류가 있습니다'); return; }
    var n2 = renameCat(kind, c[0], nm); c[0] = nm; c[1] = ic;
    if (detail && detail.cat !== nm) detail = null;
    done('이름을 바꿨습니다' + (n2 ? ' (내역 ' + n2 + '건)' : ''));
  };
  DO.catdel = function () {
    var kind = catForm.kind, arr = S.cats[kind], c = arr[catForm.idx], to = catForm.move, n = usedCount(c[0], kind);
    if (arr.length <= 1) { toast('분류는 하나 이상 있어야 합니다'); return; }
    ask('「' + c[0] + '」 분류를 지울까요?' + (n ? (to ? ' 적힌 내역 ' + n + '건은 「' + to + '」' + euro(to) + ' 옮깁니다.' : ' 적힌 내역 ' + n + '건은 지금 이름 그대로 남습니다.') : ''), '지우기', function () {
      if (to) renameCat(kind, c[0], to); else if (kind === 'out') delete S.catBudget[c[0]];
      arr.splice(catForm.idx, 1); touchMeta(); save(); closeSheet(); render(); syncSoon(); toast('지웠습니다');
    }, true);
  };

  /* ---------- 한 주에 한 번 「내역 넣을 때」 알려 주기 ----------
     알림은 휴대폰 쪽(Remind.java)이 띄운다. 여기서는 켜고 끄고, 요일 · 시각을 정하고, 마지막으로 넣은 때를 알려 준다.
     이 휴대폰에만 두는 설정이다(다른 휴대폰과 맞추지 않는다. 휴대폰마다 알림 허용이 따로이기 때문이다). */
  var remindWait = false;
  var R_HOURS = [[9, '아침 9시'], [12, '낮 12시'], [20, '저녁 8시'], [22, '밤 10시']];
  function canRemind() { return !!(N && N.setRemind); }
  function remindWhen() { var hh = R_HOURS.filter(function (x) { return x[0] === S.remind.hour; })[0]; return DAYS[S.remind.dow] + '요일 ' + (hh ? hh[1] : S.remind.hour + '시'); }
  function pushRemind() {
    if (!canRemind()) return;
    try { N.setRemind(JSON.stringify({ on: !!S.remind.on, dow: S.remind.dow, hour: S.remind.hour, last: S.imp[S.me] || 0 })); } catch (e) {}
  }
  function remindCard() {
    var h = '<div class="card" id="sec-noti"><h3>내역 넣을 때 알려 주기</h3>';
    if (!canRemind()) return h + '<p class="help">휴대폰에 깐 앱에서만 됩니다.</p></div>';
    var on = !!S.remind.on, blocked = on && N.notifOk && !N.notifOk();
    h += '<div class="chips"><button class="chip' + (on ? '' : ' on') + '" data-do="remind:off">끄기</button><button class="chip' + (on ? ' on' : '') + '" data-do="remind:on">한 주에 한 번 알려 주기</button></div>';
    if (on) {
      h += '<label class="f">요일</label><div class="chips">' + [1, 2, 3, 4, 5, 6, 0].map(function (d) { return '<button class="chip' + (S.remind.dow === d ? ' on' : '') + '" data-do="reminddow:' + d + '">' + DAYS[d] + '</button>'; }).join('') + '</div>' +
        '<label class="f">시각</label><div class="chips">' + R_HOURS.map(function (x) { return '<button class="chip' + (S.remind.hour === x[0] ? ' on' : '') + '" data-do="remindhour:' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>';
      if (blocked) h += '<div class="chkbox bad" id="remindBlocked">휴대폰에서 이 앱의 알림이 꺼져 있어 알려 드릴 수 없습니다.</div><div class="rowbtn"><button class="btn" data-do="remindask">알림 허용하기</button></div>';
    }
    return h + '<p class="help">' + (on ? '<b>' + remindWhen() + '</b> 무렵에 휴대폰 알림으로 알려 줍니다(조금 늦을 수 있습니다). ' : '뱅크샐러드 캡처를 넣을 때를 잊지 않게 휴대폰 알림으로 알려 줍니다. ') + '이틀 안에 내역을 넣었으면 알리지 않습니다. 이 휴대폰에만 적용되므로, 다른 휴대폰에서도 받으려면 거기서도 켜 주세요.</p></div>';
  }
  DO.remind = function (v) {
    S.remind.on = v === 'on'; S.remind.asked = 1; save(); pushRemind(); render();
    if (!S.remind.on) return;
    if (N.notifOk && !N.notifOk()) { remindWait = true; if (N.askNotif) N.askNotif(); }
    else toast(remindWhen() + '쯤 알려 드리겠습니다');
  };
  DO.reminddow = function (v) { S.remind.dow = +v; save(); pushRemind(); render(); };
  DO.remindhour = function (v) { S.remind.hour = +v; save(); pushRemind(); render(); };
  DO.remindask = function () { remindWait = true; if (N && N.askNotif) N.askNotif(); };
  /* 알림 허용을 물은 답(휴대폰 쪽이 부른다). 휴대폰 설정 화면에서 켜고 돌아온 때에는 onNativeResume 이 부른다. */
  window.onNativeNotif = function (ok) {
    if (!remindWait) return;
    remindWait = false; render();
    toast(ok ? remindWhen() + '쯤 알려 드리겠습니다' : '휴대폰에서 알림을 허용해야 알려 드릴 수 있습니다');
  };

  /* ---------- 분류마다 예산을 한 번에 ---------- */
  ACT.budgets = function () {
    var prev = {}, sum = 0;
    var keep = who; who = '전체';
    inPeriod(shift(periodOf(new Date()), -1)).forEach(function (t) { if (t.type !== 'in') prev[t.cat] = (prev[t.cat] || 0) + t.amount; });
    who = keep;
    var h = '<h2>분류마다 예산<button data-act="close" aria-label="닫기">×</button></h2><p class="help">정하고 싶은 분류에만 적으면 됩니다. 비워 두면 예산 없이 둡니다. 정해 두면 첫 화면과 분석에서 얼마나 썼는지 막대로 보여 주고, 80%를 넘으면 알려 줍니다.</p>';
    S.cats.out.forEach(function (c, i) {
      var b = S.catBudget[c[0]] || 0; sum += b;
      h += '<div class="brow"><span class="ico sm">' + catPicture(c[0], 'out', c[1]) + '</span><span class="lt">' + esc(c[0]) + '<small>' + (prev[c[0]] ? '지난달 ' + won(prev[c[0]]) + '원' : '지난달 없음') + '</small></span><div class="amount sm"><input id="cb' + i + '" class="cbi" inputmode="numeric" placeholder="없음" value="' + (b ? won(b) : '') + '"><span>원</span></div></div>';
    });
    h += '<div class="sumline" id="cbSum">분류 예산을 모두 더하면 <b>' + won(sum) + '원</b>' + (S.budget ? ' · 한 달 예산 ' + won(S.budget) + '원' : '') + '</div><div class="rowbtn"><button class="btn wide" data-do="budgetssave">저장</button></div><div class="rowbtn"><button class="btn ghost wide" data-do="budgetsprev">지난달 쓴 만큼으로 채우기</button></div>';
    openSheet(h);
    catForm = { prev: prev };
  };
  DO.budgetsprev = function () { S.cats.out.forEach(function (c, i) { var v = catForm.prev[c[0]]; if (v && !num($('cb' + i).value)) $('cb' + i).value = won(Math.ceil(v / 10000) * 10000); }); paintBudgetSum(); };
  function paintBudgetSum() { var sum = 0; Array.prototype.forEach.call(document.querySelectorAll('.cbi'), function (e) { sum += num(e.value); }); var el = $('cbSum'); if (el) el.innerHTML = '분류 예산을 모두 더하면 <b>' + won(sum) + '원</b>' + (S.budget ? ' · 한 달 예산 ' + won(S.budget) + '원' + (sum > S.budget ? ' <b class="neg">(넘음)</b>' : '') : ''); }
  DO.budgetssave = function () {
    S.cats.out.forEach(function (c, i) { var v = num($('cb' + i).value); if (v > 0) S.catBudget[c[0]] = v; else delete S.catBudget[c[0]]; });
    touchMeta(); save(); closeSheet(); render(); syncSoon(); toast('분류 예산을 저장했습니다');
  };

  /* ---------- 겹친 내역 찾기 ---------- */
  var dupSel = null;
  function dupGroups() {
    var map = {}, out = [];
    live().forEach(function (t) { if (t.fix) return; var k = t.type + '|' + t.amount + '|' + day0(t.ts); (map[k] = map[k] || []).push(t); });
    Object.keys(map).forEach(function (k) { if (map[k].length > 1) out.push(map[k].sort(function (a, b) { return (b.auto ? 1 : 0) - (a.auto ? 1 : 0) || (a.shot ? 1 : 0) - (b.shot ? 1 : 0) || a.ts - b.ts; })); });
    return out.sort(function (a, b) { return b[0].ts - a[0].ts; });
  }
  function sameName(a, b) { var x = String(a.memo || '').replace(/\s/g, ''), y = String(b.memo || '').replace(/\s/g, ''); return !x || !y || x.indexOf(y) >= 0 || y.indexOf(x) >= 0 || (a.shop && a.shop === b.memo) || (b.shop && b.shop === a.memo); }
  /* 지울 것으로 미리 골라 둘 것. 겹쳤을 까닭이 있는 것만 고른다.
       들어온 길이 다르면(손으로 적거나 알림으로 들어온 것 + 캡처) 짝마다 하나. 손 · 알림으로만 두 번 적힌 것은 하나만 남긴다.
       캡처끼리는 시각까지 적혀 있고 그것이 같은데 다른 때 넣은 것만 고른다. 시각을 모르면(뱅크샐러드) 고르지 않는다: 한 캡처에 나란히 있으면 따로 쓴 돈이고(하루 두 번 탄 지하철), 다른 날 넣은 것은 넣을 때 이미 짝을 맞춰 뺐다.
       사용자가 따로라고 한 것(kp) · 나눈 것(pt)도 고르지 않는다. */
  function dupPick(g) {
    var out = [], used = {}, fine = function (t) { return !t.kp && !t.pt; }, hand = g.filter(function (t) { return !t.shot; }), cap = g.filter(function (t) { return t.shot; });
    hand.forEach(function (a, i) {
      if (out.indexOf(a) >= 0) return;
      hand.slice(i + 1).forEach(function (b) { if (fine(b) && out.indexOf(b) < 0 && a.who === b.who && sameName(a, b)) out.push(b); });
      cap.some(function (b) { if (used[b.id] || !fine(b) || a.who !== b.who || !sameName(a, b)) return false; used[b.id] = 1; out.push(b); return true; });
    });
    cap.forEach(function (a, i) {
      if (a.nt || out.indexOf(a) >= 0) return;
      cap.slice(i + 1).forEach(function (b) { if (!b.nt && a.ts === b.ts && fine(b) && out.indexOf(b) < 0 && a.who === b.who && sameName(a, b) && Math.abs(batchOf(a) - batchOf(b)) >= 3000) out.push(b); });
    });
    return out;
  }
  function showDups(keepScroll) {
    var gs = dupGroups(), sc = keepScroll ? $('sheet').scrollTop : 0;
    if (!dupSel) { dupSel = {}; gs.forEach(function (g) { dupPick(g).forEach(function (t) { dupSel[t.id] = 1; }); }); }
    var n = Object.keys(dupSel).length, h = '<h2>겹친 내역 찾기<button data-act="close" aria-label="닫기">×</button></h2>';
    if (!gs.length) { openSheet(h + '<p class="help" style="font-size:15px">같은 날 같은 금액으로 두 번 적힌 내역이 없습니다.</p>'); return; }
    h += '<p class="help">같은 날 같은 금액으로 적힌 내역 ' + gs.length + '묶음입니다. <b>지울 것</b>에 ✓ 를 두고 아래 단추를 누릅니다. 손으로 적은 것과 캡처처럼 두 길로 들어온 것은 하나만 남기도록 미리 골라 두었습니다. 캡처에 둘 다 있던 것, 이름이나 사람이 다른 것은 따로 쓴 돈일 수 있어 고르지 않았습니다(하루에 두 번 탄 지하철).</p>';
    gs.slice(0, 60).forEach(function (g) {
      var d = new Date(g[0].ts);
      h += '<div class="day"><span>' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 · ' + won(g[0].amount) + '원</span><span>' + g.length + '건</span></div><div class="pend">' + g.map(function (t) {
        return '<div class="tx shot' + (dupSel[t.id] ? ' on' : '') + '"><button class="pick" data-do="duptog:' + esc(t.id) + '"><div class="chk">' + (dupSel[t.id] ? '✓' : '') + '</div><div class="mid"><div class="name">' + esc(t.memo || t.cat) + (t.auto ? '<span class="tag">자동</span>' : t.shot ? '<span class="tag fix">캡처 · 파일</span>' : '') + '</div><div class="meta">' + esc(t.who) + ' · ' + esc(t.method) + ' · ' + esc(t.cat) + (t.nt ? '' : ' · ' + hm(t.ts)) + '</div></div><div class="amt ' + (t.type === 'in' ? 'in' : 'out') + '">' + (t.type === 'in' ? '+' : '') + won(t.amount) + '원</div></button></div>';
      }).join('') + '</div>';
    });
    openSheet(h + '<div class="rowbtn"><button class="btn danger wide" data-do="dupdel"' + (n ? '' : ' disabled') + '>고른 ' + n + '건 지우기</button></div>');
    if (sc) $('sheet').scrollTop = sc;
  }
  ACT.dups = function () { dupSel = null; showDups(); };
  DO.duptog = function (id) { if (dupSel[id]) delete dupSel[id]; else dupSel[id] = 1; showDups(true); };
  DO.dupdel = function () { var ids = Object.keys(dupSel); if (!ids.length) return; closeSheet(); removeMany(ids); };

  /* ---------- 하루에 한 번, 겹친 내역 정리 ----------
     캡처를 하나하나 볼 수 없으므로, 날이 바뀐 뒤 처음 맞출 때(앱을 켜 두었으면 자정 무렵) 한 번 훑는다. 틀림없는 것만 저절로 지운다.
       합계: 날짜 줄의 하루 합계가 내역으로 들어간 것. 이름이 날짜나 「3건」이나 금액인 것. 그날 나머지를 더한 것과 금액만 같은 것은 우연일 수 있어 지우지 않고 물어본다(suspects).
       겹침: 두 휴대폰이 서로 맞추기 전에 같은 캡처를 저마다 넣은 것. 나중에 넣은 묶음이 거의 통째로(다섯 건 이상, 열에 아홉) 앞의 묶음과 같을 때만.
     날짜 · 금액 · 이름이 같다는 것만으로는 지우지 않는다. 넣을 때 markDups 가 이미 짝을 맞춰 뺐으므로, 다른 날 넣은 똑같은 내역은 거의 다 따로 쓴 돈이다
     (낮에 캡처한 뒤 저녁에 또 탄 지하철 1,500원). 0.1.31 은 이것을 지웠다: 한 달을 흉내 낸 시험에서 셋에 한 번꼴로 실제 지출이 사라졌다. fixTidy() 가 되살린다.
     지운 내역에는 dw(까닭) · dt(지운 때)를 적어 두 휴대폰에서 보고 되돌릴 수 있게 한다. 되돌린 것은 kp 로 표시해 다시 지우지 않는다. */
  var TOTNAME = /^(총\s*)?\d{1,3}\s*건$|^(\d{1,2}\s*월\s*)?\d{1,2}\s*일(\s*[·(]?\s*([월화수목금토일](\s*요\s*일)?|오늘|어제)\s*\)?)?$|^\d{1,2}\s*\S?\s*\S요일$|^\d{1,2}\s*일\s*[월화수목금토일](\S일|요\S)$|^(오늘|어제)$|^[+\-−–]?\s*\d[\d,]*\s*원$/;
  function batchOf(t) { return parseInt(String(t.id).slice(0, 8), 36) || 0; }
  function sameKey(t) { return day0(t.ts) + '|' + t.who + '|' + t.type + '|' + t.amount + '|' + String(t.memo || '').replace(/\s/g, ''); }
  /* 캡처로 한 번에 들어온 묶음들(사람마다, 넣은 차례대로) */
  function batches() {
    var by = {}, out = [];
    live().forEach(function (t) { if (t.shot && !t.fix && !t.pt) (by[t.who] = by[t.who] || []).push(t); });
    Object.keys(by).forEach(function (w) {
      var last = null, l = [];
      by[w].sort(function (p, q) { return batchOf(p) - batchOf(q) || (p.id < q.id ? -1 : 1); }).forEach(function (t) { var b = batchOf(t); if (last && b - last.at < 3000) { last.l.push(t); last.at = b; } else l.push(last = { at: b, l: [t] }); });
      out.push(l);
    });
    return out;
  }
  function doubles() {
    var hit = [];
    live().forEach(function (t) { if (t.shot && !t.fix && !t.pt && !t.kp && !t.a0 && TOTNAME.test(String(t.memo || '').trim())) hit.push([t, 'sum']); });
    batches().forEach(function (l) {
      var gone = {};
      for (var j = 1; j < l.length; j++) for (var i = 0; i < j; i++) {
        if (gone[i] || l[j].l.length < 5) continue;
        var have = {}, m = [];
        l[i].l.forEach(function (t) { var k = sameKey(t); have[k] = (have[k] || 0) + 1; });
        l[j].l.forEach(function (t) { var k = sameKey(t); if (have[k] > 0) { have[k]--; m.push(t); } });
        if (m.length < 5 || m.length < l[j].l.length * 0.9) continue;
        m.forEach(function (t) { if (!t.kp && !hit.some(function (h) { return h[0] === t; })) hit.push([t, 'dup']); });
        gone[j] = 1; break;
      }
    });
    return hit;
  }
  /* 0.1.31 의 정리가 「두 번 들어감」으로 지운 것을 되살린다(한 번만). 지금 규칙으로도 겹친 것은 그대로 둔다. rb: 되살렸으니 사용자가 봐야 하는 것. */
  function fixTidy() {
    if (S.tidyV >= 2 || S.cat3 === 'off') return 0;
    S.tidyV = 2;
    var back = S.tx.filter(function (t) { return t.d && t.dw === 'dup'; });
    if (!back.length) return 0;
    var was = back.map(function (t) { return t.dt; });
    back.forEach(function (t) { delete t.d; });
    var still = doubles().map(function (h) { return h[0]; }), n = 0;
    back.forEach(function (t, i) { if (still.indexOf(t) >= 0) { t.d = 1; t.dt = was[i]; return; } delete t.dw; delete t.dt; t.kp = 1; t.rb = 1; touch(t); n++; });
    return n;
  }
  function suspects() {
    var days = {}, out = [], since = Date.now() - 100 * DAY;
    live().forEach(function (t) { if (!t.shot || t.type === 'in' || t.ts < since) return; var k = day0(t.ts) + '|' + t.who; (days[k] = days[k] || []).push(t); });
    Object.keys(days).forEach(function (k) { var l = days[k], sum = l.reduce(function (a, t) { return a + t.amount; }, 0); if (l.length > 2) l.forEach(function (t) { if (!t.kp && t.amount * 2 === sum) out.push(t); }); });
    return out;
  }
  function nightly() {
    var d = stamp(), n = fixTidy();
    if (S.tidyDay === d || S.cat3 === 'off') return n;
    S.tidyDay = d;
    var hit = doubles(), now = Date.now();
    hit.forEach(function (h) { h[0].d = 1; h[0].dw = h[1]; h[0].dt = now; touch(h[0]); });
    return hit.length + n;
  }
  function tidied() { var since = Math.max(+S.tidySeen || 0, Date.now() - 7 * DAY); return S.tx.filter(function (t) { return t.d && t.dw && t.dt > since; }); }
  function revived() { return live().filter(function (t) { return t.rb; }); }
  function tidiedCard() {
    var l = tidied(), q = suspects(), rb = revived(); if (!l.length && !q.length && !rb.length) return '';
    if (rb.length) return '<div class="notice two" id="tidied"><span>앞서 겹친 것으로 보고 지운 내역 <b>' + rb.length + '건</b>을 되살렸습니다. 따로 쓴 돈일 수 있어서입니다. 맞는지 봐 주세요.</span><button data-do="tidied">보기</button></div>';
    return '<div class="notice two" id="tidied"><span>' + (l.length ? '겹친 내역 <b>' + l.length + '건</b>을 정리했습니다(' + won(l.reduce(function (a, t) { return a + t.amount; }, 0)) + '원). ' : '') + (q.length ? '하루 합계가 잘못 들어간 것 같은 내역이 <b>' + q.length + '건</b> 있습니다.' : '잘못 지운 것은 되돌릴 수 있습니다.') + '</span><button data-do="tidied">보기</button>' + (q.length ? '' : '<button data-do="tidiedok">닫기</button>') + '</div>';
  }
  DO.tidiedok = function () { S.tidySeen = Date.now(); save(); closeSheet(); render(); };
  DO.tidied = function () {
    var row = function (t, why, btn) { var d = new Date(t.ts); return '<div class="li tdy"><span class="lt">' + esc(t.memo || t.cat) + ' ' + won(t.amount) + '원<small>' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 · ' + esc(t.who) + (why ? ' · ' + why : '') + '</small></span>' + btn + '</div>'; };
    var l = tidied().sort(function (a, b) { return b.ts - a.ts; }), q = suspects(), rb = revived(), h = '<h2>겹친 내역 정리<button data-act="close" aria-label="닫기">×</button></h2>';
    if (rb.length) h += '<label class="f">되살린 내역</label><p class="help">같은 날 같은 금액이 이미 있어 지웠던 것입니다. 하루에 두 번 쓴 돈이면 [맞는 내역], 정말 겹친 것이면 [지우기]를 눌러 주세요.</p>' + rb.slice(0, 100).map(function (t) { return row(t, '', '<button data-do="tidykeep:' + esc(t.id) + '">맞는 내역</button><button data-do="tidydel:' + esc(t.id) + '">지우기</button>'); }).join('') + (rb.length > 1 ? '<div class="rowbtn"><button class="btn ghost wide" data-do="tidykeepall">모두 맞는 내역</button></div>' : '');
    if (q.length) h += '<label class="f">확인해 주세요</label><p class="help">그날 나머지 내역을 모두 더한 것과 금액이 같습니다. 하루 합계가 잘못 들어간 것이면 지워 주세요.</p>' + q.slice(0, 60).map(function (t) { return row(t, '', '<button data-do="tidykeep:' + esc(t.id) + '">맞는 내역</button><button data-do="tidydel:' + esc(t.id) + '">지우기</button>'); }).join('');
    if (l.length) h += '<label class="f">정리한 것</label><p class="help">하루에 한 번, 두 번 들어간 내역과 내역으로 잘못 들어간 하루 합계를 지웁니다. 실제로 쓴 돈이면 [되돌리기]를 눌러 주세요. 되돌린 것은 다시 지우지 않습니다.</p>' + l.slice(0, 200).map(function (t) { return row(t, t.dw === 'sum' ? '하루 합계' : '두 번 들어감', '<button data-do="tidyback:' + esc(t.id) + '">되돌리기</button>'); }).join('');
    openSheet(h + '<div class="rowbtn"><button class="btn wide" data-do="tidiedok">다 봤습니다</button></div>');
  };
  function tidyNext() { save(); render(); syncSoon(); if (tidied().length || suspects().length || revived().length) DO.tidied(); else closeSheet(); }
  DO.tidykeep = function (id) { S.tx.forEach(function (t) { if (t.id === id) { t.kp = 1; delete t.rb; touch(t); } }); tidyNext(); };
  DO.tidykeepall = function () { revived().forEach(function (t) { delete t.rb; touch(t); }); tidyNext(); };
  DO.tidydel = function (id) { S.tx.forEach(function (t) { if (t.id === id) { t.d = 1; t.dw = t.rb ? 'dup' : 'sum'; delete t.rb; t.dt = Date.now(); touch(t); } }); tidyNext(); };
  DO.tidyback = function (id) {
    S.tx.forEach(function (t) { if (t.id === id) { delete t.d; delete t.dw; delete t.dt; t.kp = 1; touch(t); } });
    tidyNext(); toast('되돌렸습니다');
  };

  /* ---------- 처음 안내 · 새로 바뀐 것 · 문제 보내기 ---------- */
  /* 넷째 칸은 그 소식이 실린 번호(없으면 1). 새 판으로 바꾼 사람에게는 아직 못 본 번호의 소식만 보여 준다. */
  var NEWS_N = 16;
  var NEWS = [
    ['🧹', '지운 내역이 되살아나지 않습니다', '손으로 지운 것은 같은 날 캡처를 다시 올려도 「전에 지움」으로 빼 둡니다. 다시 넣으려면 눌러서 고르세요. 설정의 겹친 내역 찾기는 하루에 두 번 탄 지하철처럼 따로 쓴 돈을 지울 것으로 골라 두지 않습니다.', 16],
    ['🧷', '캡처에서 빠진 것을 더 잘 알려 줍니다', '화면이 하루 중간에서 잘렸으면 그날 합계와 얼마 차이인지 알려 줍니다. 두 달 것을 함께 넣으면 달마다 몇 건인지도 나옵니다. 긴 가게 이름은 줄을 바꿔 끝까지 보여 줍니다.', 15],
    ['🎍', '고정비와 새해 셈을 바로잡았습니다', '대출 이자나 관리비가 나간 날에도 「오늘 쓸 수 있는 돈」이 갑자기 줄지 않습니다. 월말 예상도 고정비를 날마다 쓰는 돈으로 치지 않아 숫자가 전과 다를 수 있습니다. 한 해 보기는 화살표로 한 해씩 넘기고, 찾기는 「이마트 12월」처럼 적어도 됩니다.', 14],
    ['📝', '나중에 적은 메모도 채웁니다', '뱅크샐러드에서 메모를 나중에 적었으면 그 화면을 다시 올려 주세요. 이미 있는 내역에 메모가 새로 있으면 알려 주고, [이름을 메모로 바꾸기]를 누르면 채웁니다. 화면을 여러 장 나눠 찍어 올려도 겹치거나 빠지지 않게 고쳤습니다.', 13],
    ['🔎', '캡처에서 빠지던 내역을 읽습니다', '이름이나 메모가 「밥」처럼 한 글자인 것, 연회비 · 포인트가 든 것도 넣습니다. 요일을 잘못 읽어 먼 달로 가던 날짜도 바로잡습니다. 전에 빠진 것이 있으면 그 캡처를 다시 올려 주세요. 이미 있는 내역은 빼고 넣습니다.', 12],
    ['💧', '새는 돈을 찾아 줍니다', '분석 화면에 「새는 돈 찾기」가 생겼습니다. 지난 30일의 수수료, 구독, 카페 · 배달 · 편의점 · 택시처럼 자주 쓰는 돈과 오른 구독료를 모아 보여 줍니다. 필요한 돈이면 ✕ 를 누르세요.', 11],
    ['🔁', '카드대금과 이체는 합계에서 뺍니다', '캡처에 카드대금이나 이체로 적힌 것은 목록에는 남기고 쓴 돈 합계에는 넣지 않습니다. 전에 넣은 것도 뺐습니다. 실제로 쓴 돈이면 그 내역을 눌러 「합계에 넣기」를 고르세요.', 10],
    ['🩹', '겹친 내역 정리를 바로잡았습니다', '하루에 같은 곳에서 같은 금액을 두 번 쓴 것까지 겹친 것으로 보고 지울 수 있었습니다. 그렇게 지운 것은 되살렸고, 있으면 첫 화면에서 맞는지 여쭤봅니다.', 9],
    ['🗂️', '분류를 셋으로 줄였습니다', '생활비 · 고정비 · 용돈으로만 나눕니다. 용돈은 두 사람 것을 이름과 그림으로 따로 둡니다. 경조사비와 선물은 용돈으로 옮겼습니다. 어디로 옮겼는지는 설정 → 분류 묶음에서 보고 바꿀 수 있습니다.', 8],
    ['🧮', '하루 합계를 두 번 세지 않습니다', '뱅크샐러드와 토스 캡처의 날짜 옆에 적힌 하루 합계가 내역으로 들어가던 것을 고쳤습니다. 토스 화면의 날짜와 1원, 3원 같은 작은 이자도 읽습니다.', 8],
    ['🌙', '겹친 내역을 날마다 정리합니다', '날이 바뀌고 앱을 처음 열 때, 두 번 들어간 내역을 저절로 지우고 첫 화면에 알려 줍니다. 잘못 지운 것은 되돌릴 수 있습니다.', 8],
    ['🎀', '용돈 규칙을 알려 줍니다', '성과급 · 부수입이 들어온 것으로 적히면, 용돈으로 얼마인지 두 사람의 첫 화면에 알려 줍니다. 규칙은 설정 → 용돈에 있습니다.', 7],
    ['✨', '이제 저절로 새것이 됩니다', '이 화면은 앱을 다시 설치하지 않고 저절로 들어왔습니다. 앞으로 고친 것은 앱을 껐다 켜면 바뀝니다. 휴대폰 기능이 바뀔 때만 설치 파일을 새로 깔아야 하고, 그때는 앱이 알려 드립니다.', 6],
    ['🔄', '두 휴대폰이 어긋나지 않게', '인터넷이 안 될 때 적은 내역도 나중에 다른 휴대폰으로 갑니다. 지우거나 고친 것이 되돌아오지 않습니다. 두 휴대폰 모두 새 판이어야 온전합니다.', 5],
    ['🖼️', '캡처를 다시 넣어도 빠지거나 겹치지 않게', '겹치는 날을 다시 넣거나 여러 장을 한꺼번에 넣을 때, 같은 금액의 다른 내역이 빠지지 않습니다. 고치거나 둘로 나눈 내역도 이미 있는 것으로 알아봅니다.', 5],
    ['📌', '매달 나가는 돈을 제대로 셉니다', '월말에 나갈 것을 다음 달에 열어도 적습니다. 캡처로 이미 들어온 것은 「곧 나갈 돈」으로 또 세지 않습니다.', 5],
    ['↩️', '넣다가 닫아도 이어서', '캡처나 파일에서 찾은 내역을 넣지 않고 닫으면, 첫 화면의 [이어서 넣기]로 다시 엽니다.', 5],
    ['📍', '어디까지 넣었는지 알려 줍니다', '첫 화면에 사람마다 며칠 것까지 넣었는지 나옵니다. 이레 넘게 안 넣으면 알려 주고, 넣을 때 지난번과 사이에 빈 날이 있으면 말해 줍니다.', 4],
    ['📈', '월말 예상을 바로잡았습니다', '월세 · 경조사비처럼 한 번 나가는 큰돈(한 건 10만 원 이상)은 날마다 쓰는 돈으로 치지 않습니다. 어떻게 셈했는지도 함께 적습니다.', 4],
    ['🧹', '분석에 「정리할 것」', '「기타」가 많을 때, 같은 가게가 여러 분류에 흩어져 있을 때, 매달 나가는 것 같은 돈이 있을 때 알려 주고 단추 하나로 고칩니다.', 4],
    ['🗂️', '합친 분류를 기억합니다', '설정에서 분류를 합치거나 이름을 바꾸면, 다음에 캡처를 넣을 때도 그 분류로 들어갑니다.', 4],
    ['🔔', '한 주에 한 번 알려 주기', '설정 → 알림. 정한 요일 · 시각 무렵에 「내역 넣을 때」라고 휴대폰 알림을 띄웁니다. 캡처를 넣은 뒤에 켤지 한 번 묻습니다.', 4],
    ['🤝', '두 휴대폰 맞추기를 고쳤습니다', '오래 안 켠 휴대폰이 분류 · 예산 같은 설정을 덮어쓰지 않습니다. 한쪽만 새 판으로 바꾸면 다른 쪽 첫 화면에 알려 줍니다.', 4],
    ['🧠', '고친 이름을 기억합니다', '캡처에서 틀리게 읽힌 이름을 ✎ 로 한 번 고치면 같은 이름이 모두 함께 바뀌고, 다음 캡처부터는 저절로 고쳐 읽습니다.', 3],
    ['✂️', '「결제 취소」 금액을 더 정확히', '줄이 그어진 금액은 줄을 지우고 한 번 더 읽습니다. 두 번 읽은 값이 다르고 그날 합계로도 가릴 수 없으면 「금액 확인」 표시를 답니다.', 3],
    ['✅', '날짜마다 합계 확인 · 확인할 것만 보기', '캡처 확인 화면에 날짜마다 그날 합계와 맞는지 나옵니다. 내역이 많을 때는 「확인할 것」을 눌러 봐야 할 것만 봅니다.', 3],
    ['🔎', '캡처의 금액을 더 정확히 읽습니다', '금액 끝의 「원」을 잘못 읽어 내역이 빠지던 것을 고쳤습니다. 금액이 또렷하지 않으면 그날 합계에 맞춰 넣고 「금액 확인」 표시를 답니다. 긴 캡처도 더 빨리 읽습니다.', 2],
    ['🖼️', '캡처를 훨씬 잘 읽습니다', '길게 이어 찍은 그림도 잘라서 읽습니다. 뱅크샐러드 화면은 하루 합계와 맞는지 확인해서 빠진 것이 있으면 알려 줍니다.'],
    ['📄', '엑셀 · CSV 파일로 넣기', '그림 단추 → 「엑셀 · CSV 파일로」. 뱅크샐러드 「엑셀 내보내기」나 카드사 · 은행 표를 그대로 읽습니다.'],
    ['✎', '넣기 전에 고치기', '찾은 내역 오른쪽 ✎ 로 이름 · 분류 · 금액 · 날짜를 고친 뒤 넣습니다.'],
    ['☑️', '여러 건 한꺼번에 바꾸기', '내역을 길게 눌러 고른 뒤 [바꾸기]. 분류 · 사람 · 수단 · 날짜를 한 번에 바꿉니다.'],
    ['➖', '합계에서 빼기', '통장끼리 옮긴 돈이나 저축은 목록에 두되 쓴 돈 합계에서는 뺄 수 있습니다.'],
    ['📅', '달 고르기와 한 해 보기', '위쪽 「○월」을 누르면 달을 고릅니다. 화면을 옆으로 밀어도 달이 바뀝니다. 분석에는 「한 해」 보기가 생겼습니다.'],
    ['💡', '오늘 쓸 수 있는 돈', '예산을 정해 두면 첫 화면에 오늘 쓸 수 있는 돈이 나옵니다. 분류마다 예산도 한 번에 정할 수 있습니다.'],
    ['🗂️', '분류 · 고정 지출 고치기', '설정에서 분류 이름 · 그림을 바꾸고 합칠 수 있습니다. 고정 지출은 고치고, 멈추고, 월급 같은 고정 수입도 넣습니다.'],
    ['🛟', '자동 보관', '하루에 한 번 휴대폰 안에 보관해 둡니다. 잘못 바꿨을 때 설정 → 보관에서 그날 모습으로 되돌립니다.']
  ];
  function showNews(since) {
    var list = NEWS.filter(function (n) { return (n[3] || 1) > (+since || 0); });
    if (!list.length) list = NEWS;
    openSheet('<h2>새로 바뀐 것<button data-act="close" aria-label="닫기">×</button></h2>' + list.map(function (n) { return '<div class="ins"><span class="ico sm">' + n[0] + '</span><p><b>' + n[1] + '</b><small>' + n[2] + '</small></p></div>'; }).join('') +
      '<div class="rowbtn"><button class="btn wide" data-act="close">알겠습니다</button></div><p class="help">설정 → 도움말에서 다시 볼 수 있습니다.</p>');
  }
  ACT.news = function () { showNews(0); };
  /* 웹 판을 처음 열면 로그인부터 하게 한다. 내역은 휴대폰에 이미 있고, 여기서는 그것을 함께 본다. */
  function showWebIntro() {
    openSheet('<h2>영등포에서 살아남기<button data-act="close" aria-label="닫기">×</button></h2><p class="help" style="font-size:15px">휴대폰에서 쓰던 <b>공유 이메일과 비밀번호</b>로 로그인하면 두 분의 내역이 그대로 나옵니다.</p>' +
      '<label class="f">이 기기를 주로 쓰는 사람</label><div class="chips">' + S.people.map(function (p) { return '<button class="chip' + (S.me === p ? ' on' : '') + '" data-do="introme:' + esc(p) + '">' + esc(p) + '</button>'; }).join('') + '</div>' +
      '<div class="rowbtn"><button class="btn wide" data-do="weblogin">로그인하러 가기</button></div>' +
      '<p class="help">홈 화면에 두면 앱처럼 열립니다: 사파리의 공유 단추 → <b>홈 화면에 추가</b>. 홈 화면에 둔 뒤에는 거기서 한 번 로그인합니다.</p><p class="help">다른 사람과 함께 쓰는 기기라면 다 쓴 뒤 설정의 [로그아웃하고 이 기기에서 지우기]를 눌러 주세요.</p>');
  }
  /* 웹 판에서만: 이 기기에 남은 것을 모두 지운다. 휴대폰과 공유의 내역은 그대로다. */
  DO.webwipe = function () {
    if (!WEB) return;
    var w = waiting();
    ask((w ? '아직 올리지 못한 것이 ' + w + '건 있습니다. 지금 지우면 그것은 사라집니다. ' : '') + '로그아웃하고 이 기기에 남은 내역과 설정을 지울까요? 휴대폰과 공유의 내역은 그대로 있습니다.', '지우기', function () {
      clearTimeout(syncT); S.sync = null;
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf('survival-') === 0) localStorage.removeItem(k); });
      location.reload();
    }, true);
  };
  DO.weblogin = function () { closeSheet(); setTab('set'); var e = $('sEmail'); if (e) e.focus(); };
  function showIntro() {
    if (WEB) { showWebIntro(); return; }
    openSheet('<h2>영등포에서 살아남기<button data-act="close" aria-label="닫기">×</button></h2>' + picture('art-intro', 'intro-scene') + '<p class="help" style="font-size:15px">둘이 같이 쓰는 가계부입니다. 두 가지만 정하면 바로 쓸 수 있습니다.</p>' +
      '<label class="f">1. 이 휴대폰을 쓰는 사람</label><div class="chips">' + S.people.map(function (p) { return '<button class="chip' + (S.me === p ? ' on' : '') + '" data-do="introme:' + esc(p) + '">' + esc(p) + '</button>'; }).join('') + '</div>' +
      '<label class="f">2. 한 달 예산 (비워 두고 나중에 정해도 됩니다)</label><div class="amount sm"><input id="introBudget" inputmode="numeric" placeholder="예: 2,000,000" value="' + (S.budget ? won(S.budget) : '') + '"><span>원</span></div>' +
      '<label class="f">내역을 넣는 세 가지 방법</label><div class="ins"><span class="ico sm">' + uiPicture('✏️') + '</span><p><b>직접 적기</b><small>아래 ＋ 단추</small></p></div><div class="ins"><span class="ico sm">' + uiPicture('🖼️') + '</span><p><b>캡처 · 엑셀로 한꺼번에</b><small>＋ 위의 그림 단추. 카드 · 은행 · 뱅크샐러드 화면이나 파일</small></p></div><div class="ins"><span class="ico sm">' + uiPicture('🔔') + '</span><p><b>결제 알림으로 저절로</b><small>설정 → 결제 알림 자동 저장</small></p></div>' +
      '<div class="rowbtn"><button class="btn wide" data-do="introdone">시작하기</button></div><p class="help">이름 바꾸기, 둘이 같이 보기(공유)는 설정에 있습니다.</p>');
  }
  DO.introme = function (pn, el) { S.me = pn; save(); Array.prototype.forEach.call(el.parentNode.children, function (c) { c.classList.toggle('on', c === el); }); };
  DO.introdone = function () { var b = num($('introBudget').value); if (b > 0) { S.budget = b; touchMeta(); } save(); closeSheet(); render(); syncSoon(); toast('준비됐습니다. 아래 ＋ 단추로 적어 보세요'); };
  function firstLook() {
    if (!$('sheet').hidden || !$('busy').hidden || !$('dlg').hidden) return;
    if (!S.intro) {
      var old = S.tx.length > 0 || !!S.sync;
      S.intro = 1; if (!old) S.news = NEWS_N;
      save();
      if (!old) { showIntro(); return; }
    }
    if ((S.news || 0) < NEWS_N) { var seenNews = S.news || 0; S.news = NEWS_N; save(); showNews(seenNews); }
  }
  function diagText() {
    var l = live(), kinds = { auto: 0, shot: 0, fix: 0, x: 0, nt: 0 };
    l.forEach(function (t) { if (t.auto) kinds.auto++; if (t.shot) kinds.shot++; if (t.fix) kinds.fix++; if (t.x) kinds.x++; if (t.nt) kinds.nt++; });
    return ['영등포에서 살아남기 · 문제 알림', '판 번호: ' + (N ? N.version() + (N.apkVersion ? ' · 설치된 앱 ' + N.apkVersion() : '') : WEB ? WEB + ' (웹)' : '미리보기'), '기기: ' + navigator.userAgent, '화면: ' + window.innerWidth + 'x' + window.innerHeight + ' · ' + document.documentElement.dataset.theme + ' · 글자 ' + fontLevel(),
      '내역 ' + l.length + '건 (자동 ' + kinds.auto + ' · 캡처/파일 ' + kinds.shot + ' · 고정 ' + kinds.fix + ' · 합계 제외 ' + kinds.x + ') · 지운 것 ' + (S.tx.length - l.length) + ' · 확인할 알림 ' + S.pending.length,
      '분류 ' + S.cats.out.length + '+' + S.cats.in.length + ' · 고정 ' + S.fixed.length + ' · 분류 예산 ' + Object.keys(S.catBudget).length + ' · 기억한 가게 ' + Object.keys(S.rules).length + ' · 시작일 ' + S.startDay,
      '공유: ' + (shared() ? '켜짐 · 못 올린 것 ' + waiting() + (syncErr ? ' · 문제: ' + syncMsg : '') : '꺼짐') + ' · 알림 접근: ' + (N && N.hasListener && N.hasListener() ? (N.listenerEnabled() ? '켜짐' : '꺼짐') : '없음'),
      '', '최근 문제 ' + ERRS.length + '건'].concat(ERRS.map(function (e) { return localISO(e.at).replace('T', ' ') + '  ' + e.m; })).join('\n') + '\n\n(내역의 금액 · 가게 이름은 담지 않았습니다.)';
  }
  /* ---------- 새 화면 저절로 받기 ----------
     휴대폰 쪽(Screens.java)이 받아서 서명을 확인해 둔다. 여기서는 언제 볼지, 언제 바꿀지를 정한다.
     바꾸는 것은 화면을 다시 여는 것이라, 무언가 하는 중이면 바꾸지 않는다. 앱을 껐다 켜면 그때 저절로 바뀐다. */
  var scrAt = 0, scrAsk = false, hidAt = 0;
  function canScreens() { return !!(N && N.checkScreens && N.screensState); }
  function scrState() { try { return JSON.parse(N.screensState() || '{}') || {}; } catch (e) { return {}; } }
  function idle() { return $('sheet').hidden && $('dlg').hidden && $('busy').hidden && !searching && !sel && !shots && !typing(); }
  function lookScreens() { if (!canScreens() || Date.now() - scrAt < 3600000) return; scrAt = Date.now(); N.checkScreens(); }
  function screenNote() {
    if (!canScreens()) return '';
    var st = scrState();
    if (st.waiting) return '<div class="notice" id="scrNote"><span>새 화면을 받아 두었습니다.</span><button data-do="screens">지금 바꾸기</button></div>';
    if (st.need) return '<div class="notice" id="scrNote"><span>이번 새 판은 설치 파일을 한 번 새로 깔아야 합니다.</span><button data-act="update">받기</button></div>';
    if (myVer() && verNum(S.ver) > verNum(myVer())) return '<div class="notice" id="scrNote"><span>새 화면(' + esc(S.ver) + ')이 나왔습니다.</span><button data-do="screens">받기</button></div>';
    return '';
  }
  DO.screens = function () {
    if (!canScreens()) { ACT.update(); return; }
    if (scrState().waiting) { save(); N.useScreens(); return; }
    scrAsk = true; scrAt = Date.now(); toast('새 화면이 있는지 보는 중입니다'); N.checkScreens();
  };
  window.onNativeScreens = function (r) {
    var asked = scrAsk; scrAsk = false;
    if (r === 'new' && asked && idle()) { save(); N.useScreens(); return; }
    if (r === 'new' || r === 'apk') softRender();
    if (asked) toast(r === 'new' ? '새 화면을 받아 두었습니다' : r === 'apk' ? '이번 새 판은 설치 파일을 새로 깔아야 합니다' : r === 'same' ? '지금 화면이 가장 새것입니다' : r === 'net' ? '새 화면을 받는 곳에 연결하지 못했습니다. 나중에 저절로 다시 봅니다' : '받은 화면이 진짜인지 확인되지 않아 쓰지 않았습니다');
  };
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hidAt = Date.now(); return; }
    if (!WEB) return;
    /* 웹 판: 오래 있다 돌아왔으면 새 판이 있을 수 있으니 다시 연다. 아니면 휴대폰에서 앱으로 돌아온 것과 같이 맞춘다. */
    if (hidAt && Date.now() - hidAt > 1800000 && idle() && !syncing) { save(); location.reload(); return; }
    hidAt = 0; window.onNativeResume();
  });
  /* 다른 앱을 쓰다 1분 넘어 돌아왔고 하던 일이 없으면 그때 바꾼다. */
  function swapScreens() { if (canScreens() && hidAt && Date.now() - hidAt > 60000 && idle() && scrState().waiting) { save(); N.useScreens(); return true; } hidAt = 0; return false; }
  ACT.report = function () { share('영등포에서 살아남기 문제 알림', diagText()); };
  ACT.update = function () { if (N && N.openUrl) N.openUrl('https://github.com/youyh4991/yeongdeungpo-survival/releases/latest'); else toast('휴대폰에 깐 앱에서만 됩니다'); };
  ACT.csvmonth = function () {
    var r = range(cur), keepWho = who; who = '전체';
    var rows = [['날짜', '시간', '구분', '금액', '분류', '내용', '수단', '카드', '누가', '자동', '가게', '합계에서 뺌']];
    live().filter(function (t) { return t.ts >= r[0] && t.ts < r[1]; }).sort(function (a, b) { return a.ts - b.ts; }).forEach(function (t) { rows.push(csvRow(t)); });
    who = keepWho;
    if (rows.length < 2) { toast('이 달에는 내보낼 내역이 없습니다'); return; }
    saveAs('영등포에서-살아남기-' + cur.y + '-' + pad(cur.m + 1) + '.csv', 'text/csv', '﻿' + window.Files.writeCsv(rows));
  };
  DO.jump = function (v) { var e = $('sec-' + v); if (!e) return; var top = e.offsetTop - $('view').offsetTop - 6; try { $('view').scrollTo({ top: top, behavior: 'smooth' }); } catch (x) { $('view').scrollTop = top; } };
  DO.font = function (v) { S.font = +v; S.big = +v > 0; save(); applyLook(); render(); };
  DO.accent = function (v) { S.accent = v; save(); applyLook(); render(); };
  DO.askall = function (v) { S.askAll = v === '1'; save(); render(); toast(S.askAll ? '이제 모든 결제 알림을 확인한 뒤에 적습니다' : '확실한 결제 알림은 바로 적습니다'); };
  DO.recover = function () { tab = 'list'; detail = null; searching = false; q = ''; catF = ''; typeF = ''; who = '전체'; statsMode = 'm'; sel = null; cur = periodOf(new Date()); render(); };

  /* ---------- 내보내기 ---------- */
  function csv() {
    var rows = [['날짜', '시간', '구분', '금액', '분류', '내용', '수단', '카드', '누가', '자동', '가게', '합계에서 뺌']];
    live().sort(function (a, b) { return a.ts - b.ts; }).forEach(function (t) { rows.push(csvRow(t)); });
    return window.Files.writeCsv(rows);
  }
  function csvRow(t) {
    var iso = localISO(t.ts);
    return [iso.slice(0, 10), t.nt ? '' : iso.slice(11), t.type === 'in' ? '수입' : '지출', t.amount, t.cat, t.memo, t.method, t.card || '', t.who, t.auto ? '자동' : t.fix ? '고정' : '', t.shop || '', t.x ? '뺌' : ''];
  }
  function backupText() {
    return JSON.stringify({
      app: 'survival', v: 2, at: Date.now(), budget: S.budget, people: S.people,
      settings: { cats: S.cats, fixed: S.fixed, catBudget: S.catBudget, startDay: S.startDay, rules: S.rules, fixes: S.fixes, catMap: S.catMap },
      tx: live().map(function (t) { var o = {}; for (var k in t) if (k !== 'dirty') o[k] = t[k]; return o; })
    });
  }
  function stamp() { return localISO(Date.now()).slice(0, 10); }
  function share(name, body) {
    if (N) { N.shareText(name, body); return; }
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type: 'text/plain' }));
    a.download = name; a.click();
  }
  /* 파일로 저장한다. 저장할 곳(내 파일, 드라이브 등)을 고르는 화면이 열린다. */
  function saveAs(name, mime, body) {
    if (N && N.saveFile) N.saveFile(name, mime, body);
    else share(name, body);
  }
  function snapSave(name, text) { try { if (N && N.snapSave) return N.snapSave(name, text) !== false; storeWeb('survival-snap-' + name, text);
    /* 날짜마다 통째로 하나씩이라 금세 찬다. 자동 보관은 사흘 치, 직접 보관은 두 개만 둔다. */
    [['auto-', 3], ['hand-', 2]].forEach(function (x) { Object.keys(localStorage).filter(function (k) { return k.indexOf('survival-snap-' + x[0]) === 0; }).sort().reverse().slice(x[1]).forEach(function (k) { localStorage.removeItem(k); }); });
    return true; } catch (e) { return false; } }
  function snapList() {
    try {
      if (N && N.snapList) return JSON.parse(N.snapList() || '[]');
      var out = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k.indexOf('survival-snap-') === 0) out.push({ name: k.slice(14), size: localStorage.getItem(k).length, time: 0 }); }
      return out.sort(function (a, b) { return a.name < b.name ? 1 : -1; });
    } catch (e) { return []; }
  }
  function snapLoad(name) { try { return (N && N.snapLoad ? N.snapLoad(name) : localStorage.getItem('survival-snap-' + name)) || ''; } catch (e) { return ''; } }
  function snapLabel(name) {
    var m = name.match(/^(auto|hand)-(\d{4})-(\d{2})-(\d{2})(?:-(\d{2})(\d{2}))?$/);
    if (!m) return '';
    return (+m[3]) + '월 ' + (+m[4]) + '일' + (m[1] === 'auto' ? ' 처음 열었을 때' : ' ' + m[5] + ':' + m[6] + ' 직접 보관');
  }
  /* 하루에 한 번, 그날 처음 열었을 때의 모습을 휴대폰 안에 보관한다. */
  function dailySnap() {
    var d = stamp();
    if (S.snapDay === d || !live().length) return;
    if (snapSave('auto-' + d, backupText())) { S.snapDay = d; save(); }
  }
  function handSnap() { var iso = localISO(Date.now()); return snapSave('hand-' + iso.slice(0, 10) + '-' + iso.slice(11, 13) + iso.slice(14, 16), backupText()); }
  ACT.snapnow = function () { if (!live().length) { toast('보관할 내역이 없습니다'); return; } toast(handSnap() ? '지금 모습을 보관했습니다' : '보관하지 못했습니다'); render(); };
  DO.snapback = function (name) {
    var obj = null;
    try { obj = JSON.parse(snapLoad(name)); } catch (e) {}
    if (!obj || !Array.isArray(obj.tx)) { toast('이 보관을 읽지 못했습니다'); return; }
    ask(snapLabel(name) + ' 모습으로 되돌릴까요? 그때 있던 내역 ' + obj.tx.length + '건을 그때 모습으로 되돌립니다. 그 뒤에 새로 적은 내역은 그대로 둡니다.', '되돌리기', function () { handSnap(); restore(obj, true); });
  };
  function restore(text, force) {
    var d = null;
    if (text && typeof text === 'object') d = text;
    else { try { d = JSON.parse(text); } catch (e) {} }
    if (!d || !Array.isArray(d.tx)) { toast('보관 파일의 글이 아닙니다'); return; }
    var by = {}, added = 0;
    S.tx.forEach(function (t, i) { by[t.id] = i; });
    d.tx.forEach(function (t) {
      if (!t || !t.id || typeof t.amount !== 'number' || typeof t.ts !== 'number') return;
      var i = by[t.id];
      if (i === undefined) { S.tx.push(touch(t)); by[t.id] = S.tx.length - 1; added++; }
      else if (force ? (S.tx[i].d || S.tx[i].u !== t.u) : (S.tx[i].d || (t.u || 0) > (S.tx[i].u || 0))) { S.tx[i] = touch(t); added++; }
    });
    /* 설정은 지금 것을 덮지 않고, 없는 것만 채운다. */
    var st = d.settings || {}, meta = false;
    if (!S.budget && d.budget) { S.budget = d.budget; meta = true; }
    if (st.cats && !three()) ['out', 'in'].forEach(function (k) { (st.cats[k] || []).forEach(function (c) { if (Array.isArray(c) && c[0] && !S.cats[k].some(function (x) { return x[0] === c[0]; })) { S.cats[k].push([String(c[0]), String(c[1] || '🏷️')]); meta = true; } }); });
    if (Array.isArray(st.fixed)) st.fixed.forEach(function (f) { if (f && f.id && !S.fixed.some(function (x) { return x.id === f.id; })) { S.fixed.push(f); meta = true; } });
    if (st.catBudget) for (var c in st.catBudget) if (!S.catBudget[c] && st.catBudget[c] > 0) { S.catBudget[c] = st.catBudget[c]; meta = true; }
    if (st.rules) for (var r in st.rules) if (!S.rules[r]) { S.rules[r] = st.rules[r]; meta = true; }
    if (st.fixes && typeof st.fixes === 'object' && !Array.isArray(st.fixes)) for (var fx in st.fixes) if (!S.fixes[fx] && st.fixes[fx] && typeof st.fixes[fx] === 'string') { S.fixes[fx] = st.fixes[fx]; meta = true; }
    if (st.catMap && typeof st.catMap === 'object' && !Array.isArray(st.catMap)) for (var cm in st.catMap) if (!S.catMap[cm] && typeof st.catMap[cm] === 'string') { S.catMap[cm] = st.catMap[cm]; meta = true; }
    if (meta) touchMeta();
    settle3();
    save(); render(); syncSoon(); toast(added + '건을 되살렸습니다' + (meta ? ' (없던 설정도 채움)' : ''));
  }

  /* ---------- 그리기 ---------- */
  var ACCENTS = {
    green: null,
    blue: { n: '파랑', l: ['#2f6fed', '#3b82f6', '#e8f0fe', '#1d4fc4'], d: ['#5b9bff', '#6ea8ff', '#172a4a', '#a9c8ff'] },
    purple: { n: '보라', l: ['#7c4ddb', '#8b5cf6', '#f0eafe', '#5b33b3'], d: ['#a585ff', '#b197ff', '#2a2147', '#cdbdff'] },
    orange: { n: '주황', l: ['#e8710a', '#f58a1f', '#fff0e0', '#b55400'], d: ['#ff9d42', '#ffab5c', '#3d2812', '#ffcf9e'] },
    pink: { n: '분홍', l: ['#e0457b', '#ec5f90', '#fde8f0', '#b82a5c'], d: ['#ff7aa8', '#ff8fb6', '#40192a', '#ffc2d7'] }
  };
  function fontLevel() { return S.font != null ? Math.max(0, Math.min(2, +S.font || 0)) : S.big ? 1 : 0; }
  /* 아이패드처럼 넓고 높은 화면. 휴대폰을 옆으로 눕힌 것(낮은 화면)은 넣지 않는다. */
  function isWide() { var z = [1, 1.14, 1.28][fontLevel()]; return window.innerWidth / z >= 700 && window.innerHeight / z >= 560; }
  /* 넓은 화면이면 한 줄로 쌓인 카드를 두 칸으로 나눈다. 내역 · 분류 자세히: 왼쪽 요약, 오른쪽 목록. 달력: 왼쪽 달력, 오른쪽 그날. 분석 · 설정: 짧은 칸부터 채움. */
  function spread() {
    var v = $('view'); if (!isWide() || searching || !v.children.length) return;
    var kids = Array.prototype.slice.call(v.children), A = document.createElement('div'), B = document.createElement('div'), box = document.createElement('div'), i = 0;
    box.className = 'cols'; A.className = 'colA'; B.className = 'colB'; box.appendChild(A); box.appendChild(B);
    if (!detail && tab === 'list') {
      var cut = kids.map(function (k) { return k.classList.contains('scroll'); }).indexOf(true);
      if (cut < 1) return;
      kids.forEach(function (k, q) { (q < cut ? A : B).appendChild(k); });
    } else {
      while (i < kids.length && !kids[i].classList.contains('card')) i++;
      var rest = kids.slice(i); if (!rest.length) return;
      if (detail) rest.forEach(function (k) { (k.classList.contains('card') ? A : B).appendChild(k); });
      else if (tab === 'cal') rest.forEach(function (k, q) { (q ? B : A).appendChild(k); });
      else {
        v.appendChild(box); var ha = 0, hb = 0;
        rest.forEach(function (k) { A.appendChild(k); var h = k.offsetHeight + 12; if (hb < ha) { B.appendChild(k); hb += h; } else ha += h; });
        return;
      }
    }
    v.appendChild(box);
  }
  function applyLook() {
    var dark = S.theme === 'dark' || (S.theme === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    var root = document.documentElement, f = fontLevel(), ac = ACCENTS[S.accent] || null;
    root.dataset.theme = dark ? 'dark' : 'light';
    root.style.zoom = ['', '1.14', '1.28'][f];
    root.classList.toggle('bigfont', f > 0);
    root.classList.toggle('accented', !!ac);
    root.classList.toggle('narrow', window.innerWidth / [1, 1.14, 1.28][f] < 300);
    root.classList.toggle('wide', isWide());
    ['--green', '--green2', '--mint', '--ontint', '--good'].forEach(function (k, i) { if (ac) root.style.setProperty(k, (dark ? ac.d : ac.l)[i > 3 ? 0 : i]); else root.style.removeProperty(k); });
    try { if (N && N.setLook) {
      var colors = getComputedStyle(root);
      N.setLook(dark, colors.getPropertyValue('--status').trim(), colors.getPropertyValue('--bg').trim());
    } } catch (e) {}
  }
  function setTab(t) { detail = null; sel = null; if (t !== tab) statsMode = 'm'; tab = t; if (t !== 'list') searching = false; render(); $('view').scrollTop = 0; }
  /* 화면(설정 · 분류 자세히)에 적다 만 글이 있는지. 있으면 저절로 다시 그리지 않는다(30초마다 맞출 때 적던 것이 지워졌다). */
  function typing() {
    var a = document.activeElement;
    return Array.prototype.some.call($('view').querySelectorAll('input:not([type=file]), textarea'), function (e) { return e.id !== 'q' && (e.value !== e.defaultValue || e === a); });
  }
  function softRender() { if ($('sheet').hidden && $('dlg').hidden && !typing() && !(searching && document.activeElement && document.activeElement.id === 'q')) render(); else paintDot(); }
  var drawFail = false;
  function render() {
    try { render0(); } catch (e) {
      drawFail = true;
      noteErr('render: ' + e.message + ' | ' + String(e.stack || '').split('\n').slice(1, 3).join(' '));
      $('view').innerHTML = '<div class="empty">화면을 그리다 문제가 생겼습니다.<div class="rowbtn mid"><button class="btn" data-do="recover">첫 화면으로</button><button class="btn ghost" data-act="report">문제 보내기</button></div></div>';
    }
  }
  function render0() {
    var pl = periodLabel(cur), pi = pl.indexOf(' ('), ny = new Date().getFullYear();
    $('monthLabel').innerHTML = (cur.y === ny ? '' : cur.y + '년 ') + (cur.m + 1) + '월' + (pi > 0 ? '<small>' + esc(pl.slice(pi + 2, -1)) + '</small>' : '');
    $('monthLabel').classList.toggle('past', !isNow(cur));
    if (yearMode()) { $('monthLabel').textContent = cur.y + '년'; $('monthLabel').classList.toggle('past', cur.y !== periodOf(new Date()).y); }
    $('prevM').setAttribute('aria-label', yearMode() ? '이전 해' : '이전 달'); $('nextM').setAttribute('aria-label', yearMode() ? '다음 해' : '다음 달');
    if (tab === 'set') detail = null;
    $('view').innerHTML = detail ? viewCat() : tab === 'list' ? viewList() : tab === 'cal' ? viewCal() : tab === 'stats' ? viewStats() : viewSet();
    $('fab').hidden = tab === 'set' || searching;
    $('shotBtn').hidden = tab !== 'list' || searching || !!detail;
    $('brand').hidden = !(tab === 'set' || searching);
    $('brand').textContent = searching ? '찾기' : '설정';
    document.querySelector('.month').style.display = tab === 'set' || searching ? 'none' : 'flex';
    $('searchBtn').hidden = tab !== 'list';
    Array.prototype.forEach.call(document.querySelectorAll('.tabs button'), function (b) { b.classList.toggle('on', b.dataset.tab === tab); });
    spread(); paintDot(); paintSel(); fit($('view'));
  }

  /* ---------- 누르기 ---------- */
  /* 한 해 보기에서는 화살표와 밀기가 한 해씩 움직인다 */
  function yearMode() { return tab === 'stats' && statsMode === 'y' && !detail && !searching; }
  function step(k) { sel = null; cur = shift(cur, yearMode() ? k * 12 : k); render(); }
  $('prevM').onclick = function () { step(-1); };
  $('nextM').onclick = function () { step(1); };
  $('monthLabel').onclick = function () { showMonths(); };
  var sw = null;
  $('view').addEventListener('touchstart', function (e) { var t = e.touches[0]; sw = e.touches.length === 1 && !e.target.closest('.scroll, input, textarea') ? [t.clientX, t.clientY, Date.now()] : null; }, { passive: true });
  $('view').addEventListener('touchend', function (e) {
    if (!sw) return;
    var t = e.changedTouches[0], dx = t.clientX - sw[0], dy = t.clientY - sw[1], dt = Date.now() - sw[2];
    sw = null;
    if (tab === 'set' || searching || sel || Math.abs(dx) < 90 || Math.abs(dy) > 45 || dt > 600) return;
    step(dx < 0 ? 1 : -1);
  }, { passive: true });
  $('fab').onclick = function () { var n = new Date(); presetTs = tab === 'cal' && calDay && calDay !== day0(Date.now()) ? calDay + (n.getHours() * 60 + n.getMinutes()) * 60000 : 0; editTx(null); };
  $('shotBtn').onclick = showAddMenu;

  /* 내역을 길게 누르면 고르는 상태가 된다. 그 뒤로는 눌러서 더 고르고 한꺼번에 지운다 */
  function pressEnd() { clearTimeout(pressT); pressAt = null; }
  document.addEventListener('pointerdown', function (e) {
    var el = e.target.closest('.tx[data-id]');
    pressed = false; pressEnd();
    if (!el) return;
    pressAt = [e.clientX, e.clientY];
    pressT = setTimeout(function () {
      var t = S.tx.filter(function (x) { return x.id === el.dataset.id; })[0];
      pressAt = null;
      if (!t || t.d) return;
      pressed = true;
      try { if (N && N.buzz) N.buzz(); } catch (x) {}
      if (!sel) sel = {};
      sel[t.id] = 1; el.classList.add('sel');
      paintSel();
    }, 550);
  });
  document.addEventListener('pointermove', function (e) { if (pressAt && (Math.abs(e.clientX - pressAt[0]) > 10 || Math.abs(e.clientY - pressAt[1]) > 10)) pressEnd(); });
  ['pointerup', 'pointercancel'].forEach(function (k) { document.addEventListener(k, pressEnd); });
  document.addEventListener('scroll', pressEnd, true);
  document.addEventListener('contextmenu', function (e) { if (e.target.closest('.tx')) e.preventDefault(); });
  $('scrim').onclick = dismiss;
  $('dot').onclick = function () { doSync(true); };
  $('searchBtn').onclick = function () { sel = null; searching = !searching; q = ''; render(); if (searching) focusSoon('q'); };
  document.querySelector('.tabs').onclick = function (e) {
    var b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tab === tab && !detail && !searching) { try { $('view').scrollTo({ top: 0, behavior: 'smooth' }); } catch (x) { $('view').scrollTop = 0; } return; }
    setTab(b.dataset.tab);
  };

  document.addEventListener('input', function (e) {
    var id = e.target.id;
    if (id === 'fAmt' || id === 'budget' || id === 'alCalc' || id === 'xAmt' || id === 'cbAmt' || id === 'introBudget' || id === 'spAmt' || e.target.classList.contains('cbi')) { var n = String(e.target.value).replace(/[^0-9]/g, '').slice(0, 11); e.target.value = n ? won(parseInt(n, 10)) : ''; }
    if (id === 'alCalc') { var ac = num(e.target.value), as = alShare(ac); $('alOut').innerHTML = ac ? '용돈으로 <b>' + won(as) + '원</b>, 가계에 <b>' + won(ac - as) + '원</b>입니다.' : '들어온 금액을 적어 보세요.'; }
    if (id === 'fAmt' || id === 'fMemo') alForm();
    if (id === 'startDay' || id === 'xDay') e.target.value = String(e.target.value).replace(/[^0-9]/g, '').slice(0, 2);
    if (e.target.classList.contains('cbi')) paintBudgetSum();
    if (id === 'shotDate' && shots) { var sd = e.target.value.split('-'); if (sd.length === 3) { shots.items.forEach(function (x) { if (!x.noDate) return; x.dateSet = true; var o = new Date(x.t.ts); x.t.ts = new Date(+sd[0], +sd[1] - 1, +sd[2], o.getHours(), o.getMinutes()).getTime(); }); remarkDups(shots.items); paintShots(); } }
    if (id === 'q') { q = e.target.value; $('results').innerHTML = results(); }
    if (id === 'fMemo' && form && form._new && !form._catTouched && form.type === 'out') {
      var m = e.target.value.trim(), g = S.rules[m] || window.Parser.guessCategory(m);
      if (g !== '기타') g = mapCat('out', g, form.who, m);
      if (g !== '기타' && g !== form.cat && S.cats.out.some(function (c) { return c[0] === g; })) { form.cat = g; $('fCats').innerHTML = chipRow('cat', catsFor('out', g), g); }
    }
    if (id === 'fMemo' && form) { var sg = $('fSug'); if (sg) sg.innerHTML = memoMatch(e.target.value.trim()); }
    if (id === 'fTs' && form) { var ts = new Date(e.target.value).getTime(); if (!isNaN(ts)) { form.ts = ts; var dc = $('fDates'); if (dc) dc.outerHTML = dateChips(); } }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter') return;
    if (e.target.id === 'fAmt') { e.preventDefault(); $('fMemo').focus(); }
    else if (e.target.id === 'fMemo') { e.preventDefault(); e.target.blur(); }
    else if (e.target.id === 'sPw') { e.preventDefault(); login(false); }
  });

  document.addEventListener('click', function (e) {
    if (pressed) { pressed = false; if (e.target.closest('.tx[data-id]')) return; }
    var el = e.target.closest('[data-do],[data-cday],[data-shop],[data-shot],[data-who],[data-me],[data-id],[data-pending],[data-act],[data-v],[data-add],[data-day],[data-memo],[data-cat],[data-catdel],[data-fixdel],[data-ruledel],[data-namefixdel],[data-theme-v],[data-big]');
    if (!el) return;
    var d = el.dataset;
    if (d.do) { var di = d.do.indexOf(':'), dn = di < 0 ? d.do : d.do.slice(0, di); if (DO[dn]) DO[dn](di < 0 ? '' : d.do.slice(di + 1), el); return; }
    if (d.shot && shots) {
      var si = shots.items[+d.shot];
      if (si.noAmt) { toast('금액을 못 읽었습니다. 오른쪽 ✎ 로 금액을 적어 주세요'); return; }
      si.on = !si.on;
      paintShots();
      return;
    }
    if (sel && d.id && el.classList.contains('tx')) {
      if (sel[d.id]) delete sel[d.id]; else sel[d.id] = 1;
      el.classList.toggle('sel', !!sel[d.id]); paintSel(); return;
    }
    if (d.who) { sel = null; who = d.who; render(); return; }
    if (d.me) { S.me = d.me; save(); render(); toast('이 휴대폰은 ' + S.me + ' 것으로 정했습니다'); return; }
    if (d.id) { var t = S.tx.filter(function (x) { return x.id === d.id; })[0]; if (t) editTx(t); return; }
    if (d.pending) { editTx(S.pending[+d.pending], +d.pending); return; }
    if (d.cat) { sel = null; if (!detail) backScroll = $('view').scrollTop; detail = { cat: d.cat }; render(); $('view').scrollTop = 0; return; }
    if (d.cday) { sel = null; calDay = +d.cday; var sc = $('view').scrollTop; render(); $('view').scrollTop = sc; return; }
    if (d.shop) { detail = null; sel = null; tab = 'list'; searching = true; q = d.shop; render(); $('view').scrollTop = 0; return; }
    if (d.add !== undefined && form) { var a = $('fAmt'), v = +d.add ? num(a.value) + (+d.add) : 0; a.value = v ? won(v) : ''; alForm(); return; }
    if (d.day !== undefined && form) {
      var old = new Date(form.ts), base = new Date(day0(Date.now()) - (+d.day) * DAY + DAY / 2);
      form.ts = new Date(base.getFullYear(), base.getMonth(), base.getDate(), old.getHours(), old.getMinutes()).getTime();
      $('fTs').value = localISO(form.ts); $('fDates').outerHTML = dateChips(); return;
    }
    if (d.memo && form) {
      var src = S.tx.filter(function (x) { return x.id === d.memo; })[0];
      if (src) {
        $('fMemo').value = src.memo; form.cat = src.cat; form.method = src.method; form._catTouched = true;
        $('fCats').innerHTML = chipRow('cat', catsFor(form.type, form.cat), form.cat);
        Array.prototype.forEach.call(document.querySelectorAll('#sheet [data-g=method] .chip'), function (c) { c.classList.toggle('on', c.dataset.v === src.method); });
        alForm();
        if (!num($('fAmt').value)) $('fAmt').focus();
      }
      return;
    }
    if (d.v && (form || fixForm)) {
      var g = el.parentNode.dataset.g;
      if (g === 'type') { form.type = d.v; form.cat = d.v === 'in' ? S.cats.in[0][0] : defOut(); form._catTouched = false; $('fCats').innerHTML = chipRow('cat', catsFor(d.v, form.cat), form.cat); if (form._new) $('fSug').innerHTML = memoChips(); }
      else if (g === 'xtype') { fixForm.type = d.v; fixForm.cat = (d.v === 'in' ? S.cats.in : S.cats.out)[0][0]; $('xCats').innerHTML = chipRow('xcat', d.v === 'in' ? S.cats.in : S.cats.out, fixForm.cat); }
      else if (g && g.charAt(0) === 'x' && fixForm) fixForm[g.slice(1)] = d.v;
      else if (form) { form[g] = d.v; if (g === 'cat') form._catTouched = true; if (g === 'who' && isAlCat(form.type === 'in' ? 'in' : 'out', form.cat)) { followWho(form); $('fCats').innerHTML = chipRow('cat', catsFor(form.type, form.cat), form.cat); } if (g === 'excl') { var eh = $('exclHelp'); if (eh) eh.hidden = d.v !== '1'; } }
      Array.prototype.forEach.call(el.parentNode.children, function (c) { c.classList.toggle('on', c === el); });
      if (form) alForm();
      return;
    }
    if (d.catdel) { var p = d.catdel.split(':'), arr = S.cats[p[0]]; if (arr.length <= 1) { toast('분류는 하나 이상 있어야 합니다'); return; } arr.splice(+p[1], 1); touchMeta(); save(); render(); syncSoon(); return; }
    if (d.fixdel) { var fi = +d.fixdel, f = S.fixed[fi]; ask('「' + f.name + '」' + eul(f.name) + ' 지울까요? 이미 들어간 내역은 남습니다.', '지우기', function () { S.fixed.splice(fi, 1); touchMeta(); save(); closeSheet(); render(); syncSoon(); }, true); return; }
    if (d.ruledel) { delete S.rules[d.ruledel]; touchMeta(); save(); render(); syncSoon(); return; }
    if (d.namefixdel !== undefined) { S.fixes[d.namefixdel] = ''; touchMeta(); save(); render(); syncSoon(); return; }
    if (d.themeV) { S.theme = d.themeV; save(); applyLook(); render(); return; }
    if (d.big !== undefined) { S.big = d.big === '1'; save(); applyLook(); render(); return; }

    if (ACT[d.act]) { ACT[d.act](el, d); return; }
    switch (d.act) {
      case 'close': dismiss(); break;
      case 'pickfile': closeSheet(); pickFile(); break;
      case 'addone': closeSheet(); $('fab').onclick(); break;
      case 'savetx': saveForm(false); break;
      case 'savemore': saveForm(true); break;
      case 'copytx':
        var c = JSON.parse(JSON.stringify(form)); ['_new', '_pending', '_cat0', '_neg', '_catTouched', '_ts0', '_shot', 'excl', 'raw', 'src', 'auto', 'fix', 'd', 'nt', 'shot', 'a0', 'n0', 'pt'].forEach(function (k) { delete c[k]; });
        c.id = uid(); c.ts = Date.now(); c.auto = false; S.tx.push(touch(c)); save(); closeSheet(); cur = periodOf(new Date()); render(); toast('오늘 날짜로 하나 더 적었습니다'); syncSoon();
        break;
      case 'deltx':
        if (form._pending != null) { var pi = form._pending, gone = S.pending.splice(pi, 1)[0]; save(); closeSheet(); render(); toast('버렸습니다', '되돌리기', function () { S.pending.splice(pi, 0, gone); save(); render(); }); if (S.pending.length) showPending(); }
        else { var id = form.id; ask('이 내역을 지울까요?', '지우기', function () { removeTx(id); }, true); }
        break;
      case 'yes': var cb = askCb; closeAsk(); if (cb) cb(); break;
      case 'no': closeAsk(); break;
      case 'toastact': var fn = toastFn; $('toast').hidden = true; toastFn = null; if (fn) fn(); break;
      case 'pending': showPending(); break;
      case 'detailoff': detail = null; sel = null; render(); $('view').scrollTop = backScroll; break;
      case 'gostats': setTab('stats'); break;
      case 'catbudget':
        if (!detail) break;
        var cbv = num($('cbAmt').value);
        if (cbv > 0) S.catBudget[detail.cat] = cbv; else delete S.catBudget[detail.cat];
        touchMeta(); save(); render(); syncSoon();
        toast(cbv > 0 ? detail.cat + ' 예산을 ' + won(cbv) + '원으로 정했습니다' : '이 분류의 예산을 없앴습니다'); break;
      case 'seloff': selOff(); break;
      case 'selall':
        var rows = document.querySelectorAll('#view .tx[data-id]'), full = selIds().length >= rows.length;
        sel = {}; Array.prototype.forEach.call(rows, function (r) { if (!full) sel[r.dataset.id] = 1; r.classList.toggle('sel', !full); });
        paintSel(); break;
      case 'seldel':
        var ids = selIds(); if (!ids.length) break;
        ask('고른 ' + ids.length + '건을 지울까요?', ids.length + '건 지우기', function () { removeMany(ids); }, true); break;
      case 'pickshots': closeSheet(); pickShots(); break;
      case 'addshots': if (shots) addShots(); break;
      case 'shotall': if (shots) { var allOn = shotCount() === shotCan(); shots.items.forEach(function (x) { x.on = !allOn && !x.noAmt; }); paintShots(); } break;
      case 'shottext': if (shots) share('캡처에서 읽은 글자', window.Shots.textOf(shots.data)); break;
      case 'filesend': if (fileFail) share('파일을 읽지 못함', '[영등포에서 살아남기 ' + (myVer() || '') + '] 파일을 읽지 못함\n까닭: ' + fileFail.msg + '\n' + window.Files.shape(fileFail.name, fileFail.bytes)); break;
      case 'clearpending': ask('확인할 알림을 모두 버릴까요?', '모두 버리기', function () { S.pending = []; save(); closeSheet(); render(); }, true); break;
      case 'clearcat': catF = ''; render(); break;
      case 'searchoff': searching = false; q = ''; render(); break;
      case 'quiet': S.quietUntil = Date.now() + 3 * DAY; save(); render(); break;
      case 'impquiet': S.impQuiet = Date.now() + 3 * DAY; save(); render(); break;
      case 'goset': setTab('set'); break;
      case 'listen': N.openListenerSettings(); break;
      case 'appinfo': N.openAppInfo(); break;
      case 'names':
        var n0 = $('p0').value.trim(), n1 = $('p1').value.trim();
        if (!n0 || !n1 || n0 === n1) { toast('서로 다른 이름 두 개를 적어 주세요'); break; }
        var old2 = S.people.slice();
        S.tx.concat(S.pending).forEach(function (t) { var w = t.who === old2[0] ? n0 : t.who === old2[1] ? n1 : t.who; if (w !== t.who) { t.who = w; nudge(t); } });   /* touch 로 하면, 다른 기기에서 방금 고치고 아직 못 받은 것을 이 기기의 옛 값이 덮는다 */
        old2.forEach(function (o, k) { var nn = [n0, n1][k]; delete S.was[nn]; if (o !== nn) S.was[o] = nn; }); [n0, n1].forEach(function (x) { delete S.was[x]; });
        S.fixed.forEach(function (f) { f.who = f.who === old2[0] ? n0 : f.who === old2[1] ? n1 : f.who; });
        /* 용돈(이름) 분류도 함께 바꾼다. 두 이름을 서로 맞바꿀 수도 있어 한 번에 옮긴다. */
        var alTo = {}; alTo[alName(old2[0])] = alName(n0); alTo[alName(old2[1])] = alName(n1);
        ['out', 'in'].forEach(function (k) { S.cats[k].forEach(function (c) { c[0] = alTo[c[0]] || c[0]; }); });
        /* 용돈 분류의 이름을 따로 바꿔 둔 것(catMap)도 새 이름에서 찾아가게 */
        var cm2 = {}; for (var mk in S.catMap) { var mi = mk.indexOf(':'), mn = mk.slice(mi + 1); cm2[mk.slice(0, mi + 1) + (alTo[mn] || mn)] = alTo[S.catMap[mk]] || S.catMap[mk]; } S.catMap = cm2;
        S.tx.concat(S.pending).forEach(function (t) { if (alTo[t.cat] && alTo[t.cat] !== t.cat) { t.cat = alTo[t.cat]; nudge(t); } });
        S.fixed.forEach(function (f) { f.cat = alTo[f.cat] || f.cat; });
        var cb2 = {}; for (var ck in S.catBudget) cb2[alTo[ck] || ck] = S.catBudget[ck]; S.catBudget = cb2; catF = '';
        S.me = S.me === old2[0] ? n0 : n1; who = '전체';
        S.people = [n0, n1]; touchMeta(); save(); render(); toast('이름을 바꿨습니다'); syncSoon();
        break;
      case 'budget':
        var sd = Math.max(1, Math.min(28, num($('startDay').value) || 1));
        S.budget = num($('budget').value); S.startDay = sd; cur = periodOf(new Date());
        touchMeta(); save(); render(); toast('저장했습니다'); syncSoon();
        break;
      case 'fixadd': editFixed(); break;
      case 'fixsave':
        var nm = $('xName').value.trim(), am = num($('xAmt').value), dy = Math.max(1, Math.min(31, num($('xDay').value) || 1));
        if (!nm || !am) { toast('이름과 금액을 적어 주세요'); break; }
        if (fixForm.idx != null && S.fixed[fixForm.idx]) {
          var fo = S.fixed[fixForm.idx];
          fo.name = nm; fo.amount = am; fo.day = dy; fo.cat = fixForm.cat; fo.method = fixForm.method; fo.who = fixForm.who; fo.type = fixForm.type;
          touchMeta(); runFixed(); save(); closeSheet(); render(); syncSoon(); toast('고쳤습니다');
          break;
        }
        S.fixed.push({ id: uid(), name: nm, amount: am, day: dy, cat: fixForm.cat, method: fixForm.method, who: fixForm.who, type: fixForm.type, from: day0(Date.now()) });
        touchMeta(); var made = runFixed(); save(); closeSheet(); render(); syncSoon(); toast(made ? '저장했고, 이번 달 치를 내역에 넣었습니다' : '저장했습니다. ' + (dy < new Date().getDate() ? '다음 달 ' : '') + dy + '일부터 내역에 들어갑니다');
        break;
      case 'catadd-out': case 'catadd-in':
        var kind = d.act.slice(7), cn = $('cName').value.trim(), ci = $('cIcon').value.trim() || '🏷️';
        if (!cn) { toast('분류 이름을 적어 주세요'); break; }
        if (allCats().some(function (x) { return x[0] === cn; })) { toast('이미 있는 분류입니다'); break; }
        S.cats[kind].push([cn, ci]); touchMeta(); save(); render(); syncSoon(); toast('「' + cn + '」 분류를 더했습니다');
        break;
      case 'catreset': ask('분류를 처음 모습(생활비 · 고정비 · 용돈)으로 되돌릴까요? 없어지는 분류의 내역은 이 셋으로 옮깁니다.', '되돌리기', function () { S.cat3 = 0; settle3(); touchMeta(); save(); render(); syncSoon(); }); break;
      case 'probe':
        var txt = $('probe').value.trim(), p2 = txt ? window.Parser.parseNotification({ pkg: '메시지', title: '', text: txt }) : null;
        $('probeOut').innerHTML = !txt ? '' : !p2 ? '<p class="help">돈이 오간 알림으로 보지 않았습니다. 결제 알림인데 이렇게 나오면 이 글을 보내 주세요.</p>'
          : '<div class="raw" style="margin-top:10px">금액: ' + won(p2.amount) + '원' + (p2.cancel ? ' (취소)' : '') + '\n구분: ' + (p2.type === 'in' ? '들어온 돈' : '나간 돈') + '\n가게: ' + esc(p2.merchant || '(못 찾음)') + '\n분류: ' + esc(p2.cat) + '\n수단: ' + esc(p2.method) + (p2.issuer ? ' · ' + esc(p2.issuer) : '') + '\n' + (p2.sure ? '→ 자동으로 적습니다' : '→ 확인할 알림으로 보냅니다') + '</div>';
        break;
      case 'sharelog': share('알림 원문', S.log.map(function (l) { return '[' + l.pkg + ']\n' + l.title + '\n' + l.text; }).join('\n\n-----\n\n')); break;
      case 'clearlog': S.log = []; save(); render(); break;
      case 'csv': saveAs('영등포에서-살아남기-' + stamp() + '.csv', 'text/csv', '\uFEFF' + csv()); break;
      case 'backup': saveAs('영등포에서-살아남기-보관-' + stamp() + '.json', 'application/json', backupText()); break;
      case 'backupshare': share('영등포에서-살아남기-보관.json', backupText()); break;
      case 'restore': var rt = $('restore').value.trim(); if (!rt) { toast('보관 파일의 글을 붙여 넣어 주세요'); break; } ask('붙여 넣은 내역을 지금 내역에 합칠까요?', '합치기', function () { restore(rt); }); break;
      case 'login': login(false); break;
      case 'signup': login(true); break;
      case 'showpw': var pw = $('sPw'); pw.type = pw.type === 'password' ? 'text' : 'password'; el.textContent = pw.type === 'password' ? '보기' : '숨김'; break;
      case 'resetpw':
        var em = $('sEmail').value.trim(); if (!em) { toast('위 칸에 이메일을 먼저 적어 주세요'); break; }
        window.Sync.resetPassword(em).then(function () { toast('비밀번호를 다시 정하는 메일을 보냈습니다'); }).catch(function (er) { toast(window.Sync.nice(er.message)); });
        break;
      case 'syncnow': doSync(true); break;
      case 'logout': ask('로그아웃할까요? 이 휴대폰에 있는 내역은 그대로 남습니다.', '로그아웃', function () { S.sync = null; syncMsg = ''; syncErr = false; save(); render(); }); break;
    }
  });

  window.onNativeResume = function () { if (swapScreens()) return; lookScreens(); dailySnap(); ingest(); runFixedSoon(); if (remindWait && N.notifOk && N.notifOk()) window.onNativeNotif(true); softRender(); doSync(); firstLook(); };
  var shotsOver = 0;
  window.onNativeShotsBusy = function (n, asked) { shotsOver = asked > n ? asked : 0; closeSheet(); showBusy('그림 ' + n + '장을 읽는 중입니다', '글자가 많으면 조금 걸립니다'); };
  window.onNativeShotsProgress = function (i, n, t, tt) { if (!$('busy').hidden) busyArm(); var e = $('busySub'); if (e) e.textContent = (n > 1 ? i + '번째 그림 · ' : '') + Math.min(99, Math.round((t - 1) / Math.max(1, tt) * 100)) + '%'; };
  window.onNativeShots = function () {
    var j = N && N.takeShots ? N.takeShots() : '';
    if (!j) return;
    takeShots(j);
    if (shotsOver) toast('한 번에 10장까지 읽습니다. 나머지 ' + (shotsOver - 10) + '장은 다시 올려 주세요.');
    shotsOver = 0;
  };
  window.onNativeFileBusy = function () { closeSheet(); showBusy('파일을 읽는 중입니다'); };
  window.onNativeFile = function () { var j = N && N.takeFile ? N.takeFile() : ''; if (j) takeFile(j); else hideBusy(); };
  window.onNativeSaved = function (ok) { toast(ok ? '파일로 저장했습니다' : '저장하지 못했습니다'); };
  window.onNativeBack = function () {
    if (!$('dlg').hidden) { closeAsk(); return true; }
    if (!$('busy').hidden) return true;
    if (!$('sheet').hidden) { dismiss(); return true; }
    if (sel) { selOff(); return true; }
    if (detail) { detail = null; render(); $('view').scrollTop = backScroll; return true; }
    if (searching) { searching = false; q = ''; render(); return true; }
    if (catF) { catF = ''; render(); return true; }
    if (tab !== 'list') { setTab('list'); return true; }
    return false;
  };
  if (window.matchMedia) { try { window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook); } catch (e) {} }
  /* 화면 폭이나 글꼴이 바뀌면 숫자 맞춤을 다시 한다 */
  window.addEventListener('resize', function () { document.documentElement.classList.toggle('narrow', window.innerWidth / [1, 1.14, 1.28][fontLevel()] < 300); if (document.documentElement.classList.contains('wide') !== isWide()) { document.documentElement.classList.toggle('wide', isWide()); softRender(); } fit(); });
  try { if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fit(); }); } catch (e) {}

  /* 미리보기와 시험에서 쓰는 문 */
  window.Survival = { nightly: function () { S.tidyDay = ''; var n = nightly(); save(); render(); return n; }, errs: function () { return ERRS; }, takeIn: function (n) { var r = takeIn(n); save(); render(); return r; }, state: function () { return S; }, sync: doSync, takeShots: takeShots, takeFile: takeFile };

  applyLook();
  if (broken) {
    /* 저장된 자료를 읽지 못했다. 덮어쓰기 전에 따로 두고, 자동 보관이 있으면 되살릴지 묻는다. */
    try { if (N && N.snapSave) N.snapSave('broken-' + Date.now(), broken); else localStorage.setItem('survival-broken', broken); } catch (e) {}
    noteErr('저장된 자료를 읽지 못함 (' + broken.length + '자)');
  }
  dailySnap();
  /* 두 휴대폰 가운데 가장 높은 판 번호를 같이 적어 둔다. 한쪽만 새 판으로 바꾸면 다른 쪽에 알려 준다(저장소가 비공개라 앱이 스스로 새 판을 알 수 없다). */
  /* 판 번호를 적는 것은 「설정을 고친 것」이 아니다. touchMeta 를 부르지 않는다: 부르면 새 판으로 바꾼 뒤 처음 맞출 때
     이 휴대폰의 (어쩌면 오래된) 설정이 통째로 이긴다. 맞출 때 서버와 다르면 저절로 올라간다(sync.js 의 settle). */
  if (myVer() && verNum(myVer()) > verNum(S.ver)) { S.ver = myVer(); save(); }
  if (settle3()) save();
  runFixedSoon();
  if (!shared() && nightly()) save();
  pushRemind();
  render();
  ingest();
  window.onNativeShots();
  window.onNativeFile();
  if (broken) {
    var lastSnap = snapList().filter(function (x) { return snapLabel(x.name); })[0];
    if (lastSnap) ask('저장된 내역을 읽지 못했습니다. 자동 보관해 둔 「' + snapLabel(lastSnap.name) + '」 것으로 되살릴까요?', '되살리기', function () { var o = null; try { o = JSON.parse(snapLoad(lastSnap.name)); } catch (e) {} if (o) restore(o); else toast('보관한 것을 읽지 못했습니다'); });
    else toast('저장된 내역을 읽지 못했습니다. 공유를 쓰고 있었다면 로그인하면 다시 받아옵니다.');
  }
  firstLook();
  doSync();
  setInterval(function () { if (document.hidden) return; if (shared()) doSync(); else if (S.tidyDay !== stamp() && nightly()) { save(); softRender(); } }, 30000);
  /* 여기까지 왔으면 제대로 열린 것이다. 알리지 않으면 휴대폰 쪽이 이 화면을 버리고 앱에 든 화면으로 돌아간다. */
  try { if (N && N.screensOk && !drawFail) N.screensOk(); } catch (e) {}
  lookScreens();
})();
