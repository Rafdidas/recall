-- 0002_secret.sql — 비밀번호 값 잠금
-- 설계: docs/plans/plan_261228_p2_08_암호화와저장.md

-- 데이터 열쇠. 항상 한 줄이거나 없다(복구 비밀번호를 정하기 전).
CREATE TABLE vault (
    id             INTEGER PRIMARY KEY,                 -- 항상 1
    windows_blob   BLOB    NOT NULL,                    -- Windows 계정으로 잠근 데이터 열쇠 (DPAPI)
    recovery_blob  BLOB    NOT NULL,                    -- 복구 비밀번호로 잠근 데이터 열쇠 (48바이트)
    recovery_nonce BLOB    NOT NULL,                    -- recovery_blob의 nonce
    recovery_salt  BLOB    NOT NULL,                    -- Argon2id salt
    kdf_memory_kib INTEGER NOT NULL,                    -- Argon2id 메모리 (KiB)
    kdf_iterations INTEGER NOT NULL,                    -- Argon2id 반복 횟수
    created_at     INTEGER NOT NULL,                    -- 처음 정한 시각 (UTC ms)
    updated_at     INTEGER NOT NULL,                    -- 복구 비밀번호나 PC 등록이 바뀐 시각 (UTC ms)
    CONSTRAINT ck_vault_single         CHECK (id = 1),
    CONSTRAINT ck_vault_recovery_blob  CHECK (length(recovery_blob) = 48),
    CONSTRAINT ck_vault_recovery_nonce CHECK (length(recovery_nonce) = 24),
    CONSTRAINT ck_vault_recovery_salt  CHECK (length(recovery_salt) = 16),
    CONSTRAINT ck_vault_kdf            CHECK (kdf_memory_kib > 0 AND kdf_iterations > 0),
    CONSTRAINT ck_vault_created_at     CHECK (created_at > 0),
    CONSTRAINT ck_vault_updated_at     CHECK (updated_at >= created_at)
) STRICT;

-- 잠긴 값
CREATE TABLE secret (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,      -- 자리 표시의 번호 (재사용하지 않음)
    note_id     INTEGER NOT NULL,                       -- 이 값이 든 메모
    nonce       BLOB    NOT NULL,                       -- 값마다 새로 만드는 nonce
    ciphertext  BLOB    NOT NULL,                       -- 암호문 (원문 1~16384바이트 + 16)
    created_at  INTEGER NOT NULL,                       -- 잠근 시각 (UTC ms)
    detached_at INTEGER,                                -- 본문에서 빠진 시각 (UTC ms), NULL = 본문에 있음
    CONSTRAINT fk_secret_note_id FOREIGN KEY (note_id)
        REFERENCES note (id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_secret_nonce       CHECK (length(nonce) = 24),
    CONSTRAINT ck_secret_ciphertext  CHECK (length(ciphertext) BETWEEN 17 AND 16400),
    CONSTRAINT ck_secret_created_at  CHECK (created_at > 0),
    CONSTRAINT ck_secret_detached_at CHECK (detached_at IS NULL OR detached_at >= created_at)
) STRICT;

CREATE INDEX ix_secret_note_id ON secret (note_id);
