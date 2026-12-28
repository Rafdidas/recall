use crate::{
    commands::log_failure,
    error::AppError,
    models::{NoteIdInput, RevealedSecret},
    services,
    state::AppState,
};
use tauri::State;
/// 잠긴 값 하나를 사용자에게 보여 준다.
#[tauri::command(async)]
pub fn reveal_secret(
    input: NoteIdInput,
    state: State<'_, AppState>,
) -> Result<RevealedSecret, AppError> {
    let result = services::secrets::reveal(&state.lock_db(), input.id);
    if let Err(error) = &result {
        log_failure("reveal_secret", error);
    }
    result
}
