use crate::{
    commands::log_failure,
    error::AppError,
    models::{CopyWithSecretsInput, NoteIdInput, RevealedSecret},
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

/// 잠긴 값을 포함한 글자를 클립보드에 복사한다.
#[tauri::command(async)]
pub fn copy_with_secrets(
    input: CopyWithSecretsInput,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let result = services::secrets::copy_with_secrets(&state, &input.text, &input.new_secrets);
    if let Err(error) = &result {
        log_failure("copy_with_secrets", error);
    }
    result
}

/// 남아 있는 옛 글자를 DB와 색인에서 정리한다.
#[tauri::command(async)]
pub fn clean_old_text(state: State<'_, AppState>) -> Result<(), AppError> {
    let result = services::secrets::clean_old_text(&state.lock_db());
    if let Err(error) = &result {
        log_failure("clean_old_text", error);
    }
    result
}
