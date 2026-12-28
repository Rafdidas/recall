use super::*;
use crate::{
    models::{CreateNoteInput, SearchInput, UpdateNoteInput},
    services::{notes, search},
};
fn setup() -> Connection {
    let c = db::open_in_memory_for_test();
    let key = crypto::new_key().unwrap();
    let row = db::vault::VaultRow {
        windows_blob: crate::platform::dpapi::protect(key.as_ref()).unwrap(),
        recovery_blob: vec![0; 48],
        recovery_nonce: vec![0; 24],
        recovery_salt: vec![0; 16],
        kdf_memory_kib: 32,
        kdf_iterations: 2,
        created_at: 1,
        updated_at: 1,
    };
    db::vault::insert(&c, &row).unwrap();
    c
}
fn temp(id: i64) -> String {
    mark(id).replacen(SAVED, &TEMP.to_string(), 1)
}
fn new(id: i64, value: &str) -> NewSecret {
    NewSecret {
        temp_id: id,
        value: value.into(),
    }
}
fn create(
    c: &mut Connection,
    body: &str,
    values: Vec<NewSecret>,
) -> Result<crate::models::Note, AppError> {
    notes::create_note(
        c,
        CreateNoteInput {
            title: "제목".into(),
            body: body.into(),
            category_id: None,
            new_secrets: values,
        },
        10,
    )
}
fn update(
    c: &mut Connection,
    id: i64,
    body: &str,
    values: Vec<NewSecret>,
) -> Result<crate::models::Note, AppError> {
    notes::update_note(
        c,
        UpdateNoteInput {
            id,
            title: "제목".into(),
            body: body.into(),
            new_secrets: values,
        },
        20,
    )
    .map(|result| result.note)
}
fn count(c: &Connection) -> i64 {
    c.query_row("SELECT count(*) FROM secret", [], |r| r.get(0))
        .unwrap()
}

fn pending(c: &Connection) -> Option<String> {
    db::app::get(c, db::app::StateKey::CleanupPending).unwrap()
}

fn clear_pending(c: &Connection) {
    c.execute(
        "DELETE FROM app_state WHERE state_key='cleanup_pending'",
        [],
    )
    .unwrap();
}

/// TC-SEC-17 분리된 값을 다시 본문에 넣으면 시작 정리 뒤에도 남는다.
#[test]
fn reattached_value_survives_startup_cleanup() {
    let mut c = setup();
    let note = create(&mut c, &temp(1), vec![new(1, "값")]).unwrap();
    let id = marks(&note.body)[0].id;
    update(&mut c, note.id, "제거", vec![]).unwrap();
    update(&mut c, note.id, &note.body, vec![]).unwrap();
    delete_detached(&c).unwrap();
    assert_eq!(reveal(&c, id).unwrap().value, "값");
}

/// TC-SEC-10 새 값이 있는 생성과 수정만 정리 필요 표시를 남긴다.
#[test]
fn cleanup_pending_follows_new_values() {
    let mut c = setup();
    let plain = create(&mut c, "보통 본문", vec![]).unwrap();
    assert_eq!(pending(&c), None);
    update(&mut c, plain.id, "일반 수정", vec![]).unwrap();
    assert_eq!(pending(&c), None);
    let note = create(&mut c, &temp(1), vec![new(1, "값")]).unwrap();
    assert_eq!(pending(&c).as_deref(), Some("true"));
    clear_pending(&c);
    update(&mut c, note.id, &temp(2), vec![new(2, "새 값")]).unwrap();
    assert_eq!(pending(&c).as_deref(), Some("true"));
    clear_pending(&c);
    assert!(matches!(
        update(
            &mut c,
            note.id,
            &format!("{}{}", temp(3), mark(999)),
            vec![new(3, "값")]
        ),
        Err(AppError::Validation {
            field: Some("body"),
            ..
        })
    ));
    assert_eq!(pending(&c), None);
}

/// TC-SEC-18 휴지통 비우기는 휴지통 밖 메모의 값을 보존한다.
#[test]
fn empty_trash_preserves_active_secrets() {
    let mut c = setup();
    let active = create(&mut c, &temp(1), vec![new(1, "보존")]).unwrap();
    let trash = create(&mut c, &temp(2), vec![new(2, "삭제")]).unwrap();
    let active_id = marks(&active.body)[0].id;
    let trash_id = marks(&trash.body)[0].id;
    notes::trash_note(&mut c, trash.id, 30).unwrap();
    notes::empty_trash(&mut c).unwrap();
    assert_eq!(reveal(&c, active_id).unwrap().value, "보존");
    assert!(matches!(
        reveal(&c, trash_id),
        Err(AppError::SecretUnreadable)
    ));
}

/// TC-SEC-17 시작 정리는 본문에 남아 있는 값을 지우지 않는다.
#[test]
fn startup_cleanup_preserves_attached_values() {
    let mut c = setup();
    let active = create(&mut c, &temp(1), vec![new(1, "보존")]).unwrap();
    let detached = create(&mut c, &temp(2), vec![new(2, "제거")]).unwrap();
    let active_id = marks(&active.body)[0].id;
    let detached_id = marks(&detached.body)[0].id;
    update(&mut c, detached.id, "제거", vec![]).unwrap();
    delete_detached(&c).unwrap();
    assert_eq!(reveal(&c, active_id).unwrap().value, "보존");
    assert!(matches!(
        reveal(&c, detached_id),
        Err(AppError::SecretUnreadable)
    ));
}

/// TC-SEC-12 같은 임시 번호를 두 번 전달하면 거절한다.
#[test]
fn duplicate_temp_id_is_rejected() {
    let mut c = setup();
    assert!(
        matches!(create(&mut c, &temp(1), vec![new(1, "하나"), new(1, "둘")]), Err(AppError::Validation { field: Some("body"), message }) if message == MISSING)
    );
    assert_eq!(count(&c), 0);
}

/// TC-SEC-12 본문에 없는 새 값은 거절한다.
#[test]
fn unused_temp_id_is_rejected() {
    let mut c = setup();
    assert!(
        matches!(create(&mut c, &temp(1), vec![new(1, "하나"), new(2, "둘")]), Err(AppError::Validation { field: Some("body"), message }) if message == MISSING)
    );
    assert_eq!(count(&c), 0);
}

/// TC-SEC-11 암호문을 추가한 뒤 실패해도 기존 메모와 모든 관련 행이 그대로다.
#[test]
fn failed_update_rolls_back_every_row() {
    let mut c = setup();
    let note = create(&mut c, &temp(1), vec![new(1, "기존")]).unwrap();
    let id = marks(&note.body)[0].id;
    update(&mut c, note.id, "분리", vec![]).unwrap();
    clear_pending(&c);
    let before_note = db::notes::find(&c, note.id).unwrap().unwrap();
    let before_secret: (i64, Vec<u8>, Vec<u8>, i64, Option<i64>) = c
        .query_row(
            "SELECT note_id,nonce,ciphertext,created_at,detached_at FROM secret WHERE id=?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .unwrap();
    let result = notes::update_note(
        &mut c,
        UpdateNoteInput {
            id: note.id,
            title: "바뀐 제목".into(),
            body: format!("{}{}{}", mark(id), temp(2), mark(999)),
            new_secrets: vec![new(2, "새 값")],
        },
        30,
    );
    assert!(
        matches!(result, Err(AppError::Validation { field: Some("body"), message }) if message == MISSING)
    );
    let after_note = db::notes::find(&c, note.id).unwrap().unwrap();
    assert_eq!(
        (&after_note.title, &after_note.body, after_note.updated_at),
        (
            &before_note.title,
            &before_note.body,
            before_note.updated_at
        )
    );
    let after_secret: (i64, Vec<u8>, Vec<u8>, i64, Option<i64>) = c
        .query_row(
            "SELECT note_id,nonce,ciphertext,created_at,detached_at FROM secret WHERE id=?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .unwrap();
    assert_eq!(after_secret, before_secret);
    assert_eq!(count(&c), 1);
    assert_eq!(pending(&c), None);
}

/// TC-SEC-17 분리 시각은 생성 시각보다 이르지 않고 이미 기록한 시각을 유지한다.
#[test]
fn detached_timestamp_is_stable() {
    let mut c = setup();
    let note = create(&mut c, &temp(1), vec![new(1, "값")]).unwrap();
    let id = marks(&note.body)[0].id;
    notes::update_note(
        &mut c,
        UpdateNoteInput {
            id: note.id,
            title: "제목".into(),
            body: "제거".into(),
            new_secrets: vec![],
        },
        5,
    )
    .unwrap();
    let at = |c: &Connection| {
        c.query_row("SELECT detached_at FROM secret WHERE id=?1", [id], |r| {
            r.get::<_, Option<i64>>(0)
        })
        .unwrap()
    };
    assert_eq!(at(&c), Some(10));
    update(&mut c, note.id, "다시 저장", vec![]).unwrap();
    assert_eq!(at(&c), Some(10));
}

/// TC-SEC-20 표시의 한 자리와 두 자리 번호는 일반 숫자로 검색되지 않는다.
#[test]
fn marker_numbers_are_not_searchable() {
    let mut c = setup();
    c.execute(
        "INSERT INTO sqlite_sequence(name,seq) VALUES('secret',11)",
        [],
    )
    .unwrap();
    let note = create(&mut c, &temp(1), vec![new(1, "값")]).unwrap();
    assert_eq!(marks(&note.body)[0].id, 12);
    for query in ["1", "12"] {
        assert!(search::search_notes(
            &c,
            SearchInput {
                query: query.into()
            }
        )
        .unwrap()
        .items
        .is_empty());
    }
}

/// TC-SEC-10 저장된 평문을 잠근 후 note와 FTS 검색 결과에 평문이 없다.
#[test]
fn lock_existing_text_removes_plaintext_from_note_and_fts() {
    let mut c = setup();
    let value = "가상비밀문구";
    let note = create(&mut c, &format!("앞 {value} 뒤"), vec![]).unwrap();
    let updated = update(
        &mut c,
        note.id,
        &format!("앞 {} 뒤", temp(1)),
        vec![new(1, value)],
    )
    .unwrap();
    let note_count: i64 = c
        .query_row(
            "SELECT count(*) FROM note WHERE instr(body,?1)>0",
            [value],
            |r| r.get(0),
        )
        .unwrap();
    let fts_count: i64 = c
        .query_row(
            "SELECT count(*) FROM note_fts WHERE note_fts MATCH ?1",
            [value],
            |r| r.get(0),
        )
        .unwrap();
    assert_eq!((note_count, fts_count), (0, 0));
    assert_eq!(reveal(&c, marks(&updated.body)[0].id).unwrap().value, value);
}

/// TC-SEC-19 없는 행을 열쇠보다 먼저 확인하고 잠긴 열쇠를 구분한다.
#[test]
fn reveal_checks_row_before_key() {
    let c = db::open_in_memory_for_test();
    assert!(matches!(reveal(&c, 999), Err(AppError::SecretUnreadable)));
    let mut c = setup();
    let note = create(&mut c, &temp(1), vec![new(1, "값")]).unwrap();
    c.execute("UPDATE vault SET windows_blob=?1", [b"broken".as_slice()])
        .unwrap();
    assert!(matches!(
        reveal(&c, marks(&note.body)[0].id),
        Err(AppError::VaultLocked)
    ));
}

/// TC-SEC-16 없는 표시를 새로 붙이면 기존 메모가 바뀌지 않는다.
#[test]
fn new_missing_marker_preserves_note() {
    let mut c = setup();
    let note = create(&mut c, "기존 본문", vec![]).unwrap();
    assert!(
        matches!(update(&mut c, note.id, &mark(999), vec![]), Err(AppError::Validation { field: Some("body"), message }) if message == MISSING)
    );
    let after = db::notes::find(&c, note.id).unwrap().unwrap();
    assert_eq!(
        (&after.title, &after.body, after.updated_at),
        (&note.title, &note.body, note.updated_at)
    );
}

/// TC-SEC-10, 13, 20 암호문 저장과 색인 및 검색 결과의 가림을 확인한다.
#[test]
fn save_and_search() {
    let mut c = setup();
    let value = format!(" 한글😀\n{} ", "x".repeat(16371));
    assert_eq!(value.len(), 16384);
    let n = create(
        &mut c,
        &format!("앞 검색단어 {} 뒤", temp(1)),
        vec![new(1, &value)],
    )
    .unwrap();
    let id = marks(&n.body)[0].id;
    assert_eq!(reveal(&c, id).unwrap().value, value);
    assert!(!n.body.contains(&value));
    let renamed = notes::update_note(
        &mut c,
        UpdateNoteInput {
            id: n.id,
            title: "새 제목".into(),
            body: n.body.clone(),
            new_secrets: vec![],
        },
        15,
    )
    .unwrap();
    assert_eq!(renamed.note.body, n.body);
    assert_eq!(reveal(&c, id).unwrap().value, value);
    let found = search::search_notes(
        &c,
        SearchInput {
            query: "검색단어".into(),
        },
    )
    .unwrap();
    let snippet = found.items[0].snippet.as_ref().unwrap();
    assert!(snippet.after.contains("••••••••"));
    for q in ["secret", "한글😀", "xxx"] {
        assert!(search::search_notes(&c, SearchInput { query: q.into() })
            .unwrap()
            .items
            .is_empty());
    }
    let n = update(
        &mut c,
        n.id,
        &format!("변경 {}", temp(2)),
        vec![new(2, "다른값")],
    )
    .unwrap();
    assert_eq!(reveal(&c, marks(&n.body)[0].id).unwrap().value, "다른값");
}
/// TC-SEC-11, 12 짝과 길이 오류가 열쇠 오류보다 먼저이며 모두 롤백된다.
#[test]
fn validation_and_rollback() {
    let mut c = db::open_in_memory_for_test();
    assert!(matches!(
        create(&mut c, &temp(1), vec![new(2, "x")]),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        create(&mut c, &temp(1), vec![new(1, &"x".repeat(16385))]),
        Err(AppError::Validation { .. })
    ));
    assert!(matches!(
        create(&mut c, &temp(1), vec![new(1, "x")]),
        Err(AppError::VaultLocked)
    ));
    assert!(matches!(
        create(&mut c, &temp(1), vec![new(1, " ")]),
        Err(AppError::Validation { .. })
    ));
    assert_eq!(count(&c), 0);
    assert_eq!(
        c.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        0
    );
    let mut c = setup();
    let large = format!("{}{}", "a".repeat(1_048_560), temp(1));
    // 임시 번호가 짧고 저장 번호가 길어지는 경우 완성 크기를 다시 검사한다.
    c.execute(
        "INSERT INTO sqlite_sequence(name,seq) VALUES('secret',99999999999999)",
        [],
    )
    .unwrap();
    assert!(large.len() <= 1_048_576);
    assert!(matches!(create(&mut c, &large, vec![new(1, "x")]),
        Err(AppError::Validation { field: Some("body"), message }) if message == BODY_TOO_LONG));
    assert_eq!(count(&c), 0);
    assert_eq!(
        c.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        0
    );
}
/// TC-SEC-14, 15, 17, 18 복제, 잘라내기, 복원 및 삭제를 확인한다.
#[test]
fn copy_detach_and_delete() {
    let mut c = setup();
    let a = create(
        &mut c,
        &format!("{} {}", temp(1), temp(1)),
        vec![new(1, "값")],
    )
    .unwrap();
    let orig = marks(&a.body)[0].id;
    assert_eq!(count(&c), 1);
    update(&mut c, a.id, "제거", vec![]).unwrap();
    let b = create(&mut c, &format!("{} {}", mark(orig), mark(orig)), vec![]).unwrap();
    let copy = marks(&b.body)[0].id;
    assert_ne!(orig, copy);
    assert_eq!(marks(&b.body)[1].id, copy);
    assert_eq!(count(&c), 2);
    let a = update(&mut c, a.id, &mark(orig), vec![]).unwrap();
    assert_eq!(reveal(&c, orig).unwrap().value, "값");
    notes::trash_note(&mut c, a.id, 30).unwrap();
    notes::restore_note(&mut c, a.id).unwrap();
    assert_eq!(reveal(&c, orig).unwrap().value, "값");
    notes::trash_note(&mut c, a.id, 30).unwrap();
    notes::delete_note_permanently(&mut c, a.id).unwrap();
    assert_eq!(reveal(&c, copy).unwrap().value, "값");
    notes::trash_note(&mut c, b.id, 30).unwrap();
    notes::empty_trash(&mut c).unwrap();
    assert_eq!(count(&c), 0);
}
/// TC-SEC-16, 17 없는 표시, 분리와 재시작 정리를 확인한다.
#[test]
fn missing_and_cleanup() {
    let mut c = setup();
    assert!(
        matches!(create(&mut c, &mark(999), vec![]), Err(AppError::Validation { field: Some("body"), message }) if message == MISSING)
    );
    let a = create(&mut c, &temp(1), vec![new(1, "값")]).unwrap();
    let id = marks(&a.body)[0].id;
    c.execute("DELETE FROM secret WHERE id=?1", [id]).unwrap();
    let repaired = update(&mut c, a.id, &format!("{} 추가", a.body), vec![]).unwrap();
    assert_eq!(repaired.body, format!("{} 추가", a.body));
    let b = create(&mut c, &temp(2), vec![new(2, "값")]).unwrap();
    update(&mut c, b.id, "없음", vec![]).unwrap();
    db::secrets::delete_detached(&c).unwrap();
    assert_eq!(count(&c), 0);
}
/// TC-SEC-19 손상된 행만 열기 실패하고 다른 값은 유지된다.
#[test]
fn damaged_value() {
    let mut c = setup();
    let a = create(
        &mut c,
        &format!("{} {}", temp(1), temp(12)),
        vec![new(1, "하나"), new(12, "둘")],
    )
    .unwrap();
    let ids = marks(&a.body);
    c.execute(
        "UPDATE secret SET ciphertext=zeroblob(length(ciphertext)) WHERE id=?1",
        [ids[0].id],
    )
    .unwrap();
    assert!(matches!(
        reveal(&c, ids[0].id),
        Err(AppError::SecretUnreadable)
    ));
    assert_eq!(reveal(&c, ids[1].id).unwrap().value, "둘");
    assert_eq!(
        mask(&format!("{}{}", temp(1), temp(12))),
        "••••••••••••••••"
    );
    assert_eq!(
        mask(&format!("{}{}{}", SAVED, END, TEMP)),
        format!("{}{}{}", SAVED, END, TEMP)
    );
    assert_eq!(
        mask(&format!("{}{}", SAVED, temp(1))),
        format!("{}••••••••", SAVED)
    );
}
