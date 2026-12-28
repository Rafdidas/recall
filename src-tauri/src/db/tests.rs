use super::*;

const NOW: i64 = 1_700_000_000_000;

/// 새 데이터베이스가 최신 버전으로 생성되는지 확인한다.
#[test]
fn open_new_database() {
    let dir = tempfile::tempdir().unwrap();
    let db = open(&dir.path().join("recall.db"), 1).unwrap();
    assert_eq!(
        db.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
}

fn migrations() -> Migrations<'static> {
    Migrations::new(vec![
        M::up(include_str!("../../migrations/0001_init.sql")),
        M::up(include_str!("../../migrations/0002_secret.sql")),
        M::up("CREATE TABLE extra (id INTEGER PRIMARY KEY) STRICT;"),
    ])
}
fn insert(conn: &Connection) {
    conn.execute(
        "INSERT INTO note(title, body, created_at, updated_at) VALUES (?1, ?2, 1, 1)",
        ["예시", "검색내용"],
    )
    .unwrap();
}
/// TC-APP-01 저장 후 여러 번 열어도 내용과 버전이 유지된다.
#[test]
fn persists() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("recall.db");
    insert(&open(&path, NOW).unwrap());
    for _ in 0..2 {
        let c = open(&path, NOW).unwrap();
        assert_eq!(
            c.query_row("SELECT title FROM note", [], |r| r.get::<_, String>(0))
                .unwrap(),
            "예시"
        );
        assert_eq!(
            c.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
                .unwrap(),
            2
        );
    }
    assert!(!dir.path().join("backups").exists());
}
/// TC-APP-02 더 새로운 일반 DB와 WAL DB를 변경하지 않는다.
#[test]
fn too_new_preserves_bytes() {
    for wal in [false, true] {
        let source = tempfile::tempdir().unwrap();
        let dest = tempfile::tempdir().unwrap();
        let path = source.path().join("recall.db");
        let copy = dest.path().join("recall.db");
        let c = Connection::open(&path).unwrap();
        if wal {
            c.execute_batch("PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;")
                .unwrap();
        }
        c.execute_batch("CREATE TABLE sample(id INTEGER); PRAGMA user_version=9;")
            .unwrap();
        std::fs::copy(&path, &copy).unwrap();
        let copy_wal = dest.path().join("recall.db-wal");
        if wal {
            std::fs::copy(source.path().join("recall.db-wal"), &copy_wal).unwrap();
        }
        let before = std::fs::read(&copy).unwrap();
        let before_wal = if wal {
            Some(std::fs::read(&copy_wal).unwrap())
        } else {
            None
        };
        assert_eq!(open(&copy, NOW).unwrap_err(), OpenError::TooNew);
        assert_eq!(std::fs::read(copy).unwrap(), before);
        if let Some(bytes) = before_wal {
            assert_eq!(std::fs::read(copy_wal).unwrap(), bytes);
        }
    }
}
/// TC-APP-03 SQLite가 아닌 파일을 변경하지 않는다.
#[test]
fn corrupt_file() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("recall.db");
    let bytes = b"not a sqlite database";
    std::fs::write(&path, bytes).unwrap();
    assert_eq!(open(&path, NOW).unwrap_err(), OpenError::Corrupt);
    assert_eq!(std::fs::read(path).unwrap(), bytes);
}
/// TC-APP-18 이전 상태 백업을 만든 뒤 마이그레이션한다.
#[test]
fn backup_before_upgrade() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("recall.db");
    insert(&open(&path, NOW).unwrap());
    let c = open_with(&path, &migrations(), 3, NOW).unwrap();
    assert_eq!(
        c.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap(),
        3
    );
    let backup = std::fs::read_dir(dir.path().join("backups"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let b = Connection::open(backup).unwrap();
    assert_eq!(
        b.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
    assert_eq!(
        b.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
}
/// TC-APP-19 백업 폴더를 만들 수 없으면 마이그레이션하지 않는다.
#[test]
fn backup_failure_preserves_data() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("recall.db");
    insert(&open(&path, NOW).unwrap());
    std::fs::write(dir.path().join("backups"), b"x").unwrap();
    assert_eq!(
        open_with(&path, &migrations(), 3, NOW).unwrap_err(),
        OpenError::BackupFailed
    );
    let c = Connection::open(path).unwrap();
    assert_eq!(
        c.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
    assert_eq!(
        c.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
}
/// TC-APP-20 손실된 색인을 열 때 재구축한다.
#[test]
fn rebuild_index() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("recall.db");
    let c = open(&path, NOW).unwrap();
    insert(&c);
    c.execute_batch("INSERT INTO note_fts(note_fts) VALUES('delete-all')")
        .unwrap();
    drop(c);
    let c = open(&path, NOW).unwrap();
    assert_eq!(
        c.query_row(
            "SELECT count(*) FROM note_fts WHERE note_fts MATCH ?1",
            ["검색내용"],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        1
    );
}

fn initial(path: &Path) {
    let c = open(path, NOW).unwrap();
    c.execute(
        "INSERT INTO note(title, body, created_at, updated_at) VALUES ('sample', '', 1, 1)",
        [],
    )
    .unwrap();
}
/// 연결에 필요한 네 가지 PRAGMA 설정을 확인한다.
#[test]
fn pragmas() {
    let d = tempfile::tempdir().unwrap();
    let c = open(&d.path().join("recall.db"), NOW).unwrap();
    for (key, value) in [
        ("foreign_keys", 1),
        ("synchronous", 1),
        ("busy_timeout", 5000),
    ] {
        assert_eq!(
            c.pragma_query_value(None, key, |r| r.get::<_, i64>(0))
                .unwrap(),
            value
        );
    }
    assert_eq!(
        c.pragma_query_value(None, "journal_mode", |r| r.get::<_, String>(0))
            .unwrap(),
        "wal"
    );
}
/// 마이그레이션 실패 시 데이터와 버전이 유지되고 백업이 남는지 확인한다.
#[test]
fn migration_failure_rolls_back() {
    let d = tempfile::tempdir().unwrap();
    let path = d.path().join("recall.db");
    initial(&path);
    let m = Migrations::new(vec![
        M::up(include_str!("../../migrations/0001_init.sql")),
        M::up(include_str!("../../migrations/0002_secret.sql")),
        M::up("CREATE TABLE x (id INTEGER); INVALID SQL;"),
    ]);
    assert_eq!(
        open_with(&path, &m, 3, NOW).unwrap_err(),
        OpenError::MigrationFailed
    );
    let c = Connection::open(path).unwrap();
    assert_eq!(
        c.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
            .unwrap(),
        2
    );
    assert_eq!(
        c.query_row("SELECT count(*) FROM note", [], |r| r.get::<_, i64>(0))
            .unwrap(),
        1
    );
    assert_eq!(
        std::fs::read_dir(d.path().join("backups")).unwrap().count(),
        1
    );
}
/// 같은 이름의 백업이 있으면 기존 파일이 유지되는지 확인한다.
#[test]
fn existing_backup_is_untouched() {
    let d = tempfile::tempdir().unwrap();
    let path = d.path().join("recall.db");
    initial(&path);
    let c = Connection::open(&path).unwrap();
    backup(&c, &path, 1, NOW).unwrap();
    let file = std::fs::read_dir(d.path().join("backups"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let bytes = std::fs::read(&file).unwrap();
    assert_eq!(
        backup(&c, &path, 1, NOW).unwrap_err(),
        OpenError::BackupFailed
    );
    assert_eq!(std::fs::read(file).unwrap(), bytes);
}
/// TC-APP-18 파일 형식과 시각을 기준으로 최신 5개를 보관한다.
#[test]
fn retain_by_time() {
    let d = tempfile::tempdir().unwrap();
    let current = d.path().join("recall-v2-20260106-000000.db");
    for name in [
        "recall-v10-20260101-000000.db",
        "recall-v2-20260102-000000.db",
        "recall-v2-20260103-000000.db",
        "recall-v2-20260104-000000.db",
        "recall-v2-20260105-000000.db",
        "recall-v2-20260106-000000.db",
        "other.db",
    ] {
        std::fs::write(d.path().join(name), b"x").unwrap();
    }
    prune_backups(d.path(), &current);
    assert!(!d.path().join("recall-v10-20260101-000000.db").exists());
    assert!(current.exists());
    assert!(d.path().join("other.db").exists());
    assert_eq!(std::fs::read_dir(d.path()).unwrap().count(), 6);
}

/// TC-APP-18 여섯 번째 실제 백업 이후 시각이 오래된 파일만 삭제한다.
#[test]
fn six_backups() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("recall.db");
    let conn = open(&path, 1_700_000_000_000).unwrap();
    for i in 0..6 {
        backup(
            &conn,
            &path,
            if i == 0 { 10 } else { 2 },
            1_700_000_000_000 + i * 1000,
        )
        .unwrap();
    }
    let names: Vec<_> = std::fs::read_dir(dir.path().join("backups"))
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().to_string())
        .collect();
    assert_eq!(names.len(), 5);
    assert!(names.iter().all(|name| !name.starts_with("recall-v10-")));
}

/// TC-SEC-09 버전 1의 메모와 분류를 백업하고 버전 2로 올린다.
#[test]
fn upgrade_v1_preserves_notes_and_categories() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("recall.db");
    let mut old = Connection::open(&path).unwrap();
    Migrations::new(vec![M::up(include_str!("../../migrations/0001_init.sql"))])
        .to_latest(&mut old)
        .unwrap();
    insert(&old);
    old.execute(
        "INSERT INTO category(name, created_at, updated_at) VALUES (?1, 1, 1)",
        ["분류"],
    )
    .unwrap();
    old.execute(
        "INSERT INTO note_category(note_id, category_id, created_at) VALUES (1, 1, 1)",
        [],
    )
    .unwrap();
    drop(old);
    let upgraded = open(&path, NOW).unwrap();
    let backup_path = std::fs::read_dir(dir.path().join("backups"))
        .unwrap()
        .next()
        .unwrap()
        .unwrap()
        .path();
    let backup = Connection::open(backup_path).unwrap();
    for (conn, version) in [(&upgraded, 2), (&backup, 1)] {
        assert_eq!(
            conn.pragma_query_value(None, "user_version", |r| r.get::<_, i64>(0))
                .unwrap(),
            version
        );
        let row: (String, String, String) = conn.query_row("SELECT note.title, note.body, category.name FROM note JOIN note_category ON note.id = note_category.note_id JOIN category ON category.id = note_category.category_id", [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?))).unwrap();
        assert_eq!(row, ("예시".into(), "검색내용".into(), "분류".into()));
    }
}
