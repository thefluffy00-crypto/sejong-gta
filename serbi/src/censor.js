// 세르비 검열기
// 글·댓글을 DB에 넣기 *전에* 돌린다. 원문은 저장하지 않는다.
//  - 관리자가 등록한 이름(선생님 등)  : 김수호 → 김@호, 띄어쓰기·기호로 쪼갠 것(김 수.호)과 초성(ㄱㅅㅎ)도 잡음
//  - "OOO 선생님/쌤/교감…" 꼴의 이름  : 등록 안 된 이름도 성씨로 시작하면 가림
//  - "3학년 2반 김수호", "12번 김수호" : 반·번호 뒤의 세 글자 이름
//  - 전화번호, 주민번호, 이메일, 인스타 아이디(@id), 학번(10315 꼴)
//  - 관리자가 등록한 금지어 → ***

const SURNAME1 = new Set(
  ('김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진나지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국어은편용예경봉사부라엽빈갈탄견당묵복온화')
    .split('')
);
const SURNAME2 = new Set(['남궁', '황보', '제갈', '선우', '독고', '사공', '서문', '동방']);

// "OO쌤" 앞에 와도 사람 이름이 아닌 말들 (과목·직함·지시어)
const NOT_NAMES = new Set(
  `수학 국어 영어 과학 사회 체육 음악 미술 물리 화학 생명 지구 한국사 역사 윤리 정보 기술 가정 한문 일어 일본어 중국어
  독일어 프랑스어 스페인어 담임 부담임 교과 진로 상담 보건 사서 영양 행정 교무 학생부 학년부 기숙사 사감 원어민 우리 어떤
  무슨 그냥 이번 저번 다른 모든 새로 신규 기간제 강사 방과후 문학 독서 화작 언매 확통 미적 기하 생윤 사문 정법 한지 세지
  동사 세사 경제 물리학 화학과 생명과학 지구과학 통합사회 통합과학 공통국어 공통수학 공통영어 영독 영작 회화 실험 정보과
  과탐 사탐 수특 수완 인강 학원 과외 교생 실습 전과목 각과목 해당 전임 후임 남자 여자 남 여 젊은 나이든 무서운 착한 좋은
  이상한 그분 저분 이분 다음 선배 이전 지난 올해 작년 내년 학교 교장 교감 부장 주임 진로진학 진학 입학 입시 대입 고3 고2 고1
  일반 특수 전문 상담실 행정실 교무실 반장 부반장 회장 부회장 학생회 동아리 정시 수시 논술 면접 모의 성적 수행 수능
  우리반 옆반 저희 저희반 이반 그반 다른반 진짜 정말 오늘 어제 모레 원래 하필 제일 가장 계속 이제 아까 방금 요즘 원래는 차라리
  여기 거기 저기 이거 그거 저거 이런 그런 저런 이렇게 그렇게 매일 맨날 항상 전부 모두 혼자 같이 서로 반드시 주로 보통`
    .split(/\s+/)
    .filter(Boolean)
);

// 이름보다는 꾸밈말·조사로 끝나는 꼬리 (화나신, 무섭던, 수학을 …)
const VERBISH = /[는던된할될실신쁜의에를을도께랑서며고게니]$/;

const HONORIFIC = '선생님|선생|쌤|샘|교감선생님|교장선생님|교감|교장|교사|부장님|부장|담임|주무관|실장님|코치님|코치|강사님';

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const isHangul = (c) => c >= '가' && c <= '힣';
export function chosung(s) {
  let o = '';
  for (const c of s) o += isHangul(c) ? CHO[Math.floor((c.charCodeAt(0) - 0xac00) / 588)] : c;
  return o;
}

// 김수호 → 김@호, 김수 → 김@, 남궁민수 → 남궁@수, 제갈량 → 제@량
export function maskName(n) {
  const a = [...n];
  if (a.length <= 1) return n;
  if (a.length === 2) return a[0] + '@';
  const head = a.length >= 4 && SURNAME2.has(a[0] + a[1]) ? 2 : 1;
  return a.slice(0, head).join('') + '@'.repeat(a.length - head - 1) + a[a.length - 1];
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GAP = '[\\s·.\\-_*~,/|]{0,2}'; // 김 수 호, 김.수.호, 김*수*호

// 이 꼬리 3~4글자가 사람 이름처럼 생겼나
function nameAtEnd(w) {
  const a = [...w];
  const tail = (k) => a.slice(a.length - k).join('');
  if (a.length >= 4) {
    const t = tail(4);
    if (SURNAME2.has(t.slice(0, 2)) && !NOT_NAMES.has(t)) return t;
  }
  if (a.length >= 3) {
    const t = tail(3);
    if (SURNAME1.has(t[0]) && !NOT_NAMES.has(t) && !NOT_NAMES.has(t.slice(1)) && !VERBISH.test(t)) return t;
  }
  if (a.length === 2) {
    // 두 글자 이름(외자)은 "김수 선생님"처럼 단독일 때만
    if (SURNAME1.has(a[0]) && !NOT_NAMES.has(w)) return w;
  }
  return null;
}

export function makeCensor({ names = [], banned = [] } = {}) {
  const nameRules = [];
  const givenRules = [];
  for (const raw of names) {
    const n = String(raw).replace(/\s+/g, '');
    if ([...n].length < 2) continue;
    const re = new RegExp([...n].map(esc).join(GAP), 'g');
    nameRules.push([re, maskName(n)]);
    // 성 빼고 부르는 경우: "수호쌤" → "수@쌤"
    const a = [...n];
    const head = a.length >= 4 && SURNAME2.has(a[0] + a[1]) ? 2 : 1;
    const given = a.slice(head).join('');
    if ([...given].length >= 2) {
      givenRules.push([new RegExp('(?<![가-힣])' + [...given].map(esc).join(GAP) + `(?=\\s?(?:${HONORIFIC}|이가|이는|이도|이한테|이랑))`, 'g'), maskName(given)]);
    }
    const cho = chosung(n);
    if (cho !== n && [...cho].length >= 3) {
      // 초성은 앞뒤가 다른 자모와 붙어 있으면 다른 말일 수 있으니 경계를 봄
      nameRules.push([new RegExp('(?<![ㄱ-ㅎ])' + [...cho].map(esc).join(GAP) + '(?![ㄱ-ㅎ])', 'g'), maskName(cho)]);
    }
  }
  nameRules.sort((a, b) => b[1].length - a[1].length);

  const bannedRules = banned
    .map((w) => String(w).trim())
    .filter((w) => w.length >= 1)
    .map((w) => new RegExp([...w].map(esc).join(GAP), 'gi'));

  return function censor(text) {
    let s = String(text ?? '');
    let hits = 0;
    const rep = (re, fn) => {
      s = s.replace(re, (...m) => {
        const r = typeof fn === 'function' ? fn(...m) : fn;
        if (r !== m[0]) hits++;
        return r;
      });
    };

    // 1) 연락처·신상
    rep(/\d{6}\s?-\s?[1-4]\d{6}/g, '******-*******');
    rep(/(?<!\d)01[016789][\s.\-]?\d{3,4}[\s.\-]?\d{4}(?!\d)/g, '010-****-****');
    rep(/[\w.+\-]+@[\w\-]+(\.[\w\-]+)+/g, '***@***');
    rep(/(?<![\w@])@[A-Za-z0-9._]{3,30}/g, '@***');
    // 학번: 학년(1~3) 반(01~20) 번호(01~40)
    rep(/(?<![\d.,])[1-3](0[1-9]|1\d|20)(0[1-9]|[1-3]\d|40)(?![\d.,%])/g, '*****');

    // 2) 등록된 이름
    for (const [re, m] of nameRules) rep(re, m);
    for (const [re, m] of givenRules) rep(re, m);

    // 3) "OOO 선생님" 꼴
    rep(new RegExp(`([가-힣]{2,6})(\\s?)(${HONORIFIC})`, 'g'), (all, w, sp, h) => {
      const n = nameAtEnd(w);
      if (!n) return all;
      return w.slice(0, w.length - n.length) + maskName(n) + sp + h;
    });

    // 4) "3학년 2반 김수호", "2반 12번 김수호" (반 하나, 번 하나만으로는 '12번 문제가' 같은 오탐이 많아 안 봄)
    rep(/(\d\s?학년\s?\d{1,2}\s?반|\d{1,2}\s?반\s?\d{1,2}\s?번)(\s*)([가-힣]{3})(?![가-힣]{2})/g, (all, pre, sp, w) => {
      const n = nameAtEnd(w);
      return n === w ? pre + sp + maskName(w) : all;
    });

    // 5) 금지어
    for (const re of bannedRules) rep(re, (m) => '*'.repeat(Math.min(5, [...m].length)));

    return { text: s, hits };
  };
}
