use rusqlite::Connection;
/// 기준 시각보다 오래된 열람 기록을 지운다.
pub fn delete_before(conn: &Connection, cutoff: i64) -> rusqlite::Result<usize> {
    conn.execute("DELETE FROM note_view WHERE viewed_at < ?1", [cutoff])
}
