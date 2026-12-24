use super::*;

// TC-TRASH-04 및 TC-NOTE-09: 반복 요청과 역행한 시계에서도 최초 삭제 시각을 지킨다.
#[test]
fn trash_restore_are_idempotent() {
    let mut conn = crate::db::open_in_memory_for_test();
    conn.execute(
        "INSERT INTO note(title,body,created_at,updated_at) VALUES('abc','',100,100)",
        [],
    )
    .unwrap();
    trash_note(&mut conn, 1, 50).unwrap();
    trash_note(&mut conn, 1, 200).unwrap();
    assert_eq!(
        db::notes::find(&conn, 1).unwrap().unwrap().deleted_at,
        Some(100)
    );
    restore_note(&mut conn, 1).unwrap();
    restore_note(&mut conn, 1).unwrap();
    assert_eq!(db::notes::find(&conn, 1).unwrap().unwrap().deleted_at, None);
}

// TC-TRASH-02: 복원 전후 메모와 연결, 열람 기록을 온전히 보존한다.
#[test]
fn restore_preserves_rows() {
    let mut conn = crate::db::open_in_memory_for_test();
    conn.execute_batch("INSERT INTO note(title,body,created_at,updated_at,favorited_at) VALUES('abc','body',1,2,3); INSERT INTO category(name,created_at,updated_at) VALUES('cat',1,1); INSERT INTO note_category VALUES(1,1,4); INSERT INTO note_view(note_id,viewed_at) VALUES(1,5)").unwrap();
    let before = snapshot(&conn);
    trash_note(&mut conn, 1, 10).unwrap();
    restore_note(&mut conn, 1).unwrap();
    assert_eq!(snapshot(&conn), before);
}

// 세 테이블의 모든 필드를 비교할 수 있도록 JSON 행을 수집한다.
fn snapshot(conn: &Connection) -> Vec<String> {
    let mut rows = Vec::new();
    for sql in ["SELECT json_array(id,title,body,created_at,updated_at,deleted_at,favorited_at) FROM note ORDER BY id", "SELECT json_array(note_id,category_id,created_at) FROM note_category ORDER BY note_id,category_id", "SELECT json_array(id,note_id,viewed_at) FROM note_view ORDER BY id"] {
        rows.extend(conn.prepare(sql).unwrap().query_map([], |r| r.get::<_, String>(0)).unwrap().map(Result::unwrap));
    }
    rows
}

// TC-TRASH-05, 06, 07: 휴지통만 지우고 남은 모든 행과 검색 색인을 보존한다.
#[test]
fn permanent_deletion_and_empty_trash() {
    let mut conn = crate::db::open_in_memory_for_test();
    conn.execute_batch("INSERT INTO category(name,created_at,updated_at) VALUES('cat',1,1); INSERT INTO note(title,body,created_at,updated_at) VALUES('keep','one',1,1),('delete','two',1,1),('trash','three',1,1); INSERT INTO note_category VALUES(1,1,1),(2,1,1),(3,1,1); INSERT INTO note_view(note_id,viewed_at) VALUES(1,1),(2,1),(3,1)").unwrap();
    assert_eq!(db::notes::delete_trashed(&conn, 1).unwrap(), 0);
    let original = snapshot(&conn);
    assert!(matches!(
        delete_note_permanently(&mut conn, 1),
        Err(AppError::NoteNotInTrash)
    ));
    assert_eq!(snapshot(&conn), original);
    trash_note(&mut conn, 2, 2).unwrap();
    trash_note(&mut conn, 3, 2).unwrap();
    let before_delete = snapshot(&conn);
    delete_note_permanently(&mut conn, 2).unwrap();
    assert_eq!(
        snapshot(&conn),
        vec![
            before_delete[0].clone(),
            before_delete[2].clone(),
            before_delete[3].clone(),
            before_delete[5].clone(),
            before_delete[6].clone(),
            before_delete[8].clone()
        ]
    );
    conn.execute(
        "INSERT INTO note_fts(note_fts, rank) VALUES('integrity-check', 1)",
        [],
    )
    .unwrap();
    assert_eq!(empty_trash(&mut conn).unwrap().deleted_count, 1);
    assert_eq!(empty_trash(&mut conn).unwrap().deleted_count, 0);
    let remaining = snapshot(&conn);
    assert_eq!(
        remaining,
        vec![
            original[0].clone(),
            original[3].clone(),
            original[6].clone()
        ]
    );
    conn.execute(
        "INSERT INTO note_fts(note_fts, rank) VALUES('integrity-check', 1)",
        [],
    )
    .unwrap();
}

// 삭제 트리거가 실패하면 두 삭제 경로 모두 자식 행과 검색 색인까지 되돌린다.
#[test]
fn delete_failure_rolls_back() {
    let mut conn = crate::db::open_in_memory_for_test();
    conn.execute_batch("INSERT INTO category(name,created_at,updated_at) VALUES('cat',1,1); INSERT INTO note(title,body,created_at,updated_at,deleted_at) VALUES('abc','body',1,1,2); INSERT INTO note_category VALUES(1,1,1); INSERT INTO note_view(note_id,viewed_at) VALUES(1,1); CREATE TRIGGER fail_delete BEFORE DELETE ON note BEGIN SELECT RAISE(ABORT,'failed'); END;").unwrap();
    let before = snapshot(&conn);
    assert!(delete_note_permanently(&mut conn, 1).is_err());
    assert_eq!(snapshot(&conn), before);
    assert!(empty_trash(&mut conn).is_err());
    assert_eq!(snapshot(&conn), before);
    conn.execute(
        "INSERT INTO note_fts(note_fts, rank) VALUES('integrity-check', 1)",
        [],
    )
    .unwrap();
}

// 없는 메모는 각 개별 동작에서 같은 오류를 반환한다.
#[test]
fn missing_note_errors() {
    let mut conn = crate::db::open_in_memory_for_test();
    for result in [
        trash_note(&mut conn, 99, 1),
        restore_note(&mut conn, 99),
        delete_note_permanently(&mut conn, 99),
    ] {
        assert!(matches!(result, Err(AppError::NotFound(message)) if message == NOTE_NOT_FOUND));
    }
}

// TC-TRASH-01: 이동한 메모는 분류, 미분류, 홈과 메모 수에서 빠지고 휴지통에만 남는다.
#[test]
fn trash_is_excluded_from_active_views() {
    let mut conn = crate::db::open_in_memory_for_test();
    conn.execute_batch("INSERT INTO category(name,created_at,updated_at) VALUES('cat',1,1); INSERT INTO note(title,body,created_at,updated_at,favorited_at) VALUES('abc','',1,1,1),('def','',1,1,NULL); INSERT INTO note_category VALUES(1,1,1); INSERT INTO note_view(note_id,viewed_at) VALUES(2,1)").unwrap();
    trash_note(&mut conn, 1, 2).unwrap();
    trash_note(&mut conn, 2, 2).unwrap();
    assert!(list_notes(&conn, ListRef::Category { category_id: 1 })
        .unwrap()
        .is_empty());
    assert!(list_notes(&conn, ListRef::Uncategorized)
        .unwrap()
        .is_empty());
    assert_eq!(list_notes(&conn, ListRef::Trash).unwrap().len(), 2);
    let home = crate::services::home::get_home(&conn, 2).unwrap();
    assert!(home.favorites.is_empty() && home.frequent.is_empty());
    assert_eq!(home.total_notes, 0);
    let sidebar = crate::services::categories::get_sidebar(&conn).unwrap();
    assert_eq!(
        (
            sidebar.uncategorized_count,
            sidebar.trash_count,
            sidebar.categories[0].note_count
        ),
        (0, 2, 0)
    );
}

// TC-TRASH-03: 휴지통에 있을 때 분류를 지우면 복원 후 남은 연결만 보인다.
#[test]
fn restore_after_category_deletion() {
    use crate::models::{DeleteCategoryInput, DeletionMode};
    let mut conn = crate::db::open_in_memory_for_test();
    conn.execute_batch("INSERT INTO category(name,created_at,updated_at) VALUES('a',1,1),('b',1,1); INSERT INTO note(title,body,created_at,updated_at) VALUES('abc','',1,1),('def','',1,1); INSERT INTO note_category VALUES(1,1,1),(1,2,1),(2,1,1)").unwrap();
    trash_note(&mut conn, 1, 2).unwrap();
    trash_note(&mut conn, 2, 2).unwrap();
    crate::services::categories::delete_category(
        &mut conn,
        DeleteCategoryInput {
            id: 1,
            mode: DeletionMode::WithDescendants,
        },
        3,
    )
    .unwrap();
    restore_note(&mut conn, 1).unwrap();
    restore_note(&mut conn, 2).unwrap();
    assert_eq!(
        list_notes(&conn, ListRef::Category { category_id: 2 })
            .unwrap()
            .iter()
            .map(|n| n.id)
            .collect::<Vec<_>>(),
        vec![1]
    );
    assert_eq!(
        list_notes(&conn, ListRef::Uncategorized)
            .unwrap()
            .iter()
            .map(|n| n.id)
            .collect::<Vec<_>>(),
        vec![2]
    );
}
