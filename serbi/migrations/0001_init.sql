-- 세르비 초기 스키마 (Cloudflare D1 / SQLite)

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  login_id      TEXT NOT NULL UNIQUE COLLATE NOCASE,  -- 처음엔 학번, 나중에 바꿀 수 있음
  hakbun        TEXT NOT NULL,                        -- 가입할 때 학번 (화면에는 안 나감)
  join_year     INTEGER NOT NULL,
  grade         INTEGER NOT NULL,                     -- 1~3, 졸업 0
  pw            TEXT NOT NULL,                        -- pbkdf2$반복$salt$hash
  must_change   INTEGER NOT NULL DEFAULT 1,           -- 학번 그대로인 비밀번호
  role          TEXT NOT NULL DEFAULT 'user',         -- user | admin
  banned_until  INTEGER NOT NULL DEFAULT 0,
  fail_count    INTEGER NOT NULL DEFAULT 0,
  lock_until    INTEGER NOT NULL DEFAULT 0,
  last_post_at  INTEGER NOT NULL DEFAULT 0,
  last_cmt_at   INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL,
  UNIQUE (join_year, hakbun)
);

CREATE TABLE sessions (
  token_hash  TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE posts (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  board         TEXT NOT NULL,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  title         TEXT NOT NULL,
  body          TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  edited_at     INTEGER NOT NULL DEFAULT 0,
  like_count    INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  view_count    INTEGER NOT NULL DEFAULT 0,
  report_count  INTEGER NOT NULL DEFAULT 0,
  hidden        INTEGER NOT NULL DEFAULT 0,
  deleted       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX posts_board ON posts(board, deleted, id DESC);
CREATE INDEX posts_hot ON posts(deleted, like_count, id DESC);

CREATE TABLE comments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id       INTEGER NOT NULL REFERENCES posts(id),
  user_id       INTEGER NOT NULL REFERENCES users(id),
  parent_id     INTEGER,
  body          TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  report_count  INTEGER NOT NULL DEFAULT 0,
  hidden        INTEGER NOT NULL DEFAULT 0,
  deleted       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX comments_post ON comments(post_id, id);

CREATE TABLE likes (
  post_id  INTEGER NOT NULL,
  user_id  INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE reports (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type  TEXT NOT NULL,   -- post | comment
  target_id    INTEGER NOT NULL,
  user_id      INTEGER NOT NULL,
  reason       TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  resolved     INTEGER NOT NULL DEFAULT 0,
  UNIQUE (target_type, target_id, user_id)
);

CREATE TABLE settings (
  key    TEXT PRIMARY KEY,
  value  TEXT NOT NULL
);
