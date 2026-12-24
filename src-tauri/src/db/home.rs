use rusqlite::Connection;
/// 기준 시각보다 오래된 열람 기록을 지운다.
pub fn delete_before(conn: &Connection, cutoff: i64) -> rusqlite::Result<usize> {
    conn.execute("DELETE FROM note_view WHERE viewed_at < ?1", [cutoff])
}

/// 기준 시각 이후에 같은 메모를 열었는지 조회한다.
pub fn has_recent_view(conn: &Connection, note_id: i64, cutoff: i64) -> rusqlite::Result<bool> {
    conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM note_view WHERE note_id=?1 AND viewed_at>=?2)",
        rusqlite::params![note_id, cutoff],
        |row| row.get(0),
    )
}

/// 사용자가 메모를 연 시각을 기록한다.
pub fn insert_view(conn: &Connection, note_id: i64, now: i64) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO note_view(note_id, viewed_at) VALUES(?1,?2)",
        rusqlite::params![note_id, now],
    )?;
    Ok(())
}
