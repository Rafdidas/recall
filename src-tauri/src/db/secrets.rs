use rusqlite::{Connection, OptionalExtension};

/// 암호문과 소유 메모를 보관한다.
pub struct SecretRow {
    pub note_id: i64,
    pub nonce: Vec<u8>,
    pub ciphertext: Vec<u8>,
}

/// 저장된 암호문과 소유 메모를 조회한다.
pub fn get(conn: &Connection, id: i64) -> rusqlite::Result<Option<SecretRow>> {
    conn.query_row(
        "SELECT note_id, nonce, ciphertext FROM secret WHERE id=?1",
        [id],
        |r| {
            Ok(SecretRow {
                note_id: r.get(0)?,
                nonce: r.get(1)?,
                ciphertext: r.get(2)?,
            })
        },
    )
    .optional()
}
/// 암호문을 새 행으로 저장한다.
pub fn insert(
    conn: &Connection,
    note_id: i64,
    nonce: &[u8],
    ciphertext: &[u8],
    now: i64,
) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO secret(note_id,nonce,ciphertext,created_at) VALUES(?1,?2,?3,?4)",
        rusqlite::params![note_id, nonce, ciphertext, now],
    )?;
    Ok(conn.last_insert_rowid())
}
/// 본문에 다시 포함된 값을 복구한다.
pub fn attach(conn: &Connection, id: i64) -> rusqlite::Result<()> {
    conn.execute("UPDATE secret SET detached_at=NULL WHERE id=?1", [id])?;
    Ok(())
}
/// 현재 본문에 없는 값만 분리 시각을 기록한다.
pub fn detach_missing(
    conn: &Connection,
    note_id: i64,
    ids: &std::collections::HashSet<i64>,
    now: i64,
) -> rusqlite::Result<()> {
    let mut stmt =
        conn.prepare("SELECT id FROM secret WHERE note_id=?1 AND detached_at IS NULL")?;
    let found: Vec<i64> = stmt
        .query_map([note_id], |r| r.get(0))?
        .collect::<rusqlite::Result<_>>()?;
    for id in found {
        if !ids.contains(&id) {
            conn.execute(
                "UPDATE secret SET detached_at=max(?1,created_at) WHERE id=?2",
                (now, id),
            )?;
        }
    }
    Ok(())
}
/// 메모 삭제 전 해당 암호문을 지운다.
pub fn delete_note(conn: &Connection, id: i64) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM secret WHERE note_id=?1", [id])?;
    Ok(())
}
/// 휴지통에 속한 암호문만 지운다.
pub fn delete_trash(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute(
        "DELETE FROM secret WHERE note_id IN (SELECT id FROM note WHERE deleted_at IS NOT NULL)",
        [],
    )?;
    Ok(())
}
/// 이전 실행에서 분리된 암호문을 지운다.
pub fn delete_detached(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM secret WHERE detached_at IS NOT NULL", [])?;
    Ok(())
}

/// 색인 조각을 정리한다.
pub fn optimize(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch("INSERT INTO note_fts(note_fts) VALUES ('optimize')")
}

/// DB 빈 공간을 새 파일로 다시 쓴다.
pub fn vacuum(conn: &Connection) -> rusqlite::Result<()> {
    conn.execute_batch("VACUUM")
}

/// WAL을 잘라내고 사용 중인지 반환한다.
pub fn checkpoint(conn: &Connection) -> rusqlite::Result<i64> {
    conn.query_row("PRAGMA wal_checkpoint(TRUNCATE)", [], |row| row.get(0))
}
