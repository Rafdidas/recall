-- 0001_init.sql — Recall Phase 1 초기 스키마
-- 설계: docs/plans/plan_261207_09_DB설계.md, plan_261207_10_테이블상세명세.md
-- 시각 컬럼(*_at)은 모두 UTC 밀리초 정수이며, 값은 Rust가 넣는다.
-- PRAGMA(foreign_keys, journal_mode 등)는 연결을 열 때 Rust가 설정한다(마이그레이션 안에서 설정하지 않음).

-- 메모 원본
CREATE TABLE note (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,      -- 메모 ID (재사용하지 않음)
    title        TEXT    NOT NULL,                       -- 제목 (앞뒤 공백 제거, 1~200자)
    body         TEXT    NOT NULL,                       -- 본문 Markdown (UTF-8 1MB 이하)
    created_at   INTEGER NOT NULL,                       -- 처음 저장한 시각 (UTC ms)
    updated_at   INTEGER NOT NULL,                       -- 제목·본문이 바뀐 마지막 시각 (UTC ms)
    deleted_at   INTEGER,                                -- 휴지통으로 보낸 시각 (UTC ms), NULL = 휴지통 밖
    favorited_at INTEGER,                                -- 즐겨찾기한 시각 (UTC ms), NULL = 즐겨찾기 아님
    CONSTRAINT ck_note_title_length  CHECK (length(title) BETWEEN 1 AND 200),
    CONSTRAINT ck_note_body_size     CHECK (length(CAST(body AS BLOB)) <= 1048576),
    CONSTRAINT ck_note_created_at    CHECK (created_at > 0),
    CONSTRAINT ck_note_updated_at    CHECK (updated_at >= created_at),
    CONSTRAINT ck_note_deleted_at    CHECK (deleted_at IS NULL OR deleted_at >= created_at),
    CONSTRAINT ck_note_favorited_at  CHECK (favorited_at IS NULL OR favorited_at >= created_at)
) STRICT;

CREATE INDEX ix_note_deleted_at_updated_at ON note (deleted_at, updated_at);
CREATE INDEX ix_note_favorited_at ON note (favorited_at) WHERE favorited_at IS NOT NULL;

-- 분류 (자기 참조 트리)
CREATE TABLE category (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,        -- 분류 ID (재사용하지 않음)
    parent_id  INTEGER,                                  -- 상위 분류 ID, NULL = 최상위
    name       TEXT    NOT NULL,                         -- 분류 이름 (앞뒤 공백 제거, 1~50자)
    created_at INTEGER NOT NULL,                         -- 만든 시각 (UTC ms)
    updated_at INTEGER NOT NULL,                         -- 이름·위치를 바꾼 마지막 시각 (UTC ms)
    CONSTRAINT fk_category_parent_id FOREIGN KEY (parent_id)
        REFERENCES category (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_category_parent_not_self CHECK (parent_id IS NULL OR parent_id <> id),
    CONSTRAINT ck_category_name_length     CHECK (length(name) BETWEEN 1 AND 50),
    CONSTRAINT ck_category_created_at      CHECK (created_at > 0),
    CONSTRAINT ck_category_updated_at      CHECK (updated_at >= created_at)
) STRICT;

-- 같은 상위 아래 이름 중복 금지. 최상위(NULL)끼리도 막기 위해 ifnull 사용. 영문 대소문자 무시.
CREATE UNIQUE INDEX uq_category_parent_id_name ON category (ifnull(parent_id, 0), name COLLATE NOCASE);
CREATE INDEX ix_category_parent_id ON category (parent_id);

-- 메모와 분류의 연결 (다대다)
CREATE TABLE note_category (
    note_id     INTEGER NOT NULL,                        -- 메모 ID
    category_id INTEGER NOT NULL,                        -- 분류 ID
    created_at  INTEGER NOT NULL,                        -- 연결한 시각 (UTC ms)
    CONSTRAINT pk_note_category PRIMARY KEY (note_id, category_id),
    CONSTRAINT fk_note_category_note_id FOREIGN KEY (note_id)
        REFERENCES note (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_note_category_category_id FOREIGN KEY (category_id)
        REFERENCES category (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_note_category_created_at CHECK (created_at > 0)
) STRICT;

CREATE INDEX ix_note_category_category_id ON note_category (category_id);

-- 열람 기록 (자주 본 메모 계산용)
CREATE TABLE note_view (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,         -- 기록 ID
    note_id   INTEGER NOT NULL,                          -- 연 메모 ID
    viewed_at INTEGER NOT NULL,                          -- 연 시각 (UTC ms)
    CONSTRAINT fk_note_view_note_id FOREIGN KEY (note_id)
        REFERENCES note (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_note_view_viewed_at CHECK (viewed_at > 0)
) STRICT;

CREATE INDEX ix_note_view_note_id_viewed_at ON note_view (note_id, viewed_at);
CREATE INDEX ix_note_view_viewed_at ON note_view (viewed_at);

-- 화면 상태 (키-값). 허용 키는 Rust enum으로 관리: last_list, last_note_id
CREATE TABLE app_state (
    state_key  TEXT    NOT NULL PRIMARY KEY,             -- 값의 이름
    value_json TEXT    NOT NULL,                         -- 값 (JSON)
    updated_at INTEGER NOT NULL,                         -- 저장한 시각 (UTC ms)
    CONSTRAINT ck_app_state_value_json CHECK (json_valid(value_json)),
    CONSTRAINT ck_app_state_updated_at CHECK (updated_at > 0)
) STRICT;

-- 검색 색인 (FTS5 외부 콘텐츠, trigram). 앱 코드는 직접 쓰지 않고 아래 트리거가 관리한다.
CREATE VIRTUAL TABLE note_fts USING fts5(
    title,
    body,
    content = 'note',
    content_rowid = 'id',
    tokenize = 'trigram'
);

CREATE TRIGGER tr_note_after_insert AFTER INSERT ON note BEGIN
    INSERT INTO note_fts (rowid, title, body) VALUES (new.id, new.title, new.body);
END;

CREATE TRIGGER tr_note_after_update AFTER UPDATE OF title, body ON note BEGIN
    INSERT INTO note_fts (note_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
    INSERT INTO note_fts (rowid, title, body) VALUES (new.id, new.title, new.body);
END;

CREATE TRIGGER tr_note_after_delete AFTER DELETE ON note BEGIN
    INSERT INTO note_fts (note_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
END;
