use super::log_failure;
use crate::{
    error::AppError,
    models::{SearchInput, SearchResult},
    services,
    state::AppState,
};
use tauri::State;

/// 검색 요청을 작업 스레드에서 서비스로 전달한다.
#[tauri::command(async)]
pub fn search_notes(
    state: State<'_, AppState>,
    input: SearchInput,
) -> Result<SearchResult, AppError> {
    let result = services::search::search_notes(&state.lock_db(), input);
    if let Err(error) = &result {
        log_failure("search_notes", error);
    }
    result
}
