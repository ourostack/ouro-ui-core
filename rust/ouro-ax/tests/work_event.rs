use ouro_ax::{
    AxRef, Effect, OutcomeDraft, OutcomeState, Receipt, WorkEvent, WorkEventContext, WorkKind,
    actor_of, check_work_event, fold_work, work_event_of,
};
use serde_json::{Value, json};

const BASE: &str = "2026-10-30T09:00:00.000Z";

fn target(id: &str) -> AxRef {
    AxRef {
        kind: "conversation".into(),
        id: id.into(),
        name: None,
        also: None,
    }
}

fn event(id: &str, kind: WorkKind, at: &str) -> WorkEvent {
    WorkEvent {
        ax: "work-event/1".into(),
        id: id.into(),
        at: at.into(),
        kind,
        actor: "agent:planner".into(),
        on_behalf_of: Some("Dana".into()),
        target: Some(target("c1")),
        why: None,
        effect: Effect::Private,
        receipt: None,
        correlation: None,
        verb: None,
        detail: None,
    }
}

fn outcome(state: OutcomeState) -> ouro_ax::Outcome {
    ouro_ax::outcome(OutcomeDraft {
        action: "message.send".into(),
        state,
        summary: "Sent.".into(),
        effect: Some(Effect::Others),
        audience: None,
        target: Some(Some(target("c1"))),
        postcondition: None,
        receipt: Some(Some(Receipt {
            id: "r1".into(),
            at: BASE.into(),
            by: "agent:planner".into(),
            why: Some("Riley asked".into()),
            kind: None,
        })),
        next: None,
        error: None,
        human: None,
    })
}

#[test]
fn actor_of_recognizes_the_three_actor_forms_and_rejects_malformed_names() {
    assert_eq!(
        actor_of("agent:planner"),
        Some(ouro_ax::WorkActor::Agent {
            name: Some("planner".into())
        })
    );
    assert_eq!(
        actor_of("agent"),
        Some(ouro_ax::WorkActor::Agent { name: None })
    );
    assert_eq!(actor_of("person"), Some(ouro_ax::WorkActor::Person));
    for invalid in ["agent:", "agent:has space", "agent:💧", "bot:planner"] {
        assert_eq!(actor_of(invalid), None);
    }
}

#[test]
fn work_event_validation_checks_shape_and_returns_a_repair_for_the_first_problem() {
    let mut valid = serde_json::to_value(event("e1", WorkKind::Action, BASE)).unwrap();
    valid["why"] = Value::Null;
    valid["receipt"] = Value::Null;
    valid["correlation"] = Value::Null;
    assert_eq!(check_work_event(&valid).unwrap().id, "e1");

    let accepted_without_fraction = json!({
        "ax":"work-event/1",
        "id":"e2",
        "at":"2026-10-30T10:00:00+01:00",
        "kind":"action",
        "actor":"person",
        "onBehalfOf":null,
        "target":null,
        "why":null,
        "effect":"private",
        "receipt":null,
        "correlation":null
    });
    assert!(check_work_event(&accepted_without_fraction).is_ok());

    let mut invalid_timestamp = valid.clone();
    invalid_timestamp["at"] = json!("9223372036854775807-01-01T00:00:00Z");
    assert!(check_work_event(&invalid_timestamp).is_err());

    let mut invalid_wait = valid.clone();
    invalid_wait["kind"] = json!("wait");
    let problem = check_work_event(&invalid_wait).unwrap_err();
    assert_eq!(problem.problem, "a wait has no phase");
    assert!(problem.fix.contains("phase"));

    let mut invalid_target = valid.clone();
    invalid_target["target"] = json!({"kind":"message","id":"m1","also":[{"kind":"conversation"}]});
    assert_eq!(
        check_work_event(&invalid_target).unwrap_err().problem,
        "target is not { kind, id } or null"
    );

    let mut invalid_actor = valid;
    invalid_actor["actor"] = json!("agent:planner");
    invalid_actor["onBehalfOf"] = Value::Null;
    assert_eq!(
        check_work_event(&invalid_actor).unwrap_err().problem,
        "an agent's event names no person"
    );
    assert!(
        check_work_event(&Value::Null)
            .unwrap_err()
            .fix
            .contains("work-event/1")
    );
}

#[test]
fn work_event_of_maps_completed_and_handed_off_outcomes_but_not_plans_or_refusals() {
    let completed = work_event_of(
        &outcome(OutcomeState::Done),
        WorkEventContext {
            id: "e1".into(),
            actor: "agent:planner".into(),
            on_behalf_of: Some("Dana".into()),
            correlation: Some("plan#7".into()),
            at: None,
        },
    )
    .unwrap();
    assert_eq!(
        serde_json::to_value(&completed).unwrap(),
        json!({
            "ax":"work-event/1",
            "id":"e1",
            "at":BASE,
            "kind":"action",
            "actor":"agent:planner",
            "onBehalfOf":"Dana",
            "target":{"kind":"conversation","id":"c1"},
            "why":"Riley asked",
            "effect":"others",
            "receipt":"r1",
            "correlation":"plan#7",
            "verb":"message.send",
            "detail":{"state":"done"}
        })
    );
    assert!(check_work_event(&serde_json::to_value(&completed).unwrap()).is_ok());

    let handed_off = work_event_of(
        &outcome(OutcomeState::NeedsHuman),
        WorkEventContext {
            id: "e2".into(),
            actor: "agent".into(),
            on_behalf_of: Some("Dana".into()),
            ..WorkEventContext::default()
        },
    )
    .unwrap();
    assert_eq!(handed_off.kind, WorkKind::Handoff);
    assert!(check_work_event(&serde_json::to_value(&handed_off).unwrap()).is_ok());
    for state in [OutcomeState::Planned, OutcomeState::Refused] {
        assert_eq!(
            work_event_of(&outcome(state), WorkEventContext::default()),
            None
        );
    }
}

#[test]
fn folding_counts_work_and_keeps_open_waits_and_handoffs_per_target() {
    let handoff = event("e1", WorkKind::Handoff, "2026-10-30T09:00:00.000Z");
    let mut returned = event("e2", WorkKind::Return, "2026-10-30T09:05:00.000Z");
    returned.actor = "person".into();
    returned.on_behalf_of = None;
    let mut wait_start = event("e3", WorkKind::Wait, "2026-10-30T09:10:00.000Z");
    wait_start.detail = Some(serde_json::from_value(json!({"phase":"start"})).unwrap());
    let mut wait_end = event("e4", WorkKind::Wait, "2026-10-30T09:25:00.000Z");
    wait_end.detail = Some(serde_json::from_value(json!({"phase":"end"})).unwrap());
    let action = event("e5", WorkKind::Action, "2026-10-30T09:26:00.000Z");
    let attention = event("e6", WorkKind::Attention, "2026-10-30T09:27:00.000Z");
    let mut done = event("e7", WorkKind::Done, "2026-10-30T09:30:00.000Z");
    done.actor = "person".into();
    done.on_behalf_of = None;

    let fold = fold_work(&[
        done,
        attention,
        wait_end,
        action,
        returned,
        wait_start,
        handoff.clone(),
    ]);
    assert_eq!(fold.len(), 1);
    let fold = &fold[0];
    assert_eq!(fold.target, Some(target("c1")));
    assert_eq!(fold.agents, ["agent:planner"]);
    assert_eq!(fold.actions, 1);
    assert_eq!(fold.handoffs, 1);
    assert!(!fold.open_handoff);
    assert_eq!(fold.returns, 1);
    assert_eq!(fold.attention, 1);
    assert_eq!(fold.waits, 1);
    assert_eq!(fold.waited_ms, Some(900_000));
    assert_eq!(fold.waiting_since, None);
    assert!(fold.done);
    assert_eq!(fold.first_at, "2026-10-30T09:00:00.000Z");
    assert_eq!(fold.last_at, "2026-10-30T09:30:00.000Z");

    let mut open_wait = event("e8", WorkKind::Wait, "2026-10-30T09:31:00.000Z");
    open_wait.detail = Some(serde_json::from_value(json!({"phase":"start"})).unwrap());
    let mut unmatched_end = event("e9", WorkKind::Wait, "2026-10-30T09:32:00.000Z");
    unmatched_end.target = Some(target("c2"));
    unmatched_end.detail = Some(serde_json::from_value(json!({"phase":"end"})).unwrap());
    let separate = fold_work(&[handoff, open_wait, unmatched_end]);
    assert_eq!(separate.len(), 2);
    assert!(separate[0].open_handoff);
    assert_eq!(separate[0].waited_ms, None);
    assert_eq!(
        separate[0].waiting_since.as_deref(),
        Some("2026-10-30T09:31:00.000Z")
    );
    assert_eq!(separate[1].waited_ms, None);
    assert_eq!(separate[1].waiting_since, None);
}
