// 세르비 프런트엔드 — 빌드 없는 단일 페이지. 해시 주소(#/b/free)로 화면을 바꾼다.

const $ = (s, r = document) => r.querySelector(s);
const app = $('#app');
const S = { me: null, boards: [], dday: null };

// ---------- 작은 도우미 ----------
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'html') throw new Error('no html');
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}
const mount = (...kids) => { app.replaceChildren(...kids); };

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
    const e = new Error(data.error || '문제가 생겼어요.');
    e.status = res.status;
    throw e;
  }
  return data;
}

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('on');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('on'), 2600);
}
const go = (hash) => { if (location.hash !== hash) location.hash = hash; else route(); };

function ago(sec) {
  const d = Date.now() / 1000 - sec;
  if (d < 60) return '방금';
  if (d < 3600) return Math.floor(d / 60) + '분 전';
  if (d < 86400) return Math.floor(d / 3600) + '시간 전';
  const t = new Date(sec * 1000);
  const p = (n) => String(n).padStart(2, '0');
  const sameYear = t.getFullYear() === new Date().getFullYear();
  return (sameYear ? '' : String(t.getFullYear()).slice(2) + '.') + p(t.getMonth() + 1) + '.' + p(t.getDate());
}
function fullTime(sec) {
  const t = new Date(sec * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${t.getFullYear()}.${p(t.getMonth() + 1)}.${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}`;
}

// 가린 부분(김@호, 010-****-****, ***)을 보라색으로 — 텍스트 노드로만 만든다
const MASK_RE = /([가-힣ㄱ-ㅎ]{1,2}@+[가-힣ㄱ-ㅎ]?|010-\*{4}-\*{4}|\*{3}@\*{3}|@\*{3}|\*{2,}(?:-\*+)?)/g;
function masked(text) {
  const out = [];
  let last = 0;
  for (const m of String(text).matchAll(MASK_RE)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(h('span', { class: 'mask', title: '개인정보라서 자동으로 가렸어요' }, m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const boardName = (id) => ({ all: '전체글', hot: '인기글' }[id] || S.boards.find((b) => b.id === id)?.name || id);

// ---------- 상단 ----------
function paintTop() {
  const who = $('#who');
  const tabs = $('#tabs');
  $('#search').hidden = !S.me || S.me.must_change;
  if (!S.me) {
    who.replaceChildren();
    tabs.replaceChildren();
    tabs.hidden = true;
    return;
  }
  tabs.hidden = S.me.must_change;
  who.replaceChildren(
    h('a', { href: '#/me', class: 'me', title: '내 계정' },
      h('span', { class: 'idtxt' }, S.me.id + ' '),
      h('span', { class: 'chip' }, S.me.grade ? S.me.grade + '학년' : '졸업')),
    S.me.role === 'admin' ? h('a', { href: '#/admin' }, '관리') : null,
    h('button', { type: 'button', onclick: logout }, '로그아웃'),
  );
  const cur = location.hash;
  const tab = (href, label, lock) =>
    h('a', { href, class: lock ? 'lock' : null, 'aria-current': cur === href || cur.startsWith(href + '?') ? 'page' : null,
      title: lock ? '다른 학년 게시판이에요' : null }, label);
  const B = (id) => S.boards.find((b) => b.id === id);
  tabs.replaceChildren(
    tab('#/', '홈'),
    tab('#/b/hot', '인기'),
    tab('#/b/all', '전체'),
    h('span', { class: 'sep' }),
    ...['notice', 'free'].map((id) => tab('#/b/' + id, B(id).name)),
    h('span', { class: 'sep' }),
    ...['g1', 'g2', 'g3'].map((id) => tab('#/b/' + id, B(id).name, !B(id).read)),
    h('span', { class: 'sep' }),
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
  const board = m ? m[1] : 'all';
  go(`#/b/${board}?q=${encodeURIComponent(q)}`);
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
      case 'login': case 'signup': return go('#/');
      default: return mount(h('div', { class: 'empty-box' }, '없는 페이지예요.'));
    }
  } catch (e) {
    mount(h('div', { class: 'card empty-box' }, e.message, h('div', {}, h('a', { href: '#/', class: 'btn sm', style: 'margin-top:14px' }, '홈으로'))));
  }
}
window.addEventListener('hashchange', route);

// ---------- 바깥 (로그인·가입) ----------
function viewGate(tab) {
  const err = h('p', { class: 'err' });
  const form = h('form', { class: 'card auth', novalidate: true });
  const render = (t) => {
    tab = t;
    err.textContent = '';
    const seg = h('div', { class: 'seg', role: 'tablist' },
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === 'login'), onclick: () => { history.replaceState(null, '', '#/'); render('login'); } }, '로그인'),
      h('button', { type: 'button', role: 'tab', 'aria-selected': String(t === 'signup'), onclick: () => { history.replaceState(null, '', '#/signup'); render('signup'); } }, '처음 왔어요'));
    if (t === 'login') {
      form.replaceChildren(seg,
        h('div', { class: 'field' }, h('label', { for: 'lid' }, '아이디'),
          h('input', { class: 'input', id: 'lid', name: 'id', autocomplete: 'username', placeholder: '처음엔 학번 (예: 10315)', required: true })),
        h('div', { class: 'field' }, h('label', { for: 'lpw' }, '비밀번호'),
          h('input', { class: 'input', id: 'lpw', name: 'pw', type: 'password', autocomplete: 'current-password', placeholder: '처음엔 학번과 같아요', required: true })),
        err,
        h('button', { class: 'btn primary', type: 'submit' }, '로그인'),
        h('p', { class: 'hint', style: 'margin:12px 0 0;text-align:center' }, '비밀번호를 잊었으면 운영진에게 학번을 알려 주세요.'));
    } else {
      form.replaceChildren(seg,
        h('div', { class: 'callout' }, '학번으로 계정을 만들어요. 처음 아이디와 비밀번호는 둘 다 ', h('b', {}, '학번'), '이고, 들어오자마자 비밀번호를 바꿔야 해요.'),
        h('div', { class: 'field' }, h('label', { for: 'shb' }, '학번'),
          h('input', { class: 'input', id: 'shb', name: 'hakbun', inputmode: 'numeric', maxlength: '5', placeholder: '학년 1자리 + 반 2자리 + 번호 2자리 (예: 10315)', required: true })),
        h('div', { class: 'field' }, h('label', { for: 'scode' }, '가입 코드'),
          h('input', { class: 'input', id: 'scode', name: 'code', autocomplete: 'off', placeholder: '반 단톡방·공지로 받은 코드 (없으면 비워 두기)' }),
          h('span', { class: 'hint' }, '세종고 학생만 들어오도록 운영진이 정한 코드예요.')),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'agree' }),
          h('span', {}, h('a', { href: '#/rules', target: '_blank' }, '이용 규칙'), '을 읽었고 지킬게요. 다른 사람 학번으로 가입하지 않을게요.')),
        err,
        h('button', { class: 'btn primary', type: 'submit' }, '학번으로 시작하기'));
    }
    setTimeout(() => form.querySelector('input')?.focus(), 0);
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    err.textContent = '';
    try {
      const r = tab === 'login'
        ? await api('/login', { method: 'POST', body: { id: f.id.value, pw: f.pw.value } })
        : await api('/signup', { method: 'POST', body: { hakbun: f.hakbun.value, code: f.code.value, agree: f.agree.checked } });
      await boot();
      go(r.me.must_change ? '#/change' : '#/');
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  });
  render(tab);

  mount(h('section', { class: 'gate' },
    h('div', { class: 'gate-hero' },
      h('h1', {}, '세종고 학생끼리,', h('br'), h('em', {}, '익명으로'), ' 입시 얘기.'),
      h('p', {}, '수시·정시·내신부터 학년별 게시판까지. 이름도 아이디도 드러나지 않아요.'),
      h('ul', { class: 'points' },
        h('li', {}, h('span', { class: 'ic' }, '익'), h('div', {}, h('b', {}, '모든 글과 댓글은 익명'), h('span', {}, '글마다 글쓴이·익명1·익명2로만 보여요.'))),
        h('li', {}, h('span', { class: 'ic' }, '@'), h('div', {}, h('b', {}, '개인정보 자동 가리기'), h('span', {}, '선생님·친구 이름, 전화번호, 학번은 올리는 순간 가려져요.'))),
        h('li', {}, h('span', { class: 'ic' }, '세'), h('div', {}, h('b', {}, '세종고 학생만'), h('span', {}, '학번과 가입 코드로만 들어올 수 있어요.')))),
      h('div', { class: 'demo' }, '김수호 선생님 수행 범위 어디까지예요?', h('span', { class: 'arrow' }, '→'),
        h('span', { class: 'mask' }, '김@호'), ' 선생님 수행 범위 어디까지예요?')),
    form));
}

function viewChange() {
  const err = h('p', { class: 'err' });
  const form = h('form', { class: 'card auth narrow', novalidate: true },
    h('h1', {}, '비밀번호부터 바꿔요'),
    h('p', { class: 'muted', style: 'margin:0 0 16px' }, '지금 비밀번호는 학번이라 누구나 맞힐 수 있어요. 새 비밀번호를 정해야 세르비를 쓸 수 있어요.'),
    h('div', { class: 'field' }, h('label', { for: 'cc' }, '지금 비밀번호 (학번)'),
      h('input', { class: 'input', id: 'cc', name: 'current', type: 'password', autocomplete: 'current-password' })),
    h('div', { class: 'field' }, h('label', { for: 'cn' }, '새 비밀번호'),
      h('input', { class: 'input', id: 'cn', name: 'next', type: 'password', autocomplete: 'new-password', minlength: '8' }),
      h('span', { class: 'hint' }, '8자 이상, 숫자로만 된 건 안 돼요.')),
    h('div', { class: 'field' }, h('label', { for: 'cn2' }, '새 비밀번호 확인'),
      h('input', { class: 'input', id: 'cn2', name: 'next2', type: 'password', autocomplete: 'new-password' })),
    err,
    h('button', { class: 'btn primary', type: 'submit' }, '바꾸고 시작하기'),
    h('p', { class: 'hint', style: 'margin:12px 0 0;text-align:center' }, '아이디(지금은 학번)는 들어간 뒤 ', h('b', {}, '내 계정'), '에서 바꿀 수 있어요.'),
    h('div', { class: 'row', style: 'justify-content:center;margin-top:6px' }, h('button', { type: 'button', class: 'btn ghost sm', onclick: logout }, '로그아웃')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = form.elements;
    err.textContent = '';
    if (f.next.value !== f.next2.value) { err.textContent = '새 비밀번호가 서로 달라요.'; return; }
    try {
      const r = await api('/account/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } });
      S.me = r.me;
      await boot();
      toast('비밀번호를 바꿨어요. 환영해요!');
      go('#/');
    } catch (x) { err.textContent = x.message; }
  });
  mount(form);
  $('#cc').focus();
}

// ---------- 홈 ----------
function ddayCard(d, mini) {
  if (!d?.date) return null;
  const [y, m, dd] = d.date.split('-').map(Number);
  const target = Date.UTC(y, m - 1, dd);
  const kst = new Date(Date.now() + 9 * 3600e3);
  const today = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate());
  const n = Math.round((target - today) / 86400e3);
  const num = n > 0 ? 'D-' + n : n === 0 ? 'D-DAY' : 'D+' + -n;
  if (mini) return h('div', { class: 'card dday-mini' }, h('span', { class: 'num' }, num), h('span', { class: 'lbl' }, d.label), h('span', { class: 'date' }, d.date.replace(/-/g, '.')));
  return h('div', { class: 'card dday' },
    h('div', { class: 'lbl' }, d.label),
    h('div', { class: 'num' }, num),
    h('div', { class: 'date' }, d.date.replace(/-/g, '.')));
}

function miniList(rows, { rank, showBoard } = {}) {
  if (!rows.length) return h('ul', { class: 'mini' }, h('li', { class: 'empty' }, '아직 글이 없어요.'));
  return h('ul', { class: 'mini' }, rows.map((r, i) => h('li', {},
    h('a', { href: '#/p/' + r.id },
      rank ? h('span', { class: 'rank' }, i + 1) : null,
      h('span', { class: 't' }, showBoard ? h('span', { class: 'tag' }, boardName(r.board)) : null, r.title),
      r.comments ? h('span', { class: 'c' }, '[' + r.comments + ']') : null,
      h('span', { class: 'd' }, ago(r.created_at))))));
}

async function viewHome() {
  const d = await api('/home');
  S.dday = d.dday;
  const notice = d.latest.notice || [];
  const order = ['g' + S.me.grade, 'susi', 'jungsi', 'free', 'naesin', 'qna', 'career'].filter((id) => d.latest[id]);
  const myGrade = S.boards.find((b) => b.id === 'g' + S.me.grade);
  mount(h('div', { class: 'home' },
    h('div', { class: 'home-main' },
      ddayCard(d.dday, true),
      notice.length ? h('div', { class: 'card notice-strip' }, h('b', {}, '공지'), h('a', { href: '#/p/' + notice[0].id }, notice[0].title),
        h('span', { class: 'spacer' }), h('a', { href: '#/b/notice', class: 'small muted' }, '더보기')) : null,
      h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h2', {}, '🔥 인기글'), h('a', { class: 'more', href: '#/b/hot' }, '더보기')),
        d.hot.length ? miniList(d.hot, { rank: true, showBoard: true })
          : h('ul', { class: 'mini' }, h('li', { class: 'empty' }, '추천 5개를 받으면 인기글에 올라와요.'))),
      h('div', { class: 'board-grid' }, order.map((id) => h('section', { class: 'card' },
        h('div', { class: 'card-h' }, h('h3', {}, boardName(id), id === myGrade?.id ? h('span', { class: 'tag', style: 'margin-left:6px' }, '우리 학년') : null),
          h('a', { class: 'more', href: '#/b/' + id }, '더보기')),
        miniList(d.latest[id].slice(0, 5)))))),
    h('aside', { class: 'home-side' },
      ddayCard(d.dday),
      h('div', { class: 'card card-b' },
        h('div', { class: 'row' }, h('b', {}, '글쓰기'), h('span', { class: 'spacer' })),
        h('p', { class: 'small muted', style: 'margin:6px 0 12px' }, '이름·전화번호·학번은 올리면 자동으로 가려져요.'),
        h('div', { class: 'row' },
          h('a', { class: 'btn primary sm', href: '#/write/free' }, '자유'),
          myGrade ? h('a', { class: 'btn sm', href: '#/write/' + myGrade.id }, myGrade.name) : null,
          h('a', { class: 'btn sm', href: '#/write/susi' }, '수시'),
          h('a', { class: 'btn sm', href: '#/write/jungsi' }, '정시'))),
      h('div', { class: 'card card-b small' },
        h('b', {}, '익명 규칙'),
        h('ul', { style: 'margin:6px 0 0;padding-left:18px', class: 'muted' },
          h('li', {}, '실명·학번·연락처 올리지 않기'),
          h('li', {}, '특정 사람 비방·조롱 금지'),
          h('li', {}, '신고 5번이면 자동으로 가려져요')),
        h('a', { href: '#/rules', class: 'small', style: 'color:var(--accent);display:inline-block;margin-top:6px' }, '이용 규칙 전체 보기')))));
}

// ---------- 목록 ----------
async function viewBoard(id, page, q) {
  const d = await api(`/posts?board=${encodeURIComponent(id)}&page=${page}&q=${encodeURIComponent(q)}`);
  const b = S.boards.find((x) => x.id === id);
  $('#search').q.value = q;
  const writable = b ? b.write : true;
  const writeTo = b ? id : 'free';
  const desc = { all: '읽을 수 있는 모든 게시판의 글', hot: '추천 5개 이상 받은 글' }[id] || b?.desc;
  const base = `#/b/${id}?${q ? 'q=' + encodeURIComponent(q) + '&' : ''}page=`;
  const pages = [];
  const from = Math.max(1, page - 4), to = Math.min(d.pages, from + 9);
  if (from > 1) pages.push(h('a', { href: base + (from - 1) }, '‹'));
  for (let i = from; i <= to; i++) pages.push(h('a', { href: base + i, 'aria-current': i === page ? 'page' : null }, i));
  if (to < d.pages) pages.push(h('a', { href: base + (to + 1) }, '›'));

  mount(
    h('div', { class: 'board-head' },
      h('div', {}, h('h1', {}, boardName(id)), h('p', {}, q ? `“${q}” 검색 결과 ${d.total}개` : desc)),
      h('span', { class: 'spacer' }),
      q ? h('a', { class: 'btn sm', href: '#/b/' + id }, '검색 지우기') : null,
      writable ? h('a', { class: 'btn primary', href: '#/write/' + writeTo }, '글쓰기') : null),
    h('div', { class: 'card' }, d.posts.length
      ? h('ul', { class: 'list' }, d.posts.map((r) => h('li', { class: r.hidden ? 'hiddenrow' : null },
        h('a', { href: '#/p/' + r.id },
          h('span', { class: 't' },
            r.hot && id !== 'hot' ? h('span', { class: 'tag hot' }, '인기') : null,
            (id === 'all' || id === 'hot') ? h('span', { class: 'tag' }, boardName(r.board)) : null,
            r.title, r.comments ? h('span', { class: 'c' }, '[' + r.comments + ']') : null),
          h('span', { class: 'meta' }, h('span', {}, '익명'), h('span', {}, ago(r.created_at)), h('span', {}, '조회 ' + r.views)),
          h('span', { class: 'side' }, h('b', {}, r.likes), '추천')))))
      : h('div', { class: 'empty-box' }, q ? '검색된 글이 없어요.' : '첫 글을 써 보세요.')),
    d.pages > 1 ? h('nav', { class: 'pager', 'aria-label': '페이지' }, pages) : null);
}

// ---------- 글 ----------
async function viewPost(id) {
  const { post: p, comments } = await api('/posts/' + id);
  let replyTo = null;
  const err = h('p', { class: 'err', style: 'margin:0' });
  const ta = h('textarea', { class: 'input short', placeholder: '댓글은 익명으로 달려요. 이름·연락처는 자동으로 가려져요.', maxlength: '2000', 'aria-label': '댓글' });
  const toLine = h('div', { class: 'to', hidden: true });
  const setReply = (c) => {
    replyTo = c;
    toLine.hidden = !c;
    toLine.replaceChildren(c ? [c.label + '에게 답글', h('button', { type: 'button', class: 'btn ghost sm', onclick: () => setReply(null) }, '취소')] : []);
    if (c) ta.focus();
  };

  const like = h('button', { class: 'like', type: 'button', 'aria-pressed': String(p.liked), disabled: p.mine, title: p.mine ? '내 글은 추천할 수 없어요' : '추천' },
    h('span', {}, '▲ 추천'), h('b', {}, p.likes));
  like.addEventListener('click', async () => {
    try {
      const r = await api(`/posts/${id}/like`, { method: 'POST' });
      like.setAttribute('aria-pressed', String(r.liked));
      like.querySelector('b').textContent = r.likes;
    } catch (x) { toast(x.message); }
  });

  const report = async (type, tid) => {
    const reason = prompt('신고 사유를 적어 주세요 (예: 실명 언급, 비방, 광고)');
    if (!reason) return;
    try { await api('/report', { method: 'POST', body: { type, id: tid, reason } }); toast('신고했어요. 운영진이 확인할게요.'); }
    catch (x) { toast(x.message); }
  };

  const tops = comments.filter((c) => !c.parent_id);
  const kids = (pid) => comments.filter((c) => c.parent_id === pid);
  const cmtEl = (c, reply) => h('div', { class: 'cmt' + (reply ? ' reply' : '') + (c.gone ? ' gone' : '') },
    h('div', { class: 'h' },
      h('span', { class: 'who' + (c.label === '글쓴이' ? ' op' : '') }, c.label + (c.mine ? ' (나)' : '')),
      h('span', { class: 'd', title: fullTime(c.created_at) }, ago(c.created_at)),
      c.hidden && S.me.role === 'admin' ? h('span', { class: 'tag hot' }, '가려짐') : null,
      c.gone ? null : h('span', { class: 'acts' },
        !reply ? h('button', { type: 'button', onclick: () => setReply(c) }, '답글') : null,
        c.mine || S.me.role === 'admin'
          ? h('button', { type: 'button', onclick: async () => {
            if (!confirm('댓글을 지울까요?')) return;
            try { await api('/comments/' + c.id, { method: 'DELETE' }); route(); } catch (x) { toast(x.message); }
          } }, '삭제')
          : h('button', { type: 'button', onclick: () => report('comment', c.id) }, '신고'))),
    h('div', { class: 'b' }, c.gone ? c.body : masked(c.body)));

  const form = h('form', { class: 'cmt-form' }, toLine, ta, err,
    h('div', { class: 'row end' }, h('button', { class: 'btn primary sm', type: 'submit' }, '댓글 달기')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    try {
      const r = await api(`/posts/${id}/comments`, { method: 'POST', body: { body: ta.value, parent_id: replyTo?.id } });
      if (r.hits) toast(`개인정보로 보이는 ${r.hits}곳을 가렸어요.`);
      await route();
      window.scrollTo(0, document.body.scrollHeight);
    } catch (x) { err.textContent = x.message; }
  });

  mount(
    h('div', { class: 'row', style: 'margin-bottom:10px' },
      h('a', { href: '#/b/' + p.board, class: 'btn ghost sm' }, '‹ ' + boardName(p.board))),
    h('article', { class: 'card post' },
      h('h1', {}, p.hot ? h('span', { class: 'tag hot' }, '인기') : null, masked(p.title)),
      h('div', { class: 'meta' },
        h('span', { class: 'anon' }, '익명' + (p.mine ? ' (나)' : '')),
        h('span', { title: fullTime(p.created_at) }, fullTime(p.created_at)),
        p.edited_at ? h('span', {}, '수정됨') : null,
        h('span', {}, '조회 ' + p.views),
        p.hidden && S.me.role === 'admin' ? h('span', { class: 'tag hot' }, '신고로 가려짐') : null),
      h('div', { class: 'body' }, masked(p.body)),
      h('div', { class: 'like-row' }, like),
      h('div', { class: 'post-actions' },
        p.mine ? h('a', { class: 'btn ghost sm', href: '#/edit/' + p.id }, '수정') : null,
        p.mine || S.me.role === 'admin' ? h('button', { class: 'btn ghost sm danger', type: 'button', onclick: async () => {
          if (!confirm('글을 지울까요?')) return;
          try { await api('/posts/' + p.id, { method: 'DELETE' }); toast('지웠어요.'); go('#/b/' + p.board); } catch (x) { toast(x.message); }
        } }, '삭제') : null,
        !p.mine ? h('button', { class: 'btn ghost sm', type: 'button', onclick: () => report('post', p.id) }, '신고') : null)),
    h('section', { class: 'card comments' },
      h('div', { class: 'card-h' }, h('h3', {}, '댓글 ' + comments.filter((c) => !c.gone).length)),
      tops.map((c) => [cmtEl(c, false), kids(c.id).map((k) => cmtEl(k, true))]),
      form));
}

// ---------- 글쓰기 ----------
function viewWrite({ board, post }) {
  const writable = S.boards.filter((b) => b.write);
  if (!post && !writable.some((b) => b.id === board)) board = 'free';
  const err = h('p', { class: 'err' });
  const prev = h('div', { class: 'card card-b', hidden: true });
  const sel = h('select', { class: 'input', name: 'board', disabled: !!post, 'aria-label': '게시판' },
    writable.map((b) => h('option', { value: b.id, selected: b.id === (post?.board || board) }, b.name)));
  const title = h('input', { class: 'input', name: 'title', maxlength: '80', placeholder: '제목', value: post?.title || '', 'aria-label': '제목' });
  const body = h('textarea', { class: 'input', name: 'body', maxlength: '10000', placeholder: '내용을 써 주세요.\n\n· 선생님·친구 이름, 전화번호, 학번, 인스타 아이디는 자동으로 가려져요.\n· 특정인을 알아볼 수 있게 쓰거나 비방하면 신고될 수 있어요.', 'aria-label': '내용' });
  body.value = post?.body || '';
  const form = h('form', { class: 'card card-b' },
    h('div', { class: 'field' }, sel),
    h('div', { class: 'field' }, title),
    h('div', { class: 'field' }, body),
    err,
    h('div', { class: 'row' },
      h('button', { class: 'btn', type: 'button', onclick: async () => {
        try {
          const r = await api('/preview', { method: 'POST', body: { title: title.value, body: body.value } });
          prev.hidden = false;
          prev.replaceChildren(
            h('div', { class: 'row', style: 'margin-bottom:8px' }, h('b', {}, '올라갈 모습'),
              h('span', { class: 'small muted' }, r.hits ? `${r.hits}곳이 가려져요` : '가려지는 곳 없음')),
            h('div', { style: 'font-weight:700;margin-bottom:6px' }, masked(r.title)),
            h('div', { style: 'white-space:pre-wrap' }, masked(r.body)));
        } catch (x) { err.textContent = x.message; }
      } }, '검열 미리보기'),
      h('span', { class: 'spacer' }),
      h('a', { class: 'btn ghost', href: post ? '#/p/' + post.id : '#/b/' + board }, '취소'),
      h('button', { class: 'btn primary', type: 'submit' }, post ? '수정하기' : '익명으로 올리기')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    err.textContent = '';
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const r = post
        ? await api('/posts/' + post.id, { method: 'PATCH', body: { title: title.value, body: body.value } })
        : await api('/posts', { method: 'POST', body: { board: sel.value, title: title.value, body: body.value } });
      if (r.hits) toast(`개인정보로 보이는 ${r.hits}곳을 가리고 올렸어요.`);
      go('#/p/' + r.id);
    } catch (x) { err.textContent = x.message; btn.disabled = false; }
  });
  mount(h('h1', { style: 'margin-bottom:14px' }, post ? '글 고치기' : '글쓰기'), form, h('div', { style: 'margin-top:16px' }, prev));
  title.focus();
}
async function viewEdit(id) {
  const { post } = await api('/posts/' + id);
  if (!post.mine) throw new Error('내 글만 고칠 수 있어요.');
  viewWrite({ post });
}

// ---------- 내 계정 ----------
function viewMe() {
  const formBox = (title, desc, fields, submit, onSubmit, danger) => {
    const err = h('p', { class: 'err' });
    const f = h('form', { class: 'card card-b' }, h('h3', { style: 'margin:0 0 4px' }, title), h('p', { class: 'small muted', style: 'margin:0 0 14px' }, desc),
      fields, err, h('div', { class: 'row end' }, h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), type: 'submit' }, submit)));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      err.textContent = '';
      try { await onSubmit(f.elements); f.reset(); } catch (x) { err.textContent = x.message; }
    });
    return f;
  };
  const inp = (name, label, type = 'text', extra = {}) => h('div', { class: 'field' }, h('label', {}, label), h('input', { class: 'input', name, type, ...extra }));

  mount(h('div', { class: 'narrow', style: 'display:grid;gap:16px' },
    h('div', {}, h('h1', {}, '내 계정'),
      h('p', { class: 'muted', style: 'margin:0' }, `아이디 ${S.me.id} · ${S.me.grade ? S.me.grade + '학년' : '졸업'}`)),
    S.me.default_id ? h('div', { class: 'callout warn' }, '아직 학번을 아이디로 쓰고 있어요. 학번은 남이 알기 쉬우니 바꿔 두는 걸 권해요.') : null,
    formBox('아이디 바꾸기', '영문·숫자·밑줄 4~20자. 글에는 아이디가 절대 나오지 않아요.',
      [inp('id', '새 아이디', 'text', { autocomplete: 'username', maxlength: '20' }), inp('pw', '비밀번호 확인', 'password', { autocomplete: 'current-password' })],
      '아이디 바꾸기', async (f) => {
        const r = await api('/account/id', { method: 'POST', body: { id: f.id.value, pw: f.pw.value } });
        S.me = r.me; toast('아이디를 ' + r.me.id + '(으)로 바꿨어요.'); viewMe(); paintTop();
      }),
    formBox('비밀번호 바꾸기', '바꾸면 다른 기기에서는 로그아웃돼요.',
      [inp('current', '지금 비밀번호', 'password', { autocomplete: 'current-password' }), inp('next', '새 비밀번호 (8자 이상)', 'password', { autocomplete: 'new-password' }),
        inp('next2', '새 비밀번호 확인', 'password', { autocomplete: 'new-password' })],
      '비밀번호 바꾸기', async (f) => {
        if (f.next.value !== f.next2.value) throw new Error('새 비밀번호가 서로 달라요.');
        await api('/account/password', { method: 'POST', body: { current: f.current.value, next: f.next.value } });
        toast('비밀번호를 바꿨어요.');
      }),
    h('div', { class: 'card card-b row' },
      h('div', {}, h('b', {}, '화면 테마'), h('div', { class: 'small muted' }, '기기 설정을 따르거나 직접 고를 수 있어요.')),
      h('span', { class: 'spacer' }),
      ['auto', 'light', 'dark'].map((t) => h('button', { type: 'button', class: 'btn sm', onclick: () => setTheme(t), 'aria-pressed': String(getTheme() === t) },
        { auto: '자동', light: '밝게', dark: '어둡게' }[t]))),
    formBox('탈퇴하기', '계정은 사라지지만 이미 쓴 익명 글과 댓글은 남아요. 지우고 싶은 글은 먼저 지워 주세요.',
      [inp('pw', '비밀번호 확인', 'password', { autocomplete: 'current-password' })],
      '탈퇴', async (f) => {
        if (!confirm('정말 탈퇴할까요? 되돌릴 수 없어요.')) return;
        await api('/account/delete', { method: 'POST', body: { pw: f.pw.value } });
        S.me = null; toast('탈퇴했어요.'); go('#/');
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
    h('textarea', { class: 'input short', name, style: 'min-height:120px' }, value), hint ? h('span', { class: 'hint' }, hint) : null);
  const inp = (name, label, value, hint) => h('div', { class: 'field' }, h('label', {}, label),
    h('input', { class: 'input', name, value: value ?? '' }), hint ? h('span', { class: 'hint' }, hint) : null);

  const sf = h('form', { class: 'card card-b' },
    h('h3', { style: 'margin:0 0 14px' }, '검열·가입 설정'),
    ta('names', '가릴 이름 (한 줄에 하나)', s.names.join('\n'), '선생님 성함 등. 김수호 → 김@호, 김 수 호 · ㄱㅅㅎ · “수호쌤”도 잡아요. 목록에 없어도 “OOO 선생님/쌤” 꼴은 자동으로 가려요.'),
    ta('banned', '금지어 (한 줄에 하나)', s.banned.join('\n'), '***로 바뀌어요.'),
    inp('signup_code', '가입 코드', s.signup_code, '비워 두면 학번 형식만 맞으면 누구나 가입할 수 있어요. 꼭 정해서 반 단톡방에만 알려 주세요.'),
    ta('roster', '가입 가능한 학번 명단 (선택)', s.roster.join('\n'), '넣으면 이 학번만 가입돼요. 비워 두면 형식(1~3학년, 01~20반, 01~40번)만 봐요.'),
    h('div', { class: 'row' }, h('div', { style: 'flex:1;min-width:180px' }, inp('dday_label', '디데이 이름', s.dday_label)),
      h('div', { style: 'flex:1;min-width:180px' }, inp('dday_date', '디데이 날짜', s.dday_date, 'YYYY-MM-DD'))),
    inp('school_year', '학년도 (비우면 자동)', s.school_year, `지금 ${s.school_year_now}학년도로 계산돼요. 가입 연도에 쓰여요.`),
    h('div', { class: 'row end' }, h('button', { class: 'btn primary', type: 'submit' }, '저장')));
  sf.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = sf.elements;
    try {
      await api('/admin/settings', { method: 'PUT', body: {
        names: f.names.value, banned: f.banned.value, roster: f.roster.value, signup_code: f.signup_code.value,
        dday_label: f.dday_label.value, dday_date: f.dday_date.value, school_year: f.school_year.value } });
      toast('저장했어요. 새로 올라오는 글부터 적용돼요.');
    } catch (x) { toast(x.message); }
  });

  const act = async (r, action) => {
    let days;
    if (action === 'ban') { days = prompt('작성자를 며칠 정지할까요?', '7'); if (!days) return; }
    try { await api('/admin/action', { method: 'POST', body: { type: r.type, id: r.id, action, days } }); toast('처리했어요.'); viewAdmin(); }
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
        btn.textContent = `다시 거는 중… ${total}개 고침`;
      }
    }
    btn.disabled = false; btn.textContent = '예전 글에 다시 적용';
    toast(`예전 글·댓글 ${total}개를 새 목록으로 다시 가렸어요.`);
  };

  const users = stats.users.reduce((a, r) => a + r.n, 0);
  mount(h('div', { class: 'admin-grid' },
    h('div', {}, h('h1', {}, '관리'), h('p', { class: 'muted', style: 'margin:0' }, '운영진만 보이는 화면이에요. 누가 어떤 글을 썼는지는 여기서도 안 보여요.')),
    h('div', { class: 'card card-b stat' },
      h('div', {}, h('b', {}, users), h('span', {}, '가입자')),
      ...[1, 2, 3, 0].map((g) => h('div', {}, h('b', {}, stats.users.find((r) => r.grade === g)?.n || 0), h('span', {}, g ? g + '학년' : '졸업'))),
      h('div', {}, h('b', {}, stats.posts), h('span', {}, '글')),
      h('div', {}, h('b', {}, stats.comments), h('span', {}, '댓글'))),
    h('section', { class: 'card' },
      h('div', { class: 'card-h' }, h('h3', {}, `신고 ${reports.length}건`)),
      reports.length ? reports.map((r) => h('div', { class: 'report' },
        h('div', { class: 'row small' }, h('span', { class: 'tag' }, r.type === 'post' ? '글' : '댓글'), h('b', {}, `신고 ${r.n}번`),
          r.hidden ? h('span', { class: 'tag hot' }, '가려짐') : null, h('span', { class: 'muted' }, ago(r.last)),
          h('span', { class: 'spacer' }), h('a', { href: '#/p/' + r.post_id, class: 'small', style: 'color:var(--accent)' }, '글 보기')),
        h('div', { class: 'small muted' }, '사유: ' + r.reasons),
        h('pre', {}, r.excerpt || '(내용 없음)'),
        h('div', { class: 'row' },
          h('button', { class: 'btn sm', type: 'button', onclick: () => act(r, r.hidden ? 'unhide' : 'hide') }, r.hidden ? '다시 보이기' : '가리기'),
          h('button', { class: 'btn sm danger', type: 'button', onclick: () => act(r, 'delete') }, '삭제'),
          h('button', { class: 'btn sm danger', type: 'button', onclick: () => act(r, 'ban') }, '작성자 정지'),
          h('button', { class: 'btn sm ghost', type: 'button', onclick: () => act(r, 'dismiss') }, '문제없음'))))
        : h('div', { class: 'empty-box' }, '처리할 신고가 없어요.')),
    sf,
    h('div', { class: 'card card-b' },
      h('h3', { style: 'margin:0 0 6px' }, '예전 글에 다시 적용'),
      h('p', { class: 'small muted', style: 'margin:0 0 12px' }, '이름 목록에 새 이름을 넣었으면, 이미 올라온 글과 댓글에도 한 번에 다시 가릴 수 있어요.'),
      h('button', { class: 'btn', type: 'button', onclick: (e) => recensor(e.currentTarget) }, '예전 글에 다시 적용')),
    (() => {
      const f = h('form', { class: 'card card-b' },
        h('h3', { style: 'margin:0 0 6px' }, '비밀번호 초기화'),
        h('p', { class: 'small muted', style: 'margin:0 0 12px' }, '본인 확인을 한 학생에게만 해 주세요. 임시 비밀번호가 나오고, 들어가면 바로 바꾸게 돼요.'),
        h('div', { class: 'row' }, h('input', { class: 'input', name: 'id', placeholder: '아이디', style: 'flex:1;min-width:160px' }),
          h('button', { class: 'btn', type: 'submit' }, '초기화')));
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        try { const r = await api('/admin/reset-password', { method: 'POST', body: { id: f.elements.id.value } }); alert(`${r.id}의 임시 비밀번호: ${r.temp}`); f.reset(); }
        catch (x) { toast(x.message); }
      });
      return f;
    })(),
    h('div', { class: 'card card-b' },
      h('h3', { style: 'margin:0 0 6px' }, '새 학년도 진급'),
      h('p', { class: 'small muted', style: 'margin:0 0 12px' },
        '3월에 한 번만 누르세요. 1→2학년, 2→3학년, 3학년→졸업. 학번을 그대로 아이디로 쓰던 계정은 새 1학년과 겹치지 않게 “가입연도-학번”(예: 2026-10315)으로 바뀌어요.'),
      h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        const c = prompt("진급시키려면 '진급'이라고 입력하세요.");
        if (c !== '진급') return;
        try { const r = await api('/admin/promote', { method: 'POST', body: { confirm: c } }); toast(`${r.promoted}명 진급, 아이디 ${r.renamed}개 변경`); viewAdmin(); }
        catch (x) { toast(x.message); }
      } }, '진급 실행'))));
}

// ---------- 규칙 ----------
function viewRules() {
  mount(h('article', { class: 'card card-b narrow rules' },
    h('h1', { style: 'margin-bottom:14px' }, '세르비 이용 규칙'),
    h('ol', {},
      h('li', {}, h('b', {}, '세종고 학생만 가입해요.'), ' 다른 사람의 학번으로 가입하면 계정이 정지돼요.'),
      h('li', {}, h('b', {}, '모든 활동은 익명이에요.'), ' 다른 학생에게는 아이디도 학번도 보이지 않아요. 다만 심각한 문제(협박, 범죄 등)가 생기면 운영진이 계정을 정지할 수 있어요.'),
      h('li', {}, h('b', {}, '실명과 신상을 올리지 마세요.'), ' 선생님·친구 이름, 전화번호, 학번, SNS 아이디는 자동으로 가려지지만, 돌려 말해서 누군지 알아볼 수 있게 쓰는 것도 안 돼요.'),
      h('li', {}, h('b', {}, '특정 사람을 비방·조롱하지 마세요.'), ' 익명이라도 명예훼손·모욕은 법적 책임이 생길 수 있어요.'),
      h('li', {}, h('b', {}, '시험지·답안 유출, 부정행위 모의는 금지예요.')),
      h('li', {}, '광고, 도배, 음란물, 혐오 표현은 지워지고 정지될 수 있어요.'),
      h('li', {}, '신고가 5번 쌓인 글은 자동으로 가려지고, 운영진이 확인해요.'),
      h('li', {}, '학년 게시판은 그 학년만 보고 쓸 수 있어요. 학년은 매년 3월에 자동으로 올라가요.')),
    h('div', { class: 'row', style: 'margin-top:18px' }, h('a', { class: 'btn', href: '#/' }, '돌아가기'))));
}

// ---------- 시작 ----------
async function boot() {
  try {
    const r = await api('/me');
    S.me = r.me;
    S.boards = r.boards;
  } catch { S.me = null; }
}
boot().then(route);
