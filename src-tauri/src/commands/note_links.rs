use super::log_failure;
use crate::{
    error::AppError,
    models::{
        Backlink, NoteIdInput, ResolveNoteLinkInput, ResolvedLink, SearchTitlesInput, TitleItem,
    },
    services,
    state::AppState,
};
use tauri::State;

/// 자동 완성에 쓸 제목 찾기를 서비스로 전달한다.
#[tauri::command(async)]
pub fn search_titles(
    input: SearchTitlesInput,
    state: State<'_, AppState>,
) -> Result<Vec<TitleItem>, AppError> {
    let result =
        services::note_links::search_titles(&state.lock_db(), &input.query, input.exclude_id);
    if let Err(error) = &result {
        log_failure("search_titles", error);
    }
    result
}

/// 누른 링크의 해석을 서비스로 전달한다.
#[tauri::command(async)]
pub fn resolve_note_link(
    input: ResolveNoteLinkInput,
    state: State<'_, AppState>,
) -> Result<ResolvedLink, AppError> {
    let result =
        services::note_links::resolve_note_link(&state.lock_db(), &input.target, input.from_id);
    if let Err(error) = &result {
        log_failure("resolve_note_link", error);
    }
    result
}

/// 가리키는 메모 찾기를 서비스로 전달한다.
#[tauri::command(async)]
pub fn list_backlinks(
    input: NoteIdInput,
    state: State<'_, AppState>,
) -> Result<Vec<Backlink>, AppError> {
    let result = services::note_links::list_backlinks(&state.lock_db(), input.id);
    if let Err(error) = &result {
        log_failure("list_backlinks", error);
    }
    result
}
