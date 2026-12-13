use std::io::{BufRead, Write};

use serde_json::{Value, json};

use crate::bridge;

const PROTOCOL: &str = "2025-06-18";

fn tools() -> Value {
    json!([
        {
            "name": "get_settings",
            "description": "Read the photo open in hrain: its name and every setting with its current value, default, range and tab. Call this first to learn the setting names.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "set_settings",
            "description": "Change one or more settings on the open photo. Values are clamped to each setting's range. Colours are hex like #2f6b6a. The mixer is a list of 24 numbers: hue, saturation, luminance for red, orange, yellow, green, aqua, blue, purple, magenta. Blend modes are numbers; get_settings lists their names.",
            "inputSchema": {
                "type": "object",
                "properties": { "values": { "type": "object", "description": "Setting names mapped to new values" } },
                "required": ["values"]
            }
        },
        {
            "name": "list_presets",
            "description": "List the built-in and saved presets by name.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "apply_preset",
            "description": "Apply a preset by name. Built-in presets change grain and toning only; saved presets replace every setting.",
            "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] }
        },
        {
            "name": "save_preset",
            "description": "Save the current settings as a preset. An existing preset with the same name is replaced.",
            "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] }
        },
        {
            "name": "reset",
            "description": "Reset every setting, or only one tab (light, colour, mixer, effects or grain).",
            "inputSchema": { "type": "object", "properties": { "tab": { "type": "string", "enum": ["light", "colour", "mixer", "effects", "grain"] } } }
        },
        {
            "name": "preview",
            "description": "Render the open photo with the current settings and return it as an image.",
            "inputSchema": { "type": "object", "properties": { "max_size": { "type": "integer", "description": "Longest side in pixels, 256 to 1600, default 900" } } }
        }
    ])
}

fn tool_result(name: &str, outcome: Result<Value, String>) -> Value {
    match outcome {
        Ok(v) if name == "preview" && v["image"].is_string() => json!({
            "content": [
                { "type": "image", "data": v["image"], "mimeType": v["mimeType"] },
                { "type": "text", "text": format!("{}x{} preview", v["width"], v["height"]) }
            ]
        }),
        Ok(v) => json!({ "content": [{ "type": "text", "text": v.to_string() }] }),
        Err(e) => json!({ "content": [{ "type": "text", "text": e }], "isError": true }),
    }
}

fn handle(message: &Value) -> Option<Value> {
    let id = message.get("id")?.clone();
    let method = message["method"].as_str().unwrap_or("");
    let result = match method {
        "initialize" => json!({
            "protocolVersion": message["params"]["protocolVersion"].as_str().unwrap_or(PROTOCOL),
            "capabilities": { "tools": {} },
            "serverInfo": { "name": "hrain", "version": env!("CARGO_PKG_VERSION") }
        }),
        "ping" => json!({}),
        "tools/list" => json!({ "tools": tools() }),
        "tools/call" => {
            let name = message["params"]["name"].as_str().unwrap_or("");
            let args = message["params"]["arguments"].clone();
            let args = if args.is_null() { json!({}) } else { args };
            tool_result(name, bridge::call(name, args))
        }
        _ => return Some(json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": "method not found" } })),
    };
    Some(json!({ "jsonrpc": "2.0", "id": id, "result": result }))
}

pub fn run() {
    let stdin = std::io::stdin();
    let mut stdout = std::io::stdout();
    for line in stdin.lock().lines().map_while(Result::ok) {
        if line.trim().is_empty() {
            continue;
        }
        let Ok(message) = serde_json::from_str::<Value>(&line) else { continue };
        if let Some(reply) = handle(&message) {
            let _ = writeln!(stdout, "{reply}");
            let _ = stdout.flush();
        }
    }
}
