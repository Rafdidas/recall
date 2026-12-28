pub mod app;
pub mod categories;
pub mod home;
pub mod note_links;
pub mod notes;
pub mod search;
pub mod secrets;
pub mod vault;

use crate::error::AppError;
use std::time::{SystemTime, UNIX_EPOCH};

/// 한 명령에서 사용할 현재 시각을 UTC 밀리초로 구한다.
pub fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis().min(i64::MAX as u128) as i64)
        .unwrap_or(0)
}

// 예상 가능한 입력 거절은 제외하고 내부 실패의 코드만 기록한다.
fn log_failure(command: &str, error: &AppError) {
    let (code, sqlite_code) = match error {
        AppError::Internal(_, sqlite_code) => ("INTERNAL", *sqlite_code),
        AppError::SecretUnreadable => ("SECRET_UNREADABLE", None),
        AppError::ClipboardFailed => ("CLIPBOARD_FAILED", None),
        AppError::CleanupFailed => ("CLEANUP_FAILED", None),
        AppError::VaultFailed => ("VAULT_FAILED", None),
        AppError::OpenFailed => ("OPEN_FAILED", None),
        AppError::ExportFailed(_) => ("EXPORT_FAILED", None),
        _ => return,
    };
    tracing::error!(command, code, ?sqlite_code, "명령 실패");
}
