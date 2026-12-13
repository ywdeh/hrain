use std::collections::HashMap;
use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher, Hasher};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{Sender, channel};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde_json::{Value, json};

type Reply = Result<Value, String>;

fn pending() -> &'static Mutex<HashMap<u64, Sender<Reply>>> {
    static MAP: OnceLock<Mutex<HashMap<u64, Sender<Reply>>>> = OnceLock::new();
    MAP.get_or_init(|| Mutex::new(HashMap::new()))
}

pub fn bridge_file() -> Option<PathBuf> {
    let base = std::env::var_os("LOCALAPPDATA")?;
    Some(PathBuf::from(base).join("hrain").join("bridge.json"))
}

fn token() -> String {
    let mut out = String::new();
    for _ in 0..4 {
        out.push_str(&format!("{:016x}", RandomState::new().build_hasher().finish()));
    }
    out
}

pub fn start(emit: impl Fn(Value) + Send + Sync + 'static) -> Result<(), String> {
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let token = token();
    let path = bridge_file().ok_or("no data folder")?;
    std::fs::create_dir_all(path.parent().ok_or("no data folder")?).map_err(|e| e.to_string())?;
    std::fs::write(&path, json!({ "port": port, "token": token }).to_string()).map_err(|e| e.to_string())?;
    let emit = Arc::new(emit);
    let counter = Arc::new(AtomicU64::new(1));
    std::thread::spawn(move || {
        for stream in listener.incoming().flatten() {
            let emit = emit.clone();
            let counter = counter.clone();
            let token = token.clone();
            std::thread::spawn(move || {
                let _ = serve(stream, &token, &*emit, &counter);
            });
        }
    });
    Ok(())
}

fn serve(mut stream: TcpStream, token: &str, emit: &dyn Fn(Value), counter: &AtomicU64) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut line = String::new();
    reader.read_line(&mut line)?;
    let mut length = 0usize;
    let mut authorised = false;
    loop {
        let mut header = String::new();
        reader.read_line(&mut header)?;
        let header = header.trim_end();
        if header.is_empty() {
            break;
        }
        if let Some((name, value)) = header.split_once(':') {
            let value = value.trim();
            match name.to_ascii_lowercase().as_str() {
                "content-length" => length = value.parse().unwrap_or(0),
                "authorization" => authorised = value == format!("Bearer {token}"),
                _ => {}
            }
        }
    }
    if !authorised || !line.starts_with("POST /call") || length > 1 << 20 {
        return respond(&mut stream, 403, &json!({ "ok": false, "error": "not allowed" }));
    }
    let mut body = vec![0u8; length];
    reader.read_exact(&mut body)?;
    let Ok(request) = serde_json::from_slice::<Value>(&body) else {
        return respond(&mut stream, 400, &json!({ "ok": false, "error": "bad request" }));
    };
    let id = counter.fetch_add(1, Ordering::SeqCst);
    let (tx, rx) = channel();
    pending().lock().unwrap().insert(id, tx);
    emit(json!({ "id": id, "op": request["op"], "args": request["args"] }));
    let reply = rx.recv_timeout(Duration::from_secs(30));
    pending().lock().unwrap().remove(&id);
    let out = match reply {
        Ok(Ok(result)) => json!({ "ok": true, "result": result }),
        Ok(Err(error)) => json!({ "ok": false, "error": error }),
        Err(_) => json!({ "ok": false, "error": "hrain did not answer in time" }),
    };
    respond(&mut stream, 200, &out)
}

fn respond(stream: &mut TcpStream, status: u16, body: &Value) -> std::io::Result<()> {
    let text = body.to_string();
    write!(
        stream,
        "HTTP/1.1 {status} OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{text}",
        text.len()
    )?;
    stream.flush()
}

pub fn reply(id: u64, result: Option<Value>, error: Option<String>) {
    if let Some(tx) = pending().lock().unwrap().remove(&id) {
        let _ = tx.send(match error {
            Some(e) => Err(e),
            None => Ok(result.unwrap_or(Value::Null)),
        });
    }
}

pub fn call(op: &str, args: Value) -> Result<Value, String> {
    let path = bridge_file().ok_or("hrain is not available on this system")?;
    let info: Value = std::fs::read_to_string(&path)
        .ok()
        .and_then(|t| serde_json::from_str(&t).ok())
        .ok_or("hrain is not running. Open hrain and try again.")?;
    let port = info["port"].as_u64().ok_or("hrain is not running. Open hrain and try again.")?;
    let token = info["token"].as_str().unwrap_or("");
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(40)))
        .http_status_as_error(false)
        .build()
        .into();
    let mut res = agent
        .post(&format!("http://127.0.0.1:{port}/call"))
        .header("Authorization", &format!("Bearer {token}"))
        .send_json(json!({ "op": op, "args": args }))
        .map_err(|_| "hrain is not running. Open hrain and try again.".to_string())?;
    let out: Value = res.body_mut().read_json().map_err(|e| e.to_string())?;
    if out["ok"].as_bool() == Some(true) {
        Ok(out["result"].clone())
    } else {
        Err(out["error"].as_str().unwrap_or("hrain refused the request").to_string())
    }
}
