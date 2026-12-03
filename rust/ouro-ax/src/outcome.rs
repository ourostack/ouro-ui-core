use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::catalog::Effect;
use crate::exit_codes::ExitTable;
use crate::problem::{AxErrorBody, AxErrorShape, error_line, error_message};

pub const OUTCOME_VERSION: &str = "outcome/1";
pub const OUTCOME_STATES: [&str; 7] = [
    "done",
    "queued",
    "planned",
    "needs-human",
    "uncertain",
    "refused",
    "failed",
];
pub const AGENT_KINDS: [&str; 2] = ["as-person", "own-identity"];

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum OutcomeState {
    Done,
    Queued,
    Planned,
    NeedsHuman,
    Uncertain,
    Refused,
    Failed,
}

impl OutcomeState {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Done => "done",
            Self::Queued => "queued",
            Self::Planned => "planned",
            Self::NeedsHuman => "needs-human",
            Self::Uncertain => "uncertain",
            Self::Refused => "refused",
            Self::Failed => "failed",
        }
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AxRef {
    pub kind: String,
    pub id: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub also: Option<Vec<AxRef>>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Audience {
    pub only: bool,
    pub who: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Postcondition {
    pub checked: bool,
    pub holds: Option<bool>,
    pub how: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Receipt {
    pub id: String,
    pub at: String,
    pub by: String,
    pub why: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub kind: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NextStep {
    pub command: String,
    pub why: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source_checkout: Option<bool>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OutcomeHuman {
    pub reason: String,
    pub resume: NextStep,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub precise_failure: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    pub ax: String,
    pub action: String,
    pub effect: Effect,
    pub audience: Audience,
    pub target: Option<AxRef>,
    pub state: OutcomeState,
    pub summary: String,
    pub postcondition: Postcondition,
    pub receipt: Option<Receipt>,
    pub next: Vec<NextStep>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub error: Option<AxErrorBody>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub human: Option<OutcomeHuman>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct OutcomeDraft {
    pub action: String,
    pub state: OutcomeState,
    pub summary: String,
    pub effect: Option<Effect>,
    pub audience: Option<Audience>,
    pub target: Option<Option<AxRef>>,
    pub postcondition: Option<Postcondition>,
    pub receipt: Option<Option<Receipt>>,
    pub next: Option<Vec<NextStep>>,
    pub error: Option<AxErrorShape>,
    pub human: Option<OutcomeHuman>,
}

#[derive(Clone, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub struct OutcomeValidation {
    pub ok: bool,
    pub errors: Vec<String>,
    pub warnings: Vec<String>,
}

pub const DEFAULT_OUTCOME_EXITS: [(&str, &str); 7] = [
    ("done", "ok"),
    ("queued", "ok"),
    ("planned", "ok"),
    ("needs-human", "ok"),
    ("uncertain", "error"),
    ("refused", "usage"),
    ("failed", "error"),
];

pub fn next_step(command: impl Into<String>, why: impl Into<String>) -> NextStep {
    NextStep {
        command: command.into(),
        why: why.into(),
        source_checkout: None,
    }
}

pub fn outcome(draft: OutcomeDraft) -> Outcome {
    let error = draft.error.map(|shape| AxErrorBody {
        message: error_message(&shape),
        shape,
    });
    Outcome {
        ax: OUTCOME_VERSION.into(),
        action: draft.action,
        effect: draft.effect.unwrap_or(Effect::Private),
        audience: draft.audience.unwrap_or(Audience {
            only: true,
            who: "only you".into(),
        }),
        target: draft.target.unwrap_or(None),
        state: draft.state,
        summary: draft.summary,
        postcondition: draft.postcondition.unwrap_or(Postcondition {
            checked: false,
            holds: None,
            how: "not checked".into(),
        }),
        receipt: draft.receipt.unwrap_or(None),
        next: draft.next.unwrap_or_default(),
        error,
        human: draft.human,
    }
}

pub fn is_outcome(value: &Value) -> bool {
    value.get("ax").and_then(Value::as_str) == Some(OUTCOME_VERSION)
        && value
            .get("state")
            .and_then(Value::as_str)
            .is_some_and(|state| OUTCOME_STATES.contains(&state))
}

pub fn is_generic_audience(who: &str) -> bool {
    let normalized = who.trim().to_ascii_lowercase();
    let normalized = normalized.strip_suffix('.').unwrap_or(&normalized);
    [
        "other people",
        "others",
        "people",
        "someone",
        "somebody",
        "anyone",
        "anybody",
        "everyone",
        "everybody",
        "the audience",
        "recipients",
        "user",
        "users",
    ]
    .contains(&normalized)
}

pub fn validate_outcome(value: &Value) -> OutcomeValidation {
    let mut result = OutcomeValidation {
        ok: false,
        errors: Vec::new(),
        warnings: Vec::new(),
    };
    if !is_outcome(value) {
        result.errors.push(format!(
            "not an {OUTCOME_VERSION} envelope: ax must be \"{OUTCOME_VERSION}\" and state one of {}",
            OUTCOME_STATES.join(", ")
        ));
        return result;
    }

    let state = value["state"].as_str().expect("state checked");
    let action = value.get("action").and_then(Value::as_str).unwrap_or("");
    if !is_text(action) {
        result.errors.push("action is empty".into());
    }
    let effect = value.get("effect").and_then(Value::as_str);
    if !matches!(effect, Some("private" | "others")) {
        result
            .errors
            .push("effect is \"private\" or \"others\"".into());
    }

    let audience = value.get("audience").and_then(Value::as_object);
    let audience_valid = audience.is_some_and(|audience| {
        audience.get("only").and_then(Value::as_bool).is_some()
            && audience
                .get("who")
                .and_then(Value::as_str)
                .is_some_and(is_text)
    });
    if !audience_valid {
        result
            .errors
            .push("audience needs only (true or false) and who (words)".into());
    } else {
        let audience = audience.expect("audience validity checked");
        if effect == Some("others") && audience["only"] == true {
            result
                .errors
                .push("an effect other people see cannot have an audience of only you".into());
        } else if effect == Some("others")
            && let Some(who) = audience["who"].as_str()
            && is_generic_audience(who)
        {
            result.warnings.push(format!(
                "audience.who is \"{who}\", which names no one: say who will see it, as the text does (everyone in \"Design sync\", Jo Park)"
            ));
        }
    }

    if value.get("target") != Some(&Value::Null)
        && !value.get("target").is_some_and(is_ax_ref_shape)
    {
        result.errors.push("target is null or { kind, id }".into());
    }
    if !value
        .get("summary")
        .and_then(Value::as_str)
        .is_some_and(is_text)
    {
        result.errors.push("summary is empty".into());
    }

    let postcondition = value.get("postcondition").and_then(Value::as_object);
    let postcondition_valid = postcondition.is_some_and(|postcondition| {
        postcondition
            .get("checked")
            .and_then(Value::as_bool)
            .is_some()
            && (postcondition.get("holds") == Some(&Value::Null)
                || postcondition
                    .get("holds")
                    .and_then(Value::as_bool)
                    .is_some())
            && postcondition
                .get("how")
                .and_then(Value::as_str)
                .is_some_and(is_text)
    });
    if !postcondition_valid {
        result
            .errors
            .push("postcondition needs checked, holds (true, false or null) and how".into());
    }
    let holds = postcondition
        .filter(|_| postcondition_valid)
        .and_then(|postcondition| postcondition["holds"].as_bool());
    if !value
        .get("next")
        .and_then(Value::as_array)
        .is_some_and(|steps| steps.iter().all(is_step))
    {
        result
            .errors
            .push("every next step needs a command and a why".into());
    }

    let receipt_value = value.get("receipt");
    let receipt_valid = receipt_value.is_some_and(|receipt| {
        receipt.is_null()
            || receipt.as_object().is_some_and(|receipt| {
                ["id", "at", "by"].iter().all(|key| {
                    receipt
                        .get(*key)
                        .and_then(Value::as_str)
                        .is_some_and(is_text)
                }) && receipt
                    .get("why")
                    .is_some_and(|why| why.is_null() || why.is_string())
            })
    });
    if !receipt_valid {
        result
            .errors
            .push("receipt needs id, at, by and why (or null)".into());
    } else if let Some(kind) = receipt_value
        .and_then(Value::as_object)
        .and_then(|receipt| receipt.get("kind"))
        && !kind
            .as_str()
            .is_some_and(|kind| AGENT_KINDS.contains(&kind))
    {
        result
            .errors
            .push("receipt.kind is \"as-person\" or \"own-identity\"".into());
    }
    let receipt_value = receipt_value.unwrap_or(&Value::Null);
    let has_receipt = receipt_valid && !receipt_value.is_null();
    let receipt_why = receipt_value
        .as_object()
        .and_then(|receipt| receipt.get("why"))
        .and_then(Value::as_str);
    let has_next = value
        .get("next")
        .and_then(Value::as_array)
        .is_some_and(|steps| !steps.is_empty());

    let error = value.get("error");
    let error_valid = error.is_some_and(|error| {
        error.as_object().is_some_and(|error| {
            error
                .get("code")
                .and_then(Value::as_str)
                .is_some_and(is_text)
                && error
                    .get("message")
                    .and_then(Value::as_str)
                    .is_some_and(is_text)
        })
    });
    if error.is_some() && !error_valid {
        result
            .errors
            .push("error needs a code and a message".into());
    }
    if let Some(error) = error.and_then(Value::as_object)
        && error
            .get("preciseFailure")
            .is_some_and(|reason| !reason.as_str().is_some_and(is_text))
    {
        result
            .errors
            .push("error.preciseFailure needs a reason in words".into());
    }
    if let Some(human) = value.get("human").and_then(Value::as_object)
        && human
            .get("preciseFailure")
            .is_some_and(|reason| !reason.as_str().is_some_and(is_text))
    {
        result
            .errors
            .push("human.preciseFailure needs a reason in words".into());
    }

    match state {
        "done" => {
            if holds == Some(false) {
                result
                    .errors
                    .push("done, but the postcondition does not hold".into());
            }
            if postcondition_valid
                && postcondition.is_some_and(|postcondition| postcondition["checked"] == false)
            {
                result.warnings.push(
                    "done without an independent check: say what it rests on in postcondition.how"
                        .into(),
                );
            }
            if error_valid {
                result.errors.push("done carries an error".into());
            }
        }
        "queued" | "uncertain" => {
            if !has_receipt {
                result.errors.push(format!(
                    "{state} needs a receipt, so the request can be found again"
                ));
            }
            if !has_next {
                result.errors.push(format!("{state} needs a next step"));
            }
            if state == "uncertain"
                && postcondition_valid
                && postcondition.is_some_and(|p| !p["holds"].is_null())
            {
                result
                    .errors
                    .push("uncertain, but the postcondition claims to know".into());
            }
        }
        "refused" | "failed" => {
            if !error_valid {
                result
                    .errors
                    .push(format!("{state} needs an error with a code and a message"));
            }
            if holds == Some(true) {
                result.errors.push(format!(
                    "{state}, but the postcondition says the effect holds"
                ));
            }
            let has_fix = error
                .and_then(Value::as_object)
                .and_then(|error| error.get("fix"))
                .and_then(Value::as_str)
                .is_some_and(is_text);
            if !has_next && !has_fix {
                result.warnings.push(format!(
                    "{state} without a next step or a fix: say what to do instead"
                ));
            }
        }
        "needs-human" => {
            if !value
                .get("human")
                .and_then(Value::as_object)
                .is_some_and(|human| {
                    human
                        .get("reason")
                        .and_then(Value::as_str)
                        .is_some_and(is_text)
                        && human.get("resume").is_some_and(is_step)
                })
            {
                result
                    .errors
                    .push("needs-human needs human.reason and human.resume".into());
            }
        }
        "planned" => {
            if holds == Some(true) {
                result
                    .errors
                    .push("planned, but the postcondition says the effect holds".into());
            }
        }
        _ => unreachable!("state checked above"),
    }

    if effect == Some("others")
        && matches!(state, "done" | "queued" | "uncertain")
        && !receipt_why.is_some_and(is_text)
    {
        result
            .errors
            .push("an effect other people see needs a receipt with a why".into());
    }
    result.ok = result.errors.is_empty();
    result
}

pub fn outcome_exit(
    outcome: &Outcome,
    exits: &ExitTable,
    names: Option<&[(&str, &str)]>,
) -> Result<i32, crate::exit_codes::ExitCodeError> {
    if matches!(outcome.state, OutcomeState::Refused | OutcomeState::Failed)
        && let Some(error) = &outcome.error
    {
        return Ok(error.shape.exit);
    }
    let state = outcome.state.as_str();
    let name = names
        .and_then(|overrides| overrides.iter().find(|(candidate, _)| *candidate == state))
        .map(|(_, name)| *name)
        .or_else(|| {
            DEFAULT_OUTCOME_EXITS
                .iter()
                .find(|(candidate, _)| *candidate == state)
                .map(|(_, name)| *name)
        })
        .unwrap_or("error");
    exits.code(name)
}

pub fn outcome_text(outcome: &Outcome, tool: &str) -> String {
    if matches!(outcome.state, OutcomeState::Refused | OutcomeState::Failed)
        && let Some(error) = &outcome.error
    {
        return error_line(tool, &error.shape);
    }
    let mut lines = vec![outcome.summary.clone()];
    let how = trim_sentence(&outcome.postcondition.how);
    if outcome.postcondition.checked && outcome.postcondition.holds.is_some() {
        let suffix = if outcome.postcondition.holds == Some(false) {
            " (it does not hold)"
        } else {
            ""
        };
        lines.push(format!("Checked: {how}{suffix}."));
    } else if how != "not checked" {
        lines.push(format!("Not checked yet: {how}."));
    }
    if let Some(receipt) = &outcome.receipt {
        let mut notes = Vec::new();
        if let Some(kind) = receipt.kind.as_deref() {
            let words = match kind {
                "as-person" => "works as the person",
                "own-identity" => "has its own identity",
                _ => "",
            };
            if !words.is_empty() {
                notes.push(format!("{} {words}", receipt.by));
            }
        }
        if outcome.effect == Effect::Others && !outcome.audience.only {
            notes.push(format!("seen by {}", trim_sentence(&outcome.audience.who)));
        }
        let detail = if notes.is_empty() {
            String::new()
        } else {
            format!(" ({})", notes.join("; "))
        };
        lines.push(format!("Receipt: {}{detail}", receipt.id));
    }
    if let Some(human) = &outcome.human {
        lines.push(format!(
            "Needs the person: {}. Then: {}",
            trim_sentence(&human.reason),
            human.resume.command
        ));
    }
    for step in &outcome.next {
        lines.push(format!("Next: {}  ({})", step.command, step.why));
    }
    lines.join("\n")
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

fn is_ax_ref_shape(value: &Value) -> bool {
    value.as_object().is_some_and(|reference| {
        reference
            .get("kind")
            .and_then(Value::as_str)
            .is_some_and(is_text)
            && reference
                .get("id")
                .and_then(Value::as_str)
                .is_some_and(is_text)
            && reference.get("also").is_none_or(|also| {
                also.as_array()
                    .is_some_and(|items| items.iter().all(is_ax_ref_shape))
            })
    })
}

fn trim_sentence(text: &str) -> String {
    text.trim_end_matches(|c: char| c == '.' || c.is_whitespace())
        .trim()
        .to_string()
}
