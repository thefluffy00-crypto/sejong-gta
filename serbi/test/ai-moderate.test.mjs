import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyMasks, aiModerate } from '../src/ai-moderate.js';

test('AI가 준 조각만 원문에서 가림', () => {
  const r = applyMasks({ title: '보지자지 테스트', body: '민수랑 보지 마 하고 싸움. 101동 1203호 산다' }, [
    { text: '보지', kind: 'sexual' }, { text: '자지', kind: 'sexual' }, { text: '민수', kind: 'name' }, { text: '101동 1203호', kind: 'address' },
  ]);
  // 문맥 판단은 AI 몫이라 여기선 준 대로 다 가림 (실제로는 AI가 "보지 마"를 안 줌)
  assert.equal(r.fields.title, '**** 테스트');
  assert.equal(r.fields.body, '민@랑 ** 마 하고 싸움. *** 산다');
});

test('원문에 없는 조각, 너무 긴 조각, 이미 가린 조각은 무시', () => {
  const body = '오늘 급식 맛있었음 김@호 쌤';
  const r = applyMasks({ body }, [
    { text: '없는말', kind: 'name' }, { text: 'x'.repeat(61), kind: 'other' }, { text: '김@호', kind: 'name' }, { text: '***', kind: 'id' },
  ]);
  assert.equal(r.fields.body, body);
  assert.equal(r.hits, 0);
});

test('키가 없으면 AI를 건너뛰고 그대로 돌려줌', async () => {
  const r = await aiModerate({}, { body: '그냥 글' });
  assert.deepEqual(r, { fields: { body: '그냥 글' }, hits: 0, verdict: 'ok', reason: '', used: false });
});
