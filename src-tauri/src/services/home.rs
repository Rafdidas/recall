use crate::{db, error::AppError};
use rusqlite::Connection;
const THIRTY_DAYS_MS: i64 = 2_592_000_000;
/// 30일보다 오래된 기록만 정리해 경계 시각의 기록은 남긴다.
pub fn prune_views(conn: &Connection, now: i64) -> Result<usize, AppError> {
    Ok(db::home::delete_before(
        conn,
        now.saturating_sub(THIRTY_DAYS_MS),
    )?)
}
#[cfg(test)]
mod tests {
    /// TC-HOME-05 30일 이전 기록만 지우고 경계 시각의 기록과 메모를 보존한다.
    #[test]
    fn prune_only_old_views() {
        let conn = crate::db::open_in_memory_for_test();
        conn.execute_batch("INSERT INTO note(title, body, created_at, updated_at) VALUES ('a', '', 1, 1); INSERT INTO note_view(note_id, viewed_at) VALUES (1, 99), (1, 100)").unwrap();
        assert_eq!(super::prune_views(&conn, 2_592_000_100).unwrap(), 1);
        assert_eq!(
            conn.query_row("SELECT viewed_at FROM note_view", [], |r| r
                .get::<_, i64>(0))
                .unwrap(),
            100
        );
        assert_eq!(
            conn.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
    }
}
