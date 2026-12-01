// korcen.ts(https://github.com/Tanat05/korcen.ts, Apache-2.0)의 키워드·예외 목록을 뽑아 src/korcen-data.js로 만든다.
// 사용: node tools/build-korcen.mjs <korcen.ts 저장소 경로>
// 바꾼 점: 정치 목록(checkPolitics)은 역사 인물 이름이 들어 있어 뺐고, 목록만 가져오고 판정 로직은 censor.js에서 새로 짰다.
import fs from 'node:fs';
import path from 'node:path';

const root = process.argv[2];
if (!root) { console.error('korcen.ts 경로를 주세요'); process.exit(1); }
const rev = fs.existsSync(path.join(root, '.git')) ? fs.readFileSync(path.join(root, '.git', 'HEAD'), 'utf8').trim() : '';

// "const NAME: string[] = [ ... ];" 안의 문자열 리터럴만 꺼낸다 (코드는 실행하지 않음)
function arr(file, name) {
  const src = fs.readFileSync(path.join(root, 'src', file), 'utf8');
  const m = src.match(new RegExp(`const ${name}\\s*:\\s*string\\[\\]\\s*=\\s*\\[([\\s\\S]*?)\\];`));
  if (!m) throw new Error(`${file}: ${name} 없음`);
  const out = [];
  for (const s of m[1].matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)) out.push((s[1] ?? s[2]).replace(/\\(.)/g, '$1'));
  return out;
}
function map(file, name) {
  const src = fs.readFileSync(path.join(root, 'src', file), 'utf8');
  const m = src.match(new RegExp(`const ${name}\\s*:\\s*Record<string,\\s*string>\\s*=\\s*\\{([\\s\\S]*?)\\};`));
  const out = {};
  for (const s of m[1].matchAll(/'((?:[^'\\]|\\.)*)'\s*:\s*'((?:[^'\\]|\\.)*)'/g)) out[s[1].replace(/\\(.)/g, '$1')] = s[2].replace(/\\(.)/g, '$1');
  return out;
}

const uniq = (a) => [...new Set(a.map((x) => x.toLowerCase()).filter((x) => x.length >= 1))].sort((a, b) => b.length - a.length);
const data = {
  profanity: uniq([
    ...arr('checkGeneral.ts', 'GENERAL_PROFANITY_PATTERNS'),
    ...arr('checkSexual.ts', 'SEXUAL_PROFANITY_PATTERNS'),
    ...arr('checkParents.ts', 'PARENT_PROFANITY_PATTERNS'),
    ...arr('checkBelittle.ts', 'BELITTLE_PROFANITY_PATTERNS'),
    ...arr('checkMinor.ts', 'MINOR_PROFANITY_PATTERNS'),
    ...arr('checkRace.ts', 'RACE_PROFANITY_PATTERNS'),
  ]),
  falsePositive: uniq([
    ...arr('checkGeneral.ts', 'FALSE_POSITIVE_PATTERNS_GENERAL'),
    ...arr('checkSexual.ts', 'FALSE_POSITIVE_PATTERNS_SEXUAL'),
    ...arr('checkParents.ts', 'FALSE_POSITIVE_PATTERNS_PARENT'),
    ...arr('checkBelittle.ts', 'FALSE_POSITIVE_PATTERNS_BELITTLE'),
    ...arr('checkMinor.ts', 'FALSE_POSITIVE_PATTERNS_MINOR'),
    ...arr('checkRace.ts', 'FALSE_POSITIVE_PATTERNS_RACE'),
  ]),
  charMap: map('checkGeneral.ts', 'SINGLE_CHAR_NORMALIZATION_MAP'),
};

const header = `// 자동 생성 파일: node tools/build-korcen.mjs <korcen.ts 경로>
// 출처: korcen.ts (https://github.com/Tanat05/korcen.ts) ${rev}
// Copyright Tanat05, Apache License 2.0 (third_party/korcen/LICENSE). 키워드·예외 목록만 가져왔고, 정치 목록은 뺐음.
`;
fs.writeFileSync(new URL('../src/korcen-data.js', import.meta.url), header + 'export default ' + JSON.stringify(data) + ';\n');
console.log('profanity', data.profanity.length, 'falsePositive', data.falsePositive.length, 'charMap', Object.keys(data.charMap).length);
