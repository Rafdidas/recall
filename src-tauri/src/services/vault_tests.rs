use super::*;
use crate::{
    models::{CreateNoteInput, GetNoteInput, SearchInput},
    services::{notes, search},
};
use std::{path::PathBuf, sync::Mutex};
fn state(path: PathBuf) -> AppState {
    AppState {
        db: Mutex::new(db::open_in_memory_for_test()),
        db_path: path,
    }
}
fn setup(s: &AppState, p: &str) {
    set_with_params(s, p, 100, 32, 2).unwrap();
}
fn snapshot(s: &AppState) -> Option<VaultRow> {
    vault::get(&s.lock_db()).unwrap()
}
fn corrupt(s: &AppState) {
    s.lock_db()
        .execute("UPDATE vault SET windows_blob = ?1", [b"broken".as_slice()])
        .unwrap();
}

/// TC-SEC-03 초기 상태와 설정 이후 한 행, 백업 수를 확인한다.
#[test]
fn setup_and_status() {
    let dir = tempfile::tempdir().unwrap();
    let s = state(dir.path().join("recall.db"));
    assert_eq!(get_vault_status(&s).unwrap().state, "notSet");
    assert!(matches!(data_key(&s.lock_db()), Err(AppError::VaultLocked)));
    assert!(matches!(
        unlock_vault(&s, "examplepassword", 1),
        Err(AppError::VaultLocked)
    ));
    setup(&s, "examplepassword");
    assert_eq!(get_vault_status(&s).unwrap().state, "ready");
    assert_eq!(
        s.lock_db()
            .query_row("SELECT count(*) FROM vault", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
    let d = dir.path().join("backups");
    std::fs::create_dir(&d).unwrap();
    std::fs::write(d.join("recall-v1-20261228-000000.db"), b"").unwrap();
    std::fs::write(d.join("other.db"), b"").unwrap();
    std::fs::create_dir(d.join("recall-v2-20261228-000000.db")).unwrap();
    assert_eq!(get_vault_status(&s).unwrap().auto_backup_count, 1);
}
/// TC-SEC-04 한글 글자 수와 공백을 검증한다.
#[test]
fn password_validation() {
    let s = state(PathBuf::new());
    assert!(matches!(
        set_with_params(&s, "가나다라마바사아자차카", 1, 32, 2),
        Err(AppError::Validation {
            field: Some("password"),
            ..
        })
    ));
    assert!(snapshot(&s).is_none());
    setup(&s, "가나다라마바사아자차카타");
    set_with_params(&s, " 가나다라마바사아자차카타 ", 2, 32, 2).unwrap();
    let before = snapshot(&s);
    assert!(matches!(
        unlock_vault(&s, "가나다라마바사아자차카타", 2),
        Err(AppError::WrongPassword)
    ));
    assert!(before == snapshot(&s));
    unlock_vault(&s, " 가나다라마바사아자차카타 ", 2).unwrap();
}
/// TC-SEC-05 잠긴 상태에서도 메모 읽기와 검색이 된다.
#[test]
fn locked_does_not_affect_notes() {
    let s = state(PathBuf::new());
    setup(&s, "examplepassword");
    let n = notes::create_note(
        &mut s.lock_db(),
        CreateNoteInput {
            title: "가나다".into(),
            body: "검색내용".into(),
            category_id: None,
            new_secrets: vec![],
        },
        1,
    )
    .unwrap();
    s.lock_db()
        .execute(
            "INSERT INTO secret(note_id, nonce, ciphertext, created_at) VALUES (?1, ?2, ?3, 1)",
            (n.id, vec![0u8; 24], vec![0u8; 17]),
        )
        .unwrap();
    s.lock_db().execute("INSERT INTO secret(note_id, nonce, ciphertext, created_at, detached_at) VALUES (?1, ?2, ?3, 1, 2)", (n.id, vec![0u8; 24], vec![0u8; 17])).unwrap();
    corrupt(&s);
    assert_eq!(get_vault_status(&s).unwrap().secret_count, 1);
    assert_eq!(get_vault_status(&s).unwrap().state, "needsPassword");
    assert!(matches!(data_key(&s.lock_db()), Err(AppError::VaultLocked)));
    assert_eq!(
        notes::get_note(
            &s.lock_db(),
            GetNoteInput {
                id: n.id,
                record_view: false
            },
            2
        )
        .unwrap()
        .body,
        "검색내용"
    );
    assert_eq!(
        search::search_notes(
            &s.lock_db(),
            SearchInput {
                query: "검색내용".into()
            }
        )
        .unwrap()
        .items
        .len(),
        1
    );
    let b = dpapi::protect(b"short").unwrap();
    s.lock_db()
        .execute("UPDATE vault SET windows_blob = ?1", [&b])
        .unwrap();
    assert_eq!(get_vault_status(&s).unwrap().state, "needsPassword");
}
/// TC-SEC-06 오답은 행을 보존하고 정답으로 같은 열쇠를 복구한다.
#[test]
fn unlock() {
    let s = state(PathBuf::new());
    setup(&s, "examplepassword");
    let key = data_key(&s.lock_db()).unwrap();
    corrupt(&s);
    let before = snapshot(&s);
    assert!(matches!(
        unlock_vault(&s, "incorrectpassword", 101),
        Err(AppError::WrongPassword)
    ));
    assert!(before == snapshot(&s));
    unlock_vault(&s, "examplepassword", 101).unwrap();
    assert_eq!(get_vault_status(&s).unwrap().state, "ready");
    assert_eq!(*key, *data_key(&s.lock_db()).unwrap());
}
/// TC-SEC-07 변경 전 DB 사본은 이전 비밀번호와 동일한 열쇠를 유지한다.
#[test]
fn changed_password_and_old_copy() {
    let s = state(PathBuf::new());
    setup(&s, "examplepassword");
    let key = data_key(&s.lock_db()).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("copy.db");
    s.lock_db()
        .execute("VACUUM INTO ?1", [path.to_str().unwrap()])
        .unwrap();
    let copy = AppState {
        db: Mutex::new(Connection::open(path).unwrap()),
        db_path: PathBuf::new(),
    };
    set_with_params(&s, "replacementpassword", 101, 32, 2).unwrap();
    assert_eq!(*key, *data_key(&s.lock_db()).unwrap());
    corrupt(&s);
    let before = snapshot(&s);
    assert!(matches!(
        unlock_vault(&s, "examplepassword", 102),
        Err(AppError::WrongPassword)
    ));
    assert!(before == snapshot(&s));
    unlock_vault(&s, "replacementpassword", 102).unwrap();
    corrupt(&copy);
    unlock_vault(&copy, "examplepassword", 102).unwrap();
    assert_eq!(*key, *data_key(&copy.lock_db()).unwrap());
}
/// TC-SEC-08 잠긴 상태에서 비밀번호 변경을 거절한다.
#[test]
fn cannot_change_when_locked() {
    let s = state(PathBuf::new());
    setup(&s, "examplepassword");
    corrupt(&s);
    let before = snapshot(&s);
    assert!(matches!(
        set_with_params(&s, "replacementpassword", 101, 32, 2),
        Err(AppError::VaultLocked)
    ));
    assert!(before == snapshot(&s));
}
/// TC-SEC-06 과도한 설정은 계산하지 않고 거절한다.
#[test]
fn excessive_settings() {
    let s = state(PathBuf::new());
    setup(&s, "examplepassword");
    for (m, i) in [(1_048_577, 2), (32, 21)] {
        s.lock_db()
            .execute(
                "UPDATE vault SET kdf_memory_kib = ?1, kdf_iterations = ?2",
                (m, i),
            )
            .unwrap();
        let before = snapshot(&s);
        assert!(matches!(
            unlock_vault(&s, "examplepassword", 101),
            Err(AppError::VaultFailed)
        ));
        assert!(before == snapshot(&s));
    }
}
/// TC-SEC-07 계산 중 행이 바뀌면 덮어쓰지 않는다.
#[test]
fn concurrent_change_is_not_overwritten() {
    let s = state(PathBuf::new());
    setup(&s, "examplepassword");
    let previous = snapshot(&s).unwrap();
    s.lock_db()
        .execute("UPDATE vault SET updated_at = 101", [])
        .unwrap();
    let current = snapshot(&s);
    assert!(matches!(
        save_if_unchanged(&s, Some(&previous), &previous, false),
        Err(AppError::VaultFailed)
    ));
    assert!(current == snapshot(&s));
}
/// TC-SEC-03 실제 제품 설정으로 한 번 생성한다.
#[test]
fn production_parameters() {
    let s = state(PathBuf::new());
    set_recovery_password(&s, "examplepassword", 1).unwrap();
    let row = snapshot(&s).unwrap();
    assert_eq!((row.kdf_memory_kib, row.kdf_iterations), (262_144, 3));
}
