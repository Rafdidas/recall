use super::*;
use crate::models::ListRef;

// TC-APP-07: 저장 전에는 두 값이 없고 네 목록과 메모 ID를 덮어쓴 뒤 null로 되돌린다.
#[test]
fn state_round_trip() {
    let mut conn = crate::db::open_in_memory_for_test();
    assert_eq!(
        get_app_state(&conn).unwrap(),
        SavedAppState {
            last_list: None,
            last_note_id: None
        }
    );
    for list in [
        ListRef::Home,
        ListRef::Category { category_id: 42 },
        ListRef::Uncategorized,
        ListRef::Trash,
    ] {
        let input = SavedAppState {
            last_list: Some(list),
            last_note_id: Some(99),
        };
        save_app_state(&mut conn, input.clone(), 100).unwrap();
        assert_eq!(get_app_state(&conn).unwrap(), input);
    }
    let empty = SavedAppState {
        last_list: None,
        last_note_id: None,
    };
    save_app_state(&mut conn, empty.clone(), 101).unwrap();
    assert_eq!(get_app_state(&conn).unwrap(), empty);
    let values: Vec<String> = conn
        .prepare("SELECT value_json FROM app_state ORDER BY state_key")
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(values, ["null", "null"]);
    let rows: (i64, i64, i64) = conn
        .query_row(
            "SELECT count(*), min(updated_at), max(updated_at) FROM app_state",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
        )
        .unwrap();
    assert_eq!(rows, (2, 101, 101));
}

// TC-APP-07: 두 번째 키 쓰기가 실패하면 첫 키도 롤백하고 알 수 없는 JSON은 해당 값만 null로 읽는다.
#[test]
fn state_rollback_and_unknown_values() {
    let mut conn = crate::db::open_in_memory_for_test();
    let initial = SavedAppState {
        last_list: Some(ListRef::Home),
        last_note_id: Some(1),
    };
    save_app_state(&mut conn, initial.clone(), 1).unwrap();
    conn.execute_batch("CREATE TRIGGER fail_second BEFORE UPDATE ON app_state WHEN NEW.state_key = 'last_note_id' BEGIN SELECT RAISE(ABORT, 'failure'); END;").unwrap();
    assert!(save_app_state(
        &mut conn,
        SavedAppState {
            last_list: Some(ListRef::Trash),
            last_note_id: Some(2)
        },
        2
    )
    .is_err());
    assert_eq!(get_app_state(&conn).unwrap(), initial);
    conn.execute_batch("DROP TRIGGER fail_second; UPDATE app_state SET value_json = '{\"kind\":\"future\"}' WHERE state_key = 'last_list';").unwrap();
    assert_eq!(
        get_app_state(&conn).unwrap(),
        SavedAppState {
            last_list: None,
            last_note_id: Some(1)
        }
    );
    conn.execute_batch(
        "UPDATE app_state SET value_json = '\"future\"' WHERE state_key = 'last_note_id';",
    )
    .unwrap();
    assert_eq!(
        get_app_state(&conn).unwrap(),
        SavedAppState {
            last_list: None,
            last_note_id: None
        }
    );
}

// TC-APP-08: 허용 스킴과 호스트를 확인하고 잘못된 접두사와 스킴을 거부한다.
#[test]
fn url_validation() {
    for input in [
        "http://example.com",
        "https://example.com",
        "http://localhost",
        "http://127.0.0.1",
        "HTTPS://example.com",
    ] {
        assert!(validate_url(input).is_ok(), "{input}");
    }
    for input in [
        "",
        "http//a",
        "https:a.com",
        " https://example.com",
        "https://",
        "file:///C:/a.exe",
        "javascript:alert(1)",
        "ms-settings:",
    ] {
        assert!(
            matches!(validate_url(input), Err(AppError::InvalidUrl)),
            "{input}"
        );
    }
    assert_eq!(
        validate_url("https://한글.example/경로").unwrap().as_str(),
        "https://xn--bj0bj06e.example/%EA%B2%BD%EB%A1%9C"
    );
}
