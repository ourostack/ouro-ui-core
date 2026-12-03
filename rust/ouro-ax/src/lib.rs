use std::{collections::HashMap, fmt, time::Duration};

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::{json, Value};

pub const OUTCOME_VERSION: &str = "outcome/1";
pub const HELP_VERSION: &str = "help/1";

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Effect {
    Private,
    Others,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct CommandSpec {
    pub name: String,
    pub summary: String,
    #[serde(rename = "inputSchema")]
    pub input_schema: Value,
    #[serde(rename = "outputSchema", skip_serializing_if = "Option::is_none")]
    pub output_schema: Option<Value>,
    pub effect: Effect,
    #[serde(rename = "readOnly", skip_serializing_if = "is_false")]
    pub read_only: bool,
}

impl CommandSpec {
    pub fn new(
        name: impl Into<String>,
        summary: impl Into<String>,
        input_schema: Value,
        output_schema: Option<Value>,
        effect: Effect,
    ) -> Self {
        Self {
            name: name.into(),
            summary: summary.into(),
            input_schema,
            output_schema,
            effect,
            read_only: false,
        }
    }

    pub fn read_only(mut self) -> Self {
        self.read_only = true;
        self
    }

    fn validate(&self) -> Result<(), Problem> {
        if self.name.trim().is_empty() {
            return Err(Problem::usage(
                "invalid-command",
                "Command names must not be empty.",
            ));
        }
        if self.summary.trim().is_empty() {
            return Err(Problem::usage(
                "invalid-command",
                format!("Command \"{}\" must have a summary.", self.name),
            ));
        }
        if self.input_schema.get("type") != Some(&Value::String("object".into())) {
            return Err(Problem::usage(
                "invalid-command",
                format!(
                    "Command \"{}\" input_schema must be a JSON Schema object.",
                    self.name
                ),
            ));
        }
        Ok(())
    }
}

fn is_false(value: &bool) -> bool {
    !value
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Catalog {
    pub name: String,
    pub commands: Vec<CommandSpec>,
}

impl Catalog {
    pub fn new(name: impl Into<String>, commands: Vec<CommandSpec>) -> Result<Self, Problem> {
        let name = name.into();
        if name.trim().is_empty() {
            return Err(Problem::usage(
                "invalid-catalog",
                "Catalog names must not be empty.",
            ));
        }
        let mut names = std::collections::HashSet::new();
        for command in &commands {
            command.validate()?;
            if !names.insert(&command.name) {
                return Err(Problem::usage(
                    "duplicate-command",
                    format!("Command \"{}\" is declared more than once.", command.name),
                ));
            }
        }
        Ok(Self { name, commands })
    }

    pub fn list(&self) -> &[CommandSpec] {
        &self.commands
    }

    pub fn find(&self, name: &str) -> Option<&CommandSpec> {
        self.commands.iter().find(|command| command.name == name)
    }

    pub fn to_json(&self) -> Result<String, serde_json::Error> {
        serde_json::to_string(self)
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Wait {
    Unbounded,
    Timeout(Duration),
}

impl Wait {
    pub fn parse(value: &str) -> Result<Self, Problem> {
        let (digits, unit) = if let Some(value) = value.strip_suffix("ms") {
            (value, 1_u64)
        } else if let Some(value) = value.strip_suffix('s') {
            (value, 1_000)
        } else if let Some(value) = value.strip_suffix('m') {
            (value, 60_000)
        } else if let Some(value) = value.strip_suffix('h') {
            (value, 3_600_000)
        } else {
            return Err(Problem::usage(
                "invalid-wait",
                "Use --wait with an integer duration ending in ms, s, m, or h.",
            ));
        };
        let amount = digits.parse::<u64>().map_err(|_| {
            Problem::usage(
                "invalid-wait",
                "Use --wait with a non-negative integer duration.",
            )
        })?;
        let millis = amount
            .checked_mul(unit)
            .ok_or_else(|| Problem::usage("invalid-wait", "The --wait duration is too large."))?;
        Ok(Self::Timeout(Duration::from_millis(millis)))
    }

    pub fn from_cli(args: &[String]) -> Result<(Self, Vec<String>), Problem> {
        let mut wait = Self::Unbounded;
        let mut rest = Vec::with_capacity(args.len());
        let mut i = 0;
        while i < args.len() {
            if args[i] == "--wait" {
                if wait != Self::Unbounded {
                    return Err(Problem::usage(
                        "duplicate-wait",
                        "--wait may be given once.",
                    ));
                }
                i += 1;
                let value = args
                    .get(i)
                    .ok_or_else(|| Problem::usage("missing-wait", "--wait requires a duration."))?;
                wait = Self::parse(value)?;
            } else if let Some(value) = args[i].strip_prefix("--wait=") {
                if wait != Self::Unbounded {
                    return Err(Problem::usage(
                        "duplicate-wait",
                        "--wait may be given once.",
                    ));
                }
                wait = Self::parse(value)?;
            } else {
                rest.push(args[i].clone());
            }
            i += 1;
        }
        Ok((wait, rest))
    }
}

impl fmt::Display for Wait {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Unbounded => f.write_str("unbounded"),
            Self::Timeout(duration) => write!(f, "{}ms", duration.as_millis()),
        }
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(i32)]
pub enum ExitCode {
    Success = 0,
    Failure = 1,
    Refused = 2,
}

impl ExitCode {
    pub const fn value(self) -> i32 {
        self as i32
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Problem {
    pub code: String,
    pub message: String,
    pub exit: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fix: Option<String>,
}

impl Problem {
    pub fn new(code: impl Into<String>, message: impl Into<String>, exit: ExitCode) -> Self {
        Self {
            code: code.into(),
            message: message.into(),
            exit: exit.value(),
            fix: None,
        }
    }

    pub fn usage(code: impl Into<String>, message: impl Into<String>) -> Self {
        Self::new(code, message, ExitCode::Refused)
    }

    pub fn with_fix(mut self, fix: impl Into<String>) -> Self {
        self.fix = Some(fix.into());
        self
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum OutcomeState {
    Succeeded,
    Failed,
    Refused,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Outcome {
    pub ax: String,
    pub action: String,
    pub state: OutcomeState,
    pub summary: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<Problem>,
    pub exit: i32,
}

impl Outcome {
    fn success(action: &str, result: Value) -> Self {
        Self {
            ax: OUTCOME_VERSION.into(),
            action: action.into(),
            state: OutcomeState::Succeeded,
            summary: "Command completed.".into(),
            result: Some(result),
            error: None,
            exit: ExitCode::Success.value(),
        }
    }

    fn problem(action: &str, problem: Problem) -> Self {
        let state = if problem.exit == ExitCode::Refused.value() {
            OutcomeState::Refused
        } else {
            OutcomeState::Failed
        };
        Self {
            ax: OUTCOME_VERSION.into(),
            action: action.into(),
            state,
            summary: problem.message.clone(),
            result: None,
            exit: problem.exit,
            error: Some(problem),
        }
    }

    pub fn to_json(&self) -> Result<String, serde_json::Error> {
        serde_json::to_string(self)
    }
}

type Handler = dyn Fn(Value, Wait) -> Result<Value, Problem> + Send + Sync;

pub struct Command {
    spec: CommandSpec,
    handler: Box<Handler>,
}

impl Command {
    pub fn new<I, O, F>(spec: CommandSpec, handler: F) -> Self
    where
        I: DeserializeOwned,
        O: Serialize,
        F: Fn(I, Wait) -> Result<O, Problem> + Send + Sync + 'static,
    {
        let wrapped = move |input: Value, wait: Wait| {
            let input = serde_json::from_value(input).map_err(|error| {
                Problem::usage(
                    "invalid-input",
                    format!("Input does not match the command schema: {error}"),
                )
            })?;
            let output = handler(input, wait)?;
            serde_json::to_value(output).map_err(|error| {
                Problem::new(
                    "invalid-output",
                    format!("Command output could not be encoded: {error}"),
                    ExitCode::Failure,
                )
            })
        };
        Self {
            spec,
            handler: Box::new(wrapped),
        }
    }

    pub fn spec(&self) -> &CommandSpec {
        &self.spec
    }
}

pub struct Registry {
    catalog: Catalog,
    commands: HashMap<String, Command>,
}

impl Registry {
    pub fn new(name: impl Into<String>, commands: Vec<Command>) -> Result<Self, Problem> {
        let catalog = Catalog::new(
            name,
            commands
                .iter()
                .map(|command| command.spec.clone())
                .collect(),
        )?;
        let commands = commands
            .into_iter()
            .map(|command| (command.spec.name.clone(), command))
            .collect();
        Ok(Self { catalog, commands })
    }

    pub fn catalog(&self) -> &Catalog {
        &self.catalog
    }

    pub fn call(&self, name: &str, input: Value, wait: Wait) -> Outcome {
        match self.commands.get(name) {
            Some(command) => match (command.handler)(input, wait) {
                Ok(result) => Outcome::success(name, result),
                Err(problem) => Outcome::problem(name, problem),
            },
            None => Outcome::problem(
                name,
                Problem::usage(
                    "unknown-command",
                    format!(
                        "No command named \"{name}\" is in catalog \"{}\".",
                        self.catalog.name
                    ),
                ),
            ),
        }
    }

    pub fn help(&self, command: Option<&str>) -> Result<String, Problem> {
        if let Some(name) = command {
            let spec = self.catalog.find(name).ok_or_else(|| {
                Problem::usage(
                    "unknown-command",
                    format!("No command named \"{name}\" is in this catalog."),
                )
            })?;
            return Ok(render_command_help(&self.catalog.name, spec));
        }
        let mut text = format!(
            "{}\n\nUsage: {} <command> [options]\n\nCommands:\n",
            self.catalog.name, self.catalog.name
        );
        for spec in &self.catalog.commands {
            text.push_str(&format!("  {:<24} {}\n", spec.name, spec.summary));
        }
        text.push_str(
            "\nOptions:\n  --help              Show help.\n  --json              Print the result as JSON.\n  --wait <duration>   Wait for a typed duration (integer ms, s, m, or h).\n",
        );
        Ok(text)
    }

    pub fn help_json(&self, command: Option<&str>) -> Result<Value, Problem> {
        let commands = match command {
            Some(name) => vec![self.catalog.find(name).cloned().ok_or_else(|| {
                Problem::usage(
                    "unknown-command",
                    format!("No command named \"{name}\" is in this catalog."),
                )
            })?],
            None => self.catalog.commands.clone(),
        };
        let usage = match command {
            Some(name) => format!("{} {name} [options]", self.catalog.name),
            None => format!("{} <command> [options]", self.catalog.name),
        };
        Ok(json!({
            "ax": HELP_VERSION,
            "catalog": self.catalog.name,
            "usage": usage,
            "commands": commands,
            "options": {
                "--json": { "type": "boolean", "description": "Print the result as JSON." },
                "--wait": { "type": "duration", "units": ["ms", "s", "m", "h"], "default": "unbounded" }
            }
        }))
    }
}

pub fn help_json(catalog: &Catalog) -> Value {
    let commands = &catalog.commands;
    json!({
        "ax": HELP_VERSION,
        "catalog": catalog.name,
        "usage": format!("{} <command> [options]", catalog.name),
        "commands": commands,
        "options": {
            "--json": { "type": "boolean", "description": "Print the result as JSON." },
            "--wait": { "type": "duration", "units": ["ms", "s", "m", "h"], "default": "unbounded" }
        }
    })
}

fn render_command_help(catalog: &str, command: &CommandSpec) -> String {
    let properties = command.input_schema["properties"]
        .as_object()
        .cloned()
        .unwrap_or_default();
    let required = command.input_schema["required"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect::<std::collections::HashSet<_>>();
    let mut usage_args = Vec::new();
    let mut option_lines = Vec::new();
    for (name, schema) in properties {
        let is_required = required.contains(name.as_str());
        let kind = schema["type"].as_str().unwrap_or("value");
        let option = if kind == "boolean" {
            format!("--{name}")
        } else {
            format!("--{name} <{kind}>")
        };
        usage_args.push(if is_required {
            option.clone()
        } else {
            format!("[{option}]")
        });
        let description = schema["description"].as_str().unwrap_or("");
        let requirement = if is_required { " (required)" } else { "" };
        option_lines.push(format!("  {option:<24} {description}{requirement}"));
    }

    let suffix = if usage_args.is_empty() {
        String::new()
    } else {
        format!(" {}", usage_args.join(" "))
    };
    let mut text = format!(
        "{}\n{}\n\nUsage: {} {}{} [options]\n",
        command.name, command.summary, catalog, command.name, suffix
    );
    if !option_lines.is_empty() {
        text.push_str("\nInput:\n");
        text.push_str(&option_lines.join("\n"));
        text.push('\n');
    }
    text.push_str(
        "\nOptions:\n  --json              Print the result as JSON.\n  --wait <duration>   Wait for a typed duration (integer ms, s, m, or h).\n",
    );
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Deserialize)]
    struct GreetingInput {
        name: String,
    }

    #[derive(Serialize)]
    struct GreetingOutput {
        message: String,
    }

    fn registry() -> Registry {
        Registry::new(
            "tandem",
            vec![
                Command::new(
                    CommandSpec::new(
                        "greet",
                        "Greet someone.",
                        json!({"type":"object","properties":{"name":{"type":"string"}},"required":["name"]}),
                        Some(json!({"type":"object","properties":{"message":{"type":"string"}}})),
                        Effect::Private,
                    )
                    .read_only(),
                    |input: GreetingInput, _wait| {
                        Ok(GreetingOutput {
                            message: format!("Hello, {}!", input.name),
                        })
                    },
                ),
                Command::new(
                    CommandSpec::new(
                        "status",
                        "Show current status.",
                        json!({"type":"object","properties":{},"additionalProperties":false}),
                        None,
                        Effect::Private,
                    )
                    .read_only(),
                    |_: Value, _wait| Ok(json!({"ready": true})),
                ),
            ],
        )
        .unwrap()
    }

    #[test]
    fn catalog_is_listable_and_calls_use_typed_inputs() {
        let registry = registry();
        assert_eq!(registry.catalog().list().len(), 2);
        let outcome = registry.call("greet", json!({"name":"Ari"}), Wait::Unbounded);
        assert_eq!(outcome.state, OutcomeState::Succeeded);
        assert_eq!(outcome.result, Some(json!({"message":"Hello, Ari!"})));
    }

    #[test]
    fn help_and_json_have_stable_contracts() {
        let registry = registry();
        let text = registry.help(None).unwrap();
        assert!(text.contains("Usage: tandem <command> [options]"));
        assert!(text.contains("--wait <duration>"));
        assert!(text.contains("greet"));
        let command_text = registry.help(Some("greet")).unwrap();
        assert!(command_text.contains("Usage: tandem greet --name <string> [options]"));
        assert!(command_text.contains("--name"));

        let help = registry.help_json(Some("greet")).unwrap();
        assert_eq!(help["ax"], HELP_VERSION);
        assert_eq!(help["usage"], "tandem greet [options]");
        assert_eq!(help["commands"][0]["name"], "greet");
        assert_eq!(help["commands"][0]["inputSchema"]["type"], "object");
        assert_eq!(help["commands"][0]["outputSchema"]["type"], "object");
        assert_eq!(help["commands"][0]["readOnly"], true);
        assert_eq!(help["options"]["--wait"]["type"], "duration");
        assert_eq!(
            help_json(registry.catalog()),
            registry.help_json(None).unwrap()
        );

        let output = registry.call("greet", json!({"name":"Ari"}), Wait::Unbounded);
        let response: Value = serde_json::from_str(&output.to_json().unwrap()).unwrap();
        assert_eq!(response["ax"], OUTCOME_VERSION);
        assert_eq!(response["state"], "succeeded");
        assert_eq!(response["result"]["message"], "Hello, Ari!");
    }

    #[test]
    fn typed_wait_parses_cli_forms_and_rejects_bad_values() {
        assert_eq!(
            Wait::parse("150ms"),
            Ok(Wait::Timeout(Duration::from_millis(150)))
        );
        assert_eq!(
            Wait::parse("2m"),
            Ok(Wait::Timeout(Duration::from_secs(120)))
        );
        let args = vec!["greet".into(), "--wait=5s".into(), "--json".into()];
        assert_eq!(
            Wait::from_cli(&args).unwrap(),
            (
                Wait::Timeout(Duration::from_secs(5)),
                vec!["greet".into(), "--json".into()]
            )
        );
        assert_eq!(
            Wait::parse("five seconds").unwrap_err().code,
            "invalid-wait"
        );
        assert_eq!(
            Wait::from_cli(&["--wait".into()]).unwrap_err().code,
            "missing-wait"
        );
    }

    #[test]
    fn problems_keep_exit_codes_and_unknown_commands_are_refused() {
        assert_eq!(ExitCode::Success.value(), 0);
        assert_eq!(ExitCode::Failure.value(), 1);
        assert_eq!(ExitCode::Refused.value(), 2);
        let outcome = registry().call("missing", json!({}), Wait::Unbounded);
        assert_eq!(outcome.state, OutcomeState::Refused);
        assert_eq!(outcome.exit, ExitCode::Refused.value());
        assert_eq!(outcome.error.unwrap().code, "unknown-command");
    }

    #[test]
    fn duplicate_names_and_invalid_input_schemas_are_rejected() {
        let spec = CommandSpec::new(
            "repeat",
            "Repeat.",
            json!({"type":"object"}),
            None,
            Effect::Private,
        );
        assert_eq!(
            Catalog::new("test", vec![spec.clone(), spec])
                .unwrap_err()
                .code,
            "duplicate-command"
        );
        let bad = CommandSpec::new(
            "bad",
            "Bad.",
            json!({"type":"string"}),
            None,
            Effect::Private,
        );
        assert_eq!(
            Catalog::new("test", vec![bad]).unwrap_err().code,
            "invalid-command"
        );
    }
}
