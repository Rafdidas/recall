use crate::db::OpenError;
use serde::ser::{Serialize, SerializeStruct, Serializer};
use thiserror::Error;

pub(crate) const TITLE_REQUIRED: &str = "제목을 입력하세요";
pub(crate) const TITLE_TOO_LONG: &str = "제목은 200자까지 쓸 수 있습니다";
pub(crate) const BODY_TOO_LONG: &str = "본문이 너무 깁니다. 1MB까지 저장할 수 있습니다";
pub(crate) const LINK_BODY_TOO_LONG: &str =
    "링크를 바꾸면 1MB를 넘는 메모가 있어 저장하지 않았습니다. 제목을 줄여 주세요";
pub(crate) const SAVE_NOT_FOUND: &str = "이미 삭제된 메모입니다. 필요한 내용은 복사해 두세요";
pub(crate) const NOTE_NOT_FOUND: &str = "이미 삭제된 메모입니다";
pub(crate) const SAVE_IN_TRASH: &str =
    "휴지통에 있는 메모라 저장할 수 없습니다. 필요한 내용은 복사해 두세요";
pub(crate) const NOTE_IN_TRASH: &str = "휴지통에 있는 메모입니다. 복원한 뒤 다시 시도해 주세요";
pub(crate) const INTERNAL: &str = "문제가 생겼습니다. 다시 시도해 주세요";
pub(crate) const CATEGORY_NAME_REQUIRED: &str = "분류 이름을 입력하세요";
pub(crate) const CATEGORY_NAME_TOO_LONG: &str = "분류 이름은 50자까지 쓸 수 있습니다";
pub(crate) const DUPLICATE_NAME: &str = "같은 위치에 같은 이름의 분류가 있습니다";
pub(crate) const INVALID_MOVE: &str = "자기 자신이나 하위 분류 밑으로는 옮길 수 없습니다";
pub(crate) const CATEGORY_NOT_FOUND: &str = "이미 삭제된 분류입니다";
pub(crate) const EXPORT_PERMISSION: &str = "내보내지 못했습니다. 이 위치에 저장할 권한이 없습니다";
pub(crate) const EXPORT_SPACE: &str = "내보내지 못했습니다. 저장 공간이 부족합니다";
pub(crate) const EXPORT_BUSY: &str = "내보내지 못했습니다. 같은 이름의 파일이 사용 중입니다";
pub(crate) const EXPORT_SOURCE: &str =
    "내보내지 못했습니다. 사용 중인 데이터 파일에는 덮어쓸 수 없습니다";
pub(crate) const EXPORT_OTHER: &str = "내보내지 못했습니다. 다른 위치를 골라 다시 시도해 주세요";
pub(crate) const EXPORT_CLEANUP: &str =
    "이전 글자를 정리하지 못해 내보내지 않았습니다. 다시 시도해 주세요";

/// 화면에 안전한 코드와 한국어 문구를 전달하는 오류다.
#[derive(Debug, Error)]
pub enum AppError {
    #[error("복구 비밀번호가 필요합니다")]
    VaultLocked,
    #[error("이 값을 열 수 없습니다. 메모의 다른 내용은 그대로 있습니다")]
    SecretUnreadable,
    #[error("복사하지 못했습니다. 다시 시도해 주세요")]
    ClipboardFailed,
    #[error(
        "메모는 저장했지만 이전 글자를 정리하지 못했습니다. 다음에 앱을 켤 때 다시 시도합니다"
    )]
    CleanupFailed,
    #[error("복구 비밀번호가 맞지 않습니다")]
    WrongPassword,
    #[error("비밀번호를 잠그지 못했습니다. 다시 시도해 주세요")]
    VaultFailed,
    #[error("{message}")]
    Validation {
        message: String,
        field: Option<&'static str>,
    },
    #[error("{}", DUPLICATE_NAME)]
    DuplicateName,
    #[error("{}", INVALID_MOVE)]
    InvalidMove,
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    NoteInTrash(String),
    #[error("휴지통에 있는 메모만 영구 삭제할 수 있습니다")]
    NoteNotInTrash,
    #[error("열 수 없는 주소입니다")]
    InvalidUrl,
    #[error("브라우저를 열지 못했습니다")]
    OpenFailed,
    #[error("{0}")]
    ExportFailed(String),
    #[error("{0}")]
    Internal(String, Option<i32>),
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let (code, field) = match self {
            Self::SecretUnreadable => ("SECRET_UNREADABLE", None),
            Self::ClipboardFailed => ("CLIPBOARD_FAILED", None),
            Self::CleanupFailed => ("CLEANUP_FAILED", None),
            Self::VaultLocked => ("VAULT_LOCKED", None),
            Self::WrongPassword => ("WRONG_PASSWORD", None),
            Self::VaultFailed => ("VAULT_FAILED", None),
            Self::Validation { field, .. } => ("VALIDATION", *field),
            Self::DuplicateName => ("DUPLICATE_NAME", None),
            Self::InvalidMove => ("INVALID_MOVE", None),
            Self::NotFound(_) => ("NOT_FOUND", None),
            Self::NoteInTrash(_) => ("NOTE_IN_TRASH", None),
            Self::NoteNotInTrash => ("NOTE_NOT_IN_TRASH", None),
            Self::InvalidUrl => ("INVALID_URL", None),
            Self::OpenFailed => ("OPEN_FAILED", None),
            Self::ExportFailed(_) => ("EXPORT_FAILED", None),
            Self::Internal(..) => ("INTERNAL", None),
        };
        let mut result = serializer.serialize_struct("AppError", 3)?;
        result.serialize_field("code", code)?;
        result.serialize_field("message", &self.to_string())?;
        result.serialize_field("field", &field)?;
        result.end()
    }
}

// SQLite 오류의 문장에 사용자 데이터가 섞일 수 있어 결과 코드만 보고 문구를 정한다.
impl From<rusqlite::Error> for AppError {
    fn from(error: rusqlite::Error) -> Self {
        use rusqlite::ErrorCode;
        let message = match error.sqlite_error_code() {
            Some(ErrorCode::DiskFull) => {
                "저장 공간이 부족합니다. 공간을 확보한 뒤 다시 시도해 주세요"
            }
            Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked) => {
                "다른 프로그램이 데이터 파일을 쓰고 있습니다. 잠시 뒤 다시 시도해 주세요"
            }
            Some(ErrorCode::ReadOnly | ErrorCode::SystemIoFailure | ErrorCode::CannotOpen) => {
                "데이터 파일을 읽거나 쓸 수 없습니다. 파일 권한과 디스크 상태를 확인해 주세요"
            }
            Some(ErrorCode::DatabaseCorrupt | ErrorCode::NotADatabase) => {
                "데이터 파일이 손상되었을 수 있습니다. 앱을 닫고 백업을 확인해 주세요"
            }
            _ => INTERNAL,
        };
        Self::Internal(
            message.into(),
            error.sqlite_error().map(|e| e.extended_code),
        )
    }
}

/// 시작 실패의 원인에 맞는 문구를 제공한다.
pub fn open_error_message(error: &OpenError) -> &'static str {
    match error {
        OpenError::CannotOpen => "데이터 파일을 열 수 없습니다. 파일 권한과 디스크 공간을 확인해 주세요",
        OpenError::TooNew => "더 새로운 버전의 Recall에서 만든 데이터입니다. 최신 버전으로 실행해 주세요",
        OpenError::BackupFailed => "업데이트 전 백업을 만들지 못했습니다. 디스크 공간을 확인해 주세요. 기존 데이터는 그대로 있습니다",
        OpenError::MigrationFailed => "데이터 구조를 바꾸지 못했습니다. 기존 데이터는 그대로 있습니다",
        OpenError::Corrupt => "데이터 파일이 손상되었을 수 있습니다. 파일을 지우지 말고 백업을 확인해 주세요",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// TC-SEC-06, 19 잠금 관련 오류의 코드와 문구를 확인한다.
    #[test]
    fn vault_error_json() {
        for (error, code, message) in [
            (AppError::ClipboardFailed, "CLIPBOARD_FAILED", "복사하지 못했습니다. 다시 시도해 주세요"),
            (AppError::CleanupFailed, "CLEANUP_FAILED", "메모는 저장했지만 이전 글자를 정리하지 못했습니다. 다음에 앱을 켤 때 다시 시도합니다"),
            (
                AppError::SecretUnreadable,
                "SECRET_UNREADABLE",
                "이 값을 열 수 없습니다. 메모의 다른 내용은 그대로 있습니다",
            ),
            (
                AppError::VaultLocked,
                "VAULT_LOCKED",
                "복구 비밀번호가 필요합니다",
            ),
            (
                AppError::WrongPassword,
                "WRONG_PASSWORD",
                "복구 비밀번호가 맞지 않습니다",
            ),
            (
                AppError::VaultFailed,
                "VAULT_FAILED",
                "비밀번호를 잠그지 못했습니다. 다시 시도해 주세요",
            ),
        ] {
            assert_eq!(
                serde_json::to_value(error).unwrap(),
                serde_json::json!({"code": code, "message": message, "field": null})
            );
        }
    }

    // TC-APP-09: 기존 전체 JSON 확인에 빠진 오류 코드와 문구 및 null 필드를 확인한다.
    #[test]
    fn remaining_error_json_contract() {
        let cases = [
            (AppError::DuplicateName, "DUPLICATE_NAME", DUPLICATE_NAME),
            (AppError::InvalidMove, "INVALID_MOVE", INVALID_MOVE),
            (
                AppError::NoteNotInTrash,
                "NOTE_NOT_IN_TRASH",
                "휴지통에 있는 메모만 영구 삭제할 수 있습니다",
            ),
            (AppError::InvalidUrl, "INVALID_URL", "열 수 없는 주소입니다"),
            (
                AppError::OpenFailed,
                "OPEN_FAILED",
                "브라우저를 열지 못했습니다",
            ),
            (
                AppError::ExportFailed(EXPORT_OTHER.into()),
                "EXPORT_FAILED",
                EXPORT_OTHER,
            ),
            (
                AppError::Internal(INTERNAL.into(), None),
                "INTERNAL",
                INTERNAL,
            ),
        ];
        for (error, code, message) in cases {
            assert_eq!(
                serde_json::to_value(error).unwrap(),
                serde_json::json!({"code":code,"message":message,"field":null})
            );
        }
    }

    /// 오류를 계약된 모양으로 직렬화하고 SQLite 오류별 문구로 바꾸는지 확인한다.
    #[test]
    fn serializes_and_maps_errors() {
        let v = serde_json::to_value(AppError::Validation {
            message: "제목을 입력하세요".into(),
            field: Some("title"),
        })
        .unwrap();
        assert_eq!(
            v,
            serde_json::json!({"code":"VALIDATION","message":"제목을 입력하세요","field":"title"})
        );
        let null_field = serde_json::to_value(AppError::Validation {
            message: "문제".into(),
            field: None,
        })
        .unwrap();
        assert!(null_field["field"].is_null());
        let cases = [
            (
                rusqlite::ffi::SQLITE_FULL,
                "저장 공간이 부족합니다. 공간을 확보한 뒤 다시 시도해 주세요",
            ),
            (
                rusqlite::ffi::SQLITE_BUSY,
                "다른 프로그램이 데이터 파일을 쓰고 있습니다. 잠시 뒤 다시 시도해 주세요",
            ),
            (
                rusqlite::ffi::SQLITE_LOCKED,
                "다른 프로그램이 데이터 파일을 쓰고 있습니다. 잠시 뒤 다시 시도해 주세요",
            ),
            (
                rusqlite::ffi::SQLITE_READONLY,
                "데이터 파일을 읽거나 쓸 수 없습니다. 파일 권한과 디스크 상태를 확인해 주세요",
            ),
            (
                rusqlite::ffi::SQLITE_IOERR,
                "데이터 파일을 읽거나 쓸 수 없습니다. 파일 권한과 디스크 상태를 확인해 주세요",
            ),
            (
                rusqlite::ffi::SQLITE_CANTOPEN,
                "데이터 파일을 읽거나 쓸 수 없습니다. 파일 권한과 디스크 상태를 확인해 주세요",
            ),
            (
                rusqlite::ffi::SQLITE_CORRUPT,
                "데이터 파일이 손상되었을 수 있습니다. 앱을 닫고 백업을 확인해 주세요",
            ),
            (
                rusqlite::ffi::SQLITE_NOTADB,
                "데이터 파일이 손상되었을 수 있습니다. 앱을 닫고 백업을 확인해 주세요",
            ),
            (
                rusqlite::ffi::SQLITE_ERROR,
                "문제가 생겼습니다. 다시 시도해 주세요",
            ),
        ];
        for (code, message) in cases {
            let e = AppError::from(rusqlite::Error::SqliteFailure(
                rusqlite::ffi::Error::new(code),
                Some("비밀".into()),
            ));
            assert!(matches!(&e, AppError::Internal(_, Some(value)) if *value == code));
            let v = serde_json::to_value(e).unwrap();
            assert_eq!(v["code"], "INTERNAL");
            assert_eq!(v["message"], message);
            assert!(v["field"].is_null());
        }
    }
}
