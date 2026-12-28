pub mod clipboard;
pub mod dpapi;

/// 기억한 순번과 현재 순번이 모두 같을 때만 클립보드를 지운다.
pub fn should_clear(remembered: Option<u32>, expected: u32, observed: u32) -> bool {
    expected != 0 && remembered == Some(expected) && observed == expected
}
