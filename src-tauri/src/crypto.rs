// DB와 운영체제에 의존하지 않는 암호화 함수를 모은다.

use argon2::{Algorithm, Argon2, Params, Version};
use chacha20poly1305::{
    aead::{AeadInOut, KeyInit},
    XChaCha20Poly1305,
};
use zeroize::Zeroizing;

/// 사용 후 지워지는 32바이트 데이터 열쇠다.
pub type DataKey = Zeroizing<[u8; 32]>;

/// 인증 암호문과 그 암호화에 사용한 nonce다.
pub struct Sealed {
    pub nonce: [u8; 24],
    pub ciphertext: Vec<u8>,
}

#[derive(Debug, thiserror::Error)]
#[error("암호화 처리에 실패했습니다")]
pub struct CryptoError;

/// 운영체제 난수로 데이터 열쇠를 만든다.
pub fn new_key() -> Result<DataKey, CryptoError> {
    let mut key = Zeroizing::new([0; 32]);
    getrandom::fill(&mut *key).map_err(|_| CryptoError)?;
    Ok(key)
}

/// 매번 새 nonce를 사용해 값을 인증 암호화한다.
pub fn seal(key: &DataKey, plain: &[u8]) -> Result<Sealed, CryptoError> {
    let cipher = XChaCha20Poly1305::new_from_slice(key.as_ref()).map_err(|_| CryptoError)?;
    let mut nonce = [0; 24];
    getrandom::fill(&mut nonce).map_err(|_| CryptoError)?;
    let mut buffer = Zeroizing::new(Vec::with_capacity(plain.len().saturating_add(16)));
    buffer.extend_from_slice(plain);
    cipher
        .encrypt_in_place((&nonce).into(), b"", &mut *buffer)
        .map_err(|_| CryptoError)?;
    Ok(Sealed {
        nonce,
        ciphertext: std::mem::take(&mut *buffer),
    })
}

/// 인증 실패의 원인을 구분하지 않고 오류를 반환한다.
pub fn open(
    key: &DataKey,
    nonce: &[u8],
    ciphertext: &[u8],
) -> Result<Zeroizing<Vec<u8>>, CryptoError> {
    let nonce: &[u8; 24] = nonce.try_into().map_err(|_| CryptoError)?;
    let cipher = XChaCha20Poly1305::new_from_slice(key.as_ref()).map_err(|_| CryptoError)?;
    let mut buffer = Zeroizing::new(ciphertext.to_vec());
    cipher
        .decrypt_in_place(nonce.into(), b"", &mut *buffer)
        .map_err(|_| CryptoError)?;
    Ok(buffer)
}

/// 저장된 Argon2id 설정으로 복구 비밀번호에서 열쇠를 만든다.
pub fn derive_key(
    password: &str,
    salt: &[u8],
    memory_kib: u32,
    iterations: u32,
) -> Result<DataKey, CryptoError> {
    let params = Params::new(memory_kib, iterations, 1, Some(32)).map_err(|_| CryptoError)?;
    let argon = Argon2::new(Algorithm::Argon2id, Version::V0x13, params);
    let mut key = Zeroizing::new([0; 32]);
    argon
        .hash_password_into(password.as_bytes(), salt, &mut *key)
        .map_err(|_| CryptoError)?;
    Ok(key)
}

#[cfg(test)]
mod tests {
    use super::*;
    /// TC-SEC-01 왕복과 nonce별 암호문 차이를 확인한다.
    #[test]
    fn round_trip() {
        let key = new_key().unwrap();
        let a = seal(&key, b"example").unwrap();
        let b = seal(&key, b"example").unwrap();
        assert_ne!(a.ciphertext, b.ciphertext);
        assert_eq!(&**open(&key, &a.nonce, &a.ciphertext).unwrap(), b"example");
    }
    /// TC-SEC-02 암호문과 nonce 변조는 모두 거절한다.
    #[test]
    fn tampering() {
        let key = new_key().unwrap();
        let mut s = seal(&key, b"example").unwrap();
        s.ciphertext[0] ^= 1;
        assert!(open(&key, &s.nonce, &s.ciphertext).is_err());
        s.ciphertext[0] ^= 1;
        s.nonce[0] ^= 1;
        assert!(open(&key, &s.nonce, &s.ciphertext).is_err());
        assert!(open(&key, &[], &s.ciphertext).is_err());
    }
    /// TC-SEC-01 복구 열쇠가 입력과 설정에 따라 결정되는지 확인한다.
    #[test]
    fn derivation() {
        let a = derive_key("password", b"1234567890123456", 32, 2).unwrap();
        assert_eq!(
            *a,
            *derive_key("password", b"1234567890123456", 32, 2).unwrap()
        );
        assert_ne!(
            *a,
            *derive_key("password2", b"1234567890123456", 32, 2).unwrap()
        );
        assert_ne!(
            *a,
            *derive_key("password", b"2234567890123456", 32, 2).unwrap()
        );
        assert!(derive_key("password", b"1234567890123456", 0, 0).is_err());
    }
}
