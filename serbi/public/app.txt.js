// 세르비 프런트엔드: 빌드 없는 단일 페이지. 해시 주소(#/b/free)로 화면을 바꾼다.

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const S = { me: null, boards: [], dday: null };

// ---------- 도우미 ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}
const mount = (...kids) => app.replaceChildren(...kids.flat(Infinity).filter((k) => k != null && k !== false));
const isAdmin = () => S.me?.role === 'admin';

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = {};
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    if (data.must_change && S.me) { S.me.must_change = true; go('#/change'); }
    if (res.status === 401 && S.me) { S.me = null; paintTop(); go('#/'); }
    throw new Error(data.error || '요청을 처리하지 못했습니다.');
  }
  return data;
}

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), 2400);
}
const go = (hash) => { if (location.hash !== hash) location.hash = hash; else route(); };

const pad = (n) => String(n).padStart(2, '0');
function ago(sec) {
  const d = Date.now() / 1000 - sec;
  if (d < 60) return '방금';
  if (d < 3600) return Math.floor(d / 60) + '분 전';
  const t = new Date(sec * 1000);
  const n = new Date();
  if (t.toDateString() === n.toDateString()) return pad(t.getHours()) + ':' + pad(t.getMinutes());
  return (t.getFullYear() === n.getFullYear() ? '' : String(t.getFullYear()).slice(2) + '.') + pad(t.getMonth() + 1) + '.' + pad(t.getDate());
}
function fullTime(sec) {
  const t = new Date(sec * 1000);
  return `${t.getFullYear()}.${pad(t.getMonth() + 1)}.${pad(t.getDate())} ${pad(t.getHours())}:${pad(t.getMinutes())}`;
}
function ddayText(d) {
  if (!d?.date) return '';
  const [y, m, dd] = d.date.split('-').map(Number);
  const kst = new Date(Date.now() + 9 * 3600e3);
  const n = Math.round((Date.UTC(y, m - 1, dd) - Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate())) / 86400e3);
  return n > 0 ? 'D-' + n : n === 0 ? 'D-DAY' : 'D+' + -n;
}

// 가린 부분(김@호, 010-****-****, ***)에 색만 입힌다. 텍스트 노드로만 만든다.
const MASK_RE = /([가-힣ㄱ-ㅎ]{1,2}@+[가-힣ㄱ-ㅎ]?|010-\*{4}-\*{4}|\*{3}@\*{3}|@\*{3}|\*{2,}(?:-\*+)?)/g;
function masked(text) {
  text = String(text);
  const out = [];
  let last = 0;
  for (const m of text.matchAll(MASK_RE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(h('span', { class: 'mask', title: '자동으로 가린 부분' }, m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const boardName = (id) => ({ all: '전체', hot: '인기' }[id] || S.boards.find((b) => b.id === id)?.name || id);

// ---------- 상단 ----------
function paintTop() {
  const who = $('#who');
  const tabs = $('#tabs');
  const inside = S.me && !S.me.must_change;
  $('#search').hidden = !inside;
  tabs.hidden = !inside;
  if (!S.me) { who.replaceChildren(); tabs.replaceChildren(); return; }
  const dd = ddayText(S.dday);
  who.replaceChildren(...[
    dd ? h('span', { title: S.dday.label + ' ' + S.dday.date }, S.dday.label.replace(/^\d{4}학년도\s*/, '') + ' ', h('span', { class: 'dd' }, dd)) : null,
    h('a', { href: '#/me', title: '내 계정' }, h('span', { class: 'me idtxt' }, S.me.id + ' '), S.me.grade ? S.me.grade + '학년' : '졸업'),
    isAdmin() ? h('a', { href: '#/admin' }, '관리') : null,
    h('button', { type: 'button', onclick: logout }, '로그아웃'),
  ].filter(Boolean));
  if (!inside) { tabs.replaceChildren(); return; }
  const cur = location.hash || '#/';
  const tab = (href, label, lock) => h('a', {
    href, class: lock ? 'lock' : null,
    'aria-current': cur === href || cur.startsWith(href + '?') || (href !== '#/' && cur.startsWith(href.replace('#/b/', '#/write/'))) ? 'page' : null,
    title: lock ? '다른 학년 게시판' : null,
  }, label);
  const B = (id) => S.boards.find((b) => b.id === id);
  const sep = () => h('span', { class: 'sep' });
  tabs.replaceChildren(
    tab('#/', '홈'), tab('#/b/hot', '인기'), tab('#/b/all', '전체'), sep(),
    ...['notice', 'free'].map((id) => tab('#/b/' + id, B(id).name)), sep(),
    ...['g1', 'g2', 'g3'].map((id) => tab('#/b/' + id, B(id).name, !B(id).read)), sep(),
    ...['susi', 'jungsi', 'naesin', 'qna', 'career'].map((id) => tab('#/b/' + id, B(id).name)),
  );
}

async function logout() {
  await api('/logout', { method: 'POST' }).catch(() => {});
  S.me = null;
  paintTop();
  go('#/');
}

$('#search').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = e.target.q.value.trim();
  const m = location.hash.match(/^#\/b\/(\w+)/);
  go(`#/b/${m ? m[1] : 'all'}?q=${encodeURIComponent(q)}`);
});

// ---------- 라우터 ----------
async function route() {
  const [path, qs] = (location.hash.slice(1) || '/').split('?');
  const q = new URLSearchParams(qs || '');
  const seg = path.split('/').filter(Boolean);
  paintTop();
  window.scrollTo(0, 0);
  if (seg[0] === 'rules') return viewRules();
  if (!S.me) return viewGate(seg[0] === 'signup' ? 'signup' : 'login');
  if (S.me.must_change) return viewChange();
  try {
    switch (seg[0]) {
      case undefined: return await viewHome();
      case 'b': return await viewBoard(seg[1], Number(q.get('page') || 1), q.get('q') || '');
      case 'p': return await viewPost(Number(seg[1]));
      case 'write': return viewWrite({ board: seg[1] });
      case 'edit': return await viewEdit(Number(seg[1]));
      case 'me': return viewMe();
      case 'admin': return await viewAdmin();
      case 'login': case 'signup': case 'change': return go('#/');
      default: return mount(h('p', { class: 'muted' }, '없는 페이지입니다.'));
    }
  } catch (e) {
    mount(h('div', { class: 'sec' }, h('div', { class: 'sec-b' }, h('p', { style: 'margin:0 0 12px' }, e.message), h('a', { href: '#/', class: 'btn' }, '홈으로'))));
  }
}
window.addEventListener('hashchange', route);

// ---------- 로그인·가입 ----------
function viewGate(tab) {
  const err = h('p', { class: 'err' });
  const form = h('form', { novalidate: true });
  const tabs = h('div', { class: 'seg', role: 'tablist' });
  const render = (t) => {
    tab = t;
    err.textContent = '';
    tabs.replaceChildren(
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === 'login'), onclick: () => { history.replaceState(null, '', '#/'); render('login'); } }, '로그인'),
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === 'signup'), onclick: () => { history.replaceState(null, '', '#/signup'); render('signup'); } }, '가입'));
    if (t === 'login') {
      form.replaceChildren(
        h('div', { class: 'field' }, h('label', { for: 'lid' }, '아이디'),
          h('input', { class: 'input', id: 'lid', name: 'id', autocomplete: 'username', required: true })),
        h('div', { class: 'field' }, h('label', { for: 'lpw' }, '비밀번호'),
          h('input', { class: 'input', id: 'lpw', name: 'pw', type: 'password', autocomplete: 'current-password', required: true })),
        err,
        h('button', { class: 'btn primary', type: 'submit' }, '로그인'));
    } else {
      form.replaceChildren(
        h('div', { class: 'field' }, h('label', { for: 'shb' }, '학번'),
          h('input', { class: 'input', id: 'shb', name: 'hakbun', inputmode: 'numeric', maxlength: '5', placeholder: '10315', required: true }),
          h('span', { class: 'hint' }, '학년 1자리, 반 2자리, 번호 2자리')),
        h('div', { class: 'field' }, h('label', { for: 'scode' }, '가입 코드'),
          h('input', { class: 'input', id: 'scode', name: 'code', autocomplete: 'off' }),
          h('span', { class: 'hint' }, '반 공지로 받은 코드')),
        h('div', { class: 'field' }, h('label', { for: 'sid' }, '아이디'),
          h('input', { class: 'input', id: 'sid', name: 'id', autocomplete: 'username', maxlength: '20' }),
          h('span', { class: 'hint' }, '영문·숫자 4~20자. 로그인할 때만 쓰고 글에는 안 나옵니다.')),
        h('div', { class: 'field' }, h('label', { for: 'spw' }, '비밀번호'),
          h('input', { class: 'input', id: 'spw', name: 'pw', type: 'password', autocomplete: 'new-password' }),
          h('span', { class: 'hint' }, '8자 이상, 숫자만으로는 안 됨')),
        h('div', { class: 'field' }, h('label', { for: 'spw2' }, '비밀번호 확인'),
          h('input', { class: 'input', id: 'spw2', name: 'pw2', type: 'password', autocomplete: 'new-password' })),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'agree' }),
          h('span', {}, h('a', { href: '#/rules', target: '_blank' }, '이용 규칙'), '에 동의하고, 본인 학번으로 가입합니다.')),
        err,
        h('button', { class: 'btn primary', type: 'submit' }, '가입'));
    }
    setTimeout(() => form.querySelector('input')?.focus(), 0);
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    err.textContent = '';
    if (tab === 'signup' && f.pw.value !== f.pw2.value) { err.textContent = '비밀번호가 서로 다릅니다.'; btn.disabled = false; return; }
    try {
      const r = tab === 'login'
        ? await api('/login', { method: 'POST', body: { id: f.id.value, pw: f.pw.value } })
        : await api('/signup', { method: 'POST', body: { hakbun: f.hakbun.value, code: f.code.value, id: f.id.value, pw: f.pw.value, agree: f.agree.checked } });
      await boot();
      go(r.me.must_change ? '#/change' : '#/');
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  });
  render(tab);
  mount(h('section', { class: 'gate' },
    h('h1', { style: 'margin-bottom:22px' }, '세종고 학생 익명 게시판'),
    tabs, form,
    h('ul', { class: 'gate-note' },
      h('li', {}, '학번은 학년 게시판 권한과 중복 가입 확인에만 쓰고, 어디에도 표시되지 않습니다.'),
      h('li', {}, '글쓴이는 글마다 바뀌는 무작위 아이디(예: 7enw8ijw)로만 보입니다.'),
      h('li', {}, '글에 쓴 이름, 전화번호, 학번은 저장 전에 가려집니다. (김수호 → 김@호)'),
      h('li', {}, '비밀번호를 잊었으면 운영진에게 문의하세요. ', h('a', { href: '#/rules' }, '이용 규칙')))));
}

function viewChange() {
  const err = h('p', { class: 'err' });
  const form = h('form', { class: 'gate', novalidate: true },
    h('h1', {}, '비밀번호 변경'),
    h('p', { class: 'gate-sub', style: 'margin-bottom:18px' }, '임시 비밀번호로 로그인했습니다. 새 비밀번호를 정해야 이용할 수 있습니다.'),
    h('div', { class: 'field' }, h('label', { for: 'cc' }, '임시 비밀번호'),
      h('input', { class: 'input', id: 'cc', name: 'current', type: 'password', autocomplete: 'current-password' })),
    h('div', { class: 'field' }, h('label', { for: 'cn' }, '새 비밀번호'),
      h('input', { class: 'input', id: 'cn', name: 'next', type: 'password', autocomplete: 'new-password' }),
      h('span', { class: 'hint' }, '8자 이상, 숫자만으로는 안 됨')),
    h('div', { class: 'field' }, h('label', { for: 'cn2' }, '새 비밀번호 확인'),
      h('input', { class: 'input', id: 'cn2', name: 'next2', type: 'password', autocomplete: 'new-password' })),
    err,
    h('button', { class: 'btn primary', type: 'submit' }, '변경'),
    h('ul', { class: 'gate-note' },
      h('li', {}, h('button', { type: 'button', class: 'btn link', style: 'padding:0', onclick: logout }, '로그아웃'))));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    err.textContent = '';
    if (f.next.value !== f.next2.value) { err.textContent = '새 비밀번호가 서로 다릅니다.'; return; }
    try {
      await api('/account/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } });
      await boot();
      toast('비밀번호를 바꿨습니다.');
      go('#/');
    } catch (x) { err.textContent = x.message; }
  });
  mount(form);
  $('#cc').focus();
}

// ---------- 홈 ----------
function rows(list, { rank, board, empty = '글이 없습니다.' } = {}) {
  if (!list.length) return h('ul', { class: 'rows' }, h('li', { class: 'empty' }, empty));
  return h('ul', { class: 'rows' }, list.map((r, i) => h('li', {},
    h('a', { href: '#/p/' + r.id },
      rank ? h('span', { class: 'r num' }, i + 1) : null,
      board ? h('span', { class: 'k' }, boardName(r.board)) : null,
      h('span', { class: 't' }, r.title, r.comments ? h('span', { class: 'cc' }, r.comments) : null),
      h('span', { class: 'd num' }, ago(r.created_at))))));
}
const sec = (title, href, body, tag = 'h2') => h('section', { class: 'sec' },
  h('div', { class: 'sec-h' }, h(tag, {}, title), href ? h('a', { class: 'more', href }, '더보기') : null), body);

async function viewHome() {
  const d = await api('/home');
  S.dday = d.dday;
  const notice = d.latest.notice || [];
  const latest = Object.entries(d.latest)
    .filter(([id]) => id !== 'notice')
    .flatMap(([, l]) => l)
    .sort((a, b) => b.id - a.id)
    .slice(0, 15);
  const g = 'g' + S.me.grade;
  const myGrade = S.boards.find((b) => b.id === g);
  mount(
    notice.length ? h('div', { class: 'notice', style: 'margin-bottom:22px' }, h('b', {}, '공지'), h('a', { href: '#/p/' + notice[0].id }, notice[0].title)) : null,
    h('div', { class: 'home' },
      h('div', { class: 'home-main' },
        sec('인기글', '#/b/hot', rows(d.hot, { rank: true, board: true, empty: '추천 5개 이상 받은 글이 여기 올라옵니다.' })),
        sec('최신글', '#/b/all', rows(latest, { board: true }))),
      h('aside', { class: 'home-side' },
        h('div', { class: 'mebox' },
          h('div', { class: 'id' }, S.me.id),
          h('div', { class: 'small muted' }, (S.me.grade ? S.me.grade + '학년' : '졸업') + (S.dday ? ` · ${S.dday.label} ${ddayText(S.dday)}` : '')),
          h('div', { class: 'row' }, h('a', { class: 'btn primary', href: '#/write/' + (myGrade ? g : 'free') }, '글쓰기'), h('a', { class: 'btn', href: '#/me' }, '내 계정'))),
        myGrade ? sec(myGrade.name, '#/b/' + g, rows((d.latest[g] || []).slice(0, 5)), 'h3') : null,
        sec('수시', '#/b/susi', rows((d.latest.susi || []).slice(0, 5)), 'h3'),
        sec('정시', '#/b/jungsi', rows((d.latest.jungsi || []).slice(0, 5)), 'h3'))));
}

// ---------- 목록 ----------
async function viewBoard(id, page, q) {
  const d = await api(`/posts?board=${encodeURIComponent(id)}&page=${page}&q=${encodeURIComponent(q)}`);
  const b = S.boards.find((x) => x.id === id);
  $('#search').q.value = q;
  const multi = id === 'all' || id === 'hot';
  const desc = { all: '읽을 수 있는 모든 게시판', hot: '추천 5개 이상' }[id] || b?.desc;
  const base = `#/b/${id}?${q ? 'q=' + encodeURIComponent(q) + '&' : ''}page=`;
  const pages = [];
  const from = Math.max(1, page - 4), to = Math.min(d.pages, from + 9);
  if (from > 1) pages.push(h('a', { href: base + (from - 1) }, '이전'));
  for (let i = from; i <= to; i++) pages.push(h('a', { href: base + i, 'aria-current': i === page ? 'page' : null }, i));
  if (to < d.pages) pages.push(h('a', { href: base + (to + 1) }, '다음'));

  mount(
    h('div', { class: 'board-head' },
      h('h1', {}, boardName(id)),
      h('p', {}, q ? `"${q}" 검색 결과 ${d.total}건 · ` : '', q ? h('a', { href: '#/b/' + id }, '검색 해제') : desc),
      (b ? b.write : true) ? h('a', { class: 'btn primary', href: '#/write/' + (b ? id : 'free') }, '글쓰기') : null),
    h('ul', { class: 'tbl' },
      h('li', { class: 'th', 'aria-hidden': 'true' }, h('span', {}, multi ? '게시판' : '번호'), h('span', { style: 'text-align:left' }, '제목'), h('span', { style: 'text-align:left' }, '글쓴이'), h('span', {}, '날짜'), h('span', {}, '조회'), h('span', {}, '추천')),
      d.posts.length ? d.posts.map((r) => h('li', { class: r.hidden ? 'hid' : null },
        h('a', { href: '#/p/' + r.id },
          h('span', { class: 'no' + (multi ? ' b' : '') + ' num' }, multi ? boardName(r.board) : r.id),
          h('span', { class: 't' },
            r.hot && id !== 'hot' ? h('span', { class: 'lbl hot' }, '인기') : null,
            r.title, r.comments ? h('span', { class: 'cc' }, r.comments) : null),
          h('span', { class: 'tid' }, r.author),
          h('span', { class: 'c num' }, ago(r.created_at)),
          h('span', { class: 'c num' }, r.views),
          h('span', { class: 'c num' + (r.likes ? ' up' : '') }, r.likes),
          h('span', { class: 'm' }, h('span', { class: 'tid' }, r.author), multi ? h('span', {}, boardName(r.board)) : null, h('span', {}, ago(r.created_at)), h('span', {}, '조회 ' + r.views), h('span', {}, '추천 ' + r.likes)))))
        : h('li', { class: 'empty' }, q ? '검색 결과가 없습니다.' : '아직 글이 없습니다.')),
    d.pages > 1 ? h('nav', { class: 'pager', 'aria-label': '페이지' }, pages) : null);
}

// ---------- 글 ----------
async function viewPost(id) {
  const { post: p, comments } = await api('/posts/' + id);
  let replyTo = null;
  const err = h('p', { class: 'err' });
  const ta = h('textarea', { class: 'input short', maxlength: '2000', 'aria-label': '댓글', placeholder: '댓글' });
  const toLine = h('div', { class: 'to', hidden: true });
  const setReply = (c) => {
    replyTo = c;
    toLine.hidden = !c;
    toLine.replaceChildren(...(c ? [c.label + '에게 답글 ', h('button', { type: 'button', class: 'btn link', onclick: () => setReply(null) }, '취소')] : []));
    if (c) ta.focus();
  };

  const like = h('button', { class: 'like', type: 'button', 'aria-pressed': String(p.liked), disabled: p.mine, title: p.mine ? '내 글은 추천할 수 없습니다' : null },
    '추천', h('b', { class: 'num' }, p.likes));
  like.addEventListener('click', async () => {
    try {
      const r = await api(`/posts/${id}/like`, { method: 'POST' });
      like.setAttribute('aria-pressed', String(r.liked));
      like.querySelector('b').textContent = r.likes;
    } catch (x) { toast(x.message); }
  });

  const report = async (type, tid) => {
    const reason = prompt('신고 사유 (예: 실명 언급, 비방, 광고)');
    if (!reason) return;
    try { await api('/report', { method: 'POST', body: { type, id: tid, reason } }); toast('신고했습니다.'); }
    catch (x) { toast(x.message); }
  };

  const tops = comments.filter((c) => !c.parent_id);
  const kids = (pid) => comments.filter((c) => c.parent_id === pid);
  const cmtEl = (c, reply) => h('div', { class: 'cmt' + (reply ? ' reply' : '') + (c.gone ? ' gone' : '') },
    h('div', { class: 'h' },
      h('span', { class: 'n tid' + (c.op ? ' op' : '') }, c.label),
      c.op ? h('span', { class: 'opb' }, '글쓴이') : null,
      c.mine ? h('span', { class: 'muted' }, '나') : null,
      h('span', { class: 'd num', title: fullTime(c.created_at) }, ago(c.created_at)),
      c.hidden && isAdmin() ? h('span', { class: 'lbl hot' }, '가려짐') : null,
      c.gone ? null : h('span', { class: 'acts' },
        !reply ? h('button', { type: 'button', class: 'btn link', onclick: () => setReply(c) }, '답글') : null,
        c.mine || isAdmin()
          ? h('button', { type: 'button', class: 'btn link', onclick: async () => {
            if (!confirm('댓글을 삭제할까요?')) return;
            try { await api('/comments/' + c.id, { method: 'DELETE' }); route(); } catch (x) { toast(x.message); }
          } }, '삭제')
          : h('button', { type: 'button', class: 'btn link', onclick: () => report('comment', c.id) }, '신고'))),
    h('div', { class: 'b' }, c.gone ? c.body : masked(c.body)));

  const form = h('form', { class: 'cmt-form' }, toLine, ta, h('button', { class: 'btn primary', type: 'submit' }, '등록'), err);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = '검사 중';
    try {
      const r = await api(`/posts/${id}/comments`, { method: 'POST', body: { body: ta.value, parent_id: replyTo?.id } });
      if (r.hits) toast(`${r.hits}곳을 가리고 등록했습니다.`);
      await route();
      window.scrollTo(0, document.body.scrollHeight);
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = '등록'; }
  });

  const live = comments.filter((c) => !c.gone).length;
  mount(
    h('article', { class: 'post' },
      h('header', { class: 'post-h' },
        h('a', { class: 'bd', href: '#/b/' + p.board }, boardName(p.board)),
        h('h1', {}, p.hot ? h('span', { class: 'lbl hot' }, '인기') : null, masked(p.title)),
        h('div', { class: 'meta' },
          h('span', { class: 'au' }, h('span', { class: 'tid' }, p.author), p.mine ? ' (나)' : ''),
          h('span', { class: 'num' }, fullTime(p.created_at)),
          p.edited_at ? h('span', {}, '수정됨') : null,
          h('span', {}, '조회 ', h('span', { class: 'num' }, p.views)),
          h('span', {}, '댓글 ', h('span', { class: 'num' }, live)),
          p.hidden && isAdmin() ? h('span', { class: 'lbl hot' }, '신고로 가려짐') : null)),
      h('div', { class: 'body' }, masked(p.body)),
      h('div', { class: 'like-row' }, like),
      h('div', { class: 'post-foot' },
        h('a', { class: 'btn', href: '#/b/' + p.board }, '목록'),
        h('span', { class: 'spacer' }),
        p.mine ? h('a', { class: 'btn link', href: '#/edit/' + p.id }, '수정') : null,
        p.mine || isAdmin() ? h('button', { class: 'btn link', type: 'button', onclick: async () => {
          if (!confirm('글을 삭제할까요?')) return;
          try { await api('/posts/' + p.id, { method: 'DELETE' }); toast('삭제했습니다.'); go('#/b/' + p.board); } catch (x) { toast(x.message); }
        } }, '삭제') : null,
        !p.mine ? h('button', { class: 'btn link', type: 'button', onclick: () => report('post', p.id) }, '신고') : null)),
    h('section', { class: 'sec comments' },
      h('div', { class: 'sec-h' }, h('h3', {}, '댓글 ', h('span', { class: 'cc' }, live || ''))),
      tops.map((c) => [cmtEl(c, false), kids(c.id).map((k) => cmtEl(k, true))]),
      form));
}

// ---------- 글쓰기 ----------
function viewWrite({ board, post }) {
  const writable = S.boards.filter((b) => b.write);
  if (!post && !writable.some((b) => b.id === board)) board = 'free';
  const err = h('p', { class: 'err' });
  const prev = h('section', { class: 'sec', hidden: true, style: 'margin-top:28px' });
  const sel = h('select', { class: 'input', name: 'board', disabled: !!post, 'aria-label': '게시판', style: 'max-width:200px' },
    writable.map((b) => h('option', { value: b.id, selected: b.id === (post?.board || board) }, b.name)));
  const title = h('input', { class: 'input', name: 'title', maxlength: '80', placeholder: '제목', value: post?.title || '', 'aria-label': '제목' });
  const body = h('textarea', { class: 'input', name: 'body', maxlength: '10000', 'aria-label': '내용' });
  body.value = post?.body || '';
  const form = h('form', {},
    h('div', { class: 'field' }, sel),
    h('div', { class: 'field' }, title),
    h('div', { class: 'field' }, body, h('span', { class: 'hint' }, '이름, 전화번호, 학번, SNS 아이디는 저장할 때 가려집니다.')),
    err,
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        try {
          const r = await api('/preview', { method: 'POST', body: { title: title.value, body: body.value } });
          prev.hidden = false;
          prev.replaceChildren(
            h('div', { class: 'sec-h' }, h('h3', {}, '미리보기'), h('span', { class: 'small muted' }, (r.hits ? `${r.hits}곳 가림` : '가린 곳 없음') + (r.ai ? ' · AI 검사함' : ''))),
            r.verdict === 'block' ? h('p', { class: 'note', style: 'color:var(--danger);margin:12px 0 0' }, '이대로는 올릴 수 없습니다. ' + (r.reason || '')) : null,
            r.verdict === 'review' ? h('p', { class: 'note', style: 'margin:12px 0 0' }, '올라가지만 운영진이 확인합니다. ' + (r.reason || '')) : null,
            h('div', { class: 'sec-b' },
              h('div', { style: 'font-weight:700;margin-bottom:8px' }, masked(r.title)),
              h('div', { style: 'white-space:pre-wrap;line-height:1.8' }, masked(r.body))));
        } catch (x) { err.textContent = x.message; }
      } }, '미리보기'),
      h('span', { class: 'spacer' }),
      h('a', { class: 'btn', href: post ? '#/p/' + post.id : '#/b/' + board }, '취소'),
      h('button', { class: 'btn primary', type: 'submit' }, post ? '수정' : '등록')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const btn = form.querySelector('button[type=submit]');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = '검사 중…';
    try {
      const r = post
        ? await api('/posts/' + post.id, { method: 'PATCH', body: { title: title.value, body: body.value } })
        : await api('/posts', { method: 'POST', body: { board: sel.value, title: title.value, body: body.value } });
      if (r.hits) toast(`${r.hits}곳을 가리고 등록했습니다.`);
      go('#/p/' + r.id);
    } catch (x) { err.textContent = x.message; btn.disabled = false; btn.textContent = label; }
  });
  mount(h('div', { class: 'board-head' }, h('h1', {}, post ? '글 수정' : '글쓰기')), form, prev);
  title.focus();
}
async function viewEdit(id) {
  const { post } = await api('/posts/' + id);
  if (!post.mine) throw new Error('내 글만 수정할 수 있습니다.');
  viewWrite({ post });
}

// ---------- 내 계정 ----------
function viewMe() {
  const formSec = (title, desc, fields, submit, onSubmit, danger) => {
    const err = h('p', { class: 'err' });
    const f = h('form', { class: 'sec-b' }, desc ? h('p', { class: 'small muted', style: 'margin:0 0 12px' }, desc) : null,
      fields, err, h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), type: 'submit' }, submit));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      try { await onSubmit(f.elements); f.reset(); } catch (x) { err.textContent = x.message; }
    });
    return h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', {}, title)), f);
  };
  const inp = (name, label, type = 'text', extra = {}) => h('div', { class: 'field' }, h('label', {}, label), h('input', { class: 'input', name, type, ...extra }));

  mount(h('div', { class: 'narrow' },
    h('div', { class: 'board-head' }, h('h1', {}, '내 계정'), h('p', {}, `${S.me.id} · ${S.me.grade ? S.me.grade + '학년' : '졸업'}`)),
    S.me.default_id ? h('p', { class: 'note' }, '아직 학번을 아이디로 쓰고 있습니다. 학번은 다른 학생도 알 수 있으니 바꾸는 편이 안전합니다.') : null,
    formSec('아이디 변경', '영문, 숫자, 밑줄 4~20자. 글에는 아이디가 표시되지 않습니다.',
      [inp('id', '새 아이디', 'text', { autocomplete: 'username', maxlength: '20' }), inp('pw', '비밀번호', 'password', { autocomplete: 'current-password' })],
      '변경', async (f) => {
        const r = await api('/account/id', { method: 'POST', body: { id: f.id.value, pw: f.pw.value } });
        S.me = r.me; toast('아이디를 ' + r.me.id + '(으)로 바꿨습니다.'); viewMe(); paintTop();
      }),
    formSec('비밀번호 변경', '바꾸면 다른 기기에서는 로그아웃됩니다.',
      [inp('current', '지금 비밀번호', 'password', { autocomplete: 'current-password' }), inp('next', '새 비밀번호', 'password', { autocomplete: 'new-password' }),
        inp('next2', '새 비밀번호 확인', 'password', { autocomplete: 'new-password' })],
      '변경', async (f) => {
        if (f.next.value !== f.next2.value) throw new Error('새 비밀번호가 서로 다릅니다.');
        await api('/account/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } });
        toast('비밀번호를 바꿨습니다.');
      }),
    h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', {}, '화면')),
      h('div', { class: 'sec-b row' }, ['auto', 'light', 'dark'].map((t) =>
        h('button', { type: 'button', class: 'btn' + (getTheme() === t ? ' primary' : ''), onclick: () => setTheme(t) }, { auto: '기기 설정', light: '밝게', dark: '어둡게' }[t])))),
    formSec('탈퇴', '계정은 없어지고, 이미 쓴 익명 글과 댓글은 남습니다. 지울 글이 있으면 먼저 지우세요.',
      [inp('pw', '비밀번호', 'password', { autocomplete: 'current-password' })],
      '탈퇴', async (f) => {
        if (!confirm('탈퇴하면 되돌릴 수 없습니다. 계속할까요?')) return;
        await api('/account/delete', { method: 'POST', body: { pw: f.pw.value } });
        S.me = null; toast('탈퇴했습니다.'); go('#/');
      }, true)));
}

function getTheme() { try { return localStorage.getItem('serbi.theme') || 'auto'; } catch { return 'auto'; } }
function setTheme(t) {
  try { localStorage.setItem('serbi.theme', t); } catch {}
  if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  if (location.hash === '#/me') viewMe();
}
setTheme(getTheme());

// ---------- 관리 ----------
async function viewAdmin() {
  const [{ settings: s, stats }, { reports }] = await Promise.all([api('/admin/settings'), api('/admin/reports')]);
  const ta = (name, label, value, hint) => h('div', { class: 'field' }, h('label', {}, label),
    h('textarea', { class: 'input short', name, style: 'min-height:110px' }, value), hint ? h('span', { class: 'hint' }, hint) : null);
  const inp = (name, label, value, hint) => h('div', { class: 'field' }, h('label', {}, label),
    h('input', { class: 'input', name, value: value ?? '' }), hint ? h('span', { class: 'hint' }, hint) : null);
  const box = (title, ...body) => h('section', { class: 'sec' }, h('div', { class: 'sec-h' }, h('h3', {}, title)), h('div', { class: 'sec-b' }, body));

  const sf = h('form', {},
    ta('names', '가릴 이름 (한 줄에 하나)', s.names.join('\n'), '김수호 → 김@호. 띄어 쓴 것, 초성(ㄱㅅㅎ), "수호쌤"도 가립니다. 목록에 없어도 "OOO 선생님", "OOO쌤" 꼴은 가립니다.'),
    ta('banned', '금지어 (한 줄에 하나)', s.banned.join('\n'), '*** 로 바뀝니다.'),
    inp('signup_code', '가입 코드', s.signup_code, '비워 두면 학번 형식만 맞으면 누구나 가입할 수 있습니다.'),
    ta('roster', '가입 가능 학번 (선택)', s.roster.join('\n'), '채우면 이 학번만 가입됩니다.'),
    h('div', { class: 'row', style: 'align-items:flex-start' },
      h('div', { style: 'flex:1;min-width:180px' }, inp('dday_label', '디데이 이름', s.dday_label)),
      h('div', { style: 'flex:1;min-width:180px' }, inp('dday_date', '디데이 날짜', s.dday_date, 'YYYY-MM-DD'))),
    inp('school_year', '학년도', s.school_year, `비우면 자동 (지금 ${s.school_year_now})`),
    h('button', { class: 'btn primary', type: 'submit' }, '저장'));
  sf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = sf.elements;
    try {
      await api('/admin/settings', { method: 'PUT', body: {
        names: f.names.value, banned: f.banned.value, roster: f.roster.value, signup_code: f.signup_code.value,
        dday_label: f.dday_label.value, dday_date: f.dday_date.value, school_year: f.school_year.value } });
      toast('저장했습니다. 새 글부터 적용됩니다.');
    } catch (x) { toast(x.message); }
  });

  const act = async (r, action) => {
    let days;
    if (action === 'ban') { days = prompt('정지 일수', '7'); if (!days) return; }
    try { await api('/admin/action', { method: 'POST', body: { type: r.type, id: r.id, action, days } }); toast('처리했습니다.'); viewAdmin(); }
    catch (x) { toast(x.message); }
  };

  const recensor = async (btn) => {
    btn.disabled = true;
    let total = 0;
    for (const table of ['posts', 'comments']) {
      let after = 0;
      while (after !== null) {
        const r = await api('/admin/recensor', { method: 'POST', body: { table, after } });
        total += r.changed; after = r.next;
        btn.textContent = `적용 중 (${total})`;
      }
    }
    btn.disabled = false; btn.textContent = '다시 적용';
    toast(`${total}건을 다시 가렸습니다.`);
  };

  const reset = h('form', { class: 'row' }, h('input', { class: 'input', name: 'id', placeholder: '아이디', style: 'flex:1;min-width:160px' }), h('button', { class: 'btn', type: 'submit' }, '초기화'));
  reset.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const r = await api('/admin/reset-password', { method: 'POST', body: { id: reset.elements.id.value } }); alert(`${r.id} 임시 비밀번호: ${r.temp}`); reset.reset(); }
    catch (x) { toast(x.message); }
  });

  const users = stats.users.reduce((a, r) => a + r.n, 0);
  mount(h('div', { class: 'admin' },
    h('div', { class: 'board-head' }, h('h1', {}, '관리'), h('p', {}, '여기서도 글쓴이는 보이지 않습니다.')),
    h('div', { class: 'stat', style: 'border-top:2px solid var(--rule);border-bottom:1px solid var(--line)' },
      h('div', {}, h('b', { class: 'num' }, users), h('span', {}, '가입자')),
      ...[1, 2, 3, 0].map((g) => h('div', {}, h('b', { class: 'num' }, stats.users.find((r) => r.grade === g)?.n || 0), h('span', {}, g ? g + '학년' : '졸업'))),
      h('div', {}, h('b', { class: 'num' }, stats.posts), h('span', {}, '글')),
      h('div', {}, h('b', { class: 'num' }, stats.comments), h('span', {}, '댓글')),
      h('div', {}, h('b', { style: stats.ai ? 'color:var(--accent)' : 'color:var(--muted)' }, ({ claude: 'Claude', 'workers-ai': '무료 AI' })[stats.ai] || '꺼짐'), h('span', {}, 'AI 검열'))),
    h('section', { class: 'sec' },
      h('div', { class: 'sec-h' }, h('h3', {}, '신고 ', h('span', { class: 'cc' }, reports.length || ''))),
      reports.length ? reports.map((r) => h('div', { class: 'report' },
        h('div', { class: 'row small' }, h('b', {}, (r.type === 'post' ? '글' : '댓글') + ` · 신고 ${r.n}건`),
          r.hidden ? h('span', { class: 'lbl hot' }, '가려짐') : null, h('span', { class: 'muted' }, ago(r.last)),
          h('span', { class: 'spacer' }), h('a', { href: '#/p/' + r.post_id }, '원문')),
        h('div', { class: 'small muted' }, '사유: ' + r.reasons),
        h('pre', {}, r.excerpt || '(내용 없음)'),
        h('div', { class: 'row' },
          h('button', { class: 'btn', type: 'button', onclick: () => act(r, r.hidden ? 'unhide' : 'hide') }, r.hidden ? '다시 보이기' : '가리기'),
          h('button', { class: 'btn danger', type: 'button', onclick: () => act(r, 'delete') }, '삭제'),
          h('button', { class: 'btn danger', type: 'button', onclick: () => act(r, 'ban') }, '작성자 정지'),
          h('button', { class: 'btn link', type: 'button', onclick: () => act(r, 'dismiss') }, '문제없음'))))
        : h('p', { class: 'muted', style: 'margin:14px 0' }, '처리할 신고가 없습니다.')),
    (() => {
      const ta2 = h('textarea', { class: 'input short', placeholder: '시험할 문장 (저장되지 않음)', maxlength: '2000' });
      const out = h('div', { class: 'small', style: 'margin-top:10px;white-space:pre-wrap' });
      const btn = h('button', { class: 'btn', type: 'button', onclick: async () => {
        btn.disabled = true; btn.textContent = '검사 중…'; out.textContent = '';
        try {
          const r = await api('/admin/ai-test', { method: 'POST', body: { body: ta2.value } });
          out.replaceChildren(
            h('div', { style: 'margin-bottom:8px' }, h('b', {}, '단어 검열만: '), masked(r.pre)),
            ...r.results.map((x) => h('div', { style: 'border-top:1px solid var(--line);padding:8px 0' },
              h('div', { class: 'muted' }, (x.model || '').replace('@cf/', ''), x.used ? ` · ${({ ok: '통과', review: '검토 필요', block: '차단' })[x.verdict]}${x.reason ? ' · ' + x.reason : ''} · ${x.ms}ms` : ` · 응답 없음 (${x.ms}ms)`),
              h('div', {}, masked(x.out)))));
        } catch (x) { out.textContent = x.message; }
        btn.disabled = false; btn.textContent = '시험';
      } }, '시험');
      return box('AI 검열 시험', h('p', { class: 'small muted', style: 'margin:0 0 10px' }, '문장을 넣으면 실제 글쓰기와 같은 검열을 거친 결과를 보여 줍니다. 글은 저장되지 않습니다.'), ta2, h('div', { class: 'row', style: 'margin-top:8px' }, btn), out);
    })(),
    box('검열·가입 설정', sf),
    box('예전 글에 다시 적용', h('p', { class: 'small muted', style: 'margin:0 0 10px' }, '이름 목록을 바꾼 뒤 이미 올라온 글과 댓글에도 적용합니다.'),
      h('button', { class: 'btn', type: 'button', onclick: (e) => recensor(e.currentTarget) }, '다시 적용')),
    box('비밀번호 초기화', h('p', { class: 'small muted', style: 'margin:0 0 10px' }, '본인 확인 후에만. 임시 비밀번호가 나오고, 로그인하면 바로 바꾸게 됩니다.'), reset),
    box('새 학년도 진급',
      h('p', { class: 'small muted', style: 'margin:0 0 10px' }, '3월에 한 번. 1→2, 2→3, 3학년→졸업. 학번을 그대로 아이디로 쓰던 계정은 "가입연도-학번"(예: 2026-10315)으로 바뀝니다.'),
      h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        const c = prompt("확인하려면 '진급'을 입력하세요.");
        if (c !== '진급') return;
        try { const r = await api('/admin/promote', { method: 'POST', body: { confirm: c } }); toast(`${r.promoted}명 진급, 아이디 ${r.renamed}개 변경`); viewAdmin(); }
        catch (x) { toast(x.message); }
      } }, '진급 실행'))));
}

// ---------- 규칙 ----------
function viewRules() {
  mount(h('article', { class: 'narrow rules' },
    h('div', { class: 'board-head' }, h('h1', {}, '이용 규칙')),
    h('div', { class: 'sec' }, h('div', { class: 'sec-b' }, h('ol', {},
      h('li', {}, '세종고 학생만 가입합니다. 다른 사람 학번으로 가입하면 정지됩니다.'),
      h('li', {}, '다른 학생에게는 아이디와 학번이 보이지 않습니다. 협박이나 범죄처럼 심각한 경우 운영진이 계정을 정지할 수 있습니다.'),
      h('li', {}, '선생님과 학생의 실명, 연락처, 학번, SNS 아이디를 올리지 않습니다. 자동으로 가려지더라도 누군지 알아볼 수 있게 돌려 쓰는 것도 금지입니다.'),
      h('li', {}, '특정인을 비방하거나 조롱하지 않습니다. 익명이어도 명예훼손과 모욕은 법적 책임이 따릅니다.'),
      h('li', {}, '시험지·답안 유출, 부정행위 모의는 금지입니다.'),
      h('li', {}, '광고, 도배, 음란물, 혐오 표현은 삭제하고 정지합니다.'),
      h('li', {}, '신고가 5건 쌓인 글은 자동으로 가려지고 운영진이 확인합니다.'),
      h('li', {}, '학년 게시판은 해당 학년만 읽고 쓸 수 있습니다. 학년은 매년 3월에 올라갑니다.')))),
    h('p', {}, h('a', { class: 'btn', href: '#/' }, '돌아가기'))));
}

// ---------- 시작 ----------
async function boot() {
  try {
    const r = await api('/me');
    S.me = r.me;
    S.boards = r.boards;
    S.dday = r.dday || null;
  } catch { S.me = null; }
}
boot().then(route);
