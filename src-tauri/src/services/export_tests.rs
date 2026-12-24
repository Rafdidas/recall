use super::*;
use crate::{error::AppError, models::SearchInput, services::search::search_notes};
use rusqlite::Connection;
use std::{fs, path::Path};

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
