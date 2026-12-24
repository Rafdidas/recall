use super::*;
use crate::{db, models::*};
use serde_json::json;

fn create(
    c: &mut rusqlite::Connection,
    name: &str,
    parent_id: Option<i64>,
) -> Result<Category, crate::error::AppError> {
    create_category(
        c,
        CreateCategoryInput {
            name: name.into(),
            parent_id,
        },
        10,
    )
}
fn err(error: crate::error::AppError, code: &str, message: &str, field: Option<&str>) {
    assert_eq!(
        serde_json::to_value(error).unwrap(),
        json!({"code":code,"message":message,"field":field})
    );
}
// TC-CAT-01: 최상위와 하위를 만들고 이름순 트리를 확인한다.
#[test]
fn tree() {
    let mut c = db::open_in_memory_for_test();
    let b = create(&mut c, "B", None).unwrap();
    let a = create(&mut c, "a", None).unwrap();
    create(&mut c, "child", Some(b.id)).unwrap();
    let sidebar = get_sidebar(&c).unwrap();
    assert_eq!(
        sidebar.categories.iter().map(|n| n.id).collect::<Vec<_>>(),
        vec![a.id, b.id]
    );
    assert_eq!(sidebar.categories[1].children[0].name, "child");
}
// TC-CAT-02, TC-CAT-03: 이름 검증과 위치별 대소문자 무시 중복을 확인한다.
#[test]
fn validation_and_duplicates() {
    let mut c = db::open_in_memory_for_test();
    err(
        create(&mut c, "  ", None).unwrap_err(),
        "VALIDATION",
        "분류 이름을 입력하세요",
        Some("name"),
    );
    err(
        create(&mut c, &"가".repeat(51), None).unwrap_err(),
        "VALIDATION",
        "분류 이름은 50자까지 쓸 수 있습니다",
        Some("name"),
    );
    let a = create(&mut c, "Dev", None).unwrap();
    err(
        create(&mut c, "dev", None).unwrap_err(),
        "DUPLICATE_NAME",
        "같은 위치에 같은 이름의 분류가 있습니다",
        None,
    );
    create(&mut c, "dev", Some(a.id)).unwrap();
    assert_eq!(
        rename_category(
            &mut c,
            RenameCategoryInput {
                id: a.id,
                name: "dev".into()
            },
            20
        )
        .unwrap()
        .name,
        "dev"
    );
    err(
        create(&mut c, "x", Some(999)).unwrap_err(),
        "NOT_FOUND",
        "이미 삭제된 분류입니다",
        None,
    );
    err(
        rename_category(
            &mut c,
            RenameCategoryInput {
                id: 999,
                name: "x".into(),
            },
            20,
        )
        .unwrap_err(),
        "NOT_FOUND",
        "이미 삭제된 분류입니다",
        None,
    );
    err(
        move_category(
            &mut c,
            MoveCategoryInput {
                id: 999,
                new_parent_id: None,
            },
            20,
        )
        .unwrap_err(),
        "NOT_FOUND",
        "이미 삭제된 분류입니다",
        None,
    );
}
// TC-CAT-04: 자기 자신과 손자로의 이동을 막고 최상위 이동을 허용한다.
#[test]
fn moves_and_noop() {
    let mut c = db::open_in_memory_for_test();
    let a = create(&mut c, "a", None).unwrap();
    let b = create(&mut c, "b", Some(a.id)).unwrap();
    let d = create(&mut c, "d", Some(b.id)).unwrap();
    for parent in [a.id, d.id] {
        err(
            move_category(
                &mut c,
                MoveCategoryInput {
                    id: a.id,
                    new_parent_id: Some(parent),
                },
                20,
            )
            .unwrap_err(),
            "INVALID_MOVE",
            "자기 자신이나 하위 분류 밑으로는 옮길 수 없습니다",
            None,
        );
    }
    move_category(
        &mut c,
        MoveCategoryInput {
            id: b.id,
            new_parent_id: None,
        },
        1,
    )
    .unwrap();
    rename_category(
        &mut c,
        RenameCategoryInput {
            id: a.id,
            name: "a".into(),
        },
        100,
    )
    .unwrap();
    move_category(
        &mut c,
        MoveCategoryInput {
            id: a.id,
            new_parent_id: None,
        },
        100,
    )
    .unwrap();
    assert_eq!(
        c.query_row("SELECT updated_at FROM category WHERE id=?1", [a.id], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        10
    );
    assert_eq!(
        c.query_row("SELECT updated_at FROM category WHERE id=?1", [b.id], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        10
    );
    rename_category(
        &mut c,
        RenameCategoryInput {
            id: a.id,
            name: "changed".into(),
        },
        100,
    )
    .unwrap();
    assert_eq!(
        c.query_row("SELECT updated_at FROM category WHERE id=?1", [a.id], |r| r
            .get::<_, i64>(0))
            .unwrap(),
        100
    );
}

// 이름과 위치 변경의 중복을 거부하고 입력 길이의 경계를 확인한다.
#[test]
fn conflicting_changes_and_name_boundary() {
    let mut c = db::open_in_memory_for_test();
    let a = create(&mut c, "Alpha", None).unwrap();
    let b = create(&mut c, "Beta", None).unwrap();
    let parent = create(&mut c, "Parent", None).unwrap();
    let child = create(&mut c, "alpha", Some(parent.id)).unwrap();
    let duplicate_message = "같은 위치에 같은 이름의 분류가 있습니다";
    err(
        rename_category(
            &mut c,
            RenameCategoryInput {
                id: b.id,
                name: "ALPHA".into(),
            },
            100,
        )
        .unwrap_err(),
        "DUPLICATE_NAME",
        duplicate_message,
        None,
    );
    err(
        move_category(
            &mut c,
            MoveCategoryInput {
                id: child.id,
                new_parent_id: None,
            },
            100,
        )
        .unwrap_err(),
        "DUPLICATE_NAME",
        duplicate_message,
        None,
    );
    err(
        move_category(
            &mut c,
            MoveCategoryInput {
                id: a.id,
                new_parent_id: Some(parent.id),
            },
            100,
        )
        .unwrap_err(),
        "DUPLICATE_NAME",
        duplicate_message,
        None,
    );
    err(
        move_category(
            &mut c,
            MoveCategoryInput {
                id: b.id,
                new_parent_id: Some(999),
            },
            100,
        )
        .unwrap_err(),
        "NOT_FOUND",
        "이미 삭제된 분류입니다",
        None,
    );
    let all = db::categories::list_all(&c).unwrap();
    assert!(all.contains(&a));
    assert!(all.contains(&b));
    assert!(all.contains(&child));
    let name = format!("{}😀", "한".repeat(49));
    assert_eq!(
        create(&mut c, &format!("  {name}  "), None).unwrap().name,
        name
    );
}

// TC-CAT-09: 여섯 이름 충돌 상황과 실제 삭제 결과를 함께 확인한다.
#[test]
fn rename_plan_and_delete() {
    for scenario in 0..6 {
        let mut c = db::open_in_memory_for_test();
        let target_name = if scenario == 3 { "개발" } else { "target" };
        let target = create(&mut c, target_name, None).unwrap();
        let name = match scenario {
            2 => format!("{}😀", "한".repeat(49)),
            3 => "개발".into(),
            5 => "alpha".into(),
            _ => "A".into(),
        };
        if scenario != 3 {
            create(&mut c, if scenario == 5 { "ALPHA" } else { &name }, None).unwrap();
        }
        if scenario == 1 {
            create(&mut c, "A (2)", None).unwrap();
        }
        let child = create(&mut c, &name, Some(target.id)).unwrap();
        let other = if scenario == 4 {
            Some(create(&mut c, "A (2)", Some(target.id)).unwrap())
        } else {
            None
        };
        let all = db::categories::list_all(&c).unwrap();
        let plan = plan_renames(&all, &target);
        let expected = match scenario {
            0 => "A (2)".into(),
            1 | 4 => "A (3)".into(),
            2 => format!("{} (2)", "한".repeat(46)),
            3 => "개발".into(),
            5 => "alpha (2)".into(),
            _ => unreachable!(),
        };
        if scenario == 3 {
            assert!(plan.is_empty());
        } else {
            assert_eq!(plan[0].to, expected);
        }
        delete_category(
            &mut c,
            DeleteCategoryInput {
                id: target.id,
                mode: DeletionMode::KeepChildren,
            },
            20,
        )
        .unwrap();
        let after = db::categories::list_all(&c).unwrap();
        let promoted = after.iter().find(|item| item.id == child.id).unwrap();
        assert_eq!(promoted.name, expected);
        assert_eq!(promoted.parent_id, None);
        assert!(promoted.name.chars().count() <= 50);
        if let Some(other) = other {
            assert_eq!(
                after.iter().find(|item| item.id == other.id).unwrap().name,
                "A (2)"
            );
        }
    }
}

type NoteRow = (i64, String, String, i64, i64, Option<i64>, Option<i64>);
type CategoryRow = (i64, String, Option<i64>, i64, i64);
type LinkRow = (i64, i64, i64);

// 모든 메모 컬럼을 기록해 삭제가 원본을 바꾸지 않는지 비교한다.
fn note_snapshot(c: &Connection) -> Vec<NoteRow> {
    let mut stmt = c.prepare("SELECT id,title,body,created_at,updated_at,deleted_at,favorited_at FROM note ORDER BY id").unwrap();
    stmt.query_map([], |r| {
        Ok((
            r.get(0)?,
            r.get(1)?,
            r.get(2)?,
            r.get(3)?,
            r.get(4)?,
            r.get(5)?,
            r.get(6)?,
        ))
    })
    .unwrap()
    .collect::<Result<_, _>>()
    .unwrap()
}

// 분류의 이름, 상위, 시각과 모든 연결을 롤백 전후에 비교한다.
fn category_snapshot(c: &Connection) -> (Vec<CategoryRow>, Vec<LinkRow>) {
    let mut categories = c
        .prepare("SELECT id,name,parent_id,created_at,updated_at FROM category ORDER BY id")
        .unwrap();
    let categories = categories
        .query_map([], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?))
        })
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    let mut links = c
        .prepare(
            "SELECT note_id,category_id,created_at FROM note_category ORDER BY note_id,category_id",
        )
        .unwrap();
    let links = links
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap();
    (categories, links)
}

// TC-CAT-08, TC-CAT-11: 미리보기는 읽기만 하고 하위 유지는 손자와 메모를 보존한다.
#[test]
fn preview_and_keep_children() {
    let mut c = db::open_in_memory_for_test();
    c.execute_batch("INSERT INTO category(id,name,parent_id,created_at,updated_at) VALUES(1,'Root',NULL,10,10),(2,'Child',1,10,10),(3,'Grand',2,10,10),(4,'Child',NULL,10,10); INSERT INTO note(id,title,body,created_at,updated_at,deleted_at,favorited_at) VALUES(1,'a','b',10,11,NULL,12),(2,'trash','b',10,10,12,13),(3,'other','',10,10,NULL,NULL); INSERT INTO note_category VALUES(1,1,10),(1,2,10),(1,3,10),(2,1,10),(2,2,10),(3,4,10);").unwrap();
    let before_notes = note_snapshot(&c);
    let before = category_snapshot(&c);
    let preview = preview_category_deletion(&c, 1).unwrap();
    assert_eq!(
        (
            preview.name.as_str(),
            preview.child_count,
            preview.descendant_count,
            preview.linked_note_count,
            preview.linked_note_count_with_descendants
        ),
        ("Root", 1, 2, 1, 1)
    );
    assert_eq!(
        preview.renames_if_keep_children,
        vec![CategoryRename {
            id: 2,
            from: "Child".into(),
            to: "Child (2)".into()
        }]
    );
    assert_eq!(category_snapshot(&c), before);
    delete_category(
        &mut c,
        DeleteCategoryInput {
            id: 1,
            mode: DeletionMode::KeepChildren,
        },
        100,
    )
    .unwrap();
    let after = category_snapshot(&c);
    assert_eq!(
        after.0,
        vec![
            (2, "Child (2)".into(), None, 10, 100),
            (3, "Grand".into(), Some(2), 10, 10),
            (4, "Child".into(), None, 10, 10)
        ]
    );
    assert_eq!(
        after.1,
        vec![(1, 2, 10), (1, 3, 10), (2, 2, 10), (3, 4, 10)]
    );
    assert_eq!(note_snapshot(&c), before_notes);
}

// TC-CAT-10: 3단계 하위까지 삭제해도 메모 원본은 남고 연결이 없으면 미분류다.
#[test]
fn delete_descendants_preserves_notes() {
    let mut c = db::open_in_memory_for_test();
    c.execute_batch("INSERT INTO category(id,name,parent_id,created_at,updated_at) VALUES(1,'A',NULL,1,1),(2,'B',1,1,1),(3,'C',2,1,1),(4,'D',NULL,1,1); INSERT INTO note(id,title,body,created_at,updated_at,deleted_at,favorited_at) VALUES(1,'a','b',1,2,NULL,3),(2,'trash','b',1,1,2,3),(3,'other','',1,1,NULL,NULL); INSERT INTO note_category VALUES(1,1,1),(1,3,1),(2,2,1),(3,4,1);").unwrap();
    let notes = note_snapshot(&c);
    delete_category(
        &mut c,
        DeleteCategoryInput {
            id: 1,
            mode: DeletionMode::WithDescendants,
        },
        5,
    )
    .unwrap();
    assert_eq!(note_snapshot(&c), notes);
    assert_eq!(category_snapshot(&c).1, vec![(3, 4, 1)]);
    assert_eq!(
        crate::services::notes::list_notes(&c, ListRef::Uncategorized).unwrap()[0].id,
        1
    );
    assert_eq!(db::categories::list_all(&c).unwrap().len(), 1);
}

// 어느 방식이든 삭제 도중 트리거가 실패하면 분류와 연결이 모두 되돌아간다.
#[test]
fn deletion_rolls_back_both_modes() {
    for mode in [DeletionMode::KeepChildren, DeletionMode::WithDescendants] {
        let mut c = db::open_in_memory_for_test();
        c.execute_batch("INSERT INTO category(id,name,parent_id,created_at,updated_at) VALUES(1,'A',NULL,1,1),(2,'B',1,1,1),(3,'C',2,1,1); INSERT INTO note(id,title,body,created_at,updated_at,deleted_at) VALUES(1,'a','b',1,1,NULL),(2,'trash','',1,1,2); INSERT INTO note_category VALUES(1,1,1),(1,2,1),(2,3,1); CREATE TRIGGER fail_category BEFORE DELETE ON category WHEN OLD.id=1 BEGIN SELECT RAISE(ABORT,'failure'); END;").unwrap();
        let before = category_snapshot(&c);
        let error = delete_category(&mut c, DeleteCategoryInput { id: 1, mode }, 100).unwrap_err();
        assert_eq!(serde_json::to_value(error).unwrap()["code"], "INTERNAL");
        assert_eq!(category_snapshot(&c), before);
    }
}

// 없는 분류는 미리보기와 두 삭제 방식에서 같은 오류를 반환한다.
#[test]
fn missing_deletion_target() {
    let mut c = db::open_in_memory_for_test();
    err(
        preview_category_deletion(&c, 99).unwrap_err(),
        "NOT_FOUND",
        "이미 삭제된 분류입니다",
        None,
    );
    for mode in [DeletionMode::KeepChildren, DeletionMode::WithDescendants] {
        err(
            delete_category(&mut c, DeleteCategoryInput { id: 99, mode }, 1).unwrap_err(),
            "NOT_FOUND",
            "이미 삭제된 분류입니다",
            None,
        );
    }
}
