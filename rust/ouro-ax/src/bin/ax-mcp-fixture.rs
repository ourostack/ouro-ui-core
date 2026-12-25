use std::io;

use ouro_ax::{
    Audience, CliCatalog, CliDefinition, CommandDefinition, CommandRegistry, Effect, McpServer,
    OutcomeDraft, OutcomeState, Receipt, WorkEventContext, next_step, outcome, work_event_of,
};
use serde_json::json;

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let registry = registry()?;
    McpServer::new(&registry).serve(io::stdin().lock(), io::stdout().lock())?;
    Ok(())
}

fn registry() -> Result<CommandRegistry, Box<dyn std::error::Error>> {
    let send: CommandDefinition = serde_json::from_value(json!({
        "name":"send",
        "summary":"Send a message to a conversation.",
        "effect":"others",
        "plan":true,
        "args":[{"name":"conversation","description":"The conversation reference.","required":true}],
        "output":"a typed outcome/1 envelope"
    }))?;
    let mut status = CommandDefinition::new("status", "Read the fixture status.", Effect::Private);
    status.read_only = Some(true);
    status.output = Some("a status object".into());
    let mut events =
        CommandDefinition::new("events", "List attributed work events.", Effect::Private);
    events.read_only = Some(true);
    events.output = Some("a list of work-event/1 envelopes".into());
    let catalog = CliCatalog::define(CliDefinition {
        name: "ax-core-fixture".into(),
        about: vec!["AX core black-box fixture.".into()],
        command: None,
        commands: Some(vec![send, status, events]),
        headings: None,
        exits: None,
    })?;
    let mut registry = CommandRegistry::new(catalog)?;
    registry.register("send", |input| {
        serde_json::to_value(send_outcome(false, input["why"].as_str())).map_err(|error| {
            ouro_ax::AxProblem::new(ouro_ax::AxErrorShape {
                code: "fixture".into(),
                exit: 1,
                thing: "send".into(),
                problem: error.to_string(),
                fix: None,
                precise_failure: None,
            })
        })
    })?;
    registry.register_plan("send", |_| {
        serde_json::to_value(send_outcome(true, None)).map_err(|error| {
            ouro_ax::AxProblem::new(ouro_ax::AxErrorShape {
                code: "fixture".into(),
                exit: 1,
                thing: "send".into(),
                problem: error.to_string(),
                fix: None,
                precise_failure: None,
            })
        })
    })?;
    registry.register("status", |_| Ok(json!({"status":"ok"})))?;
    registry.register("events", |_| {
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
        serde_json::to_value([event]).map_err(|error| {
            ouro_ax::AxProblem::new(ouro_ax::AxErrorShape {
                code: "fixture".into(),
                exit: 1,
                thing: "events".into(),
                problem: error.to_string(),
                fix: None,
                precise_failure: None,
            })
        })
    })?;
    Ok(registry)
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
        audience: Some(Audience {
            only: false,
            who: "everyone in Design sync".into(),
        }),
        target: None,
        postcondition: None,
        receipt: if dry_run {
            Some(None)
        } else {
            Some(Some(Receipt {
                id: "fixture-receipt".into(),
                at: "2026-10-30T20:00:00.000Z".into(),
                by: "ax-mcp-fixture".into(),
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
