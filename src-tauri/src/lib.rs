pub mod cache;
#[cfg(not(mobile))]
pub mod mic;

#[cfg(not(mobile))]
use mic::{MicChunk, MicState};
use std::path::{Path, PathBuf};
#[cfg(not(mobile))]
use tauri::ipc::Channel;
use tauri::ipc::{InvokeBody, Request, Response};
#[cfg(not(mobile))]
use tauri::State;
use tauri::{AppHandle, Manager};

fn app_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app_data_dir: {e}"))
}

fn header_str<'a>(request: &'a Request<'_>, name: &str) -> Result<&'a str, String> {
    request
        .headers()
        .get(name)
        .ok_or_else(|| format!("Missing required header: {name}"))?
        .to_str()
        .map_err(|e| format!("Invalid UTF-8 in header {name}: {e}"))
}

#[tauri::command]
fn cache_put(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let base = app_data_dir(&app)?;
    match request.body() {
        InvokeBody::Raw(bytes) => {
            let bucket = header_str(&request, "x-cache-bucket")?;
            let key = header_str(&request, "x-cache-key")?;
            cache::write_cache_bytes(&base, bucket, key, bytes.as_slice())
        }
        InvokeBody::Json(val) => {
            if let Some(arr) = val.as_array() {
                let bucket = header_str(&request, "x-cache-bucket")?;
                let key = header_str(&request, "x-cache-key")?;
                let mut bytes = Vec::with_capacity(arr.len());
                for item in arr {
                    let n = item
                        .as_u64()
                        .and_then(|v| u8::try_from(v).ok())
                        .ok_or_else(|| "Invalid byte in cache_put JSON array".to_string())?;
                    bytes.push(n);
                }
                cache::write_cache_bytes(&base, bucket, key, &bytes)
            } else if let Some(obj) = val.as_object() {
                let bucket = obj
                    .get("bucket")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| "Missing bucket in cache_put payload".to_string())?;
                let key = obj
                    .get("key")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| "Missing key in cache_put payload".to_string())?;
                let data_b64 = obj
                    .get("dataB64")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| "Missing dataB64 in cache_put payload".to_string())?;
                let bytes = cache::decode_base64(data_b64)?;
                cache::write_cache_bytes(&base, bucket, key, &bytes)
            } else {
                Err("Expected raw binary or JSON payload for cache_put".to_string())
            }
        }
    }
}

#[tauri::command]
fn cache_get(app: AppHandle, bucket: String, key: String) -> Result<Response, String> {
    let base = app_data_dir(&app)?;
    match cache::read_cache_bytes(&base, &bucket, &key)? {
        Some(bytes) => Ok(Response::new(bytes)),
        None => Err("CACHE_MISS".to_string()),
    }
}

#[tauri::command]
fn cache_has(app: AppHandle, bucket: String, key: String) -> Result<bool, String> {
    let base = app_data_dir(&app)?;
    cache::has_cache_entry(&base, &bucket, &key)
}

#[tauri::command]
fn cache_delete(app: AppHandle, bucket: String, key: String) -> Result<(), String> {
    let base = app_data_dir(&app)?;
    cache::delete_cache_entry(&base, &bucket, &key)
}

#[tauri::command]
fn cache_list(app: AppHandle, bucket: String) -> Result<Vec<(String, u64)>, String> {
    let base = app_data_dir(&app)?;
    cache::list_cache_entries(&base, &bucket)
}

#[tauri::command]
fn kv_get(app: AppHandle, key: String) -> Result<Option<String>, String> {
    let base = app_data_dir(&app)?;
    cache::read_kv(&base, &key)
}

#[tauri::command]
fn kv_set(app: AppHandle, key: String, value: String) -> Result<(), String> {
    let base = app_data_dir(&app)?;
    cache::write_kv(&base, &key, &value)
}

fn strip_verbatim_prefix(path: &str) -> String {
    path.strip_prefix(r"\\?\").unwrap_or(path).to_string()
}

#[tauri::command]
fn get_mushaf_page_path(app: AppHandle, page: u16) -> Result<String, String> {
    if !(1..=604).contains(&page) {
        return Err(format!("Invalid Mushaf page: {page} (expected 1..=604)"));
    }
    let filename = format!("{page:03}.gif");

    if let Ok(resource_dir) = app.path().resource_dir() {
        let bundled = resource_dir.join("mushaf").join("pages").join(&filename);
        if bundled.is_file() {
            return Ok(strip_verbatim_prefix(&bundled.to_string_lossy()));
        }
    }

    if cfg!(debug_assertions) {
        let dev_candidates = [
            Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("../public/mushaf/pages")
                .join(&filename),
            Path::new("../public/mushaf/pages").join(&filename),
        ];
        for candidate in dev_candidates {
            if candidate.is_file() {
                let canonical = candidate.canonicalize().unwrap_or(candidate);
                return Ok(strip_verbatim_prefix(&canonical.to_string_lossy()));
            }
        }
    }

    Err(format!("Mushaf page {filename} not found"))
}

#[cfg(not(mobile))]
#[tauri::command]
async fn mic_start(state: State<'_, MicState>, on_chunk: Channel<MicChunk>) -> Result<u32, String> {
    let mic = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || mic.start(on_chunk))
        .await
        .map_err(|e| format!("Mic start task failed: {e}"))?
}

#[cfg(not(mobile))]
#[tauri::command]
async fn mic_stop(state: State<'_, MicState>) -> Result<(), String> {
    let mic = state.inner().clone();
    tauri::async_runtime::spawn_blocking(move || mic.stop())
        .await
        .map_err(|e| format!("Mic stop task failed: {e}"))?
}

#[cfg(any(not(mobile), test))]
const ALLOWED_UPDATE_URL_PREFIX: &str = "https://github.com/jafoam/Kafi/releases/download/";

#[cfg(any(not(mobile), test))]
fn validate_update_request(url: &str, filename: &str) -> Result<(), String> {
    if !url.starts_with(ALLOWED_UPDATE_URL_PREFIX) {
        return Err("Unsupported update URL".to_string());
    }
    if filename.is_empty()
        || filename.contains("..")
        || !filename
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
    {
        return Err("Invalid update filename".to_string());
    }
    let lower = filename.to_ascii_lowercase();
    if !(lower.ends_with(".dmg") || lower.ends_with(".exe") || lower.ends_with(".msi")) {
        return Err("Unsupported installer format".to_string());
    }
    Ok(())
}

#[cfg(not(mobile))]
fn download_and_open_update_blocking(
    updates_dir: PathBuf,
    url: String,
    filename: String,
    expected_size: u64,
    on_progress: Channel<u8>,
) -> Result<(), String> {
    use std::process::{Command, Stdio};
    use std::time::Duration;

    std::fs::create_dir_all(&updates_dir)
        .map_err(|e| format!("Failed to create updates dir: {e}"))?;

    let dest_path = updates_dir.join(&filename);
    let part_path = updates_dir.join(format!("{filename}.part"));
    let _ = std::fs::remove_file(&part_path);

    let mut cmd = Command::new("curl");
    cmd.args(["-fLsS", "-o"])
        .arg(&part_path)
        .arg(&url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed to start curl for update download: {e}"))?;

    let mut last_pct: u8 = 0;
    let _ = on_progress.send(0);

    loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|e| format!("Failed while waiting for curl: {e}"))?
        {
            if !status.success() {
                let _ = std::fs::remove_file(&part_path);
                return Err(format!("Update download failed (exit {status})"));
            }
            break;
        }
        if expected_size > 0 {
            if let Ok(meta) = std::fs::metadata(&part_path) {
                let pct = ((meta.len().saturating_mul(100)) / expected_size).min(99) as u8;
                if pct != last_pct {
                    last_pct = pct;
                    let _ = on_progress.send(pct);
                }
            }
        }
        std::thread::sleep(Duration::from_millis(150));
    }

    let _ = std::fs::remove_file(&dest_path);
    std::fs::rename(&part_path, &dest_path)
        .map_err(|e| format!("Failed to finalize update file: {e}"))?;
    let _ = on_progress.send(100);

    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&dest_path)
            .spawn()
            .map_err(|e| format!("Failed to open macOS installer: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        if filename.to_ascii_lowercase().ends_with(".msi") {
            Command::new("msiexec")
                .arg("/i")
                .arg(&dest_path)
                .spawn()
                .map_err(|e| format!("Failed to launch MSI installer: {e}"))?;
        } else {
            Command::new(&dest_path)
                .spawn()
                .map_err(|e| format!("Failed to launch Windows installer: {e}"))?;
        }
    }

    Ok(())
}

#[cfg(not(mobile))]
#[tauri::command]
async fn download_and_open_update(
    app: AppHandle,
    url: String,
    filename: String,
    expected_size: u64,
    on_progress: Channel<u8>,
) -> Result<(), String> {
    validate_update_request(&url, &filename)?;
    let updates_dir = app
        .path()
        .app_cache_dir()
        .unwrap_or_else(|_| std::env::temp_dir().join("kafi"))
        .join("updates");

    tauri::async_runtime::spawn_blocking(move || {
        download_and_open_update_blocking(updates_dir, url, filename, expected_size, on_progress)
    })
    .await
    .map_err(|e| format!("Update task failed: {e}"))?
}

#[cfg(any(target_os = "macos", test))]
fn escape_applescript_str(input: &str) -> String {
    input
        .replace('\\', "\\\\")
        .replace('"', "\\\"")
        .replace(['\r', '\n'], " ")
}

#[cfg(any(target_os = "windows", test))]
fn escape_xml_str(input: &str) -> String {
    input
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
        .replace(['\r', '\n'], " ")
}

#[cfg(not(mobile))]
#[tauri::command]
fn notify_update_available(title: String, body: String) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    {
        let script = format!(
            "display notification \"{}\" with title \"{}\"",
            escape_applescript_str(&body),
            escape_applescript_str(&title)
        );
        std::process::Command::new("osascript")
            .args(["-e", &script])
            .spawn()
            .map_err(|e| format!("Failed to display macOS notification: {e}"))?;
    }

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let xml_title = escape_xml_str(&title);
        let xml_body = escape_xml_str(&body);
        let ps = format!(
            "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] > $null; \
             [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] > $null; \
             $xml = New-Object Windows.Data.Xml.Dom.XmlDocument; \
             $xml.LoadXml('<toast><visual><binding template=\"ToastText02\"><text id=\"1\">{xml_title}</text><text id=\"2\">{xml_body}</text></binding></visual></toast>'); \
             $toast = [Windows.UI.Notifications.ToastNotification]::new($xml); \
             [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Kafi').Show($toast)"
        );
        std::process::Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Failed to display Windows notification: {e}"))?;
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = (title, body);
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();

    #[cfg(not(mobile))]
    let builder = builder
        .manage(MicState::default())
        .invoke_handler(tauri::generate_handler![
            cache_put,
            cache_get,
            cache_has,
            cache_delete,
            cache_list,
            kv_get,
            kv_set,
            get_mushaf_page_path,
            mic_start,
            mic_stop,
            download_and_open_update,
            notify_update_available,
        ]);

    #[cfg(mobile)]
    let builder = builder.invoke_handler(tauri::generate_handler![
        cache_put,
        cache_get,
        cache_has,
        cache_delete,
        cache_list,
        kv_get,
        kv_set,
        get_mushaf_page_path,
    ]);

    builder
        .run(tauri::generate_context!())
        .expect("error while running Kafi application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_strip_verbatim_prefix() {
        assert_eq!(
            strip_verbatim_prefix(r"\\?\C:\Users\me\Ayat\public\mushaf\pages\001.gif"),
            r"C:\Users\me\Ayat\public\mushaf\pages\001.gif"
        );
        assert_eq!(
            strip_verbatim_prefix("/Users/me/Ayat/public/mushaf/pages/001.gif"),
            "/Users/me/Ayat/public/mushaf/pages/001.gif"
        );
    }

    #[test]
    fn test_validate_update_request() {
        assert!(validate_update_request(
            "https://github.com/jafoam/Kafi/releases/download/v0.1.0-alpha.7/kafi-0.1.0-alpha.7-macos-arm64.dmg",
            "kafi-0.1.0-alpha.7-macos-arm64.dmg"
        ).is_ok());
        assert!(validate_update_request(
            "https://github.com/jafoam/Kafi/releases/download/v0.1.0-alpha.7/kafi-0.1.0-alpha.7-windows-x64-setup.exe",
            "kafi-0.1.0-alpha.7-windows-x64-setup.exe"
        ).is_ok());
        assert!(validate_update_request(
            "https://evil.example/kafi.dmg",
            "kafi.dmg"
        ).is_err());
        assert!(validate_update_request(
            "https://github.com/jafoam/Kafi/releases/download/v0.1.0-alpha.7/kafi.dmg",
            "../evil.dmg"
        ).is_err());
        assert!(validate_update_request(
            "https://github.com/jafoam/Kafi/releases/download/v0.1.0-alpha.7/kafi.sh",
            "kafi.sh"
        ).is_err());
    }

    #[test]
    fn test_notification_escaping() {
        assert_eq!(escape_applescript_str("Kafi \"v7\"\nbaru"), "Kafi \\\"v7\\\" baru");
        assert_eq!(escape_xml_str("A & B <C> \"D\""), "A &amp; B &lt;C&gt; &quot;D&quot;");
    }
}
