use crate::{
    db::app::{self, StateKey},
    error::{AppError, INTERNAL},
    models::SavedAppState,
};
use rusqlite::Connection;
use url::Url;

/// 저장된 화면 상태를 읽고 해석할 수 없는 값은 해당 키만 비운다.
pub fn get_app_state(conn: &Connection) -> Result<SavedAppState, AppError> {
    let list = app::get(conn, StateKey::LastList)?;
    let note = app::get(conn, StateKey::LastNoteId)?;
    let last_list = list.and_then(|value| match serde_json::from_str(&value) {
        Ok(value) => value,
        Err(_) => {
            tracing::warn!(key = "last_list", "화면 상태 해석 실패");
            None
        }
    });
    let last_note_id = note.and_then(|value| match serde_json::from_str(&value) {
        Ok(value) => value,
        Err(_) => {
            tracing::warn!(key = "last_note_id", "화면 상태 해석 실패");
            None
        }
    });
    Ok(SavedAppState {
        last_list,
        last_note_id,
    })
}

/// 두 화면 상태를 하나의 트랜잭션에 저장해 부분 저장을 막는다.
pub fn save_app_state(
    conn: &mut Connection,
    input: SavedAppState,
    now: i64,
) -> Result<(), AppError> {
    let list = serde_json::to_string(&input.last_list)
        .map_err(|_| AppError::Internal(INTERNAL.into(), None))?;
    let note = serde_json::to_string(&input.last_note_id)
        .map_err(|_| AppError::Internal(INTERNAL.into(), None))?;
    let tx = conn.transaction()?;
    app::put(&tx, StateKey::LastList, &list, now)?;
    app::put(&tx, StateKey::LastNoteId, &note, now)?;
    tx.commit()?;
    Ok(())
}

/// 명시적인 HTTP(S) 접두사와 호스트가 있는 주소만 허용한다.
pub fn validate_url(input: &str) -> Result<Url, AppError> {
    let prefix = input
        .get(..7)
        .is_some_and(|s| s.eq_ignore_ascii_case("http://"))
        || input
            .get(..8)
            .is_some_and(|s| s.eq_ignore_ascii_case("https://"));
    if !prefix {
        return Err(AppError::InvalidUrl);
    }
    let url = Url::parse(input).map_err(|_| AppError::InvalidUrl)?;
    if !matches!(url.scheme(), "http" | "https") || url.host().is_none() {
        return Err(AppError::InvalidUrl);
    }
    Ok(url)
}

#[cfg(test)]
#[path = "app_tests.rs"]
mod tests;
