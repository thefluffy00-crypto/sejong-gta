import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCensor, maskName } from '../src/censor.js';

const c = makeCensor({ names: ['김수호', '남궁민수', '이도'], banned: ['시발'] });
const t = (s) => c(s).text;

test('이름 가리기 기본형', () => {
  assert.equal(maskName('김수호'), '김@호');
  assert.equal(maskName('김수'), '김@');
  assert.equal(maskName('남궁민수'), '남궁@수');
  assert.equal(maskName('제갈량'), '제@량');
});

test('등록된 이름', () => {
  assert.equal(t('김수호 진짜 수업 잘함'), '김@호 진짜 수업 잘함');
  assert.equal(t('김 수 호 이렇게 써도'), '김@호 이렇게 써도');
  assert.equal(t('김.수.호'), '김@호');
  assert.equal(t('ㄱㅅㅎ 쌤 누군지 앎'), 'ㄱ@ㅎ 쌤 누군지 앎');
  assert.equal(t('남궁민수가 그랬음'), '남궁@수가 그랬음');
  assert.equal(t('수호쌤 숙제 많음'), '수@쌤 숙제 많음');
  assert.equal(t('이도 선생님'), '이@ 선생님');
});

test('등록 안 된 이름 + 선생님/쌤', () => {
  assert.equal(t('박지민 선생님 수행 언제예요'), '박@민 선생님 수행 언제예요');
  assert.equal(t('최유진쌤 오늘 안 오심'), '최@진쌤 오늘 안 오심');
  assert.equal(t('어제박지민쌤이'), '어제박@민쌤이');
  assert.equal(t('3학년 2반 정하늘 걔'), '3학년 2반 정@늘 걔');
});

test('오탐 없어야 하는 말', () => {
  for (const s of [
    '수학쌤 숙제 많음', '국어 선생님', '담임쌤이 그랬음', '우리반 쌤', '한국사쌤', '생명과학 선생님',
    '화나신 선생님', '이번 선생님', '진짜 쌤 최고', '12번 문제가 어려움', '3반 이번에 1등', '정시 파이팅',
    '2027 수능 D-100', '모의고사 10000원', '등급컷 2.5', '물리쌤 짱', '교생쌤 왔다', '오늘 선생님이',
  ]) assert.equal(t(s), s, s);
});

test('신상정보', () => {
  assert.equal(t('010-1234-5678로 연락'), '010-****-****로 연락');
  assert.equal(t('01012345678'), '010-****-****');
  assert.equal(t('abc.def@gmail.com 으로'), '***@*** 으로');
  assert.equal(t('인스타 @sejong_kim 팔로우'), '인스타 @*** 팔로우');
  assert.equal(t('학번 10315 누구'), '학번 ***** 누구');
  assert.equal(t('070101-3123456'), '******-*******');
});

test('금지어', () => {
  assert.equal(t('아 시발 망함'), '아 ** 망함');
  assert.equal(t('시 발'), '**');
});

test('검열 횟수', () => {
  assert.equal(c('김수호 010-1111-2222').hits, 2);
  assert.equal(c('아무 일 없음').hits, 0);
});

// ---- 2026-11-30 실제 사이트에서 안 걸렸던 것들 ----
const d = makeCensor(); // 관리자 설정 없이 기본값만
const dt = (s) => d(s).text;

test('사용자가 올린 문장이 다 가려짐', () => {
  assert.equal(
    dt('김수호 전화번호 010479273927 차번호는 82어 1984 인스타 아이디 suho1._1'),
    '김@호 전화번호 010-****-**** 차번호는 ** * **** 인스타 아이디 ***',
  );
});

test('이름만 써도 가림', () => {
  assert.equal(dt('김수호가 그랬음'), '김@호가 그랬음');
  assert.equal(dt('박지민이랑 놀았음'), '박@민이랑 놀았음');
  assert.equal(dt('남궁민수가 그랬음'), '남궁@수가 그랬음');
});

test('@ 없는 SNS 아이디', () => {
  assert.equal(dt('카톡 아이디: abc123 추가해'), '카톡 아이디: *** 추가해');
  assert.equal(dt('insta sejong.kim'), 'insta ***');
});

test('기본 금지어', () => {
  assert.equal(dt('섹스섹스'), '****');
  assert.equal(dt('ㅅㅂ 망함'), '** 망함');
});

test('평범한 문장은 안 건드림 (test/false-positive.txt)', async () => {
  const fs = await import('node:fs');
  const lines = fs.readFileSync(new URL('./false-positive.txt', import.meta.url), 'utf8').split('\n').filter(Boolean);
  const bad = lines.filter((l) => dt(l) !== l).map((l) => `${l} => ${dt(l)}`);
  assert.deepEqual(bad, []);
});

test('흔한 이름은 90% 넘게 잡음', () => {
  const names = '김민준 이서연 박지우 최수아 정하은 강도윤 조예린 윤시우 장서윤 임지호 한유진 오현우 서지민 신은지 권민서 황준서 안지환 송하준 류지원 전수빈 홍길동 고은비 문채원 양승훈 손예진 배수지 허준호 심은경 노희정 곽도원 김태희 이민호 박서준 최우식 정해인 조승우 장원영 김지수 이영희 박철수'.split(' ');
  const caught = names.filter((n) => !dt(n + ' 진짜').startsWith(n));
  assert.ok(caught.length / names.length >= 0.9, `${caught.length}/${names.length}`);
});

test('늘여 쓴 비속어, 문맥 보는 성기 비속어', () => {
  assert.equal(dt('보오오오지섹스'), '*****');
  assert.equal(dt('보지자지섹스말좆은'), '*****말*은');
  assert.equal(dt('씨이이발 진짜'), '**** 진짜');
  assert.equal(dt('보ㅗㅗ지'), '****');
  for (const s of ['보지 마', '숙제 보지 말고 해', '자지 마 내일 시험', '자지러지게 웃었다', '유튜브 보지 않음', '보지는 않았어', '찾아보지 그래', '해보지도 않고']) {
    assert.equal(dt(s), s, s);
  }
});

test('korcen 목록 + 예외', () => {
  for (const [a, b] of [['개새끼야', '***야'], ['미친놈', '***'], ['느금마', '***'], ['씨8 뭐야', '** 뭐야'], ['ㅅ ㅂ 83점', '** 83점'], ['개 새끼야', '***야']]) assert.equal(dt(a), b, a);
  for (const s of ['시발점에서 시작', '시바견 귀여움', '아저씨발 냄새', '하루 세끼 먹기', '다시 발로 차', '금수저야 동수저야?', '3시 1234번 버스', '지겨운지 모르겠다', '뒤져봐~', 'Facebook updated account']) {
    assert.equal(dt(s), s, s);
  }
});

test('흔한 낱말은 이름으로 안 봄, 또래 흔한 이름은 배우와 같아도 가림', () => {
  for (const s of ['연예인 누구 좋아함', '지하철 타고 감', '노동자 인권', '이미지가 좋음']) assert.equal(dt(s), s, s);
  assert.equal(dt('김민준 진짜'), '김@준 진짜');
  assert.equal(dt('최민수 쌤'), '최@수 쌤');
});

test('SNS 주소', () => {
  assert.equal(dt('https://instagram.com/dubnitskiy_david?x=1'), 'https://instagram.com/***?x=1');
});
