#![cfg(feature = "conformance-fixture")]

use serde_json::Value;
use std::process::Command;

#[test]
fn example_parses_wait_and_timeout_through_a_real_process() {
    let run = |args: &[&str]| {
        Command::new(env!("CARGO_BIN_EXE_ouro-ax-example"))
            .args(args)
            .output()
            .unwrap()
    };
    let status = run(&["status", "--json"]);
    assert!(status.status.success());
    assert_eq!(
        serde_json::from_slice::<Value>(&status.stdout).unwrap()["status"],
        "ok"
    );
    let no_wait = run(&["watch", "--json"]);
    assert!(no_wait.status.success());
    assert_eq!(
        serde_json::from_slice::<Value>(&no_wait.stdout).unwrap()["status"],
        "not waiting"
    );
    let timed_out = run(&["watch", "--wait", "--timeout", "0ms", "--json"]);
    assert_eq!(timed_out.status.code(), Some(1));
    let result: Value = serde_json::from_slice(&timed_out.stdout).unwrap();
    assert_eq!(result["ax"], "wait/1");
    assert_eq!(result["state"], "timed-out");
    assert!(timed_out.stderr.is_empty());
    assert!(ouro_ax::validate_wait(&result).ok);
    let invalid = run(&["watch", "--wait", "--timeout", "nope", "--json"]);
    assert_eq!(invalid.status.code(), Some(2));
    assert_eq!(
        serde_json::from_slice::<Value>(&invalid.stdout).unwrap()["error"]["code"],
        "bad-timeout"
    );
}
