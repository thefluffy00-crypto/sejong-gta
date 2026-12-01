// NSMC(네이버 영화 리뷰 20만 개, CC0, https://github.com/e9t/nsmc)에서 "이름처럼 생겼지만 흔히 쓰는 세 글자"를 뽑아 src/common-words.js로 만든다.
// 사용: node tools/build-common-words.mjs <nsmc/ratings.txt> [최소 횟수=5]
// 이름 규칙(censor.js)에 걸리는 모양(성씨 + 이름 글자 둘)만 남겨서 파일을 작게 유지한다.
import fs from 'node:fs';
import { looksLikeName } from '../src/censor.js';

const [, , file, minArg] = process.argv;
const MIN = Number(minArg || 5);
const cnt = new Map();
for (const line of fs.readFileSync(file, 'utf8').split('\n').slice(1)) {
  const doc = line.split('\t')[1] || '';
  for (const tok of doc.split(/[^가-힣]+/)) {
    if (tok.length >= 3) { const k = tok.slice(0, 3); cnt.set(k, (cnt.get(k) || 0) + 1); }
  }
}
const words = [...cnt].filter(([w, n]) => n >= MIN && looksLikeName(w)).map(([w]) => w).sort();
fs.writeFileSync(new URL('../src/common-words.js', import.meta.url),
  `// 자동 생성: node tools/build-common-words.mjs <nsmc/ratings.txt> ${MIN}\n// 출처: NSMC (e9t/nsmc, CC0). 영화 리뷰에 ${MIN}번 넘게 나온, 이름처럼 생긴 세 글자 낱말 ${words.length}개\nexport default ${JSON.stringify(words.join(''))};\n`);
console.log(words.length, 'words');
