// Windows 사용자 계정으로 자료를 보호하고 복원한다.

use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::{LocalFree, HLOCAL},
        Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        },
    },
};
use zeroize::{Zeroize, Zeroizing};

#[derive(Debug, thiserror::Error)]
#[error("Windows 데이터 보호에 실패했습니다")]
pub struct DpapiError;

fn blob(data: &[u8]) -> Result<CRYPT_INTEGER_BLOB, DpapiError> {
    Ok(CRYPT_INTEGER_BLOB {
        cbData: data.len().try_into().map_err(|_| DpapiError)?,
        pbData: data.as_ptr().cast_mut(),
    })
}

/// 현재 Windows 사용자 계정으로 자료를 보호한다.
pub fn protect(data: &[u8]) -> Result<Vec<u8>, DpapiError> {
    if data.is_empty() {
        return Err(DpapiError);
    }
    let input = blob(data)?;
    let entropy = blob(b"recall-vault-v1")?;
    let mut output = CRYPT_INTEGER_BLOB::default();
    // SAFETY: 입력 슬라이스는 호출 동안 유효하고 출력은 Windows가 할당한다.
    unsafe {
        CryptProtectData(
            &input,
            PCWSTR::null(),
            Some(&entropy),
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    }
    .map_err(|_| DpapiError)?;
    // SAFETY: 성공한 DPAPI 출력은 길이만큼 유효하며 LocalFree로 한 번 해제한다.
    let result = unsafe {
        let bytes = std::slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        let _ = LocalFree(Some(HLOCAL(output.pbData.cast())));
        bytes
    };
    Ok(result)
}

/// 현재 사용자 계정으로 자료를 열고 Windows 버퍼의 평문을 지운다.
pub fn unprotect(data: &[u8]) -> Result<Zeroizing<Vec<u8>>, DpapiError> {
    if data.is_empty() {
        return Err(DpapiError);
    }
    let input = blob(data)?;
    let entropy = blob(b"recall-vault-v1")?;
    let mut output = CRYPT_INTEGER_BLOB::default();
    // SAFETY: 입력과 추가값은 호출 동안 유효하고 출력은 Windows가 할당한다.
    unsafe {
        CryptUnprotectData(
            &input,
            None,
            Some(&entropy),
            None,
            None,
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut output,
        )
    }
    .map_err(|_| DpapiError)?;
    // SAFETY: 성공한 출력 버퍼는 길이만큼 유효하고 지운 뒤 LocalFree로 해제한다.
    let result = unsafe {
        let bytes = std::slice::from_raw_parts_mut(output.pbData, output.cbData as usize);
        let result = Zeroizing::new(bytes.to_vec());
        bytes.zeroize();
        let _ = LocalFree(Some(HLOCAL(output.pbData.cast())));
        result
    };
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    /// TC-SEC-01 Windows 계정 보호를 왕복한다.
    #[test]
    fn round_trip() {
        let encrypted = protect(b"example").unwrap();
        assert_eq!(&**unprotect(&encrypted).unwrap(), b"example");
    }
    /// TC-SEC-02 손상되거나 비어 있거나 엉뚱한 자료를 거절한다.
    #[test]
    fn invalid_data() {
        let mut encrypted = protect(b"example").unwrap();
        let index = encrypted.len() / 2;
        encrypted[index] ^= 1;
        assert!(unprotect(&encrypted).is_err());
        assert!(unprotect(&[]).is_err());
        assert!(protect(&[]).is_err());
        assert!(unprotect(b"invalid").is_err());
    }
}
