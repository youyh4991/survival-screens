/* 캡처한 화면(카드 · 은행 앱의 이용 내역)에서 읽어 낸 글자를 내역으로 바꾼다.
   입력: { w, h, lines: [{ t, l, top, r, b }] }  (글자 한 줄과 그 자리)
   출력: [{ ts, amount, type, memo, method, hasTime, raw }] */
(function (root) {
  var SKIP = /잔액|잔고|한도|합계|총\s*[0-9이결사지수]|이용\s*금액|결제\s*예정|청구|누적|포인트|적립|할인\s*금액|남은|예상|실적|연회비|출금\s*가능|이번\s*달|지난\s*달|전월|당월|평균|예산/;
  /* 요약 줄을 이루는 말. 이것뿐이면 요약이고, 다른 말이 남으면 가게 이름이다(연회비는 그 자체로 내역일 수 있어 넣지 않는다) */
  var SUM_WORDS = /이번\s*달|지난\s*달|오늘|어제|이번\s*주|거래\s*후|이용|사용|결제|출금|입금|가능|예정|청구|금액|할인|잔여|잔액|잔고|한도|합계|누적|포인트|적립|남은|예상|실적|전월|당월|평균|예산|지출|수입|소비|통장|계좌|총액|총|하루|\d+\s*[일월원]/g;
  var AMT = /([+\-−–~—]?)\s*((?:\d{1,3}(?:[,.]\d{3})+)|\d{3,8})\s*원/;
  var AMT_BARE = /^\s*([+\-−–~—]?)\s*(\d{1,3}(?:,\d{3})+)\s*$/;
  /* 오른쪽 끝의 금액에서 「원」을 다른 글자로 잘못 읽었거나 쉼표를 빈칸으로 읽은 것 */
  var AMT_LOOSE = /^\s*([+\-−–~—_]?)\s*(\d{1,3}(?:[,. ]\d{3})+)\s*[^\d\s가-힣A-Za-z]{0,2}\s*$/;
  var TIME = /(?:^|[^\d])([01]?\d|2[0-3])\s*:\s*([0-5]\d)(?!\d)/;
  var NOISE = /^(일시불|할부|승인|체크|신용|국내|해외|결제\s*완료|결제|출금|입금|이체|카드|전체|검색|필터|최신순|더\s*보기|상세|이용\s*내역|거래\s*내역|내역|\d+\s*개월|[<>‹›∨∧vV·•|\-–]+)$/;

  var TITLE = /^(카드\s*)?(이용|거래|결제|소비|승인|사용|입출금|매출)\s*내역(\s*조회)?$|^가계부$|^전체\s*승인\s*취소$/;

  function num(s) { return parseInt(String(s).replace(/[^0-9]/g, ''), 10) || 0; }

  /* 글자 인식이 「19:42」를 「19.42」나 「1942」로 읽는 일이 잦다. 날짜로 잘못 알지 않게 시각으로 되돌린다.
     금액 줄에 바짝 붙은 글만 고치고, 따로 떨어진 날짜 머리글은 건드리지 않는다. */
  function fixTimes(lines, W) {
    lines.forEach(function (x) {
      x.t = x.t.replace(/(\d{1,2}\s*[.\/]\s*\d{1,2}(?:\s*\(?[월화수목금토일]\)?)?)\s+([01]?\d|2[0-3])\s?[.:·]?\s?([0-5]\d)(?=$|[^\d,.원])/, function (m, d, h, mi) { return d + ' ' + h + ':' + mi; });
    });
    var HM = /^([01]?\d|2[0-3])([.:·]?)\s?([0-5]\d)(?=$|\s*[|·•]|\s+[^\d\s(])/;
    var amts = lines.filter(function (x) { return x.amt; });
    var cand = lines.filter(function (x) { var m = x.t.match(HM); return !x.amt && m && (m[2] || m[1].length === 2) && amts.some(function (a) { return Math.abs(a.cy - x.cy) < a.h * 1.8; }); });
    if (!cand.length) return;
    var sure = function (x) { var m = x.t.match(HM); return m[2] === ':' || (m[2] && +m[1] > 12) || +m[1] === 0 || +m[3] > 31 || +m[3] === 0; };
    var headers = lines.some(function (x) { return cand.indexOf(x) < 0 && /^\s*(20\d{2}\s*[.\-\/년]\s*)?\d{1,2}\s*[.\-\/월]\s*\d{1,2}\s*일?\s*(\(?[월화수목금토일](요일)?\)?)?\s*$/.test(x.t) && /[년월일]|20\d{2}|\([월화수목금토일]\)/.test(x.t); });
    var anySure = cand.some(sure);
    cand.forEach(function (x) { if (headers || anySure) x.t = x.t.replace(HM, function (m, h, sep, mi) { return h + ':' + mi; }); });
  }

  function findDate(text, now) {
    var m, y, mo, d, n = new Date(now);
    if (/(^|[\s(·])오늘(?=$|[\s·,()|\d])/.test(text) && text.length < 12)   /* 「오늘의집」은 날짜가 아니다 */ return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
    if (/(^|[\s(·])어제(?=$|[\s·,()|\d])/.test(text) && text.length < 12) return new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime();
    if ((m = text.match(/(20\d{2}|\d{2})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})(?!\d)/))) { y = +m[1]; if (y < 100) y += 2000; mo = +m[2]; d = +m[3]; }
    else if ((m = text.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) { mo = +m[1]; d = +m[2]; }
    else if ((m = text.match(/(?:^|[^\d.,:])(\d{1,2})\s*[.\/]\s*(\d{1,2})(?![\d,:]|\s*[.\/]\s*\d|(?!일|오[전후])[가-힣])/)))   /* 「3.1절」은 날짜가 아니다 */ { mo = +m[1]; d = +m[2]; }
    else return 0;
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return 0;
    if (!y) { y = n.getFullYear(); if (new Date(y, mo - 1, d).getTime() > now + 2 * 86400000) y--; }
    return new Date(y, mo - 1, d).getTime();
  }

  /* 휴대폰의 글자 읽기(ML Kit)는 숫자 줄 끝의 「원」을 거의 못 읽는다. 가상 휴대폰으로 재 보니 금액 485줄 가운데
     「원」이 제대로 나온 것은 6줄뿐이고, 나머지는 빠지거나 l · % · A · 2 · ! 같은 한두 글자로 바뀌었다(「-6,400원」 → 「-6,4002」).
     그래서 금액은 쉼표로 묶인 세 자리로 끝을 정하고, 그 뒤에 붙은 것은 「원」을 잘못 읽은 것으로 본다.
     쉼표 없이 네 자리가 넘는 숫자는 쉼표가 빠졌을 수도, 「원」이 숫자로 붙었을 수도 있어 둘 다 돌려준다(alt).
     하루 합계와 견줄 때 맞는 쪽을 고른다. */
  var SIGN = '[+\\-−–~—_]';
  var NUM_LINE = new RegExp('^\\s*(' + SIGN + '?)\\s*(\\d[\\d,.]*\\d|\\d)\\s*(\\S{0,4})\\s*$');
  var NUM_END = new RegExp('(?:^|\\s)(' + SIGN + '?)\\s*(\\d[\\d,.]*\\d|\\d)\\s*(\\S{0,4})\\s*$');
  function looseNumber(sign, body, tail) {
    if (tail && !/^(원|[^\s가-힣]{1,3}원?)$/.test(tail)) return null;
    var g = body.split(/[,.]/), last = g[g.length - 1], v, alt = 0, i;
    if (g.length > 1) {
      if (!/^\d{1,3}$/.test(g[0]) || !/^\d{3,5}$/.test(last)) return null;
      for (i = 1; i < g.length - 1; i++) if (!/^\d{3}$/.test(g[i])) return null;
      v = parseInt(g.slice(0, -1).join('') + last.slice(0, 3), 10);
    } else {
      if (!/^\d{1,8}$/.test(body)) return null;
      if (!sign && tail !== '원') return null;
      v = parseInt(body, 10);
      if (body.length > 3 && tail !== '원') {
        alt = parseInt(body.slice(0, -1), 10);
        if (/[28]$/.test(body)) { i = v; v = alt; alt = i; }
      } else if (body.length > 1 && tail !== '원' && /[289]$/.test(body)) alt = parseInt(body.slice(0, -1), 10);   /* 「+1원」이 「+12」로 읽힌 것일 수 있다. 하루 합계로 가린다 */
    }
    return { v: v, alt: alt, sign: sign ? (sign === '+' ? '+' : '-') : '' };
  }
  /* right: 줄 전체가 화면 오른쪽에 있다(금액 칸). reach: 줄이 오른쪽 끝까지 닿는다(이름과 금액이 한 줄로 읽힘). */
  /* 금액 속의 흔한 잘못: 쉼표 뒤가 띄어짐(「-58, 900」), 0 을 O 로 읽음(「-18,5OO」). 쉼표로 묶인 숫자에서만 고친다. */
  function fixDigits(t) {
    return t.replace(/(\d,)\s+(?=[\dOo]{3}(?![\dOo]))/g, '$1').replace(/\d[\dOo]{0,2}(?:,[\dOo]{3})+(?![A-Za-z])/g, function (s) { return s.replace(/[Oo]/g, '0'); });
  }
  function amountOf(text, right, reach) {
    if (right) text = text.replace(/^(\s*[+\-−–]\s*)[lI|](?=\s*(?:원|[^\s\d]{0,2})\s*$)/, '$11');   /* 「+1원」의 1 을 l 로 읽은 것 */
    var m = text.match(AMT), n, r;
    if (m) {
      r = { v: num(m[2]), alt: 0, sign: m[1] ? (m[1] === '+' ? '+' : '-') : '', idx: m.index, len: m[0].length, bare: false, loose: false };
    } else if (right && (m = text.match(NUM_LINE)) && (n = looseNumber(m[1], m[2], m[3]))) {
      r = { v: n.v, alt: n.alt, sign: n.sign, idx: 0, len: text.length, bare: !m[3], loose: true };
    } else if (reach && (m = text.match(NUM_END)) && (m[1] || /[,.]/.test(m[2])) && (n = looseNumber(m[1], m[2], m[3]))) {
      r = { v: n.v, alt: n.alt, sign: n.sign, idx: m.index, len: m[0].length, bare: false, loose: true };
    } else if ((m = text.match(AMT_BARE))) {
      r = { v: num(m[2]), alt: 0, sign: m[1] ? (m[1] === '+' ? '+' : '-') : '', idx: m.index, len: m[0].length, bare: true, loose: false };
    } else return null;
    /* 이자 1원 · 캐시백 3원도 내역이다. 예전에는 10원이 안 되면 버렸다. */
    if (r.alt && (r.alt < 1 || r.alt > 99999999)) r.alt = 0;
    if (r.v < 1 || r.v > 99999999) { if (!r.alt) return null; r.v = r.alt; r.alt = 0; }
    return r;
  }
  /* 한 줄에 적힌 금액 전부(뱅크샐러드 머리글의 하루 합계: 「+170,000원 -6,000원」이 「+170,000 -6,0002」로 읽힌다).
     부호가 안 보이면 s 가 0 이다. */
  function signedAmounts(text) {
    var out = [];
    String(text || '').replace(new RegExp('(' + SIGN + ')\\s+(?=\\d)', 'g'), '$1').replace(new RegExp('(\\S)(?=' + SIGN + '\\d)', 'g'), '$1 ').split(/\s+/).forEach(function (tok) {
      var m = tok.match(NUM_LINE), n = m && looseNumber(m[1], m[2], m[3]);
      if (n && (n.v || n.alt)) out.push({ v: n.v, alt: n.alt, s: n.sign === '+' ? 1 : n.sign ? -1 : 0 });
    });
    return out;
  }

  /* 줄이 그어진 금액(뱅크샐러드의 「결제 취소」)은 줄 때문에 숫자가 틀리게 읽히곤 한다(1 을 4 로).
     앱이 줄만 지운 그림으로 한 번 더 읽어 t2 에 넣어 준다. 가상 휴대폰에서 재 보니 줄을 지운 쪽이 더 정확해서 그쪽을 먼저 믿고,
     처음 읽은 값은 「달리 읽힌 값」(alts)으로 남겨 하루 합계와 견줄 때 맞는 쪽을 고른다. 두 값이 다르면 differ 로 표시한다. */
  function strikeAmount(x, W) {
    var a2 = amountOf(x.t2, x.r > W * 0.75 && x.l > W * 0.4, x.r > W * 0.75), a = x.amt, alts = [];
    if (!a2) return;
    var push = function (v) { if (v && v !== a2.v && alts.indexOf(v) < 0) alts.push(v); };
    push(a2.alt);
    if (a) { push(a.v); push(a.alt); if (!a2.sign) a2.sign = a.sign; }
    a2.alts = alts; a2.alt = alts[0] || 0;
    a2.differ = !!(a && a.v !== a2.v && a.alt !== a2.v);
    x.t0 = x.t; x.t = x.t2; x.amt = a2;
  }

  function cleanName(s) {
    s = String(s || '').replace(AMT, ' ').replace(/\d{1,2}\s*:\s*\d{2}(\s*:\s*\d{2})?/g, ' ')
      .replace(/(20\d{2}|\d{2})\s*[.\-\/]\s*\d{1,2}\s*[.\-\/]\s*\d{1,2}/g, ' ').replace(/\d{1,2}\s*월\s*\d{1,2}\s*일(\s*\(?[월화수목금토일]\)?)?/g, ' ')
      .replace(/(^|\s)\d{1,2}\s*[.\/]\s*\d{1,2}(\s*\(?[월화수목금토일]\)?)?(?=\s|$)/g, ' ')
      .replace(/일시불|승인\s*취소|결제\s*취소|취소(?!\s*수수료)|\(주\)|주식회사|㈜/g, ' ').replace(/[|·•>‹›]+/g, ' ').replace(/\s+/g, ' ').trim();
    return s.length > 30 ? s.slice(0, 30) : s;
  }
  /* 가게 이름 앞뒤에 붙은 군더더기(아이콘을 글자로 읽은 것, 줄임표) */
  function tidy(s) {
    return String(s || '').replace(/\s+/g, ' ').replace(/^[A-Za-z@#*○●◯]\s+(?=[가-힣])/, '').replace(/[\s.…·_]+$/, '').replace(/^[\s.…·_]+/, '').trim();
  }

  /* ---------- 날짜 머리글과 하루 합계 ----------
     뱅크샐러드 · 토스는 날짜 줄에 그날 쓴 돈의 합계(와 건수)를 같이 적는다: 「27일 일요일  -14,100원」「12월 27일  3건 14,100원」.
     합계를 내역으로 넣으면 같은 돈을 두 번 세고, 날짜 줄이 그 내역에 딸려 가 아래 내역들의 날짜까지 틀린다. */
  var COUNT = /^\s*(?:총|합계|지출|소비|결제|이용)?\s*\d{1,3}\s*건(?![가-힣])/;
  var HEAD_WORDS = /총|합계|지출|소비|수입|결제|이용|오늘|어제|\d{1,3}\s*건|[·•|()]|,(?!\d)/g;
  function headOf(text, now) {
    if (TIME.test(text)) return null;
    var n = new Date(now), m, date = 0, rest = '', wd = '일월화수목금토';
    if ((m = text.match(/^\s*(오늘|어제|그저께|그제)(?=$|[\s·•,(+\-−–\d])/))) {
      date = new Date(n.getFullYear(), n.getMonth(), n.getDate() - (m[1] === '오늘' ? 0 : m[1] === '어제' ? 1 : 2)).getTime();
      rest = text.slice(m[0].length).replace(/^[\s·•,]*(?:20\d{2}\s*[.\/년]\s*)?\d{1,2}\s*[월.\/]\s*\d{1,2}\s*일?/, '').replace(/^\s*\(?[월화수목금토일](요일)?\)?(?=$|\s)/, '');
    } else if ((m = text.match(/^\s*(?:(20\d{2})\s*[.\-\/년]\s*)?(\d{1,2})\s*(월|[.\/])\s*(\d{1,2})(?![\d,])\s*(일)?\s*[.]?/))) {
      if ((m[3] === '월') !== !!m[5] && m[3] === '월') return null;
      date = findDate((m[1] ? m[1] + '.' : '') + m[2] + '.' + m[4], now);
      rest = text.slice(m[0].length);
      rest = rest.replace(/^\s*[·•,]?\s*\(?\s*[월화수목금토일]\s*(요\s*일)?\s*\)?(?=$|[\s·•,\d+\-−–])/, '');
    } else if ((m = text.match(/^\s*(\d{1,2})\s*일\s*[·•,]?\s*\(?\s*(?:([월화수목금토일])\s*(?:요\s*일)?|(오늘|어제))\s*\)?(?=$|[\s·•,\d+\-−–])/))) {
      if (m[3]) date = new Date(n.getFullYear(), n.getMonth(), n.getDate() - (m[3] === '오늘' ? 0 : 1)).getTime();
      else date = weekdayDate(+m[1], m[2], now, 0);
      rest = text.slice(m[0].length);
    } else return null;
    if (!date) return null;
    rest = rest.replace(HEAD_WORDS, ' ').trim();
    if (/[가-힣A-Za-z]{2}/.test(rest.replace(/원/g, ''))) return null;   /* 날짜 뒤에 가게 이름이 있으면 그 내역의 날짜다 */
    return { date: date, sums: rest ? signedAmounts(rest) : [] };
  }
  /* 금액 바로 아래 오른쪽에 작게 적힌 부호 없는 숫자는 잔액이다(토스 · 은행의 계좌 거래내역. 「잔액」이라는 말이 없을 때가 많다). */
  function markBalances(lines, W) {
    lines.forEach(function (b) {
      if (!b.amt || b.amt.sign || b.r < W * 0.75) return;
      b.bal = lines.some(function (a) { return a !== b && a.amt && a.amt.sign && a.b <= b.cy && b.top - a.b < a.h * 1.1 && Math.abs(a.r - b.r) < W * 0.03; });
    });
  }
  /* 날짜 머리글을 찾아 sure(머리글이 틀림없음) · hdate · sums 를, 하루 합계인 금액 줄에 tot 을 적는다.
     날짜와 금액이 한 줄에 있어도, 줄마다 날짜가 적힌 목록(「12.04  -5,600원」 아래에 가게)이면 합계가 아니다:
     합계라면 그 아래에 날짜 없는 금액이 따로 있어야 한다. */
  function markHeads(lines, W, now) {
    var cand = [];
    lines.forEach(function (x) {
      var h = x.l < W * 0.32 && headOf(x.t, now);
      if (!h) return;
      var mates = lines.filter(function (y) { return y !== x && y.l > x.l && Math.abs(y.cy - x.cy) < Math.max(x.h, y.h) * 0.75; });
      if (mates.some(function (y) { return !y.amt && !COUNT.test(y.t) && !signedAmounts(y.t).length && /[가-힣A-Za-z]{2}/.test(y.t.replace(HEAD_WORDS, ' ')); })) return;
      var tots = mates.filter(function (y) { return y.amt || signedAmounts(y.t.replace(HEAD_WORDS, ' ')).length; });
      cand.push({ x: x, date: h.date, tots: tots, sums: h.sums.concat(tots.reduce(function (a, y) { return a.concat(signedAmounts(y.t.replace(/^.*?\d\s*건\s*/, ''))); }, [])) });
    });
    cand.sort(function (a, b) { return a.x.top - b.x.top; });
    var isTot = function (y) { return cand.some(function (c) { return c.x === y || c.tots.indexOf(y) >= 0; }); };
    var withT = cand.filter(function (c) { return c.sums.length; }), fed = 0;
    withT.forEach(function (c) {
      var nx = cand[cand.indexOf(c) + 1];
      if (lines.some(function (y) { return y.amt && !y.bal && !SKIP.test(y.t) && !isTot(y) && y.top > c.x.b && (!nx || y.b < nx.x.top + 4); })) fed++;
    });
    if (withT.length && fed && fed >= (withT.length - 1) * 0.5) withT.forEach(function (c) { c.x.sure = true; c.x.hdate = c.date; c.x.sums = c.sums; c.tots.forEach(function (y) { y.tot = true; }); });
    if (cand.length) cand.forEach(function (c) { if (!c.sums.length && !c.tots.length && lines.some(function (y) { return y.sure && Math.abs(y.l - c.x.l) < W * 0.04; })) { c.x.sure = true; c.x.hdate = c.date; c.x.sums = []; } });
    /* 「3건  -14,100원」처럼 건수와 함께 적힌 금액은 어디에 있든 합계다. 바로 위 머리글의 합계로 친다. */
    lines.forEach(function (y) {
      if (!y.amt || y.tot || y.sure) return;
      var own = COUNT.test(y.t), mate = lines.some(function (z) { return z !== y && !z.amt && COUNT.test(z.t) && z.t.length < 12 && Math.abs(z.cy - y.cy) < Math.max(z.h, y.h) * 0.75; });
      if (!own && !mate) return;
      y.tot = true;
      var up = null; lines.forEach(function (z) { if (z.b <= y.top + 4 && (z.sure || headOf(z.t, now) || WDH.test(z.t)) && (!up || z.top > up.top)) up = z; });
      if (up) up.sums2 = (up.sums2 || []).concat(signedAmounts(y.t.replace(/^.*?\d\s*건\s*/, '')));
    });
    straighten(lines.filter(function (x) { return x.sure; }), now);
  }
  /* 요일 한 글자를 잘못 읽으면(「28일 월요일」 → 「28일 일요일」) 요일이 맞는 몇 달 전 날짜가 되어 그날 내역이 이번 달에서 사라진다.
     목록의 날짜는 차례로 이어지므로, 앞뒤와 한 달 넘게 떨어진 날짜 하나를 앞뒤에 맞는 같은 「일」로 바로잡는다.
     머리글이 하나뿐이거나 원래 띄엄띄엄한 목록이면 짐작하지 않는다. */
  function straighten(heads, now) {
    var D = 86400000, hs = heads.filter(function (h) { return h.hdate; }).sort(function (a, b) { return a.top - b.top; }), n = hs.length, best = null;
    if (n < 2) return;
    /* 한쪽으로 이어지는 가장 긴 줄기(dir 1: 위가 최근, -1: 위가 옛날). 길이가 같으면 오늘과 가까운 쪽 */
    [1, -1].forEach(function (dir) {
      var len = [], from = [], i, j, gap;
      for (i = 0; i < n; i++) {
        len[i] = 1; from[i] = -1;
        for (j = 0; j < i; j++) { gap = (hs[j].hdate - hs[i].hdate) * dir / D; if (gap > -0.5 && gap < 31 * (i - j) && len[j] + 1 > len[i]) { len[i] = len[j] + 1; from[i] = j; } }
      }
      for (i = 0; i < n; i++) {
        for (var ids = [], top = 0, k = i; k >= 0; k = from[k]) { ids.unshift(k); top = Math.max(top, hs[k].hdate); }
        if (!best || ids.length > best.ids.length || (ids.length === best.ids.length && top > best.top)) best = { ids: ids, top: top, dir: dir };
      }
    });
    if (best.ids.length === n || (n > 2 && best.ids.length * 2 <= n)) return;
    hs.forEach(function (h, i) {
      if (best.ids.indexOf(i) >= 0) return;
      var up = 0, dn = 0, m = h.t.match(/^\s*(?:(\d{1,2})\s*월\s*)?(\d{1,2})\s*일/), day = m && +m[2], mon = m && m[1] ? +m[1] : 0;
      best.ids.forEach(function (k) { if (k < i) up = hs[k].hdate; else if (!dn) dn = hs[k].hdate; });
      if (!day || (up && Math.abs(up - h.hdate) < 20 * D) || (dn && Math.abs(dn - h.hdate) < 20 * D)) return;
      var hi = best.dir > 0 ? up : dn, lo = best.dir > 0 ? dn : up, near = n === 2 ? 7 : 31, t0 = new Date(now), k, d, t;
      if (!hi) hi = Math.min(lo + near * D, now);
      if (!lo) lo = hi - near * D;
      for (k = 0; k < 15; k++) {
        d = new Date(t0.getFullYear(), t0.getMonth() - k, day); t = d.getTime();
        if (d.getDate() === day && (!mon || d.getMonth() + 1 === mon) && t <= hi && t >= lo) { h.hdate = t; return; }
      }
    });
  }
  /* 머리글의 합계가 나간 돈만 적은 것이면(토스) 들어온 돈을 빼고 견준다. 뱅크샐러드는 둘을 따로 적는다. */
  /* 뱅크샐러드의 「카드대금」「이체」: 쓴 돈이 아니라 내 돈이 옮겨 간 것이다(카드로 쓴 내역과 두 번 세지 않게 합계에서 뺀다). */
  var TRANSFER = /^(카드\s*대금|(내\s*)?(계좌\s*)?이체)$/;
  function isTransfer(cat) { return TRANSFER.test(String(cat || '').trim()); }
  /* 토스 · 은행의 통장 내역에는 분류가 없다. 이름에 「신한카드 결제대금」처럼 적힌 것만 카드대금으로 본다.
     분류가 적힌 것은 그 분류를 따른다(「언니 카드값 | 생활비」는 쓴 돈이다). */
  var BILL = /카드\s*(이용|결제)?\s*대금|^\s*(이용|결제)\s*대금\s*$/;
  function isMoved(o) { return isTransfer(o.cat) || (!o.cat && o.type !== 'in' && BILL.test((o.shop || '') + '\n' + (o.memo || ''))); }
  function movedSum(list) { return list.reduce(function (n, o) { return isMoved(o) ? n + (o.type === 'in' ? o.amount : -o.amount) : n; }, 0); }
  function onlyOut(sums) { return sums.length > 0 && sums.every(function (x) { return x.s < 0; }); }
  function sumOut(list) { return list.reduce(function (n, o) { return o.type === 'in' ? n : n - o.amount; }, 0); }

  /* ---------- 뱅크샐러드의 가계부 내역 화면 ----------
     「4일 금요일   +170,000원 -6,000원」 머리글 아래에
       가게 이름                    -5,000원
       분류 | 결제 수단
       메모(있을 때만)
     이 되풀이된다. 이름은 메모를 쓰고(없으면 가게 이름), 분류는 화면에 적힌 것을 그대로 가져온다.
     「결제 취소」가 붙은 줄은 지출을 되돌린 것이므로 들어온 돈으로 넣는다(사용자가 정한 규칙).
     머리글의 하루 합계와 그날 읽은 내역의 합이 같은지도 견주어 빠진 것이 없는지 알려 준다. */
  var WDH = /^\s*(?:(\d{1,2})\s*월\s*)?(\d{1,2})\s*일\s*\(?\s*([월화수목금토일])\s*요\s*일/;
  var SEP = /\s*[|│ㅣ¦]\s*|\s+[Il1!]\s+/;
  var BS_TOP = /^(목록|달력|필터|가계부|분석|지출|수입|AD)$|남은\s*예산|쓰는\s*중$/;
  var BS_CATS = ['고정비 지출', '변동비 지출', '카페/간식', '술/유흥', '온라인쇼핑', '패션/쇼핑', '뷰티/미용', '주거/통신', '의료/건강', '문화/여가', '여행/숙박', '교육/학습', '자녀/육아', '경조/선물', '저축/투자', '금융수입', '사업수입', '기타수입', '카드대금', '반려동물', '식비', '생활', '교통', '자동차', '금융', '급여', '용돈', '미분류', '이체', '기타'];
  function weekdayDate(day, ch, now, month) {
    var n = new Date(now), wd = '일월화수목금토'.indexOf(ch);
    for (var k = 0; k < 15; k++) {
      var d = new Date(n.getFullYear(), n.getMonth() - k, day);
      if (d.getDate() !== day || d.getTime() > now + 86400000) continue;
      if (month && d.getMonth() + 1 !== month) continue;
      if (d.getDay() === wd) return d.getTime();
    }
    if (month) { var y = n.getFullYear(), t = new Date(y, month - 1, day).getTime(); if (t > now + 2 * 86400000) t = new Date(y - 1, month - 1, day).getTime(); return t; }
    return 0;
  }
  var METHOD = /카드|통장|계좌|페이$|페이\s|머니|뱅크|은행|체크|신용|현금|예금/;
  function splitCat(line, known) {
    /* 「|」 없이 붙어 읽힌 줄(「의료/건강신한카드」): 아는 분류로 시작하고 나머지가 결제 수단이면 나눈다 */
    if (!SEP.test(line)) {
      var stuck = (known || []).concat(BS_CATS).filter(function (c) { return c && c.length >= 2 && line.indexOf(c) === 0; }).sort(function (a, b) { return b.length - a.length; })[0], rest = stuck ? line.slice(stuck.length) : '';
      if (rest.length >= 3 && /^\S/.test(rest) && METHOD.test(rest.split(' ')[0])) return { cat: stuck, via: rest.trim() };
    }
    var parts = line.split(SEP).map(function (s) { return s.trim(); }).filter(Boolean), isCat = function (w) { return (known || []).concat(BS_CATS).indexOf(w) >= 0; };
    /* 토스에는 분류가 없고 결제 수단만 있다. 「토스뱅크 카드」를 분류로 만들지 않는다. */
    if (parts.length && !isCat(parts[0]) && METHOD.test(parts.length > 1 ? parts[0] : line.split(' ')[0]) && !(known || []).concat(BS_CATS).some(function (c) { return c && line.indexOf(c + ' ') === 0; })) return { cat: '', via: parts.join(' ') };
    if (parts.length > 1) return { cat: parts[0], via: parts.slice(1).join(' ') };
    var all = (known || []).concat(BS_CATS).sort(function (a, b) { return b.length - a.length; });
    for (var i = 0; i < all.length; i++) if (all[i] && line.indexOf(all[i]) === 0) return { cat: all[i], via: line.slice(all[i].length).trim() };
    var c = line.split(' ')[0] || '';
    return { cat: c, via: line.slice(c.length).trim() };
  }
  function wantsOf(sums) {
    var wants = [0];
    sums.slice(0, 3).forEach(function (x) {
      var vals = x.alt ? [x.v, x.alt] : [x.v], signs = x.s ? [x.s] : [-1, 1], next = [];
      wants.forEach(function (w) { vals.forEach(function (v) { signs.forEach(function (g) { next.push(w + v * g); }); }); });
      wants = next;
    });
    return wants;
  }
  /* 머리글의 한 글자가 틀리게 읽힌 것(「26일 토묘일」「262 토요일」). 못 알아보면 하루 합계가 내역으로 들어간다. */
  function fuzzyHead(x, W, now) {
    if (x.l > W * 0.32) return null;
    var m = x.t.match(/^\s*(?:(\d{1,2})\s*월\s*)?(\d{1,2})\s*(\S?)\s*\(?\s*(\S)\s*(요\s*일|\S일|요\S)(?=$|[\s)·•,\d+\-−–])/);
    if (!m) return null;
    var known = '월화수목금토일'.indexOf(m[4]) >= 0;
    if (!/^요\s*일$/.test(m[5]) && !(known && m[3] === '일')) return null;   /* 「3월생일」 같은 메모를 날짜로 보지 않는다 */
    if (/[가-힣A-Za-z]{2}/.test(x.t.slice(m[0].length).replace(HEAD_WORDS, ' ').replace(/원/g, ''))) return null;
    var days = [+m[2]], mon = m[1] ? +m[1] : 0, date = 0;
    if (m[2].length === 2 && m[3] !== '일') days.push(+m[2].charAt(0));   /* 「2일」을 「22」로 읽음 */
    /* 「25 수요일」은 「25일」에서 「일」이 빠졌거나 「2일」을 「25」로 읽은 것이다. 둘 다 될 수 있으면 앞뒤 머리글에 맞는 날을(fitHead),
       그래도 모르면 오늘과 가까운 날을 쓴다. */
    var alts = known ? days.map(function (d) { return weekdayDate(d, m[4], now, mon); }).filter(Boolean) : [];
    if (alts.length) date = Math.max.apply(null, alts);
    if (!date) { var n = new Date(now), k, t; for (k = 0; k < 3 && !date; k++) { t = new Date(n.getFullYear(), n.getMonth() - k, days[0]); if (t.getDate() === days[0] && t.getTime() <= now) date = t.getTime(); } }
    return date ? { date: date, len: m[0].length, alts: alts } : null;
  }
  /* 될 수 있는 날이 둘인 머리글: 바로 위 머리글보다 앞서지 않고 바로 아래보다 뒤지지 않는 날을 고른다(위가 최근인 목록). */
  function fitHead(heads) {
    heads.forEach(function (h, i) {
      if (!h.hdalts || h.hdalts.length < 2) return;
      var up = 0, dn = 0, j;
      for (j = i - 1; j >= 0 && !up; j--) if (!heads[j].hdalts) up = heads[j].hdate;
      for (j = i + 1; j < heads.length && !dn; j++) if (!heads[j].hdalts) dn = heads[j].hdate;
      var fit = h.hdalts.filter(function (d) { return (!up || d < up) && (!dn || d > dn); });
      if ((up || dn) && fit.length) h.hdate = up && !dn ? Math.max.apply(null, fit) : fit[0];
    });
  }
  /* 가게 이름 · 분류 · 메모가 줄 맞춰 시작하는 왼쪽 자리. 모르면 0 */
  function textLeft(lines, W) {
    var c = lines.filter(function (x) { return !x.amt && !x.head && !x.sure && x.t.length >= 3 && x.l < W * 0.4 && !WDH.test(x.t) && !x.date; }), best = 0, bn = 1;
    c.forEach(function (x) { var n = c.filter(function (y) { return Math.abs(y.l - x.l) < W * 0.015; }).length + (/[|│ㅣ¦]/.test(x.t) ? 1 : 0); if (n > bn || (n === bn && best && x.l < best)) { bn = n; best = x.l; } });
    return best;
  }
  /* 날짜 글자를 통째로 못 읽은 머리글: 같은 줄 오른쪽의 하루 합계만 남아 있다. 이름도 분류도 없는 금액이 바로 아래(다음 머리글까지) 내역의 합과
     꼭 같으면 거기서 날이 바뀐 것이다. 꼭 같지 않으면 아무것도 하지 않는다. 날짜는 위아래 머리글 사이의 날로, 여럿이면 위 머리글의 하루 앞으로 보고 guess 를 단다. */
  function lostHeads(lines, W, heads, colL) {
    var D = 86400000, left = colL || W * 0.17, found = [];
    var amts = lines.filter(function (x) { return x.amt && !x.head && !x.tot && x.r > W * 0.75; }).sort(function (a, b) { return a.top - b.top; });
    amts.forEach(function (L, i) {
      var up = null, dn = null;
      heads.forEach(function (h) { if (h.b <= L.cy) { if (!up || h.top > up.top) up = h; } else if (!dn || h.top < dn.top) dn = h; });
      if (!up || !up.hdate || Math.abs(up.cy - L.cy) < Math.max(up.h, L.h)) return;
      var next = amts[i + 1]; if (!next || (dn && next.top > dn.top)) return;
      var own = lines.some(function (y) {
        if (y === L || y.amt || y.head) return false;
        if (Math.abs(y.cy - L.cy) < Math.max(y.h, L.h) * 0.75) return y.r <= L.l + 4 && y.l > left - W * 0.05;
        return y.cy > L.cy && y.cy < next.cy - Math.max(next.h, y.h) * 0.75;
      });
      if (own) return;
      var end = dn ? dn.top : 1e9, net = 0, out = 0, unknown = false;
      amts.slice(i + 1).forEach(function (a) {
        if (a.top >= end) return;
        var off = lines.some(function (y) { return /취소/.test(y.t) && y.l > W * 0.5 && y.cy >= a.cy - a.h * 0.5 && y.cy < a.cy + a.h * 2.2; }), g = (a.amt.sign === '+' ? 1 : -1) * (off ? -1 : 1);
        if (!a.amt.v) unknown = true;
        net += g * a.amt.v; if (g < 0) out -= a.amt.v;
      });
      var sums = signedAmounts(L.t.replace(HEAD_WORDS, ' ')), wants = sums.length ? wantsOf(sums) : [];
      if (unknown || wants.indexOf(net) < 0 || !net) return;
      var date = up.hdate - D, d = new Date(date); d.setHours(0, 0, 0, 0); date = d.getTime();
      if (dn && dn.hdate && date <= dn.hdate) return;
      found.push({ L: L, date: date, guess: !(dn && dn.hdate && Math.round((up.hdate - dn.hdate) / D) === 2) });
    });
    found.forEach(function (f) { f.L.head = true; f.L.hdate = f.date; f.L.hguess = f.guess; f.L.rest = f.L.t; f.L.amt = null; heads.push(f.L); });
    if (found.length) heads.sort(function (p, q) { return p.top - q.top; });
  }
  function parseBanksalad(lines, W, now, opts) {
    var heads = [];
    lines.forEach(function (x) { if (WDH.test(x.t)) return; var f = fuzzyHead(x, W, now); if (f) { x.head = true; x.hdate = f.date; if (f.alts.length > 1) x.hdalts = f.alts; x.rest = x.t.slice(f.len); heads.push(x); } else if (x.sure && x.hdate) { x.head = true; x.rest = ''; x.sums0 = x.sums; heads.push(x); } });
    lines.forEach(function (x) { var m = x.t.match(WDH); if (m) { x.head = true; x.hdate = weekdayDate(+m[2], m[3], now, m[1] ? +m[1] : 0); x.rest = x.t.slice(m[0].length); heads.push(x); } });
    heads.sort(function (p, q) { return p.top - q.top; });
    fitHead(heads);
    straighten(heads, now);
    /* 가게 이름 왼쪽의 동그란 그림이 글자(「W」 등)로 읽힌 것. 글이 시작하는 자리보다 왼쪽에 있다.
       폭으로만 가리면 「밥」 「약값」처럼 짧은 이름과 메모까지 버린다. */
    var colL = textLeft(lines, W), isIcon = function (x) { return x.t.length <= 2 && (x.r < (colL || W * 0.22) || (x.r < W * 0.22 && !/[가-힣A-Za-z0-9]/.test(x.t))); };
    lostHeads(lines, W, heads, colL);
    var onHead = function (x) { return heads.some(function (h) { return Math.abs(h.cy - x.cy) < Math.max(h.h, x.h) * 0.9; }); };
    heads.forEach(function (h) {
      var txt = h.rest;
      lines.forEach(function (x) { if (x !== h && !x.head && Math.abs(h.cy - x.cy) < Math.max(h.h, x.h) * 0.9) txt += ' ' + x.t; });
      h.sums = h.sums0 || signedAmounts(txt.replace(HEAD_WORDS, ' ')).concat(h.sums2 || []);
    });
    /* 금액 칸에 부호와 숫자로 시작하는데 금액으로 풀리지 않는 줄(「-391,784원」이 「-394구84원」으로 읽힘)도 내역으로 잡아 둔다.
       금액은 아래에서 하루 합계로 거꾸로 셈한다. */
    lines.forEach(function (x) {
      var m = !x.amt && !x.head && x.r > W * 0.75 && x.l > W * 0.4 && x.t.match(/^\s*([+\-−–])\s*\d/);
      if (m) x.amt = { v: 0, alt: 0, sign: m[1] === '+' ? '+' : '-', idx: 0, len: x.t.length, bare: false, loose: true, unknown: true };
    });
    var rows = lines.filter(function (x) { return x.amt && !x.head && !x.tot && !x.bal && !onHead(x) && (x.r > W * 0.6 || !x.amt.bare); });
    /* 첫 날짜 머리글보다 위는 내역이 아닐 수 있다: 맨 위 요약(「지출 486,213원」「남은 예산 2,413,787원」)과 광고.
       화면 맨 위에만 있는 글(목록 · 달력 · 필터 · 남은 예산 …)이 보이면 그 아래부터가 내역이다.
       그런 글이 없으면 앞 그림에서 이어진 내역이므로 그대로 둔다. */
    if (heads.length) {
      var firstTop = heads[0].top, cutY = 0;
      lines.forEach(function (x) { if (x.b < firstTop && BS_TOP.test(x.t)) cutY = Math.max(cutY, x.b); });
      if (cutY) rows = rows.filter(function (a) { return a.top >= firstTop || a.cy > cutY + a.h; });
      /* 달력 보기: 첫 머리글 위에 날짜 숫자들이 가로로 늘어서 있으면(한 줄에 넷 이상) 그 위의 금액은 달력 칸의 하루 합계다. */
      var cells = lines.filter(function (x) { return x.b < firstTop && /^\d{1,2}(\s+\d{1,2})*$/.test(x.t); }), grid = 0;
      cells.forEach(function (c) { var n = cells.reduce(function (k, y) { return Math.abs(y.cy - c.cy) < c.h ? k + y.t.split(' ').length : k; }, 0); if (n >= 4) grid++; });
      if (grid >= 2) rows = rows.filter(function (a) { return a.top >= firstTop; });
    }
    /* 내역의 금액은 오른쪽 끝에 줄 맞춰 있다. 그 줄에서 크게 벗어난 숫자(광고 속 금액 등)는 내역이 아니다. */
    if (rows.length >= 4) {
      var edge = 0, edgeN = 0;
      rows.forEach(function (a) { var n = rows.filter(function (b) { return Math.abs(b.r - a.r) < W * 0.02; }).length; if (n > edgeN) { edgeN = n; edge = a.r; } });
      if (edgeN >= Math.max(3, rows.length * 0.6) && edge > W * 0.7) rows = rows.filter(function (a) { return Math.abs(a.r - edge) < W * 0.06; });
    }
    /* 한 내역에 딸린 글: 금액 줄 a 부터 다음 금액 줄(또는 날짜 머리글) 바로 위까지.
       금액 줄 아래의 글은 가로줄끼리 묶는다. 「분류」와 「수단」이 따로 읽혀도 한 줄로 본다. */
    var blockOf = function (a, next) {
      var bot = next ? next.top - next.h * 0.5 : 1e9, hd = 0, head = null;
      heads.forEach(function (h) { if (h.top < a.top) { hd = h.hdate || hd; head = h; } else if (h.top < bot) bot = h.top - 1; });
      var zone = lines.filter(function (x) { return x !== a && !x.head && !x.amt && x.cy > a.top - a.h * 0.5 && x.cy < bot; });
      var below = zone.filter(function (x) { return x.cy > a.cy + a.h * 0.4 && x.l < W * 0.62 && !/^(결제|승인)?\s*취소$/.test(x.t) && !isIcon(x); })
        .sort(function (p, q) { return p.top - q.top || p.l - q.l; });
      var subs = [];
      below.forEach(function (x) {
        var last = subs[subs.length - 1];
        if (last && Math.abs(last.cy - x.cy) < Math.max(last.h, x.h) * 0.6) last.parts.push(x);
        else subs.push({ cy: x.cy, h: x.h, parts: [x] });
      });
      return { hd: hd, head: head, zone: zone, subs: subs };
    };
    var subText = function (s) { return s ? s.parts.sort(function (p, q) { return p.l - q.l; }).map(function (x) { return x.t; }).join(' | ') : ''; };
    /* 금액 줄을 통째로 놓친 내역 찾기. 한 내역 아래에는 「분류 | 수단」과 메모뿐인데,
       그 밑에 가게 이름과 「분류 | 수단」이 또 나오면 그 사이의 금액을 못 읽은 것이다.
       「|」를 못 읽어 분류 줄인지 알 수 없을 때는 줄 사이 틈으로 본다: 한 내역 안의 줄은 바짝 붙어 있고(글자 높이의 0.6배쯤),
       내역과 내역 사이는 넓다(2배쯤). 넓은 틈 뒤에 두 줄이 바짝 붙어 나오면 새 내역이다.
       그 자리에 금액을 모르는 내역을 하나 세워 두고, 금액은 아래에서 하루 합계로 거꾸로 셈한다.
       (그냥 두면 놓친 내역의 가게 이름이 윗 내역의 메모로 들어가 이름까지 틀린다.) */
    var knownCats = ((opts && opts.cats) || []).concat(BS_CATS).filter(Boolean);
    var catShaped = function (s) {
      var p = s.split(/\s*[|│ㅣ¦]\s*/);
      if (p.length > 1) return p[0].length > 0 && p[0].length <= 12 && !/\d\s*:\s*\d/.test(p[0]);
      p = s.split(SEP);
      if (p.length > 1 && knownCats.indexOf(p[0].trim()) >= 0) return true;
      return knownCats.some(function (c) { return s.indexOf(c + ' ') === 0; });
    };
    var gapOf = function (p, q) { return (q.cy - q.h / 2) - (p.cy + p.h / 2); };
    var orphanIn = function (sb, from) {
      for (var j = from; j < sb.length - 1; j++) {
        if (catShaped(subText(sb[j]))) continue;
        if (catShaped(subText(sb[j + 1]))) return j;
        if (gapOf(sb[j], sb[j + 1]) < Math.max(sb[j].h, sb[j + 1].h) && (j === 0 || gapOf(sb[j - 1], sb[j]) > 1.25 * Math.max(sb[j].h, sb[j - 1].h))) return j;
      }
      return -1;
    };
    var ghostAt = function (sub) {
      var gt = Math.min.apply(null, sub.parts.map(function (x) { return x.top; })), gb = Math.max.apply(null, sub.parts.map(function (x) { return x.b; }));
      return { t: '', l: W, r: W, top: gt, b: gb, h: Math.max(1, gb - gt), cy: (gt + gb) / 2, amt: { v: 0, alt: 0, sign: '-', idx: 0, len: 0, bare: false, loose: true, unknown: true, orphan: true } };
    };
    /* 날짜 머리글 바로 아래 첫 내역의 금액을 놓친 경우: 머리글과 그 아래 첫 금액 줄 사이에는 원래 아무 글도 없다. */
    heads.forEach(function (h) {
      var first = null;
      rows.forEach(function (a) { if (a.top > h.top && !onHead(a) && (!first || a.top < first.top)) first = a; });
      var sb = blockOf({ top: h.b, b: h.b, h: 1, cy: h.b }, first).subs, at = orphanIn(sb, 0);
      if (at >= 0) rows.push(ghostAt(sb[at]));
    });
    rows.sort(function (p, q) { return p.top - q.top; });
    for (var ri = 0; ri < rows.length && rows.length < 5000; ri++) {
      var sb = blockOf(rows[ri], rows[ri + 1]).subs, at = orphanIn(sb, 1);
      if (at >= 0) rows.splice(ri + 1, 0, ghostAt(sb[at]));
    }
    var out = [];
    rows.forEach(function (a, k) {
      var blk = blockOf(a, rows[k + 1]), zone = blk.zone, subs = blk.subs, hd = blk.hd, head = blk.head;
      var inline = cleanName(a.t.slice(0, a.amt.idx));
      var same = zone.filter(function (x) { return Math.abs(x.cy - a.cy) < a.h * 0.75 && x.l < a.l && !isIcon(x); }).sort(function (p, q) { return p.l - q.l; });
      /* 금액이 두 줄의 가운데 높이에 있는 화면(토스): 왼쪽의 윗줄이 가게, 아랫줄이 결제 수단이다. 한 이름으로 붙이지 않는다. */
      if (same.length > 1) {
        var topRow = same.reduce(function (m, x) { return x.cy < m.cy ? x : m; }, same[0]), low = same.filter(function (x) { return x.cy - topRow.cy > topRow.h * 0.7; });
        if (low.length) {
          same = same.filter(function (x) { return low.indexOf(x) < 0; });
          subs = subs.map(function (g) { return { cy: g.cy, h: g.h, parts: g.parts.filter(function (x) { return low.indexOf(x) < 0; }) }; }).filter(function (g) { return g.parts.length; });
          subs.unshift({ cy: low[0].cy, h: low[0].h, parts: low });
        }
      }
      var shop = tidy((same.length ? same.map(function (x) { return x.t; }).join(' ') + ' ' : '') + inline);
      var cancel = zone.some(function (x) { return /취소/.test(x.t) && x.l > W * 0.5; }) || /취소/.test(a.t);
      var catLine = subText(subs[0]), memo = subs[1] ? subs[1].parts.map(function (x) { return x.t; }).join(' ') : '';
      var sc = splitCat(catLine, opts && opts.cats), cat = sc.cat, via = sc.via, time = null;
      [catLine, memo].forEach(function (s) { var m = s.match(TIME); if (!time && m) time = [+m[1], +m[2]]; });
      if (/\d\s*:\s*\d/.test(cat) || cat.length > 12 || /^[\d\s.,:\-]+$/.test(cat)) cat = '';
      if (TIME.test(memo) && cleanName(memo).length < 2) memo = '';
      via = via.replace(/\d{1,2}\s*:\s*\d{2}/g, ' ').replace(/\s+/g, ' ').trim();
      memo = tidy(memo);
      /* 글자 읽기가 한 글자 이름(「술」)을 아예 못 읽는 일이 있다. 금액과 분류가 있으면 버리지 않고 분류를 이름으로 넣는다. */
      var name = (memo || shop || tidy(cat)).slice(0, 30);
      /* 화면 맨 위에서 날짜만 잘리고 하루 합계만 남은 줄(「+74,000 -85,000」)은 내역이 아니다. */
      if (!name || (!cat && /^[+\-−–][\d,. ]+\S{0,2}$/.test(name))) return;
      var type = a.amt.sign === '+' ? 'in' : 'out';
      if (cancel) type = type === 'in' ? 'out' : 'in';
      var method = /통장|계좌|입출금|저축/.test(via) ? '계좌' : /현금/.test(via) ? '현금' : /삼성\s*페이/.test(via) ? '삼성페이' : /페이|간편결제|머니/.test(via) ? '기타' : '카드';
      var date = hd, hasDate = !!date;
      if (!date) { var n = new Date(now); date = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime(); }
      out.push({ ts: date + (time ? (time[0] * 60 + time[1]) * 60000 : 12 * 3600000), amount: a.amt.v, type: type, memo: name, shop: shop, cat: cat.slice(0, 12), via: via, method: method, hasTime: !!time, hasDate: hasDate, raw: [shop, a.t, catLine, memo].join(' ').slice(0, 200),
        _head: head, _alts: a.amt.alts || (a.amt.alt ? [a.amt.alt] : []), noName: !memo && !shop, guess: head && head.hguess ? true : undefined, dayGuess: !!(head && head.hguess), _differ: !!a.amt.differ, _unk: !!a.amt.unknown, _orph: !!a.amt.orphan, _cancel: cancel, _txt: a.t });
    });
    /* 하루 합계와 견주기: 맨 아래 날은 화면이 잘렸을 수 있으므로 맞을 때만 알려 준다.
       합이 안 맞으면 차례로 해 본다.
        1) 달리 읽힐 수 있는 금액(_alts: 끝의 「원」이 숫자로 읽힌 것, 줄이 그어져 두 번 읽은 값이 다른 것)을 바꿔 본다.
        2) 금액을 못 읽은 내역이 하나뿐이면 합계에서 나머지를 빼서 채운다.
        3) 줄이 그어진 「결제 취소」 금액은 숫자 한 자리가 틀리게 읽히곤 한다(가상 휴대폰에서 1 을 4 로 읽음).
           그런 내역의 숫자 한 자리를 헷갈리는 짝(1↔4 등)으로 바꾸면 합계가 맞고, 그런 후보가 하나뿐일 때만 고친다.
           줄이 없는 금액은 건드리지 않는다: 내역 하나를 통째로 못 읽은 것을 다른 금액을 고쳐 가려 버리면 안 된다.
       2) 와 3) 으로 고친 내역은 fix 로 표시해 사용자가 확인하게 한다. */
    var days = [], lowDay = null, sgn = function (o) { return o.type === 'in' ? 1 : -1; };
    var netOf = function (list) { return list.reduce(function (t, o) { return t + sgn(o) * o.amount; }, 0); };
    var CONFUSE = { '41': 1, '14': 1, '71': 1, '17': 1, '83': 1, '38': 1, '80': 1, '08': 1, '65': 1, '56': 1, '94': 1, '49': 1, '86': 1, '68': 1, '60': 1, '06': 1, '90': 1, '09': 1, '53': 1, '35': 1, '72': 1, '27': 1, '98': 1, '89': 1 };
    heads.forEach(function (h, i) {
      var mine = out.filter(function (o) { return o._head === h; }), last = i === heads.length - 1;
      if (!h.sums.length || !h.hdate) return;
      /* 머리글의 합계로 볼 수 있는 값들. 맨 앞이 읽은 그대로(부호를 못 읽은 숫자는 나간 돈으로 봄). */
      var wants = wantsOf(h.sums);
      if (onlyOut(h.sums)) { var inn = netOf(mine) - sumOut(mine); if (inn) wants = wants.concat(wants.map(function (w) { return w + inn; })); }
      /* 화면의 하루 합계에 카드대금 · 이체가 들어 있지 않을 수도 있다 */
      var mv = movedSum(mine); if (mv) wants = wants.concat(wants.map(function (w) { return w + mv; }));
      var ok = false, want = wants[0], fixed = 0;
      /* 금액을 아는 내역만으로 합이 맞는지(둘로 읽히는 금액은 바꿔 가며) */
      var balance = function (list) {
        if (wants.indexOf(netOf(list)) >= 0) { want = netOf(list); return true; }
        /* 되도록 적게 바꾸는 쪽을 고른다(여럿을 한꺼번에 바꿔 우연히 맞는 것을 피함) */
        var alts = list.filter(function (o) { return o._alts.length; }).slice(0, 8), pick = [], best = null;
        (function walk(j, net, changed) {
          if (best && changed >= best.changed) return;
          if (j === alts.length) { if (changed && wants.indexOf(net) >= 0) best = { pick: pick.slice(), net: net, changed: changed }; return; }
          var o = alts[j];
          pick[j] = o.amount; walk(j + 1, net, changed);
          o._alts.forEach(function (v) { pick[j] = v; walk(j + 1, net + sgn(o) * (v - o.amount), changed + 1); });
        })(0, netOf(list), 0);
        if (!best) return false;
        alts.forEach(function (o, j) { o.amount = best.pick[j]; });
        want = best.net;
        return true;
      };
      var solid = mine.filter(function (o) { return !o._orph; }), unk = mine.filter(function (o) { return o._unk; });
      var known = mine.filter(function (o) { return !o._unk; });
      /* 금액 줄을 놓쳤다고 본 자리를 빼고도 합이 맞으면 그 자리는 내역이 아니었다. */
      if (!solid.some(function (o) { return o._unk; }) && balance(solid)) { ok = true; mine.forEach(function (o) { if (o._orph) o._drop = true; }); }
      /* 2) 금액을 못 읽은 한 건: 읽다 만 금액은 첫 숫자가 같아야 하고, 금액 줄이 아예 없던 것은 화면이 잘렸을 수 있는 맨 아래 날에는 채우지 않는다. */
      if (!ok && unk.length === 1 && !(unk[0]._orph && last)) {
        var u = unk[0], lead = (u._txt.match(/\d/) || [''])[0];
        wants.some(function (w) {
          var need = (w - netOf(known)) * sgn(u);
          if (u._orph && need < 0) need = -need; else if (u._orph && u._cancel) return false;
          if (need < 1 || need > 99999999 || (!u._orph && String(need).charAt(0) !== lead)) return false;
          if (u._orph && (w - netOf(known)) * sgn(u) < 0) u.type = u.type === 'in' ? 'out' : 'in';
          u.amount = need; u._unk = false; u.fix = 'sum'; ok = true; want = w; fixed++;
          return true;
        });
      }
      /* 3) 숫자 한 자리 */
      if (!ok && !unk.length && known.length && !last) {
        var cands = [];
        wants.forEach(function (w) {
          var diff = w - netOf(mine);
          known.forEach(function (o) {
            if (!o._cancel) return;
            var to = o.amount + diff * sgn(o), a = String(o.amount), b = String(to), k, at = -1;
            if (to < 1 || a.length !== b.length) return;
            for (k = 0; k < a.length; k++) if (a.charAt(k) !== b.charAt(k)) { if (at >= 0) return; at = k; }
            if (at >= 0 && CONFUSE[a.charAt(at) + b.charAt(at)]) cands.push({ o: o, to: to, w: w });
          });
        });
        if (cands.length === 1) { cands[0].o.was = cands[0].o.amount; cands[0].o.amount = cands[0].to; cands[0].o.fix = 'digit'; ok = true; want = cands[0].w; fixed++; }
      }
      var live = mine.filter(function (o) { return !o._drop; });
      if (!ok && last) lowDay = { date: h.hdate, wants: wants };
      if (ok || !last) days.push({ date: h.hdate, ok: ok, want: want, got: netOf(live.filter(function (o) { return !o._unk; })), n: live.length, fixed: fixed });
      live.forEach(function (o) { o.chk = o.fix ? 'fix' : ok ? 'ok' : last ? '' : 'bad'; });
    });
    out = out.filter(function (o) { return !o._drop; });
    /* 줄이 그어진 금액을 두 번 읽은 값이 달랐는데 하루 합계로도 가리지 못했으면(합계가 없거나 안 맞는 날) 사용자가 보게 한다. */
    out.forEach(function (o) { if (o._differ && !o.fix && o.chk !== 'ok') { o.fix = 'strike'; o.chk = 'fix'; } });
    out.forEach(function (o) { if (o._unk) o.noAmt = true; delete o._head; delete o._alts; delete o._differ; delete o._unk; delete o._orph; delete o._cancel; delete o._txt; });
    if (out.length) out[out.length - 1].edge = true;   /* 화면 맨 아래 내역: 메모나 「결제 취소」가 잘렸을 수 있다 */
    return { items: out, kind: 'banksalad', days: days, low: lowDay, heads: heads.filter(function (h) { return h.hdate; }).map(function (h) { return { date: h.hdate, top: h.top, wants: h.sums.length ? wantsOf(h.sums) : null, out: onlyOut(h.sums) }; }) };
  }

  /* 화면마다 되풀이해 찍히는 것을 걷어 낸다: 맨 아래 단추 줄(홈 · 자산 · 가계부 …)과 「AD」가 붙은 광고 칸.
     그대로 두면 맨 아래 내역의 메모로 붙거나 「금액 못 읽음」이 되고, 여러 장을 이을 때 겹친 자리를 못 찾는다. */
  var NAV = /^(홈|자산|가계부|건강|금융\s*쇼핑|금융|쇼핑|혜택|전체|마이|내\s*정보|더\s*보기|소비|추천|보험|투자|연금)$/;
  function stripFrame(lines, W, H) {
    var words = function (t) { return t.split(' ').filter(function (w) { return NAV.test(w); }).length; };
    var low = lines.filter(function (x) { return x.top > H - W * 0.2 && !/\d/.test(x.t) && x.t.split(' ').every(function (w) { return w.length <= 5; }); }), navTop = 0;
    low.forEach(function (x) {
      var row = low.filter(function (y) { return Math.abs((y.top + y.b) - (x.top + x.b)) / 2 < (x.b - x.top) * 0.8; });
      var n = row.reduce(function (k, y) { return k + words(y.t); }, 0), wide = Math.max.apply(null, row.map(function (y) { return y.r; })) - Math.min.apply(null, row.map(function (y) { return y.l; }));
      /* 단추 이름을 몰라도, 금액 없이 짧은 글 넷 이상이 화면 폭에 흩어져 있으면 단추 줄이다(내역의 줄은 왼쪽에 모여 있다) */
      var any = row.length >= 3 && wide > W * 0.6 && row.reduce(function (k, y) { return k + y.t.split(' ').length; }, 0) >= 4;
      if (any || (n >= 3 && wide > W * 0.5)) navTop = navTop ? Math.min(navTop, x.top) : x.top;
    });
    if (navTop) lines = lines.filter(function (x) { return x.top < navTop - W * 0.01 && x.b < navTop + W * 0.01; });
    lines.filter(function (x) { return x.l > W * 0.8 && /^[|lI\s]*AD$/.test(x.t); }).forEach(function (ad) {
      lines = lines.filter(function (x) { var cy = (x.top + x.b) / 2; return x !== ad && !(cy > ad.top - W * 0.03 && cy < ad.top + W * 0.13 && !(x.r > W * 0.9 && /^\s*[+\-−–]\s*\d/.test(x.t))); });
    });
    return lines;
  }
  function readShot(shot, now, opts) {
    now = now || Date.now();
    var lines = (shot.lines || []).filter(function (x) { return x && x.t && String(x.t).trim(); }).map(function (x) {
      return { t: String(x.t).replace(/\s+/g, ' ').trim(), t2: x.t2 ? String(x.t2).replace(/\s+/g, ' ').trim() : '', l: +x.l || 0, top: +x.top || 0, r: +x.r || 0, b: +x.b || 0 };
    }).sort(function (a, b) { return a.top - b.top || a.l - b.l; });
    lines.forEach(function (x) { x.t = fixDigits(x.t); if (x.t2) x.t2 = fixDigits(x.t2); });
    var W = shot.w || Math.max.apply(null, lines.map(function (x) { return x.r; }).concat([1]));
    lines = stripFrame(lines, W, shot.h || Math.max.apply(null, lines.map(function (x) { return x.b; }).concat([1])));
    lines.forEach(function (x) { x.h = Math.max(1, x.b - x.top); x.cy = (x.top + x.b) / 2; x.amt = amountOf(x.t, x.r > W * 0.75 && x.l > W * 0.4, x.r > W * 0.75); if (x.t2) strikeAmount(x, W); });
    fixTimes(lines, W);
    /* 이름에 금액이 든 것(「1,000원샵  -5,000원」)은 금액 줄이 아니다: 오른쪽에 진짜 금액이 따로 있다 */
    lines.forEach(function (x) {
      if (!x.amt || x.r > W * 0.6 || WDH.test(x.t) || headOf(x.t, now)) return;
      /* 이름의 앞만 읽혀 「1,000」만 남은 것도 이름이다(부호가 없음) */
      if (x.amt.sign && x.t.replace(AMT, ' ').replace(SUM_WORDS, '').replace(/[^가-힣A-Za-z]/g, '').length < 1) return;
      if (lines.some(function (y) { return y !== x && y.amt && y.amt.sign && y.l > x.r && y.r > W * 0.75 && Math.abs(y.cy - x.cy) < Math.max(x.h, y.h) * 0.6; })) x.amt = null;
    });
    lines.forEach(function (x) { x.date = findDate(x.t, now); });
    markBalances(lines, W);
    markHeads(lines, W, now);
    var first = parseAmountFirst(lines, W, now);
    if (first) return first;
    if ((opts && opts.bs) || lines.some(function (x) { return WDH.test(x.t); })) return parseBanksalad(lines, W, now, opts);

    /* 요약 칸의 낱말(한도 · 포인트 · 누적 …)이 든 진짜 내역(「삼성카드 연회비 -50,000원」「포인트 충전」「한도약국」)은 버리지 않는다:
       날짜 머리글 아래에 있고, 금액에 + - 가 붙었고, 요약 낱말을 빼도 남는 말이 있는 것. */
    var listTop = 1e9;
    lines.forEach(function (x) { if (!x.amt && x.top < listTop && x.l < W * 0.32 && (x.sure || headOf(x.t, now))) listTop = x.top; });
    var skips = function (label, a) { return SKIP.test(label) && !(a.amt.sign && a.top > listTop && label.replace(AMT, ' ').replace(SUM_WORDS, '').replace(/[^가-힣A-Za-z]/g, '').length >= 2); };
    /* 금액이 적힌 줄을 고른다. 잔액 · 합계처럼 내역이 아닌 숫자는 버린다. */
    var rows = lines.filter(function (x) {
      if (!x.amt || x.tot || x.sure || x.bal) return false;
      if (skips(x.t, x)) return false;
      if (x.amt.bare && x.l < W * 0.45) return false;
      return true;
    });
    /* 같은 가로줄 왼쪽에 "잔액" 같은 낱말이 따로 떨어져 있어도 버린다. */
    rows = rows.filter(function (a) {
      return !lines.some(function (x) { return x !== a && Math.abs(x.cy - a.cy) < a.h * 0.7 && x.r <= a.l + 4 && skips(x.t, a) && !x.amt; });
    });
    /* 바로 위에 「이용금액」 같은 제목이 붙은 큰 숫자(요약 칸)도 버린다. */
    rows = rows.filter(function (a) {
      var up = null;
      lines.forEach(function (x) { if (x !== a && x.b <= a.top + 2 && a.top - x.b < a.h * 2 && Math.abs(x.l - a.l) < W * 0.12 && (!up || x.b > up.b)) up = x; });
      return !(up && skips(up.t, a) && !up.amt);
    });
    /* 금액이 오른쪽 끝에 줄 맞춰 있는 목록이면, 그 줄에서 크게 벗어난 숫자(계좌 잔액 등)는 내역이 아니다. */
    if (rows.length >= 4) {
      var edge = 0, edgeN = 0;
      rows.forEach(function (a) { var n = rows.filter(function (b) { return Math.abs(b.r - a.r) < W * 0.025; }).length; if (n > edgeN) { edgeN = n; edge = a.r; } });
      if (edgeN >= Math.max(3, rows.length * 0.6) && edge > W * 0.7) rows = rows.filter(function (a) { return a.r > edge - W * 0.25; });
    }

    /* 금액 줄이 아닌 글은 가장 가까운 금액 줄에 딸린 것으로 본다. 날짜만 적힌 머리글은 어디에도 딸리지 않는다. */
    lines.forEach(function (x) {
      if (x.tot || x.bal) return;
      if (x.sure) { x.head = true; x.date = x.hdate; return; }
      x.head = !!x.date && !x.amt && cleanName(x.t).replace(/[()월화수목금토일요\s오늘어제]/g, '').length < 2;
      if (rows.indexOf(x) >= 0) return;
      var best = null, bd = 1e9;
      rows.forEach(function (r) { var d = Math.abs(x.cy - r.cy); if (d < bd - 0.5) { bd = d; best = r; } });
      /* 시각이 같이 적혔거나 금액 줄에 바짝 붙은 날짜는 머리글이 아니라 그 내역의 날짜다. */
      if (x.head && (TIME.test(x.t) || (best && bd < best.h * 1.6))) x.head = false;
      if (x.head) return;
      x.own = best;
    });
    var out = [], headDate = 0, headLine = null, li = 0, colL = textLeft(lines, W);
    rows.forEach(function (a, k) {
      /* 이 금액 줄보다 위에 있는 날짜 머리글 가운데 가장 가까운 것 */
      for (; li < lines.length && lines[li].top <= a.top + a.h * 0.5; li++) {
        var x = lines[li];
        if (x.head) { headDate = x.date; headLine = x; }
      }
      var prev = rows[k - 1], next = rows[k + 1];
      var topLim = prev ? Math.max(prev.b, a.top - a.h * 3.2) : a.top - a.h * 3.2;
      var botLim = next ? Math.min(next.top - next.h * 0.6, a.b + a.h * 3.2) : a.b + a.h * 3.2;
      var block = lines.filter(function (x) { return x.own === a && x.cy > topLim && x.cy < botLim; });

      /* 가게 이름: 금액과 같은 줄에 적힌 글 → 같은 가로줄 왼쪽 → 바로 위 → 바로 아래 */
      var inline = cleanName(a.t.slice(0, a.amt.idx) + ' ' + a.t.slice(a.amt.idx + a.amt.len));
      var letters = function (x) { return cleanName(x.t).replace(/[^가-힣A-Za-z0-9]/g, ''); };
      var named = function (x) { var c = cleanName(x.t), k = letters(x); return (k.length >= 2 || (k.length === 1 && x.t.length === 1 && colL && Math.abs(x.l - colL) < W * 0.015)) && /[가-힣A-Za-z]/.test(k) && !NOISE.test(c) && !TITLE.test(c) && !skips(x.t, a); };
      var same = block.filter(function (x) { return Math.abs(x.cy - a.cy) < a.h * 0.75 && x.l < a.l && named(x); }).sort(function (p, q) { return letters(q).length - letters(p).length; });
      var above = block.filter(function (x) { return x.cy < a.cy - a.h * 0.4 && named(x) && !(x.date && cleanName(x.t).length < 2); }).sort(function (p, q) { return q.cy - p.cy; });
      var below = block.filter(function (x) { return x.cy > a.cy + a.h * 0.4 && named(x); }).sort(function (p, q) { return p.cy - q.cy; });
      if (above.length && prev && above[0].cy < prev.cy) above = [];
      /* 위와 아래에 다 글이 있으면 금액 줄에 훨씬 가까운 쪽이 가게 이름이다(멀리 있는 것은 화면 제목일 수 있다). */
      if (above.length && below.length && (below[0].cy - a.cy) < (a.cy - above[0].cy) * 0.6) above = [];
      var name = '';
      if (inline.length >= 2 && !NOISE.test(inline) && /[가-힣A-Za-z]/.test(inline)) name = inline;
      else if (same.length) name = cleanName(same[0].t);
      else if (above.length) name = cleanName(above[0].t);
      else if (below.length) name = cleanName(below[0].t);
      name = tidy(name);
      if (!name) return;

      var all = [a].concat(block), text = all.map(function (x) { return x.t; }).join(' ');
      /* 취소 표시는 그 내역의 금액 줄이나 바로 아래에 붙는다. 위쪽에 있는 「취소」는 화면의 탭 이름일 수 있다. */
      var near = [a].concat(block.filter(function (x) { return x.cy > a.cy - a.h * 0.75 && x.cy - a.cy < a.h * 2.4; })).map(function (x) { return x.t; }).join(' ');
      if (/취소|환불\s*완료|승인\s*거절|거절/.test(near) && !/취소\s*수수료/.test(near)) return;
      var date = 0, time = null;
      all.forEach(function (x) { if (!date && x.date) date = x.date; var m = x.t.match(TIME); if (!time && m) time = [+m[1], +m[2]]; });
      if (!date) date = headDate;
      var hasDate = !!date;
      if (!date) { var n = new Date(now); date = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime(); }
      var ts = date + (time ? (time[0] * 60 + time[1]) * 60000 : 12 * 3600000);
      var type = a.amt.sign === '+' || (/입금|환급|급여|받은|받음/.test(text) && a.amt.sign !== '-') ? 'in' : 'out';
      var method = /출금|이체|송금|입금|계좌|통장/.test(text) ? '계좌' : /삼성\s*페이/.test(text) ? '삼성페이' : '카드';
      out.push({ ts: ts, amount: a.amt.v, type: type, memo: name, method: method, hasTime: !!time, hasDate: hasDate, raw: text.slice(0, 200), _head: headLine, _alt: a.amt.alt });
    });
    return { items: out, kind: 'list', days: checkDays(out) };
  }
  /* 머리글의 하루 합계와 견준다. 화면마다 합계가 뜻하는 것(나간 돈만 · 오간 돈의 차)이 달라, 맞는 날이 하나라도 있어야
     안 맞는 날을 「합계가 다름」으로 알린다. 둘로 읽히는 금액은 합계가 맞는 쪽으로 고른다. */
  function checkDays(out) {
    var heads = [], days = [], any = false;
    out.forEach(function (o) { if (o._head && heads.indexOf(o._head) < 0) heads.push(o._head); });
    heads.forEach(function (h, i) {
      var sums = (h.sums || []).concat(h.sums2 || []), mine = out.filter(function (o) { return o._head === h; });
      if (!sums.length || !mine.length) return;
      var wants = wantsOf(sums), net = function () { return mine.reduce(function (n, o) { return n + (o.type === 'in' ? o.amount : -o.amount); }, 0); };
      var fits = function () { var a = net(), b = sumOut(mine); return wants.indexOf(a) >= 0 || wants.indexOf(b) >= 0; };
      var ok = fits();
      if (!ok) ok = mine.some(function (o) { if (!o._alt) return false; var was = o.amount; o.amount = o._alt; if (fits()) return true; o.amount = was; return false; });
      any = any || ok;
      days.push({ date: h.hdate || h.date, ok: ok, want: ok ? net() : wants[0], got: net(), n: mine.length, fixed: 0, last: i === heads.length - 1, mine: mine });
    });
    days = days.filter(function (d) { return d.ok || (any && !d.last); });
    days.forEach(function (d) { d.mine.forEach(function (o) { o.chk = d.ok ? 'ok' : 'bad'; }); delete d.mine; delete d.last; });
    out.forEach(function (o) { delete o._head; delete o._alt; });
    return days;
  }

  /* ---------- 금액이 윗줄에 굵게, 그 아래에 「가게 | 결제 수단」이 적힌 화면(토스의 소비 내역) ----------
     금액이 왼쪽에 줄 맞춰 있고 그 바로 아래에 글이 딸려 있을 때만 이 길로 간다. */
  function parseAmountFirst(lines, W, now) {
    var left = lines.filter(function (x) { return !x.sure && !x.tot && x.l < W * 0.4 && x.r < W * 0.72 && /^\s*[+\-−–~]\s*[\dlI|]/.test(x.t) && !TIME.test(x.t); });
    var a0 = left.map(function (x) { return { x: x, amt: amountOf(x.t, true, true) }; }).filter(function (o) { return o.amt; });
    var under = function (x) { return lines.filter(function (y) { return !y.sure && !y.tot && y !== x && y.cy > x.cy + x.h * 0.4 && y.top - x.b < x.h * 1.2 && y.l > x.l - W * 0.04 && y.l < W * 0.8 && /[가-힣A-Za-z]{2}/.test(y.t); }); };
    a0 = a0.filter(function (o) { o.sub = under(o.x); return o.sub.length; });
    if (!a0.length) return null;
    var rightN = lines.filter(function (x) { return x.amt && x.amt.sign && !x.tot && !x.sure && !x.bal && x.l > W * 0.5; }).length;
    var col = a0.filter(function (o) { return a0.filter(function (p) { return Math.abs(p.x.l - o.x.l) < W * 0.03; }).length >= a0.length * 0.6; });
    if (col.length < Math.max(1, rightN + 1) || (col.length < 2 && !lines.some(function (x) { return x.sure; }))) return null;
    var out = [];
    col.forEach(function (o, k) {
      var nx = col[k + 1], head = null, x = o.x;
      lines.forEach(function (h) { if ((h.sure || headOf(h.t, now)) && h.top < x.top && (!head || h.top > head.top)) head = h; });
      var sub = o.sub.filter(function (y) { return !nx || y.cy < nx.x.top; }).sort(function (p, q) { return Math.abs(p.cy - q.cy) < p.h * 0.6 ? p.l - q.l : p.cy - q.cy; });
      if (!sub.length) return;
      var row = sub.filter(function (y) { return Math.abs(y.cy - sub[0].cy) < y.h * 0.6; }).map(function (y) { return y.t; }).join(' | ');
      var time = null, m = (row + ' ' + x.t).match(TIME); if (m) time = [+m[1], +m[2]];
      var parts = row.replace(/\d{1,2}\s*:\s*\d{2}/g, ' ').split(/\s*[|│ㅣ¦·•]\s*|\s+[Il1!]\s+/).map(function (p) { return p.trim(); }).filter(Boolean);
      /* 가운데 줄(|)을 못 읽어 「통장 이자 토스뱅크 카드」로 붙은 것 */
      var glued = parts.length === 1 && parts[0].match(/^(.*\S)\s+(\S*(?:뱅크|은행)\s?(?:체크)?(?:카드|통장)|\S{2,}카드|\S{2,}페이)$/);
      if (glued && glued[1].length >= 2) parts = [glued[1], glued[2]];
      var name = tidy(cleanName(parts[0] || '')), via = parts.slice(1).join(' ');
      if (!name || /취소(?!\s*수수료)|거절/.test(x.t + ' ' + row)) return;
      var hd = head ? (head.sure ? head.hdate : headOf(head.t, now).date) : 0, date = hd, n = new Date(now);
      if (!date) date = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
      out.push({ ts: date + (time ? (time[0] * 60 + time[1]) * 60000 : 12 * 3600000), amount: o.amt.v, type: o.amt.sign === '+' ? 'in' : 'out', memo: name, shop: name, cat: '', via: via, method: /통장|계좌/.test(via) ? '계좌' : /페이|머니/.test(via) ? '기타' : '카드',
        hasTime: !!time, hasDate: !!hd, raw: (x.t + ' ' + row).slice(0, 200), _head: head, _alt: o.amt.alt });
    });
    return out.length ? { items: out, kind: 'list', days: checkDays(out) } : null;
  }
  function parseShot(shot, now, opts) { return readShot(shot, now, opts).items; }

  function dayKey(ts) { var d = new Date(ts); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); }
  function midnight(ts) { var d = new Date(ts); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }

  /* 두 이름이 같은 가게로 보이는지(겹쳐 찍은 두 장에서 글자 한두 개를 다르게 읽는 일이 있다) */
  function alike(a, b) {
    a = String(a).replace(/\s/g, ''); b = String(b).replace(/\s/g, '');
    if (a === b) return true;
    var sh = a.length <= b.length ? a : b, lo = sh === a ? b : a, hit = 0;
    if (sh.length < 2) return false;
    for (var i = 0; i < sh.length; i++) if (lo.indexOf(sh[i]) >= 0) hit++;
    return hit / sh.length >= 0.6 && sh.length / lo.length >= 0.5;
  }

  /* 글자 한두 개를 다르게 읽은 낱말(「술쇼핑」과 「술소핑」, 「카페/간식」과 「카페간식」)을 하나로 모은다.
     이미 쓰는 이름(known)이 있으면 그것으로, 없으면 이번에 더 많이 나온 표기로 맞춘다.
     두 글자짜리(「교통」과 「교통비」 같은 것)는 서로 다른 말일 수 있어 건드리지 않는다. */
  function editDist(a, b) {
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  function nearWord(a, b) {
    a = String(a).replace(/\s/g, ''); b = String(b).replace(/\s/g, '');
    var n = Math.min(a.length, b.length);
    if (a === b) return true;
    if (n < 3 || Math.abs(a.length - b.length) > (n >= 6 ? 2 : 1)) return false;
    return editDist(a, b) <= (n >= 6 ? 2 : 1);
  }
  function unify(items, key, known) {
    var cnt = {}, order = [], isKnown = {}, map = {};
    known = (known || []).filter(Boolean);
    known.forEach(function (k) { isKnown[k] = 1; });
    items.forEach(function (o) { var v = o[key]; if (!v) return; if (!cnt[v]) { cnt[v] = 0; order.push(v); } cnt[v]++; });
    order.sort(function (a, b) { return cnt[b] - cnt[a]; });
    order.forEach(function (v, i) {
      if (isKnown[v]) return;
      var hit = '', k, c;
      for (k = 0; k < known.length && !hit; k++) if (nearWord(v, known[k])) hit = known[k];
      for (k = 0; k < i && !hit; k++) { c = map[order[k]] || order[k]; if (cnt[order[k]] > cnt[v] && nearWord(v, c)) hit = c; }
      if (hit && hit !== v) map[v] = hit;
    });
    items.forEach(function (o) { if (map[o[key]]) o[key] = map[o[key]]; });
  }

  /* ---------- 뱅크샐러드 화면 여러 장 잇기 ----------
     캡처 한 장은 긴 목록의 한 토막이다. 그래서 내역 하나하나를 견주지 않고, 앞에서 이어 붙인 목록의 끝과 다음 장의 처음이
     어디서 겹치는지를 찾는다. 하나하나 견주면, 같은 날 두 번 탄 지하철 1,500원이 서로 다른 장에 있을 때 하나를 버린다. */
  function sameRow(o, t) {
    if (o.hasDate && t.hasDate && midnight(o.ts) !== midnight(t.ts)) return false;
    if (o.type !== t.type && !o.edge && !t.edge) return false;
    if (o.amount !== t.amount && !o.noAmt && !t.noAmt) return false;
    /* 화면 끝에서 이름이 잘렸거나 못 읽은 것(이름 자리에 분류를 넣어 둠): 금액이 같고 분류가 다르지 않으면 같은 것 */
    if (o.noName || t.noName) return !o.noAmt && !t.noAmt && (!o.cat || !t.cat || alike(o.cat, t.cat));
    return alike(o.memo, t.memo) || (!!o.shop && !!t.shop && alike(o.shop, t.shop));
  }
  /* 목록 M 의 o 번째부터 끝까지가 B 의 처음과 모두 맞는 자리들(많이 겹치는 것부터). 맨 뒤의 M.length 는 겹치지 않음. */
  function joints(M, B) {
    var out = [], o, j;
    for (o = Math.max(0, M.length - 400); o < M.length; o++) {
      for (j = 0; j < B.length && o + j < M.length && sameRow(M[o + j], B[j]); j++);
      if (j === B.length || o + j === M.length) out.push(o);
    }
    return out;
  }
  /* 겹친 곳에서 한쪽이 내역을 놓쳤거나 다르게 읽어 딱 맞는 자리가 없을 때: 차례를 지키며 가장 많이 맞는 짝을 찾는다. */
  function looseJoint(M, B) {
    var a = M.slice(-60), n = a.length, m = Math.min(B.length, 60), L = [], i, j, pairs = [];
    for (i = n; i >= 0; i--) { L[i] = []; for (j = m; j >= 0; j--) L[i][j] = i === n || j === m ? 0 : sameRow(a[i], B[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]); }
    for (i = 0, j = 0; i < n && j < m;) { if (sameRow(a[i], B[j]) && L[i][j] === L[i + 1][j + 1] + 1) { pairs.push([M.length - n + i, j]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
    if (pairs.length < 2) return null;
    var inM = M.length - pairs[0][0], inB = pairs[pairs.length - 1][1] + 1;
    return pairs.length >= 0.6 * Math.max(Math.min(inM, B.length), inB) ? pairs : null;
  }
  /* 같은 내역을 두 번 읽은 것 가운데 더 온전한 쪽을 남긴다. */
  function better(o, t) {
    if (o.noName && !t.noName) { o.memo = t.memo; o.shop = t.shop; o.noName = false; }
    if ((o.noAmt && !t.noAmt) || (o.fix && !t.fix && !t.noAmt)) { o.amount = t.amount; delete o.noAmt; delete o.fix; o.chk = t.chk; }
    if (o.edge) {
      if (o.type !== t.type) o.type = t.edge ? 'in' : t.type;   /* 한쪽에만 「결제 취소」가 보였다 */
      if (!t.edge || (t.memo !== t.shop && o.memo === o.shop)) o.memo = t.memo;
      if (t.cat) { o.cat = t.cat; o.via = t.via; o.method = t.method; }
      o.edge = !!t.edge;
    }
    if (!o.cat && t.cat) o.cat = t.cat;
    if (t.hasTime && !o.hasTime) { o.ts = midnight(o.ts) + (t.ts - midnight(t.ts)); o.hasTime = true; }
    if (t.hasDate && !o.hasDate) { o.ts = midnight(t.ts) + (o.ts - midnight(o.ts)); o.hasDate = true; delete o.guess; }
  }
  /* 똑같은 내역(1,500원 지하철)이 잇달아 있으면 장을 놓을 자리나 겹친 자리가 여럿일 수 있다. 처음 고른 자리로 이어서 하루 합계가 안 맞는 날이
     있으면, 자리를 하나씩 달리해 보고 안 맞는 날이 더 적은 쪽을 고른다.
     맨 아래 날은 화면이 잘려 원래 안 맞을 수 있다. 그날만 맞게 되는 자리는 내역 수가 늘지 않을 때만 받아들인다
     (안 찍힌 1,500원을, 겹쳐 찍힌 다른 1,500원을 두 번 세어 메우지 않게). */
  function joinBanksalad(reads) {
    var copy = function () { return reads.map(function (x) { return { i: x.i, s: x.s, r: { heads: x.r.heads, items: x.r.items.map(function (t) { var o = {}; for (var k in t) o[k] = t[k]; return o; }) } }; }); };
    var plan = {}, best = joinOnce(copy(), plan), tries = 0;
    var beats = function (a, b) { return a.off < b.off || (a.off === b.off && a.lowOff < b.lowOff && a.items.length <= b.items.length); };
    for (var round = 0; round < 3 && best.off + best.lowOff > 0; round++) {
      var win = null, winPlan = null;
      best.ways.forEach(function (w) {
        w.other.forEach(function (v) {
          if (tries >= 160 || (win && !win.off && !win.lowOff)) return;
          var pl = {}, k; for (k in plan) pl[k] = plan[k];
          pl[w.key] = v; tries++;
          var got = joinOnce(copy(), pl);
          if (beats(got, best) && (!win || beats(got, win))) { win = got; winPlan = pl; }
        });
      });
      if (!win) break;
      best = win; plan = winPlan;
    }
    return best;
  }
  function joinOnce(reads, plan) {
    var ways = [], off = 0, lowOff = 0;
    /* 줄 세우기: 날짜 머리글이 있는 장은 날짜로(같은 날짜로 시작하면 그 머리글이 더 아래에 있는 장이 먼저),
       머리글이 하나도 없는 장(하루 내역이 한 화면을 넘음)은 겹치는 장 옆에 끼운다. */
    var order = reads.filter(function (x) { return x.r.heads.length; }).sort(function (a, b) { return b.r.heads[0].date - a.r.heads[0].date || b.r.heads[0].top - a.r.heads[0].top || a.i - b.i; });
    var left = reads.filter(function (x) { return !x.r.heads.length && x.r.items.length; }), moved = true, k, i, at;
    while (left.length && moved) {
      moved = false;
      for (k = 0; k < left.length && !moved; k++) {
        /* 자리마다 앞 장의 끝 · 뒷장의 처음과 겹치는 내역 수를 더해 가장 많은 자리로. 비기면 고른 차례가 바로 옆인 쪽. */
        var best = 0, H = left[k].r.items, over = function (A, B) { var js = joints(A, B); return js.length ? Math.min(B.length, A.length - js[0]) : 0; };
        at = -1; var spots = [];
        for (var q = 0; q <= order.length; q++) {
          var pv = order[q - 1], nx = order[q], sc = (pv ? over(pv.r.items, H) : 0) + (nx ? over(H, nx.r.items) : 0);
          if (sc && ((pv && Math.abs(pv.i - left[k].i) === 1) || (nx && Math.abs(nx.i - left[k].i) === 1))) sc += 0.5;
          if (sc) spots.push(q);
          if (sc > best) { best = sc; at = q; }
        }
        if (at >= 0) {
          var kk = 'at' + left[k].i;
          if (plan[kk] != null && spots.indexOf(plan[kk]) >= 0) at = plan[kk];
          ways.push({ key: kk, other: spots.filter(function (v) { return v !== at; }) });
        }
        if (at >= 0) { order.splice(at, 0, left.splice(k, 1)[0]); moved = true; }
      }
    }
    left.forEach(function (x) { for (i = 0; i < order.length && order[i].i !== x.i - 1; i++); order.splice(Math.min(order.length, i + 1), 0, x); });
    /* 날짜마다 적힌 합계(여러 장에 나오면 처음 읽힌 것) */
    var heads = {}, dates = [];
    order.forEach(function (x) { x.r.heads.forEach(function (h) { var key = dayKey(h.date); if (!heads[key]) { heads[key] = { date: h.date, wants: h.wants, out: h.out }; dates.push(h.date); } else if (!heads[key].wants) { heads[key].wants = h.wants; heads[key].out = h.out; } }); });
    dates.sort(function (a, b) { return a - b; });
    var netAt = function (list, d) { return list.reduce(function (n, t) { return midnight(t.ts) === d ? n + (t.type === 'in' ? t.amount : -t.amount) : n; }, 0); };
    var M = [];
    order.forEach(function (x) {
      var B = x.r.items, h0 = x.r.heads[0], lead = [];
      /* 첫 머리글보다 위에 걸린 내역은 그보다 뒤의 날짜 가운데 가장 가까운 날 것이다. 머리글이 없으면 이어 붙인 목록의 마지막 날. */
      B.forEach(function (t) { if (!t.hasDate) lead.push(t); });
      var next = h0 ? dates.filter(function (d) { return d > h0.date; })[0] : 0;
      if (!next && M.length && M[M.length - 1].hasDate && (!h0 || midnight(M[M.length - 1].ts) > h0.date)) next = midnight(M[M.length - 1].ts);
      if (h0 && next) lead.forEach(function (t) { t.ts = next + (t.ts - midnight(t.ts)); t.hasDate = true; t.guess = true; });
      var js = joints(M, B), pairs = null, o = M.length;
      if (js.length) {
        o = js[0];
        /* 똑같은 내역이 잇달아 있으면 겹친 자리가 여럿일 수 있다. 그날이 이 장에서 끝나면, 머리글의 하루 합계가 맞는 자리를 고른다. */
        var day = lead.length && lead[0].hasDate ? midnight(lead[0].ts) : B[0] && B[0].hasDate ? midnight(B[0].ts) : 0, want = day && heads[dayKey(day)] && heads[dayKey(day)].wants;
        if (want && x.r.heads.some(function (h) { return h.date < day; })) js.concat([M.length]).some(function (c) { if (want.indexOf(netAt(M.slice(0, c).concat(M.slice(c), B.slice(M.length - c)), day)) < 0) return false; o = c; return true; });
        var ko = 'o' + x.i;
        if (plan[ko] != null && js.indexOf(plan[ko]) >= 0) o = plan[ko];
        ways.push({ key: ko, other: js.filter(function (v) { return v !== o; }) });
      } else pairs = looseJoint(M, B);
      if (pairs) {
        /* 짝이 있는 것은 합치고, 이 장에만 있는 것은 제자리에 끼운다. */
        var add = 0, last = -1;
        pairs.forEach(function (pr) {
          for (var q = last + 1; q < pr[1]; q++) if (pr[1] && last >= 0) { M.splice(pr[0] + add, 0, B[q]); add++; }
          better(M[pr[0] + add], B[pr[1]]); last = pr[1];
        });
        M = M.concat(B.slice(last + 1));
      } else {
        for (var j = 0; j < B.length; j++) if (o + j < M.length) better(M[o + j], B[j]); else break;
        var tail = B.slice(M.length - o);
        if (!h0 && M.length) tail.forEach(function (t) { var e = M[M.length - 1]; if (!t.hasDate && e.hasDate) { t.ts = midnight(e.ts) + (t.ts - midnight(t.ts)); t.hasDate = true; t.guess = true; } });
        M = M.concat(tail);
      }
      /* 아직 날짜를 모르던 앞쪽(머리글 없는 장이 먼저 온 때)은 짝에서 날짜를 얻었으면 함께 채운다. */
      for (var z = M.length - 2; z >= 0; z--) if (!M[z].hasDate && M[z + 1].hasDate && !order[0].r.heads.length) { M[z].ts = midnight(M[z + 1].ts) + (M[z].ts - midnight(M[z].ts)); M[z].hasDate = true; M[z].guess = true; }
    });
    /* 이어 붙인 뒤에 날마다 합계를 다시 견준다. 한 장만으로는 하루가 두 장에 걸리면 견줄 수 없었다. 맨 아래 날은 화면이 잘렸을 수 있어 맞을 때만 적는다. */
    var days = [], low = dates[0], lowDay = null;
    Object.keys(heads).forEach(function (key) {
      var h = heads[key], mine = M.filter(function (t) { return t.hasDate && midnight(t.ts) === h.date; }), known = mine.filter(function (t) { return !t.noAmt; });
      if (!h.wants) return;
      var net = netAt(known, h.date), ok = known.length === mine.length && (h.wants.indexOf(net) >= 0 || (h.out && h.wants.indexOf(sumOut(known)) >= 0) || (movedSum(known) !== 0 && h.wants.indexOf(net - movedSum(known)) >= 0));
      if (!ok) { if (h.date === low) lowOff++; else off++; }
      if (!ok && h.date === low) { lowDay = { date: h.date, wants: movedSum(known) ? h.wants.concat(h.wants.map(function (w) { return w + movedSum(known); })) : h.wants }; return; }
      days.push({ date: h.date, ok: ok, want: ok ? net : h.wants[0], got: net, n: mine.length, fixed: mine.filter(function (t) { return t.chk === 'fix'; }).length });
      mine.forEach(function (t) { if (t.chk !== 'fix') t.chk = ok ? 'ok' : 'bad'; });
    });
    return { items: M, days: days, low: lowDay, off: off, lowOff: lowOff, ways: ways };
  }

  /* 여러 장을 한꺼번에: 겹쳐 찍힌 같은 내역은 한 번만(같은 그림 안의 두 건은 따로 둔다).
     돌려주는 것: { items, days(하루 합계와 견준 결과), kind, low(맨 아래 날의 합계가 안 맞을 때만: 화면이 잘렸거나 빠진 것이 있음) } */
  function read(shots, now, opts) {
    now = now || Date.now();
    var out = [], days = {}, kind = '', lastDate = 0;
    var reads = (shots || []).map(function (s, i) { return { r: readShot(s, now, opts), i: i, s: s }; });
    /* 뱅크샐러드 화면이 한 장이라도 있으면, 날짜 머리글이 안 보이는 장도 뱅크샐러드 화면으로 읽는다. */
    var isBs = function (x) { return x.r.kind === 'banksalad'; };
    if (reads.length > 1 && reads.some(isBs)) {
      var o2 = {}; for (var ok in (opts || {})) o2[ok] = opts[ok]; o2.bs = true;
      var all = reads.map(function (x) { return isBs(x) ? x : { r: readShot(x.s, now, o2), i: x.i, s: x.s }; });
      /* 위가 새 날짜인 목록일 때만 잇는다. 거꾸로 줄 세운 화면이 섞여 있으면 아래의 예전 방식으로. */
      if (all.every(function (x) { return x.r.heads.every(function (h, q) { return !q || h.date <= x.r.heads[q - 1].date; }); })) {
        var j = joinBanksalad(all);
        j.items.forEach(function (t) { delete t.edge; });
        unify(j.items, 'cat', ((opts && opts.cats) || []).concat(BS_CATS));
        unify(j.items, 'via', (opts && opts.vias) || []);
        return { items: j.items.sort(function (a, b) { return b.ts - a.ts; }), kind: 'banksalad', low: j.low, days: j.days.sort(function (a, b) { return b.date - a.date; }) };
      }
    }
    reads.forEach(function (rd, si) {
      var r = rd.r, lead = true, used = [];
      r.items.forEach(function (t) { delete t.edge; });
      if (r.items.length) kind = kind || r.kind;
      r.items.forEach(function (t) {
        /* 날짜 머리글보다 위에 걸린 내역: 앞 그림과 겹친 것이면 버리고, 아니면 앞 그림의 마지막 날짜를 잇는다. */
        if (t.hasDate) lead = false;
        else if (lead && lastDate) {
          if (out.some(function (o) { return o._si !== si && o.type === t.type && o.amount === t.amount && alike(o.memo, t.memo); })) return;
          t.ts = lastDate + (t.ts - midnight(t.ts));
          t.hasDate = true; t.guess = true;
        }
        var d = new Date(t.ts), hm = d.getHours() * 60 + d.getMinutes(), twin = null;
        out.some(function (o) {
          if (o._si === si || used.indexOf(o) >= 0 || o.type !== t.type || o.amount !== t.amount || dayKey(o.ts) !== dayKey(t.ts)) return false;
          var od = new Date(o.ts), sameTime = o.hasTime && t.hasTime && od.getHours() * 60 + od.getMinutes() === hm;
          if (o.hasTime && t.hasTime && !sameTime) return false;
          if (!sameTime && !alike(o.memo, t.memo)) return false;
          twin = o; return true;
        });
        if (twin) { used.push(twin); if (t.hasTime && !twin.hasTime) { twin.ts = t.ts; twin.hasTime = true; } return; }
        t._si = si;
        out.push(t);
      });
      var dated = r.items.filter(function (t) { return t.hasDate; });
      if (dated.length) lastDate = midnight(dated[dated.length - 1].ts);
      r.days.forEach(function (d) { var k = dayKey(d.date); if (!days[k] || d.ok) days[k] = d; });
    });
    out.forEach(function (t) { delete t._si; });
    if (kind === 'banksalad') {
      unify(out, 'cat', ((opts && opts.cats) || []).concat(BS_CATS));
      unify(out, 'via', (opts && opts.vias) || []);
    }
    return { items: out.sort(function (a, b) { return b.ts - a.ts; }), kind: kind, low: reads.length === 1 && reads[0].r.low || null, days: Object.keys(days).map(function (k) { return days[k]; }).sort(function (a, b) { return b.date - a.date; }) };
  }
  function parseShots(shots, now, opts) { return read(shots, now, opts).items; }

  function textOf(shots) {
    return (shots || []).map(function (s, i) {
      return '[그림 ' + (i + 1) + ' ' + (s.w || '?') + 'x' + (s.h || '?') + (s.tiles ? ' 조각 ' + s.tiles : '') + (s.err ? ' 오류 ' + s.err : '') + ']\n' + (s.lines || []).slice().sort(function (a, b) { return a.top - b.top || a.l - b.l; })
        .map(function (x) { return Math.round(x.l) + ',' + Math.round(x.top) + ',' + Math.round(x.r) + ',' + Math.round(x.b) + '\t' + x.t; }).join('\n');
    }).join('\n\n');
  }

  var api = { parseShot: parseShot, parseShots: parseShots, read: read, textOf: textOf, isTransfer: isTransfer, isMoved: isMoved };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Shots = api;
})(typeof window !== 'undefined' ? window : globalThis);
