// 세르비 검열기
// 글·댓글을 DB에 넣기 *전에* 돌린다. 원문은 저장하지 않는다.
//  - 관리자가 등록한 이름(선생님 등)  : 김수호 → 김@호, 띄어쓰기·기호로 쪼갠 것(김 수.호)과 초성(ㄱㅅㅎ)도 잡음
//  - "OOO 선생님/쌤/교감…" 꼴의 이름  : 등록 안 된 이름도 성씨로 시작하면 가림
//  - "3학년 2반 김수호", "12번 김수호" : 반·번호 뒤의 세 글자 이름
//  - 이름만 쓴 경우(김수호, 김수호가): 성씨 + 이름에 흔한 글자 두 개로 된 세 글자 낱말
//  - 전화번호(자릿수 틀려도), 주민번호, 이메일, SNS 아이디(@id, "인스타 suho1"), 학번(10315 꼴), 차 번호(82어 1984)
//  - 기본 금지어 + 관리자가 등록한 금지어 → ***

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

// 이름에 자주 쓰는 글자. 둘째·셋째 글자가 모두 여기 있어야 이름으로 본다.
// 학생(2008~2010년생)과 선생님 세대 이름에서 흔한 글자 위주. 동사·조사로 자주 끝나는 글자(서·해·다·고·지, 형용사 꼬리 '한' 등)는 셋째 자리에서 뺐다.
import KORCEN from './korcen-data.js';
import COMMON_WORDS from './common-words.js';

const SYL2 = new Set('민준서지현우수호윤은하연예진영재원주도건성혁태승훈석범규찬희혜정경미나아유소채다린빈시한결솔선숙순자옥철용동상근기식환종욱열균형택일인효화란령리별송애양온오창향헌홍후휘남대덕명문병보봉세신심완웅익보람슬해길광교새요다'.split(''));
const SYL3 = new Set('민준현우수호윤은연예진영재원주건성혁태승훈석범규찬희혜정경미나아유채린빈율결서지비국구섭엽록솔선숙순자옥철용동근기식환종욱열균형택일인효화란령리별송온창향헌홍후휘남덕명문병봉세신심완웅익람슬담율빈'.split(''));
// 위 규칙에 걸리지만 이름이 아닌 흔한 말
const COMMON3 = new Set(
  `유명한 이상한 정상인 이상은 이상이 정상은 정상이 유명인 정말은 정말로 정치인 정한 정확한 최선은 최고인 최근은 최근엔 한국인 한명은 한번은
  이번은 이번엔 김치는 장난은 장인은 공무원 공연은 공부한 공식은 전문가 전원이 전체는 전학은 신경은 신청한 신입생 신혼은 신기한 오늘은 오랜만
  안전한 안정된 안정적 우선은 우승한 우리는 구성원 구체적 주인공 주말엔 주민은 도전은 도착한 소중한 소설은 소문은 송금은 성공한 성인은 성장한
  성적은 성실한 진정한 진학은 진행은 진로는 강한 강민은 장점은 장소는 강연은 강원도 조용한 조금은 조건은 윤리는 임원은 임용은 한국은 한문은
  황당한 황금은 권리는 고민은 고등은 고생한 문제는 문학은 양심은 양호한 손님은 배운 배경은 백성은 허락은 남은 남자는 심한 심각한 노력한 노인은
  하루는 하나는 곽은 차분한 차례는 민원은 민주적 나머지 나중엔 지금은 지원한 지성인 지역은 엄청난 채용은 원래는 원인은 천재는 방금은 방학은
  현재는 현명한 함께한 변화는 여름은 여자는 추천한 도움은 석차는 선택한 선배는 설명한 마음은 길은 연습은 연애는 위험한 표현은 명문대 기본은
  기억은 반면은 왕은 금지된 인정한 제일은 모든 국어는 어려운 은근히 용기는 예전엔 경험은 봉사는 사람은 부모는 부담은 이후는 이전엔 이유는
  여기서 거기서 강해서 정해서 지원서 이길지 유지비 남은지 강남구 강북구 정리한 주문서 신청서 원서는`
    .split(/\s+/).filter(Boolean)
);
// 둘째·셋째 글자가 이 조합이면 동사 꼬리나 흔한 낱말 꼬리라 이름으로 안 본다 (…해서, …기서, …원서, …지비, …남구)
const NOT_TAIL = new Set('해서 기서 원서 지비 남구 북구 동구 서구 중구 수상 해지 했지 길지 한지 은서 나신 하신 오신 가신 계신 주신 보신 시신 나서 오서'.split(' '));
// 2005~2012년생에게 흔한 이름. 이 이름이면 영화 리뷰에 자주 나와도(배우 김민준 등) 이름으로 본다.
const TOP_GIVEN = new Set(`민준 서준 도윤 예준 시우 하준 주원 지호 지후 준우 준서 건우 도현 현우 지훈 우진 선우 서진 민재 현준 연우 유준 정우 승우
  승현 시윤 준혁 은우 지환 승민 지우 유찬 윤우 민성 준영 시후 진우 지원 수현 재윤 시현 동현 수호 태윤 민규 재원 한결 민우 재민 은찬 윤호
  시원 이준 민찬 지안 시온 성민 준호 승준 성현 이안 현서 재현 하율 지한 우빈 태민 지성 예성 민호 태현 지율 민혁 서우 성준 은호 규민 정민
  준수 지민 윤재 하람 하진 민석 준희 서연 서윤 서현 민서 하은 하윤 윤서 지유 채원 지윤 은서 수아 다은 예은 지아 수빈 소율 예린 예원 소윤
  하린 시은 유진 채은 윤아 유나 가은 서영 민지 예서 수민 다인 예나 서은 아린 아윤 지현 유빈 주아 은채 시아 서아 나은 지은 다연
  지수 소연 채윤 혜원 나연 유주 민주 지혜 예지 소은 은지 수진 하나 지연 현우 동훈 상현 영훈 정훈 성훈 재훈 지영 수정 혜진 미진 은영
  민수 철수 영수 영희 영호 성호 정호 은경 미경 미영 은정 정희 혜경 현정 경희 선영 진영 상훈 동욱 종현 성진 현주 은주 미정 혜영 선희
  경민 예진 태희 우식 민정 수경 은희 정미 미숙 영숙 경숙 순자 정숙 현숙 명숙 경자 영미 미란 정란 혜란 수연 소영 지원 윤희 연희 정은
  태호 태수 정수 진수 경수 상수 동수 명수 성수 영민 정민 상민 동민 형민 태민 진호 준호 영준 상준 동준 성준 정훈 태훈 성우 정우 도원
  길동 세영 지석 동건 준기 승기 중기 지훈 병헌 우성 혜수 다니 아름`.split(/\s+/).filter(Boolean));
const COMMON = new Set(COMMON_WORDS.match(/.{3}/g) || []);

// 성씨 + 이름에 흔한 글자 두 개 + 흔한 낱말 아님 (common-words.js 만들 때도 씀)
export function looksLikeName(w) {
  if ([...w].length !== 3) return false;
  const [a, b, c] = [...w];
  if (!SURNAME1.has(a) || !SYL2.has(b) || !SYL3.has(c)) return false;
  if (COMMON3.has(w) || NOT_NAMES.has(w) || NOT_NAMES.has(b + c) || NOT_TAIL.has(b + c)) return false;
  return true;
}

const PARTICLE = '(?:이랑|한테|에게|께서|이가|이는|이도|이를|이랑|이한테|이에게|이네|이야|이한테|씨|님|이|가|은|는|을|를|의|도|랑|아|야|네)';

const DEFAULT_BANNED = [
  '시발', '씨발', '씨바', '씨빨', '시빨', '씨팔', '시팔', 'ㅅㅂ', 'ㅆㅂ', '병신', '븅신', '빙신', 'ㅂㅅ', '좆', '존나', '졸라', 'ㅈㄴ',
  '개새끼', '개새기', '개색기', '개색히', '지랄', 'ㅈㄹ', '썅', '엠창', '느금마', '느금', '니애미', '니미', '섹스', '쎅스', '섹수', '야동',
];

const HONORIFIC = '선생님|선생|쌤|샘|교감선생님|교장선생님|교감|교장|교사|부장님|부장|담임|주무관|실장님|코치님|코치|강사님';

const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const isHangul = (c) => c >= '가' && c <= '힣';
// 늘여 쓰기 풀기: 보오오오지 → 보지, 섹스스스 → 섹스, 보ㅗㅗ지 → 보지.
// 금지어는 이 정규화된 글에서 찾고, map으로 원문 위치를 되찾아 원문을 가린다.
const jung = (c) => Math.floor(((c.charCodeAt(0) - 0xac00) % 588) / 28);
const jong = (c) => (c.charCodeAt(0) - 0xac00) % 28;
const choIdx = (c) => Math.floor((c.charCodeAt(0) - 0xac00) / 588);
export function stretchNormalize(s) {
  let n = '';
  const map = [];
  let p = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (p && isHangul(p)) {
      if (c === p) continue; // 스스스
      if (isHangul(c) && choIdx(c) === 11 && jong(c) === 0 && jung(c) === jung(p)) continue; // 보오, 지이
      if (c >= 'ㅏ' && c <= 'ㅣ' && c !== 'ㅣ') continue; // 보ㅗㅗ지 (ㅣ는 '시ㅣ발' 같은 데 쓰여서 둠)
    }
    n += c;
    map.push(i);
    p = c;
  }
  return { n, map };
}

// 성기 비속어. "보지 마", "보지 않고", "자지러지게" 같은 보통 말은 뒤에 오는 말로 걸러낸다.
const SEX_RE = /보지|자지|보짓|자짓/g;
const SEX_OK_NEXT = /^\s?(?:마|말|않|못|도|는|만|요|오|라|게|고|며|면|러|든|나|기|겠|던|니|냐|잖|진|지|ㅁ|만큼|\?)/;
const SEX_OK_PREV_TOKEN = /(?:보지|자지|섹스|좆|씹)$/;

// korcen 키워드 찾기. 띄어쓰기를 빼고(시 발), 소문자로, 늘여 쓰기를 푼 글에서 찾고,
// 예외 목록(시발점, 시바견, 아저씨발 …)에 걸친 것은 버린다. 글자 바꾸기(1→ㅣ, 0→ㅇ …)를 한 판과 안 한 판 둘 다 본다.
// 보지·자지는 뒤에 오는 말을 보는 SEX_RE가 더 정확해서 korcen 목록에서는 뺀다 ("찾아보지 그래")
const KC_WORDS = KORCEN.profanity.filter((w) => !['보지', '자지', '보짓', '자짓'].includes(w));
// korcen 예외 목록에 우리가 더한 것 (Curse-detection-data에서 잘못 걸린 말)
const KC_FP = [...KORCEN.falsePositive, '겨운지', '뒤져봐', '뒤져보', '씨바둑', '수저야'].sort((a, b) => b.length - a.length);
const KC_MAP = new Map(Object.entries(KORCEN.charMap).map(([k, v]) => [k.toLowerCase(), v]));
function kcView(n, mapped) {
  let t = '';
  const at = [];
  for (let i = 0; i < n.length; i++) {
    const c = n[i];
    // 글자 바꾸기를 하는 판에서는 띄어쓰기를 남겨 둔다. 안 그러면 "3시 1234"가 "3시ㅣ234"가 됨
    if (!mapped && (c === ' ' || c === '\n' || c === '\t')) continue;
    const lc = c.toLowerCase();
    const v = mapped && KC_MAP.has(lc) ? KC_MAP.get(lc) : lc;
    for (const ch of v) { t += ch; at.push(i); }
  }
  return { t, at };
}
// 낱말 수백 개를 하나씩 indexOf로 찾으면 긴 글에서 느려서, 첫 글자별로 묶어 둔다.
function buildIndex(words) {
  const by = new Map();
  for (const w of words) {
    const k = w[0];
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(w);
  }
  for (const list of by.values()) list.sort((a, b) => b.length - a.length);
  return by;
}
const KC_WORD_IDX = buildIndex(KC_WORDS);
const KC_FP_IDX = buildIndex(KC_FP);
function scan(t, idx, cb) {
  for (let i = 0; i < t.length; i++) {
    const list = idx.get(t[i]);
    if (!list) continue;
    for (const w of list) if (t.startsWith(w, i)) cb(i, i + w.length);
  }
}
// 예외 목록(시발점 …)이 덮는 자리. n 좌표
export function korcenProtected(n) {
  const { t, at } = kcView(n, false);
  const out = [];
  scan(t, KC_FP_IDX, (a, b) => out.push([at[a], at[b - 1] + 1]));
  return out;
}
export function korcenSpans(n) {
  const out = [];
  // 예외는 띄어쓰기를 뺀 판 기준으로도 본다 ("하루 세끼 먹기"의 '세끼먹'). 글자 바꾼 판은 띄어쓰기를 남기므로 따로 막아야 함
  const protN = korcenProtected(n);
  const covered = (a, b) => protN.some(([p, q]) => a < q && p < b);
  for (const mapped of [false, true]) {
    const { t, at } = kcView(n, mapped);
    if (!t) continue;
    const prot = new Uint8Array(t.length);
    scan(t, KC_FP_IDX, (a, b) => prot.fill(1, a, b));
    scan(t, KC_WORD_IDX, (a, b) => {
      for (let k = a; k < b; k++) if (prot[k]) return;
      const na = at[a], nb = at[b - 1] + 1; // n 좌표
      // 띄어쓰기를 건너뛴 매치("시 발")는 낱말 첫머리에서 시작할 때만. "금수저야 동수저"의 '야동' 같은 걸 막음
      if (/\s/.test(n.slice(na, nb)) && na > 0 && !/\s/.test(n[na - 1])) return;
      if (covered(na, nb)) return;
      out.push([na, nb]);
    });
  }
  return out;
}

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

  const bannedRules = [...new Set([...DEFAULT_BANNED, ...banned])]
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
    // 휴대폰: 010 뒤에 숫자 7~9개 (자릿수를 틀리거나 띄어 써도)
    rep(/(?<!\d)01[016789](?:[\s.\-]?\d){7,9}(?!\d)/g, '010-****-****');
    // 차 번호: 12가 3456, 123가 4567 (가운데 글자는 번호판에 쓰는 글자만)
    rep(/(?<![\d가-힣])\d{2,3}\s?[가나다라마거너더러머버서어저고노도로모보소오조구누두루무부수우주아바사자배하허호]\s?\d{4}(?!\d)/g, '** * ****');
    rep(/[\w.+\-]+@[\w\-]+(\.[\w\-]+)+/g, '***@***');
    rep(/(?<![\w@])@[A-Za-z0-9._]{3,30}/g, '@***');
    // SNS 주소: instagram.com/아이디 → instagram.com/***
    rep(/((?:instagram|tiktok|twitter|x|facebook|threads)\.(?:com|net)\/@?)([A-Za-z0-9._]{2,30})/gi, (all, pre) => pre + '***');
    // @ 없이 "인스타 suho1._1", "카톡 아이디: abc123" (한국어 낱말 뒤는 무엇이든)
    rep(/((?:인스타(?:그램)?|인별|틱톡|트위터|페북|페이스북|카톡|카카오톡?|디코|디스코드|스냅챗?|아이디|아뒤)(?:\s*(?:아이디|아뒤|계정|id))?\s*[:：]?\s*(?:은|는|이|가)?\s*)([A-Za-z0-9._]{3,30})(?![A-Za-z0-9._])/gi,
      (all, pre) => pre + '***');
    // 영어 낱말 뒤는 아이디처럼 생겼을 때만 (숫자·점·밑줄이 있거나 "id:"처럼 대놓고 말할 때). "Facebook updated account" 같은 건 그대로
    rep(/((?<![A-Za-z.\/])(?:insta(?:gram)?|ig|tiktok|twitter|facebook|kakao|discord|id)(\s*(?:id|아이디|계정))?(?:\s*([:：])\s*|\s+))([A-Za-z0-9][A-Za-z0-9._]{2,29})(?![A-Za-z0-9._])/gi,
      (all, pre, idw, colon, h) => (idw || colon || /[0-9._]/.test(h) ? pre + '***' : all));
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

    // 3-2) 이름만 쓴 경우: 김수호, 김수호가, 김수호랑
    rep(new RegExp(`(?<![가-힣ㄱ-ㅎ])([가-힣])([가-힣])([가-힣])(?=$|[^가-힣]|${PARTICLE}(?![가-힣]))`, 'g'), (all, a, b, c) => {
      if (!looksLikeName(all)) return all;
      // 흔한 낱말이나 유명인(영화 리뷰에 자주 나옴)은 넘어가되, 또래에게 흔한 이름이면 가린다
      if (COMMON.has(all) && !TOP_GIVEN.has(b + c)) return all;
      return a + '@' + c;
    });

    // 3-3) 두 글자 성: 남궁민수, 제갈성렬, 사공민 (사공민은 3글자라 위에서 못 잡음)
    rep(new RegExp(`(?<![가-힣])(남궁|황보|제갈|선우|독고|사공|서문)([가-힣]{1,2})(?=$|[^가-힣]|${PARTICLE}(?![가-힣]))`, 'g'), (all, sur, given) => {
      return [...given].length === 1 ? sur + '@' : sur + '@' + [...given][1];
    });

    // 4) "3학년 2반 김수호", "2반 12번 김수호" (반 하나, 번 하나만으로는 '12번 문제가' 같은 오탐이 많아 안 봄)
    rep(/(\d\s?학년\s?\d{1,2}\s?반|\d{1,2}\s?반\s?\d{1,2}\s?번)(\s*)([가-힣]{3})(?![가-힣]{2})/g, (all, pre, sp, w) => {
      const n = nameAtEnd(w);
      return n === w ? pre + sp + maskName(w) : all;
    });

    // 5) 금지어 (늘여 쓴 것까지) + 문맥 보는 성기 비속어
    {
      const { n, map } = stretchNormalize(s);
      const spans = [];
      const add = (ms, me) => spans.push([map[ms], me < map.length ? map[me] : s.length]);
      for (const [a, b] of korcenSpans(n)) add(a, b);
      const prot = korcenProtected(n);
      const covered = (a, b) => prot.some(([p, q]) => a < q && p < b);
      for (const re of bannedRules) {
        re.lastIndex = 0;
        for (const m of n.matchAll(re)) if (m[0].length && !covered(m.index, m.index + m[0].length)) add(m.index, m.index + m[0].length);
      }
      for (const m of n.matchAll(SEX_RE)) {
        const i = m.index;
        const before = n.slice(0, i);
        const prevOk = !before || !/[가-힣]$/.test(before) || SEX_OK_PREV_TOKEN.test(before);
        const nextOk = !SEX_OK_NEXT.test(n.slice(i + m[0].length));
        if (prevOk && nextOk) add(i, i + m[0].length);
      }
      if (spans.length) {
        spans.sort((a, b) => a[0] - b[0]);
        const merged = [];
        for (const sp of spans) {
          const last = merged[merged.length - 1];
          if (last && sp[0] <= last[1]) last[1] = Math.max(last[1], sp[1]);
          else merged.push([...sp]);
        }
        for (let k = merged.length - 1; k >= 0; k--) {
          const [a, b] = merged[k];
          const len = s.slice(a, b).replace(/\s/g, '').length || 1;
          s = s.slice(0, a) + '*'.repeat(Math.min(5, len)) + s.slice(a, b).match(/\s*$/)[0] + s.slice(b);
          hits++;
        }
      }
    }

    return { text: s, hits };
  };
}
