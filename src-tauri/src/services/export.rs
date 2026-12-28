use crate::{
    error::{
        AppError, EXPORT_BUSY, EXPORT_CLEANUP, EXPORT_OTHER, EXPORT_PERMISSION, EXPORT_SOURCE,
        EXPORT_SPACE,
    },
    services::secrets,
};
use chrono::{DateTime, Local};
use rusqlite::{Connection, ErrorCode};
use std::{
    fs, io,
    path::{Path, PathBuf},
};

// 상세 오류와 경로가 화면에 노출되지 않게 정해진 문구만 돌려준다.
fn failure(message: &str) -> AppError {
    AppError::ExportFailed(message.into())
}

// 기존 대상의 읽기 전용 속성과 공유 위반을 일반 IO 오류보다 먼저 판정한다.
fn io_failure(error: &io::Error, target: &Path, rename: bool) -> AppError {
    if rename {
        if fs::metadata(target).is_ok_and(|m| m.permissions().readonly()) {
            return failure(EXPORT_PERMISSION);
        }
        if fs::symlink_metadata(target).is_ok() && matches!(error.raw_os_error(), Some(5 | 32 | 33))
        {
            return failure(EXPORT_BUSY);
        }
    }
    match error.kind() {
        io::ErrorKind::StorageFull => failure(EXPORT_SPACE),
        io::ErrorKind::PermissionDenied => failure(EXPORT_PERMISSION),
        _ => failure(EXPORT_OTHER),
    }
}

// SQLite의 오류 코드만 사용해 내보내기 실패 이유를 분류한다.
fn sql_failure(error: &rusqlite::Error) -> AppError {
    match error.sqlite_error_code() {
        Some(ErrorCode::DiskFull) => failure(EXPORT_SPACE),
        Some(ErrorCode::CannotOpen | ErrorCode::ReadOnly | ErrorCode::PermissionDenied) => {
            failure(EXPORT_PERMISSION)
        }
        _ => failure(EXPORT_OTHER),
    }
}

// 절대 경로의 상위 폴더는 실제 경로로 바꾸고 이름은 대소문자 차이를 없앤다.
fn path_identity(path: &Path) -> Result<String, AppError> {
    let absolute = std::path::absolute(path).map_err(|_| failure(EXPORT_OTHER))?;
    let parent = absolute.parent().ok_or_else(|| failure(EXPORT_OTHER))?;
    let name = absolute.file_name().ok_or_else(|| failure(EXPORT_OTHER))?;
    let parent = fs::canonicalize(parent).map_err(|_| failure(EXPORT_OTHER))?;
    let full = parent.join(name);
    Ok(full
        .to_str()
        .ok_or_else(|| failure(EXPORT_OTHER))?
        .to_lowercase())
}

// 기존 대상은 심볼릭 링크까지 실제 경로를 확인해 원본을 덮어쓰지 않는다.
fn reject_source(db_path: &Path, target: &Path) -> Result<(), AppError> {
    let target_identity = path_identity(target)?;
    let target_canonical = match fs::symlink_metadata(target) {
        Ok(_) => Some(fs::canonicalize(target).map_err(|e| io_failure(&e, target, true))?),
        Err(e) if e.kind() == io::ErrorKind::NotFound => None,
        Err(_) => return Err(failure(EXPORT_OTHER)),
    };
    for suffix in ["", "-wal", "-shm"] {
        let mut source_name = db_path.as_os_str().to_os_string();
        source_name.push(suffix);
        let source = PathBuf::from(source_name);
        if target_identity == path_identity(&source)? {
            return Err(failure(EXPORT_SOURCE));
        }
        if let Some(target_real) = &target_canonical {
            match fs::canonicalize(&source) {
                Ok(source_real) if path_identity(target_real)? == path_identity(&source_real)? => {
                    return Err(failure(EXPORT_SOURCE))
                }
                Ok(_) => {}
                Err(e) if e.kind() == io::ErrorKind::NotFound => {}
                Err(_) => return Err(failure(EXPORT_OTHER)),
            }
        }
    }
    Ok(())
}

/// WAL을 포함한 일관된 사본을 임시 파일로 만든 뒤 선택한 이름으로 바꾼다.
pub fn export_to(
    conn: &Connection,
    db_path: &Path,
    target: &Path,
    now: i64,
) -> Result<(), AppError> {
    reject_source(db_path, target)?;
    let mut temp_name = target.as_os_str().to_os_string();
    temp_name.push(format!(".tmp-{now}"));
    let temp = PathBuf::from(temp_name);
    match fs::symlink_metadata(&temp) {
        Ok(_) => return Err(failure(EXPORT_OTHER)),
        Err(e) if e.kind() == io::ErrorKind::NotFound => {}
        Err(_) => return Err(failure(EXPORT_OTHER)),
    }
    // 잠그기 전 글자의 조각이 사본에 들어가지 않게, 남은 정리를 끝내지 못하면 내보내지 않는다.
    secrets::clean_old_text(conn).map_err(|_| failure(EXPORT_CLEANUP))?;
    // 기존 백업을 보존하기 위해 완성한 임시 파일만 마지막에 교체한다.
    let result = (|| {
        let text = temp.to_str().ok_or_else(|| failure(EXPORT_OTHER))?;
        conn.execute("VACUUM INTO ?1", [text])
            .map_err(|e| sql_failure(&e))?;
        let file = fs::OpenOptions::new()
            .write(true)
            .open(&temp)
            .map_err(|e| io_failure(&e, target, false))?;
        file.sync_all().map_err(|e| io_failure(&e, target, false))?;
        drop(file);
        fs::rename(&temp, target).map_err(|e| io_failure(&e, target, true))?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(&temp);
    }
    result
}

/// 내보내기 기본 이름에 현지 시각을 넣는다.
pub fn default_file_name(now: i64) -> String {
    let date = DateTime::from_timestamp_millis(now)
        .unwrap_or(DateTime::UNIX_EPOCH)
        .with_timezone(&Local);
    format!("recall-backup-{}.db", date.format("%Y%m%d-%H%M"))
}

#[cfg(test)]
#[path = "export_tests.rs"]
mod tests;
