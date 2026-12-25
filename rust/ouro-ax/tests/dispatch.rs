use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};

use ouro_ax::{CliCatalog, CliDefinition, CommandDefinition, CommandRegistry};
use serde_json::{Value, json};

fn catalog() -> CliCatalog {
    let send: CommandDefinition = serde_json::from_value(json!({
        "name":"message send", "aliases":["send"], "summary":"Send a message",
        "effect":"others", "plan":true,
        "args":[{"name":"target","description":"Target","required":true}],
        "flags":{
            "priority":{"type":"number","description":"Priority","min":1,"max":5,"default":2},
            "tag":{"type":"string","description":"Tags","repeat":true},
            "labels":{"type":"list","description":"Labels"},
            "mode":{"type":"enum","description":"Mode","values":["fast","slow"]}
        }
    }))
    .unwrap();
    let status: CommandDefinition = serde_json::from_value(json!({
        "name":"status", "summary":"Show status", "effect":"private"
    }))
    .unwrap();
    CliCatalog::define(CliDefinition {
        name: "sample".into(),
        about: vec![],
        command: None,
        commands: Some(vec![send, status]),
        headings: None,
        exits: None,
    })
    .unwrap()
}

fn strings(values: &[&str]) -> Vec<String> {
    values.iter().map(|s| s.to_string()).collect()
}

#[test]
fn registration_and_call_share_one_catalog_and_reject_duplicate_handlers() {
    let mut registry = CommandRegistry::new(catalog()).unwrap();
    let calls = Arc::new(AtomicUsize::new(0));
    let count = calls.clone();
    registry
        .register("send", move |input| {
            count.fetch_add(1, Ordering::SeqCst);
            Ok(input.clone())
        })
        .unwrap();
    assert_eq!(
        registry
            .register("message send", |_| Ok(json!(null)))
            .unwrap_err()
            .shape
            .code,
        "duplicate-handler"
    );
    assert_eq!(
        registry
            .register("missing", |_| Ok(json!(null)))
            .unwrap_err()
            .shape
            .code,
        "unknown-command"
    );
    let result = registry
        .call("message send", json!({"target":"room","why":"asked"}))
        .unwrap();
    assert_eq!(result, json!({"target":"room","why":"asked","priority":2}));
    assert_eq!(calls.load(Ordering::SeqCst), 1);
    for (input, received) in [
        (
            json!({"target":"room"}),
            json!({"target":"room","priority":2}),
        ),
        (
            json!({"target":"room","why":" "}),
            json!({"target":"room","priority":2}),
        ),
    ] {
        assert_eq!(registry.call("send", input).unwrap(), received);
    }
    assert_eq!(calls.load(Ordering::SeqCst), 3);
    for input in [
        json!({"why":"asked"}),
        json!({"target":"room","why":"asked","priority":6}),
        json!({"target":"room","why":"asked","tag":"not-an-array"}),
        json!({"target":"room","why":"asked","mode":"wrong"}),
        json!({"target":"room","why":"asked","extra":true}),
        json!(null),
    ] {
        assert_eq!(
            registry.call("send", input).unwrap_err().shape.code,
            "invalid-input"
        );
    }
    assert_eq!(calls.load(Ordering::SeqCst), 3);
}

#[test]
fn a_command_can_still_require_a_reason_and_a_blank_one_is_missing() {
    let send: CommandDefinition = serde_json::from_value(json!({
        "name":"send", "summary":"Send a message", "effect":"others", "why":"required"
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
    let mut registry = CommandRegistry::new(catalog).unwrap();
    registry
        .register("send", |input| Ok(input.clone()))
        .unwrap();
    for input in [json!({}), json!({"why":" "})] {
        assert_eq!(
            registry.call("send", input).unwrap_err().shape.thing,
            "--why"
        );
    }
    assert_eq!(
        registry.call("send", json!({"why":"asked"})).unwrap(),
        json!({"why":"asked"})
    );
}

#[test]
fn cli_json_errors_stderr_and_preview_are_single_dispatch() {
    let mut registry = CommandRegistry::new(catalog()).unwrap();
    let calls = Arc::new(AtomicUsize::new(0));
    let count = calls.clone();
    registry
        .register("send", move |_| {
            count.fetch_add(1, Ordering::SeqCst);
            Ok(json!("sent"))
        })
        .unwrap();
    registry
        .register_plan("send", |_| Ok(json!({"preview":true})))
        .unwrap();
    let result = registry.run_cli(&strings(&[
        "message",
        "send",
        "room",
        "--why",
        "asked",
        "--tag",
        "a",
        "--tag=b",
        "--dry-run",
        "--json",
    ]));
    assert_eq!(result.exit, 0);
    assert_eq!(
        serde_json::from_str::<Value>(&result.stdout).unwrap(),
        json!({"preview":true})
    );
    assert!(result.stdout.ends_with('\n'));
    assert!(result.stderr.is_empty());
    assert_eq!(calls.load(Ordering::SeqCst), 0);
    let result = registry.run_cli(&strings(&["send", "--json"]));
    assert_eq!(result.exit, 2);
    assert_eq!(
        serde_json::from_str::<Value>(&result.stdout).unwrap()["error"]["code"],
        "invalid-input"
    );
    assert!(result.stderr.starts_with("sample: "));
    assert_eq!(result.stderr.lines().count(), 1);
    assert_eq!(calls.load(Ordering::SeqCst), 0);
    let result = registry.run_cli(&strings(&["send", "room"]));
    assert_eq!(result.stdout, "sent\n");
    assert_eq!(calls.load(Ordering::SeqCst), 1);
}

#[test]
fn refuses_missing_preview_and_switch_without_calling_run() {
    let mut registry = CommandRegistry::new(catalog()).unwrap();
    registry
        .register("send", |_| panic!("must not run"))
        .unwrap();
    assert_eq!(
        registry
            .call(
                "send",
                json!({"target":"room","why":"asked","dry-run":true})
            )
            .unwrap_err()
            .shape
            .code,
        "no-preview"
    );
    let mut catalog = catalog();
    catalog.commands[0].needs = Some("Sending".into());
    let mut registry = CommandRegistry::new(catalog).unwrap();
    registry
        .register("send", |_| panic!("unchecked switch must not run"))
        .unwrap();
    assert_eq!(
        registry
            .call("send", json!({"target":"room","why":"asked"}))
            .unwrap_err()
            .shape
            .code,
        "switch-unchecked"
    );
    registry.register_switch("Sending", || Ok(false)).unwrap();
    assert_eq!(
        registry
            .call("send", json!({"target":"room","why":"asked"}))
            .unwrap_err()
            .shape
            .code,
        "switch-off"
    );
    assert_eq!(
        registry
            .register_switch("Sending", || Ok(true))
            .unwrap_err()
            .shape
            .code,
        "duplicate-switch"
    );
}

#[test]
fn json_after_end_of_options_is_an_argument() {
    let mut registry = CommandRegistry::new(catalog()).unwrap();
    registry
        .register("send", |input| Ok(input.clone()))
        .unwrap();
    let output = registry.run_cli(&strings(&["send", "--why", "asked", "--", "--json"]));
    assert_eq!(output.exit, 0);
    assert!(output.stdout.contains("\"target\": \"--json\""));
}

#[test]
fn command_help_uses_catalog_in_text_and_json() {
    let registry = CommandRegistry::new(catalog()).unwrap();
    let text = registry.run_cli(&strings(&["help", "send"]));
    assert_eq!(text.exit, 0);
    assert!(text.stdout.contains("message send"));
    let output = registry.run_cli(&strings(&["send", "--help", "--json"]));
    let manifest: Value = serde_json::from_str(&output.stdout).unwrap();
    assert_eq!(manifest, registry.catalog().help_json()["commands"][0]);
}

#[test]
fn conditional_requirements_are_checked_before_defaults() {
    let command: CommandDefinition = serde_json::from_value(json!({
        "name":"lookup", "summary":"Look up", "effect":"private",
        "args":[{"name":"target","description":"Target","required":true,"unless":"fallback"}],
        "flags":{"fallback":{"type":"boolean","description":"Fallback","default":false}}
    }))
    .unwrap();
    let catalog = CliCatalog::define(CliDefinition {
        name: "sample".into(),
        about: vec![],
        command: None,
        commands: Some(vec![command]),
        headings: None,
        exits: None,
    })
    .unwrap();
    let mut registry = CommandRegistry::new(catalog).unwrap();
    registry
        .register("lookup", |input| Ok(input.clone()))
        .unwrap();
    assert!(registry.call("lookup", json!({})).is_err());
    assert_eq!(
        registry.call("lookup", json!({"fallback":false})).unwrap()["fallback"],
        false
    );
}

#[test]
fn json_context_and_duplicate_flag_rules_follow_the_declared_command() {
    let mut registry = CommandRegistry::new(catalog()).unwrap();
    registry
        .register_with_context("status", |_, ctx| Ok(json!({"json":ctx.json})))
        .unwrap();
    assert_eq!(
        registry.call("status", json!({})).unwrap(),
        json!({"json":true})
    );
    assert_eq!(
        serde_json::from_str::<Value>(&registry.run_cli(&strings(&["--json", "status"])).stdout)
            .unwrap(),
        json!({"json":true})
    );
    assert_eq!(registry.run_cli(&strings(&["status", "--json"])).exit, 0);
    assert_eq!(
        serde_json::from_str::<Value>(&registry.run_cli(&strings(&["status", "--json"])).stdout)
            .unwrap(),
        json!({"json":true})
    );
    assert_eq!(
        serde_json::from_str::<Value>(&registry.run_cli(&strings(&["status"])).stdout).unwrap(),
        json!({"json":false})
    );
    assert_eq!(registry.run_cli(&strings(&["status", "--dry-run"])).exit, 2);
    registry
        .register("send", |input| Ok(input.clone()))
        .unwrap();
    let repeated = registry.run_cli(&strings(&[
        "send", "room", "--why", "yes", "--tag", "a", "--tag=b", "--json",
    ]));
    assert_eq!(
        serde_json::from_str::<Value>(&repeated.stdout).unwrap()["tag"],
        json!(["a", "b"])
    );
    let duplicate = registry.run_cli(&strings(&[
        "send", "room", "--why", "yes", "--why", "no", "--json",
    ]));
    assert_eq!(
        serde_json::from_str::<Value>(&duplicate.stdout).unwrap()["error"]["code"],
        "duplicate-flag"
    );
    let duplicate_list = registry.run_cli(&strings(&[
        "send", "room", "--why", "yes", "--labels", "a,b", "--labels", "c", "--json",
    ]));
    assert_eq!(
        serde_json::from_str::<Value>(&duplicate_list.stdout).unwrap()["error"]["code"],
        "duplicate-flag"
    );
}

#[test]
fn reserved_dry_run_cannot_be_overridden_in_definitions_or_mutated_catalogs() {
    for effect in ["others", "private"] {
        for kind in ["string", "boolean"] {
            let command: CommandDefinition = serde_json::from_value(json!({
                "name":"work", "summary":"Work", "effect":effect, "plan":true,
                "flags":{"dry-run":{"type":kind,"description":"Override"}}
            }))
            .unwrap();
            let definition = CliDefinition {
                name: "sample".into(),
                about: vec![],
                command: None,
                commands: Some(vec![command.clone()]),
                headings: None,
                exits: None,
            };
            assert!(
                CliCatalog::define(definition)
                    .unwrap_err()
                    .to_string()
                    .contains("reserved")
            );
            let mut mutated = catalog();
            mutated.commands[0] = command;
            assert!(CommandRegistry::new(mutated).is_err());
        }
        let command: CommandDefinition = serde_json::from_value(json!({
            "name":"work", "summary":"Work", "effect":effect,
            "args":[{"name":"dry-run","description":"Conflicting argument"}]
        }))
        .unwrap();
        let definition = CliDefinition {
            name: "sample".into(),
            about: vec![],
            command: None,
            commands: Some(vec![command]),
            headings: None,
            exits: None,
        };
        assert!(CliCatalog::define(definition).is_err());
    }
}

#[test]
fn dry_run_only_calls_preview_and_bad_values_never_call_run() {
    let runs = Arc::new(AtomicUsize::new(0));
    let plans = Arc::new(AtomicUsize::new(0));
    let mut registry = CommandRegistry::new(catalog()).unwrap();
    let count = runs.clone();
    registry
        .register("send", move |_| {
            count.fetch_add(1, Ordering::SeqCst);
            Ok(json!("run"))
        })
        .unwrap();
    let count = plans.clone();
    registry
        .register_plan("send", move |_| {
            count.fetch_add(1, Ordering::SeqCst);
            Ok(json!("plan"))
        })
        .unwrap();
    assert_eq!(
        registry
            .call("send", json!({"target":"room","why":"yes","dry-run":true}))
            .unwrap(),
        "plan"
    );
    let cli = registry.run_cli(&strings(&[
        "send",
        "room",
        "--why",
        "yes",
        "--dry-run",
        "--json",
    ]));
    assert_eq!(cli.exit, 0);
    assert_eq!(serde_json::from_str::<Value>(&cli.stdout).unwrap(), "plan");
    for value in [json!("true"), json!(1), json!(null)] {
        assert!(
            registry
                .call("send", json!({"target":"room","why":"yes","dry-run":value}))
                .is_err()
        );
    }
    let bad_cli = registry.run_cli(&strings(&[
        "send",
        "room",
        "--why",
        "yes",
        "--dry-run=bad",
        "--json",
    ]));
    assert_eq!(bad_cli.exit, 2);
    assert_eq!(runs.load(Ordering::SeqCst), 0);
    assert_eq!(plans.load(Ordering::SeqCst), 2);
    assert_eq!(
        registry
            .call("send", json!({"target":"room","why":"yes","dry-run":false}))
            .unwrap(),
        "run"
    );
    assert_eq!(runs.load(Ordering::SeqCst), 1);
}
