use super::*;
use crate::{
    error::AppError,
    models::{CreateNoteInput, NewSecret, SearchInput, UpdateNoteInput},
    services::{
        notes::{create_note, update_note},
        search::search_notes,
    },
};
use rusqlite::Connection;
use std::{fs, path::Path, time::Duration};

fn fixture(path: &Path) -> Connection {
    let conn = crate::db::open(path, 1).unwrap();
    conn.execute_batch("INSERT INTO note (id, title, body, created_at, updated_at, deleted_at, favorited_at) VALUES (1, '예시 제목', '검색어 본문', 10, 11, NULL, 12); INSERT INTO category (id, name, created_at, updated_at) VALUES (1, '예시 분류', 10, 10); INSERT INTO note_category VALUES (1, 1, 10); INSERT INTO note_view (id, note_id, viewed_at) VALUES (1, 1, 10);").unwrap();
    conn
}

fn message(error: AppError) -> String {
    match error {
        AppError::ExportFailed(message) => message,
        other => panic!("unexpected error: {other:?}"),
    }
}

fn files(dir: &Path) -> Vec<String> {
    let mut names: Vec<_> = fs::read_dir(dir)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    names.sort();
    names
}

// TC-APP-04: 분류와 기록을 포함한 WAL DB를 특수 문자가 든 경로의 기존 파일에 내보낸다.
#[test]
fn exports_complete_database_and_replaces_existing_file() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("recall.db");
    let conn = fixture(&db);
    let target = dir.path().join("한글 공백 '백업'.db");
    fs::write(&target, b"previous").unwrap();
    export_to(&conn, &db, &target, 123).unwrap();
    let copy = Connection::open(&target).unwrap();
    let row: (i64, String, String, i64, i64, Option<i64>, Option<i64>) = copy
        .query_row(
            "SELECT id, title, body, created_at, updated_at, deleted_at, favorited_at FROM note",
            [],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                ))
            },
        )
        .unwrap();
    assert_eq!(
        row,
        (
            1,
            "예시 제목".into(),
            "검색어 본문".into(),
            10,
            11,
            None,
            Some(12)
        )
    );
    for sql in [
        "SELECT count(*) FROM category",
        "SELECT count(*) FROM note_category",
        "SELECT count(*) FROM note_view",
    ] {
        assert_eq!(copy.query_row(sql, [], |r| r.get::<_, i64>(0)).unwrap(), 1);
    }
    assert_eq!(
        copy.pragma_query_value(None, "integrity_check", |r| r.get::<_, String>(0))
            .unwrap(),
        "ok"
    );
    assert_eq!(
        copy.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap(),
        conn.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap()
    );
    assert_eq!(
        search_notes(
            &copy,
            SearchInput {
                query: "검색어".into()
            }
        )
        .unwrap()
        .items
        .len(),
        1
    );
    let source_row: (i64, String, String, i64, i64, Option<i64>, Option<i64>) = conn
        .query_row(
            "SELECT id, title, body, created_at, updated_at, deleted_at, favorited_at FROM note",
            [],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                ))
            },
        )
        .unwrap();
    assert_eq!(source_row, row);
    assert!(!files(dir.path()).iter().any(|name| name.contains(".tmp-")));
}

// TC-APP-05: 없는 폴더와 기존 임시 파일은 실패하며 기존 파일을 바꾸지 않는다.
#[test]
fn rejects_missing_directory_and_existing_temp() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("recall.db");
    let conn = fixture(&db);
    let target = dir.path().join("backup.db");
    fs::write(&target, b"original").unwrap();
    let before = files(dir.path());
    assert_eq!(
        message(
            export_to(
                &conn,
                &db,
                &dir.path().join("missing").join("backup.db"),
                100
            )
            .unwrap_err()
        ),
        "내보내지 못했습니다. 다른 위치를 골라 다시 시도해 주세요"
    );
    assert_eq!(files(dir.path()), before);
    let temp = dir.path().join("backup.db.tmp-100");
    fs::write(&temp, b"owned elsewhere").unwrap();
    assert_eq!(
        message(export_to(&conn, &db, &target, 100).unwrap_err()),
        "내보내지 못했습니다. 다른 위치를 골라 다시 시도해 주세요"
    );
    assert_eq!(fs::read(&target).unwrap(), b"original");
    assert_eq!(fs::read(&temp).unwrap(), b"owned elsewhere");
}

// TC-APP-05: 읽기 전용이나 공유 없이 열린 기존 파일은 보존되고 임시 파일은 제거된다.
#[cfg(windows)]
#[test]
fn readonly_and_locked_target_are_preserved() {
    use std::os::windows::fs::OpenOptionsExt;
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("recall.db");
    let conn = fixture(&db);
    let target = dir.path().join("backup.db");
    fs::write(&target, b"original").unwrap();
    let original_perms = fs::metadata(&target).unwrap().permissions();
    let mut perms = original_perms.clone();
    perms.set_readonly(true);
    fs::set_permissions(&target, perms).unwrap();
    assert_eq!(
        message(export_to(&conn, &db, &target, 101).unwrap_err()),
        "내보내지 못했습니다. 이 위치에 저장할 권한이 없습니다"
    );
    fs::set_permissions(&target, original_perms).unwrap();
    assert_eq!(fs::read(&target).unwrap(), b"original");
    assert!(!dir.path().join("backup.db.tmp-101").exists());
    let handle = fs::OpenOptions::new()
        .read(true)
        .share_mode(0)
        .open(&target)
        .unwrap();
    assert_eq!(
        message(export_to(&conn, &db, &target, 102).unwrap_err()),
        "내보내지 못했습니다. 같은 이름의 파일이 사용 중입니다"
    );
    drop(handle);
    assert_eq!(fs::read(&target).unwrap(), b"original");
    assert!(!dir.path().join("backup.db.tmp-102").exists());
}

// TC-APP-06: 원본과 WAL·SHM의 경로 변형은 거부하고 다른 경로는 허용한다.
#[cfg(windows)]
#[test]
fn rejects_all_source_path_variants() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("recall.db");
    let conn = fixture(&db);
    fs::create_dir(dir.path().join("하위폴더")).unwrap();
    let before_names = files(dir.path());
    let sources: Vec<_> = ["recall.db", "recall.db-wal", "recall.db-shm"]
        .into_iter()
        .map(|name| dir.path().join(name))
        .collect();
    // SQLite가 읽기 잠금을 관리하는 SHM은 조회만으로도 바뀔 수 있다.
    let before: Vec<_> = sources[..2]
        .iter()
        .map(|path| fs::read(path).unwrap())
        .collect();
    for name in ["recall.db", "recall.db-wal", "recall.db-shm"] {
        for target in [
            dir.path().join(name),
            dir.path().join(name.to_uppercase()),
            dir.path().join("하위폴더").join("..").join(name),
            dir.path().join(format!("{name}.")),
        ] {
            assert_eq!(
                message(export_to(&conn, &db, &target, 103).unwrap_err()),
                "내보내지 못했습니다. 사용 중인 데이터 파일에는 덮어쓸 수 없습니다",
                "{}",
                target.display()
            );
            assert_eq!(files(dir.path()), before_names);
            for (path, expected) in sources[..2].iter().zip(&before) {
                assert!(fs::read(path).unwrap() == *expected, "원본 바이트 변경");
            }
            assert_eq!(
                conn.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
                    .unwrap(),
                1
            );
        }
    }
    let other = dir.path().join("하위폴더").join("recall.db");
    export_to(&conn, &db, &other, 104).unwrap();
    export_to(&conn, &db, &dir.path().join("다른.db"), 105).unwrap();
}

// 지어낸 값이며, 색인 조각을 다른 글자와 헷갈리지 않도록 드문 글자를 쓴다.
const LOCKED_VALUE: &str = "쀍ퟂ뗧쎓쑒쒌퓏쫹죗쐻";

// 평문 메모를 저장한 뒤 값을 잠가 정리가 남은 상태를 만든다.
fn pending_fixture(path: &Path) -> (Connection, String) {
    let mut conn = crate::db::open(path, 1).unwrap();
    conn.execute_batch("PRAGMA secure_delete=OFF; PRAGMA wal_autocheckpoint=0")
        .unwrap();
    let key = crate::crypto::new_key().unwrap();
    crate::db::vault::insert(
        &conn,
        &crate::db::vault::VaultRow {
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
    let value = LOCKED_VALUE.repeat(20);
    let note = create_note(
        &mut conn,
        CreateNoteInput {
            title: "예시 제목".into(),
            body: value.clone(),
            category_id: None,
            new_secrets: vec![],
        },
        10,
    )
    .unwrap();
    update_note(
        &mut conn,
        UpdateNoteInput {
            id: note.id,
            title: note.title,
            body: "앞 \u{10ff01}\u{10ff11}\u{10ff0f} 뒤".into(),
            new_secrets: vec![NewSecret {
                temp_id: 1,
                value: value.clone(),
            }],
        },
        20,
    )
    .unwrap();
    assert!(pending(&conn));
    (conn, value)
}

fn pending(conn: &Connection) -> bool {
    crate::db::app::get(conn, crate::db::app::StateKey::CleanupPending)
        .unwrap()
        .is_some()
}

// 색인은 세 글자씩 저장하므로 값에서 나올 수 있는 모든 조각을 바이트로 찾는다.
fn has_fragment(path: &Path) -> bool {
    let data = fs::read(path).unwrap();
    let chars: Vec<char> = LOCKED_VALUE.chars().collect();
    chars.windows(3).any(|part| {
        let part: String = part.iter().collect();
        data.windows(part.len()).any(|w| w == part.as_bytes())
    })
}

// TC-SEC-23: 정리가 남아 있으면 먼저 정리해 평문과 색인 조각이 없는 파일을 내보낸다.
#[test]
fn export_cleans_pending_old_text_first() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("recall.db");
    let (conn, value) = pending_fixture(&db);
    // 정리 없이 만든 사본에는 조각이 남는 자료인지 먼저 확인한다.
    let raw = dir.path().join("raw.db");
    conn.execute("VACUUM INTO ?1", [raw.to_str().unwrap()])
        .unwrap();
    assert!(has_fragment(&raw));
    let target = dir.path().join("backup.db");
    export_to(&conn, &db, &target, 200).unwrap();
    assert!(!pending(&conn));
    let data = fs::read(&target).unwrap();
    assert!(!data.windows(value.len()).any(|w| w == value.as_bytes()));
    assert!(!has_fragment(&target));
    let copy = Connection::open(&target).unwrap();
    assert!(!pending(&copy));
    for c in [&conn, &copy] {
        assert_eq!(
            c.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            1
        );
        let found = search_notes(
            c,
            SearchInput {
                query: "앞".into()
            },
        )
        .unwrap();
        assert_eq!(found.items.len(), 1);
    }
}

// TC-SEC-24: 정리에 실패하면 내보내지 않고 기존 대상과 정리 표시를 그대로 둔다.
#[test]
fn failed_cleanup_blocks_export() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("recall.db");
    let (conn, _) = pending_fixture(&db);
    conn.busy_timeout(Duration::from_millis(20)).unwrap();
    let target = dir.path().join("backup.db");
    fs::write(&target, b"original").unwrap();
    // 다른 연결이 읽는 중이면 checkpoint가 busy가 된다.
    let reader = Connection::open(&db).unwrap();
    reader.execute_batch("BEGIN; SELECT * FROM note;").unwrap();
    let before = files(dir.path());
    let error = export_to(&conn, &db, &target, 201).unwrap_err();
    assert!(matches!(&error, AppError::ExportFailed(_)));
    assert_eq!(
        serde_json::to_value(&error).unwrap()["code"],
        "EXPORT_FAILED"
    );
    assert_eq!(
        message(error),
        "이전 글자를 정리하지 못해 내보내지 않았습니다. 다시 시도해 주세요"
    );
    assert_eq!(fs::read(&target).unwrap(), b"original");
    assert_eq!(files(dir.path()), before);
    assert!(pending(&conn));
}

// TC-SEC-24: 남은 것이 없으면 원본을 VACUUM하지 않는다.
#[test]
fn export_without_pending_does_not_vacuum_source() {
    let dir = tempfile::tempdir().unwrap();
    let db = dir.path().join("recall.db");
    let conn = fixture(&db);
    conn.execute_batch(
        "CREATE TABLE filler (data BLOB); INSERT INTO filler VALUES (zeroblob(100000)); DROP TABLE filler;",
    )
    .unwrap();
    let free = || {
        conn.pragma_query_value(None, "freelist_count", |r| r.get::<_, i64>(0))
            .unwrap()
    };
    let before = free();
    assert!(before > 0);
    export_to(&conn, &db, &dir.path().join("backup.db"), 202).unwrap();
    assert_eq!(free(), before);
}

// 기본 파일 이름은 현지 시각의 연월일과 시분을 포함한다.
#[test]
fn default_name_uses_local_time() {
    use chrono::{Local, TimeZone};
    let now = 1_700_000_000_000;
    assert_eq!(
        default_file_name(now),
        format!(
            "recall-backup-{}.db",
            Local
                .timestamp_millis_opt(now)
                .single()
                .unwrap()
                .format("%Y%m%d-%H%M")
        )
    );
}
