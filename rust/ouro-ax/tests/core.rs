use ouro_ax::{
    ArgSpec, Audience, AxErrorShape, CliCatalog, CliDefinition, CommandDefinition, Effect,
    EffectHeadings, ExitCode, ExitTable, FlagSpec, FlagType, OutcomeDraft, OutcomeState,
    Postcondition, Receipt, canonical_json, command_line, did_you_mean, error_json, error_line,
    error_message, is_generic_audience, is_outcome, next_step, outcome, outcome_exit, outcome_text,
    validate_outcome,
};
use serde_json::{Value, json};

fn shape(thing: &str, problem: &str, fix: Option<&str>, exit: i32) -> AxErrorShape {
    AxErrorShape {
        code: "needs-why".into(),
        exit,
        thing: thing.into(),
        problem: problem.into(),
        fix: fix.map(str::to_string),
        precise_failure: None,
    }
}

fn send_outcome() -> Value {
    serde_json::to_value(outcome(OutcomeDraft {
        action: "message.send".into(),
        state: OutcomeState::Done,
        summary: "Sent to Design sync.".into(),
        effect: Some(Effect::Others),
        audience: Some(Audience {
            only: false,
            who: "everyone in Design sync".into(),
        }),
        target: Some(Some(ouro_ax::AxRef {
            kind: "conversation".into(),
            id: "19:abc".into(),
            name: Some("Design sync".into()),
            also: None,
        })),
        postcondition: Some(Postcondition {
            checked: true,
            holds: Some(true),
            how: "the message is in the tool's copy of Design sync".into(),
        }),
        receipt: Some(Some(Receipt {
            id: "a1b2c3d4e5f6".into(),
            at: "2026-10-30T20:00:00.000Z".into(),
            by: "agent:planner".into(),
            why: Some("Jo asked: tell Design sync I'm running late".into()),
            kind: None,
        })),
        next: Some(vec![next_step(
            "tool look abc123 --json",
            "see whether the message is there",
        )]),
        error: None,
        human: None,
    }))
    .expect("typed outcome serializes")
}

#[test]
fn exit_codes_retain_the_base_contract_and_reject_invalid_tables() {
    let codes = ExitTable::default();
    assert_eq!(codes.line(), "Exit codes: 0 ok, 1 error, 2 usage.");
    assert_eq!(codes.code("usage").unwrap(), 2);
    assert!(!codes.has("findings"));
    assert!(
        codes
            .code("missing")
            .unwrap_err()
            .to_string()
            .contains("one of ok, error, usage")
    );

    let with_findings = ExitTable::new(Some(vec![
        codes.codes[0].clone(),
        codes.codes[1].clone(),
        codes.codes[2].clone(),
        ExitCode {
            code: 3,
            name: "findings".into(),
            short: "findings".into(),
            meaning: "a check found a problem".into(),
        },
    ]))
    .unwrap();
    assert_eq!(with_findings.code("findings").unwrap(), 3);

    let mut gap = codes.codes.clone();
    gap.push(ExitCode {
        code: 4,
        name: "custom".into(),
        short: "custom".into(),
        meaning: "custom".into(),
    });
    assert!(
        ExitTable::new(Some(gap))
            .unwrap_err()
            .to_string()
            .contains("number the codes")
    );
    let mut renamed = codes.codes.clone();
    renamed[0].name = "fine".into();
    assert!(
        ExitTable::new(Some(renamed))
            .unwrap_err()
            .to_string()
            .contains("name it \"ok\"")
    );
    assert!(
        ExitTable::new(Some(codes.codes[..2].to_vec()))
            .unwrap_err()
            .to_string()
            .contains("needs 0 ok, 1 error and 2 usage")
    );
    let mut repeated = codes.codes.clone();
    repeated.push(ExitCode {
        code: 3,
        name: "usage".into(),
        short: "same".into(),
        meaning: "same".into(),
    });
    assert!(
        ExitTable::new(Some(repeated))
            .unwrap_err()
            .to_string()
            .contains("share a name")
    );
}

#[test]
fn problems_have_one_text_and_json_form_and_shell_safe_fixes() {
    let error = shape(
        "send",
        "needs --why.",
        Some("tool send abc \"hi\" --why \"<who asked>\""),
        2,
    );
    assert_eq!(
        error_line("tool", &error),
        "tool: send: needs --why. Fix: tool send abc \"hi\" --why \"<who asked>\"."
    );
    assert_eq!(error_message(&shape("x", "gone", None, 1)), "x: gone.");
    assert_eq!(error_line("t", &shape("x", "a\nb", None, 1)), "t: x: a b.");
    assert_eq!(
        error_line("t", &shape("t", "--n is one of a, b", Some("t --n a"), 2)),
        "t: --n is one of a, b. Fix: t --n a."
    );
    let data = error_json(&error);
    assert_eq!(data["error"]["message"], error_message(&error));
    assert_eq!(data["error"]["exit"], 2);

    assert_eq!(
        command_line(&[
            "t",
            "look",
            "abc123#17",
            "--ids",
            "1,2",
            "<conversation>",
            "two words",
            "say \"hi\" $x"
        ]),
        "t look abc123#17 --ids 1,2 <conversation> \"two words\" \"say \\\"hi\\\" \\$x\""
    );
    assert_eq!(
        did_you_mean("lim", &["limit", "ids"]).as_deref(),
        Some("limit")
    );
    assert_eq!(
        did_you_mean("limt", &["limit", "ids"]).as_deref(),
        Some("limit")
    );
    assert_eq!(
        did_you_mean("whyy", &["why", "agent"]).as_deref(),
        Some("why")
    );
    assert_eq!(
        did_you_mean("nope", &["demo", "adopt", "status", "type"]),
        None
    );
    assert_eq!(
        did_you_mean("stauts", &["status"]).as_deref(),
        Some("status")
    );
    assert_eq!(
        did_you_mean("romos", &["rooms", "post"]).as_deref(),
        Some("rooms")
    );
    assert_eq!(did_you_mean("", &["a"]), None);
}

#[test]
fn cli_catalog_drives_help_and_refuses_invalid_definitions() {
    let simple = CommandDefinition::new("status", "Read status.", Effect::Private);
    assert_eq!(simple.name, "status");
    assert_eq!(simple.summary, "Read status.");
    assert!(simple.runs);
    assert!(simple.args.is_empty());
    assert!(simple.flags.is_empty());
    let command = CommandDefinition {
        name: "send".into(),
        aliases: vec!["post".into()],
        summary: "Send a message.".into(),
        effect: Effect::Others,
        needs: None,
        read_only: None,
        why: None,
        args: vec![ArgSpec {
            name: "conversation".into(),
            description: "Where the message goes.".into(),
            required: Some(true),
            rest: None,
            stdin: None,
            unless: None,
            source: None,
            missing: None,
            values: None,
            default: None,
            cli_only: None,
        }],
        flags: Default::default(),
        examples: vec!["tool send design --why Riley asked".into()],
        output: Some("a typed outcome".into()),
        hidden: None,
        streams: None,
        protocol: None,
        loose: None,
        plan: Some(true),
        runs: true,
    };
    let catalog = CliCatalog::define(CliDefinition {
        name: "tool".into(),
        about: vec!["The interface.".into()],
        command: None,
        commands: Some(vec![command.clone()]),
        headings: Some(EffectHeadings::default()),
        exits: Some(ExitTable::default()),
    })
    .unwrap();
    assert!(!catalog.single);
    assert_eq!(catalog.command("post"), Some(&command));
    let manifest = catalog.help_json();
    assert_eq!(manifest["commands"][0]["effect"], "others");
    assert_eq!(manifest["commands"][0]["needsWhy"], false);
    assert_eq!(manifest["commands"][0]["dryRun"], true);
    assert_eq!(
        manifest["commands"][0]["usage"],
        "tool send <conversation> [--why \"<reason and requester, if any>\"] [--dry-run]"
    );
    assert_eq!(
        manifest["commands"][0]["inputSchema"]["required"],
        json!(["conversation"])
    );
    assert_eq!(manifest["exitCodes"][0]["name"], "ok");

    let duplicate = CliCatalog::define(CliDefinition {
        name: "tool".into(),
        about: vec![],
        command: None,
        commands: Some(vec![command.clone(), command.clone()]),
        headings: None,
        exits: None,
    });
    assert!(
        duplicate
            .unwrap_err()
            .to_string()
            .contains("two commands are named")
    );
    let no_commands = CliCatalog::define(CliDefinition {
        name: "tool".into(),
        about: vec![],
        command: None,
        commands: None,
        headings: None,
        exits: None,
    });
    assert!(
        no_commands
            .unwrap_err()
            .to_string()
            .contains("needs command")
    );

    let invalid_flag = FlagSpec {
        kind: FlagType::Boolean,
        description: "Repeated invalidly.".into(),
        required: None,
        placeholder: None,
        values: None,
        min: None,
        max: None,
        stdin: None,
        unless: None,
        sensitive: None,
        repeat: Some(true),
        default: None,
    };
    let mut invalid_command = command;
    invalid_command.flags.insert("flag".into(), invalid_flag);
    let invalid = CliCatalog::define(CliDefinition {
        name: "tool".into(),
        about: vec![],
        command: None,
        commands: Some(vec![invalid_command]),
        headings: None,
        exits: None,
    });
    assert!(
        invalid
            .unwrap_err()
            .to_string()
            .contains("repeat only as true on a string flag")
    );
}

#[test]
fn canonical_json_matches_the_shared_utf16_sorted_vector() {
    let vector: Value = serde_json::from_str(include_str!(
        "../../../test/fixtures/canonical-json-vector.json"
    ))
    .unwrap();
    assert_eq!(
        canonical_json(&vector["input"]).unwrap(),
        vector["text"].as_str().unwrap()
    );
    let supplementary = json!({ "\u{e000}": 1, "😀": 2 });
    assert_eq!(
        canonical_json(&supplementary).unwrap(),
        "{\"😀\":2,\"\":1}"
    );
}

#[test]
fn outcomes_fill_defaults_and_validate_state_rules_like_the_upstream_contract() {
    let default = outcome(OutcomeDraft {
        action: "draft.edit".into(),
        state: OutcomeState::Done,
        summary: "Draft saved.".into(),
        effect: None,
        audience: None,
        target: None,
        postcondition: None,
        receipt: None,
        next: None,
        error: None,
        human: None,
    });
    let default_json = serde_json::to_value(&default).unwrap();
    assert_eq!(default_json["ax"], "outcome/1");
    assert_eq!(default_json["effect"], "private");
    assert_eq!(
        default_json["audience"],
        json!({"only": true, "who": "only you"})
    );
    assert_eq!(default_json["target"], Value::Null);
    assert_eq!(default_json["receipt"], Value::Null);
    assert_eq!(default_json["postcondition"]["how"], "not checked");
    assert_eq!(default_json["next"], json!([]));
    assert!(is_outcome(&default_json));
    assert!(validate_outcome(&send_outcome()).ok);

    let mut malformed = send_outcome();
    malformed["target"] =
        json!({"kind": "message", "id": "m1", "also": [{"kind": "conversation"}]});
    assert_eq!(
        validate_outcome(&malformed).errors,
        ["target is null or { kind, id }"]
    );

    let mut done_failed_check = send_outcome();
    done_failed_check["postcondition"]["holds"] = Value::Bool(false);
    assert!(
        validate_outcome(&done_failed_check)
            .errors
            .contains(&"done, but the postcondition does not hold".into())
    );
    let mut unchecked = send_outcome();
    unchecked["postcondition"] = json!({"checked": false, "holds": null, "how": "window's report"});
    let validation = validate_outcome(&unchecked);
    assert!(validation.ok);
    assert_eq!(
        validation.warnings,
        ["done without an independent check: say what it rests on in postcondition.how"]
    );

    for (state, errors) in [
        (
            "queued",
            vec![
                "queued needs a receipt, so the request can be found again",
                "queued needs a next step",
            ],
        ),
        (
            "uncertain",
            vec!["uncertain, but the postcondition claims to know"],
        ),
    ] {
        let mut candidate = send_outcome();
        candidate["state"] = json!(state);
        if state == "queued" {
            candidate["receipt"] = Value::Null;
            candidate["next"] = json!([]);
            candidate["postcondition"]["checked"] = json!(false);
            candidate["postcondition"]["holds"] = Value::Null;
            let errors = validate_outcome(&candidate).errors;
            assert!(
                errors
                    .contains(&"queued needs a receipt, so the request can be found again".into())
            );
            assert!(errors.contains(&"queued needs a next step".into()));
        } else {
            assert_eq!(validate_outcome(&candidate).errors, errors);
        }
    }

    let mut unreceipted = send_outcome();
    unreceipted["receipt"] = Value::Null;
    assert_eq!(
        validate_outcome(&unreceipted).errors,
        vec!["an effect other people see needs a receipt"]
    );
    let mut unexplained = send_outcome();
    unexplained["receipt"]["why"] = Value::Null;
    assert!(validate_outcome(&unexplained).ok);
    let unexplained: ouro_ax::Outcome = serde_json::from_value(unexplained).unwrap();
    assert!(
        outcome_text(&unexplained, "tool")
            .contains("Receipt: a1b2c3d4e5f6 (seen by everyone in Design sync; no reason given)")
    );

    let mut refused = send_outcome();
    refused["state"] = json!("refused");
    refused["receipt"] = Value::Null;
    refused["next"] = json!([]);
    refused["error"] = json!({"code": "why", "message": "send: say why.", "fix": null});
    refused["postcondition"]["holds"] = json!(false);
    assert!(validate_outcome(&refused).ok);

    let mut planned = send_outcome();
    planned["state"] = json!("planned");
    assert!(
        validate_outcome(&planned)
            .errors
            .contains(&"planned, but the postcondition says the effect holds".into())
    );
    assert!(is_generic_audience("Others."));
    let generic = send_outcome().as_object().cloned().unwrap();
    let mut generic = Value::Object(generic);
    generic["audience"]["who"] = json!("other people");
    assert_eq!(
        validate_outcome(&generic).warnings,
        [
            "audience.who is \"other people\", which names no one: say who will see it, as the text does (everyone in \"Design sync\", Jo Park)"
        ]
    );
}

#[test]
fn outcome_exits_and_text_share_the_state_contract() {
    let exits = ExitTable::default();
    let outcome = serde_json::from_value::<ouro_ax::Outcome>(send_outcome()).unwrap();
    assert_eq!(
        outcome_text(&outcome, "tool"),
        "Sent to Design sync.\nChecked: the message is in the tool's copy of Design sync.\nReceipt: a1b2c3d4e5f6 (seen by everyone in Design sync)\nNext: tool look abc123 --json  (see whether the message is there)"
    );
    let states = [
        OutcomeState::Done,
        OutcomeState::Queued,
        OutcomeState::Planned,
        OutcomeState::NeedsHuman,
        OutcomeState::Uncertain,
        OutcomeState::Refused,
        OutcomeState::Failed,
    ];
    assert_eq!(
        states.map(|state| state.as_str()),
        [
            "done",
            "queued",
            "planned",
            "needs-human",
            "uncertain",
            "refused",
            "failed",
        ]
    );
    let mut failed = outcome.clone();
    failed.state = OutcomeState::Failed;
    failed.error = Some(ouro_ax::AxErrorBody {
        shape: shape("send", "say why", Some("tool send --why x"), 2),
        message: "send: say why.".into(),
    });
    assert_eq!(outcome_exit(&failed, &exits, None).unwrap(), 2);
    let mut uncertain = outcome;
    uncertain.state = OutcomeState::Uncertain;
    assert_eq!(outcome_exit(&uncertain, &exits, None).unwrap(), 1);
    assert_eq!(
        outcome_text(&failed, "tool"),
        "tool: send: say why. Fix: tool send --why x."
    );
}
