use crate::{
    db,
    error::{AppError, CATEGORY_NAME_REQUIRED, CATEGORY_NAME_TOO_LONG, CATEGORY_NOT_FOUND},
    models::{
        Category, CategoryDeletionPreview, CategoryNode, CategoryRename, CreateCategoryInput,
        DeleteCategoryInput, DeletionMode, MoveCategoryInput, RenameCategoryInput, Sidebar,
    },
};
use rusqlite::Connection;
use std::collections::HashSet;

// 공백과 길이를 검사해 정리된 이름만 저장한다.
fn validate_name(name: &str) -> Result<String, AppError> {
    let name = name.trim();
    let error = if name.is_empty() {
        Some(CATEGORY_NAME_REQUIRED)
    } else if name.chars().count() > 50 {
        Some(CATEGORY_NAME_TOO_LONG)
    } else {
        None
    };
    if let Some(message) = error {
        return Err(AppError::Validation {
            message: message.into(),
            field: Some("name"),
        });
    }
    Ok(name.into())
}

// 같은 위치의 이름을 유니코드 소문자로 비교한다.
fn duplicate(all: &[Category], name: &str, parent: Option<i64>, except: Option<i64>) -> bool {
    all.iter().any(|c| {
        c.parent_id == parent
            && Some(c.id) != except
            && c.name.to_lowercase() == name.to_lowercase()
    })
}

// DB 고유 제약도 같은 이름 오류로 바꾼다.
fn unique_error(error: rusqlite::Error) -> AppError {
    if error
        .sqlite_error()
        .is_some_and(|e| e.extended_code == rusqlite::ffi::SQLITE_CONSTRAINT_UNIQUE)
    {
        AppError::DuplicateName
    } else {
        error.into()
    }
}

// 존재하지 않는 상위 분류를 구분한다.
fn check_parent(all: &[Category], parent: Option<i64>) -> Result<(), AppError> {
    if parent.is_some_and(|id| !all.iter().any(|c| c.id == id)) {
        return Err(AppError::NotFound(CATEGORY_NOT_FOUND.into()));
    }
    Ok(())
}

// 부모 사슬을 따라 이동 가능 여부를 검사하며 순환에서도 종료한다.
fn is_descendant(all: &[Category], id: i64, parent: Option<i64>) -> bool {
    let mut current = parent;
    let mut visited = HashSet::new();
    while let Some(value) = current {
        if value == id {
            return true;
        }
        if !visited.insert(value) {
            break;
        }
        current = all.iter().find(|c| c.id == value).and_then(|c| c.parent_id);
    }
    false
}

// 같은 부모의 자식들을 정렬하고 방문한 노드는 다시 탐색하지 않는다.
fn nodes(
    all: &[Category],
    counts: &[(i64, i64)],
    parent: Option<i64>,
    visited: &mut HashSet<i64>,
) -> Vec<CategoryNode> {
    let mut children: Vec<_> = all.iter().filter(|c| c.parent_id == parent).collect();
    children.sort_by(|a, b| {
        a.name
            .to_lowercase()
            .cmp(&b.name.to_lowercase())
            .then(a.id.cmp(&b.id))
    });
    children
        .into_iter()
        .filter_map(|c| {
            if !visited.insert(c.id) {
                return None;
            }
            Some(CategoryNode {
                id: c.id,
                name: c.name.clone(),
                parent_id: c.parent_id,
                note_count: counts
                    .iter()
                    .find(|(id, _)| *id == c.id)
                    .map_or(0, |(_, count)| *count),
                children: nodes(all, counts, Some(c.id), visited),
            })
        })
        .collect()
}

/// 전체 분류와 직접 연결 수로 사이드바 트리를 구성한다.
pub fn get_sidebar(conn: &Connection) -> Result<Sidebar, AppError> {
    let all = db::categories::list_all(conn)?;
    let counts = db::categories::counts(conn)?;
    let (uncategorized_count, trash_count) = db::notes::sidebar_counts(conn)?;
    Ok(Sidebar {
        categories: nodes(&all, &counts, None, &mut HashSet::new()),
        uncategorized_count,
        trash_count,
    })
}

/// 이름과 상위를 검증한 후 분류를 생성한다.
pub fn create_category(
    conn: &mut Connection,
    input: CreateCategoryInput,
    now: i64,
) -> Result<Category, AppError> {
    let name = validate_name(&input.name)?;
    let tx = conn.transaction()?;
    let all = db::categories::list_all(&tx)?;
    check_parent(&all, input.parent_id)?;
    if duplicate(&all, &name, input.parent_id, None) {
        return Err(AppError::DuplicateName);
    }
    let id = db::categories::insert(&tx, &name, input.parent_id, now).map_err(unique_error)?;
    tx.commit()?;
    Ok(Category {
        id,
        name,
        parent_id: input.parent_id,
    })
}

/// 이름이 실제로 바뀔 때만 분류와 수정 시각을 갱신한다.
pub fn rename_category(
    conn: &mut Connection,
    input: RenameCategoryInput,
    now: i64,
) -> Result<Category, AppError> {
    let name = validate_name(&input.name)?;
    let tx = conn.transaction()?;
    let all = db::categories::list_all(&tx)?;
    let mut target = all
        .iter()
        .find(|c| c.id == input.id)
        .cloned()
        .ok_or_else(|| AppError::NotFound(CATEGORY_NOT_FOUND.into()))?;
    if target.name != name {
        if duplicate(&all, &name, target.parent_id, Some(target.id)) {
            return Err(AppError::DuplicateName);
        }
        db::categories::update(&tx, target.id, &name, target.parent_id, now)
            .map_err(unique_error)?;
        target.name = name;
    }
    tx.commit()?;
    Ok(target)
}

/// 순환과 중복을 검사하고 위치가 바뀔 때만 갱신한다.
pub fn move_category(
    conn: &mut Connection,
    input: MoveCategoryInput,
    now: i64,
) -> Result<Category, AppError> {
    let tx = conn.transaction()?;
    let all = db::categories::list_all(&tx)?;
    let mut target = all
        .iter()
        .find(|c| c.id == input.id)
        .cloned()
        .ok_or_else(|| AppError::NotFound(CATEGORY_NOT_FOUND.into()))?;
    check_parent(&all, input.new_parent_id)?;
    if is_descendant(&all, target.id, input.new_parent_id) {
        return Err(AppError::InvalidMove);
    }
    if target.parent_id != input.new_parent_id {
        if duplicate(&all, &target.name, input.new_parent_id, Some(target.id)) {
            return Err(AppError::DuplicateName);
        }
        db::categories::update(&tx, target.id, &target.name, input.new_parent_id, now)
            .map_err(unique_error)?;
        target.parent_id = input.new_parent_id;
    }
    tx.commit()?;
    Ok(target)
}

// 같은 상위의 자식을 이름과 ID 순으로 처리한다.
fn sorted_children(all: &[Category], parent: i64) -> Vec<Category> {
    let mut children: Vec<_> = all
        .iter()
        .filter(|c| c.parent_id == Some(parent))
        .cloned()
        .collect();
    children.sort_by(|a, b| {
        a.name
            .to_lowercase()
            .cmp(&b.name.to_lowercase())
            .then(a.id.cmp(&b.id))
    });
    children
}

// 너비 우선으로 자손을 모아 뒤집으면 자식이 부모보다 먼저 삭제된다.
fn descendants(all: &[Category], id: i64) -> Vec<i64> {
    let mut ids = vec![id];
    let mut visited = HashSet::from([id]);
    let mut index = 0;
    while index < ids.len() {
        let parent = ids[index];
        for child in all.iter().filter(|c| c.parent_id == Some(parent)) {
            if visited.insert(child.id) {
                ids.push(child.id);
            }
        }
        index += 1;
    }
    ids
}

// 접미어를 포함해 50글자를 넘지 않는 후보를 만든다.
fn candidate_name(name: &str, number: usize) -> String {
    let suffix = format!(" ({number})");
    let prefix: String = name
        .chars()
        .take(50_usize.saturating_sub(suffix.chars().count()))
        .collect();
    format!("{prefix}{suffix}")
}

// 새 위치의 기존 이름과 올라오는 모든 원래 이름을 예약해 충돌을 피한다.
fn plan_renames(all: &[Category], target: &Category) -> Vec<CategoryRename> {
    let children = sorted_children(all, target.id);
    let occupied: HashSet<String> = all
        .iter()
        .filter(|c| c.parent_id == target.parent_id && c.id != target.id)
        .map(|c| c.name.to_lowercase())
        .collect();
    let mut reserved = occupied.clone();
    reserved.extend(children.iter().map(|c| c.name.to_lowercase()));
    let mut result = Vec::new();
    for child in children {
        if !occupied.contains(&child.name.to_lowercase()) {
            continue;
        }
        let mut number = 2;
        loop {
            let name = candidate_name(&child.name, number);
            if reserved.insert(name.to_lowercase()) {
                result.push(CategoryRename {
                    id: child.id,
                    from: child.name,
                    to: name,
                });
                break;
            }
            number += 1;
        }
    }
    result
}

/// 미리보기는 분류와 활성 연결을 읽기만 하며 메모 중복을 제거한다.
pub fn preview_category_deletion(
    conn: &Connection,
    id: i64,
) -> Result<CategoryDeletionPreview, AppError> {
    let all = db::categories::list_all(conn)?;
    let target = all
        .iter()
        .find(|c| c.id == id)
        .ok_or_else(|| AppError::NotFound(CATEGORY_NOT_FOUND.into()))?;
    let ids = descendants(&all, id);
    let links = db::categories::active_note_links(conn)?;
    let direct: HashSet<_> = links
        .iter()
        .filter(|(category, _)| *category == id)
        .map(|(_, note)| *note)
        .collect();
    let affected: HashSet<_> = links
        .iter()
        .filter(|(category, _)| ids.contains(category))
        .map(|(_, note)| *note)
        .collect();
    Ok(CategoryDeletionPreview {
        name: target.name.clone(),
        child_count: sorted_children(&all, id).len(),
        descendant_count: ids.len() - 1,
        linked_note_count: direct.len() as i64,
        linked_note_count_with_descendants: affected.len() as i64,
        renames_if_keep_children: plan_renames(&all, target),
    })
}

/// 현재 트리를 다시 읽고 선택한 방식으로 연결과 분류를 원자적으로 정리한다.
pub fn delete_category(
    conn: &mut Connection,
    input: DeleteCategoryInput,
    now: i64,
) -> Result<(), AppError> {
    let tx = conn.transaction()?;
    let all = db::categories::list_all(&tx)?;
    let target = all
        .iter()
        .find(|c| c.id == input.id)
        .ok_or_else(|| AppError::NotFound(CATEGORY_NOT_FOUND.into()))?;
    match input.mode {
        DeletionMode::KeepChildren => {
            let renames = plan_renames(&all, target);
            db::categories::set_temporary_name(&tx, target.id, &format!("\u{1}{}", target.id))?;
            for child in sorted_children(&all, target.id) {
                let name = renames
                    .iter()
                    .find(|r| r.id == child.id)
                    .map_or(&child.name, |r| &r.to);
                db::categories::update(&tx, child.id, name, target.parent_id, now)?;
            }
            db::categories::unlink_all(&tx, target.id)?;
            db::categories::delete(&tx, target.id)?;
        }
        DeletionMode::WithDescendants => {
            let ids = descendants(&all, target.id);
            for id in &ids {
                db::categories::unlink_all(&tx, *id)?;
            }
            for id in ids.iter().rev() {
                db::categories::delete(&tx, *id)?;
            }
        }
    }
    tx.commit()?;
    Ok(())
}

#[cfg(test)]
#[path = "categories_tests.rs"]
mod tests;
