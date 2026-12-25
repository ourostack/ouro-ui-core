use ouro_ax::{
    ArgSpec, CliCatalog, CliDefinition, CommandDefinition, Effect, ExitTable, OutcomeDraft,
    OutcomeState, WorkEventContext, canonical_json, error_json, error_line, next_step, outcome,
    outcome_text, work_event_of,
};
use serde_json::json;

fn main() {
    let args = std::env::args().skip(1).collect::<Vec<_>>();
    let exit = match args.as_slice() {
        [command, flag] if (command == "help" || command == "--help") && flag == "--json" => {
            print_help();
            0
        }
        [command] if command == "--help" || command == "help" => {
            print_text_help();
            0
        }
        [command, flag] if command == "status" && flag == "--json" => {
            out(&json!({"status": "ok"}).to_string());
            0
        }
        [command, flag] if command == "events" && flag == "--json" => {
            let event = work_event_of(
                &send_outcome(false, None),
                WorkEventContext {
                    id: "fixture-event".into(),
                    actor: "agent:ax-core-fixture".into(),
                    on_behalf_of: Some("Dana".into()),
                    ..WorkEventContext::default()
                },
            )
            .expect("a completed command emits a work event");
            out(&serde_json::to_string(&[event]).expect("event serializes"));
            0
        }
        [command, flag] if command == "status" && flag == "--help" => {
            out("Usage: ax-core-fixture status --json");
            0
        }
        [command, flag] if command == "events" && flag == "--help" => {
            out("Usage: ax-core-fixture events --json");
            0
        }
        [command, flag] if command == "feedback" && flag == "--help" => {
            out("Usage: ax-core-fixture feedback <what> [--json]");
            0
        }
        [command, what] | [command, what, _]
            if command == "feedback"
                && !what.starts_with('-')
                && args.get(2).is_none_or(|flag| flag == "--json") =>
        {
            let result = feedback_outcome();
            if args.len() == 3 {
                out(&serde_json::to_string(&result).expect("outcome serializes"));
            } else {
                out(&outcome_text(&result, "ax-core-fixture"));
            }
            0
        }
        [command, rest @ ..] if command == "send" => {
            if rest.iter().any(|arg| arg == "--help") {
                out(
                    "Usage: ax-core-fixture send <conversation> [--why <reason>] [--dry-run] [--json]",
                );
                return;
            }
            let target = rest
                .iter()
                .enumerate()
                .find(|(index, arg)| {
                    !arg.starts_with('-') && (*index == 0 || rest[index - 1] != "--why")
                })
                .map(|(_, arg)| arg.as_str());
            let problem = if target.is_none() {
                Some("needs a conversation reference.".to_string())
            } else if !target.is_some_and(|target| target == "mock-conversation") {
                Some(format!(
                    "unknown conversation reference {}.",
                    target.unwrap()
                ))
            } else {
                None
            };
            if let Some(problem) = problem {
                let shape = ouro_ax::AxErrorShape {
                    code: if target.is_none() {
                        "missing-arg".into()
                    } else {
                        "wrong-ref".into()
                    },
                    exit: 2,
                    thing: "send".into(),
                    problem,
                    fix: Some("ax-core-fixture status --json".into()),
                    precise_failure: None,
                };
                if rest.iter().any(|arg| arg == "--json") {
                    out(&serde_json::to_string(&error_json(&shape)).expect("error serializes"));
                }
                err(&error_line("ax-core-fixture", &shape));
                2
            } else {
                let why = rest
                    .iter()
                    .position(|arg| arg == "--why")
                    .and_then(|index| rest.get(index + 1))
                    .map(String::as_str);
                let result = send_outcome(rest.iter().any(|arg| arg == "--dry-run"), why);
                if rest.iter().any(|arg| arg == "--json") {
                    out(&serde_json::to_string(&result).expect("outcome serializes"));
                } else {
                    out(&outcome_text(&result, "ax-core-fixture"));
                }
                0
            }
        }
        [command, flag] if command == "refuse" && flag == "--json" => {
            let shape = ouro_ax::AxErrorShape {
                code: "missing-arg".into(),
                exit: 2,
                thing: "send".into(),
                problem: "needs a conversation reference.".into(),
                fix: Some("ax-core-fixture send <conversation>".into()),
                precise_failure: None,
            };
            out(&serde_json::to_string(&error_json(&shape)).expect("error serializes"));
            err(&error_line("ax-core-fixture", &shape));
            2
        }
        _ => {
            let unknown_flag = args.iter().find(|arg| {
                arg.starts_with("--")
                    && !["--json", "--dry-run", "--help", "--why"].contains(&arg.as_str())
            });
            let shape = ouro_ax::AxErrorShape {
                code: "usage".into(),
                exit: 2,
                thing: "ax-core-fixture".into(),
                problem: unknown_flag.map_or_else(
                    || "expected help, send or refuse with --json".into(),
                    |flag| {
                        format!("unknown flag {flag}. Expected help, send or refuse with --json")
                    },
                ),
                fix: Some("ax-core-fixture help --json".into()),
                precise_failure: None,
            };
            if args.iter().any(|arg| arg == "--json") {
                out(&serde_json::to_string(&error_json(&shape)).expect("error serializes"));
            }
            err(&error_line("ax-core-fixture", &shape));
            2
        }
    };
    std::process::exit(exit);
}

fn send_outcome(dry_run: bool, why: Option<&str>) -> ouro_ax::Outcome {
    outcome(OutcomeDraft {
        action: "message.send".into(),
        state: if dry_run {
            OutcomeState::Planned
        } else {
            OutcomeState::Done
        },
        summary: if dry_run {
            "Design sync will see this message.".into()
        } else {
            "Sent to Design sync.".into()
        },
        effect: Some(Effect::Others),
        audience: Some(ouro_ax::Audience {
            only: false,
            who: "everyone in Design sync".into(),
        }),
        target: None,
        postcondition: Some(ouro_ax::Postcondition {
            checked: !dry_run,
            holds: if dry_run { None } else { Some(true) },
            how: if dry_run {
                "a dry run".into()
            } else {
                "the message is in the tool's copy of Design sync".into()
            },
        }),
        receipt: if dry_run {
            Some(None)
        } else {
            Some(Some(ouro_ax::Receipt {
                id: "fixture-receipt".into(),
                at: "2026-10-30T20:00:00.000Z".into(),
                by: "ax-core-fixture".into(),
                why: why.map(str::to_string),
                kind: None,
            }))
        },
        next: Some(vec![next_step(
            "ax-core-fixture status --json",
            "check the result",
        )]),
        error: None,
        human: None,
    })
}

fn feedback_outcome() -> ouro_ax::Outcome {
    outcome(OutcomeDraft {
        action: "feedback.draft".into(),
        state: OutcomeState::Done,
        summary: "Read your feedback. This fixture sends nothing.".into(),
        effect: Some(Effect::Private),
        audience: None,
        target: None,
        postcondition: None,
        receipt: None,
        next: None,
        error: None,
        human: None,
    })
}

fn print_help() {
    let command = CommandDefinition {
        name: "send".into(),
        aliases: vec![],
        summary: "Send a message to a conversation.".into(),
        effect: Effect::Others,
        needs: None,
        read_only: None,
        why: None,
        args: vec![ArgSpec {
            name: "conversation".into(),
            description: "The conversation reference.".into(),
            required: Some(true),
            rest: None,
            stdin: None,
            unless: None,
            source: None,
            missing: Some("ax-core-fixture status --json".into()),
            values: None,
            default: None,
            cli_only: None,
        }],
        flags: Default::default(),
        examples: vec![],
        output: Some("a typed outcome/1 envelope".into()),
        hidden: None,
        streams: None,
        protocol: None,
        loose: None,
        plan: Some(true),
        runs: true,
    };
    let status = CommandDefinition {
        name: "status".into(),
        aliases: vec![],
        summary: "Read the fixture status.".into(),
        effect: Effect::Private,
        needs: None,
        read_only: Some(true),
        why: None,
        args: vec![],
        flags: Default::default(),
        examples: vec![],
        output: Some("a status object".into()),
        hidden: None,
        streams: None,
        protocol: None,
        loose: None,
        plan: None,
        runs: true,
    };
    let mut events =
        CommandDefinition::new("events", "List attributed work events.", Effect::Private);
    events.read_only = Some(true);
    events.output = Some("a list of work-event/1 envelopes".into());
    let mut feedback = CommandDefinition::new(
        "feedback",
        "Tell the people who make this fixture what went wrong.",
        Effect::Private,
    );
    feedback.args = vec![ArgSpec {
        name: "what".into(),
        description: "What went wrong.".into(),
        required: Some(true),
        rest: None,
        stdin: None,
        unless: None,
        source: None,
        missing: None,
        values: None,
        default: None,
        cli_only: None,
    }];
    feedback.output = Some("a typed outcome/1 envelope".into());
    let catalog = CliCatalog::define(CliDefinition {
        name: "ax-core-fixture".into(),
        about: vec!["AX core black-box fixture.".into()],
        command: None,
        commands: Some(vec![command, status, events, feedback]),
        headings: None,
        exits: Some(ExitTable::default()),
    })
    .expect("fixture CLI catalog is valid");
    let result = catalog.help_json();
    out(&canonical_json(&result).expect("help JSON canonicalizes"));
}

fn print_text_help() {
    out("ax-core-fixture: AX core black-box fixture");
    out("Commands:");
    out("  send    Send a message to a conversation.");
    out("  status  Read the fixture status.");
    out("  events  List attributed work events.");
    out("  feedback  Tell the people who make this fixture what went wrong.");
}

fn out(line: &str) {
    use std::io::Write;
    let _ = writeln!(std::io::stdout().lock(), "{line}");
}

fn err(line: &str) {
    use std::io::Write;
    let _ = writeln!(std::io::stderr().lock(), "{line}");
}
