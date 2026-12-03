use std::future::Future;
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{AxRef, ExitCodeError, ExitTable, NextStep};

pub const WAIT_VERSION: &str = "wait/1";
pub const WAIT_STATES: [&str; 4] = ["satisfied", "waiting", "timed-out", "gone"];

#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum WaitState {
    Satisfied,
    Waiting,
    TimedOut,
    Gone,
}

impl WaitState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Satisfied => "satisfied",
            Self::Waiting => "waiting",
            Self::TimedOut => "timed-out",
            Self::Gone => "gone",
        }
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AxEvent {
    pub cursor: String,
    #[serde(rename = "type")]
    pub event_type: String,
    pub at: String,
    pub by: String,
    pub target: Option<AxRef>,
    pub summary: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub data: Option<serde_json::Map<String, Value>>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Fresh {
    pub state: String,
    pub as_of: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Wait {
    pub ax: String,
    #[serde(rename = "for")]
    pub for_: String,
    pub target: Option<AxRef>,
    pub state: WaitState,
    pub since: String,
    pub until: Option<String>,
    pub cursor: Option<String>,
    pub events: Vec<AxEvent>,
    pub fresh: Option<Fresh>,
    pub resume: Option<NextStep>,
    pub reason: Option<String>,
    pub callback: Option<String>,
    pub next: Vec<NextStep>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct WaitFields {
    pub for_: String,
    pub state: WaitState,
    pub since: String,
    pub target: Option<AxRef>,
    pub until: Option<String>,
    pub cursor: Option<String>,
    pub events: Vec<AxEvent>,
    pub fresh: Option<Fresh>,
    pub resume: Option<NextStep>,
    pub reason: Option<String>,
    pub callback: Option<String>,
    pub next: Vec<NextStep>,
}

impl WaitFields {
    pub fn new(for_: impl Into<String>, state: WaitState, since: impl Into<String>) -> Self {
        Self {
            for_: for_.into(),
            state,
            since: since.into(),
            ..Self::default()
        }
    }
}

impl Default for WaitState {
    fn default() -> Self {
        Self::Gone
    }
}

pub fn wait(fields: WaitFields) -> Wait {
    Wait {
        ax: WAIT_VERSION.into(),
        for_: fields.for_,
        target: fields.target,
        state: fields.state,
        since: fields.since,
        until: fields.until,
        cursor: fields.cursor,
        events: fields.events,
        fresh: fields.fresh,
        resume: fields.resume,
        reason: fields.reason,
        callback: fields.callback,
        next: fields.next,
    }
}

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub struct WaitValidation {
    pub ok: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

pub fn is_wait(value: &Value) -> bool {
    value.get("ax").and_then(Value::as_str) == Some(WAIT_VERSION)
        && value
            .get("state")
            .and_then(Value::as_str)
            .is_some_and(|state| WAIT_STATES.contains(&state))
}

pub fn validate_wait(value: &Value) -> WaitValidation {
    let mut result = WaitValidation::default();
    if !is_wait(value) {
        result.errors.push(format!(
            "not a {WAIT_VERSION} envelope: ax must be \"{WAIT_VERSION}\" and state one of {}",
            WAIT_STATES.join(", ")
        ));
        return result;
    }

    let state = value["state"].as_str().expect("wait state checked");
    if !is_text(value.get("for").and_then(Value::as_str).unwrap_or("")) {
        result
            .errors
            .push("for is empty: say what is awaited".into());
    }
    if !is_text(value.get("since").and_then(Value::as_str).unwrap_or("")) {
        result.errors.push("since is empty".into());
    }
    match value.get("events").and_then(Value::as_array) {
        None => result.errors.push("events is a list".into()),
        Some(events) if state == "satisfied" && events.is_empty() => result
            .errors
            .push("satisfied, but no event says what happened".into()),
        Some(_) => {}
    }
    let resume = value.get("resume").unwrap_or(&Value::Null);
    if matches!(state, "waiting" | "timed-out") && !is_step(resume) {
        result.errors.push(format!(
            "{state} needs resume: the exact command that waits again from the cursor"
        ));
    } else if !resume.is_null() && !is_step(resume) {
        result
            .errors
            .push("resume needs a command and a why".into());
    }
    if state != "gone" && value.get("cursor").is_none_or(Value::is_null) {
        result
            .warnings
            .push("no cursor: a resumed wait may miss or repeat events".into());
    }
    if value.get("fresh").is_none_or(Value::is_null) {
        result
            .warnings
            .push("no freshness: nothing seen is not the same as nothing happened".into());
    }
    if !value
        .get("next")
        .and_then(Value::as_array)
        .is_some_and(|steps| steps.iter().all(is_step))
    {
        result
            .errors
            .push("every next step needs a command and a why".into());
    }
    result.ok = result.errors.is_empty();
    result
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WaitExits {
    pub satisfied: &'static str,
    pub waiting: &'static str,
    pub timed_out: &'static str,
    pub gone: &'static str,
}

pub const DEFAULT_WAIT_EXITS: WaitExits = WaitExits {
    satisfied: "ok",
    waiting: "ok",
    timed_out: "error",
    gone: "error",
};

impl Default for WaitExits {
    fn default() -> Self {
        DEFAULT_WAIT_EXITS
    }
}

impl WaitExits {
    pub fn name(self, state: WaitState) -> &'static str {
        match state {
            WaitState::Satisfied => &self.satisfied,
            WaitState::Waiting => &self.waiting,
            WaitState::TimedOut => &self.timed_out,
            WaitState::Gone => &self.gone,
        }
    }
}

pub fn wait_exit(
    value: &Wait,
    exits: &ExitTable,
    names: Option<&WaitExits>,
) -> Result<i32, ExitCodeError> {
    exits.code(names.copied().unwrap_or_default().name(value.state))
}

pub fn wait_text(value: &Wait) -> String {
    let head = match value.state {
        WaitState::Satisfied => format!("Happened: {}.", value.for_),
        WaitState::Waiting => format!("Waiting for {}.", value.for_),
        WaitState::TimedOut => format!(
            "Nothing yet: {}, waited until {}.",
            value.for_,
            value.until.as_deref().unwrap_or("the limit")
        ),
        WaitState::Gone => format!(
            "It can't happen any more: {}{}.",
            value.for_,
            value
                .reason
                .as_deref()
                .filter(|reason| !reason.is_empty())
                .map(|reason| format!(": {}", reason.trim_end_matches(['.', ' ', '\n', '\t'])))
                .unwrap_or_default()
        ),
    };
    let mut lines = vec![head];
    lines.extend(
        value
            .events
            .iter()
            .map(|event| format!("{} {}: {}", event.at, event.by, event.summary)),
    );
    if let Some(fresh) = &value.fresh
        && fresh.state != "live"
    {
        lines.push(format!(
            "Freshness: {}{}.",
            fresh.state,
            fresh
                .as_of
                .as_deref()
                .map(|as_of| format!(" as of {as_of}"))
                .unwrap_or_default()
        ));
    }
    if let Some(resume) = &value.resume {
        lines.push(format!("Resume: {}  ({})", resume.command, resume.why));
    }
    lines.extend(
        value
            .next
            .iter()
            .map(|step| format!("Next: {}  ({})", step.command, step.why)),
    );
    lines.join("\n")
}

pub fn parse_duration(text: &str) -> Option<u64> {
    let text = text.trim();
    if text.is_empty() {
        return None;
    }
    let split = text
        .find(|character: char| !character.is_ascii_digit() && character != '.')
        .unwrap_or(text.len());
    let number = &text[..split];
    let unit = &text[split..];
    let mut pieces = number.split('.');
    let whole = pieces.next()?;
    let fraction = pieces.next();
    if whole.is_empty()
        || !whole.bytes().all(|byte| byte.is_ascii_digit())
        || fraction
            .is_some_and(|digits| digits.is_empty() || !digits.bytes().all(|b| b.is_ascii_digit()))
        || pieces.next().is_some()
    {
        return None;
    }
    let multiplier = match unit {
        "" | "s" => 1_000.0,
        "ms" => 1.0,
        "m" => 60_000.0,
        "h" => 3_600_000.0,
        _ => return None,
    };
    let milliseconds = number.parse::<f64>().ok()? * multiplier;
    if !milliseconds.is_finite() || milliseconds < 0.0 || milliseconds > u64::MAX as f64 {
        return None;
    }
    Some(milliseconds.round() as u64)
}

pub fn format_duration(milliseconds: u64) -> String {
    for (unit, size) in [("h", 3_600_000), ("m", 60_000), ("s", 1_000)] {
        if milliseconds >= size && milliseconds % size == 0 {
            return format!("{}{unit}", milliseconds / size);
        }
    }
    format!("{milliseconds}ms")
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct WaitFlag {
    pub name: &'static str,
    pub placeholder: &'static str,
    pub description: &'static str,
}

pub const WAIT_FLAGS: [WaitFlag; 2] = [
    WaitFlag {
        name: "timeout",
        placeholder: "<duration>",
        description: "How long to wait, such as \"90s\" or \"5m\"; then it exits with a resume command.",
    },
    WaitFlag {
        name: "cursor",
        placeholder: "<cursor>",
        description: "Resume from this cursor; without it, only what happens from now counts.",
    },
];

#[derive(Clone, Debug, Default)]
pub struct WaitRead {
    pub events: Vec<AxEvent>,
    pub cursor: Option<String>,
    pub fresh: Option<Fresh>,
    pub gone: Option<String>,
}

#[derive(Clone, Debug, Default)]
pub struct CancellationToken(Arc<AtomicBool>);

impl CancellationToken {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn cancel(&self) {
        self.0.store(true, Ordering::Release);
    }

    pub fn is_cancelled(&self) -> bool {
        self.0.load(Ordering::Acquire)
    }
}

pub struct WaitForOptions<R, S, N, M, Re, Nx> {
    pub for_: String,
    pub target: Option<AxRef>,
    pub cursor: Option<String>,
    pub timeout_ms: i64,
    pub interval_ms: u64,
    pub callback: Option<String>,
    pub cancellation: Option<CancellationToken>,
    pub read: R,
    pub sleep: S,
    pub now: N,
    pub matches: M,
    pub resume: Re,
    pub next: Nx,
}

/// The caller's read and sleep futures must complete promptly; this function
/// cannot interrupt a pending future. Reads completed at or after the deadline
/// are ignored and the last previously accepted cursor is retained.
pub async fn wait_for<R, RFut, E, S, SFut, N, M, Re, Nx>(
    mut options: WaitForOptions<R, S, N, M, Re, Nx>,
) -> Result<Wait, E>
where
    R: FnMut(Option<String>) -> RFut,
    RFut: Future<Output = Result<WaitRead, E>>,
    S: FnMut(u64) -> SFut,
    SFut: Future<Output = ()>,
    N: FnMut() -> i64,
    M: FnMut(&AxEvent) -> bool,
    Re: FnMut(Option<&str>) -> NextStep,
    Nx: FnMut(&[AxEvent]) -> Vec<NextStep>,
{
    let started = (options.now)();
    let deadline = started.saturating_add(options.timeout_ms.max(0));
    let since = iso_timestamp(started);
    let until = iso_timestamp(deadline);
    let base = WaitFields {
        for_: options.for_.clone(),
        target: options.target.clone(),
        since,
        until: Some(until),
        callback: options.callback.clone(),
        ..WaitFields::default()
    };
    let stopped = |cursor: Option<String>, fresh: Option<Fresh>| {
        let mut fields = base.clone();
        fields.state = WaitState::Gone;
        fields.cursor = cursor;
        fields.fresh = fresh;
        fields.reason = Some("stopped".into());
        wait(fields)
    };
    let cancelled = || {
        options
            .cancellation
            .as_ref()
            .is_some_and(CancellationToken::is_cancelled)
    };
    let mut cursor = options.cursor.take();
    let mut fresh = None;
    macro_rules! timed_out {
        () => {{
            let mut fields = base.clone();
            fields.state = WaitState::TimedOut;
            fields.cursor = cursor.clone();
            fields.fresh = fresh.clone();
            fields.resume = Some((options.resume)(cursor.as_deref()));
            return Ok(wait(fields));
        }};
    }
    if cancelled() {
        return Ok(stopped(cursor, fresh));
    }
    if (options.now)() >= deadline {
        timed_out!();
    }
    if cursor.is_none() {
        let first = (options.read)(None).await;
        if cancelled() {
            return Ok(stopped(cursor, fresh));
        }
        if (options.now)() >= deadline {
            timed_out!();
        }
        let first = first?;
        fresh = first.fresh;
        cursor = first.cursor;
        if let Some(reason) = first.gone {
            let mut fields = base.clone();
            fields.state = WaitState::Gone;
            fields.cursor = cursor;
            fields.fresh = fresh;
            fields.reason = Some(reason);
            fields.next = (options.next)(&[]);
            return Ok(wait(fields));
        }
    }

    loop {
        if cancelled() {
            return Ok(stopped(cursor, fresh));
        }
        if (options.now)() >= deadline {
            timed_out!();
        }
        let read = (options.read)(cursor.clone()).await;
        if cancelled() {
            return Ok(stopped(cursor, fresh));
        }
        if (options.now)() >= deadline {
            timed_out!();
        }
        let read = read?;
        cursor = read.cursor.or(cursor);
        fresh = read.fresh.or(fresh);
        if let Some(reason) = read.gone {
            let mut fields = base.clone();
            fields.state = WaitState::Gone;
            fields.cursor = cursor;
            fields.fresh = fresh;
            fields.reason = Some(reason);
            fields.next = (options.next)(&[]);
            return Ok(wait(fields));
        }
        let events = read
            .events
            .into_iter()
            .filter(|event| (options.matches)(event))
            .collect::<Vec<_>>();
        if !events.is_empty() {
            let mut fields = base.clone();
            fields.state = WaitState::Satisfied;
            fields.cursor = cursor;
            fields.fresh = fresh;
            fields.events = events;
            fields.next = (options.next)(&fields.events);
            return Ok(wait(fields));
        }
        let remaining = deadline.saturating_sub((options.now)());
        if remaining <= 0 {
            timed_out!();
        }
        (options.sleep)(options.interval_ms.max(1).min(remaining as u64)).await;
        if cancelled() {
            return Ok(stopped(cursor, fresh));
        }
    }
}

fn is_text(value: &str) -> bool {
    !value.trim().is_empty()
}

fn is_step(value: &Value) -> bool {
    value.as_object().is_some_and(|step| {
        step.get("command")
            .and_then(Value::as_str)
            .is_some_and(is_text)
            && step.get("why").and_then(Value::as_str).is_some_and(is_text)
    })
}

fn iso_timestamp(milliseconds: i64) -> String {
    let seconds = milliseconds.div_euclid(1_000);
    let millis = milliseconds.rem_euclid(1_000);
    let days = seconds.div_euclid(86_400);
    let day_seconds = seconds.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    let hour = day_seconds / 3_600;
    let minute = day_seconds % 3_600 / 60;
    let second = day_seconds % 60;
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{millis:03}Z")
}

fn civil_from_days(days_since_epoch: i64) -> (i64, i64, i64) {
    let shifted = days_since_epoch + 719_468;
    let era = if shifted >= 0 {
        shifted
    } else {
        shifted - 146_096
    } / 146_097;
    let day_of_era = shifted - era * 146_097;
    let year_of_era =
        (day_of_era - day_of_era / 1_460 + day_of_era / 36_524 - day_of_era / 146_096) / 365;
    let mut year = year_of_era + era * 400;
    let day_of_year = day_of_era - (365 * year_of_era + year_of_era / 4 - year_of_era / 100);
    let month_prime = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * month_prime + 2) / 5 + 1;
    let month = month_prime + if month_prime < 10 { 3 } else { -9 };
    year += i64::from(month <= 2);
    (year, month, day)
}
