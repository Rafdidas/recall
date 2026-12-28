pub mod app;
pub mod categories;
pub mod home;
pub mod note_links;
pub mod notes;
pub mod search;
pub mod secrets;
pub mod vault;

use chrono::{Local, TimeZone};
use rusqlite::{config::DbConfig, Connection, ErrorCode};
use rusqlite_migration::{Migrations, M};
use std::path::{Path, PathBuf};

const LATEST_VERSION: i64 = 2;

// 앱과 메모리 테스트가 같은 스키마를 사용하게 한다.
fn migrations() -> Migrations<'static> {
    Migrations::new(vec![
        M::up(include_str!("../../migrations/0001_init.sql")),
        M::up(include_str!("../../migrations/0002_secret.sql")),
    ])
}

#[derive(Debug, PartialEq, Eq)]
pub enum OpenError {
    CannotOpen,
    TooNew,
    BackupFailed,
    MigrationFailed,
    Corrupt,
}
fn classify(error: &rusqlite::Error, fallback: OpenError) -> OpenError {
    if matches!(
        error.sqlite_error_code(),
        Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase)
    ) {
        OpenError::Corrupt
    } else {
        fallback
    }
}
fn log_sql(stage: &str, error: &rusqlite::Error) {
    let code = error.sqlite_error().map(|e| e.extended_code).unwrap_or(0);
    tracing::error!(stage, code, "DB 처리 실패");
}
/// 실제 앱의 마이그레이션 목록으로 데이터 파일을 연다.
pub fn open(path: &Path, now: i64) -> Result<Connection, OpenError> {
    open_with(path, &migrations(), LATEST_VERSION, now)
}
/// 먼저 버전을 확인하고 필요한 백업이 성공한 경우에만 구조를 바꾼다.
pub fn open_with(
    path: &Path,
    migrations: &Migrations,
    latest: i64,
    now: i64,
) -> Result<Connection, OpenError> {
    // 파일이 없을 때만 SQLite가 만들며 폴더 생성은 호출자가 맡는다.
    let mut conn = Connection::open(path).map_err(|e| {
        log_sql("open", &e);
        classify(&e, OpenError::CannotOpen)
    })?;
    // 더 새로운 DB를 닫을 때 WAL이 원본에 합쳐지지 않도록 임시로 막는다.
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, true)
        .map_err(|e| {
            log_sql("disable close checkpoint", &e);
            classify(&e, OpenError::CannotOpen)
        })?;
    // WAL 설정은 파일을 바꿀 수 있으므로 PRAGMA보다 먼저 버전을 읽는다.
    let version: i64 = conn
        .pragma_query_value(None, "user_version", |r| r.get(0))
        .map_err(|e| {
            log_sql("version", &e);
            classify(&e, OpenError::CannotOpen)
        })?;
    tracing::info!(version, "DB 버전");
    if version > latest {
        tracing::error!("DB 버전 확인 실패: 앱보다 새 버전");
        return Err(OpenError::TooNew);
    }
    // 버전을 확인한 연결은 정상 종료 시 체크포인트가 가능하도록 되돌린다.
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_NO_CKPT_ON_CLOSE, false)
        .map_err(|e| {
            log_sql("enable close checkpoint", &e);
            classify(&e, OpenError::CannotOpen)
        })?;
    // 이후 SQL에서 일관된 외래 키, 저널, 동기화와 대기 정책을 쓴다.
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;").map_err(|e| { log_sql("pragma", &e); classify(&e, OpenError::CannotOpen) })?;
    // 기존 데이터를 복구할 수 있도록 구조를 바꾸기 전에 백업한다.
    if version > 0 && version < latest {
        backup(&conn, path, version, now)?;
    }
    migrations.to_latest(&mut conn).map_err(|e| match e {
        rusqlite_migration::Error::RusqliteError { err, .. } => {
            log_sql("migration", &err);
            classify(&err, OpenError::MigrationFailed)
        }
        _ => {
            tracing::error!("마이그레이션 실패");
            OpenError::MigrationFailed
        }
    })?;
    if version < latest {
        tracing::info!(from = version, to = latest, "마이그레이션 완료");
    }
    // 색인은 원본에서 다시 만들 수 있으므로 점검이나 재구축 실패가 앱 시작을 막지 않는다.
    if let Err(e) =
        conn.execute_batch("INSERT INTO note_fts(note_fts, rank) VALUES('integrity-check', 1)")
    {
        log_sql("index check", &e);
        match conn.execute_batch("INSERT INTO note_fts(note_fts) VALUES('rebuild')") {
            Ok(()) => tracing::info!("색인 재구축 완료"),
            Err(e) => log_sql("index rebuild", &e),
        }
    }
    Ok(conn)
}
// 마이그레이션 전 시점의 일관된 사본을 만들고 성공한 뒤 보관 개수를 정리한다.
fn backup(conn: &Connection, path: &Path, version: i64, now: i64) -> Result<(), OpenError> {
    let dir = path
        .parent()
        .ok_or_else(|| {
            tracing::error!("백업 상위 경로 확인 실패");
            OpenError::BackupFailed
        })?
        .join("backups");
    std::fs::create_dir_all(&dir).map_err(|_| {
        tracing::error!("백업 폴더 생성 실패");
        OpenError::BackupFailed
    })?;
    let date = Local
        .timestamp_millis_opt(now)
        .single()
        .ok_or_else(|| {
            tracing::error!("백업 날짜 변환 실패");
            OpenError::BackupFailed
        })?
        .format("%Y%m%d-%H%M%S");
    let dest = dir.join(format!("recall-v{version}-{date}.db"));
    if dest.exists() {
        tracing::error!("같은 이름의 백업이 이미 있음");
        return Err(OpenError::BackupFailed);
    }
    let dest_text = dest.to_str().ok_or_else(|| {
        tracing::error!("백업 경로 변환 실패");
        OpenError::BackupFailed
    })?;
    if let Err(e) = conn.execute("VACUUM INTO ?1", [dest_text]) {
        log_sql("backup", &e);
        let _ = std::fs::remove_file(&dest);
        return Err(classify(&e, OpenError::BackupFailed));
    }
    tracing::info!("자동 백업 완료");
    prune_backups(&dir, &dest);
    Ok(())
}
// 지정된 이름만 정리 대상으로 삼고 버전이 아닌 날짜로 순서를 정한다.
pub(crate) fn backup_date(name: &str) -> Option<&str> {
    let tail = name.strip_prefix("recall-v")?.strip_suffix(".db")?;
    let (version, date) = tail.split_once('-')?;
    if version.is_empty() || !version.bytes().all(|b| b.is_ascii_digit()) || date.len() != 15 {
        return None;
    }
    let bytes = date.as_bytes();
    if bytes[8] != b'-'
        || !bytes
            .iter()
            .enumerate()
            .all(|(i, b)| i == 8 || b.is_ascii_digit())
    {
        return None;
    }
    Some(date)
}
// 방금 만든 백업은 반드시 남기고 나머지 중 최신 네 개를 보관한다.
fn prune_backups(dir: &Path, current: &Path) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        tracing::warn!("백업 목록 읽기 실패");
        return;
    };
    let mut files: Vec<(String, PathBuf)> = entries
        .flatten()
        .filter_map(|entry| {
            if !entry.file_type().ok()?.is_file() {
                return None;
            }
            let name = entry.file_name().into_string().ok()?;
            Some((backup_date(&name)?.to_owned(), entry.path()))
        })
        .collect();
    files.sort_by(|a, b| b.0.cmp(&a.0).then_with(|| b.1.cmp(&a.1)));
    let mut keep = 0;
    for (_, file) in files {
        if file == current {
            continue;
        }
        if keep < 4 {
            keep += 1;
            continue;
        }
        if std::fs::remove_file(file).is_err() {
            tracing::warn!("오래된 백업 삭제 실패");
        }
    }
}
#[cfg(test)]
/// 규칙 테스트에서 실제 파일을 열지 않도록 메모리 DB를 준비한다.
pub fn open_in_memory_for_test() -> Connection {
    let mut conn = Connection::open_in_memory().unwrap();
    conn.execute_batch("PRAGMA foreign_keys = ON;").unwrap();
    migrations().to_latest(&mut conn).unwrap();
    conn
}

#[cfg(test)]
mod tests;
