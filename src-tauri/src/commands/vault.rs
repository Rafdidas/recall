use super::{log_failure, now_ms};
use crate::{
    error::AppError,
    models::{DeletedBackups, RecoveryPasswordInput, VaultStatus},
    services,
    state::AppState,
};
use tauri::State;
use zeroize::Zeroizing;

/// 잠금 상태와 개수를 조회한다.
#[tauri::command(async)]
pub fn get_vault_status(state: State<'_, AppState>) -> Result<VaultStatus, AppError> {
    let result = services::vault::get_vault_status(&state);
    if let Err(error) = &result {
        log_failure("get_vault_status", error);
    }
    result
}

/// 앱이 만든 자동 백업을 지운다.
#[tauri::command(async)]
pub fn delete_auto_backups(state: State<'_, AppState>) -> Result<DeletedBackups, AppError> {
    let result = services::vault::delete_auto_backups(&state);
    if let Err(error) = &result {
        log_failure("delete_auto_backups", error);
    }
    result
}

/// 복구 비밀번호를 정하거나 바꾼다.
#[tauri::command(async)]
pub fn set_recovery_password(
    input: RecoveryPasswordInput,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let password = Zeroizing::new(input.password);
    let result = services::vault::set_recovery_password(&state, &password, now_ms());
    if let Err(error) = &result {
        log_failure("set_recovery_password", error);
    }
    result
}

/// 복구 비밀번호로 이 PC에 열쇠를 다시 등록한다.
#[tauri::command(async)]
pub fn unlock_vault(
    input: RecoveryPasswordInput,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let password = Zeroizing::new(input.password);
    let result = services::vault::unlock_vault(&state, &password, now_ms());
    if let Err(error) = &result {
        log_failure("unlock_vault", error);
    }
    result
}
