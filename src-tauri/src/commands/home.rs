use super::{log_failure, now_ms};
use crate::{error::AppError, models::Home, services, state::AppState};
use tauri::State;

/// 첫 화면 조회를 작업 스레드에서 서비스로 전달한다.
#[tauri::command(async)]
pub fn get_home(state: State<'_, AppState>) -> Result<Home, AppError> {
    let now = now_ms();
    let result = services::home::get_home(&state.lock_db(), now);
    if let Err(error) = &result {
        log_failure("get_home", error);
    }
    result
}
