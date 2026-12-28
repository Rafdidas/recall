use rusqlite::Connection;
use std::{
    path::PathBuf,
    sync::{Arc, Mutex, MutexGuard, PoisonError},
};
/// 공유 연결과 데이터 파일의 위치를 보관한다.
pub struct AppState {
    pub db: Mutex<Connection>,
    pub db_path: PathBuf,
    pub clipboard_sequence: Arc<Mutex<Option<u32>>>,
}
impl AppState {
    /// 연결과 클립보드 순번 상태를 함께 만든다.
    pub fn new(db: Connection, db_path: PathBuf) -> Self {
        Self {
            db: Mutex::new(db),
            db_path,
            clipboard_sequence: Arc::new(Mutex::new(None)),
        }
    }
    /// 이전 작업의 패닉으로 잠금이 오염되어도 연결을 다시 사용한다.
    pub fn lock_db(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().unwrap_or_else(PoisonError::into_inner)
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    /// TC-APP-10: 잠금 중 패닉이 나도 복구한 연결로 메모를 저장한다.
    #[test]
    fn poisoned_lock_recovers() {
        let state = std::sync::Arc::new(AppState::new(
            crate::db::open_in_memory_for_test(),
            Default::default(),
        ));
        let other = state.clone();
        let _ = std::thread::spawn(move || {
            let _guard = other.lock_db();
            panic!();
        })
        .join();
        state.lock_db().execute_batch("SELECT 1").unwrap();
        let note = crate::services::notes::create_note(
            &mut state.lock_db(),
            crate::models::CreateNoteInput {
                title: "제목".into(),
                body: "본문".into(),
                category_id: None,
                new_secrets: vec![],
            },
            1,
        )
        .unwrap();
        assert_eq!(note.title, "제목");
    }
}
