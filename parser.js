/* 결제 알림 글을 가계부 내역으로 풀어 읽는다. 브라우저와 node 양쪽에서 쓴다. */
(function (root) {
  'use strict';

  var ISSUERS = [
    ['삼성', /삼성/], ['신한', /신한/], ['현대', /현대/], ['롯데', /롯데/],
    ['하나', /하나/], ['우리', /우리/], ['농협', /NH|농협/i], ['국민', /KB|국민/i],
    ['BC', /BC|비씨/i], ['카카오뱅크', /카카오뱅크|kakaobank/i], ['토스', /토스|toss/i],
    ['케이뱅크', /케이뱅크|kbank/i], ['씨티', /씨티|citi/i], ['기업', /IBK|기업은행/i],
    ['새마을', /새마을|MG/], ['우체국', /우체국/], ['수협', /수협/], ['신협', /신협/]
  ];
  var FINANCE_PKG = /card|bank|pay|toss|kbstar|shinhan|woori|hana|nonghyup|\.nh\.|spay|wallet|ibk|citi|lotte|finance|hyundai|카드|은행|뱅크|페이|토스|월렛|증권/i;
  var CHAT_PKG = /kakao\.talk|messaging|\.mms|\.sms|telegram|line\.android|whatsapp|카카오톡|메시지|메세지|^messages$|텔레그램|^라인$/i;

  var CATS = [
    ['현금 인출', /ATM|현금인출|CD출금|현금출금|CD기/i],
    ['반려동물', /동물병원|동물의료|펫|애견|애묘|사료|펫샵|PET/i],
    ['카페·간식', /스타벅스|커피|카페|투썸|이디야|메가엠지씨|메가커피|컴포즈|빽다방|폴바셋|파리바게|뚜레쥬르|베이커리|던킨|배스킨|설빙|공차|할리스|엔제리너스|매머드|더벤티|블루보틀|디저트|도넛|빵집|제과|와플|요거트|아이스크림/],
    ['편의점', /GS25|CU |^CU|씨유|세븐일레븐|이마트24|미니스톱|편의점/i],
    ['술·모임', /주점|호프|맥주|포차|이자카야|와인|칵테일|노래주점|막걸리|펍|PUB|소주/i],
    ['장보기', /이마트|홈플러스|롯데마트|코스트코|트레이더스|마트|슈퍼|하나로|노브랜드|마켓컬리|컬리|쿠팡(?!이츠)|SSG|정육|청과|반찬|식자재|농협유통|오아시스|시장|수산|축산|과일|야채/i],
    ['외식·배달', /배달의민족|우아한형제|요기요|쿠팡이츠|식당|김밥|치킨|피자|버거|맥도날드|롯데리아|맘스터치|국밥|반점|횟집|고기|곱창|족발|분식|초밥|스시|파스타|갈비|삼겹|냉면|칼국수|순대|떡볶이|찌개|해장|샤브|돈까스|돈가스|짬뽕|마라|쌀국수|샐러드|도시락|한식|중식|일식|양식|뷔페|레스토랑|키친|식탁|밥상/],
    ['교통·차', /택시|카카오T|티머니|교통|지하철|버스|코레일|KTX|SRT|주유|오일뱅크|S-OIL|GS칼텍스|SK에너지|하이패스|주차|톨게이트|쏘카|그린카|타이어|정비|세차|충전소|전기차|따릉이|킥보드|도로공사/i],
    ['여행', /호텔|숙박|야놀자|여기어때|항공|에어부산|진에어|티웨이|제주항공|대한항공|아시아나|면세|리조트|펜션|에어비앤비|airbnb|아고다|agoda|부킹|트립/i],
    ['미용·옷', /미용|헤어|네일|유니클로|자라|ZARA|무신사|지그재그|에이블리|H&M|스파오|탑텐|에잇세컨즈|나이키|아디다스|뉴발란스|ABC마트|세탁|수선|안경|바버|피부관리|왁싱/i],
    ['생활·쇼핑', /다이소|올리브영|네이버페이|11번가|G마켓|옥션|위메프|티몬|이케아|백화점|아울렛|하이마트|전자랜드|오늘의집|알리|테무|문고|철물|생활용품|가구|꽃집/i],
    ['의료·건강', /병원|의원|약국|치과|한의원|안과|내과|정형|피부과|이비인후|소아과|산부인과|헬스|필라테스|요가|검진|메디|클리닉|재활|수영장|짐$/],
    ['주거·공과금', /관리비|전기요금|한국전력|한전|가스|수도|통신|SKT|KT |LG U|유플러스|인터넷|월세|보험|렌탈|정수기|아파트|도시가스|자동이체|CMS|세금|국세|지방세|건강보험|국민연금/i],
    ['문화·여가', /CGV|롯데시네마|메가박스|영화|넷플릭스|유튜브|YouTube|디즈니|티빙|웨이브|멜론|스포티파이|교보|서점|예스24|알라딘|노래|PC방|볼링|당구|골프|게임|공연|전시|티켓|구독|쿠팡플레이|왓챠/i],
    ['아이·교육', /학원|유치원|어린이집|교육|문구|키즈|장난감|학습|도서|학교|급식|돌봄|태권도|피아노|교습/],
    ['대출·이자', /대출|이자납입|원리금|할부금|카드론/],
    ['저축·투자', /적금|예금|증권|투자|펀드|청약|연금저축|ISA/],
    ['경조사·선물', /축의|조의|부조|선물|꽃|화환|기프티콘|부의/]
  ];
  var IN_CATS = [
    ['급여', /급여|월급|상여|성과급|수당/],
    ['환급', /환급|캐시백|환불|페이백|돌려/],
    ['이자', /이자|배당/],
    ['용돈', /용돈/]
  ];

  function issuerOf(s) {
    for (var i = 0; i < ISSUERS.length; i++) if (ISSUERS[i][1].test(s)) return ISSUERS[i][0];
    return '';
  }

  function guessCategory(merchant) {
    var m = String(merchant || '');
    for (var i = 0; i < CATS.length; i++) if (CATS[i][1].test(m)) return CATS[i][0];
    return '기타';
  }
  function guessIncome(text) {
    var m = String(text || '');
    for (var i = 0; i < IN_CATS.length; i++) if (IN_CATS[i][1].test(m)) return IN_CATS[i][0];
    return '기타수입';
  }

  function findAmount(s) {
    var re = /(누적|잔액|잔고|한도|포인트|적립|총|가용|남은|이용가능)?[ \t]*:?[ \t]*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)[ \t]*(원)?/g;
    var m, withWon = null, withComma = null;
    while ((m = re.exec(s))) {
      if (m[1]) continue;
      var before = s.charAt(m.index + m[0].indexOf(m[2]) - 1);
      if (before === '*' || before === '-' || before === '/' || before === ':' || before === '.') continue;
      var n = parseInt(m[2].replace(/,/g, ''), 10);
      if (!n) continue;
      if (m[3] && withWon === null) withWon = n;
      else if (!m[3] && m[2].indexOf(',') >= 0 && withComma === null) {
        var after = s.charAt(m.index + m[0].length);
        if (after !== '*' && after !== '-') withComma = n;
      }
    }
    return withWon !== null ? withWon : withComma;
  }

  function findMerchant(s) {
    var t = s
      .replace(/\[Web발신\]|\[국외발신\]|\(광고\)/g, ' ')
      .replace(/(누적|잔액|잔고|한도|가용|이용가능|남은)[^\n|]*/g, ' ')
      .replace(/[0-9][0-9,]*[ \t]*원/g, ' ')
      .replace(/\(?(일시불|할부|[0-9]+개월|체크|신용)\)?/g, ' ')
      .replace(/[0-9]{1,2}[\/.][0-9]{1,2}/g, ' ')
      .replace(/[0-9]{1,2}:[0-9]{2}(:[0-9]{2})?/g, ' ')
      .replace(/[가-힣]\*[가-힣*]*님?|[가-힣]{1,2}\*+님?/g, ' ')
      .replace(/[0-9*]+-[0-9*-]+/g, ' ')
      .replace(/\(?[0-9]\*[0-9*]+\)?|\([0-9*]{3,}\)/g, ' ')
      .replace(/[0-9]{1,3}(,[0-9]{3})+/g, ' ')
      .replace(/[^\s|]*(카드|뱅크|은행)[^\s|]*/g, ' ')
      .replace(/삼성페이|삼성월렛|Samsung\s*(Pay|Wallet)/gi, ' ')
      .replace(/[^\s|]*(승인|결제|출금|입금|이체|송금|취소|환불|완료|거절|사용|안내|알림)[^\s|]*/g, ' ')
      .replace(/\[[^\]]{0,8}\]/g, ' ')
      .replace(/\(주\)|주식회사|㈜|\(유\)/g, ' ');
    var parts = t.split(/[\n|]/).map(function (x) {
      return x.replace(/[ \t]+/g, ' ').replace(/^[\s\-·:,()]+|[\s\-·:,()]+$/g, '');
    }).filter(function (x) { return x && /[가-힣A-Za-z]/.test(x); });
    if (!parts.length) return '';
    return parts[parts.length - 1].slice(0, 30);
  }

  /* 돈을 주고받은 사람: 「김철수 → 내 통장(1234)」 「김철수님이 …」 「김철수님에게 …」 */
  function person(s, isIn) {
    var m = s.match(/([^\n→]{1,20}?)\s*(?:→|->)\s*([^\n→]{1,20})/);
    if (m) { var w = (isIn ? m[1] : m[2]).replace(/\([0-9*-]+\)/g, '').trim(); if (w && !/^내\s/.test(w)) return w; }
    m = s.match(/([가-힣A-Za-z]{2,10})님(이|에게|께|한테|으로부터)(?=\s)/);
    return m ? m[1] : '';
  }

  /**
   * n = { pkg, title, text, time }
   * 돌려주는 것: null(돈 내역이 아님) 또는
   * { amount, type:'out'|'in', cancel, merchant, method, issuer, cat, sure }
   */
  function parseNotification(n) {
    var pkg = String(n.pkg || '');
    if (/macrodroid|매크로드로이드|survival|영등포에서/i.test(pkg)) return null;
    var s = (String(n.title || '') + '\n' + String(n.text || '')).replace(/\r/g, '');
    if (/\(광고\)|이벤트|쿠폰|혜택|프로모션|인증번호|청구|명세서|결제\s*예정|납부\s*예정/.test(s)) return null;
    if (/거절|실패|한도초과/.test(s)) return null;
    /* 아직 나가지 않은 돈: 「결제대금 350,000원이 12/25 출금 예정입니다」 */
    if (/(출금|결제|이체|납부|인출|청구|납입)\s*(될|할|일)?\s*예정/.test(s)) return null;

    /* 「김철수님이 20,000원을 보냈어요」「…을 받았어요」는 들어온 돈, 「김철수님에게 10,000원 보냈어요」는 나간 돈 */
    var got = /받았(어요|습니다)|받기\s*완료|님이\s[^\n]*보냈(어요|습니다)/.test(s);
    var gave = !got && /보냈(어요|습니다)/.test(s);
    if ((got || gave) && CHAT_PKG.test(pkg) && !issuerOf(s)) return null;   /* 사람끼리 나눈 말 */
    var isOut = gave || (!got && /승인|결제|출금|이체|송금|사용/.test(s));
    var isIn = got || (/입금/.test(s) && !/출금|승인|결제/.test(s));
    var cancel = /취소|환불/.test(s);
    if (!isOut && !isIn && !cancel) return null;

    var amount = findAmount(s);
    if (!amount) return null;

    var issuer = issuerOf(s) || issuerOf(pkg);
    var who = person(s, isIn && !cancel), merchant = who || findMerchant(s);
    var method;
    if (/spay|samsung.*wallet|samsungpay|삼성\s*(월렛|페이)/i.test(pkg) || /삼성페이|삼성월렛|Samsung\s*(Pay|Wallet)/i.test(s)) method = '삼성페이';
    else if (/체크|출금|이체|송금|입금/.test(s) || got || gave) method = '계좌';
    else method = '카드';

    /* 카드값이 통장에서 나간 것. 카드로 쓸 때 이미 적혔으면 두 번이 되므로 바로 적지 않고 확인하게 한다. */
    var bill = /(결제|이용|카드)\s*대금/.test(s) && !cancel;
    if (bill) merchant = (issuer ? issuer + ' ' : '') + '카드값';
    var foreign = /USD|US\$|JPY|EUR|CNY|해외승인|해외결제/i.test(s);
    var sure;
    if (CHAT_PKG.test(pkg)) sure = !!issuer && /\[Web발신\]|승인|출금|입금/.test(s);
    else sure = FINANCE_PKG.test(pkg) || !!issuer;

    return {
      amount: amount,
      type: isIn && !cancel ? 'in' : 'out',
      cancel: cancel,
      merchant: merchant,
      method: method,
      issuer: issuer,
      cat: isIn && !cancel ? guessIncome(s) : (guessCategory(merchant) !== '기타' ? guessCategory(merchant) : (/ATM|현금인출|CD출금/i.test(s) ? '현금 인출' : ((!merchant || who) && method === '계좌' && !bill ? '이체·송금' : '기타'))),
      bill: bill,
      sure: sure && !foreign && !bill
    };
  }

  var api = { parseNotification: parseNotification, guessCategory: guessCategory, guessIncome: guessIncome };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Parser = api;
})(typeof window !== 'undefined' ? window : this);
