use std::path::Path;
use tracing_subscriber::{filter::Targets, layer::SubscriberExt, util::SubscriberInitExt};
/// 민감한 데이터를 제외한 앱 로그를 날짜별 파일에 기록한다.
pub fn init(dir: &Path) {
    let appender = tracing_appender::rolling::Builder::new()
        .rotation(tracing_appender::rolling::Rotation::DAILY)
        .filename_prefix("recall")
        .filename_suffix("log")
        .max_log_files(14)
        .build(dir);
    if let Ok(writer) = appender {
        let level = if cfg!(debug_assertions) {
            tracing::Level::DEBUG
        } else {
            tracing::Level::INFO
        };
        let _ = tracing_subscriber::registry()
            .with(Targets::new().with_target("recall_lib", level))
            .with(
                tracing_subscriber::fmt::layer()
                    .with_ansi(false)
                    .with_writer(writer),
            )
            .try_init();
    }
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        if let Some(location) = info.location() {
            let file = Path::new(location.file())
                .file_name()
                .and_then(|name| name.to_str())
                .unwrap_or("unknown");
            tracing::error!(file, line = location.line(), "패닉 발생");
        }
        if cfg!(debug_assertions) {
            previous(info);
        }
    }));
}
