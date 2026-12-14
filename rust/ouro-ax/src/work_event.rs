use std::collections::HashMap;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::{AxRef, Effect, Outcome, OutcomeState};

pub const WORK_EVENT_VERSION: &str = "work-event/1";
pub const WORK_KINDS: [&str; 6] = ["action", "handoff", "wait", "attention", "return", "done"];
/// How a person's press arrived, in the order and spelling of core's action model
/// (`PRESS_ORIGINS` in `src/actions.mts`). An origin is a hint, not proof that a
/// person acted: a program can send keystrokes or drive an accessibility API.
pub const PRESS_ORIGINS: [&str; 3] = ["pointer", "keyboard", "assistive-technology"];

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum WorkKind {
    Action,
    Handoff,
    Wait,
    Attention,
    Return,
    Done,
}

impl WorkKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Action => "action",
            Self::Handoff => "handoff",
            Self::Wait => "wait",
            Self::Attention => "attention",
            Self::Return => "return",
            Self::Done => "done",
        }
    }
}

/// How a person's press arrived: a pointer, the keyboard or assistive technology.
/// Only a person's event has one; an agent's call never does.
#[derive(Clone, Copy, Debug, Deserialize, Eq, Hash, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum PressOrigin {
    Pointer,
    Keyboard,
    AssistiveTechnology,
}

impl PressOrigin {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Pointer => "pointer",
            Self::Keyboard => "keyboard",
            Self::AssistiveTechnology => "assistive-technology",
        }
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkEvent {
    pub ax: String,
    pub id: String,
    pub at: String,
    pub kind: WorkKind,
    pub actor: String,
    pub on_behalf_of: Option<String>,
    pub target: Option<AxRef>,
    pub why: Option<String>,
    pub effect: Effect,
    pub receipt: Option<String>,
    pub correlation: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub verb: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub detail: Option<Map<String, Value>>,
    /// How the person's press that started this work arrived. Left out for an
    /// agent's event, and for a person's work that no press started.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub origin: Option<PressOrigin>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub enum WorkActor {
    Agent { name: Option<String> },
    Person,
}

#[derive(Clone, Debug, PartialEq)]
pub struct WorkEventProblem {
    pub problem: String,
    pub fix: String,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct WorkEventContext {
    pub id: String,
    pub actor: String,
    pub on_behalf_of: Option<String>,
    pub correlation: Option<String>,
    pub at: Option<String>,
    /// How the person's press arrived, when a press started the work.
    pub origin: Option<PressOrigin>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkFold {
    pub target: Option<AxRef>,
    pub agents: Vec<String>,
    pub actions: usize,
    pub handoffs: usize,
    pub open_handoff: bool,
    pub returns: usize,
    pub attention: usize,
    pub waits: usize,
    pub waited_ms: Option<i64>,
    pub waiting_since: Option<String>,
    pub done: bool,
    pub first_at: String,
    pub last_at: String,
}

#[derive(Clone, Debug, Default)]
struct FoldState {
    value: WorkFold,
    open_waits: HashMap<String, i64>,
}

pub fn actor_of(actor: &str) -> Option<WorkActor> {
    if actor == "person" {
        return Some(WorkActor::Person);
    }
    if actor == "agent" {
        return Some(WorkActor::Agent { name: None });
    }
    let name = actor.strip_prefix("agent:")?;
    if !name.is_empty()
        && name.len() <= 64
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
    {
        Some(WorkActor::Agent {
            name: Some(name.into()),
        })
    } else {
        None
    }
}

pub fn check_work_event(value: &Value) -> Result<WorkEvent, WorkEventProblem> {
    let no = |problem: String, fix: String| WorkEventProblem { problem, fix };
    let Some(event) = value.as_object() else {
        return Err(no(
            "a work event is an object".into(),
            format!(
                "{{ ax: \"{WORK_EVENT_VERSION}\", id, at, kind, actor, onBehalfOf, target, why, effect, receipt, correlation }}"
            ),
        ));
    };
    if event.get("ax") != Some(&json!(WORK_EVENT_VERSION)) {
        return Err(no(
            format!("ax is {}", value_label(event.get("ax"))),
            format!("ax: \"{WORK_EVENT_VERSION}\""),
        ));
    }
    if !event
        .get("id")
        .and_then(Value::as_str)
        .is_some_and(|id| !id.is_empty())
    {
        return Err(no(
            "id is missing".into(),
            "id: \"<the source row's id, as a string>\"".into(),
        ));
    }
    if !event
        .get("at")
        .and_then(Value::as_str)
        .is_some_and(|at| parse_timestamp(at).is_some())
    {
        return Err(no(
            format!("at is {}", value_label(event.get("at"))),
            "at: \"<an ISO 8601 time>\"".into(),
        ));
    }
    if !event
        .get("kind")
        .and_then(Value::as_str)
        .is_some_and(|kind| WORK_KINDS.contains(&kind))
    {
        return Err(no(
            format!("kind is {}", value_label(event.get("kind"))),
            format!("kind: one of {}", WORK_KINDS.join(", ")),
        ));
    }
    let actor = event.get("actor").and_then(Value::as_str);
    let Some(who) = actor.and_then(actor_of) else {
        return Err(no(
            format!("actor is {}", value_label(event.get("actor"))),
            "actor: \"agent:<name>\", \"agent\" or \"person\"".into(),
        ));
    };
    match who {
        WorkActor::Agent { .. }
            if !event
                .get("onBehalfOf")
                .and_then(Value::as_str)
                .is_some_and(|person| !person.is_empty()) =>
        {
            return Err(no(
                "an agent's event names no person".into(),
                "onBehalfOf: \"<the person the agent acts for>\"".into(),
            ));
        }
        WorkActor::Person if event.get("onBehalfOf") != Some(&Value::Null) => {
            return Err(no(
                "the person acts on their own behalf".into(),
                "onBehalfOf: null".into(),
            ));
        }
        _ => {}
    }
    if !event
        .get("target")
        .is_some_and(|target| target.is_null() || is_ax_ref(target))
    {
        return Err(no(
            "target is not { kind, id } or null".into(),
            "target: { kind: \"conversation\", id: \"<id>\" }".into(),
        ));
    }
    for (field, fix) in [
        ("why", "why: \"<the stated reason>\" or null"),
        ("receipt", "receipt: \"<the action's receipt id>\" or null"),
        (
            "correlation",
            "correlation: \"<the id that ties this work together>\" or null",
        ),
    ] {
        if !event
            .get(field)
            .is_some_and(|value| value.is_null() || value.is_string())
        {
            return Err(no(format!("{field} is not text or null"), fix.into()));
        }
    }
    if !matches!(
        event.get("effect").and_then(Value::as_str),
        Some("private" | "others")
    ) {
        return Err(no(
            format!("effect is {}", value_label(event.get("effect"))),
            "effect: \"private\" or \"others\"".into(),
        ));
    }
    match event.get("origin") {
        None | Some(Value::Null) => {}
        Some(origin)
            if !origin
                .as_str()
                .is_some_and(|origin| PRESS_ORIGINS.contains(&origin)) =>
        {
            return Err(no(
                format!("origin is {origin}"),
                format!("origin: one of {}, or left out", PRESS_ORIGINS.join(", ")),
            ));
        }
        Some(_) if who != WorkActor::Person => {
            return Err(no(
                "an agent's event has an origin, and only a person's press has one".into(),
                "leave origin out of an agent's event".into(),
            ));
        }
        Some(_) => {}
    }
    if event.get("kind").and_then(Value::as_str) == Some("wait")
        && !event
            .get("detail")
            .and_then(Value::as_object)
            .and_then(|detail| detail.get("phase"))
            .and_then(Value::as_str)
            .is_some_and(|phase| matches!(phase, "start" | "end"))
    {
        return Err(no(
            "a wait has no phase".into(),
            "detail: { phase: \"start\" } or { phase: \"end\" }".into(),
        ));
    }
    serde_json::from_value(value.clone()).map_err(|_| {
        no(
            "a work event has an invalid optional field".into(),
            "remove invalid optional fields or give them their declared type".into(),
        )
    })
}

pub fn work_event_of(outcome: &Outcome, who: WorkEventContext) -> Option<WorkEvent> {
    if matches!(outcome.state, OutcomeState::Planned | OutcomeState::Refused) {
        return None;
    }
    let at = who
        .at
        .or_else(|| outcome.receipt.as_ref().map(|receipt| receipt.at.clone()))
        .unwrap_or_else(current_timestamp);
    let mut detail = Map::new();
    detail.insert("state".into(), json!(outcome.state.as_str()));
    Some(WorkEvent {
        ax: WORK_EVENT_VERSION.into(),
        id: who.id,
        at,
        kind: if outcome.state == OutcomeState::NeedsHuman {
            WorkKind::Handoff
        } else {
            WorkKind::Action
        },
        actor: who.actor,
        on_behalf_of: who.on_behalf_of,
        target: outcome.target.clone(),
        why: outcome
            .receipt
            .as_ref()
            .and_then(|receipt| receipt.why.clone()),
        effect: outcome.effect,
        receipt: outcome.receipt.as_ref().map(|receipt| receipt.id.clone()),
        correlation: who.correlation,
        verb: Some(outcome.action.clone()),
        detail: Some(detail),
        origin: who.origin,
    })
}

pub fn fold_work(events: &[WorkEvent]) -> Vec<WorkFold> {
    let mut sorted = events.iter().collect::<Vec<_>>();
    sorted.sort_by_key(|event| parse_timestamp(&event.at).unwrap_or_default());
    let mut folds = Vec::<FoldState>::new();
    let mut by_target = HashMap::<Option<(String, String)>, usize>::new();
    for event in sorted {
        let key = event
            .target
            .as_ref()
            .map(|target| (target.kind.clone(), target.id.clone()));
        let index = *by_target.entry(key).or_insert_with(|| {
            folds.push(FoldState {
                value: WorkFold {
                    target: event.target.clone(),
                    first_at: event.at.clone(),
                    last_at: event.at.clone(),
                    ..WorkFold::default()
                },
                ..FoldState::default()
            });
            folds.len() - 1
        });
        let fold = &mut folds[index];
        fold.value.last_at.clone_from(&event.at);
        if event.actor != "person" && !fold.value.agents.contains(&event.actor) {
            fold.value.agents.push(event.actor.clone());
        }
        match event.kind {
            WorkKind::Action => fold.value.actions += 1,
            WorkKind::Handoff => {
                fold.value.handoffs += 1;
                fold.value.open_handoff = true;
                fold.value.done = false;
            }
            WorkKind::Return => {
                fold.value.returns += 1;
                fold.value.open_handoff = false;
            }
            WorkKind::Done => {
                fold.value.done = true;
                fold.value.open_handoff = false;
            }
            WorkKind::Attention => fold.value.attention += 1,
            WorkKind::Wait => {
                let phase = event
                    .detail
                    .as_ref()
                    .and_then(|detail| detail.get("phase"))
                    .and_then(Value::as_str);
                let at = parse_timestamp(&event.at).unwrap_or_default();
                if phase == Some("start") {
                    fold.value.waits += 1;
                    fold.open_waits.insert(event.actor.clone(), at);
                } else if let Some(since) = fold.open_waits.remove(&event.actor) {
                    fold.value.waited_ms = Some(
                        fold.value.waited_ms.unwrap_or_default() + at.saturating_sub(since).max(0),
                    );
                }
            }
        }
    }
    folds
        .into_iter()
        .map(|mut fold| {
            if let Some(since) = fold.open_waits.values().min() {
                fold.value.waiting_since = Some(format_timestamp(*since));
            }
            fold.value
        })
        .collect()
}

fn is_ax_ref(value: &Value) -> bool {
    value.as_object().is_some_and(|reference| {
        reference.get("kind").and_then(Value::as_str).is_some()
            && reference.get("id").and_then(Value::as_str).is_some()
            && reference.get("also").is_none_or(|also| {
                also.as_array()
                    .is_some_and(|items| items.iter().all(is_ax_ref))
            })
    })
}

fn value_label(value: Option<&Value>) -> String {
    value
        .map(Value::to_string)
        .unwrap_or_else(|| "undefined".into())
}

fn current_timestamp() -> String {
    let milliseconds = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(i64::MAX as u128) as i64;
    format_timestamp(milliseconds)
}

fn parse_timestamp(value: &str) -> Option<i64> {
    let (date, time) = value.split_once('T').or_else(|| value.split_once('t'))?;
    let mut date = date.split('-');
    let year = date.next()?.parse::<i64>().ok()?;
    let month = date.next()?.parse::<i64>().ok()?;
    let day = date.next()?.parse::<i64>().ok()?;
    if date.next().is_some() || !(1..=12).contains(&month) {
        return None;
    }
    let days_in_month = match month {
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        4 | 6 | 9 | 11 => 30,
        _ => 31,
    };
    if !(1..=days_in_month).contains(&day) {
        return None;
    }
    let (clock, offset) = split_timezone(time)?;
    let mut clock = clock.split(':');
    let hour = clock.next()?.parse::<i64>().ok()?;
    let minute = clock.next()?.parse::<i64>().ok()?;
    let seconds = clock.next()?;
    if clock.next().is_some() || !(0..=23).contains(&hour) || !(0..=59).contains(&minute) {
        return None;
    }
    let (whole_seconds, fraction) = seconds
        .split_once('.')
        .or_else(|| seconds.split_once(','))
        .unwrap_or((seconds, ""));
    let second = whole_seconds.parse::<i64>().ok()?;
    if !(0..=59).contains(&second) || !fraction.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    let millis = if fraction.is_empty() {
        0
    } else {
        format!("{fraction:0<3}")[..3].parse::<i64>().ok()?
    };
    let local_seconds = days_from_civil(year, month, day)?
        .checked_mul(86_400)?
        .checked_add(hour * 3_600 + minute * 60 + second)?;
    local_seconds
        .checked_sub(offset)?
        .checked_mul(1_000)?
        .checked_add(millis)
}

fn split_timezone(value: &str) -> Option<(&str, i64)> {
    if let Some(clock) = value.strip_suffix('Z').or_else(|| value.strip_suffix('z')) {
        return Some((clock, 0));
    }
    if let Some((index, sign)) = value
        .char_indices()
        .rev()
        .find(|(index, sign)| *index > 0 && (*sign == '+' || *sign == '-'))
    {
        let (clock, zone) = value.split_at(index);
        let mut zone = zone[1..].split(':');
        let hour = zone.next()?.parse::<i64>().ok()?;
        let minute = zone.next()?.parse::<i64>().ok()?;
        if zone.next().is_some() || hour > 23 || minute > 59 {
            return None;
        }
        let seconds = (hour * 60 + minute) * 60;
        return Some((clock, if sign == '+' { seconds } else { -seconds }));
    }
    None
}

fn days_from_civil(year: i64, month: i64, day: i64) -> Option<i64> {
    let year = year.checked_sub(i64::from(month <= 2))?;
    let era = year.div_euclid(400);
    let year_of_era = year.checked_sub(era.checked_mul(400)?)?;
    let month_prime = month + if month > 2 { -3 } else { 9 };
    let day_of_year = (153 * month_prime + 2) / 5 + day - 1;
    let day_of_era = year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year;
    era.checked_mul(146_097)?
        .checked_add(day_of_era)?
        .checked_sub(719_468)
}

fn format_timestamp(milliseconds: i64) -> String {
    let seconds = milliseconds.div_euclid(1_000);
    let millis = milliseconds.rem_euclid(1_000);
    let days = seconds.div_euclid(86_400);
    let day_seconds = seconds.rem_euclid(86_400);
    let (year, month, day) = civil_from_days(days);
    format!(
        "{year:04}-{:02}-{:02}T{:02}:{:02}:{:02}.{millis:03}Z",
        month,
        day,
        day_seconds / 3_600,
        day_seconds % 3_600 / 60,
        day_seconds % 60
    )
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
