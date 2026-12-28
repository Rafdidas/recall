use super::*;

// 분류 경로는 최상위부터 정렬되고 부모 관계가 순환해도 끝난다.
#[test]
fn category_paths_are_sorted_and_cycles_terminate() {
    let c = crate::db::open_in_memory_for_test();
    c.execute_batch("INSERT INTO category(id,name,parent_id,created_at,updated_at) VALUES (1,'Root',NULL,1,1),(2,'Child',1,1,1),(3,'Leaf',2,1,1),(4,'alpha',NULL,1,1); INSERT INTO note(id,title,body,created_at,updated_at) VALUES(1,'a','',1,1); INSERT INTO note_category VALUES(1,3,1),(1,4,1);").unwrap();
    let paths = read_note(&c, 1).unwrap().unwrap().categories;
    assert_eq!(paths[0].names, vec!["alpha"]);
    assert_eq!(paths[1].names, vec!["Root", "Child", "Leaf"]);
    c.execute("UPDATE category SET parent_id=3 WHERE id=1", [])
        .unwrap();
    assert_eq!(read_note(&c, 1).unwrap().unwrap().categories.len(), 2);
}

fn create(
    c: &mut Connection,
    title: &str,
    body: &str,
    category_id: Option<i64>,
    now: i64,
) -> Result<Note, crate::error::AppError> {
    create_note(
        c,
        CreateNoteInput {
            title: title.into(),
            body: body.into(),
            category_id,
            new_secrets: vec![],
        },
        now,
    )
}

fn update(
    c: &mut Connection,
    id: i64,
    title: &str,
    body: &str,
    now: i64,
) -> Result<Note, crate::error::AppError> {
    update_note(
        c,
        UpdateNoteInput {
            id,
            title: title.into(),
            body: body.into(),
            new_secrets: vec![],
        },
        now,
    )
    .map(|result| result.note)
}

fn favorite(
    c: &mut Connection,
    id: i64,
    value: bool,
    now: i64,
) -> Result<(), crate::error::AppError> {
    set_favorite(
        c,
        SetFavoriteInput {
            id,
            favorite: value,
        },
        now,
    )
}

fn code(e: crate::error::AppError) -> String {
    serde_json::to_value(e).unwrap()["code"]
        .as_str()
        .unwrap()
        .into()
}

// TC-NOTE-01, TC-NOTE-04, TC-NOTE-05: 제목을 정리하고 본문과 분류를 보존하며 같은 제목도 별도 저장한다.
#[test]
fn creates_notes() {
    let mut c = crate::db::open_in_memory_for_test();
    c.execute(
        "INSERT INTO category(name,created_at,updated_at) VALUES('분류',1,1)",
        [],
    )
    .unwrap();
    let n = create(&mut c, "  제목  ", " \r\n본문\r\n ", Some(1), 10).unwrap();
    assert_eq!(
        (&n.title[..], &n.body[..], n.created_at, n.updated_at),
        ("제목", " \r\n본문\r\n ", 10, 10)
    );
    assert_eq!(n.categories[0].names, vec!["분류"]);
    let other = create(&mut c, "제목", "", Some(99), 11).unwrap();
    assert_ne!(n.id, other.id);
    assert!(other.body.is_empty());
    assert!(other.categories.is_empty());
}

// TC-NOTE-02, TC-NOTE-03: 제목 글자 수와 본문 바이트 수 경계를 검증한다.
#[test]
fn validates_limits() {
    let mut c = crate::db::open_in_memory_for_test();
    for title in ["  ".to_string(), "가".repeat(201)] {
        assert_eq!(
            code(create(&mut c, &title, "", None, 1).unwrap_err()),
            "VALIDATION"
        );
    }
    let title = format!("{}😀", "가".repeat(199));
    create(&mut c, &title, &"a".repeat(1_048_576), None, 1).unwrap();
    assert_eq!(
        code(create(&mut c, "ok", &"a".repeat(1_048_577), None, 1).unwrap_err()),
        "VALIDATION"
    );
    create(&mut c, "ok", &format!("{}a", "가".repeat(349_525)), None, 1).unwrap();
    assert_eq!(
        code(create(&mut c, "ok", &"가".repeat(349_526), None, 1).unwrap_err()),
        "VALIDATION"
    );
    assert_eq!(
        c.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
}

// TC-NOTE-06, TC-NOTE-07, TC-NOTE-09, TC-NOTE-10: 수정과 즐겨찾기의 보존·반복·시각 경계를 확인한다.
#[test]
fn updates_and_favorites() {
    let mut c = crate::db::open_in_memory_for_test();
    c.execute(
        "INSERT INTO category(name,created_at,updated_at) VALUES('분류',1,1)",
        [],
    )
    .unwrap();
    let n = create(&mut c, "oldword", "body", Some(1), 100).unwrap();
    let other = create(&mut c, "other", "", None, 100).unwrap();
    favorite(&mut c, n.id, true, 110).unwrap();
    favorite(&mut c, n.id, true, 120).unwrap();
    assert_eq!(
        c.query_row("SELECT favorited_at FROM note WHERE id=?1", [n.id], |r| r
            .get::<_, i64>(
            0
        ))
        .unwrap(),
        110
    );
    let n = update(&mut c, n.id, "newword", "content", 90).unwrap();
    assert_eq!(
        (
            n.created_at,
            n.updated_at,
            n.is_favorite,
            n.categories.len()
        ),
        (100, 100, true, 1)
    );
    c.execute_batch("CREATE TRIGGER no_update BEFORE UPDATE OF title,body ON note BEGIN SELECT RAISE(ABORT, 'unexpected update'); END;").unwrap();
    let n = update(&mut c, n.id, "newword", "content", 200).unwrap();
    assert_eq!(n.updated_at, 100);
    c.execute_batch("DROP TRIGGER no_update").unwrap();
    let n = update(&mut c, n.id, "newword", "changed", 200).unwrap();
    assert_eq!(n.updated_at, 200);
    assert_eq!(
        c.query_row(
            "SELECT count(*) FROM note_fts WHERE note_fts MATCH 'newword'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        1
    );
    assert_eq!(
        c.query_row(
            "SELECT count(*) FROM note_fts WHERE note_fts MATCH 'oldword'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        0
    );
    assert_eq!(
        db::notes::find(&c, other.id).unwrap().unwrap().title,
        "other"
    );
    favorite(&mut c, n.id, false, 220).unwrap();
    favorite(&mut c, n.id, true, 90).unwrap();
    assert_eq!(
        c.query_row("SELECT favorited_at FROM note WHERE id=?1", [n.id], |r| r
            .get::<_, i64>(
            0
        ))
        .unwrap(),
        100
    );
    favorite(&mut c, n.id, false, 230).unwrap();
    assert_eq!(
        c.query_row("SELECT favorited_at FROM note WHERE id=?1", [n.id], |r| {
            r.get::<_, Option<i64>>(0)
        })
        .unwrap(),
        None
    );
}

// TC-NOTE-08: 없는 메모와 휴지통 메모의 수정을 거절하고 원본을 보존한다.
#[test]
fn rejects_missing_and_trash() {
    let mut c = crate::db::open_in_memory_for_test();
    let n = create(&mut c, "제목", "제목", None, 1).unwrap();
    c.execute("UPDATE note SET deleted_at=2 WHERE id=?1", [n.id])
        .unwrap();
    assert_eq!(
        code(update(&mut c, 99, "a", "b", 3).unwrap_err()),
        "NOT_FOUND"
    );
    assert_eq!(
        code(update(&mut c, n.id, "a", "b", 3).unwrap_err()),
        "NOTE_IN_TRASH"
    );
    assert_eq!(
        code(favorite(&mut c, 99, true, 3).unwrap_err()),
        "NOT_FOUND"
    );
    assert_eq!(
        code(favorite(&mut c, n.id, true, 3).unwrap_err()),
        "NOTE_IN_TRASH"
    );
    assert_eq!(db::notes::find(&c, n.id).unwrap().unwrap().title, "제목");
}

// TC-NOTE-11: 분류 연결 실패 시 메모와 검색 색인도 롤백한다.
#[test]
fn rolls_back_failed_link() {
    let mut c = crate::db::open_in_memory_for_test();
    c.execute_batch("INSERT INTO category(name,created_at,updated_at) VALUES('분류',1,1); CREATE TRIGGER reject_link BEFORE INSERT ON note_category BEGIN SELECT RAISE(ABORT, 'fail'); END;").unwrap();
    assert_eq!(
        code(create(&mut c, "rollbackword", "", Some(1), 2).unwrap_err()),
        "INTERNAL"
    );
    assert_eq!(
        c.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        c.query_row(
            "SELECT count(*) FROM note_fts WHERE note_fts MATCH 'rollbackword'",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        0
    );
}

// 저장과 즐겨찾기는 같은 상태라도 각 동작에 맞는 오류 문구를 반환한다.
#[test]
fn error_messages_and_fields() {
    let mut c = crate::db::open_in_memory_for_test();
    let check = |e: AppError, code: &str, field: Option<&str>, message: &str| {
        let v = serde_json::to_value(e).unwrap();
        assert_eq!(
            v,
            serde_json::json!({"code": code, "field": field, "message": message})
        );
    };
    check(
        create(&mut c, "  ", "", None, 1).unwrap_err(),
        "VALIDATION",
        Some("title"),
        "제목을 입력하세요",
    );
    check(
        create(&mut c, &"가".repeat(201), "", None, 1).unwrap_err(),
        "VALIDATION",
        Some("title"),
        "제목은 200자까지 쓸 수 있습니다",
    );
    check(
        create(&mut c, "a", &"a".repeat(1_048_577), None, 1).unwrap_err(),
        "VALIDATION",
        Some("body"),
        "본문이 너무 깁니다. 1MB까지 저장할 수 있습니다",
    );
    check(
        update(&mut c, 99, " ", "", 1).unwrap_err(),
        "VALIDATION",
        Some("title"),
        "제목을 입력하세요",
    );
    check(
        update(&mut c, 99, &"가".repeat(201), "", 1).unwrap_err(),
        "VALIDATION",
        Some("title"),
        "제목은 200자까지 쓸 수 있습니다",
    );
    check(
        update(&mut c, 99, "a", &"a".repeat(1_048_577), 1).unwrap_err(),
        "VALIDATION",
        Some("body"),
        "본문이 너무 깁니다. 1MB까지 저장할 수 있습니다",
    );
    check(
        update(&mut c, 99, "a", "", 1).unwrap_err(),
        "NOT_FOUND",
        None,
        "이미 삭제된 메모입니다. 필요한 내용은 복사해 두세요",
    );
    check(
        favorite(&mut c, 99, true, 1).unwrap_err(),
        "NOT_FOUND",
        None,
        "이미 삭제된 메모입니다",
    );
    let n = create(&mut c, "a", "", None, 1).unwrap();
    c.execute("UPDATE note SET deleted_at=2 WHERE id=?1", [n.id])
        .unwrap();
    check(
        update(&mut c, n.id, "a", "", 3).unwrap_err(),
        "NOTE_IN_TRASH",
        None,
        "휴지통에 있는 메모라 저장할 수 없습니다. 필요한 내용은 복사해 두세요",
    );
    check(
        favorite(&mut c, n.id, true, 3).unwrap_err(),
        "NOTE_IN_TRASH",
        None,
        "휴지통에 있는 메모입니다. 복원한 뒤 다시 시도해 주세요",
    );
}

// TC-HOME-01: 9분 59초와 정확히 10분은 기록하지 않고 10분 1초 뒤에는 기록한다.
#[test]
fn view_boundary() {
    let mut c = crate::db::open_in_memory_for_test();
    let n = create(&mut c, "a", "", None, 1).unwrap();
    for now in [1_000_000, 1_599_000, 1_600_000, 1_601_000] {
        get_note(
            &c,
            GetNoteInput {
                id: n.id,
                record_view: true,
            },
            now,
        )
        .unwrap();
    }
    assert_eq!(
        c.query_row("SELECT count(*) FROM note_view", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
}

// TC-HOME-02: 기록하지 않는 열람과 휴지통 열람은 기록을 추가하지 않는다.
#[test]
fn view_disabled_and_trash() {
    let mut c = crate::db::open_in_memory_for_test();
    let n = create(&mut c, "a", "", None, 1).unwrap();
    get_note(
        &c,
        GetNoteInput {
            id: n.id,
            record_view: false,
        },
        10,
    )
    .unwrap();
    c.execute("UPDATE note SET deleted_at=2 WHERE id=?1", [n.id])
        .unwrap();
    assert!(get_note(
        &c,
        GetNoteInput {
            id: n.id,
            record_view: true
        },
        11
    )
    .unwrap()
    .deleted_at
    .is_some());
    assert_eq!(
        c.query_row("SELECT count(*) FROM note_view", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        0
    );
    assert_eq!(
        code(
            get_note(
                &c,
                GetNoteInput {
                    id: 99,
                    record_view: true
                },
                11
            )
            .unwrap_err()
        ),
        "NOT_FOUND"
    );
}

// 열람 기록 쓰기 실패는 메모 자체의 조회를 막지 않는다.
#[test]
fn failed_view_still_returns_note() {
    let mut c = crate::db::open_in_memory_for_test();
    let n = create(&mut c, "a", "b", None, 1).unwrap();
    c.execute_batch("CREATE TRIGGER reject_view BEFORE INSERT ON note_view BEGIN SELECT RAISE(ABORT, 'fail'); END;").unwrap();
    assert_eq!(
        get_note(
            &c,
            GetNoteInput {
                id: n.id,
                record_view: true
            },
            10
        )
        .unwrap(),
        n
    );
}

// 목록은 직접 연결, 미분류, 휴지통 조건과 시각·ID 내림차순을 따른다.
#[test]
fn lists_filter_and_sort() {
    let mut c = crate::db::open_in_memory_for_test();
    c.execute_batch("INSERT INTO category(id,name,parent_id,created_at,updated_at) VALUES(1,'root',NULL,1,1),(2,'child',1,1,1);").unwrap();
    let latest = create(&mut c, "latest", "body", Some(1), 12).unwrap();
    let a = create(&mut c, "a", "body", Some(1), 10).unwrap();
    let b = create(&mut c, "b", "body", Some(1), 10).unwrap();
    let child = create(&mut c, "child", "body", Some(2), 10).unwrap();
    let u = create(&mut c, "u", "body", None, 10).unwrap();
    let v = create(&mut c, "v", "body", None, 10).unwrap();
    let trash_latest = create(&mut c, "trash_latest", "body", None, 10).unwrap();
    let trash1 = create(&mut c, "trash1", "body", Some(1), 10).unwrap();
    let trash2 = create(&mut c, "trash2", "body", None, 10).unwrap();
    c.execute(
        "UPDATE note SET deleted_at=20 WHERE id IN (?1,?2)",
        [trash1.id, trash2.id],
    )
    .unwrap();
    c.execute(
        "UPDATE note SET deleted_at=30 WHERE id=?1",
        [trash_latest.id],
    )
    .unwrap();
    let ids = |list| {
        list_notes(&c, list)
            .unwrap()
            .into_iter()
            .map(|n| n.id)
            .collect::<Vec<_>>()
    };
    assert_eq!(
        ids(ListRef::Category { category_id: 1 }),
        vec![latest.id, b.id, a.id]
    );
    assert_eq!(ids(ListRef::Category { category_id: 2 }), vec![child.id]);
    assert_eq!(ids(ListRef::Uncategorized), vec![v.id, u.id]);
    assert_eq!(
        ids(ListRef::Trash),
        vec![trash_latest.id, trash2.id, trash1.id]
    );
    let missing =
        serde_json::to_value(list_notes(&c, ListRef::Category { category_id: 99 }).unwrap_err())
            .unwrap();
    assert_eq!(
        missing,
        serde_json::json!({"code":"NOT_FOUND","message":"이미 삭제된 분류입니다","field":null})
    );
    let home = serde_json::to_value(list_notes(&c, ListRef::Home).unwrap_err()).unwrap();
    assert_eq!(
        home,
        serde_json::json!({"code":"VALIDATION","message":"문제가 생겼습니다. 다시 시도해 주세요","field":null})
    );
}

// TC-CAT-05, TC-CAT-06, TC-CAT-07: 다중 연결, 차이 반영, 한 연결 제거와 미분류를 확인한다.
#[test]
fn category_links() {
    let mut c = crate::db::open_in_memory_for_test();
    c.execute_batch("INSERT INTO category(id,name,parent_id,created_at,updated_at) VALUES(1,'A',NULL,1,1),(2,'B',1,1,1),(3,'C',NULL,1,1);").unwrap();
    let n = create(&mut c, "제목", "본문", None, 10).unwrap();
    let set = |c: &mut Connection, ids: Vec<i64>| {
        set_note_categories(
            c,
            SetNoteCategoriesInput {
                note_id: n.id,
                category_ids: ids,
            },
            20,
        )
    };
    let note = set(&mut c, vec![1, 2, 2]).unwrap();
    assert_eq!(note.categories.len(), 2);
    let sidebar = crate::services::categories::get_sidebar(&c).unwrap();
    assert_eq!(sidebar.categories[0].note_count, 1);
    assert_eq!(sidebar.categories[0].children[0].note_count, 1);
    update(&mut c, n.id, "변경", "본문", 30).unwrap();
    for id in [1, 2] {
        assert_eq!(
            list_notes(&c, ListRef::Category { category_id: id }).unwrap()[0].title,
            "변경"
        );
    }
    let error = set(&mut c, vec![2, 999]).unwrap_err();
    assert_eq!(
        serde_json::to_value(error).unwrap(),
        serde_json::json!({"code":"NOT_FOUND","message":"이미 삭제된 분류입니다","field":null})
    );
    assert_eq!(db::notes::category_ids(&c, n.id).unwrap().len(), 2);
    set(&mut c, vec![2, 3]).unwrap();
    assert_eq!(
        c.query_row(
            "SELECT created_at FROM note_category WHERE note_id=?1 AND category_id=2",
            [n.id],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        20
    );
    remove_note_from_category(
        &mut c,
        NoteCategoryInput {
            note_id: n.id,
            category_id: 2,
        },
    )
    .unwrap();
    assert_eq!(db::notes::category_ids(&c, n.id).unwrap(), vec![3]);
    remove_note_from_category(
        &mut c,
        NoteCategoryInput {
            note_id: n.id,
            category_id: 3,
        },
    )
    .unwrap();
    assert_eq!(list_notes(&c, ListRef::Uncategorized).unwrap()[0].id, n.id);
}
// 휴지통 메모는 연결을 보존하고 사이드바 수에서 제외하며 삽입 실패는 해제도 되돌린다.
#[test]
fn category_links_trash_counts_and_rollback() {
    let mut c = crate::db::open_in_memory_for_test();
    c.execute_batch("INSERT INTO category(id,name,created_at,updated_at) VALUES(1,'A',1,1),(2,'B',1,1); INSERT INTO note(id,title,body,created_at,updated_at,deleted_at) VALUES(1,'T','',1,1,1),(2,'N','',1,1,NULL),(3,'U','',1,1,NULL); INSERT INTO note_category VALUES(1,1,1),(2,1,1);").unwrap();
    let expected = serde_json::json!({"code":"NOTE_IN_TRASH","message":"휴지통에 있는 메모입니다. 복원한 뒤 다시 시도해 주세요","field":null});
    assert_eq!(
        serde_json::to_value(
            set_note_categories(
                &mut c,
                SetNoteCategoriesInput {
                    note_id: 1,
                    category_ids: vec![]
                },
                2
            )
            .unwrap_err()
        )
        .unwrap(),
        expected
    );
    assert_eq!(
        serde_json::to_value(
            remove_note_from_category(
                &mut c,
                NoteCategoryInput {
                    note_id: 1,
                    category_id: 1
                }
            )
            .unwrap_err()
        )
        .unwrap(),
        expected
    );
    let sidebar = crate::services::categories::get_sidebar(&c).unwrap();
    assert_eq!(
        (
            sidebar.categories[0].note_count,
            sidebar.uncategorized_count,
            sidebar.trash_count
        ),
        (1, 1, 1)
    );
    c.execute_batch("CREATE TRIGGER fail_link BEFORE INSERT ON note_category BEGIN SELECT RAISE(ABORT, 'failure'); END;").unwrap();
    assert!(set_note_categories(
        &mut c,
        SetNoteCategoriesInput {
            note_id: 2,
            category_ids: vec![2]
        },
        2
    )
    .is_err());
    assert_eq!(db::notes::category_ids(&c, 2).unwrap(), vec![1]);
    assert_eq!(db::notes::category_ids(&c, 1).unwrap(), vec![1]);
}

// 하위에만 연결된 메모는 상위 분류 수에 더하지 않는다.
#[test]
fn sidebar_counts_only_direct_links() {
    let mut c = crate::db::open_in_memory_for_test();
    c.execute_batch("INSERT INTO category(id,name,parent_id,created_at,updated_at) VALUES(1,'A',NULL,1,1),(2,'B',1,1,1); INSERT INTO note(id,title,body,created_at,updated_at) VALUES(1,'N','',1,1); INSERT INTO note_category VALUES(1,2,1);").unwrap();
    let sidebar = crate::services::categories::get_sidebar(&c).unwrap();
    assert_eq!(
        (
            sidebar.categories[0].note_count,
            sidebar.categories[0].children[0].note_count
        ),
        (0, 1)
    );
    let error = remove_note_from_category(
        &mut c,
        NoteCategoryInput {
            note_id: 1,
            category_id: 999,
        },
    )
    .unwrap_err();
    assert_eq!(
        serde_json::to_value(error).unwrap(),
        serde_json::json!({"code":"NOT_FOUND","message":"이미 삭제된 분류입니다","field":null})
    );
    assert_eq!(db::notes::category_ids(&c, 1).unwrap(), vec![2]);
}
