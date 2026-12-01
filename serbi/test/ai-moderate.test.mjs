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

test('Workers AI 응답 모양 두 가지(Llama, Gemma 4) 다 읽음', async () => {
  const ans = { masks: [{ text: '민수', kind: 'name' }], verdict: 'review', reason: '특정인 비방' };
  for (const raw of [
    { response: ans },
    { response: JSON.stringify(ans) },
    { choices: [{ message: { role: 'assistant', content: '```json\n' + JSON.stringify(ans) + '\n```' } }] },
  ]) {
    const env = { AI: { run: async () => raw } };
    const r = await aiModerate(env, { body: '민수 진짜 별로' });
    assert.equal(r.used, true);
    assert.equal(r.fields.body, '민@ 진짜 별로');
    assert.equal(r.verdict, 'review');
  }
});

test('첫 모델이 실패하면 다음 모델로', async () => {
  let n = 0;
  const env = { AI: { run: async (m) => { n++; if (m.includes('llama')) throw new Error('down'); return { response: { masks: [], verdict: 'ok', reason: '' } }; } } };
  const r = await aiModerate(env, { body: '그냥 글' });
  assert.equal(r.used, true);
  assert.equal(n, 2);
  assert.match(r.model, /gemma/);
});
