use super::{log_failure, now_ms};
use crate::{
    error::AppError,
    models::{
        CreateNoteInput, EmptyTrashResult, GetNoteInput, ListNotesInput, Note, NoteCategoryInput,
        NoteIdInput, NoteSummary, SetFavoriteInput, SetNoteCategoriesInput, UpdateNoteInput,
        UpdateNoteResult,
    },
    services,
    state::AppState,
};
use tauri::State;

/// 메모 저장을 작업 스레드에서 서비스로 전달한다.
#[tauri::command(async)]
pub fn create_note(input: CreateNoteInput, state: State<'_, AppState>) -> Result<Note, AppError> {
    let now = now_ms();
    let result = services::notes::create_note(&mut state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("create_note", error);
    }
    result
}

/// 메모의 휴지통 이동을 서비스로 전달한다.
#[tauri::command(async)]
pub fn trash_note(input: NoteIdInput, state: State<'_, AppState>) -> Result<(), AppError> {
    let now = now_ms();
    let result = services::notes::trash_note(&mut state.lock_db(), input.id, now);
    if let Err(error) = &result {
        log_failure("trash_note", error);
    }
    result
}

/// 휴지통 메모의 복원을 서비스로 전달한다.
#[tauri::command(async)]
pub fn restore_note(input: NoteIdInput, state: State<'_, AppState>) -> Result<(), AppError> {
    let result = services::notes::restore_note(&mut state.lock_db(), input.id);
    if let Err(error) = &result {
        log_failure("restore_note", error);
    }
    result
}

/// 휴지통 메모 한 건의 영구 삭제를 서비스로 전달한다.
#[tauri::command(async)]
pub fn delete_note_permanently(
    input: NoteIdInput,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let result = services::notes::delete_note_permanently(&mut state.lock_db(), input.id);
    if let Err(error) = &result {
        log_failure("delete_note_permanently", error);
    }
    result
}

/// 휴지통 전체 삭제를 서비스로 전달한다.
#[tauri::command(async)]
pub fn empty_trash(state: State<'_, AppState>) -> Result<EmptyTrashResult, AppError> {
    let result = services::notes::empty_trash(&mut state.lock_db());
    if let Err(error) = &result {
        log_failure("empty_trash", error);
    }
    result
}

/// 메모 수정을 작업 스레드에서 서비스로 전달한다.
#[tauri::command(async)]
pub fn update_note(
    input: UpdateNoteInput,
    state: State<'_, AppState>,
) -> Result<UpdateNoteResult, AppError> {
    let now = now_ms();
    let result = services::notes::update_note(&mut state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("update_note", error);
    }
    result
}

/// 상세 조회와 열람 기록 요청을 서비스로 전달한다.
#[tauri::command(async)]
pub fn get_note(input: GetNoteInput, state: State<'_, AppState>) -> Result<Note, AppError> {
    let now = now_ms();
    let result = services::notes::get_note(&state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("get_note", error);
    }
    result
}

/// 선택한 목록의 메모 요약을 서비스에서 읽는다.
#[tauri::command(async)]
pub fn list_notes(
    input: ListNotesInput,
    state: State<'_, AppState>,
) -> Result<Vec<NoteSummary>, AppError> {
    let result = services::notes::list_notes(&state.lock_db(), input.list);
    if let Err(error) = &result {
        log_failure("list_notes", error);
    }
    result
}

/// 즐겨찾기 변경을 작업 스레드에서 서비스로 전달한다.
#[tauri::command(async)]
pub fn set_favorite(input: SetFavoriteInput, state: State<'_, AppState>) -> Result<(), AppError> {
    let now = now_ms();
    let result = services::notes::set_favorite(&mut state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("set_favorite", error);
    }
    result
}

/// 메모의 분류 선택을 서비스에 전달한다.
#[tauri::command(async)]
pub fn set_note_categories(
    input: SetNoteCategoriesInput,
    state: State<'_, AppState>,
) -> Result<Note, AppError> {
    let now = now_ms();
    let result = services::notes::set_note_categories(&mut state.lock_db(), input, now);
    if let Err(error) = &result {
        log_failure("set_note_categories", error);
    }
    result
}
/// 메모의 분류 연결 하나를 제거한다.
#[tauri::command(async)]
pub fn remove_note_from_category(
    input: NoteCategoryInput,
    state: State<'_, AppState>,
) -> Result<(), AppError> {
    let result = services::notes::remove_note_from_category(&mut state.lock_db(), input);
    if let Err(error) = &result {
        log_failure("remove_note_from_category", error);
    }
    result
}
