use super::{log_failure, now_ms};
use crate::{
    error::{AppError, EXPORT_OTHER},
    models::{AppInfo, ExportResult, OpenExternalUrlInput, SavedAppState},
    services,
    state::AppState,
};
use tauri::{AppHandle, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_opener::OpenerExt;

/// 마지막 화면 상태를 읽는다.
#[tauri::command(async)]
pub fn get_app_state(state: State<'_, AppState>) -> Result<SavedAppState, AppError> {
    let result = services::app::get_app_state(&state.lock_db());
    if let Err(error) = &result {
        log_failure("get_app_state", error);
    }
    result
}

/// 마지막 화면 상태를 저장한다.
#[tauri::command(async)]
pub fn save_app_state(input: SavedAppState, state: State<'_, AppState>) -> Result<(), AppError> {
    let now = now_ms();
    let result = services::app::save_app_state(&mut state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("save_app_state", error);
    }
    result
}

/// 앱 버전과 실제 데이터 파일 경로를 DB 잠금 없이 제공한다.
#[tauri::command(async)]
pub fn get_app_info(app: AppHandle, state: State<'_, AppState>) -> AppInfo {
    AppInfo {
        version: app.package_info().version.to_string(),
        data_file_path: state.db_path.to_string_lossy().into_owned(),
    }
}

/// 저장 대화상자에서 선택한 위치로 일관된 DB 사본을 내보낸다.
#[tauri::command(async)]
pub fn export_database(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<Option<ExportResult>, AppError> {
    let now = now_ms();
    let selected = app
        .dialog()
        .file()
        .set_parent(&window)
        .set_file_name(services::export::default_file_name(now))
        .add_filter("데이터베이스", &["db"])
        .blocking_save_file();
    let Some(selected) = selected else {
        return Ok(None);
    };
    let target = selected
        .into_path()
        .map_err(|_| AppError::ExportFailed(EXPORT_OTHER.into()))?;
    let path = target
        .to_str()
        .ok_or_else(|| AppError::ExportFailed(EXPORT_OTHER.into()))?
        .to_owned();
    // 사용자가 선택하는 동안 다른 DB 작업이 멈추지 않도록 대화상자 뒤에 잠근다.
    let result = services::export::export_to(&state.lock_db(), &state.db_path, &target, now);
    if let Err(error) = &result {
        log_failure("export_database", error);
    }
    result?;
    Ok(Some(ExportResult { path }))
}

/// 검증한 URL을 기본 브라우저에서 연다.
#[tauri::command(async)]
pub fn open_external_url(app: AppHandle, input: OpenExternalUrlInput) -> Result<(), AppError> {
    let url = services::app::validate_url(&input.url)?;
    let result = app
        .opener()
        .open_url(url.as_str(), None::<&str>)
        .map_err(|_| AppError::OpenFailed);
    if let Err(error) = &result {
        log_failure("open_external_url", error);
    }
    result
}
