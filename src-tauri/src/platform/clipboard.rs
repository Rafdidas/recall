use arboard::{Clipboard, SetExtWindows};
use std::{thread, time::Duration};
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, GetClipboardSequenceNumber, OpenClipboard,
};

/// 클립보드의 내부 오류를 외부에 노출하지 않는다.
pub struct ClipboardError;

/// 기록 제외 표시와 함께 쓰고 Windows 순번을 받는다.
pub fn write_secret(text: &str) -> Result<u32, ClipboardError> {
    let mut clipboard = Clipboard::new().map_err(|_| ClipboardError)?;
    // SAFETY: 인자와 포인터 없이 쓰기 전의 순번만 읽는다.
    let before = unsafe { GetClipboardSequenceNumber() };
    let result = clipboard.set().exclude_from_monitoring().text(text);
    // SAFETY: 인자와 포인터 없이 현재 순번만 읽는 Windows 함수다.
    let sequence = unsafe { GetClipboardSequenceNumber() };
    if result.is_err() {
        // 글자 쓰기 뒤 기록 제외 표시가 실패했을 수 있으므로 바뀐 경우만 지운다.
        // 읽은 뒤 다른 복사가 끼어들면 그 내용을 지우지 않도록 순번을 다시 확인한다.
        if sequence != before {
            if sequence == 0 {
                let _ = clipboard.clear();
            } else {
                let _ = clear_if_unchanged(sequence);
            }
        }
        return Err(ClipboardError);
    }
    if sequence == 0 {
        let _ = clipboard.clear();
        return Err(ClipboardError);
    }
    Ok(sequence)
}

/// 클립보드를 연 뒤 순번을 확인해 다른 프로그램의 내용을 보호한다.
pub fn clear_if_unchanged(sequence: u32) -> Result<(), ClipboardError> {
    let mut opened = false;
    for _ in 0..5 {
        // SAFETY: 창 소유자 없이 시스템 클립보드를 열며 성공하면 반드시 닫는다.
        if unsafe { OpenClipboard(None) }.is_ok() {
            opened = true;
            break;
        }
        thread::sleep(Duration::from_millis(20));
    }
    if !opened {
        return Err(ClipboardError);
    }
    // SAFETY: 위에서 클립보드를 열었으며 닫기 전 순번을 확인하고 필요한 경우만 비운다.
    let result = unsafe {
        let observed = GetClipboardSequenceNumber();
        let emptied = if super::should_clear(Some(sequence), sequence, observed) {
            EmptyClipboard()
        } else {
            Ok(())
        };
        let closed = CloseClipboard();
        emptied.and(closed)
    };
    result.map_err(|_| ClipboardError)
}
