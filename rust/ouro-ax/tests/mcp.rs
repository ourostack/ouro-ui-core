use std::io::Cursor;

use ouro_ax::{
    CliCatalog, CliDefinition, CommandDefinition, CommandRegistry, Effect, McpServer,
    PROTOCOL_VERSIONS,
};
use serde_json::{Value, json};

fn registry() -> CommandRegistry {
    let status: CommandDefinition = serde_json::from_value(json!({
        "name":"status",
        "summary":"Read status.",
        "effect":"private",
        "readOnly":true,
        "output":"a status object"
    }))
    .unwrap();
    let send: CommandDefinition = serde_json::from_value(json!({
        "name":"send message",
        "summary":"Send a message.",
        "effect":"others",
        "plan":true,
        "args":[{"name":"conversation","description":"The conversation.","required":true}]
    }))
    .unwrap();
    let non_runnable: CommandDefinition = serde_json::from_value(json!({
        "name":"open settings",
        "summary":"Open settings.",
        "effect":"private",
        "runs":false
    }))
    .unwrap();
    let person_only: CommandDefinition = serde_json::from_value(json!({
        "name":"person-only",
        "summary":"Person-only command.",
        "effect":"private",
        "hidden":true
    }))
    .unwrap();
    let streamed: CommandDefinition = serde_json::from_value(json!({
        "name":"stream",
        "summary":"Stream output.",
        "effect":"private",
        "streams":true
    }))
    .unwrap();
    let loose: CommandDefinition = serde_json::from_value(json!({
        "name":"loose",
        "summary":"Loose command.",
        "effect":"private",
        "loose":true
    }))
    .unwrap();
    let catalog = CliCatalog::define(CliDefinition {
        name: "sample".into(),
        about: vec!["A sample AX tool.".into()],
        command: None,
        commands: Some(vec![
            status,
            send,
            non_runnable,
            person_only,
            streamed,
            loose,
        ]),
        headings: None,
        exits: None,
    })
    .unwrap();
    let mut registry = CommandRegistry::new(catalog).unwrap();
    registry
        .register("status", |_| Ok(json!({"status":"ok"})))
        .unwrap();
    registry
        .register("send message", |input| {
            Ok(json!({"sent":input["conversation"]}))
        })
        .unwrap();
    registry
}

fn modern(method: &str, params: Value, id: u64) -> Value {
    let mut params = params;
    params["_meta"] = json!({
        "io.modelcontextprotocol/protocolVersion":PROTOCOL_VERSIONS[0],
        "io.modelcontextprotocol/clientCapabilities":{}
    });
    json!({"jsonrpc":"2.0","id":id,"method":method,"params":params})
}

#[test]
fn tools_are_catalog_derived_and_exclude_person_only_commands() {
    let registry = registry();
    let mut server = McpServer::new(&registry);
    let tools = server.tools();
    assert_eq!(
        tools
            .iter()
            .map(|tool| tool.name.as_str())
            .collect::<Vec<_>>(),
        ["status", "send_message", "open_settings"]
    );
    assert_eq!(tools[0].title, "sample status");
    assert_eq!(
        tools[0].description,
        "Read status. Only you see these; it changes nothing. Returns a status object"
    );
    assert_eq!(
        tools[0].input_schema,
        registry.catalog().help_json()["commands"][0]["inputSchema"]
    );
    assert_eq!(
        tools[0].annotations,
        ouro_ax::McpAnnotations {
            title: "sample status".into(),
            read_only_hint: true,
            destructive_hint: false,
            open_world_hint: false,
        }
    );
    assert_eq!(tools[1].annotations.destructive_hint, true);
    assert_eq!(tools[1].input_schema["required"], json!(["conversation"]));
    assert!(tools[1].input_schema["properties"]["why"].is_object());
    assert!(
        tools[1]
            .description
            .contains("Other people see these: record the reason with \"why\".")
    );
    let not_runnable = server
        .handle(modern(
            "tools/call",
            json!({"name":"open_settings","arguments":{}}),
            6,
        ))
        .unwrap();
    assert_eq!(
        not_runnable["result"]["structuredContent"]["error"]["code"],
        "not-runnable"
    );
}

#[test]
fn a_tool_that_takes_no_reason_does_not_ask_for_one() {
    let send: CommandDefinition = serde_json::from_value(json!({
        "name":"send", "summary":"Send.", "effect":"others", "why":"none"
    }))
    .unwrap();
    let catalog = CliCatalog::define(CliDefinition {
        name: "sample".into(),
        about: vec![],
        command: None,
        commands: Some(vec![send]),
        headings: None,
        exits: None,
    })
    .unwrap();
    let help = ouro_ax::help::render_command(&catalog, &catalog.commands[0], None);
    assert!(help.contains("Other people see these."));
    assert!(!help.contains("--why"));
    let registry = CommandRegistry::new(catalog).unwrap();
    let tools = McpServer::new(&registry).tools();
    assert!(tools[0].description.contains("Other people see these."));
    assert!(!tools[0].description.contains("why"));
}

#[test]
fn modern_discovery_listing_calls_and_errors_follow_mcp_and_ax_shapes() {
    let registry = registry();
    let mut server = McpServer::new(&registry);
    let discovered = server
        .handle(modern("server/discover", json!({}), 1))
        .unwrap();
    assert_eq!(
        discovered["result"]["supportedVersions"],
        json!(PROTOCOL_VERSIONS)
    );
    assert_eq!(discovered["result"]["resultType"], "complete");
    assert!(
        discovered["result"]["instructions"]
            .as_str()
            .unwrap()
            .contains("their receipt keeps the reason you give as \"why\"")
    );
    assert_eq!(
        discovered["result"]["_meta"]["io.modelcontextprotocol/serverInfo"]["name"],
        "sample"
    );
    assert_eq!(
        discovered["result"]["_meta"]["io.modelcontextprotocol/serverInfo"]["version"],
        "0.0.0"
    );

    let listed = server.handle(modern("tools/list", json!({}), 2)).unwrap();
    assert_eq!(listed["result"]["tools"].as_array().unwrap().len(), 3);
    assert_eq!(listed["result"]["ttlMs"], 3_600_000);
    assert_eq!(listed["result"]["cacheScope"], "public");

    let called = server
        .handle(modern(
            "tools/call",
            json!({"name":"send_message","arguments":{"conversation":"c1","why":"asked"}}),
            3,
        ))
        .unwrap();
    assert_eq!(called["result"]["structuredContent"], json!({"sent":"c1"}));
    assert_eq!(called["result"]["isError"], false);

    let invalid = server
        .handle(modern(
            "tools/call",
            json!({"name":"send_message","arguments":{}}),
            4,
        ))
        .unwrap();
    assert_eq!(invalid["result"]["isError"], true);
    assert!(
        invalid["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains("conversation")
    );
    assert_eq!(
        invalid["result"]["structuredContent"]["error"]["code"],
        "invalid-input"
    );

    let unknown = server
        .handle(modern(
            "tools/call",
            json!({"name":"ax_xray_no_such_tool","arguments":{}}),
            5,
        ))
        .unwrap();
    assert_eq!(unknown["result"]["isError"], true);
    assert_eq!(
        unknown["result"]["structuredContent"]["error"]["code"],
        "unknown-tool"
    );
    assert!(
        unknown["result"]["content"][0]["text"]
            .as_str()
            .unwrap()
            .contains("status")
    );
}

#[test]
fn legacy_initialize_and_notifications_are_supported() {
    let registry = registry();
    let mut server = McpServer::new(&registry);
    assert!(
        server
            .handle(json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}))
            .unwrap()["error"]["code"]
            == -32602
    );
    let initialized = server
        .handle(json!({
            "jsonrpc":"2.0",
            "id":2,
            "method":"initialize",
            "params":{"protocolVersion":"2025-06-18","capabilities":{}}
        }))
        .unwrap();
    assert_eq!(initialized["result"]["protocolVersion"], "2025-06-18");
    assert_eq!(initialized["result"]["serverInfo"]["name"], "sample");
    assert!(
        server
            .handle(json!({"jsonrpc":"2.0","method":"notifications/initialized"}))
            .is_none()
    );
    assert_eq!(
        server
            .handle(json!({"jsonrpc":"2.0","id":3,"method":"ping"}))
            .unwrap()["result"],
        json!({})
    );
    assert_eq!(
        server
            .handle(json!({"jsonrpc":"2.0","id":4,"method":"tools/list"}))
            .unwrap()["result"]["tools"]
            .as_array()
            .unwrap()
            .len(),
        3
    );
}

#[test]
fn stdio_server_handles_newline_delimited_requests_and_parse_errors() {
    let registry = registry();
    let input = format!(
        "not-json\n{}\n{}\n",
        json!({"jsonrpc":"2.0","method":"notifications/initialized"}),
        modern("tools/list", json!({}), 8)
    );
    let mut output = Vec::new();
    McpServer::new(&registry)
        .serve(Cursor::new(input), &mut output)
        .unwrap();
    let replies = String::from_utf8(output).unwrap();
    let messages = replies.lines().collect::<Vec<_>>();
    assert_eq!(messages.len(), 2);
    assert_eq!(
        serde_json::from_str::<Value>(messages[0]).unwrap()["error"]["code"],
        -32700
    );
    assert_eq!(
        serde_json::from_str::<Value>(messages[1]).unwrap()["result"]["tools"]
            .as_array()
            .unwrap()
            .len(),
        3
    );
}

#[test]
fn a_default_command_uses_the_cli_name_as_its_tool_name() {
    let command = CommandDefinition::new("lookup", "Look up a value.", Effect::Private);
    let catalog = CliCatalog::define(CliDefinition {
        name: "lookup".into(),
        about: vec![],
        command: Some(command),
        commands: None,
        headings: None,
        exits: None,
    })
    .unwrap();
    let mut registry = CommandRegistry::new(catalog).unwrap();
    registry
        .register("lookup", |_| Ok(json!({"ok":true})))
        .unwrap();
    assert_eq!(McpServer::new(&registry).tools()[0].name, "lookup");
}

#[test]
fn large_tool_results_are_truncated_to_the_configured_utf16_limit() {
    let command = CommandDefinition::new("lookup", "Look up a value.", Effect::Private);
    let catalog = CliCatalog::define(CliDefinition {
        name: "lookup".into(),
        about: vec![],
        command: Some(command),
        commands: None,
        headings: None,
        exits: None,
    })
    .unwrap();
    let mut registry = CommandRegistry::new(catalog).unwrap();
    registry
        .register("lookup", |_| Ok(json!({"result":"💧".repeat(200)})))
        .unwrap();
    let mut server = McpServer::new(&registry).with_max_chars(120);
    let result = server
        .handle(modern(
            "tools/call",
            json!({"name":"lookup","arguments":{}}),
            1,
        ))
        .unwrap();
    let text = result["result"]["content"][0]["text"].as_str().unwrap();
    assert!(text.encode_utf16().count() <= 120);
    assert_eq!(result["result"].get("structuredContent"), None);
}
