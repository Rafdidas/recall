// vault 테이블의 SQL과 행 변환만 담당한다.
use rusqlite::{Connection, OptionalExtension};

/// DB에 보관된 두 경로의 암호문과 설정이다.
#[derive(Clone, PartialEq, Eq)]
pub struct VaultRow {
    pub windows_blob: Vec<u8>,
    pub recovery_blob: Vec<u8>,
    pub recovery_nonce: Vec<u8>,
    pub recovery_salt: Vec<u8>,
    pub kdf_memory_kib: i64,
    pub kdf_iterations: i64,
    pub created_at: i64,
    pub updated_at: i64,
}

/// 유일한 열쇠 행을 읽는다.
pub fn get(conn: &Connection) -> rusqlite::Result<Option<VaultRow>> {
    conn.query_row("SELECT windows_blob, recovery_blob, recovery_nonce, recovery_salt, kdf_memory_kib, kdf_iterations, created_at, updated_at FROM vault WHERE id = 1", [], |r| Ok(VaultRow {
        windows_blob: r.get(0)?, recovery_blob: r.get(1)?, recovery_nonce: r.get(2)?, recovery_salt: r.get(3)?, kdf_memory_kib: r.get(4)?, kdf_iterations: r.get(5)?, created_at: r.get(6)?, updated_at: r.get(7)?,
    })).optional()
}

/// 새 열쇠 행을 추가한다.
pub fn insert(conn: &Connection, row: &VaultRow) -> rusqlite::Result<()> {
    conn.execute("INSERT INTO vault(id, windows_blob, recovery_blob, recovery_nonce, recovery_salt, kdf_memory_kib, kdf_iterations, created_at, updated_at) VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)", (&row.windows_blob, &row.recovery_blob, &row.recovery_nonce, &row.recovery_salt, row.kdf_memory_kib, row.kdf_iterations, row.created_at, row.updated_at))?;
    Ok(())
}

/// 복구 경로와 갱신 시각을 바꾼다.
pub fn update_recovery(conn: &Connection, row: &VaultRow) -> rusqlite::Result<()> {
    conn.execute("UPDATE vault SET recovery_blob = ?1, recovery_nonce = ?2, recovery_salt = ?3, kdf_memory_kib = ?4, kdf_iterations = ?5, updated_at = ?6 WHERE id = 1", (&row.recovery_blob, &row.recovery_nonce, &row.recovery_salt, row.kdf_memory_kib, row.kdf_iterations, row.updated_at))?;
    Ok(())
}

/// 이 PC의 보호 자료와 갱신 시각을 바꾼다.
pub fn update_windows(conn: &Connection, blob: &[u8], updated_at: i64) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE vault SET windows_blob = ?1, updated_at = ?2 WHERE id = 1",
        (blob, updated_at),
    )?;
    Ok(())
}

/// 본문에 남아 있는 잠긴 값의 수를 센다.
pub fn count_secrets(conn: &Connection) -> rusqlite::Result<i64> {
    conn.query_row(
        "SELECT count(*) FROM secret WHERE detached_at IS NULL",
        [],
        |r| r.get(0),
    )
}
