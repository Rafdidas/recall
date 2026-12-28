use crate::{
    crypto, db,
    error::{AppError, BODY_TOO_LONG},
    models::{NewSecret, RevealedSecret},
    services::vault,
};
use rusqlite::Connection;
use std::collections::{HashMap, HashSet};

const SAVED: char = '\u{10ff00}';
const TEMP: char = '\u{10ff01}';
const END: char = '\u{10ff0f}';
const DIGIT: u32 = 0x10ff10;
const MISSING: &str = "붙여 넣은 잠긴 값을 찾을 수 없습니다. 지우고 다시 입력해 주세요";

#[derive(Clone, Copy)]
struct Mark {
    start: usize,
    end: usize,
    temp: bool,
    id: i64,
}

// 시작 문자를 다시 만나면 그 위치에서 새 표시를 찾는다.
fn marks(text: &str) -> Vec<Mark> {
    if !text.contains([SAVED, TEMP]) {
        return Vec::new();
    }
    let chars: Vec<(usize, char)> = text.char_indices().collect();
    let mut result = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        let (start, ch) = chars[i];
        if ch != SAVED && ch != TEMP {
            i += 1;
            continue;
        }
        let mut j = i + 1;
        let mut id = 0i64;
        let mut count = 0;
        while j < chars.len() {
            let c = chars[j].1 as u32;
            if !(DIGIT..=DIGIT + 9).contains(&c) {
                break;
            }
            if count == 0 && c == DIGIT {
                break;
            }
            count += 1;
            if count > 15 {
                break;
            }
            id = id * 10 + (c - DIGIT) as i64;
            j += 1;
        }
        if count > 0 && count <= 15 && j < chars.len() && chars[j].1 == END {
            result.push(Mark {
                start,
                end: chars[j].0 + END.len_utf8(),
                temp: ch == TEMP,
                id,
            });
            i = j + 1;
        } else {
            i += 1;
        }
    }
    result
}

fn mark(id: i64) -> String {
    let mut s = String::from(SAVED);
    for c in id.to_string().bytes() {
        if let Some(ch) = char::from_u32(DIGIT + (c - b'0') as u32) {
            s.push(ch);
        }
    }
    s.push(END);
    s
}

fn invalid(message: &str) -> AppError {
    AppError::Validation {
        message: message.into(),
        field: Some("body"),
    }
}

/// 임시 표시와 입력의 짝 및 값의 길이를 열쇠보다 먼저 검사한다.
pub fn validate(body: &str, values: &[NewSecret]) -> Result<(), AppError> {
    let expected: HashSet<i64> = marks(body)
        .iter()
        .filter(|m| m.temp)
        .map(|m| m.id)
        .collect();
    let actual: HashSet<i64> = values.iter().map(|v| v.temp_id).collect();
    if actual.len() != values.len() || actual != expected {
        return Err(invalid(MISSING));
    }
    for v in values {
        if v.value.trim().is_empty() {
            return Err(invalid("잠글 글자를 선택하세요"));
        }
        if v.value.len() > 16384 {
            return Err(invalid(
                "잠글 수 있는 길이를 넘었습니다. 16KB까지 잠글 수 있습니다",
            ));
        }
    }
    Ok(())
}

/// 암호문을 저장하거나 복제하고 한 번만 앞에서부터 본문을 재구성한다.
pub fn save(
    conn: &Connection,
    note_id: i64,
    body: &str,
    old: &str,
    values: &[NewSecret],
    now: i64,
) -> Result<String, AppError> {
    // 새 번호를 먼저 받아야 임시 표시를 저장된 표시로 바꿀 수 있다.
    let mut replacements = save_new_values(conn, note_id, values, now)?;
    let (out, active) = rebuild_body(conn, note_id, body, old, &mut replacements, now)?;
    if out.len() > 1_048_576 {
        return Err(invalid(BODY_TOO_LONG));
    }
    // 잘라낸 값을 다른 메모에 붙일 수 있도록 다음 시작 전까지 보관한다.
    db::secrets::detach_missing(conn, note_id, &active, now)?;
    if !values.is_empty() {
        db::app::put(conn, db::app::StateKey::CleanupPending, "true", now)?;
    }
    Ok(out)
}

// 새 값을 암호화해 각 임시 번호에 대응하는 저장 번호를 구한다.
fn save_new_values(
    conn: &Connection,
    note_id: i64,
    values: &[NewSecret],
    now: i64,
) -> Result<HashMap<(bool, i64), i64>, AppError> {
    let mut replacements = HashMap::new();
    if !values.is_empty() {
        let key = vault::data_key(conn)?;
        for v in values {
            let sealed =
                crypto::seal(&key, v.value.as_bytes()).map_err(|_| AppError::VaultFailed)?;
            let id = db::secrets::insert(conn, note_id, &sealed.nonce, &sealed.ciphertext, now)?;
            replacements.insert((true, v.temp_id), id);
        }
    }
    Ok(replacements)
}

// 표시 사이의 원문을 순서대로 이어 붙여 치환한 결과를 다시 읽지 않는다.
fn rebuild_body(
    conn: &Connection,
    note_id: i64,
    body: &str,
    old: &str,
    replacements: &mut HashMap<(bool, i64), i64>,
    now: i64,
) -> Result<(String, HashSet<i64>), AppError> {
    let old_ids: HashSet<i64> = marks(old)
        .iter()
        .filter(|m| !m.temp)
        .map(|m| m.id)
        .collect();
    let mut active = HashSet::new();
    let mut out = String::new();
    let mut pos = 0;
    for m in marks(body) {
        out.push_str(&body[pos..m.start]);
        let id = if let Some(id) = replacements.get(&(m.temp, m.id)) {
            Some(*id)
        } else if !m.temp {
            match db::secrets::get(conn, m.id)? {
                Some(row) if row.note_id != note_id => {
                    // 다른 메모가 지워져도 남도록 암호문을 새 행으로 복제한다.
                    let id = db::secrets::insert(conn, note_id, &row.nonce, &row.ciphertext, now)?;
                    replacements.insert((false, m.id), id);
                    Some(id)
                }
                Some(_) => {
                    db::secrets::attach(conn, m.id)?;
                    Some(m.id)
                }
                // 원래부터 깨진 표시는 다른 내용의 수정을 막지 않도록 보존한다.
                None if old_ids.contains(&m.id) => None,
                None => return Err(invalid(MISSING)),
            }
        } else {
            return Err(invalid(MISSING));
        };
        if let Some(id) = id {
            active.insert(id);
            out.push_str(&mark(id));
        } else {
            out.push_str(&body[m.start..m.end]);
        }
        pos = m.end;
    }
    out.push_str(&body[pos..]);
    Ok((out, active))
}

/// 이전 실행에서 분리된 값만 앱 시작 시 정리한다.
pub fn delete_detached(conn: &Connection) -> Result<(), AppError> {
    db::secrets::delete_detached(conn)?;
    Ok(())
}

/// 검색 결과에서 표시를 자르기 전에 가린다.
pub fn mask(body: &str) -> String {
    let mut result = String::new();
    let mut pos = 0;
    for m in marks(body) {
        result.push_str(&body[pos..m.start]);
        result.push_str("••••••••");
        pos = m.end;
    }
    result.push_str(&body[pos..]);
    result
}

/// 행이 있는지 먼저 확인하고 하나의 값만 복호화한다.
pub fn reveal(conn: &Connection, id: i64) -> Result<RevealedSecret, AppError> {
    let row = db::secrets::get(conn, id)?.ok_or(AppError::SecretUnreadable)?;
    let key = vault::data_key(conn)?;
    let mut plain =
        crypto::open(&key, &row.nonce, &row.ciphertext).map_err(|_| AppError::SecretUnreadable)?;
    let value = String::from_utf8(std::mem::take(&mut *plain)).map_err(|e| {
        use zeroize::Zeroize;
        e.into_bytes().zeroize();
        AppError::SecretUnreadable
    })?;
    Ok(RevealedSecret { value })
}

#[cfg(test)]
#[path = "secrets_tests.rs"]
mod tests;
