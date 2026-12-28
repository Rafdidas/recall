// 복구 비밀번호와 Windows 계정의 두 열쇠 경로를 관리한다.
use crate::{
    crypto::{self, DataKey},
    db::{
        self,
        vault::{self, VaultRow},
    },
    error::AppError,
    models::VaultStatus,
    platform::dpapi,
    state::AppState,
};
use rusqlite::Connection;
use zeroize::Zeroizing;

const MEMORY_KIB: u32 = 256 * 1024;
const ITERATIONS: u32 = 3;
const MAX_MEMORY_KIB: i64 = 1024 * 1024;
const MAX_ITERATIONS: i64 = 20;

// DPAPI가 풀려도 길이가 다르면 데이터 열쇠가 아니다.
fn windows_key(row: &VaultRow) -> Result<DataKey, AppError> {
    let plain = dpapi::unprotect(&row.windows_blob).map_err(|_| AppError::VaultLocked)?;
    if plain.len() != 32 {
        return Err(AppError::VaultLocked);
    }
    let mut key = Zeroizing::new([0; 32]);
    key.copy_from_slice(&plain);
    Ok(key)
}

/// 저장된 Windows 경로에서 데이터 열쇠를 꺼낸다.
pub fn data_key(conn: &Connection) -> Result<DataKey, AppError> {
    let row = vault::get(conn)?.ok_or(AppError::VaultLocked)?;
    windows_key(&row)
}

/// 복구 비밀번호를 정하거나 변경한다.
pub fn set_recovery_password(state: &AppState, password: &str, now: i64) -> Result<(), AppError> {
    set_with_params(state, password, now, MEMORY_KIB, ITERATIONS)
}

// 비싼 계산은 DB 잠금 밖에서 하며 테스트에도 동일한 코드를 사용한다.
fn set_with_params(
    state: &AppState,
    password: &str,
    now: i64,
    memory: u32,
    iterations: u32,
) -> Result<(), AppError> {
    if password.chars().count() < 12 {
        return Err(AppError::Validation {
            message: "복구 비밀번호는 12자 이상이어야 합니다".into(),
            field: Some("password"),
        });
    }
    let previous = vault::get(&state.lock_db())?;
    let key = match &previous {
        Some(row) => windows_key(row)?,
        None => crypto::new_key().map_err(|_| AppError::VaultFailed)?,
    };
    let mut salt = [0u8; 16];
    getrandom::fill(&mut salt).map_err(|_| AppError::VaultFailed)?;
    let derived = crypto::derive_key(password, &salt, memory, iterations)
        .map_err(|_| AppError::VaultFailed)?;
    let sealed = crypto::seal(&derived, key.as_ref()).map_err(|_| AppError::VaultFailed)?;
    let windows_blob = match &previous {
        Some(row) => row.windows_blob.clone(),
        None => dpapi::protect(key.as_ref()).map_err(|_| AppError::VaultFailed)?,
    };
    let row = VaultRow {
        windows_blob,
        recovery_blob: sealed.ciphertext,
        recovery_nonce: sealed.nonce.to_vec(),
        recovery_salt: salt.to_vec(),
        kdf_memory_kib: memory.into(),
        kdf_iterations: iterations.into(),
        created_at: previous.as_ref().map_or(now, |r| r.created_at),
        updated_at: previous.as_ref().map_or(now, |r| now.max(r.created_at)),
    };
    // 저장할 두 경로가 실제로 같은 열쇠를 여는지 확인한다.
    let restored = crypto::open(&derived, &row.recovery_nonce, &row.recovery_blob)
        .map_err(|_| AppError::VaultFailed)?;
    let from_windows = windows_key(&row).map_err(|_| AppError::VaultFailed)?;
    if restored.as_slice() != key.as_ref() || from_windows.as_ref() != key.as_ref() {
        return Err(AppError::VaultFailed);
    }
    save_if_unchanged(state, previous.as_ref(), &row, false)
}

// 트랜잭션 안에서 이전 행과 비교하고 곧바로 쓴다.
fn save_if_unchanged(
    state: &AppState,
    previous: Option<&VaultRow>,
    row: &VaultRow,
    windows_only: bool,
) -> Result<(), AppError> {
    let mut conn = state.lock_db();
    let tx = conn.transaction()?;
    if vault::get(&tx)?.as_ref() != previous {
        return Err(AppError::VaultFailed);
    }
    match previous {
        None => vault::insert(&tx, row)?,
        Some(_) if windows_only => vault::update_windows(&tx, &row.windows_blob, row.updated_at)?,
        Some(_) => vault::update_recovery(&tx, row)?,
    }
    tx.commit()?;
    Ok(())
}

/// 복구 비밀번호로 열어 현재 Windows 계정에 다시 등록한다.
pub fn unlock_vault(state: &AppState, password: &str, now: i64) -> Result<(), AppError> {
    let row = vault::get(&state.lock_db())?.ok_or(AppError::VaultLocked)?;
    if row.kdf_memory_kib <= 0
        || row.kdf_memory_kib > MAX_MEMORY_KIB
        || row.kdf_iterations <= 0
        || row.kdf_iterations > MAX_ITERATIONS
    {
        return Err(AppError::VaultFailed);
    }
    let derived = crypto::derive_key(
        password,
        &row.recovery_salt,
        row.kdf_memory_kib as u32,
        row.kdf_iterations as u32,
    )
    .map_err(|_| AppError::VaultFailed)?;
    let key = crypto::open(&derived, &row.recovery_nonce, &row.recovery_blob)
        .map_err(|_| AppError::WrongPassword)?;
    if key.len() != 32 {
        return Err(AppError::VaultFailed);
    }
    let windows_blob = dpapi::protect(&key).map_err(|_| AppError::VaultFailed)?;
    let check = dpapi::unprotect(&windows_blob).map_err(|_| AppError::VaultFailed)?;
    if check.as_slice() != key.as_slice() {
        return Err(AppError::VaultFailed);
    }
    let mut replacement = row.clone();
    replacement.windows_blob = windows_blob;
    replacement.updated_at = now.max(row.created_at);
    save_if_unchanged(state, Some(&row), &replacement, true)
}

/// 잠금 상태, 본문의 잠긴 값과 자동 백업 수를 조회한다.
pub fn get_vault_status(state: &AppState) -> Result<VaultStatus, AppError> {
    let conn = state.lock_db();
    let row = vault::get(&conn)?;
    let secret_count = vault::count_secrets(&conn)?;
    drop(conn);
    let status = match row {
        None => "notSet",
        Some(row) if windows_key(&row).is_ok() => "ready",
        Some(_) => "needsPassword",
    };
    let auto_backup_count = state
        .db_path
        .parent()
        .and_then(|p| std::fs::read_dir(p.join("backups")).ok())
        .map_or(0, |entries| {
            entries
                .flatten()
                .filter(|e| {
                    e.file_type().is_ok_and(|t| t.is_file())
                        && e.file_name()
                            .to_str()
                            .is_some_and(|n| db::backup_date(n).is_some())
                })
                .count()
        });
    Ok(VaultStatus {
        state: status,
        secret_count,
        auto_backup_count,
    })
}

#[cfg(test)]
#[path = "vault_tests.rs"]
mod tests;
