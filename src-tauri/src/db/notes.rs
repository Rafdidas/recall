use crate::models::{Note, NoteSummary};
use rusqlite::{Connection, OptionalExtension};

/// 메모 원본을 읽고 분류 경로는 서비스에서 채우도록 비워 둔다.
pub fn find(conn: &Connection, id: i64) -> rusqlite::Result<Option<Note>> {
    conn.query_row(
        "SELECT id, title, body, created_at, updated_at, deleted_at, favorited_at IS NOT NULL FROM note WHERE id = ?1",
        [id],
        |row| Ok(Note {
            id: row.get(0)?,
            title: row.get(1)?,
            body: row.get(2)?,
            created_at: row.get(3)?,
            updated_at: row.get(4)?,
            deleted_at: row.get(5)?,
            is_favorite: row.get(6)?,
            categories: Vec::new(),
        }),
    ).optional()
}

/// 메모에 직접 연결된 분류 ID를 조회한다.
pub fn category_ids(conn: &Connection, id: i64) -> rusqlite::Result<Vec<i64>> {
    let mut stmt = conn.prepare("SELECT category_id FROM note_category WHERE note_id = ?1")?;
    let rows = stmt.query_map([id], |r| r.get(0))?;
    rows.collect()
}

/// 새 메모를 삽입하고 생성된 ID를 돌려준다.
pub fn insert(conn: &Connection, title: &str, body: &str, now: i64) -> rusqlite::Result<i64> {
    conn.execute(
        "INSERT INTO note(title, body, created_at, updated_at) VALUES(?1, ?2, ?3, ?3)",
        rusqlite::params![title, body, now],
    )?;
    Ok(conn.last_insert_rowid())
}

/// 메모와 분류의 연결을 저장한다.
pub fn link_category(
    conn: &Connection,
    id: i64,
    category_id: i64,
    now: i64,
) -> rusqlite::Result<()> {
    conn.execute(
        "INSERT INTO note_category(note_id, category_id, created_at) VALUES(?1, ?2, ?3)",
        rusqlite::params![id, category_id, now],
    )?;
    Ok(())
}

/// 메모 내용과 수정 시각을 갱신한다.
pub fn update(
    conn: &Connection,
    id: i64,
    title: &str,
    body: &str,
    updated_at: i64,
) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE note SET title=?1, body=?2, updated_at=?3 WHERE id=?4",
        rusqlite::params![title, body, updated_at, id],
    )?;
    Ok(())
}

/// 수정 시각은 건드리지 않고 즐겨찾기 시각만 갱신한다.
pub fn set_favorite(conn: &Connection, id: i64, at: Option<i64>) -> rusqlite::Result<()> {
    conn.execute(
        "UPDATE note SET favorited_at=?1 WHERE id=?2",
        rusqlite::params![at, id],
    )?;
    Ok(())
}

// 목록에 필요한 필드만 구조체로 변환한다.
fn summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<NoteSummary> {
    Ok(NoteSummary {
        id: row.get(0)?,
        title: row.get(1)?,
        updated_at: row.get(2)?,
        deleted_at: row.get(3)?,
        is_favorite: row.get(4)?,
    })
}

/// 분류에 직접 연결된 휴지통 밖 메모만 최신순으로 읽는다.
pub fn list_category(conn: &Connection, id: i64) -> rusqlite::Result<Vec<NoteSummary>> {
    let mut stmt=conn.prepare("SELECT n.id,n.title,n.updated_at,n.deleted_at,n.favorited_at IS NOT NULL FROM note n JOIN note_category nc ON nc.note_id=n.id WHERE nc.category_id=?1 AND n.deleted_at IS NULL ORDER BY n.updated_at DESC,n.id DESC")?;
    let rows = stmt.query_map([id], summary)?;
    rows.collect()
}

/// 분류에 연결되지 않은 휴지통 밖 메모를 최신순으로 읽는다.
pub fn list_uncategorized(conn: &Connection) -> rusqlite::Result<Vec<NoteSummary>> {
    let mut stmt=conn.prepare("SELECT n.id,n.title,n.updated_at,n.deleted_at,n.favorited_at IS NOT NULL FROM note n WHERE n.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM note_category nc WHERE nc.note_id=n.id) ORDER BY n.updated_at DESC,n.id DESC")?;
    let rows = stmt.query_map([], summary)?;
    rows.collect()
}

/// 휴지통 메모를 삭제 시각 최신순으로 읽는다.
pub fn list_trash(conn: &Connection) -> rusqlite::Result<Vec<NoteSummary>> {
    let mut stmt=conn.prepare("SELECT id,title,updated_at,deleted_at,favorited_at IS NOT NULL FROM note WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC,id DESC")?;
    let rows = stmt.query_map([], summary)?;
    rows.collect()
}

/// 미분류와 휴지통 메모 수를 계산한다.
pub fn sidebar_counts(conn: &Connection) -> rusqlite::Result<(i64, i64)> {
    conn.query_row("SELECT (SELECT COUNT(*) FROM note n WHERE n.deleted_at IS NULL AND NOT EXISTS (SELECT 1 FROM note_category nc WHERE nc.note_id=n.id)), (SELECT COUNT(*) FROM note WHERE deleted_at IS NOT NULL)", [], |r| Ok((r.get(0)?,r.get(1)?)))
}

/// 지정한 메모와 분류의 연결 하나를 지운다.
pub fn unlink_category(conn: &Connection, note_id: i64, category_id: i64) -> rusqlite::Result<()> {
    conn.execute(
        "DELETE FROM note_category WHERE note_id=?1 AND category_id=?2",
        rusqlite::params![note_id, category_id],
    )?;
    Ok(())
}
