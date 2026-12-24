use rusqlite::Connection;
use std::{
    path::PathBuf,
    sync::{Mutex, MutexGuard, PoisonError},
};
/// 공유 연결과 데이터 파일의 위치를 보관한다.
pub struct AppState {
    pub db: Mutex<Connection>,
    pub db_path: PathBuf,
}
impl AppState {
    /// 이전 작업의 패닉으로 잠금이 오염되어도 연결을 다시 사용한다.
    pub fn lock_db(&self) -> MutexGuard<'_, Connection> {
        self.db.lock().unwrap_or_else(PoisonError::into_inner)
    }
}
#[cfg(test)]
mod tests {
    use super::*;

    /// 잠금이 오염된 뒤에도 복구하여 연결을 사용할 수 있는지 확인한다.
    #[test]
    fn poisoned_lock_recovers() {
        let state = std::sync::Arc::new(AppState {
            db: Mutex::new(Connection::open_in_memory().unwrap()),
            db_path: Default::default(),
        });
        let other = state.clone();
        let _ = std::thread::spawn(move || {
            let _guard = other.lock_db();
            panic!();
        })
        .join();
        state.lock_db().execute_batch("SELECT 1").unwrap();
    }
}
