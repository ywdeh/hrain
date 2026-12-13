use base64::Engine;
use minisign_verify::{PublicKey, Signature};
use serde::{Deserialize, Serialize};

const RAW: &str = "https://raw.githubusercontent.com/ywdeh/hrain";
const HEAD_URL: &str = "https://api.github.com/repos/ywdeh/hrain/commits/main";

const PUBLIC_KEY: &str = include_str!("../update-key.pub");
const MAX_EXE_BYTES: u64 = 300 * 1024 * 1024;

#[derive(Deserialize)]
struct Latest {
    version: String,
    #[serde(default)]
    notes: String,
    url: String,
    signature: String,
}

#[derive(Serialize)]
pub struct UpdateInfo {
    version: String,
    notes: String,
}

fn parse(v: &str) -> Vec<u64> {
    v.trim_start_matches('v')
        .split(['.', '-', '+'])
        .take(3)
        .map(|p| p.parse().unwrap_or(0))
        .collect()
}

fn newer(candidate: &str, current: &str) -> bool {
    parse(candidate) > parse(current)
}

fn fresh(url: &str) -> String {
    let t = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    format!("{url}{}t={t}", if url.contains('?') { '&' } else { '?' })
}

fn head() -> Option<String> {
    let sha = ureq::get(HEAD_URL)
        .header("Accept", "application/vnd.github.sha")
        .header("User-Agent", "hrain-updater")
        .call()
        .ok()?
        .body_mut()
        .read_to_string()
        .ok()?;
    let sha = sha.trim().to_string();
    (sha.len() == 40 && sha.chars().all(|c| c.is_ascii_hexdigit())).then_some(sha)
}

fn fetch_latest(rev: &str) -> Result<Latest, String> {
    let mut res = ureq::get(&fresh(&format!("{RAW}/{rev}/latest.json")))
        .header("Cache-Control", "no-cache")
        .header("User-Agent", "hrain-updater")
        .call()
        .map_err(|e| format!("Could not check for updates: {e}"))?;
    res.body_mut()
        .read_json::<Latest>()
        .map_err(|e| format!("The update information is not valid: {e}"))
}

fn decode_b64_text(s: &str) -> Result<String, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(s.trim())
        .map_err(|e| e.to_string())?;
    String::from_utf8(bytes).map_err(|e| e.to_string())
}

fn verify(bytes: &[u8], signature_b64: &str) -> Result<(), String> {
    let key = PublicKey::decode(&decode_b64_text(PUBLIC_KEY)?).map_err(|e| e.to_string())?;
    let sig = Signature::decode(&decode_b64_text(signature_b64)?).map_err(|e| e.to_string())?;
    key.verify(bytes, &sig, false)
        .map_err(|_| "The download did not match the signed update, so nothing was installed. Try again in a few minutes".into())
}

#[tauri::command]
pub async fn check_update() -> Result<Option<UpdateInfo>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let latest = fetch_latest("main")?;
        Ok(newer(&latest.version, env!("CARGO_PKG_VERSION")).then(|| UpdateInfo {
            version: latest.version,
            notes: latest.notes,
        }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn install_update(app: tauri::AppHandle) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(|| -> Result<(), String> {
        let mut tries = 0;
        let bytes = loop {
            tries += 1;
            let rev = head().unwrap_or_else(|| "main".into());
            let latest = fetch_latest(&rev)?;
            if !newer(&latest.version, env!("CARGO_PKG_VERSION")) {
                return Err("You already have the latest version.".into());
            }
            let url = latest.url.replace(&format!("{RAW}/main/"), &format!("{RAW}/{rev}/"));
            let bytes = ureq::get(&fresh(&url))
                .header("Cache-Control", "no-cache")
                .header("User-Agent", "hrain-updater")
                .call()
                .map_err(|e| format!("Could not download the update: {e}"))?
                .body_mut()
                .with_config()
                .limit(MAX_EXE_BYTES)
                .read_to_vec()
                .map_err(|e| format!("Could not download the update: {e}"))?;
            match verify(&bytes, &latest.signature) {
                Ok(()) => break bytes,
                Err(e) if tries >= 4 => return Err(e),
                Err(_) => std::thread::sleep(std::time::Duration::from_secs(4)),
            }
        };

        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let tmp = exe.with_extension("update.tmp");
        std::fs::write(&tmp, &bytes).map_err(|e| format!("Could not save the update next to the app: {e}"))?;
        let swapped = self_replace::self_replace(&tmp).map_err(|e| format!("Could not replace the app: {e}"));
        let _ = std::fs::remove_file(&tmp);
        swapped
    })
    .await
    .map_err(|e| e.to_string())??;
    app.restart();
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn compares_versions() {
        assert!(newer("0.4.1", "0.4.0"));
        assert!(newer("v1.0.0", "0.9.9"));
        assert!(!newer("0.4.0", "0.4.0"));
        assert!(!newer("0.3.9", "0.4.0"));
        assert!(newer("0.10.0", "0.9.0"));
    }
}

