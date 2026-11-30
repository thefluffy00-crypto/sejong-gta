// 세르비 API (Cloudflare Workers + D1)
// 정적 파일(public/)은 Workers Static Assets가 먼저 내보내고, /api/* 만 여기로 온다.

import { makeCensor } from './censor.js';
import { aiModerate, aiProvider, WAI_CANDIDATES } from './ai-moderate.js';
// 화면 파일은 Worker 안에 텍스트로 묶어서 내보낸다 (wrangler.toml의 [[rules]] Text).
// 별도 정적 파일 업로드 단계가 없어서 배포가 한 번의 API 호출로 끝난다.
import INDEX_HTML from '../public/index.html';
import APP_JS from '../public/app.txt.js';
import STYLE_CSS from '../public/style.css';

const SECURITY_HEADERS = {
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};
const STATIC = {
  '/': [INDEX_HTML, 'text/html; charset=utf-8'],
  '/index.html': [INDEX_HTML, 'text/html; charset=utf-8'],
  '/app.js': [APP_JS, 'text/javascript; charset=utf-8'],
  '/style.css': [STYLE_CSS, 'text/css; charset=utf-8'],
};
function serveStatic(url) {
  const f = STATIC[url.pathname];
  if (!f) return new Response('없는 주소입니다.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS } });
  return new Response(f[0], { headers: { 'content-type': f[1], 'cache-control': 'public, max-age=60', ...SECURITY_HEADERS } });
}

const BOARDS = [
  { id: 'notice', name: '공지', desc: '운영진 공지', adminWrite: true },
  { id: 'free', name: '자유', desc: '아무 얘기나' },
  { id: 'g1', name: '1학년', desc: '1학년만 보고 쓸 수 있습니다', grade: 1 },
  { id: 'g2', name: '2학년', desc: '2학년만 보고 쓸 수 있습니다', grade: 2 },
  { id: 'g3', name: '3학년', desc: '3학년만 보고 쓸 수 있습니다', grade: 3 },
  { id: 'susi', name: '수시', desc: '학종·교과·논술·면접' },
  { id: 'jungsi', name: '정시', desc: '수능·모의고사·원서' },
  { id: 'naesin', name: '내신·수행', desc: '시험 범위·수행평가·세특' },
  { id: 'qna', name: '공부 질문', desc: '모르는 문제 물어보기' },
  { id: 'career', name: '진로·학과', desc: '대학·학과·진로 정보' },
];
const BOARD = Object.fromEntries(BOARDS.map((b) => [b.id, b]));

const HOT_LIKES = 5;          // 추천 5개면 인기글
const HIDE_REPORTS = 5;       // 신고 5번이면 자동으로 가림
const PAGE = 20;
const POST_GAP = 20;          // 글 사이 최소 간격(초)
const CMT_GAP = 5;
const PBKDF_ITER = 20000;     // Workers 무료 플랜 CPU 한도(10ms) 안에서 도는 값
const SESSION_DAYS = 30;
const HAKBUN_RE = /^[1-3](0[1-9]|1\d|20)(0[1-9]|[1-3]\d|40)$/;

const now = () => Math.floor(Date.now() / 1000);
const enc = new TextEncoder();

class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra; }
}
const fail = (status, message, extra) => { throw new HttpError(status, message, extra); };

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers },
  });
}

// ---------- 암호 ----------
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function pbkdf2(pw, salt, iter, pepper) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pw + (pepper || '')), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}
async function hashPw(pw, env) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const h = await pbkdf2(pw, salt, PBKDF_ITER, env.PEPPER);
  return `pbkdf2$${PBKDF_ITER}$${b64(salt)}$${b64(h)}`;
}
function safeEq(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function checkPw(pw, stored, env) {
  const [kind, iter, salt, hash] = String(stored).split('$');
  if (kind !== 'pbkdf2') return false;
  const h = await pbkdf2(pw, unb64(salt), Number(iter), env.PEPPER);
  return safeEq(b64(h), hash);
}
async function sha256(s) {
  return b64(await crypto.subtle.digest('SHA-256', enc.encode(s)));
}
function randToken(n = 32) {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return [...a].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------- 설정과 검열기 ----------
const DEFAULTS = {
  names: '[]',          // 가릴 이름(선생님 등)
  banned: '[]',         // 금지어
  signup_code: '',      // 가입 코드. 비어 있으면 학번만으로 가입
  roster: '[]',         // 가입 가능한 학번 명단. 비어 있으면 형식만 맞으면 됨
  dday_date: '2027-11-18',
  dday_label: '2028학년도 수능',
  school_year: '',      // 비우면 3월 기준으로 자동
};
let cache = { at: 0, settings: null, censor: null };

async function getSettings(env, fresh = false) {
  if (!fresh && cache.settings && Date.now() - cache.at < 30_000) return cache.settings;
  const { results } = await env.DB.prepare('SELECT key, value FROM settings').all();
  const s = { ...DEFAULTS };
  for (const r of results) s[r.key] = r.value;
  const parsed = {
    names: safeJson(s.names, []),
    banned: safeJson(s.banned, []),
    roster: safeJson(s.roster, []),
    signup_code: s.signup_code,
    dday_date: s.dday_date,
    dday_label: s.dday_label,
    school_year: s.school_year,
  };
  cache = { at: Date.now(), settings: parsed, censor: makeCensor(parsed) };
  return parsed;
}
async function getCensor(env) {
  await getSettings(env);
  return cache.censor;
}

// 단어 검열 → AI 검열. fields는 { title?, body }. block이면 여기서 막는다.
async function moderate(env, fields, { allowBlock = false } = {}) {
  const c = await getCensor(env);
  let hits = 0;
  const pre = {};
  for (const [k, v] of Object.entries(fields)) {
    const r = c(v);
    pre[k] = r.text;
    hits += r.hits;
  }
  const ai = await aiModerate(env, pre);
  const out = { fields: ai.fields, hits: hits + ai.hits, verdict: ai.verdict, reason: ai.reason, ai: ai.used };
  if (out.verdict === 'block' && !allowBlock) fail(400, '올릴 수 없는 내용입니다. ' + (out.reason || '이용 규칙을 확인해 주세요.'));
  return out;
}
// AI가 '검토 필요'로 본 글은 관리자 신고함에 넣는다 (user_id 0 = AI)
async function aiReport(env, type, id, m) {
  if (m.verdict !== 'review') return;
  await env.DB.prepare('INSERT OR IGNORE INTO reports (target_type, target_id, user_id, reason, created_at) VALUES (?, ?, 0, ?, ?)')
    .bind(type, id, 'AI: ' + (m.reason || '검토 필요'), now()).run();
}
function safeJson(s, d) { try { const v = JSON.parse(s); return Array.isArray(v) ? v : d; } catch { return d; } }

function schoolYear(settings) {
  if (/^\d{4}$/.test(settings.school_year || '')) return Number(settings.school_year);
  const kst = new Date(Date.now() + 9 * 3600e3);
  return kst.getUTCMonth() < 2 ? kst.getUTCFullYear() - 1 : kst.getUTCFullYear();
}

// ---------- 세션 ----------
function cookieOf(req, name) {
  const c = req.headers.get('cookie') || '';
  for (const part of c.split(/;\s*/)) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i) === name) return part.slice(i + 1);
  }
  return null;
}
const sessionCookie = (token, maxAge) =>
  `serbi_s=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

async function newSession(env, userId) {
  const token = randToken();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256(token), userId, now() + SESSION_DAYS * 86400).run();
  return sessionCookie(token, SESSION_DAYS * 86400);
}
async function currentUser(req, env) {
  const token = cookieOf(req, 'serbi_s');
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  return env.DB.prepare(
    `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`
  ).bind(await sha256(token), now()).first();
}

function meOf(u) {
  return {
    id: u.login_id,
    grade: u.grade,
    role: u.role,
    must_change: !!u.must_change,
    banned_until: u.banned_until > now() ? u.banned_until : 0,
    default_id: u.login_id === u.hakbun,
  };
}

// ---------- 게시판 권한 ----------
const isAdmin = (u) => u.role === 'admin';
function canRead(u, b) { return !!b && (!b.grade || b.grade === u.grade || isAdmin(u)); }
function canWrite(u, b) {
  if (!b) return false;
  if (b.adminWrite) return isAdmin(u);
  return canRead(u, b);
}
function readableBoards(u) { return BOARDS.filter((b) => canRead(u, b)).map((b) => b.id); }
function boardsFor(u) {
  return BOARDS.map((b) => ({ id: b.id, name: b.name, desc: b.desc, grade: b.grade || 0, read: canRead(u, b), write: canWrite(u, b) }));
}

// ---------- 입력 ----------
async function body(req) {
  const len = Number(req.headers.get('content-length') || 0);
  if (len > 64 * 1024) fail(413, '내용이 너무 깁니다.');
  if (!(req.headers.get('content-type') || '').includes('application/json')) fail(415, 'JSON으로 보내 주세요.');
  try { return await req.json(); } catch { fail(400, '요청 형식이 잘못됐습니다.'); }
}
function str(v, min, max, label) {
  const s = String(v ?? '').replace(/\r\n?/g, '\n').trim();
  if ([...s].length < min) fail(400, `${label}을(를) 입력해 주세요.`);
  if ([...s].length > max) fail(400, `${label}은(는) ${max}자까지입니다.`);
  return s;
}
function intParam(v, d, lo, hi) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
}

function requireWriter(u) {
  if (u.banned_until > now()) {
    const d = new Date((u.banned_until + 9 * 3600) * 1000).toISOString().slice(0, 16).replace('T', ' ');
    fail(403, `이용 정지 중입니다 (${d}까지).`);
  }
}

// 글마다 바뀌는 아이디: HMAC(비밀키, 글번호:사용자). 같은 글 안에서는 같고, 글이 바뀌면 달라진다.
// 비밀키(PEPPER) 없이는 두 아이디가 같은 사람인지 알 수 없다.
const TAG_ABC = 'abcdefghijkmnpqrstuvwxyz23456789';
let tagKey = null;
async function tagOf(env, postId, userId) {
  if (!tagKey) {
    tagKey = await crypto.subtle.importKey('raw', enc.encode('serbi-tag:' + (env.PEPPER || 'dev')), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  }
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', tagKey, enc.encode(postId + ':' + userId)));
  let t = '';
  for (let i = 0; i < 8; i++) t += TAG_ABC[mac[i] & 31];
  return t;
}

async function listRow(env, r, u) {
  const hide = r.hidden && !isAdmin(u);
  return {
    id: r.id, board: r.board, title: hide ? '신고가 쌓여 가려진 글입니다' : r.title, author: await tagOf(env, r.id, r.user_id),
    created_at: r.created_at, likes: r.like_count, comments: r.comment_count, views: r.view_count,
    hidden: !!r.hidden, hot: r.like_count >= HOT_LIKES,
  };
}
const listRows = (env, rows, u) => Promise.all(rows.map((r) => listRow(env, r, u)));

// ---------- 라우트 ----------
const routes = [];
const on = (method, path, fn, opts = {}) => {
  const keys = [];
  const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => (keys.push(k), '(\\d+)')) + '$');
  routes.push({ method, re, keys, fn, ...opts });
};

on('GET', '/api/health', async () => json({ ok: true }), { anon: true });

on('POST', '/api/signup', async ({ req, env }) => {
  const b = await body(req);
  const hakbun = String(b.hakbun ?? '').trim();
  if (!HAKBUN_RE.test(hakbun)) fail(400, '학번은 학년(1)·반(2)·번호(2) 다섯 자리입니다. 예: 10315');
  const loginId = String(b.id ?? '').trim();
  const pwIn = String(b.pw ?? '');
  checkNewId(loginId);
  checkNewPw(pwIn, hakbun, loginId);
  if (!b.agree) fail(400, '이용 규칙에 동의해 주세요.');
  const s = await getSettings(env, true);
  if (s.signup_code && !safeEq(String(b.code ?? '').trim(), s.signup_code)) fail(403, '가입 코드가 맞지 않습니다. 반 단톡방이나 공지에서 확인해 주세요.');
  if (s.roster.length && !s.roster.map(String).includes(hakbun)) fail(403, '올해 명단에 없는 학번입니다. 관리자에게 문의해 주세요.');

  const year = schoolYear(s);
  const dup = await env.DB.prepare('SELECT 1 FROM users WHERE join_year = ? AND hakbun = ?').bind(year, hakbun).first();
  if (dup) fail(409, '이미 가입된 학번입니다. 본인이 가입한 적이 없다면 관리자에게 알려 주세요.');
  if (await env.DB.prepare('SELECT 1 FROM users WHERE login_id = ?').bind(loginId).first()) fail(409, '이미 쓰는 아이디입니다.');

  const pw = await hashPw(pwIn, env);
  const r = await env.DB.prepare(
    `INSERT INTO users (login_id, hakbun, join_year, grade, pw, must_change, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)`
  ).bind(loginId, hakbun, year, Number(hakbun[0]), pw, now()).run();
  const id = r.meta.last_row_id;
  const u = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  return json({ me: meOf(u) }, 201, { 'set-cookie': await newSession(env, id) });
}, { anon: true });

on('POST', '/api/login', async ({ req, env }) => {
  const b = await body(req);
  const id = String(b.id ?? '').trim();
  const pw = String(b.pw ?? '');
  const u = id && (await env.DB.prepare('SELECT * FROM users WHERE login_id = ?').bind(id).first());
  if (!u) { await checkPw(pw, `pbkdf2$${PBKDF_ITER}$AAAAAAAAAAAAAAAAAAAAAA==$x`, env); fail(401, '아이디 또는 비밀번호가 틀렸습니다.'); }
  if (u.lock_until > now()) fail(429, '로그인을 여러 번 실패해서 10분 동안 잠겼습니다.');
  if (!(await checkPw(pw, u.pw, env))) {
    const n = u.fail_count + 1;
    await env.DB.prepare('UPDATE users SET fail_count = ?, lock_until = ? WHERE id = ?')
      .bind(n >= 8 ? 0 : n, n >= 8 ? now() + 600 : 0, u.id).run();
    fail(401, '아이디 또는 비밀번호가 틀렸습니다.');
  }
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET fail_count = 0, lock_until = 0 WHERE id = ?').bind(u.id),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now()),
  ]);
  return json({ me: meOf(u) }, 200, { 'set-cookie': await newSession(env, u.id) });
}, { anon: true });

on('POST', '/api/logout', async ({ req, env }) => {
  const token = cookieOf(req, 'serbi_s');
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
}, { anon: true });

on('GET', '/api/me', async ({ u, env }) => {
  if (!u) return json({ me: null, boards: [] });
  const s = await getSettings(env);
  return json({ me: meOf(u), boards: boardsFor(u), dday: { date: s.dday_date, label: s.dday_label } });
}, { anon: true });

function checkNewId(nid) {
  if (!/^[A-Za-z0-9_]{4,20}$/.test(nid)) fail(400, '아이디는 영문·숫자·밑줄(_) 4~20자입니다.');
  if (/^[\d_]+$/.test(nid)) fail(400, '숫자로만 된 아이디는 학번과 헷갈려서 쓸 수 없습니다.');
}
function checkNewPw(next, hakbun, loginId) {
  if (next.length < 8 || next.length > 64) fail(400, '비밀번호는 8~64자로 해 주세요.');
  if (/^\d+$/.test(next)) fail(400, '숫자로만 된 비밀번호는 쓸 수 없습니다.');
  if (next === hakbun || next.toLowerCase() === String(loginId).toLowerCase()) fail(400, '학번이나 아이디와 다른 비밀번호를 써 주세요.');
}

on('POST', '/api/account/password', async ({ req, env, u }) => {
  const b = await body(req);
  if (!(await checkPw(String(b.current ?? ''), u.pw, env))) fail(400, '지금 비밀번호가 틀렸습니다.');
  const next = String(b.next ?? '');
  checkNewPw(next, u.hakbun, u.login_id);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pw = ?, must_change = 0 WHERE id = ?').bind(await hashPw(next, env), u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
  ]);
  const me = meOf({ ...u, must_change: 0 });
  return json({ me }, 200, { 'set-cookie': await newSession(env, u.id) });
}, { allowMustChange: true });

on('POST', '/api/account/id', async ({ req, env, u }) => {
  const b = await body(req);
  if (!(await checkPw(String(b.pw ?? ''), u.pw, env))) fail(400, '비밀번호가 틀렸습니다.');
  const nid = String(b.id ?? '').trim();
  checkNewId(nid);
  const dup = await env.DB.prepare('SELECT 1 FROM users WHERE login_id = ? AND id != ?').bind(nid, u.id).first();
  if (dup) fail(409, '이미 쓰는 아이디입니다.');
  await env.DB.prepare('UPDATE users SET login_id = ? WHERE id = ?').bind(nid, u.id).run();
  return json({ me: meOf({ ...u, login_id: nid }) });
});

on('POST', '/api/account/delete', async ({ req, env, u }) => {
  const b = await body(req);
  if (!(await checkPw(String(b.pw ?? ''), u.pw, env))) fail(400, '비밀번호가 틀렸습니다.');
  // 글은 익명이라 남겨 두고, 계정은 다시 못 쓰게 비밀번호와 아이디를 지운다
  await env.DB.batch([
    env.DB.prepare(`UPDATE users SET login_id = 'deleted_' || id, hakbun = 'd' || id, pw = 'x', role = 'user' WHERE id = ?`).bind(u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
  ]);
  return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
});

const lastPreview = new Map(); // 미리보기도 AI를 부르므로 사람당 3초에 한 번 (인스턴스별, 대략)
on('POST', '/api/preview', async ({ req, env, u }) => {
  const t0 = lastPreview.get(u.id) || 0;
  if (Date.now() - t0 < 3000) fail(429, '미리보기는 3초에 한 번만 할 수 있습니다.');
  lastPreview.set(u.id, Date.now());
  if (lastPreview.size > 5000) lastPreview.clear();
  const b = await body(req);
  const m = await moderate(env, { title: String(b.title ?? '').slice(0, 80), body: String(b.body ?? '').slice(0, 10000) }, { allowBlock: true });
  return json({ title: m.fields.title, body: m.fields.body, hits: m.hits, verdict: m.verdict, reason: m.reason, ai: m.ai });
});

on('GET', '/api/home', async ({ env, u }) => {
  const s = await getSettings(env);
  const boards = readableBoards(u);
  const qs = boards.map(() => '?').join(',');
  const hot = await env.DB.prepare(
    `SELECT * FROM posts WHERE deleted = 0 AND hidden = 0 AND like_count >= ? AND created_at > ? AND board IN (${qs})
     ORDER BY like_count DESC, id DESC LIMIT 10`
  ).bind(HOT_LIKES, now() - 14 * 86400, ...boards).all();
  const latest = await env.DB.batch(boards.map((id) =>
    env.DB.prepare('SELECT * FROM posts WHERE board = ? AND deleted = 0 ORDER BY id DESC LIMIT 6').bind(id)));
  return json({
    dday: { date: s.dday_date, label: s.dday_label },
    hot: await listRows(env, hot.results, u),
    latest: Object.fromEntries(await Promise.all(boards.map(async (id, i) => [id, await listRows(env, latest[i].results, u)]))),
  });
});

on('GET', '/api/posts', async ({ env, u, url }) => {
  const board = url.searchParams.get('board') || 'all';
  const page = intParam(url.searchParams.get('page'), 1, 1, 10000);
  const q = (url.searchParams.get('q') || '').trim().slice(0, 40);
  let where, args;
  if (board === 'all' || board === 'hot') {
    const bs = readableBoards(u);
    where = `board IN (${bs.map(() => '?').join(',')})`;
    args = bs;
    if (board === 'hot') { where += ' AND like_count >= ? AND hidden = 0'; args.push(HOT_LIKES); }
  } else {
    if (!BOARD[board]) fail(404, '없는 게시판입니다.');
    if (!canRead(u, BOARD[board])) fail(403, `${BOARD[board].name} 게시판은 ${BOARD[board].grade}학년만 볼 수 있습니다.`);
    where = 'board = ?';
    args = [board];
  }
  where += ' AND deleted = 0';
  if (q) {
    where += ` AND (title LIKE ? ESCAPE '\\' OR body LIKE ? ESCAPE '\\')`;
    const like = '%' + q.replace(/[\\%_]/g, (m) => '\\' + m) + '%';
    args.push(like, like);
  }
  const [cnt, rows] = await env.DB.batch([
    env.DB.prepare(`SELECT COUNT(*) AS n FROM posts WHERE ${where}`).bind(...args),
    env.DB.prepare(`SELECT * FROM posts WHERE ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...args, PAGE, (page - 1) * PAGE),
  ]);
  const total = cnt.results[0].n;
  return json({ board, page, pages: Math.max(1, Math.ceil(total / PAGE)), total, posts: await listRows(env, rows.results, u) });
});

async function loadPost(env, u, id) {
  const p = await env.DB.prepare('SELECT * FROM posts WHERE id = ? AND deleted = 0').bind(id).first();
  if (!p) fail(404, '삭제됐거나 없는 글입니다.');
  if (!canRead(u, BOARD[p.board])) fail(403, '이 학년 게시판 글은 볼 수 없습니다.');
  return p;
}

on('GET', '/api/posts/:id', async ({ env, u, p: { id } }) => {
  const p = await loadPost(env, u, id);
  const [, cm, lk] = await env.DB.batch([
    env.DB.prepare('UPDATE posts SET view_count = view_count + 1 WHERE id = ?').bind(id),
    env.DB.prepare('SELECT * FROM comments WHERE post_id = ? ORDER BY id').bind(id),
    env.DB.prepare('SELECT 1 FROM likes WHERE post_id = ? AND user_id = ?').bind(id, u.id),
  ]);
  const comments = await Promise.all(cm.results.map(async (c) => {
    const label = await tagOf(env, p.id, c.user_id);
    const gone = c.deleted || (c.hidden && !isAdmin(u));
    return {
      id: c.id, parent_id: c.parent_id, created_at: c.created_at, label,
      body: c.deleted ? '삭제된 댓글입니다.' : c.hidden && !isAdmin(u) ? '신고가 쌓여 가려진 댓글입니다.' : c.body,
      gone: !!gone, hidden: !!c.hidden, mine: c.user_id === u.id, op: c.user_id === p.user_id,
    };
  }));
  const hide = p.hidden && !isAdmin(u);
  return json({
    post: {
      id: p.id, board: p.board, author: await tagOf(env, p.id, p.user_id), title: hide ? '신고가 쌓여 가려진 글입니다' : p.title,
      body: hide ? '신고가 여러 번 들어와서 운영진이 확인할 때까지 가려 두었습니다.' : p.body,
      created_at: p.created_at, edited_at: p.edited_at, likes: p.like_count, views: p.view_count + 1,
      liked: !!lk.results.length, mine: p.user_id === u.id, hidden: !!p.hidden, hot: p.like_count >= HOT_LIKES,
    },
    comments,
  });
});

on('POST', '/api/posts', async ({ req, env, u }) => {
  requireWriter(u);
  const b = await body(req);
  const board = BOARD[b.board];
  if (!canWrite(u, board)) fail(403, '이 게시판에는 글을 쓸 수 없습니다.');
  if (now() - u.last_post_at < POST_GAP) fail(429, `글은 ${POST_GAP}초에 한 번만 쓸 수 있습니다.`);
  const m = await moderate(env, { title: str(b.title, 1, 80, '제목'), body: str(b.body, 1, 10000, '내용') });
  const [r] = await env.DB.batch([
    env.DB.prepare('INSERT INTO posts (board, user_id, title, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(board.id, u.id, m.fields.title, m.fields.body, now()),
    env.DB.prepare('UPDATE users SET last_post_at = ? WHERE id = ?').bind(now(), u.id),
  ]);
  await aiReport(env, 'post', r.meta.last_row_id, m);
  return json({ id: r.meta.last_row_id, hits: m.hits }, 201);
});

on('PATCH', '/api/posts/:id', async ({ req, env, u, p: { id } }) => {
  requireWriter(u);
  const p = await loadPost(env, u, id);
  if (p.user_id !== u.id) fail(403, '내 글만 고칠 수 있습니다.');
  const b = await body(req);
  const m = await moderate(env, { title: str(b.title, 1, 80, '제목'), body: str(b.body, 1, 10000, '내용') });
  await env.DB.prepare('UPDATE posts SET title = ?, body = ?, edited_at = ? WHERE id = ?').bind(m.fields.title, m.fields.body, now(), id).run();
  await aiReport(env, 'post', id, m);
  return json({ id, hits: m.hits });
});

on('DELETE', '/api/posts/:id', async ({ env, u, p: { id } }) => {
  const p = await loadPost(env, u, id);
  if (p.user_id !== u.id && !isAdmin(u)) fail(403, '내 글만 지울 수 있습니다.');
  await env.DB.prepare('UPDATE posts SET deleted = 1 WHERE id = ?').bind(id).run();
  return json({ ok: true });
});

on('POST', '/api/posts/:id/like', async ({ env, u, p: { id } }) => {
  const p = await loadPost(env, u, id);
  if (p.user_id === u.id) fail(400, '내 글은 추천할 수 없습니다.');
  const r = await env.DB.prepare('INSERT OR IGNORE INTO likes (post_id, user_id) VALUES (?, ?)').bind(id, u.id).run();
  let liked = true;
  if (!r.meta.changes) {
    await env.DB.prepare('DELETE FROM likes WHERE post_id = ? AND user_id = ?').bind(id, u.id).run();
    liked = false;
  }
  const n = await env.DB.prepare('UPDATE posts SET like_count = (SELECT COUNT(*) FROM likes WHERE post_id = ?) WHERE id = ? RETURNING like_count')
    .bind(id, id).first();
  return json({ liked, likes: n.like_count });
});

on('POST', '/api/posts/:id/comments', async ({ req, env, u, p: { id } }) => {
  requireWriter(u);
  const p = await loadPost(env, u, id);
  const board = BOARD[p.board];
  if (!canRead(u, board)) fail(403, '댓글을 달 수 없습니다.');
  if (now() - u.last_cmt_at < CMT_GAP) fail(429, '댓글은 5초에 한 번만 달 수 있습니다.');
  const b = await body(req);
  let parent = null;
  if (b.parent_id) {
    const pc = await env.DB.prepare('SELECT id, parent_id FROM comments WHERE id = ? AND post_id = ?').bind(b.parent_id, id).first();
    if (!pc) fail(400, '답글을 달 댓글이 없습니다.');
    parent = pc.parent_id || pc.id;
  }
  const m = await moderate(env, { body: str(b.body, 1, 2000, '댓글') });
  const [r] = await env.DB.batch([
    env.DB.prepare('INSERT INTO comments (post_id, user_id, parent_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, u.id, parent, m.fields.body, now()),
    env.DB.prepare('UPDATE posts SET comment_count = comment_count + 1 WHERE id = ?').bind(id),
    env.DB.prepare('UPDATE users SET last_cmt_at = ? WHERE id = ?').bind(now(), u.id),
  ]);
  await aiReport(env, 'comment', r.meta.last_row_id, m);
  return json({ ok: true, hits: m.hits }, 201);
});

on('DELETE', '/api/comments/:id', async ({ env, u, p: { id } }) => {
  const c = await env.DB.prepare('SELECT * FROM comments WHERE id = ? AND deleted = 0').bind(id).first();
  if (!c) fail(404, '없는 댓글입니다.');
  if (c.user_id !== u.id && !isAdmin(u)) fail(403, '내 댓글만 지울 수 있습니다.');
  await env.DB.batch([
    env.DB.prepare('UPDATE comments SET deleted = 1 WHERE id = ?').bind(id),
    env.DB.prepare('UPDATE posts SET comment_count = MAX(0, comment_count - 1) WHERE id = ?').bind(c.post_id),
  ]);
  return json({ ok: true });
});

on('POST', '/api/report', async ({ req, env, u }) => {
  const b = await body(req);
  const type = b.type === 'comment' ? 'comment' : 'post';
  const id = intParam(b.id, 0, 0, 1e12);
  const reason = str(b.reason, 1, 200, '신고 사유');
  const table = type === 'post' ? 'posts' : 'comments';
  const t = await env.DB.prepare(`SELECT id, user_id FROM ${table} WHERE id = ? AND deleted = 0`).bind(id).first();
  if (!t) fail(404, '신고할 대상이 없습니다.');
  if (t.user_id === u.id) fail(400, '내 글은 신고할 수 없습니다.');
  const r = await env.DB.prepare('INSERT OR IGNORE INTO reports (target_type, target_id, user_id, reason, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(type, id, u.id, reason, now()).run();
  if (!r.meta.changes) fail(409, '이미 신고했습니다.');
  await env.DB.prepare(`UPDATE ${table} SET report_count = report_count + 1, hidden = CASE WHEN report_count + 1 >= ? THEN 1 ELSE hidden END WHERE id = ?`)
    .bind(HIDE_REPORTS, id).run();
  return json({ ok: true });
});

// ---------- 관리자 ----------
on('GET', '/api/admin/settings', async ({ env }) => {
  const s = await getSettings(env, true);
  const [users, posts, comments] = await env.DB.batch([
    env.DB.prepare('SELECT grade, COUNT(*) AS n FROM users WHERE pw != ? GROUP BY grade').bind('x'),
    env.DB.prepare('SELECT COUNT(*) AS n FROM posts WHERE deleted = 0'),
    env.DB.prepare('SELECT COUNT(*) AS n FROM comments WHERE deleted = 0'),
  ]);
  return json({
    settings: { ...s, school_year_now: schoolYear(s) },
    stats: { users: users.results, posts: posts.results[0].n, comments: comments.results[0].n, ai: aiProvider(env) },
  });
}, { admin: true });

on('PUT', '/api/admin/settings', async ({ req, env }) => {
  const b = await body(req);
  const list = (v, max) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[\n,]/)).map((x) => String(x).trim()).filter(Boolean))].slice(0, max);
  const upd = {};
  if ('names' in b) upd.names = JSON.stringify(list(b.names, 2000));
  if ('banned' in b) upd.banned = JSON.stringify(list(b.banned, 2000));
  if ('roster' in b) {
    const r = list(b.roster, 5000);
    const bad = r.filter((x) => !HAKBUN_RE.test(x));
    if (bad.length) fail(400, `학번 형식이 아닌 줄이 있습니다: ${bad.slice(0, 5).join(', ')}`);
    upd.roster = JSON.stringify(r);
  }
  if ('signup_code' in b) upd.signup_code = String(b.signup_code ?? '').trim().slice(0, 40);
  if ('dday_date' in b) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(b.dday_date)) fail(400, '디데이 날짜는 2027-11-18 꼴로 써 주세요.');
    upd.dday_date = b.dday_date;
  }
  if ('dday_label' in b) upd.dday_label = str(b.dday_label, 1, 30, '디데이 이름');
  if ('school_year' in b) {
    if (b.school_year && !/^\d{4}$/.test(b.school_year)) fail(400, '학년도는 네 자리 숫자입니다.');
    upd.school_year = String(b.school_year || '');
  }
  const stmts = Object.entries(upd).map(([k, v]) =>
    env.DB.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').bind(k, v));
  if (stmts.length) await env.DB.batch(stmts);
  cache.at = 0;
  return json({ ok: true });
}, { admin: true });

on('GET', '/api/admin/reports', async ({ env }) => {
  const { results } = await env.DB.prepare(
    `SELECT r.target_type AS type, r.target_id AS id, COUNT(*) AS n, GROUP_CONCAT(r.reason, ' / ') AS reasons, MAX(r.created_at) AS last,
       CASE r.target_type WHEN 'post' THEN (SELECT title || char(10) || substr(body, 1, 300) FROM posts WHERE id = r.target_id)
         ELSE (SELECT substr(body, 1, 300) FROM comments WHERE id = r.target_id) END AS excerpt,
       CASE r.target_type WHEN 'post' THEN r.target_id ELSE (SELECT post_id FROM comments WHERE id = r.target_id) END AS post_id,
       CASE r.target_type WHEN 'post' THEN (SELECT hidden FROM posts WHERE id = r.target_id)
         ELSE (SELECT hidden FROM comments WHERE id = r.target_id) END AS hidden
     FROM reports r WHERE r.resolved = 0 GROUP BY r.target_type, r.target_id ORDER BY last DESC LIMIT 200`
  ).all();
  return json({ reports: results });
}, { admin: true });

on('POST', '/api/admin/action', async ({ req, env }) => {
  const b = await body(req);
  const type = b.type === 'comment' ? 'comment' : 'post';
  const table = type === 'post' ? 'posts' : 'comments';
  const id = intParam(b.id, 0, 0, 1e12);
  const t = await env.DB.prepare(`SELECT * FROM ${table} WHERE id = ?`).bind(id).first();
  if (!t) fail(404, '대상이 없습니다.');
  const st = [];
  switch (b.action) {
    case 'hide': st.push(env.DB.prepare(`UPDATE ${table} SET hidden = 1 WHERE id = ?`).bind(id)); break;
    case 'unhide': st.push(env.DB.prepare(`UPDATE ${table} SET hidden = 0, report_count = 0 WHERE id = ?`).bind(id)); break;
    case 'delete':
      st.push(env.DB.prepare(`UPDATE ${table} SET deleted = 1 WHERE id = ?`).bind(id));
      if (type === 'comment' && !t.deleted) st.push(env.DB.prepare('UPDATE posts SET comment_count = MAX(0, comment_count - 1) WHERE id = ?').bind(t.post_id));
      break;
    case 'ban': {
      const days = intParam(b.days, 7, 1, 3650);
      st.push(env.DB.prepare('UPDATE users SET banned_until = ? WHERE id = ?').bind(now() + days * 86400, t.user_id));
      break;
    }
    case 'dismiss': break;
    default: fail(400, '모르는 조치입니다.');
  }
  st.push(env.DB.prepare('UPDATE reports SET resolved = 1 WHERE target_type = ? AND target_id = ?').bind(type, id));
  await env.DB.batch(st);
  return json({ ok: true });
}, { admin: true });

// 관리자 시험용: 글을 저장하지 않고 단어 검열 + AI 검열 결과만 본다. models로 Workers AI 모델을 바꿔 볼 수 있다.
on('POST', '/api/admin/ai-test', async ({ req, env }) => {
  const b = await body(req);
  const c = await getCensor(env);
  const pre = { body: c(String(b.body ?? '').slice(0, 2000)).text };
  // Claude 키가 있으면 Claude 하나, 없으면 무료 후보들을 나란히
  const runs = aiProvider(env) === 'workers-ai' ? WAI_CANDIDATES.map((m) => [m]) : [undefined];
  const results = await Promise.all(runs.map(async (models) => {
    const t0 = Date.now();
    const r = await aiModerate(env, pre, { models, debug: true });
    // 관리자 시험 문장만 로그에 남긴다 (실제 글은 남기지 않음)
    console.log('ai-test', JSON.stringify({ model: models?.[0] || r.model, used: r.used, verdict: r.verdict, masks: r.masks }));
    return { model: models?.[0] || r.model, out: r.fields.body, verdict: r.verdict, reason: r.reason, used: r.used, ms: Date.now() - t0 };
  }));
  return json({ pre: pre.body, results });
}, { admin: true });

// 이름 목록을 바꾼 뒤 예전 글에도 다시 적용. 원문이 없으니 이미 가린 글에 한 번 더 도는 셈이라 안전함.
on('POST', '/api/admin/recensor', async ({ req, env }) => {
  const b = await body(req);
  const table = b.table === 'comments' ? 'comments' : 'posts';
  const after = intParam(b.after, 0, 0, 1e12);
  const c = await getCensor(env);
  const cols = table === 'posts' ? 'id, title, body' : 'id, body';
  const { results } = await env.DB.prepare(`SELECT ${cols} FROM ${table} WHERE id > ? ORDER BY id LIMIT 300`).bind(after).all();
  const st = [];
  let changed = 0;
  for (const r of results) {
    const nb = c(r.body).text;
    const nt = table === 'posts' ? c(r.title).text : null;
    if (nb !== r.body || (nt !== null && nt !== r.title)) {
      changed++;
      st.push(table === 'posts'
        ? env.DB.prepare('UPDATE posts SET title = ?, body = ? WHERE id = ?').bind(nt, nb, r.id)
        : env.DB.prepare('UPDATE comments SET body = ? WHERE id = ?').bind(nb, r.id));
    }
  }
  if (st.length) await env.DB.batch(st);
  return json({ table, scanned: results.length, changed, next: results.length === 300 ? results[results.length - 1].id : null });
}, { admin: true });

// 새 학년도: 1→2, 2→3, 3→졸업(0). 학번을 그대로 아이디로 쓰던 계정은 새 1학년과 겹치지 않게 '가입연도-학번'으로 바꿈.
on('POST', '/api/admin/promote', async ({ req, env }) => {
  const b = await body(req);
  if (b.confirm !== '진급') fail(400, "확인 문구로 '진급'을 입력해 주세요.");
  const r = await env.DB.batch([
    env.DB.prepare(`UPDATE users SET login_id = join_year || '-' || login_id WHERE login_id = hakbun`),
    env.DB.prepare(`UPDATE users SET grade = CASE grade WHEN 3 THEN 0 WHEN 0 THEN 0 ELSE grade + 1 END WHERE pw != 'x'`),
  ]);
  return json({ renamed: r[0].meta.changes, promoted: r[1].meta.changes });
}, { admin: true });

on('POST', '/api/admin/reset-password', async ({ req, env }) => {
  const b = await body(req);
  const u = await env.DB.prepare('SELECT * FROM users WHERE login_id = ?').bind(String(b.id ?? '').trim()).first();
  if (!u || u.pw === 'x') fail(404, '그런 아이디가 없습니다.');
  const temp = randToken(4);
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET pw = ?, must_change = 1, fail_count = 0, lock_until = 0 WHERE id = ?').bind(await hashPw(temp, env), u.id),
    env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
  ]);
  return json({ id: u.login_id, temp });
}, { admin: true });

// ---------- 진입점 ----------
export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return serveStatic(url);
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const origin = req.headers.get('origin');
        if (origin && origin !== url.origin) fail(403, '다른 사이트에서 온 요청은 받지 않습니다.');
      }
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = url.pathname.match(r.re);
        if (!m) continue;
        const p = Object.fromEntries(r.keys.map((k, i) => [k, Number(m[i + 1])]));
        const u = await currentUser(req, env);
        if (!r.anon && !u) fail(401, '로그인이 필요합니다.');
        if (u && u.must_change && !r.anon && !r.allowMustChange) fail(403, '비밀번호를 먼저 바꿔 주세요.', { must_change: true });
        if (r.admin && !isAdmin(u)) fail(403, '관리자만 할 수 있습니다.');
        return await r.fn({ req, env, url, u, p });
      }
      fail(404, '없는 주소입니다.');
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status);
      console.error(e);
      return json({ error: '서버 오류입니다. 잠시 뒤 다시 시도해 주세요.' }, 500);
    }
  },
};
