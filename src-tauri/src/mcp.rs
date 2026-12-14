use std::io::{BufRead, Write};

use serde_json::{Value, json};

use crate::bridge;

const PROTOCOL: &str = "2025-06-18";

fn tools() -> Value {
    json!([
        {
            "name": "get_settings",
            "description": "Read the selected layer of the photo open in hrain: the photo name, the layer, and every setting with its current value, default, range and tab. Each layer holds a full set of settings and works on top of the layers below it. Call this first to learn the setting names.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "set_settings",
            "description": "Change one or more settings on the selected layer. Values are clamped to each setting's range. Colours are hex like #2f6b6a. The mixer is a list of 24 numbers: hue, saturation, luminance for red, orange, yellow, green, aqua, blue, purple, magenta. Use select_layer first to edit another layer.",
            "inputSchema": {
                "type": "object",
                "properties": { "values": { "type": "object", "description": "Setting names mapped to new values" } },
                "required": ["values"]
            }
        },
        {
            "name": "list_layers",
            "description": "List the layers of the open photo, top to bottom, with id, name, hidden, opacity (0 to 100), blend mode and which one is selected. The photo itself is the locked bottom layer and is not listed.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "select_layer",
            "description": "Select a layer by id. get_settings, set_settings and reset then work on it.",
            "inputSchema": { "type": "object", "properties": { "id": { "type": "integer" } }, "required": ["id"] }
        },
        {
            "name": "add_layer",
            "description": "Add an empty layer (every setting at its default) above the selected one and select it.",
            "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } } }
        },
        {
            "name": "duplicate_layer",
            "description": "Copy a layer with all its settings, place the copy above it and select the copy.",
            "inputSchema": { "type": "object", "properties": { "id": { "type": "integer" } }, "required": ["id"] }
        },
        {
            "name": "delete_layer",
            "description": "Delete a layer. The last remaining layer cannot be deleted.",
            "inputSchema": { "type": "object", "properties": { "id": { "type": "integer" } }, "required": ["id"] }
        },
        {
            "name": "update_layer",
            "description": "Change a layer: name, hidden (hidden layers are left out of the preview and export), opacity 0 to 100, blend mode by name (normal, darken, multiply, plus darker, colour burn, lighten, screen, plus lighter, colour dodge, overlay, soft light, hard light, difference, exclusion, hue, saturation, colour, luminosity) and position (0 is the top).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "id": { "type": "integer" },
                    "name": { "type": "string" },
                    "hidden": { "type": "boolean" },
                    "opacity": { "type": "number" },
                    "blend": { "type": "string" },
                    "position": { "type": "integer" }
                },
                "required": ["id"]
            }
        },
        {
            "name": "list_presets",
            "description": "List the built-in and saved presets by name.",
            "inputSchema": { "type": "object", "properties": {} }
        },
        {
            "name": "apply_preset",
            "description": "Apply a preset by name. A preset holds a whole layer stack and replaces every layer of the photo; the crop is kept.",
            "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] }
        },
        {
            "name": "save_preset",
            "description": "Save every layer of the photo (settings, blend, opacity, hidden) as a preset. An existing preset with the same name is replaced.",
            "inputSchema": { "type": "object", "properties": { "name": { "type": "string" } }, "required": ["name"] }
        },
        {
            "name": "reset",
            "description": "Without a tab: reset the photo to one empty layer and remove the crop. With a tab (light, colour, mixer, effects or grain): reset that tab on the selected layer.",
            "inputSchema": { "type": "object", "properties": { "tab": { "type": "string", "enum": ["light", "colour", "mixer", "effects", "grain"] } } }
        },
        {
            "name": "preview",
            "description": "Render the open photo with all visible layers and return it as an image.",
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
