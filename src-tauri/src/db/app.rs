use rusqlite::{Connection, OptionalExtension};

/// 저장할 수 있는 화면 상태 키를 제한한다.
pub enum StateKey {
    CleanupPending,
    LastList,
    LastNoteId,
}

impl StateKey {
    /// DB에 저장하는 키 이름을 돌려준다.
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::CleanupPending => "cleanup_pending",
            Self::LastList => "last_list",
            Self::LastNoteId => "last_note_id",
        }
    }
}

/// 키가 없으면 None으로 읽는다.
pub fn get(conn: &Connection, key: StateKey) -> rusqlite::Result<Option<String>> {
    conn.query_row(
        "SELECT value_json FROM app_state WHERE state_key = ?1",
        [key.as_str()],
        |row| row.get(0),
    )
    .optional()
}

/// 지정한 키의 JSON과 저장 시각을 삽입하거나 덮어쓴다.
pub fn put(conn: &Connection, key: StateKey, value: &str, now: i64) -> rusqlite::Result<()> {
    conn.execute("INSERT INTO app_state(state_key, value_json, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(state_key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at", (key.as_str(), value, now))?;
    Ok(())
}

/// 정리가 성공한 뒤 표시를 지운다.
pub fn delete(conn: &Connection, key: StateKey) -> rusqlite::Result<()> {
    conn.execute("DELETE FROM app_state WHERE state_key=?1", [key.as_str()])?;
    Ok(())
}
