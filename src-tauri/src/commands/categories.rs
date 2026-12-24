use super::{log_failure, now_ms};
use crate::{
    error::AppError,
    models::{
        Category, CategoryDeletionPreview, CategoryIdInput, CreateCategoryInput,
        DeleteCategoryInput, MoveCategoryInput, RenameCategoryInput, Sidebar,
    },
    services,
    state::AppState,
};
use tauri::State;

/// 사이드바 분류와 메모 수를 조회한다.
#[tauri::command(async)]
pub fn get_sidebar(state: State<'_, AppState>) -> Result<Sidebar, AppError> {
    let result = services::categories::get_sidebar(&state.lock_db());
    if let Err(error) = &result {
        log_failure("get_sidebar", error);
    }
    result
}

/// 분류 생성을 서비스에 전달한다.
#[tauri::command(async)]
pub fn create_category(
    input: CreateCategoryInput,
    state: State<'_, AppState>,
) -> Result<Category, AppError> {
    let now = now_ms();
    let result = services::categories::create_category(&mut state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("create_category", error);
    }
    result
}

/// 분류 이름 변경을 서비스에 전달한다.
#[tauri::command(async)]
pub fn rename_category(
    input: RenameCategoryInput,
    state: State<'_, AppState>,
) -> Result<Category, AppError> {
    let now = now_ms();
    let result = services::categories::rename_category(&mut state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("rename_category", error);
    }
    result
}

/// 분류 이동을 서비스에 전달한다.
#[tauri::command(async)]
pub fn move_category(
    input: MoveCategoryInput,
    state: State<'_, AppState>,
) -> Result<Category, AppError> {
    let now = now_ms();
    let result = services::categories::move_category(&mut state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("move_category", error);
    }
    result
}

/// 삭제 확인에 필요한 영향 범위를 읽는다.
#[tauri::command(async)]
pub fn preview_category_deletion(
    input: CategoryIdInput,
    state: State<'_, AppState>,
) -> Result<CategoryDeletionPreview, AppError> {
    let result = services::categories::preview_category_deletion(&state.lock_db(), input.id);
    if let Err(error) = &result {
        log_failure("preview_category_deletion", error);
    }
    result
}

/// 선택한 방식으로 분류 삭제를 서비스에 전달한다.
#[tauri::command(async)]
pub fn delete_category(
    input: DeleteCategoryInput,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let now = now_ms();
    let result = services::categories::delete_category(&mut state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("delete_category", error);
    }
    result
}
