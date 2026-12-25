use std::io::{self, BufRead, Write};

use serde::Serialize;
use serde_json::{Map, Value, json};

use crate::help::{input_schema, invocation};
use crate::{
    CommandDefinition, CommandRegistry, Effect, Outcome, WHY_FLAG, WhyRequirement, did_you_mean,
    error_json, error_line, is_outcome, is_wait, outcome_text, wait_text,
};

pub const PROTOCOL_VERSIONS: [&str; 5] = [
    "2026-07-28",
    "2025-11-25",
    "2025-06-18",
    "2025-03-26",
    "2024-11-05",
];
pub const MCP_VERSION_KEY: &str = "io.modelcontextprotocol/protocolVersion";
pub const MCP_CAPABILITIES_KEY: &str = "io.modelcontextprotocol/clientCapabilities";

const CACHE_TTL_MS: u64 = 3_600_000;
const DEFAULT_MAX_CHARS: usize = 20_000;

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpAnnotations {
    pub title: String,
    pub read_only_hint: bool,
    pub destructive_hint: bool,
    pub open_world_hint: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpTool {
    pub name: String,
    pub title: String,
    pub description: String,
    #[serde(rename = "inputSchema")]
    pub input_schema: Value,
    pub annotations: McpAnnotations,
}

pub struct McpServer<'a> {
    registry: &'a CommandRegistry,
    version: String,
    max_chars: usize,
    initialized: bool,
}

impl<'a> McpServer<'a> {
    pub fn new(registry: &'a CommandRegistry) -> Self {
        Self {
            registry,
            version: "0.0.0".into(),
            max_chars: DEFAULT_MAX_CHARS,
            initialized: false,
        }
    }

    pub fn with_version(mut self, version: impl Into<String>) -> Self {
        self.version = version.into();
        self
    }

    pub fn with_max_chars(mut self, max_chars: usize) -> Self {
        self.max_chars = max_chars;
        self
    }

    pub fn tools(&self) -> Vec<McpTool> {
        let catalog = self.registry.catalog();
        catalog
            .commands
            .iter()
            .filter(|command| is_tool_command(command))
            .map(|command| {
                let name = tool_name(catalog, command);
                let title = invocation(catalog, command);
                let who = if command.effect == Effect::Others
                    && command.why_requirement() == WhyRequirement::None
                {
                    format!("{}.", catalog.headings.others)
                } else if command.effect == Effect::Others {
                    format!(
                        "{}: record the reason with \"{WHY_FLAG}\".",
                        catalog.headings.others
                    )
                } else {
                    format!(
                        "{}{}.",
                        catalog.headings.private,
                        if command.read_only == Some(true) {
                            "; it changes nothing"
                        } else {
                            ""
                        }
                    )
                };
                let description = [
                    command.summary.clone(),
                    who,
                    command
                        .output
                        .as_deref()
                        .map(|output| format!("Returns {output}"))
                        .unwrap_or_default(),
                ]
                .into_iter()
                .filter(|part| !part.is_empty())
                .collect::<Vec<_>>()
                .join(" ");
                let read_only = command.read_only == Some(true);
                let consequential = command.effect == Effect::Others;
                McpTool {
                    name,
                    title: title.clone(),
                    description,
                    input_schema: input_schema(catalog, command),
                    annotations: McpAnnotations {
                        title,
                        read_only_hint: read_only,
                        destructive_hint: consequential,
                        open_world_hint: consequential,
                    },
                }
            })
            .collect()
    }

    pub fn handle(&mut self, message: Value) -> Option<Value> {
        let object = message.as_object();
        let id = object.and_then(|message| message.get("id"));
        let is_request = id.is_some_and(|id| !id.is_null());
        let id = id.cloned().unwrap_or(Value::Null);
        let jsonrpc = object.and_then(|message| message.get("jsonrpc"));
        let method = object.and_then(|message| message.get("method"));
        let Some(method) = method.and_then(Value::as_str) else {
            return Some(rpc_error(
                id,
                -32600,
                "Invalid Request: expected a JSON-RPC 2.0 message with a method.",
                None,
            ));
        };
        if jsonrpc.and_then(Value::as_str) != Some("2.0") {
            return Some(rpc_error(
                id,
                -32600,
                "Invalid Request: expected a JSON-RPC 2.0 message with a method.",
                None,
            ));
        }
        if !is_request {
            return None;
        }
        let params = object
            .and_then(|message| message.get("params"))
            .and_then(Value::as_object)
            .cloned()
            .unwrap_or_default();
        let meta = params.get("_meta").and_then(Value::as_object);
        let asked = meta.and_then(|meta| meta.get(MCP_VERSION_KEY));
        let modern = asked.is_some();

        if method == "initialize" {
            self.initialized = true;
            let requested = params.get("protocolVersion").and_then(Value::as_str);
            let protocol_version = PROTOCOL_VERSIONS[1..]
                .iter()
                .find(|version| Some(**version) == requested)
                .copied()
                .unwrap_or(PROTOCOL_VERSIONS[1]);
            return Some(rpc_result(
                id,
                json!({
                    "protocolVersion": protocol_version,
                    "capabilities": {"tools": {"listChanged": false}},
                    "serverInfo": self.server_info(),
                    "instructions": self.instructions(),
                }),
            ));
        }

        if method == "ping" && !modern {
            return Some(self.success(id, json!({}), false));
        }
        if !modern && (!self.initialized || method == "server/discover") {
            return Some(rpc_error(
                id,
                -32602,
                &format!(
                    "Invalid params: send _meta[\"{MCP_VERSION_KEY}\"]: \"{}\" and _meta[\"{MCP_CAPABILITIES_KEY}\"]: {{}} on every request (MCP {} has no initialize handshake), or open with initialize as an older client does.",
                    PROTOCOL_VERSIONS[0], PROTOCOL_VERSIONS[0]
                ),
                None,
            ));
        }
        if modern {
            if !asked.is_some_and(Value::is_string) {
                return Some(rpc_error(
                    id,
                    -32602,
                    &format!(
                        "Invalid params: _meta[\"{MCP_VERSION_KEY}\"] must be a version string such as \"{}\".",
                        PROTOCOL_VERSIONS[0]
                    ),
                    None,
                ));
            }
            let requested = asked.and_then(Value::as_str).unwrap_or_default();
            if requested != PROTOCOL_VERSIONS[0] {
                return Some(rpc_error(
                    id,
                    -32022,
                    &format!(
                        "Unsupported protocol version: {requested}. Send \"{}\" in _meta; the older versions open with initialize instead.",
                        PROTOCOL_VERSIONS[0]
                    ),
                    Some(json!({
                        "supported": PROTOCOL_VERSIONS,
                        "requested": requested,
                    })),
                ));
            }
            let capabilities = meta.and_then(|meta| meta.get(MCP_CAPABILITIES_KEY));
            if !capabilities.is_some_and(|value| value.is_object()) {
                return Some(rpc_error(
                    id,
                    -32602,
                    &format!(
                        "Invalid params: _meta[\"{MCP_CAPABILITIES_KEY}\"] must be an object, {{}} when the client has no capabilities."
                    ),
                    None,
                ));
            }
        }

        match method {
            "server/discover" => Some(self.success(
                id,
                json!({
                    "supportedVersions": PROTOCOL_VERSIONS,
                    "capabilities": {"tools": {}},
                    "instructions": self.instructions(),
                    "ttlMs": CACHE_TTL_MS,
                    "cacheScope": "public",
                }),
                modern,
            )),
            "tools/list" => {
                if modern && params.contains_key("cursor") {
                    return Some(rpc_error(
                        id,
                        -32602,
                        "Invalid params: tools/list has one page, so it takes no cursor.",
                        None,
                    ));
                }
                let mut result = json!({"tools": self.tools()});
                if modern {
                    result["ttlMs"] = json!(CACHE_TTL_MS);
                    result["cacheScope"] = json!("public");
                }
                Some(self.success(id, result, modern))
            }
            "tools/call" => Some(self.success(id, self.call_tool(&params), modern)),
            _ => Some(rpc_error(
                id,
                -32601,
                &format!(
                    "Method not found: {method}. This server answers server/discover, tools/list and tools/call{}.",
                    if modern {
                        ""
                    } else {
                        ", and initialize and ping for older clients"
                    }
                ),
                None,
            )),
        }
    }

    pub fn serve<R: BufRead, W: Write>(&mut self, input: R, mut output: W) -> io::Result<()> {
        for line in input.lines() {
            let line = line?;
            if line.trim().is_empty() {
                continue;
            }
            let reply = match serde_json::from_str::<Value>(&line) {
                Ok(message) => self.handle(message),
                Err(_) => Some(rpc_error(
                    Value::Null,
                    -32700,
                    "Parse error: each line must be one JSON-RPC message.",
                    None,
                )),
            };
            if let Some(reply) = reply {
                serde_json::to_writer(&mut output, &reply)?;
                output.write_all(b"\n")?;
                output.flush()?;
            }
        }
        Ok(())
    }

    fn call_tool(&self, params: &Map<String, Value>) -> Value {
        let requested_name = params
            .get("name")
            .and_then(Value::as_str)
            .unwrap_or_default();
        let catalog = self.registry.catalog();
        let tool_names = catalog
            .commands
            .iter()
            .filter(|command| is_tool_command(command))
            .map(|command| tool_name(catalog, command))
            .collect::<Vec<_>>();
        let Some(command) = catalog.commands.iter().find(|command| {
            is_tool_command(command) && tool_name(catalog, command) == requested_name
        }) else {
            let fix = did_you_mean(requested_name, &tool_names)
                .or_else(|| (!tool_names.is_empty()).then(|| tool_names.join(", ")));
            let shape = crate::AxErrorShape {
                code: "unknown-tool".into(),
                exit: self.registry.catalog().exits.code("usage").unwrap_or(2),
                thing: if requested_name.is_empty() {
                    "tools/call".into()
                } else {
                    requested_name.into()
                },
                problem: format!("there is no tool \"{requested_name}\""),
                fix,
                precise_failure: None,
            };
            return self.tool_error(&shape);
        };
        let arguments = params
            .get("arguments")
            .cloned()
            .unwrap_or_else(|| json!({}));
        let result = match self.registry.call(&command.name, arguments) {
            Ok(data) => data,
            Err(problem) => return self.tool_error(&problem.shape),
        };
        let outcome_error =
            is_outcome(&result) && matches!(result["state"].as_str(), Some("refused" | "failed"));
        let whole = if is_outcome(&result) {
            serde_json::from_value::<Outcome>(result.clone())
                .map(|value| outcome_text(&value, &self.registry.catalog().name))
                .unwrap_or_else(|_| result.to_string())
        } else if is_wait(&result) {
            serde_json::from_value::<crate::Wait>(result.clone())
                .map(|value| wait_text(&value))
                .unwrap_or_else(|_| result.to_string())
        } else {
            result.to_string()
        };
        let text = truncate(&whole, self.max_chars);
        let mut response = json!({
            "content": [{"type": "text", "text": text.text}],
            "isError": outcome_error,
        });
        if !text.truncated && result.is_object() {
            response["structuredContent"] = result;
        }
        response
    }

    fn tool_error(&self, shape: &crate::AxErrorShape) -> Value {
        json!({
            "content": [{
                "type": "text",
                "text": error_line(&self.registry.catalog().name, shape),
            }],
            "structuredContent": error_json(shape),
            "isError": true,
        })
    }

    fn server_info(&self) -> Value {
        json!({
            "name": self.registry.catalog().name,
            "version": self.version,
        })
    }

    fn instructions(&self) -> String {
        let catalog = self.registry.catalog();
        [
            catalog.about.join(" "),
            format!(
                "Tools under \"{}\" touch only the person's own space; tools under \"{}\" reach other people, and their receipt keeps the reason you give as \"{}\". Every error has a fix: the arguments to send instead.",
                catalog.headings.private, catalog.headings.others, WHY_FLAG
            ),
        ]
        .into_iter()
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
    }

    fn success(&self, id: Value, mut result: Value, modern: bool) -> Value {
        if modern {
            result["resultType"] = json!("complete");
            result["_meta"] = json!({
                "io.modelcontextprotocol/serverInfo": self.server_info(),
            });
        }
        rpc_result(id, result)
    }
}

pub fn serve_mcp<R: BufRead, W: Write>(
    registry: &CommandRegistry,
    input: R,
    output: W,
) -> io::Result<()> {
    McpServer::new(registry).serve(input, output)
}

fn tool_name(catalog: &crate::CliCatalog, command: &CommandDefinition) -> String {
    if catalog.default_command.as_deref() == Some(&command.name) {
        catalog.name.clone()
    } else {
        command.name.replace(' ', "_")
    }
}

fn is_tool_command(command: &CommandDefinition) -> bool {
    command.hidden != Some(true) && command.loose != Some(true) && command.streams != Some(true)
}

fn rpc_result(id: Value, result: Value) -> Value {
    json!({"jsonrpc": "2.0", "id": id, "result": result})
}

fn rpc_error(id: Value, code: i64, message: &str, data: Option<Value>) -> Value {
    let mut error = json!({"code": code, "message": message});
    if let Some(data) = data {
        error["data"] = data;
    }
    json!({"jsonrpc": "2.0", "id": id, "error": error})
}

struct Truncated {
    text: String,
    truncated: bool,
}

fn truncate(text: &str, max_chars: usize) -> Truncated {
    let total = text.encode_utf16().count();
    if total <= max_chars {
        return Truncated {
            text: text.into(),
            truncated: false,
        };
    }
    let note = format!(
        "\n[truncated: {max_chars} of {total} characters shown; call again asking for less, such as a smaller limit]"
    );
    let room = max_chars.saturating_sub(note.encode_utf16().count());
    let mut utf16_index = 0;
    let mut boundary = 0;
    let mut last_newline = None;
    for (byte_index, character) in text.char_indices() {
        if utf16_index <= room && character == '\n' {
            last_newline = Some((utf16_index, byte_index));
        }
        let next = utf16_index + character.len_utf16();
        if next > room {
            break;
        }
        utf16_index = next;
        boundary = byte_index + character.len_utf8();
    }
    let cut = last_newline
        .filter(|(index, _)| *index > room / 2)
        .map_or(boundary, |(_, byte_index)| byte_index);
    Truncated {
        text: format!("{}{note}", &text[..cut]),
        truncated: true,
    }
}
