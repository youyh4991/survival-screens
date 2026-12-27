/* 두 휴대폰 사이 공유. Firebase 의 로그인과 Firestore 를 REST 로 쓴다. */
(function () {
  'use strict';
  var C = window.SURVIVAL_CFG || {};
  var AUTH = C.authBase || 'https://identitytoolkit.googleapis.com/v1';
  var TOKEN = C.tokenBase || 'https://securetoken.googleapis.com/v1';
  var FS = C.fsBase || 'https://firestore.googleapis.com/v1';
  var MARGIN = 5 * 60 * 1000, FULL = 3 * 86400000;

  function ready() { return !!(C.apiKey && C.projectId); }
  function root() { return 'projects/' + C.projectId + '/databases/(default)/documents'; }

  var MSG = {
    EMAIL_EXISTS: '이미 만든 계정입니다. [로그인]을 눌러 주세요.',
    EMAIL_NOT_FOUND: '없는 계정입니다. 처음이면 [처음 만들기]를 눌러 주세요.',
    INVALID_PASSWORD: '비밀번호가 다릅니다.',
    INVALID_LOGIN_CREDENTIALS: '이메일이나 비밀번호가 다릅니다.',
    INVALID_EMAIL: '이메일 모양이 아닙니다.',
    WEAK_PASSWORD: '비밀번호는 6자 이상으로 해 주세요.',
    OPERATION_NOT_ALLOWED: 'Firebase 에서 이메일 로그인이 아직 켜져 있지 않습니다.',
    TOO_MANY_ATTEMPTS_TRY_LATER: '너무 여러 번 시도했습니다. 잠시 뒤에 해 주세요.',
    PERMISSION_DENIED: 'Firebase 의 규칙이 막고 있습니다. 규칙을 확인해 주세요.',
    NOT_FOUND: 'Firebase 에 저장 공간(Firestore)이 아직 없습니다.'
  };
  function nice(code) {
    var k = String(code || '').split(/[ :]/)[0];
    return MSG[k] || ('문제가 생겼습니다: ' + code);
  }

  /* 답이 끝내 오지 않는 연결(와이파이만 잡히고 인터넷이 안 되는 곳)에서 맞추기가 영영 「맞추는 중」에 머물지 않게 60초 뒤에 끊는다. */
  function ask(url, opt) {
    var ms = C.timeout || 60000, ac = window.AbortController ? new window.AbortController() : null, tm;
    if (ac) { opt.signal = ac.signal; tm = setTimeout(function () { ac.abort(); }, ms); }
    return fetch(url, opt).then(function (r) {
      return r.text().then(function (t) { clearTimeout(tm); return { ok: r.ok, status: r.status, text: t }; });
    }).catch(function (e) {
      clearTimeout(tm);
      if (ac && ac.signal.aborted) throw new Error('Failed to fetch (timeout)');
      throw e;
    });
  }
  function post(url, body, token) {
    var h = { 'Content-Type': 'application/json' };
    if (token) h.Authorization = 'Bearer ' + token;
    return ask(url, { method: 'POST', headers: h, body: JSON.stringify(body) }).then(parse);
  }
  function get(url, token) {
    return ask(url, { headers: { Authorization: 'Bearer ' + token } }).then(function (r) {
      if (r.status === 404) return null;
      return parse(r);
    });
  }
  function parse(r) {
    var j = null;
    try { j = r.text ? JSON.parse(r.text) : null; } catch (e) {}
    if (!r.ok) {
      var e0 = Array.isArray(j) ? j[0] : j;
      var m = e0 && e0.error ? (e0.error.status && MSG[e0.error.status] ? e0.error.status : e0.error.message || e0.error.status) : 'HTTP ' + r.status;
      throw new Error(m);
    }
    return j;
  }

  /** 로그인 또는 가입. 돌려주는 것: { email, uid, refresh, idToken, exp } */
  function signIn(email, password, isNew) {
    var url = AUTH + '/accounts:' + (isNew ? 'signUp' : 'signInWithPassword') + '?key=' + C.apiKey;
    return post(url, { email: email, password: password, returnSecureToken: true }).then(function (j) {
      return { email: j.email || email, uid: j.localId, refresh: j.refreshToken, idToken: j.idToken, exp: Date.now() + (parseInt(j.expiresIn, 10) || 3600) * 1000, lastPull: 0 };
    });
  }
  function token(a) {
    if (a.idToken && a.exp > Date.now() + 60000) return Promise.resolve(a.idToken);
    return ask(TOKEN + '/token?key=' + C.apiKey, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(a.refresh)
    }).then(parse).then(function (j) {
      a.idToken = j.id_token; a.refresh = j.refresh_token || a.refresh;
      a.exp = Date.now() + (parseInt(j.expires_in, 10) || 3600) * 1000;
      return a.idToken;
    });
  }

  /* u: 고친 때. s: 올린 때(내역에만). 인터넷이 안 되는 곳에서 적은 것은 나중에 올라가므로 u 만으로 찾으면 다른 휴대폰이 놓친다. */
  function docOf(name, obj, s) {
    var f = { j: { stringValue: JSON.stringify(obj) }, u: { integerValue: String(obj.u || 0) } };
    if (s) f.s = { integerValue: String(s) };
    return { update: { name: name, fields: f } };
  }
  function clean(t) { var o = {}; for (var k in t) if (k !== 'dirty') o[k] = t[k]; return o; }

  /* ---------- 설정(예산 · 분류 · 고정 지출 · 배운 것) 맞추기 ----------
     예전에는 설정 문서를 통째로 올린 뒤에 받았다. 그래서 한 휴대폰이 예산을 바꿨는데, 다른 휴대폰이 그것을 받기 전에
     분류를 하나 더하면 예산이 옛 값으로 돌아갔다(나중에 올린 쪽이 통째로 덮음).
     이제는 먼저 받고, 「지난번에 맞춘 모습」(base)과 견줘 항목마다 바뀐 쪽을 고른 뒤에 올린다.
       · 한쪽만 바꾼 항목은 바꾼 쪽을 따른다.  · 둘 다 바꾼 항목은 더 늦게 바꾼 쪽을 따른다.
       · 분류 · 고정 지출 · 규칙은 하나하나 따로 본다(한쪽이 더하고 다른 쪽이 지워도 둘 다 반영). */
  function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function isMap(o) { return !!o && typeof o === 'object' && !Array.isArray(o); }
  function okCats(c) { return !!c && Array.isArray(c.out) && c.out.length > 0 && Array.isArray(c.in) && c.in.length > 0; }
  function okPeople(p) { return Array.isArray(p) && p.length === 2 && !!p[0] && !!p[1]; }
  function verNum(v) { var p = String(v || '').split('.'), n = 0; for (var i = 0; i < 3; i++) n = n * 100000 + (parseInt(p[i], 10) || 0); return n; }
  function verMax(a, b) { return verNum(b) > verNum(a) ? b : (a || b || ''); }
  function maxMap(a, b) { var o = {}, k; for (k in (a || {})) o[k] = +a[k] || 0; for (k in (b || {})) if ((+b[k] || 0) > (o[k] || 0)) o[k] = +b[k]; return o; }
  function metaOf(S) {
    return { budget: S.budget || 0, people: S.people, cats: S.cats, fixed: S.fixed || [], startDay: S.startDay || 1, catBudget: S.catBudget || {},
      rules: S.rules || {}, fixes: S.fixes || {}, catMap: S.catMap || {}, imp: S.imp || {}, ver: S.ver || '' };
  }
  /* 값 하나: base 가 있으면 바뀐 쪽, 둘 다 바뀌었으면 locWins 쪽 */
  function pick3(b, l, r, hasBase, locWins) {
    if (r === undefined || eq(l, r)) return l;
    if (l === undefined) return r;
    if (hasBase) { if (eq(l, b)) return r; if (eq(r, b)) return l; }
    return locWins ? l : r;
  }
  /* 이름 → 값 묶음: 열쇠마다 pick3. base 에 있었는데 한쪽에서 없어진 것은 지운 것으로 본다. */
  function merge3(base, loc, rem, locWins) {
    var out = {}, keys = {}, k;
    for (k in loc) keys[k] = 1;
    for (k in rem) keys[k] = 1;
    for (k in keys) {
      var l = loc[k], r = rem[k], v;
      if (eq(l, r)) v = l;
      else if (base) v = eq(l, base[k]) ? r : eq(r, base[k]) ? l : (locWins ? l : r);
      else v = l === undefined ? r : r === undefined ? l : (locWins ? l : r);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  /* 차례가 있는 목록(분류, 고정 지출): 하나하나는 merge3, 차례는 차례를 바꾼 쪽을 따르고 다른 쪽에만 있는 것은 뒤에 붙인다. */
  function mergeList(base, loc, rem, keyOf, locWins) {
    if (!Array.isArray(rem)) return loc;
    var toMap = function (a) { var m = {}; (a || []).forEach(function (x) { if (x) m[keyOf(x)] = x; }); return m; };
    var ord = function (a) { return (a || []).filter(Boolean).map(keyOf); };
    var m = merge3(base ? toMap(base) : null, toMap(loc), toMap(rem), locWins);
    var locFirst = base ? !eq(ord(loc), ord(base)) : locWins, out = [], seen = {};
    ord(locFirst ? loc : rem).concat(ord(locFirst ? rem : loc)).forEach(function (k) { if (m[k] !== undefined && !seen[k]) { seen[k] = 1; out.push(m[k]); } });
    return out;
  }
  function nameOf(c) { return String(c[0]); }
  function idOf(f) { return String(f.id); }
  /* 지난번에 맞춘 모습(base)이 있을 때 */
  function mergeMeta(base, L, R, locWins) {
    var o = {};
    o.budget = +pick3(base.budget, L.budget, typeof R.budget === 'number' ? R.budget : undefined, true, locWins) || 0;
    o.startDay = pick3(base.startDay, L.startDay, R.startDay || undefined, true, locWins);
    o.people = pick3(base.people, L.people, okPeople(R.people) ? R.people : undefined, true, locWins);
    var bc = okCats(base.cats) ? base.cats : null;
    o.cats = okCats(R.cats) ? { out: mergeList(bc && bc.out, L.cats.out, R.cats.out, nameOf, locWins), in: mergeList(bc && bc.in, L.cats.in, R.cats.in, nameOf, locWins) } : L.cats;
    if (!okCats(o.cats)) o.cats = L.cats;
    o.fixed = mergeList(Array.isArray(base.fixed) ? base.fixed : null, L.fixed, R.fixed, idOf, locWins);
    ['catBudget', 'rules', 'fixes', 'catMap'].forEach(function (k) { o[k] = isMap(R[k]) ? merge3(isMap(base[k]) ? base[k] : null, L[k], R[k], locWins) : L[k]; });
    o.imp = maxMap(L.imp, isMap(R.imp) ? R.imp : null);
    o.ver = verMax(L.ver, R.ver);
    return o;
  }
  /* 지난번에 맞춘 모습이 없을 때(새 판으로 바꾼 뒤 처음, 로그인한 뒤 처음): 예전처럼 한쪽 것을 통째로 따른다.
     이 휴대폰에서 고쳐 놓고 아직 못 올린 것이 있으면 이 휴대폰 것, 아니면 더 늦게 고친 쪽. 배운 것(규칙 · 고친 이름)만 둘을 합친다. */
  function firstMerge(L, R, takeRemote) {
    var o = {};
    o.budget = takeRemote ? (+R.budget || 0) : L.budget;
    o.startDay = (takeRemote && R.startDay) || L.startDay;
    o.people = takeRemote && okPeople(R.people) ? R.people : L.people;
    o.cats = takeRemote && okCats(R.cats) ? R.cats : L.cats;
    o.fixed = takeRemote && Array.isArray(R.fixed) ? R.fixed : L.fixed;
    o.catBudget = takeRemote && isMap(R.catBudget) ? R.catBudget : L.catBudget;
    ['rules', 'fixes', 'catMap'].forEach(function (k) { o[k] = isMap(R[k]) ? merge3(null, L[k], R[k], !takeRemote) : L[k]; });
    o.imp = maxMap(L.imp, isMap(R.imp) ? R.imp : null);
    o.ver = verMax(L.ver, R.ver);
    return o;
  }
  function applyMeta(S, M) {
    if (!eq(S.people, M.people) && okPeople(M.people)) { var i = S.people.indexOf(S.me);
      /* 다른 기기에서 이름을 바꿨다. 옛 이름으로 적힌 내역을 새 이름으로 옮길 수 있게 적어 둔다(app.js 의 fixWho). */
      S.people.forEach(function (o, k) { var n = M.people[k]; if (o !== n) { S.was = S.was || {}; S.was[o] = n; } });
      S.people = M.people; S.me = M.people[i < 0 ? 0 : i]; }
    S.cats = M.cats; S.fixed = M.fixed; S.startDay = M.startDay || S.startDay; S.catBudget = M.catBudget; S.rules = M.rules; S.fixes = M.fixes;
    S.catMap = M.catMap; S.imp = M.imp; S.ver = M.ver; S.budget = M.budget || 0;
  }
  /* 받은 설정(R)과 이 휴대폰의 설정을 맞춰 S 에 넣는다. 서버에 올릴 것이 있으면 { doc, base } 를, 없으면 null 을 돌려준다. */
  function settle(S, a, R) {
    var L = metaOf(S);
    if (!isMap(R)) {
      if (!S.metaDirty) return null;
      var u0 = S.metaU || Date.now();
      return { doc: docBody(L, u0, u0), base: clone(L), u: u0, prev: { u: S.metaU || 0, dirty: true } };
    }
    /* c: 설정을 마지막으로 「고친」 때(올린 때 u 와 다르다. 나중에 올렸다고 나중에 고친 것은 아니다). 둘 다 고친 항목은 c 가 늦은 쪽을 따른다. */
    var rc = +R.c || +R.u || 0, lc = S.metaDirty ? (S.metaU || 0) : 0;
    var M = a.metaBase ? mergeMeta(a.metaBase, L, R, lc > rc) : firstMerge(L, R, !S.metaDirty && (R.u || 0) > (S.metaU || 0));
    applyMeta(S, M);
    M = clone(metaOf(S));
    var Rn = metaOf({ budget: +R.budget || 0, people: R.people, cats: R.cats, fixed: R.fixed, startDay: R.startDay, catBudget: R.catBudget, rules: R.rules, fixes: R.fixes, catMap: R.catMap, imp: R.imp, ver: R.ver });
    if (eq(M, Rn) && R.v >= 2) { S.metaU = R.u || 0; S.metaDirty = false; a.metaBase = M; return null; }
    var u = Math.max(Date.now(), (R.u || 0) + 1), prev = { u: S.metaU || 0, dirty: !!S.metaDirty };
    /* 올리다 끊겨도, 방금 받은 것(R)까지는 이 휴대폰에 들어왔으므로 그것을 「맞춘 모습」으로 둔다. 올리기가 끝나면 settled 가 M 으로 바꾼다. */
    a.metaBase = clone(Rn);
    S.metaU = u; S.metaDirty = true;
    return { doc: docBody(M, u, Math.max(lc, rc)), base: M, u: u, prev: prev };
  }
  /* 올리기가 끝난 뒤. ok: 올라갔다. 아니면: 못 올렸다. 그동안 사용자가 설정을 또 고쳤으면(metaU 가 달라짐) 그대로 둔다.
     못 올렸을 때 「고친 때」를 맞추기 전으로 되돌린다. 안 그러면 이 휴대폰에서 고친 적이 없는데도 방금 고친 것처럼 남아,
     다음에 맞출 때 다른 휴대폰이 그 전에 고친 것을 이긴다. */
  function settled(S, a, push, ok) {
    if (!push) return;
    if (ok) { a.metaBase = push.base; if (S.metaU === push.u) S.metaDirty = false; }
    else if (S.metaU === push.u && push.prev) { S.metaU = push.prev.u; S.metaDirty = push.prev.dirty; }
  }
  function docBody(M, u, c) { var o = { u: u, c: c || u, v: 2 }; for (var k in M) o[k] = M[k]; return o; }

  /* 받은 내역(문서들)을 S.tx 에 합친다. 고친 때(u)가 늦은 쪽이 이긴다. 돌려주는 것: 받은 건수
       · 같은 때면 서버 것: 두 휴대폰이 저절로 똑같이 만든 고정 지출이 서로 다른 채로 남지 않게.
       · 이 휴대폰 것이 더 늦은데 올릴 표시가 없으면 다시 올린다(예전 판이 옛 내역으로 덮은 것을 되돌림). */
  function takeRows(S, a, rows) {
    var byId = {}, down = 0, now = Date.now();
    S.tx.forEach(function (x, i) { byId[x.id] = i; });
    (rows || []).forEach(function (r) {
      if (!r.document || !r.document.fields || !r.document.fields.j) return;
      var t, f = r.document.fields;
      try { t = JSON.parse(f.j.stringValue); } catch (e) { return; }
      if (!t || !t.id) return;
      /* 시계가 앞서 간 휴대폰의 때를 그대로 기억하면 그 뒤의 것을 놓친다. 지금보다 뒤로는 가지 않는다. */
      a.lastPull = Math.max(a.lastPull || 0, Math.min(now, +t.u || 0));
      a.lastS = Math.max(a.lastS || 0, Math.min(now, +(f.s && f.s.integerValue) || 0));
      var i = byId[t.id], x = S.tx[i], tu = +t.u || 0, xu = x ? +x.u || 0 : 0;
      if (i === undefined) { S.tx.push(t); byId[t.id] = S.tx.length - 1; down++; }
      else if (tu > xu) { S.tx[i] = t; down++; }
      else if (tu === xu) { if (eq(clean(x), t)) delete x.dirty; else { S.tx[i] = t; down++; } }
      else if (!x.dirty) x.dirty = 1;
    });
    return down;
  }

  /**
   * S 를 서버와 맞춘다. 남이 고친 내역을 먼저 받아 합치고, 설정을 맞추고, 이 휴대폰에서 고친 것을 올린다.
   * (먼저 올리면, 오래 못 맞춘 휴대폰의 옛 내역이 그 사이 다른 휴대폰에서 고친 것을 덮는다.)
   * 돌려주는 것: { up, down } (올린 건수, 받은 건수)
   */
  function sync(S) {
    var a = S.sync, tk, up = 0, down = 0;
    var base = root() + '/users/' + a.uid;
    /* 새 판으로 바꾼 뒤 처음, 그리고 사흘에 한 번은 통째로 받아 놓친 것이 없게 한다. */
    var full = !(a.fullAt && Date.now() - a.fullAt >= 0 && Date.now() - a.fullAt < FULL);
    function pull(field, last) {
      return post(FS + '/' + base + ':runQuery', { structuredQuery: { from: [{ collectionId: 'tx' }], where: { fieldFilter: { field: { fieldPath: field }, op: 'GREATER_THAN', value: { integerValue: String(full ? -1 : Math.max(0, (last || 0) - MARGIN)) } } } } }, tk);
    }
    return token(a).then(function (t) {
      tk = t;
      return Promise.all([pull('u', a.lastPull), full ? [] : pull('s', a.lastS).catch(function (e) {
        /* 연결이 끊긴 것이면 이번 맞추기를 그만둔다. 그냥 넘어가면 「어디까지 받았는지」만 앞으로 가서 그 사이 올라온 것을 놓친다.
           서버가 이 찾기를 받아 주지 않는 것이면(색인 등) 고친 때로만 찾되, 어디까지 받았는지는 그대로 둔다. */
        if (/Failed to fetch|NetworkError|Load failed/i.test(e.message)) throw e;
        return null;
      })]);
    }).then(function (two) {
      var s0 = a.lastS || 0;
      down = takeRows(S, a, (two[0] || []).concat(two[1] || []));
      if (two[1] === null) a.lastS = s0;
      if (full) a.fullAt = Date.now();
      return get(FS + '/' + base + '/meta/settings', tk);
    }).then(function (doc) {
      var R = null;
      if (doc && doc.fields && doc.fields.j) { try { R = JSON.parse(doc.fields.j.stringValue); } catch (e) {} }
      var push = settle(S, a, R);
      var dirty = S.tx.filter(function (x) { return x.dirty; });
      var snap = dirty.map(function (x) { return x.u; });
      var writes = dirty.map(function (x) { return docOf(base + '/tx/' + x.id, clean(x), Date.now()); });
      if (push) writes.push(docOf(base + '/meta/settings', push.doc));
      var chain = Promise.resolve();
      for (var i = 0; i < writes.length; i += 400) (function (part) {
        chain = chain.then(function () { return post(FS + '/' + root() + ':commit', { writes: part }, tk); });
      })(writes.slice(i, i + 400));
      return chain.then(function () {
        dirty.forEach(function (x, i) { if (x.u === snap[i]) delete x.dirty; });
        settled(S, a, push, true);
        up = dirty.length;
        return { up: up, down: down };
      }, function (e) { settled(S, a, push, false); throw e; });
    });
  }

  function resetPassword(email) {
    return post(AUTH + '/accounts:sendOobCode?key=' + C.apiKey, { requestType: 'PASSWORD_RESET', email: email });
  }

  window.Sync = { ready: ready, signIn: signIn, sync: sync, nice: nice, resetPassword: resetPassword, _t: { mergeMeta: mergeMeta, firstMerge: firstMerge, settle: settle, settled: settled, metaOf: metaOf, verMax: verMax, takeRows: takeRows } };
})();
