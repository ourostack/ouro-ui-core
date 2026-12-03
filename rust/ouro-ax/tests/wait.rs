use std::{
    cell::{Cell, RefCell},
    collections::VecDeque,
    convert::Infallible,
    future::ready,
};

use ouro_ax::{
    AxEvent, CancellationToken, DEFAULT_WAIT_EXITS, ExitCode, ExitTable, Fresh, Wait, WaitExits,
    WaitFields, WaitForOptions, WaitRead, WaitState, format_duration, is_wait, next_step,
    parse_duration, validate_wait, wait, wait_exit, wait_for, wait_text,
};
use serde_json::{Value, json};

const AT: &str = "2026-10-30T20:00:00.000Z";
const AT_MS: i64 = 1_793_390_400_000;

fn event(cursor: &str, by: &str, summary: &str) -> AxEvent {
    AxEvent {
        cursor: cursor.into(),
        event_type: "message".into(),
        at: AT.into(),
        by: by.into(),
        target: None,
        summary: summary.into(),
        data: None,
    }
}

fn reply() -> AxEvent {
    event("18", "Riley", "Lakeside room, 9:30")
}

fn again(cursor: Option<&str>) -> ouro_ax::NextStep {
    next_step(
        cursor
            .map(|cursor| format!("tool watch abc123 --cursor {cursor}"))
            .unwrap_or_else(|| "tool watch abc123".into()),
        "wait again from here",
    )
}

fn not_you(event: &AxEvent) -> bool {
    event.by != "you"
}

fn any_event(_: &AxEvent) -> bool {
    true
}

fn no_next(_: &[AxEvent]) -> Vec<ouro_ax::NextStep> {
    Vec::new()
}

fn look_next(_: &[AxEvent]) -> Vec<ouro_ax::NextStep> {
    vec![next_step("tool look c1", "read it")]
}

fn conversations_next(_: &[AxEvent]) -> Vec<ouro_ax::NextStep> {
    vec![next_step("tool conversations", "pick another")]
}

fn timed_out() -> Wait {
    let mut fields = WaitFields::new("a reply in Design sync", WaitState::TimedOut, AT);
    fields.cursor = Some("17".into());
    fields.fresh = Some(Fresh {
        state: "live".into(),
        as_of: Some(AT.into()),
    });
    fields.resume = Some(again(Some("17")));
    fields.until = Some("10:05".into());
    wait(fields)
}

#[test]
fn wait_has_real_wait_1_shape_and_validation() {
    let default = wait(WaitFields::new("x", WaitState::Gone, AT));
    let value = serde_json::to_value(&default).unwrap();
    assert_eq!(
        value,
        json!({
            "ax": "wait/1",
            "for": "x",
            "target": null,
            "state": "gone",
            "since": AT,
            "until": null,
            "cursor": null,
            "events": [],
            "fresh": null,
            "resume": null,
            "reason": null,
            "callback": null,
            "next": []
        })
    );
    assert!(is_wait(&value));
    assert_eq!(
        validate_wait(&value),
        ouro_ax::WaitValidation {
            ok: true,
            errors: vec![],
            warnings: vec!["no freshness: nothing seen is not the same as nothing happened".into()]
        }
    );
    assert!(validate_wait(&serde_json::to_value(timed_out()).unwrap()).ok);
    for malformed in [
        Value::Null,
        json!({"ax": "wait/1", "state": "done"}),
        json!({"ax": "wait/1", "state": 1}),
    ] {
        assert!(validate_wait(&malformed).errors[0].starts_with("not a wait/1 envelope"));
    }
}

#[test]
fn validation_checks_resumption_events_and_cursor_warnings() {
    let mut wait = timed_out();
    wait.for_.clear();
    wait.since.clear();
    wait.state = WaitState::Waiting;
    wait.resume = None;
    wait.cursor = None;
    wait.next = vec![next_step("next", "continue")];
    let result = validate_wait(&serde_json::to_value(wait).unwrap());
    assert_eq!(
        result.errors,
        [
            "for is empty: say what is awaited",
            "since is empty",
            "waiting needs resume: the exact command that waits again from the cursor"
        ]
    );
    assert_eq!(
        result.warnings,
        ["no cursor: a resumed wait may miss or repeat events"]
    );

    let mut malformed = timed_out();
    malformed.state = WaitState::Satisfied;
    assert_eq!(
        validate_wait(&serde_json::to_value(malformed.clone()).unwrap()).errors,
        ["satisfied, but no event says what happened"]
    );
    malformed.events.push(reply());
    assert!(validate_wait(&serde_json::to_value(malformed).unwrap()).ok);

    let mut bad_events = timed_out();
    bad_events.state = WaitState::Satisfied;
    let mut value = serde_json::to_value(bad_events).unwrap();
    value["events"] = json!("none");
    assert_eq!(validate_wait(&value).errors, ["events is a list"]);
}

#[test]
fn exits_and_text_match_the_wait_state_contract() {
    assert_eq!(
        DEFAULT_WAIT_EXITS,
        WaitExits {
            satisfied: "ok",
            waiting: "ok",
            timed_out: "error",
            gone: "error"
        }
    );
    let exits = ExitTable::new(Some(vec![
        ExitCode {
            code: 0,
            name: "ok".into(),
            short: "ok".into(),
            meaning: "ok".into(),
        },
        ExitCode {
            code: 1,
            name: "error".into(),
            short: "error".into(),
            meaning: "error".into(),
        },
        ExitCode {
            code: 2,
            name: "usage".into(),
            short: "usage".into(),
            meaning: "usage".into(),
        },
        ExitCode {
            code: 3,
            name: "waited".into(),
            short: "waited".into(),
            meaning: "waited".into(),
        },
    ]))
    .unwrap();
    let timeout = timed_out();
    assert_eq!(wait_exit(&timeout, &exits, None).unwrap(), 1);
    assert_eq!(
        wait_exit(
            &timeout,
            &exits,
            Some(&WaitExits {
                timed_out: "waited",
                ..DEFAULT_WAIT_EXITS
            })
        )
        .unwrap(),
        3
    );
    let mut satisfied = timeout.clone();
    satisfied.state = WaitState::Satisfied;
    assert_eq!(wait_exit(&satisfied, &exits, None).unwrap(), 0);

    assert_eq!(
        wait_text(&timeout),
        "Nothing yet: a reply in Design sync, waited until 10:05.\nResume: tool watch abc123 --cursor 17  (wait again from here)"
    );
    assert_eq!(
        wait_text(&wait(WaitFields::new("a reply", WaitState::Gone, AT))),
        "It can't happen any more: a reply."
    );
    let mut happened = WaitFields::new("a reply", WaitState::Satisfied, AT);
    happened.events.push(reply());
    happened.fresh = Some(Fresh {
        state: "stale".into(),
        as_of: Some(AT.into()),
    });
    happened.next = vec![next_step("tool look c1", "read it")];
    assert_eq!(
        wait_text(&wait(happened)),
        format!(
            "Happened: a reply.\n{AT} Riley: Lakeside room, 9:30\nFreshness: stale as of {AT}.\nNext: tool look c1  (read it)"
        )
    );
}

#[test]
fn duration_parser_and_formatter_are_inverse_for_representative_values() {
    assert_eq!(
        [
            "90s", "2m", "1h", "500ms", "30", "1.5m", " 2m ", "soon", "-1s", ""
        ]
        .map(parse_duration),
        [
            Some(90_000),
            Some(120_000),
            Some(3_600_000),
            Some(500),
            Some(30_000),
            Some(90_000),
            Some(120_000),
            None,
            None,
            None,
        ]
    );
    assert_eq!(
        [120_000, 90_000, 3_600_000, 500, 1_500].map(format_duration),
        ["2m", "90s", "1h", "500ms", "1500ms"]
    );
}

fn options<R, S, N, M, Re, Nx>(
    read: R,
    sleep: S,
    now: N,
    matches: M,
    resume: Re,
    next: Nx,
    timeout_ms: i64,
    cursor: Option<String>,
) -> WaitForOptions<R, S, N, M, Re, Nx> {
    WaitForOptions {
        for_: "a reply".into(),
        target: None,
        cursor,
        timeout_ms,
        interval_ms: 1_000,
        callback: None,
        cancellation: None,
        read,
        sleep,
        now,
        matches,
        resume,
        next,
    }
}

#[test]
fn wait_for_from_now_ignores_existing_events_then_returns_matching_event() {
    let seen = RefCell::new(Vec::new());
    let reads = RefCell::new(VecDeque::from([
        WaitRead {
            events: vec![reply()],
            cursor: Some("17".into()),
            fresh: Some(Fresh {
                state: "live".into(),
                as_of: Some(AT.into()),
            }),
            gone: None,
        },
        WaitRead {
            events: vec![event("18", "you", "self-message"), reply()],
            cursor: Some("19".into()),
            fresh: None,
            gone: None,
        },
    ]));
    let now = Cell::new(AT_MS);
    let w = futures_free::block_on(wait_for(options(
        |cursor: Option<String>| {
            seen.borrow_mut().push(cursor);
            ready(Ok::<_, Infallible>(reads.borrow_mut().pop_front().unwrap()))
        },
        |milliseconds: u64| {
            now.set(now.get() + milliseconds as i64);
            ready(())
        },
        || now.get(),
        not_you,
        again,
        look_next,
        60_000,
        None,
    )))
    .unwrap();
    assert_eq!(w.state, WaitState::Satisfied);
    assert_eq!(w.events, vec![reply()]);
    assert_eq!(w.cursor.as_deref(), Some("19"));
    assert_eq!(w.fresh.as_ref().unwrap().state, "live");
    assert_eq!(seen.into_inner(), vec![None, Some("17".into())]);
    assert_eq!(w.since, AT);
    assert_eq!(w.until.as_deref(), Some("2026-10-30T20:01:00.000Z"));
    assert_eq!(w.next[0].command, "tool look c1");
    assert!(validate_wait(&serde_json::to_value(w).unwrap()).ok);
}

#[test]
fn wait_for_from_cursor_times_out_and_resumes_from_latest_cursor() {
    let seen = RefCell::new(Vec::new());
    let now = Cell::new(AT_MS);
    let reads = RefCell::new(VecDeque::from([
        WaitRead {
            cursor: Some("18".into()),
            ..WaitRead::default()
        },
        WaitRead {
            cursor: None,
            ..WaitRead::default()
        },
        WaitRead {
            cursor: Some("19".into()),
            ..WaitRead::default()
        },
        WaitRead {
            cursor: Some("20".into()),
            ..WaitRead::default()
        },
    ]));
    let w = futures_free::block_on(wait_for(options(
        |cursor: Option<String>| {
            seen.borrow_mut().push(cursor);
            ready(Ok::<_, Infallible>(reads.borrow_mut().pop_front().unwrap()))
        },
        |milliseconds: u64| {
            now.set(now.get() + milliseconds as i64);
            ready(())
        },
        || now.get(),
        any_event,
        again,
        no_next,
        2_500,
        Some("17".into()),
    )))
    .unwrap();
    assert_eq!(w.state, WaitState::TimedOut);
    assert_eq!(w.resume, Some(again(Some("19"))));
    assert_eq!(w.cursor.as_deref(), Some("19"));
    assert_eq!(
        seen.into_inner(),
        vec![Some("17".into()), Some("18".into()), Some("18".into())]
    );
    assert_eq!(w.next, []);
}

#[test]
fn wait_does_not_accept_late_results_or_advance_the_cursor() {
    for initial_cursor in [None, Some("17".to_string())] {
        let now = Cell::new(AT_MS);
        let w = futures_free::block_on(wait_for(options(
            |_: Option<String>| {
                now.set(AT_MS + 1_000);
                ready(Ok::<_, Infallible>(WaitRead {
                    events: vec![reply()],
                    cursor: Some("18".into()),
                    ..WaitRead::default()
                }))
            },
            |_: u64| ready(()),
            || now.get(),
            any_event,
            again,
            no_next,
            1_000,
            initial_cursor.clone(),
        )))
        .unwrap();
        assert_eq!(w.state, WaitState::TimedOut);
        assert!(w.events.is_empty());
        assert_eq!(w.cursor, initial_cursor);
        assert_eq!(w.resume, Some(again(initial_cursor.as_deref())));
    }
}

#[test]
fn zero_timeout_does_not_start_a_read() {
    let reads = Cell::new(0);
    let w = futures_free::block_on(wait_for(options(
        |_: Option<String>| {
            reads.set(reads.get() + 1);
            ready(Ok::<_, Infallible>(WaitRead::default()))
        },
        |_: u64| ready(()),
        || AT_MS,
        any_event,
        again,
        no_next,
        0,
        None,
    )))
    .unwrap();
    assert_eq!(w.state, WaitState::TimedOut);
    assert_eq!(reads.get(), 0);
}

#[test]
fn wait_for_reports_gone_and_cooperatively_stops_on_cancellation() {
    let now = Cell::new(AT_MS);
    let gone = futures_free::block_on(wait_for(options(
        |_: Option<String>| {
            ready(Ok::<_, Infallible>(WaitRead {
                gone: Some("the chat was deleted".into()),
                cursor: Some("1".into()),
                ..WaitRead::default()
            }))
        },
        |_: u64| ready(()),
        || now.get(),
        any_event,
        again,
        conversations_next,
        10,
        Some("1".into()),
    )))
    .unwrap();
    assert_eq!(gone.state, WaitState::Gone);
    assert_eq!(gone.reason.as_deref(), Some("the chat was deleted"));
    assert_eq!(gone.next[0].command, "tool conversations");

    let token = CancellationToken::new();
    token.cancel();
    let read_count = Cell::new(0);
    let mut stopped_options = options(
        |_: Option<String>| {
            read_count.set(read_count.get() + 1);
            ready(Ok::<_, Infallible>(WaitRead::default()))
        },
        |_: u64| ready(()),
        || now.get(),
        any_event,
        again,
        no_next,
        60_000,
        Some("1".into()),
    );
    stopped_options.cancellation = Some(token);
    let stopped = futures_free::block_on(wait_for(stopped_options)).unwrap();
    assert_eq!(stopped.state, WaitState::Gone);
    assert_eq!(stopped.reason.as_deref(), Some("stopped"));
    assert_eq!(read_count.get(), 0);
}

#[test]
fn wait_for_propagates_read_errors_without_converting_them_to_a_wait_state() {
    let result = futures_free::block_on(wait_for(options(
        |_: Option<String>| ready(Err::<WaitRead, _>("source failed")),
        |_: u64| ready(()),
        || AT_MS,
        any_event,
        again,
        no_next,
        10,
        Some("1".into()),
    )));
    assert_eq!(result.unwrap_err(), "source failed");
}

mod futures_free {
    use std::{
        future::Future,
        pin::pin,
        task::{Context, Poll, Wake, Waker},
    };

    struct NoopWake;

    impl Wake for NoopWake {
        fn wake(self: std::sync::Arc<Self>) {}
    }

    pub fn block_on<F: Future>(future: F) -> F::Output {
        let waker = Waker::from(std::sync::Arc::new(NoopWake));
        let mut context = Context::from_waker(&waker);
        let mut future = pin!(future);
        loop {
            match future.as_mut().poll(&mut context) {
                Poll::Ready(value) => return value,
                Poll::Pending => std::thread::yield_now(),
            }
        }
    }
}
