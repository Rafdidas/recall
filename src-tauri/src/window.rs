/// 디버그 실행이 운영용 데이터를 사용하지 않도록 식별자를 검사한다.
pub fn is_allowed_identifier(identifier: &str, is_debug: bool) -> bool {
    !is_debug || identifier.ends_with(".dev")
}

/// 앱 화면과 개발 서버로의 이동만 허용한다.
pub fn is_app_url(url: &tauri::Url, is_debug: bool) -> bool {
    url.scheme() == "http"
        && ((url.host_str() == Some("tauri.localhost") && url.port().is_none())
            || (is_debug && url.host_str() == Some("localhost") && url.port() == Some(1420)))
}

#[cfg(test)]
mod tests {
    use super::*;
    // 디버그 빌드에서 개발 식별자만 허용한다.
    #[test]
    fn identifier() {
        assert!(!is_allowed_identifier("com.recall.desktop", true));
        assert!(is_allowed_identifier("com.recall.desktop.dev", true));
        assert!(is_allowed_identifier("com.recall.desktop", false));
    }
    // 앱 자신의 주소만 허용한다.
    #[test]
    fn navigation() {
        let cases = [
            ("http://tauri.localhost/", true, true),
            ("http://localhost:1420/", true, true),
            ("http://localhost:1420/", false, false),
            ("https://example.com/", true, false),
            ("http://tauri.localhost.example.com/", true, false),
            ("http://localhost:3000/", true, false),
        ];
        for (url, debug, allowed) in cases {
            assert_eq!(is_app_url(&tauri::Url::parse(url).unwrap(), debug), allowed);
        }
    }
}
