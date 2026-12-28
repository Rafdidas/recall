use super::*;
use crate::{
    models::{CreateNoteInput, SearchInput, UpdateNoteInput},
    services::{notes, search},
};
use std::{path::Path, time::Duration};

fn temp(id: i64) -> String {
    mark(id).replacen(SAVED, &TEMP.to_string(), 1)
}
fn new(id: i64, value: &str) -> NewSecret {
    NewSecret {
        temp_id: id,
        value: value.into(),
    }
}
fn install_key(conn: &Connection) {
    let key = crypto::new_key().unwrap();
    db::vault::insert(
        conn,
        &db::vault::VaultRow {
            windows_blob: crate::platform::dpapi::protect(key.as_ref()).unwrap(),
            recovery_blob: vec![0; 48],
            recovery_nonce: vec![0; 24],
            recovery_salt: vec![0; 16],
            kdf_memory_kib: 32,
            kdf_iterations: 2,
            created_at: 1,
            updated_at: 1,
        },
    )
    .unwrap();
}
fn create(conn: &mut Connection, body: &str, values: Vec<NewSecret>) -> crate::models::Note {
    notes::create_note(
        conn,
        CreateNoteInput {
            title: "제목".into(),
            body: body.into(),
            category_id: None,
            new_secrets: values,
        },
        10,
    )
    .unwrap()
}
fn pending(conn: &Connection) -> bool {
    db::app::get(conn, db::app::StateKey::CleanupPending)
        .unwrap()
        .is_some()
}
fn bytes(path: &Path) -> Vec<u8> {
    std::fs::read(path).unwrap_or_default()
}
fn contains(bytes: &[u8], word: &str) -> bool {
    bytes
        .windows(word.len())
        .any(|part| part == word.as_bytes())
}

/// TC-SEC-21 임시 표시와 저장된 표시를 함께 바꾸되 값 속 표시는 다시 바꾸지 않는다.
#[test]
fn mixed_markers_are_replaced_once() {
    let mut c = db::open_in_memory_for_test();
    install_key(&c);
    let embedded = temp(12);
    let note = create(&mut c, &temp(1), vec![new(1, &embedded)]);
    let text = format!("{} / {} / {}", note.body, temp(12), note.body);
    let result = copy_text(&c, &text, &[new(12, "새 값"), new(99, "사용 안 함")]).unwrap();
    assert_eq!(result.as_str(), format!("{embedded} / 새 값 / {embedded}"));
}

/// TC-SEC-21 하나라도 없는 값이면 전체 복사 글자를 만들지 않는다.
#[test]
fn missing_value_rejects_entire_copy() {
    let c = db::open_in_memory_for_test();
    let result = copy_text(&c, &format!("{} {}", temp(1), temp(2)), &[new(1, "값")]);
    assert!(matches!(result, Err(AppError::SecretUnreadable)));
}

/// TC-SEC-21 저장된 값이 손상돼도 다른 값만 부분적으로 돌려주지 않는다.
#[test]
fn damaged_value_rejects_entire_copy() {
    let mut c = db::open_in_memory_for_test();
    install_key(&c);
    let note = create(
        &mut c,
        &format!("{} {}", temp(1), temp(2)),
        vec![new(1, "하나"), new(2, "둘")],
    );
    let id = marks(&note.body)[1].id;
    c.execute(
        "UPDATE secret SET ciphertext=zeroblob(length(ciphertext)) WHERE id=?1",
        [id],
    )
    .unwrap();
    assert!(matches!(
        copy_text(&c, &note.body, &[]),
        Err(AppError::SecretUnreadable)
    ));
}

/// TC-SEC-21 저장된 표시가 없으면 열쇠 없이 임시 값만 복사한다.
#[test]
fn temporary_values_do_not_require_key() {
    let c = db::open_in_memory_for_test();
    assert_eq!(
        copy_text(&c, &format!("앞{}뒤", temp(1)), &[new(1, "값")])
            .unwrap()
            .as_str(),
        "앞값뒤"
    );
}

/// TC-SEC-21 없는 저장 행은 잠긴 열쇠보다 먼저 알린다.
#[test]
fn absent_row_precedes_locked_vault() {
    let c = db::open_in_memory_for_test();
    assert!(matches!(
        copy_text(&c, &mark(1), &[]),
        Err(AppError::SecretUnreadable)
    ));
}

/// TC-SEC-22 다시 복사했거나 시스템 순번이 바뀌면 지우지 않는다.
#[test]
fn sequence_requires_both_matches() {
    assert!(crate::platform::should_clear(Some(5), 5, 5));
    assert!(!crate::platform::should_clear(Some(6), 5, 5));
    assert!(!crate::platform::should_clear(Some(5), 5, 6));
    assert!(!crate::platform::should_clear(None, 5, 5));
    assert!(!crate::platform::should_clear(Some(0), 0, 0));
}

/// TC-SEC-22 지우기에 성공하면 기억한 순번을 지운다.
#[test]
fn clear_success_forgets_sequence() {
    let state = Mutex::new(Some(5));
    let called = std::cell::Cell::new(None);
    clear_remembered(&state, Some(5), |sequence| {
        called.set(Some(sequence));
        Ok(())
    });
    assert_eq!(called.get(), Some(5));
    assert_eq!(*state.lock().unwrap(), None);
}

/// TC-SEC-22 지우기 실패는 종료 때 다시 시도할 수 있도록 순번을 남긴다.
#[test]
fn clear_failure_retains_sequence() {
    let state = Mutex::new(Some(5));
    let called = std::cell::Cell::new(None);
    clear_remembered(&state, Some(5), |sequence| {
        called.set(Some(sequence));
        Err(clipboard::ClipboardError)
    });
    assert_eq!(called.get(), Some(5));
    assert_eq!(*state.lock().unwrap(), Some(5));
}

/// TC-SEC-22 이전 복사의 타이머는 새 복사를 지우지 않는다.
#[test]
fn clear_old_timer_preserves_new_sequence() {
    let state = Mutex::new(Some(6));
    let called = std::cell::Cell::new(false);
    clear_remembered(&state, Some(5), |_| {
        called.set(true);
        Ok(())
    });
    assert!(!called.get());
    assert_eq!(*state.lock().unwrap(), Some(6));
}

/// TC-SEC-22 종료 시에는 기억한 순번을 지우는 함수에 넘긴다.
#[test]
fn clear_on_exit_uses_remembered_sequence() {
    let state = Mutex::new(Some(9));
    let called = std::cell::Cell::new(None);
    clear_remembered(&state, None, |sequence| {
        called.set(Some(sequence));
        Ok(())
    });
    assert_eq!(called.get(), Some(9));
    assert_eq!(*state.lock().unwrap(), None);
}

/// TC-SEC-22 기억한 순번이 없으면 지우는 함수를 호출하지 않는다.
#[test]
fn clear_without_sequence_does_nothing() {
    let state = Mutex::new(None);
    let called = std::cell::Cell::new(false);
    clear_remembered(&state, None, |_| {
        called.set(true);
        Ok(())
    });
    assert!(!called.get());
    assert_eq!(*state.lock().unwrap(), None);
}

/// TC-SEC-21 기존 CRLF는 그대로 두고 독립 LF만 변환한다.
#[test]
fn newline_conversion_preserves_crlf() {
    assert_eq!(
        windows_newlines("가\r\n나\n다\r끝\n").as_str(),
        "가\r\n나\r\n다\r끝\r\n"
    );
}

/// TC-SEC-23 실제 파일의 평문과 색인 조각이 정리 뒤 사라진다.
#[test]
fn cleanup_removes_file_plaintext_and_index_fragments() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("recall.db");
    let mut c = db::open(&path, 1).unwrap();
    c.execute_batch("PRAGMA secure_delete=OFF; PRAGMA wal_autocheckpoint=0")
        .unwrap();
    install_key(&c);
    let value = "쀍ퟂ뗧쎓쑒쒌퓏쫹죗쐻".repeat(20);
    let original = create(&mut c, &value, vec![]);
    c.execute_batch("PRAGMA wal_checkpoint(TRUNCATE)").unwrap();
    let note = notes::update_note(
        &mut c,
        UpdateNoteInput {
            id: original.id,
            title: original.title,
            body: format!("앞 {} 뒤", temp(1)),
            new_secrets: vec![new(1, &value)],
        },
        20,
    )
    .unwrap();
    let wal = path.with_extension("db-wal");
    let fragment: String = value.chars().take(3).collect();
    assert!(contains(&bytes(&path), &value) || contains(&bytes(&wal), &value));
    assert!(contains(&bytes(&path), &fragment) || contains(&bytes(&wal), &fragment));
    assert!(pending(&c));
    clean_old_text(&c).unwrap();
    assert!(!pending(&c));
    for p in [&path, &wal] {
        let data = bytes(p);
        assert!(!contains(&data, &value));
        assert!(!contains(&data, &fragment));
    }
    assert_eq!(
        c.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
    assert_eq!(
        search::search_notes(
            &c,
            SearchInput {
                query: "앞".into()
            }
        )
        .unwrap()
        .items
        .len(),
        1
    );
    assert_eq!(
        reveal(&c, marks(&note.note.body)[0].id).unwrap().value,
        value
    );
    assert_eq!(
        c.query_row("PRAGMA integrity_check", [], |r| r.get::<_, String>(0))
            .unwrap(),
        "ok"
    );
    c.execute_batch("INSERT INTO note_fts(note_fts, rank) VALUES('integrity-check', 1)")
        .unwrap();
}

/// TC-SEC-24 다른 읽기 연결이 WAL을 잡으면 실패하고 표시는 유지되며 재시도할 수 있다.
#[test]
fn busy_checkpoint_keeps_pending_and_retries() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("recall.db");
    let mut c = db::open(&path, 1).unwrap();
    c.busy_timeout(Duration::from_millis(20)).unwrap();
    install_key(&c);
    let note = create(&mut c, "이전 글자", vec![]);
    let reader = Connection::open(&path).unwrap();
    reader.execute_batch("BEGIN; SELECT * FROM note;").unwrap();
    let saved = notes::update_note(
        &mut c,
        UpdateNoteInput {
            id: note.id,
            title: note.title,
            body: temp(1),
            new_secrets: vec![new(1, "새 값")],
        },
        20,
    )
    .unwrap();
    assert!(pending(&c));
    assert!(matches!(clean_old_text(&c), Err(AppError::CleanupFailed)));
    assert!(pending(&c));
    assert_eq!(
        db::notes::find(&c, saved.note.id).unwrap().unwrap().body,
        saved.note.body
    );
    reader.execute_batch("ROLLBACK").unwrap();
    drop(reader);
    drop(c);
    let c = db::open(&path, 30).unwrap();
    assert!(pending(&c));
    clean_old_text(&c).unwrap();
    assert!(!pending(&c));
}

/// TC-SEC-24 표시가 없으면 정리 작업을 수행하지 않는다.
#[test]
fn cleanup_without_pending_is_noop() {
    let c = db::open_in_memory_for_test();
    c.execute_batch("BEGIN").unwrap();
    clean_old_text(&c).unwrap();
    c.execute_batch("ROLLBACK").unwrap();
}
