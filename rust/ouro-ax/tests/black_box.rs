use std::process::Command;

use serde_json::{Value, json};

fn assert_upstream_claim(claim: &str) {
    let parity: Value =
        serde_json::from_str(include_str!("../parity.json")).expect("upstream parity manifest");
    assert!(
        parity["cli"]
            .as_array()
            .expect("CLI parity cases")
            .iter()
            .any(|case| case["claim"] == claim),
        "missing upstream X-ray claim {claim}"
    );
}

fn run(args: &[&str]) -> std::process::Output {
    Command::new(env!("CARGO_BIN_EXE_ax-core-fixture"))
        .args(args)
        .output()
        .expect("fixture CLI starts")
}

#[test]
fn cli_help_json_covers_the_actual_registration_and_inventory() {
    assert_upstream_claim("cli.help-parses");
    let output = run(&["help", "--json"]);
    assert!(output.status.success());
    assert!(output.stderr.is_empty());

    let help: Value = serde_json::from_slice(&output.stdout).expect("one JSON document");
    let inventory: Value = serde_json::from_str(include_str!("fixtures/ax-cli-inventory.json"))
        .expect("inventory JSON");
    let registered = help["commands"]
        .as_array()
        .expect("commands array")
        .iter()
        .map(|command| command["name"].as_str().expect("command name"))
        .collect::<Vec<_>>();
    let inventoried = inventory["cli"]
        .as_array()
        .expect("CLI inventory")
        .iter()
        .map(|name| name.as_str().expect("inventory command"))
        .collect::<Vec<_>>();
    assert_eq!(registered, inventoried);
    assert!(help["commands"][0]["effect"].is_string());
    assert!(
        help["commands"][0]["usage"]
            .as_str()
            .unwrap()
            .contains("--why")
    );
    assert_eq!(
        help["commands"][0]["inputSchema"]["required"],
        json!(["conversation"])
    );
    assert_eq!(help["exitCodes"][0]["code"], 0);

    let alias = run(&["--help", "--json"]);
    assert!(alias.status.success());
    assert!(alias.stderr.is_empty());
    assert_eq!(
        serde_json::from_slice::<Value>(&alias.stdout).expect("help alias JSON"),
        help
    );
}

#[test]
fn a_real_cli_error_is_one_json_shape_with_its_exit_code() {
    assert_upstream_claim("cli.one-line-error");
    let output = run(&["refuse", "--json"]);
    assert_eq!(output.status.code(), Some(2));
    assert_eq!(String::from_utf8_lossy(&output.stderr).lines().count(), 1);
    let result: Value = serde_json::from_slice(&output.stdout).expect("one JSON document");
    assert_eq!(result["error"]["code"], "missing-arg");
    assert_eq!(result["error"]["exit"], 2);
    assert_eq!(
        result["error"]["message"],
        "send: needs a conversation reference. Fix: ax-core-fixture send <conversation>."
    );
    assert_eq!(
        result["error"]["fix"],
        "ax-core-fixture send <conversation>"
    );

    let text_error = run(&["invalid"]);
    assert_eq!(text_error.status.code(), Some(2));
    assert!(text_error.stdout.is_empty());
    let stderr = String::from_utf8(text_error.stderr).expect("UTF-8 error line");
    assert_eq!(stderr.lines().count(), 1);
    assert!(!stderr.trim().is_empty());
}

#[test]
fn a_real_cli_action_emits_a_valid_outcome_envelope() {
    let output = run(&["send", "mock-conversation", "--why", "test", "--json"]);
    assert!(output.status.success());
    assert!(output.stderr.is_empty());
    let result: Value = serde_json::from_slice(&output.stdout).expect("one JSON document");
    assert_eq!(result["ax"], "outcome/1");
    assert_eq!(result["state"], "done");
    assert_eq!(result["receipt"]["why"], "test");
    assert!(ouro_ax::validate_outcome(&result).ok);
}

#[test]
fn a_send_without_a_reason_goes_ahead_and_its_receipt_says_so() {
    let output = run(&["send", "mock-conversation"]);
    assert!(output.status.success());
    let text = String::from_utf8(output.stdout).expect("UTF-8 text");
    assert!(text.contains("no reason given"), "{text}");
}

#[test]
fn read_json_is_one_document_and_writes_nothing_to_stderr() {
    assert_upstream_claim("cli.read-json");
    let output = run(&["status", "--json"]);
    assert!(output.status.success());
    assert!(output.stderr.is_empty());
    let result: Value = serde_json::from_slice(&output.stdout).expect("one JSON document");
    assert_eq!(result, json!({"status": "ok"}));
}

#[test]
fn cli_lists_work_events_emitted_from_completed_outcomes() {
    let output = run(&["events", "--json"]);
    assert!(output.status.success());
    assert!(output.stderr.is_empty());
    let events: Vec<Value> = serde_json::from_slice(&output.stdout).expect("one events array");
    assert_eq!(events.len(), 1);
    assert_eq!(events[0]["kind"], "action");
    assert_eq!(events[0]["verb"], "message.send");
    assert!(ouro_ax::check_work_event(&events[0]).is_ok());
}

#[test]
fn every_black_box_exit_is_documented_and_dry_run_is_a_valid_planned_outcome() {
    assert_upstream_claim("cli.exit-codes");
    assert_upstream_claim("cli.outcome");
    let help = run(&["help", "--json"]);
    let help: Value = serde_json::from_slice(&help.stdout).expect("help JSON");
    let documented = help["exitCodes"]
        .as_array()
        .expect("documented exit codes")
        .iter()
        .map(|entry| entry["code"].as_i64().expect("numeric exit code"))
        .collect::<Vec<_>>();

    for args in [
        &["help", "--json"][..],
        &["--help", "--json"][..],
        &["status", "--json"][..],
        &[
            "send",
            "mock-conversation",
            "--why",
            "test",
            "--dry-run",
            "--json",
        ][..],
        &["refuse", "--json"][..],
        &["invalid"][..],
    ] {
        let output = run(args);
        assert!(
            documented.contains(&i64::from(output.status.code().expect("exit code"))),
            "undocumented exit code for {args:?}"
        );
    }

    let output = run(&[
        "send",
        "mock-conversation",
        "--why",
        "test",
        "--dry-run",
        "--json",
    ]);
    assert!(output.status.success());
    assert!(output.stderr.is_empty());
    let result: Value = serde_json::from_slice(&output.stdout).expect("one outcome document");
    assert_eq!(result["state"], "planned");
    assert!(ouro_ax::validate_outcome(&result).ok);
}
