/* 파일에서 내역 읽기: 뱅크샐러드 엑셀(.xlsx), 카드사 · 은행의 표(CSV, 엑셀), 이 앱의 보관 파일(JSON).
   브라우저와 node 양쪽에서 쓴다. 파일은 휴대폰 안에서만 읽는다. */
(function (root) {
  'use strict';

  /* ---------- 압축 풀기 (deflate, RFC 1951) ---------- */
  function Tree() { this.table = new Uint16Array(16); this.trans = new Uint16Array(288); }
  var sltree = new Tree(), sdtree = new Tree(), codeTree = new Tree();
  var lenBits = new Uint8Array(30), lenBase = new Uint16Array(30), distBits = new Uint8Array(30), distBase = new Uint16Array(30);
  var CLC = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  var lens = new Uint8Array(288 + 32), offs = new Uint16Array(16);
  function bitsBase(bits, base, delta, first) {
    var i, sum;
    for (i = 0; i < delta; ++i) bits[i] = 0;
    for (i = 0; i < 30 - delta; ++i) bits[i + delta] = (i / delta) | 0;
    for (sum = first, i = 0; i < 30; ++i) { base[i] = sum; sum += 1 << bits[i]; }
  }
  function buildTree(t, l, off, num) {
    var i, sum;
    for (i = 0; i < 16; ++i) t.table[i] = 0;
    for (i = 0; i < num; ++i) t.table[l[off + i]]++;
    t.table[0] = 0;
    for (sum = 0, i = 0; i < 16; ++i) { offs[i] = sum; sum += t.table[i]; }
    for (i = 0; i < num; ++i) if (l[off + i]) t.trans[offs[l[off + i]]++] = i;
  }
  (function () {
    var i;
    for (i = 0; i < 7; ++i) sltree.table[i] = 0;
    sltree.table[7] = 24; sltree.table[8] = 152; sltree.table[9] = 112;
    for (i = 0; i < 24; ++i) sltree.trans[i] = 256 + i;
    for (i = 0; i < 144; ++i) sltree.trans[24 + i] = i;
    for (i = 0; i < 8; ++i) sltree.trans[24 + 144 + i] = 280 + i;
    for (i = 0; i < 112; ++i) sltree.trans[24 + 144 + 8 + i] = 144 + i;
    for (i = 0; i < 5; ++i) sdtree.table[i] = 0;
    sdtree.table[5] = 32;
    for (i = 0; i < 32; ++i) sdtree.trans[i] = i;
    bitsBase(lenBits, lenBase, 4, 3); bitsBase(distBits, distBase, 2, 1);
    lenBits[28] = 0; lenBase[28] = 258;
  })();
  function inflate(src, size) {
    var d = { s: src, i: 0, tag: 0, n: 0, out: new Uint8Array(size), o: 0 };
    function need() { while (d.n < 24) { d.tag |= (d.s[d.i++] || 0) << d.n; d.n += 8; } }
    function bits(num, base) { if (!num) return base; need(); var v = d.tag & (0xffff >>> (16 - num)); d.tag >>>= num; d.n -= num; return v + base; }
    function sym(t) { need(); var sum = 0, cur = 0, len = 0, tag = d.tag; do { cur = 2 * cur + (tag & 1); tag >>>= 1; ++len; sum += t.table[len]; cur -= t.table[len]; } while (cur >= 0 && len < 16); d.tag = tag; d.n -= len; return t.trans[sum + cur]; }
    function put(b) { if (d.o >= d.out.length) { var bigger = new Uint8Array(Math.max(1024, d.out.length * 2)); bigger.set(d.out); d.out = bigger; } d.out[d.o++] = b; }
    function block(lt, dt) {
      for (;;) {
        var s = sym(lt);
        if (s === 256) return;
        if (s < 256) { put(s); continue; }
        s -= 257;
        var length = bits(lenBits[s], lenBase[s]), dist = sym(dt), from = d.o - bits(distBits[dist], distBase[dist]);
        if (from < 0) throw new Error('압축이 깨졌습니다');
        for (var k = from; k < from + length; ++k) put(d.out[k]);
        if (d.i > d.s.length + 4) throw new Error('압축이 깨졌습니다');
      }
    }
    var last, lt = new Tree(), dt = new Tree();
    do {
      last = bits(1, 0);
      var type = bits(2, 0);
      if (type === 0) {
        while (d.n >= 8) { d.i--; d.n -= 8; }
        d.n = 0; d.tag = 0;
        var len = d.s[d.i] | (d.s[d.i + 1] << 8); d.i += 4;
        for (var k = 0; k < len; k++) put(d.s[d.i++]);
      } else if (type === 1) block(sltree, sdtree);
      else if (type === 2) {
        var hlit = bits(5, 257), hdist = bits(5, 1), hclen = bits(4, 4), i, num;
        for (i = 0; i < 19; ++i) lens[i] = 0;
        for (i = 0; i < hclen; ++i) lens[CLC[i]] = bits(3, 0);
        buildTree(codeTree, lens, 0, 19);
        for (num = 0; num < hlit + hdist;) {
          var s2 = sym(codeTree), rep;
          if (s2 === 16) { var prev = lens[num - 1]; for (rep = bits(2, 3); rep; --rep) lens[num++] = prev; }
          else if (s2 === 17) for (rep = bits(3, 3); rep; --rep) lens[num++] = 0;
          else if (s2 === 18) for (rep = bits(7, 11); rep; --rep) lens[num++] = 0;
          else lens[num++] = s2;
        }
        buildTree(lt, lens, 0, hlit); buildTree(dt, lens, hlit, hdist);
        block(lt, dt);
      } else throw new Error('압축이 깨졌습니다');
    } while (!last);
    return d.out.subarray(0, d.o);
  }

  /* ---------- zip ---------- */
  function u16(b, i) { return b[i] | (b[i + 1] << 8); }
  function u32(b, i) { return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; }
  function utf8(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8').decode(bytes);
    var s = ''; for (var i = 0; i < bytes.length; i++) s += '%' + (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
    return decodeURIComponent(s);
  }
  function unzip(b) {
    var e = -1, i;
    for (i = b.length - 22; i >= 0 && i > b.length - 70000; i--) if (b[i] === 0x50 && b[i + 1] === 0x4b && b[i + 2] === 5 && b[i + 3] === 6) { e = i; break; }
    if (e < 0) throw new Error('엑셀 파일이 아닙니다');
    var n = u16(b, e + 10), p = u32(b, e + 16), out = {};
    for (i = 0; i < n && p + 46 <= b.length; i++) {
      if (u32(b, p) !== 0x02014b50) break;
      var method = u16(b, p + 10), csize = u32(b, p + 20), usize = u32(b, p + 24), nl = u16(b, p + 28), xl = u16(b, p + 30), cl = u16(b, p + 32), lo = u32(b, p + 42);
      var name = utf8(b.subarray(p + 46, p + 46 + nl));
      (function (method, csize, usize, lo) {
        Object.defineProperty(out, name, { enumerable: true, get: function () {
          var ds = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28), raw = b.subarray(ds, ds + csize);
          if (method === 0) return raw;
          if (method === 8) return inflate(raw, usize || csize * 4);
          throw new Error('풀 수 없는 압축 방식입니다');
        } });
      })(method, csize, usize, lo);
      p += 46 + nl + xl + cl;
    }
    return out;
  }

  /* ---------- xlsx ---------- */
  function xml(s) {
    return String(s).replace(/_x000[dD]_/g, '').replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, function (m, k) {
      if (k === 'amp') return '&'; if (k === 'lt') return '<'; if (k === 'gt') return '>'; if (k === 'quot') return '"'; if (k === 'apos') return "'";
      var c = k.charAt(1) === 'x' || k.charAt(1) === 'X' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      try { return String.fromCodePoint(c); } catch (e) { return ''; }
    });
  }
  function texts(frag) {
    var out = '', re = /<t\b[^>]*>([\s\S]*?)<\/t>/g, m;
    frag = frag.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '');
    while ((m = re.exec(frag))) out += xml(m[1]);
    return out;
  }
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function serialText(v) {
    var ms = Math.round((v - 25569) * 86400000), d = new Date(ms), frac = v - Math.floor(v);
    var time = p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ':' + p2(d.getUTCSeconds());
    if (v < 1) return time;
    var day = d.getUTCFullYear() + '-' + p2(d.getUTCMonth() + 1) + '-' + p2(d.getUTCDate());
    return frac > 1e-6 ? day + ' ' + time : day;
  }
  function readXlsx(bytes) {
    var z = unzip(bytes), shared = [], dateStyle = [], m, re;
    if (z['xl/sharedStrings.xml']) {
      var ss = utf8(z['xl/sharedStrings.xml']);
      re = /<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g;
      while ((m = re.exec(ss))) shared.push(m[1] ? texts(m[1]) : '');
    }
    if (z['xl/styles.xml']) {
      var st = utf8(z['xl/styles.xml']), custom = {};
      re = /<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g;
      while ((m = re.exec(st))) custom[m[1]] = xml(m[2]);
      var xfs = (st.match(/<cellXfs\b[\s\S]*?<\/cellXfs>/) || [''])[0];
      re = /<xf\b([^>]*)>/g;
      while ((m = re.exec(xfs))) {
        var id = +((m[1].match(/numFmtId="(\d+)"/) || [0, 0])[1]), code = custom[id];
        var isDate = (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);
        if (code !== undefined) isDate = /[ymdhs]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/^[#0,.\s%]*$/.test(code);
        dateStyle.push(isDate);
      }
    }
    var names = {};
    if (z['xl/workbook.xml'] && z['xl/_rels/workbook.xml.rels']) {
      var wb = utf8(z['xl/workbook.xml']), rels = utf8(z['xl/_rels/workbook.xml.rels']), target = {};
      re = /<Relationship\b([^>]*)>/g;
      while ((m = re.exec(rels))) { var rid = (m[1].match(/\bId="([^"]*)"/) || [])[1], tg = (m[1].match(/\bTarget="([^"]*)"/) || [])[1]; if (rid && tg) target[rid] = tg.replace(/^\/?(xl\/)?/, 'xl/'); }
      re = /<sheet\b([^>]*)>/g;
      while ((m = re.exec(wb))) { var nm = (m[1].match(/\bname="([^"]*)"/) || [])[1], ri = (m[1].match(/\br:id="([^"]*)"/) || [])[1]; if (target[ri]) names[target[ri]] = xml(nm || ''); }
    }
    var sheets = [];
    Object.keys(z).filter(function (k) { return /^xl\/worksheets\/[^\/]+\.xml$/.test(k); }).sort(function (a, b) { return (parseInt(a.replace(/\D/g, ''), 10) || 0) - (parseInt(b.replace(/\D/g, ''), 10) || 0); }).forEach(function (k) {
      var x = utf8(z[k]), rows = [], rr = /<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g, r;
      while ((r = rr.exec(x))) {
        var row = [], cr = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, c, next = 0;
        while ((c = cr.exec(r[1] || ''))) {
          var at = c[1], ref = (at.match(/\br="([A-Z]+)\d+"/) || [])[1], col = next;
          if (ref) { col = 0; for (var q = 0; q < ref.length; q++) col = col * 26 + (ref.charCodeAt(q) - 64); col--; }
          next = col + 1;
          var t = (at.match(/\bt="([^"]*)"/) || [])[1], s = +((at.match(/\bs="(\d+)"/) || [0, -1])[1]), body = c[2] || '', v = (body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/) || [])[1], val = '';
          if (t === 's') val = shared[+v] || '';
          else if (t === 'inlineStr') val = texts(body);
          else if (t === 'str' || t === 'e') val = v === undefined ? '' : xml(v);
          else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
          else if (v !== undefined && v !== '') { var nv = parseFloat(v); val = isNaN(nv) ? xml(v) : (s >= 0 && dateStyle[s] ? serialText(nv) : nv); }
          if (col < 200) row[col] = val;
        }
        for (var j = 0; j < row.length; j++) if (row[j] === undefined) row[j] = '';
        rows.push(row);
      }
      sheets.push({ name: names[k] || k.replace(/^.*\//, '').replace(/\.xml$/, ''), rows: rows });
    });
    return sheets;
  }

  /* ---------- 글자 표 (CSV, 탭, HTML 표) ---------- */
  function decodeText(bytes) {
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) return utf8(bytes.subarray(3));
    if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) {}
    try { return new TextDecoder('euc-kr').decode(bytes); } catch (e2) {}
    return utf8(bytes);
  }
  function readCsv(text) {
    text = String(text).replace(/^﻿/, '');
    var head = text.slice(0, 4000), cnt = { ',': 0, '\t': 0, ';': 0, '|': 0 };
    for (var i = 0; i < head.length; i++) if (cnt[head[i]] !== undefined) cnt[head[i]]++;
    var sep = ',';
    ['\t', ';', '|'].forEach(function (c) { if (cnt[c] > cnt[sep] * 1.5) sep = c; });
    var rows = [], row = [], cell = '', q = false;
    for (i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"' && cell === '') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; rows.push(row); row = []; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  }
  function readHtmlTable(text) {
    var rows = [], rr = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi, r;
    while ((r = rr.exec(text))) {
      var row = [], cr = /<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi, c;
      while ((c = cr.exec(r[1]))) row.push(xml(c[1].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ')).replace(/\s+/g, ' ').trim());
      if (row.length) rows.push(row);
    }
    return rows;
  }
  function writeCsv(rows) {
    return rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); return /[",\n\r]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\r\n');
  }

  /* ---------- 표를 내역으로 ---------- */
  var COLS = {
    date: /^(날짜|일자|거래일|거래일자|거래일시|이용일|이용일자|이용일시|승인일|승인일자|승인일시|사용일|사용일자|결제일|결제일자|매출일|매출일자|일시|date)$/,
    time: /^(시간|시각|거래시간|거래시각|이용시간|이용시각|승인시간|승인시각|time)$/,
    type: /^(타입|구분|거래구분|입출금구분|입출구분|유형|거래유형|종류|type)$/,
    cat: /^(대분류|분류|카테고리|category)$/,
    sub: /^(소분류|세부분류)$/,
    memo: /^(내용|적요|가맹점|가맹점명|이용가맹점|이용가맹점명|이용하신곳|이용하신가맹점|사용처|거래내용|기재내용|상호|상호명|이용처|받는분|보낸분|거래처|내역|description)$/,
    amount: /^(금액|거래금액|이용금액|승인금액|결제금액|사용금액|매출금액|amount)$/,
    out: /^(출금|출금액|출금금액|찾으신금액|지급금액|지급|지출|지출금액)$/,
    inn: /^(입금|입금액|입금금액|맡기신금액|수입|수입금액)$/,
    method: /^(결제수단|수단|결제방법|자산|계좌|계좌명)$/,
    card: /^(카드|카드명|이용카드|카드종류|카드구분)$/,
    note: /^(메모|비고|memo)$/,
    who: /^(누가|사용자|이름)$/,
    state: /^(취소|취소여부|상태|승인상태|매입상태|승인구분)$/
  };
  function key(h) { return String(h == null ? '' : h).replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[\s_\-·.:\/]/g, '').toLowerCase(); }
  function mapHead(row) {
    var map = {}, n = 0;
    row.forEach(function (h, i) {
      var k = key(h); if (!k) return;
      /* 「적요」(거래 종류)와 「기재내용」(가게 이름)이 같이 있으면 가게 이름 쪽을 내용으로 쓴다. */
      if (k === '적요' && map.memo === undefined) { map.memo = i; map._weak = true; n++; return; }
      if (COLS.memo.test(k) && map._weak) { map.memo2 = map.memo; map.memo = i; map._weak = false; return; }
      for (var f in COLS) if (map[f] === undefined && COLS[f].test(k)) { map[f] = i; n++; break; }
      if (k === '적요' && map.memo !== undefined && map.memo !== i && map.memo2 === undefined) map.memo2 = i;
    });
    map._n = n;
    return map;
  }
  function numOf(v) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).replace(/[,\s원₩]/g, ''), neg = /^\(.*\)$/.test(s) || /^[\-−–]/.test(s) || /[\-−–]$/.test(s);
    var n = parseFloat(s.replace(/[^0-9.]/g, ''));
    return isNaN(n) ? NaN : (neg ? -n : n);
  }
  function dateOf(v, now) {
    if (typeof v === 'number') { if (v > 20000 && v < 80000) v = serialText(v); else if (v > 19000101 && v < 21000101) v = String(v); else return null; }
    var s = String(v == null ? '' : v).trim(), m, y, mo, d, hh = null, mi = 0;
    if ((m = s.match(/(20\d{2}|19\d{2})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(20\d{2})(\d{2})(\d{2})/))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(\d{2})\s*[.\-\/]\s*(\d{1,2})\s*[.\-\/]\s*(\d{1,2})/))) { y = 2000 + (+m[1]); mo = +m[2]; d = +m[3]; }
    else if ((m = s.match(/^(\d{1,2})\s*[.\/월]\s*(\d{1,2})/))) { var n = new Date(now); y = n.getFullYear(); mo = +m[1]; d = +m[2]; if (new Date(y, mo - 1, d).getTime() > now + 2 * 86400000) y--; }
    else return null;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    var rest = s.slice(m.index + m[0].length), t = timeOf(rest);
    if (t) { hh = t[0]; mi = t[1]; }
    return { day: new Date(y, mo - 1, d).getTime(), h: hh, m: mi };
  }
  function timeOf(v) {
    if (typeof v === 'number') { if (v >= 0 && v < 1) { var mins = Math.round(v * 1440); return [Math.floor(mins / 60) % 24, mins % 60]; } return null; }
    var s = String(v == null ? '' : v), m = s.match(/(오전|오후|AM|PM)?\s*(\d{1,2})\s*[:시]\s*(\d{1,2})/i);
    if (!m) { m = s.match(/^\s*(\d{2})(\d{2})(\d{2})?\s*$/); if (m && +m[1] < 24 && +m[2] < 60) return [+m[1], +m[2]]; return null; }
    var h = +m[2];
    if (/오후|PM/i.test(m[1] || '') && h < 12) h += 12;
    if (/오전|AM/i.test(m[1] || '') && h === 12) h = 0;
    return h < 24 && +m[3] < 60 ? [h, +m[3]] : null;
  }
  function methodOf(via) {
    var v = String(via || '');
    if (/^(카드|현금|계좌|삼성페이|기타)$/.test(v)) return v;
    return /통장|계좌|입출금|저축|뱅크|은행|예금/.test(v) ? '계좌' : /현금/.test(v) ? '현금' : /삼성\s*페이/.test(v) ? '삼성페이' : /페이|간편결제|머니/.test(v) ? '기타' : '카드';
  }
  function table(rows, now) {
    now = now || Date.now();
    var hi = -1, map = null;
    for (var i = 0; i < rows.length && i < 40; i++) {
      var m = mapHead(rows[i]);
      if (m.date !== undefined && (m.amount !== undefined || m.out !== undefined || m.inn !== undefined) && (!map || m._n > map._n)) { map = m; hi = i; }
    }
    if (!map) return null;
    var bs = map.type !== undefined && map.cat !== undefined && map.sub !== undefined && map.memo !== undefined;
    var own = !bs && map.who !== undefined && map.type !== undefined && map.cat !== undefined;
    var get = function (r, f) { var v = map[f] === undefined ? '' : r[map[f]]; return v == null ? '' : v; };
    var str = function (r, f) { return String(get(r, f)).replace(/\s+/g, ' ').trim(); };
    /* 그 밖의 칸: 화폐(외화 금액을 원으로 알고 넣지 않게), 이 앱에서 내보낸 표의 「가게」와 「합계에서 뺌」 */
    var colOf = function (re) { for (var c = 0; c < rows[hi].length; c++) if (re.test(key(rows[hi][c]))) return c; return -1; };
    var cCur = colOf(/^(화폐|통화|화폐단위|통화단위|currency)$/), cShop = own ? colOf(/^가게$/) : -1, cX = own ? colOf(/^합계에서뺌$/) : -1;
    var body = rows.slice(hi + 1), anyNeg = false;
    if (map.amount !== undefined) body.forEach(function (r) { var v = numOf(get(r, 'amount')); if (v < 0) anyNeg = true; });
    var items = [], skipped = 0;
    body.forEach(function (r) {
      var d = dateOf(get(r, 'date'), now);
      if (!d) { if (r.some(function (c) { return String(c).trim() !== ''; })) skipped++; return; }
      var t = d.h !== null ? [d.h, d.m] : timeOf(get(r, 'time')), type = '', amount = NaN, tp = str(r, 'type');
      if (map.amount !== undefined) amount = numOf(get(r, 'amount'));
      var o = map.out !== undefined ? numOf(get(r, 'out')) : NaN, inn = map.inn !== undefined ? numOf(get(r, 'inn')) : NaN;
      if (isNaN(amount) || (map.out !== undefined || map.inn !== undefined) && !amount) {
        if (o > 0 || o < 0) { amount = Math.abs(o); type = 'out'; } else if (inn > 0 || inn < 0) { amount = Math.abs(inn); type = 'in'; }
      }
      if (isNaN(amount) || !amount) { skipped++; return; }
      var transfer = /이체/.test(tp) && bs;
      if (!type) {
        if (bs) type = amount > 0 ? 'in' : 'out';
        else if (/수입|입금/.test(tp)) type = 'in';
        else if (/지출|출금|결제|승인|사용/.test(tp)) type = 'out';
        else type = anyNeg ? (amount > 0 ? 'in' : 'out') : 'out';
        if (own && amount < 0 && type === 'out') { /* 이 앱에서 내보낸 표의 취소(환불) 내역은 음수 그대로 둔다 */ }
        else amount = Math.abs(amount);
      }
      if (!bs && /취소/.test(str(r, 'state') + ' ' + (own ? '' : tp))) { skipped++; return; }
      var memo = str(r, 'memo') || str(r, 'memo2'), note = str(r, 'note'), cat = str(r, 'cat'), sub = str(r, 'sub');
      if (bs && (!cat || cat === '미분류') && sub && sub !== '미분류') cat = sub;
      var via = str(r, 'method'), card = str(r, 'card');
      var it = {
        ts: d.day + (t ? (t[0] * 60 + t[1]) * 60000 : 12 * 3600000), amount: amount, type: type,
        memo: ((bs ? note || memo : memo || note) || cat || '').slice(0, 40), cat: cat.slice(0, 12), method: via ? methodOf(via) : card ? '카드' : (map.out !== undefined || map.inn !== undefined) ? '계좌' : '카드',
        via: own ? card : (via || card), hasTime: !!t, hasDate: true, raw: r.map(function (c) { return String(c); }).join(' ').slice(0, 200)
      };
      if (bs && note && memo && memo !== note) it.shop = memo.slice(0, 40);
      if (!bs && note && memo && note !== memo) it.note = note.slice(0, 40);
      if (transfer) it.transfer = true;
      var cur = cCur < 0 ? '' : String(r[cCur] == null ? '' : r[cCur]).trim();
      if (cur && !/^(KRW|원|₩|원화)$/i.test(cur)) { it.noAmt = true; it.memo = (it.memo + ' (' + cur + ' ' + amount + ')').slice(0, 40); }
      it.amount = Math.round(it.amount);
      if (!it.amount && !it.noAmt) { skipped++; return; }
      if (cShop >= 0 && String(r[cShop] || '').trim()) it.shop = String(r[cShop]).trim().slice(0, 40);
      if (cX >= 0 && String(r[cX] || '').trim() === '뺌') it.excl = true;
      var w = str(r, 'who'); if (w) it.who = w.slice(0, 8);
      items.push(it);
    });
    return { items: items.sort(function (a, b) { return b.ts - a.ts; }), kind: bs ? 'banksalad' : own ? 'own' : 'table', skipped: skipped, total: body.length };
  }

  /* 파일 하나를 열어 본다. 돌려주는 것:
     { kind:'backup', data } | { kind:'banksalad'|'own'|'table', items, skipped, sheet } | { err:'…' } */
  function open(name, bytes, now) {
    try {
      if (!bytes || !bytes.length) return { err: '빈 파일입니다.' };
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
        var sheets = readXlsx(bytes), best = null;
        sheets.forEach(function (s) { var t = table(s.rows, now); if (t && (!best || t.items.length > best.items.length)) { best = t; best.sheet = s.name; } });
        return best || { err: '엑셀 파일에서 날짜와 금액이 적힌 표를 찾지 못했습니다.' };
      }
      if (bytes[0] === 0xD0 && bytes[1] === 0xCF) return { err: '옛 엑셀(.xls) 파일이거나 비밀번호가 걸린 엑셀 파일이라 읽지 못합니다. 엑셀에서 열어 비밀번호 없이 「다른 이름으로 저장 → xlsx 또는 CSV」로 바꿔 주세요.' };
      if (bytes[0] === 0x25 && bytes[1] === 0x50) return { err: 'PDF 파일은 읽지 못합니다. 엑셀이나 CSV 로 내려받아 주세요.' };
      var text = decodeText(bytes), tr = text.replace(/^\s+/, '');
      if (tr.charAt(0) === '{' || tr.charAt(0) === '[') {
        var d = null;
        try { d = JSON.parse(text); } catch (e) {}
        if (d && Array.isArray(d.tx)) return { kind: 'backup', data: d };
        return { err: '이 앱의 보관 파일이 아닙니다.' };
      }
      var rows = /<table\b/i.test(text) ? readHtmlTable(text) : readCsv(text), t2 = table(rows, now);
      return t2 || { err: '파일에서 날짜와 금액이 적힌 표를 찾지 못했습니다.' };
    } catch (e3) {
      return { err: '파일을 읽지 못했습니다. (' + (e3 && e3.message || e3) + ')' };
    }
  }
  /* 읽지 못한 파일이 어떻게 생겼는지 글로 적는다(사용자가 「문제 보내기」로 보내면 그것을 보고 고친다).
     내용은 담지 않는다. 숫자는 0, 한글은 가, 영문은 a 로 바꿔 모양만 남긴다(0000-00-00 · 0,000 · 가가가가).
     숫자가 하나도 없는 줄은 칸 이름(머리글)일 수 있어서, 그 줄의 짧은 칸만 글자를 그대로 둔다. 무엇이 문제인지는 거의 늘 칸 이름에 있다. */
  function shape(name, bytes) {
    var out = [], ext = (String(name || '').match(/\.[A-Za-z0-9]{1,5}$/) || ['(확장자 없음)'])[0].toLowerCase();
    var mask = function (v) { return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 16).replace(/[0-9]/g, '0').replace(/[가-힣ㄱ-ㅎㅏ-ㅣ]/g, '가').replace(/[A-Za-z]/g, 'a').replace(/[^0a가 .,:;\/\-+()%₩원*#]/g, '?'); };
    try {
      if (!bytes || !bytes.length) return '파일: ' + ext + ', 비어 있음';
      var hex = [].slice.call(bytes.subarray(0, 4)).map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join(' ');
      out.push('파일: ' + ext + ', ' + bytes.length + '바이트, 첫머리 ' + hex);
      var tabs = [];
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) readXlsx(bytes).forEach(function (s) { tabs.push({ name: '시트 「' + String(s.name).slice(0, 20) + '」', rows: s.rows }); });
      else if (bytes[0] === 0xD0 && bytes[1] === 0xCF) out.push('옛 엑셀(.xls)이거나 비밀번호가 걸린 엑셀');
      else if (bytes[0] === 0x25 && bytes[1] === 0x50) out.push('PDF');
      else { var text = decodeText(bytes), html = /<table\b/i.test(text); tabs.push({ name: html ? 'HTML 표' : '글자 표', rows: html ? readHtmlTable(text) : readCsv(text) }); }
      tabs.slice(0, 4).forEach(function (t) {
        out.push(t.name + ' ' + t.rows.length + '줄');
        var best = null, bi = -1;
        t.rows.slice(0, 40).forEach(function (r, i) { var m = mapHead(r); if (m._n && (!best || m._n > best._n)) { best = m; bi = i; } });
        t.rows.slice(0, 8).forEach(function (r, i) {
          /* 칸이 하나뿐인 줄(「아무개 님 이용 내역」 같은 제목)은 칸 이름이 아니므로 가린다. */
          var plain = !r.some(function (c) { return /[0-9]/.test(String(c)); }) && r.filter(function (c) { return String(c == null ? '' : c).trim() !== ''; }).length >= 2;
          out.push('  ' + (i + 1) + ': ' + r.slice(0, 14).map(function (c) { var s = String(c == null ? '' : c).replace(/\s+/g, ' ').trim(); return plain && s.length <= 12 ? s : mask(s); }).join(' | '));
        });
        if (best) {
          var has = Object.keys(COLS).filter(function (f) { return best[f] !== undefined; });
          out.push('  알아본 칸(' + (bi + 1) + '번째 줄): ' + has.join(', ') + (best.date === undefined ? ' / 날짜 칸을 못 찾음' : '') + (best.amount === undefined && best.out === undefined && best.inn === undefined ? ' / 금액 칸을 못 찾음' : ''));
        } else out.push('  아는 칸 이름이 하나도 없음');
      });
    } catch (e) {
      out.push('모양을 보다가 멈춤: ' + (e && e.message || e));
    }
    return out.join('\n');
  }
  function fromBase64(b64) {
    if (typeof atob === 'function') { var bin = atob(b64), out = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  var api = { open: open, table: table, readXlsx: readXlsx, readCsv: readCsv, writeCsv: writeCsv, decodeText: decodeText, unzip: unzip, inflate: inflate, fromBase64: fromBase64, shape: shape };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Files = api;
})(typeof window !== 'undefined' ? window : globalThis);
