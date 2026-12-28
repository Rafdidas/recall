use crate::{
    db,
    error::{
        AppError, BODY_TOO_LONG, CATEGORY_NOT_FOUND, INTERNAL, NOTE_IN_TRASH, NOTE_NOT_FOUND,
        SAVE_IN_TRASH, SAVE_NOT_FOUND, TITLE_REQUIRED, TITLE_TOO_LONG,
    },
    models::{
        Category, CategoryPath, CreateNoteInput, EmptyTrashResult, GetNoteInput, LinkChange,
        ListRef, Note, NoteCategoryInput, NoteSummary, SetFavoriteInput, SetNoteCategoriesInput,
        UpdateNoteInput, UpdateNoteResult,
    },
};
use rusqlite::Connection;
use std::collections::HashSet;

// 제목은 공백을 제거해 글자 수를 세고 본문은 바꾸지 않은 채 바이트 수를 검사한다.
fn validate(title: &str, body: &str) -> Result<String, AppError> {
    let title = title.trim();
    let message = if title.is_empty() {
        Some(TITLE_REQUIRED)
    } else if title.chars().count() > 200 {
        Some(TITLE_TOO_LONG)
    } else {
        None
    };
    if let Some(message) = message {
        return Err(AppError::Validation {
            message: message.into(),
            field: Some("title"),
        });
    }
    if body.len() > 1_048_576 {
        return Err(AppError::Validation {
            message: BODY_TOO_LONG.into(),
            field: Some("body"),
        });
    }
    Ok(title.into())
}

// 대상의 존재와 휴지통 상태를 트랜잭션 안에서 확인한다.
fn active_note(conn: &Connection, id: i64, missing: &str, trashed: &str) -> Result<Note, AppError> {
    let note = read_note(conn, id)?.ok_or_else(|| AppError::NotFound(missing.into()))?;
    if note.deleted_at.is_some() {
        return Err(AppError::NoteInTrash(trashed.into()));
    }
    Ok(note)
}

/// 메모와 분류 연결, 재조회를 한 트랜잭션으로 묶어 중간 실패 시 모두 취소한다.
/// 선택한 분류가 저장 전에 삭제되었다면 메모는 미분류로 저장한다.
pub fn create_note(
    conn: &mut Connection,
    input: CreateNoteInput,
    now: i64,
) -> Result<Note, AppError> {
    let title = validate(&input.title, &input.body)?;
    super::secrets::validate(&input.body, &input.new_secrets)?;
    let tx = conn.transaction()?;
    let id = db::notes::insert(&tx, &title, &input.body, now)?;
    let body = super::secrets::save(&tx, id, &input.body, "", &input.new_secrets, now)?;
    if body != input.body {
        db::notes::update(&tx, id, &title, &body, now)?;
    }
    if let Some(category_id) = input.category_id {
        if db::categories::exists(&tx, category_id)? {
            db::notes::link_category(&tx, id, category_id, now)?;
        }
    }
    let note = read_note(&tx, id)?.ok_or_else(|| AppError::Internal(INTERNAL.into(), None))?;
    tx.commit()?;
    Ok(note)
}

/// 내용이 같으면 쓰기를 생략해 수정 시각과 검색 색인을 유지한다.
/// 시계가 뒤로 가도 수정 시각이 생성 시각보다 이르지 않게 한다.
/// 제목이 바뀌면 옛 제목을 가리키던 링크도 같은 트랜잭션에서 바꾼다.
pub fn update_note(
    conn: &mut Connection,
    input: UpdateNoteInput,
    now: i64,
) -> Result<UpdateNoteResult, AppError> {
    let title = validate(&input.title, &input.body)?;
    super::secrets::validate(&input.body, &input.new_secrets)?;
    let tx = conn.transaction()?;
    // 저장 전 확인에는 링크가 필요 없으므로 원본만 읽는다. 링크는 저장한 뒤에 한 번 해석한다.
    let old =
        db::notes::find(&tx, input.id)?.ok_or_else(|| AppError::NotFound(SAVE_NOT_FOUND.into()))?;
    if old.deleted_at.is_some() {
        return Err(AppError::NoteInTrash(SAVE_IN_TRASH.into()));
    }
    let mut link_change = LinkChange::None;
    if old.title != title || old.body != input.body || !input.new_secrets.is_empty() {
        // 옛 제목으로 링크를 해석해야 하므로 제목을 저장하기 전에 계획을 세운다.
        let rename = if super::note_links::same_title(&old.title, &title) {
            None
        } else {
            Some(super::note_links::plan_rename(
                &tx,
                input.id,
                &old.title,
                &title,
                &input.body,
            )?)
        };
        let edited = rename.as_ref().map_or(&input.body, |plan| &plan.body);
        let body = super::secrets::save(&tx, input.id, edited, &old.body, &input.new_secrets, now)?;
        db::notes::update(&tx, input.id, &title, &body, now.max(old.created_at))?;
        if let Some(plan) = rename {
            link_change = plan.save_others(&tx)?;
        }
    }
    let note =
        read_note(&tx, input.id)?.ok_or_else(|| AppError::Internal(INTERNAL.into(), None))?;
    tx.commit()?;
    Ok(UpdateNoteResult { note, link_change })
}

/// 반복해서 켜도 처음 즐겨찾기한 시각을 보존해 정렬 순서를 유지한다.
pub fn set_favorite(
    conn: &mut Connection,
    input: SetFavoriteInput,
    now: i64,
) -> Result<(), AppError> {
    let tx = conn.transaction()?;
    let note = active_note(&tx, input.id, NOTE_NOT_FOUND, NOTE_IN_TRASH)?;
    if note.is_favorite != input.favorite {
        let at = if input.favorite {
            Some(now.max(note.created_at))
        } else {
            None
        };
        db::notes::set_favorite(&tx, input.id, at)?;
    }
    tx.commit()?;
    Ok(())
}

/// 메모와 연결된 분류의 이름 경로, 본문의 링크를 읽어 상세 정보를 만든다.
pub(crate) fn read_note(conn: &Connection, id: i64) -> rusqlite::Result<Option<Note>> {
    let Some(mut note) = db::notes::find(conn, id)? else {
        return Ok(None);
    };
    note.links = super::note_links::links_of(conn, &note.body)?;
    let ids = db::notes::category_ids(conn, id)?;
    if ids.is_empty() {
        return Ok(Some(note));
    }
    let categories = db::categories::list_all(conn)?;
    note.categories = category_paths(&categories, ids);
    Ok(Some(note))
}

/// 분류 ID들을 이름 경로로 바꾸고 이름순으로 정렬한다.
pub(crate) fn category_paths(categories: &[Category], ids: Vec<i64>) -> Vec<CategoryPath> {
    let mut paths: Vec<CategoryPath> = ids
        .into_iter()
        .map(|id| category_path(categories, id))
        .collect();
    paths.sort_by(|a, b| {
        let a_names: Vec<String> = a.names.iter().map(|n| n.to_lowercase()).collect();
        let b_names: Vec<String> = b.names.iter().map(|n| n.to_lowercase()).collect();
        a_names.cmp(&b_names).then_with(|| a.id.cmp(&b.id))
    });
    paths
}

// 부모를 따라 이름을 모은 뒤 뒤집어 최상위부터 표시한다.
// 잘못된 부모 관계가 순환하더라도 방문한 ID에서 멈춘다.
fn category_path(categories: &[Category], id: i64) -> CategoryPath {
    let mut names = Vec::new();
    let mut current = Some(id);
    let mut visited = HashSet::new();
    while let Some(next) = current {
        if !visited.insert(next) {
            break;
        }
        let Some(category) = categories.iter().find(|c| c.id == next) else {
            break;
        };
        names.push(category.name.clone());
        current = category.parent_id;
    }
    names.reverse();
    CategoryPath { id, names }
}

const TEN_MINUTES_MS: i64 = 600_000;

/// 최초 삭제 시각만 기록해 반복 요청에도 기존 시각을 유지한다.
pub fn trash_note(conn: &mut Connection, id: i64, now: i64) -> Result<(), AppError> {
    let tx = conn.transaction()?;
    let note =
        db::notes::find(&tx, id)?.ok_or_else(|| AppError::NotFound(NOTE_NOT_FOUND.into()))?;
    if note.deleted_at.is_none() {
        db::notes::set_deleted_at(&tx, id, Some(now.max(note.created_at)))?;
    }
    tx.commit()?;
    Ok(())
}

/// 삭제 시각만 지워 연결과 열람 기록을 유지한다.
pub fn restore_note(conn: &mut Connection, id: i64) -> Result<(), AppError> {
    let tx = conn.transaction()?;
    let note =
        db::notes::find(&tx, id)?.ok_or_else(|| AppError::NotFound(NOTE_NOT_FOUND.into()))?;
    if note.deleted_at.is_some() {
        db::notes::set_deleted_at(&tx, id, None)?;
    }
    tx.commit()?;
    Ok(())
}

/// 휴지통 상태를 확인한 다음 자식 행과 메모를 순서대로 원자적으로 삭제한다.
pub fn delete_note_permanently(conn: &mut Connection, id: i64) -> Result<(), AppError> {
    let tx = conn.transaction()?;
    let note =
        db::notes::find(&tx, id)?.ok_or_else(|| AppError::NotFound(NOTE_NOT_FOUND.into()))?;
    if note.deleted_at.is_none() {
        return Err(AppError::NoteNotInTrash);
    }
    db::secrets::delete_note(&tx, id)?;
    db::notes::delete_views(&tx, id)?;
    db::notes::delete_links(&tx, id)?;
    if db::notes::delete_trashed(&tx, id)? != 1 {
        return Err(AppError::Internal(INTERNAL.into(), None));
    }
    tx.commit()?;
    Ok(())
}

/// 외래 키 순서대로 휴지통 전체를 삭제하고 메모 삭제 수를 반환한다.
pub fn empty_trash(conn: &mut Connection) -> Result<EmptyTrashResult, AppError> {
    let tx = conn.transaction()?;
    db::secrets::delete_trash(&tx)?;
    db::notes::delete_trash_views(&tx)?;
    db::notes::delete_trash_links(&tx)?;
    let deleted_count = db::notes::delete_all_trashed(&tx)?;
    tx.commit()?;
    Ok(EmptyTrashResult { deleted_count })
}

// 기록은 편의 기능이므로 실패 시 사용자 데이터 없이 단계와 SQLite 코드만 남긴다.
fn warn_view(stage: &str, error: &rusqlite::Error) {
    let code = error.sqlite_error().map(|value| value.extended_code);
    tracing::warn!(stage, ?code, "열람 기록 처리 실패");
}

/// 메모를 읽고 사용자의 직접 열람인 경우에만 중복을 피해 기록한다.
pub fn get_note(conn: &Connection, input: GetNoteInput, now: i64) -> Result<Note, AppError> {
    let note =
        read_note(conn, input.id)?.ok_or_else(|| AppError::NotFound(NOTE_NOT_FOUND.into()))?;
    if input.record_view && note.deleted_at.is_none() {
        match db::home::has_recent_view(conn, input.id, now.saturating_sub(TEN_MINUTES_MS)) {
            Ok(false) => {
                if let Err(error) = db::home::insert_view(conn, input.id, now) {
                    warn_view("insert", &error);
                }
            }
            Ok(true) => (),
            Err(error) => warn_view("lookup", &error),
        }
    }
    Ok(note)
}

/// 목록 종류에 맞는 메모 요약을 읽고 존재하지 않는 분류를 구분한다.
pub fn list_notes(conn: &Connection, list: ListRef) -> Result<Vec<NoteSummary>, AppError> {
    match list {
        ListRef::Category { category_id } => {
            if !db::categories::exists(conn, category_id)? {
                return Err(AppError::NotFound(CATEGORY_NOT_FOUND.into()));
            }
            Ok(db::notes::list_category(conn, category_id)?)
        }
        ListRef::Uncategorized => Ok(db::notes::list_uncategorized(conn)?),
        ListRef::Trash => Ok(db::notes::list_trash(conn)?),
        ListRef::Home => Err(AppError::Validation {
            message: INTERNAL.into(),
            field: None,
        }),
    }
}

/// 전체 선택과 기존 연결의 차이만 한 트랜잭션에서 반영한다.
pub fn set_note_categories(
    conn: &mut Connection,
    input: SetNoteCategoriesInput,
    now: i64,
) -> Result<Note, AppError> {
    let desired: HashSet<i64> = input.category_ids.into_iter().collect();
    let tx = conn.transaction()?;
    active_note(&tx, input.note_id, NOTE_NOT_FOUND, NOTE_IN_TRASH)?;
    for id in &desired {
        if !db::categories::exists(&tx, *id)? {
            return Err(AppError::NotFound(CATEGORY_NOT_FOUND.into()));
        }
    }
    let current: HashSet<i64> = db::notes::category_ids(&tx, input.note_id)?
        .into_iter()
        .collect();
    for id in current.difference(&desired) {
        db::notes::unlink_category(&tx, input.note_id, *id)?;
    }
    for id in desired.difference(&current) {
        db::notes::link_category(&tx, input.note_id, *id, now)?;
    }
    let note =
        read_note(&tx, input.note_id)?.ok_or_else(|| AppError::Internal(INTERNAL.into(), None))?;
    tx.commit()?;
    Ok(note)
}

/// 메모와 분류가 존재하고 휴지통 밖일 때 지정 연결만 제거한다.
pub fn remove_note_from_category(
    conn: &mut Connection,
    input: NoteCategoryInput,
) -> Result<(), AppError> {
    let tx = conn.transaction()?;
    active_note(&tx, input.note_id, NOTE_NOT_FOUND, NOTE_IN_TRASH)?;
    if !db::categories::exists(&tx, input.category_id)? {
        return Err(AppError::NotFound(CATEGORY_NOT_FOUND.into()));
    }
    db::notes::unlink_category(&tx, input.note_id, input.category_id)?;
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
#[path = "note_rename_tests.rs"]
mod rename_tests;

#[cfg(test)]
#[path = "notes_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "trash_tests.rs"]
mod trash_tests;
