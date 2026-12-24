use super::*;

// TC-HOME-03: 횟수, 최근 열람, ID 순과 10개 제한 및 30일 경계를 확인한다.
#[test]
fn frequent_order_and_boundary() {
    let conn = crate::db::open_in_memory_for_test();
    let now = THIRTY_DAYS_MS + 100;
    for id in 1..=14 {
        conn.execute(
            "INSERT INTO note(id,title,body,created_at,updated_at) VALUES(?1,'note','',1,1)",
            [id],
        )
        .unwrap();
        conn.execute(
            "INSERT INTO note_view(note_id,viewed_at) VALUES(?1,?2)",
            rusqlite::params![id, 100 + id],
        )
        .unwrap();
    }
    conn.execute_batch("UPDATE note SET favorited_at=2 WHERE id=13; UPDATE note SET deleted_at=2 WHERE id=14; INSERT INTO note_view(note_id,viewed_at) VALUES(1,100),(2,99)").unwrap();
    let home = get_home(&conn, now).unwrap();
    let ids: Vec<_> = home.frequent.iter().map(|n| n.id).collect();
    assert_eq!(ids, vec![1, 12, 11, 10, 9, 8, 7, 6, 5, 4]);
    assert_eq!(home.total_notes, 13);
    conn.execute(
        "DELETE FROM note_view WHERE note_id=2 AND viewed_at>=100",
        [],
    )
    .unwrap();
    assert!(!get_home(&conn, now)
        .unwrap()
        .frequent
        .iter()
        .any(|n| n.id == 2));
    conn.execute("UPDATE note_view SET viewed_at=112 WHERE note_id=11", [])
        .unwrap();
    let ids: Vec<_> = get_home(&conn, now)
        .unwrap()
        .frequent
        .iter()
        .map(|n| n.id)
        .collect();
    assert_eq!(&ids[1..3], &[12, 11]);
}

// TC-HOME-04: 즐겨찾기 최신순, 동시각 ID 순, 휴지통 제외를 확인한다.
#[test]
fn favorites_order() {
    let conn = crate::db::open_in_memory_for_test();
    conn.execute_batch("INSERT INTO note(title,body,created_at,updated_at,favorited_at,deleted_at) VALUES('a','',1,1,2,NULL),('b','',1,1,3,NULL),('c','',1,1,3,NULL),('d','',1,1,4,4)").unwrap();
    let home = get_home(&conn, 10).unwrap();
    assert_eq!(
        home.favorites.iter().map(|n| n.id).collect::<Vec<_>>(),
        vec![3, 2, 1]
    );
}

// 빈 홈과 새 결과 타입이 명령 계약의 JSON 모양을 따른다.
#[test]
fn empty_and_json() {
    let conn = crate::db::open_in_memory_for_test();
    assert_eq!(
        serde_json::to_value(get_home(&conn, 1).unwrap()).unwrap(),
        serde_json::json!({"favorites":[],"frequent":[],"totalNotes":0})
    );
    assert_eq!(
        serde_json::to_value(crate::models::EmptyTrashResult { deleted_count: 2 }).unwrap(),
        serde_json::json!({"deletedCount":2})
    );
    let input: crate::models::NoteIdInput =
        serde_json::from_value(serde_json::json!({"id":3})).unwrap();
    assert_eq!(
        serde_json::to_value(input).unwrap(),
        serde_json::json!({"id":3})
    );
}
