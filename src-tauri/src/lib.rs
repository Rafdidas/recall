mod window;

use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};

/// 단일 인스턴스와 창 상태를 설정하고 메인 창을 만든다.
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .setup(|app| {
            let identifier = &app.config().identifier;
            if !window::is_allowed_identifier(identifier, cfg!(debug_assertions)) {
                eprintln!("디버그 빌드는 개발용 식별자(.dev)를 사용해야 합니다.");
                std::process::exit(1);
            }
            let title = if identifier.ends_with(".dev") {
                "Recall (개발)"
            } else {
                "Recall"
            };
            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title(title)
                .inner_size(1280.0, 800.0)
                .min_inner_size(960.0, 600.0)
                .center()
                .on_navigation(|url| window::is_app_url(url, cfg!(debug_assertions)))
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("앱을 시작할 수 없습니다.");
}
