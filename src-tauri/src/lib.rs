pub mod commands;
pub mod crypto;
pub mod db;
pub mod error;
pub mod logging;
pub mod models;
pub mod platform;
pub mod services;
pub mod state;
mod window;

use std::path::Path;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};

fn show_start_error(app: &tauri::App, title: &str, path: &Path, error: db::OpenError) {
    let message = format!("{}\n{}", error::open_error_message(&error), path.display());
    let handle = app.handle().clone();
    app.dialog()
        .message(message)
        .title(title)
        .kind(MessageDialogKind::Error)
        .show(move |_| handle.exit(1));
}

fn create_main_window(app: &tauri::App, title: &str) -> tauri::Result<()> {
    WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
        .title(title)
        .inner_size(1280.0, 800.0)
        .min_inner_size(960.0, 600.0)
        .center()
        .on_navigation(|url| window::is_app_url(url, cfg!(debug_assertions)))
        // 편집기 우클릭 메뉴의 붙여넣기가 묻는 창 없이 클립보드를 읽게 한다(p2_08 · 9.2).
        .enable_clipboard_access()
        .build()?;
    Ok(())
}

// DB 준비에 실패하면 대화상자가 닫힐 때 종료하도록 하고 창은 만들지 않는다.
fn prepare_database(app: &tauri::App, title: &str) -> bool {
    let dir = match app.path().app_data_dir() {
        Ok(dir) => dir,
        Err(_) => {
            show_start_error(
                app,
                title,
                Path::new("recall.db"),
                db::OpenError::CannotOpen,
            );
            return false;
        }
    };
    let path = dir.join("recall.db");
    if std::fs::create_dir_all(&dir).is_err() {
        show_start_error(app, title, &path, db::OpenError::CannotOpen);
        return false;
    }
    let now = commands::now_ms();
    let conn = match db::open(&path, now) {
        Ok(conn) => conn,
        Err(error) => {
            show_start_error(app, title, &path, error);
            return false;
        }
    };
    if services::home::prune_views(&conn, now).is_err() {
        tracing::error!("열람 기록 정리 실패");
    }
    if services::secrets::delete_detached(&conn).is_err() {
        tracing::error!("분리된 잠긴 값 정리 실패");
    }
    app.manage(state::AppState::new(conn, path));
    true
}

/// 단일 인스턴스와 저장소를 준비한 뒤 창을 만든다.
pub fn run() {
    let app = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            commands::notes::create_note,
            commands::notes::update_note,
            commands::notes::get_note,
            commands::notes::list_notes,
            commands::notes::set_favorite,
            commands::notes::set_note_categories,
            commands::notes::remove_note_from_category,
            commands::notes::trash_note,
            commands::notes::restore_note,
            commands::notes::delete_note_permanently,
            commands::notes::empty_trash,
            commands::home::get_home,
            commands::categories::get_sidebar,
            commands::categories::create_category,
            commands::categories::rename_category,
            commands::categories::move_category,
            commands::categories::preview_category_deletion,
            commands::categories::delete_category,
            commands::search::search_notes,
            commands::note_links::search_titles,
            commands::note_links::resolve_note_link,
            commands::note_links::list_backlinks,
            commands::secrets::reveal_secret,
            commands::secrets::copy_with_secrets,
            commands::secrets::clean_old_text,
            commands::vault::get_vault_status,
            commands::vault::set_recovery_password,
            commands::vault::unlock_vault,
            commands::vault::delete_auto_backups,
            commands::app::get_app_state,
            commands::app::save_app_state,
            commands::app::get_app_info,
            commands::app::export_database,
            commands::app::open_external_url
        ])
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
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
            if let Ok(dir) = app.path().app_log_dir() {
                logging::init(&dir);
            }
            tracing::info!(version = env!("CARGO_PKG_VERSION"), "앱 시작");
            if prepare_database(app, title) {
                create_main_window(app, title)?;
                let handle = app.handle().clone();
                std::thread::spawn(move || {
                    if let Some(state) = handle.try_state::<state::AppState>() {
                        if services::secrets::clean_old_text(&state.lock_db()).is_err() {
                            tracing::warn!("옛 글자 정리 실패");
                        }
                    }
                });
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("앱을 시작할 수 없습니다.");
    app.run(|handle, event| {
        if let tauri::RunEvent::Exit = event {
            if let Some(state) = handle.try_state::<state::AppState>() {
                services::secrets::clear_on_exit(&state);
            }
            tracing::info!("앱 종료");
        }
    });
}
