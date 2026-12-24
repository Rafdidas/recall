use crate::models::NoteSummary;
use rusqlite::Connection;

// 조회 행을 홈 화면 공통 요약으로 변환한다.
fn summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<NoteSummary> {
    Ok(NoteSummary {
        id: row.get(0)?,
        title: row.get(1)?,
        updated_at: row.get(2)?,
        deleted_at: row.get(3)?,
        is_favorite: row.get(4)?,
    })
}

/// 휴지통 밖 즐겨찾기를 시각과 ID 역순으로 읽는다.
pub fn favorites(conn: &Connection) -> rusqlite::Result<Vec<NoteSummary>> {
    let mut stmt = conn.prepare("SELECT id,title,updated_at,deleted_at,favorited_at IS NOT NULL FROM note WHERE favorited_at IS NOT NULL AND deleted_at IS NULL ORDER BY favorited_at DESC,id DESC")?;
    let rows = stmt.query_map([], summary)?;
    rows.collect()
}

/// 기준 시각부터의 열람 횟수와 최근 열람 순으로 최대 10개를 읽는다.
pub fn frequent(conn: &Connection, cutoff: i64) -> rusqlite::Result<Vec<NoteSummary>> {
    let mut stmt = conn.prepare("SELECT n.id,n.title,n.updated_at,n.deleted_at,n.favorited_at IS NOT NULL FROM note_view v JOIN note n ON n.id=v.note_id WHERE v.viewed_at>=?1 AND n.deleted_at IS NULL AND n.favorited_at IS NULL GROUP BY n.id ORDER BY COUNT(v.id) DESC,MAX(v.viewed_at) DESC,n.id DESC LIMIT 10")?;
    let rows = stmt.query_map([cutoff], summary)?;
    rows.collect()
}

/// 휴지통 밖 전체 메모 수를 SQL에서 센다.
pub fn total_notes(conn: &Connection) -> rusqlite::Result<i64> {
    conn.query_row(
        "SELECT COUNT(*) FROM note WHERE deleted_at IS NULL",
        [],
        |row| row.get(0),
    )
}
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
