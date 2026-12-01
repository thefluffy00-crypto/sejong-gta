# 세르비 SERBI — 세종고 입시 커뮤니티

세종고 학생만 가입할 수 있는 익명 커뮤니티. Cloudflare Workers(서버) + D1(SQLite DB) + 정적 파일로 되어 있고 빌드 단계가 없다.

## 기능

- **가입**: 학번(5자리: 학년 1 + 반 2 + 번호 2, 예 `10315`) + 가입 코드 + 직접 정한 아이디·비밀번호. 학번은 학년 게시판 권한과 중복 가입 확인에만 쓰고 화면에 나오지 않는다. 아이디·비밀번호는 `내 계정`에서 바꿀 수 있다.
- **익명 아이디**: 글쓴이와 댓글 단 사람은 `7enw8ijw` 같은 8자 무작위 아이디로 보인다. `HMAC(PEPPER, 글번호:사용자)`라서 **같은 글 안에서는 같고, 글이 바뀌면 달라진다.** PEPPER 없이는 두 아이디가 같은 사람인지 알 수 없다. 글쓴이가 자기 글에 댓글을 달면 `글쓴이` 표시가 붙는다. API는 사용자 id를 내보내지 않는다(관리 화면 포함).
- **자동 검열**(`src/censor.js`, DB에 넣기 전에 적용, 원문은 저장 안 함)
  - 관리자가 등록한 이름: `김수호 → 김@호`. `김 수 호`, `김.수.호`, 초성 `ㄱㅅㅎ`, 성을 뺀 `수호쌤`도 잡음
  - 등록 안 된 이름도 `OOO 선생님/쌤/교감…` 꼴이면 가림 (`수학쌤`, `담임쌤` 같은 말은 안 가림)
  - `3학년 2반 OOO`, 전화번호, 주민번호, 이메일, 인스타 `@아이디`, 학번
  - 금지어 → `***`: 기본 목록 + [korcen](https://github.com/Tanat05/korcen.ts)의 비속어 870개·예외 456개(시발점, 시바견 …). 늘여 쓴 것(보오오지, 씨이발), 띄어 쓴 것(시 발), 숫자·영문 섞은 것(씨8, ㅅ1발)도 잡음
  - 이름처럼 생겼지만 흔한 낱말(연예인, 지하철 …)은 NSMC 영화 리뷰 빈도로 걸러 냄. 또래에게 흔한 이름(민준, 서연 …)은 배우 이름과 같아도 가림
  - 글쓰기 화면의 **검열 미리보기**로 올라갈 모습을 먼저 볼 수 있음
- **AI 검열** (`src/ai-moderate.js`, Claude Haiku 5.5): 단어 검열을 거친 글을 AI가 한 번 더 본다. 문맥으로 가려야 할 이름·연락처·주소·욕설·성적 표현을 원문 조각 그대로 돌려받아 가리고(글을 다시 쓰게 하지 않음), 특정인 성희롱·협박·신상털기·시험지 유출 같은 글은 막고, 특정인 비방 같은 애매한 글은 올리되 관리자 신고함에 `AI:` 사유로 넣는다. Worker 비밀값 `ANTHROPIC_API_KEY`가 있을 때만 켜지고, 오류·시간 초과면 단어 검열 결과만 쓴다. 관리 화면 통계에 켜짐/꺼짐이 보인다.
- **게시판**: 공지 · 자유 · 1학년 · 2학년 · 3학년 · 수시 · 정시 · 내신·수행 · 공부 질문 · 진로·학과, 그리고 인기(추천 5개 이상)·전체. **학년 게시판은 그 학년만** 보고 쓸 수 있다.
- 추천, 댓글·답글, 검색, 신고(5번이면 자동으로 가림), 관리자 신고 처리·작성자 정지, 수능 디데이, 다크 모드.
- **배포 구조**: 화면 파일(`public/`)은 Workers Static Assets가 아니라 Worker 안에 텍스트로 묶어 내보낸다(`wrangler.toml`의 `[[rules]]`). 정적 파일 업로드 단계가 따로 없어서, 토큰을 프록시가 넣어 주는 환경에서도 `wrangler deploy` 한 번으로 끝난다. 브라우저용 `app.js`는 Worker 모듈로 읽히지 않게 `public/app.txt.js`로 두고 `/app.js` 주소로 내보낸다.
- **관리 화면**(`#/admin`): 가릴 이름·금지어·가입 코드·학번 명단·디데이 설정, 예전 글에 검열 다시 적용, 비밀번호 초기화, 새 학년도 진급.

## 로컬에서 돌리기

```sh
cd serbi
npm install
npm test          # 검열기 테스트
npm run dev       # http://localhost:8787
```

관리자 지정 (아이디는 실제 것으로). 배포본은 Cloudflare 대시보드 → Storage & databases → D1 → serbi → Console에서 SQL만 실행해도 된다:

```sh
npx wrangler d1 execute serbi --local  --command "UPDATE users SET role='admin' WHERE login_id='10315'"
npx wrangler d1 execute serbi --remote --command "UPDATE users SET role='admin' WHERE login_id='10315'"   # 배포본
```

## 배포 (Cloudflare, 무료)

1. Cloudflare 가입 → `npx wrangler login`
2. `npx wrangler d1 create serbi` → 나온 `database_id`를 `wrangler.toml`에 넣기
3. 비밀번호 해시와 익명 아이디에 섞을 값: `npx wrangler secret put PEPPER` (아무 긴 문자열. **한 번 정하면 바꾸지 말 것**: 바꾸면 모두 로그인할 수 없고 예전 글의 익명 아이디도 전부 바뀜)
4. (선택) AI 검열: console.anthropic.com에서 API 키를 만들고 `npx wrangler secret put ANTHROPIC_API_KEY` (또는 대시보드 → Workers → serbi → Settings → Variables and Secrets → Secret)
5. `npm run deploy` → `https://serbi.<계정>.workers.dev`에 뜸
6. 관리자 지정(위 명령) → 관리 화면에서 **가입 코드부터 정하기**

### serbi.kr 연결

1. 가비아·후이즈 등에서 `serbi.kr` 구매 (.kr은 국내 등록업체에서 사는 게 편함)
2. Cloudflare 대시보드 → **도메인 추가** → `serbi.kr` → 안내되는 네임서버 2개를 등록업체의 네임서버 설정에 입력 (반영까지 몇 시간)
3. `wrangler.toml` 맨 아래 `routes` 주석을 풀고 `npm run deploy` (또는 대시보드 → Workers → serbi → 설정 → 도메인 및 경로 → 사용자 지정 도메인 추가)

## 알아 둘 것

- **학번은 비밀이 아니다.** 가입 코드가 없으면 남의 학번으로 먼저 가입하는 일을 막을 수 없다. 가입 코드를 반 단톡방에만 돌리고, 가능하면 학번 명단도 넣을 것. 누가 내 학번으로 가입했다고 하면 관리자가 그 계정 비밀번호를 초기화해 주면 된다.
- 익명은 **다른 학생에게** 익명이라는 뜻이다. DB에는 글과 계정의 연결이 남아 있다(본인 글 삭제·정지에 필요). 운영자가 DB를 직접 조회하면 볼 수 있으니, DB 접근 권한은 최소한으로.
- 매년 3월 관리 화면에서 **진급 실행**을 한 번 누를 것. 학번을 그대로 아이디로 쓰던 계정은 새 1학년과 겹치지 않게 `2026-10315` 꼴로 바뀐다.
- 비밀번호는 PBKDF2-SHA256(2만 회, 무료 플랜 CPU 한도 때문) + 솔트 + PEPPER. 세션은 HttpOnly 쿠키, 다른 출처 POST 차단, 로그인 8번 실패 시 10분 잠금.
- 이미지 첨부는 아직 없음(Cloudflare R2를 붙이면 됨).

## 검열 정확도 (2026-12-01)

[Curse-detection-data](https://github.com/2runo/Curse-detection-data)(MIT, 커뮤니티 댓글 5,825개, 욕설 여부 라벨)로 잰 단어 검열 결과. AI 검열 없이 단어 규칙만:

| | korcen 넣기 전 | 넣은 뒤 |
|---|---|---|
| 욕설 댓글 중 가린 비율 | 39.7% | 56.9% |
| 보통 댓글 중 가린 비율 | 0.98% | 1.30% (대부분 이 데이터가 보통 글로 친 '존나') |
| 이름으로 가린 줄 | 337 | 250 (대부분 정치인 이름) |

나머지 욕설 댓글은 욕 단어 없이 비꼬는 글이 많아서 AI 검열이 맡는다. `test/false-positive.txt`(학생 말투 문장)는 오탐 0을 유지한다.

## 가져온 자료와 라이선스

- `src/korcen-data.js`: [korcen.ts](https://github.com/Tanat05/korcen.ts) 키워드·예외 목록, Apache License 2.0 (`third_party/korcen/LICENSE`). `tools/build-korcen.mjs`로 다시 만듦. 정치 목록은 뺐고 판정 로직은 새로 짬.
- `src/common-words.js`: [NSMC](https://github.com/e9t/nsmc)(CC0)에서 센 낱말 빈도. `tools/build-common-words.mjs`로 다시 만듦.
- 라이선스가 "확인 필요"인 목록(korean-profanity-resources의 slang.csv, LoL 필터 목록)은 공개 저장소라 넣지 않았음.

