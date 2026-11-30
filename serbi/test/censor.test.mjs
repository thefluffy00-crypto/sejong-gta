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
  assert.equal(t('시 발'), '***');
});

test('검열 횟수', () => {
  assert.equal(c('김수호 010-1111-2222').hits, 2);
  assert.equal(c('아무 일 없음').hits, 0);
});
