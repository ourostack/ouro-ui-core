use std::collections::{BTreeMap, BTreeSet, HashSet};

use serde_json::{Map, Value, json};

use crate::help::{OverviewOptions, command_help_json, render_command, render_overview};
use crate::wait::{Wait, is_wait, wait_exit, wait_text};
use crate::{
    AxErrorShape, AxProblem, CliCatalog, CommandDefinition, Effect, FlagSpec, FlagType, Outcome,
    OutcomeState, RestArgument, WhyRequirement, error_json, error_line, is_outcome, outcome_exit,
    outcome_text,
};

type Handler = Box<dyn Fn(&Value, RunContext) -> Result<Value, AxProblem> + Send + Sync>;
type Switch = Box<dyn Fn() -> Result<bool, AxProblem> + Send + Sync>;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct RunContext {
    pub json: bool,
}

#[derive(Default)]
struct Handlers {
    run: Option<Handler>,
    plan: Option<Handler>,
}

/// A catalog and its handlers travel together; a handler cannot be registered twice.
pub struct CommandRegistry {
    catalog: CliCatalog,
    handlers: BTreeMap<String, Handlers>,
    switches: BTreeMap<String, Switch>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CliOutput {
    pub stdout: String,
    pub stderr: String,
    pub exit: i32,
}

impl CommandRegistry {
    pub fn new(catalog: CliCatalog) -> Result<Self, AxProblem> {
        let mut names = HashSet::new();
        for command in &catalog.commands {
            if command.flags.contains_key("dry-run")
                || command.args.iter().any(|arg| arg.name == "dry-run")
            {
                return Err(problem(
                    &catalog.name,
                    "reserved-input",
                    2,
                    &command.name,
                    "dry-run is reserved for previews",
                ));
            }
            for name in std::iter::once(&command.name).chain(&command.aliases) {
                if !names.insert(name.clone()) {
                    return Err(problem(
                        &catalog.name,
                        "duplicate-command",
                        2,
                        name,
                        "command name or alias is ambiguous",
                    ));
                }
            }
        }
        Ok(Self {
            catalog,
            handlers: BTreeMap::new(),
            switches: BTreeMap::new(),
        })
    }

    pub fn catalog(&self) -> &CliCatalog {
        &self.catalog
    }

    pub fn register<F>(&mut self, name: &str, handler: F) -> Result<(), AxProblem>
    where
        F: Fn(&Value) -> Result<Value, AxProblem> + Send + Sync + 'static,
    {
        self.add_handler(name, Box::new(move |input, _| handler(input)), false)
    }

    pub fn register_with_context<F>(&mut self, name: &str, handler: F) -> Result<(), AxProblem>
    where
        F: Fn(&Value, RunContext) -> Result<Value, AxProblem> + Send + Sync + 'static,
    {
        self.add_handler(name, Box::new(handler), false)
    }

    pub fn register_plan<F>(&mut self, name: &str, handler: F) -> Result<(), AxProblem>
    where
        F: Fn(&Value) -> Result<Value, AxProblem> + Send + Sync + 'static,
    {
        self.add_handler(name, Box::new(move |input, _| handler(input)), true)
    }

    pub fn register_plan_with_context<F>(&mut self, name: &str, handler: F) -> Result<(), AxProblem>
    where
        F: Fn(&Value, RunContext) -> Result<Value, AxProblem> + Send + Sync + 'static,
    {
        self.add_handler(name, Box::new(handler), true)
    }

    pub fn register_switch<F>(&mut self, name: &str, check: F) -> Result<(), AxProblem>
    where
        F: Fn() -> Result<bool, AxProblem> + Send + Sync + 'static,
    {
        if !self
            .catalog
            .commands
            .iter()
            .any(|command| command.needs.as_deref() == Some(name))
        {
            return Err(problem(
                &self.catalog.name,
                "unknown-switch",
                2,
                name,
                "no command declares this switch",
            ));
        }
        if self.switches.contains_key(name) {
            return Err(problem(
                &self.catalog.name,
                "duplicate-switch",
                2,
                name,
                "switch check is already registered",
            ));
        }
        self.switches.insert(name.into(), Box::new(check));
        Ok(())
    }

    fn add_handler(&mut self, name: &str, handler: Handler, plan: bool) -> Result<(), AxProblem> {
        let command = self.catalog.command(name).ok_or_else(|| {
            problem(
                &self.catalog.name,
                "unknown-command",
                2,
                name,
                "unknown command",
            )
        })?;
        if plan && command.plan != Some(true) {
            return Err(problem(
                &self.catalog.name,
                "no-preview",
                2,
                name,
                "command does not declare a preview",
            ));
        }
        if !plan && !command.runs {
            return Err(problem(
                &self.catalog.name,
                "not-runnable",
                2,
                name,
                "command does not declare a run handler",
            ));
        }
        let handlers = self.handlers.entry(command.name.clone()).or_default();
        let slot = if plan {
            &mut handlers.plan
        } else {
            &mut handlers.run
        };
        if slot.is_some() {
            return Err(problem(
                &self.catalog.name,
                "duplicate-handler",
                2,
                name,
                "handler is already registered",
            ));
        }
        *slot = Some(handler);
        Ok(())
    }

    /// Validate an MCP-shaped input and call the one handler declared for this command.
    pub fn call(&self, name: &str, input: Value) -> Result<Value, AxProblem> {
        let command = self.catalog.command(name).ok_or_else(|| {
            problem(
                &self.catalog.name,
                "unknown-command",
                2,
                name,
                "unknown command",
            )
        })?;
        if command.streams == Some(true) || command.loose == Some(true) {
            return Err(problem(
                &self.catalog.name,
                "not-callable",
                2,
                &command.name,
                "this command is not available as an MCP call",
            ));
        }
        if !command.runs {
            return Err(problem(
                &self.catalog.name,
                "not-runnable",
                1,
                &command.name,
                "this command has no run() in its definition",
            ));
        }
        let input = validate(&self.catalog, command, input, false)?;
        self.dispatch(command, input, RunContext { json: true })
    }

    fn dispatch(
        &self,
        command: &CommandDefinition,
        input: Value,
        context: RunContext,
    ) -> Result<Value, AxProblem> {
        let dry_run = match input.get("dry-run") {
            None | Some(Value::Bool(false)) => false,
            Some(Value::Bool(true)) if command.effect == Effect::Others => true,
            Some(_) => {
                return Err(problem(
                    &self.catalog.name,
                    "invalid-input",
                    2,
                    "--dry-run",
                    "preview must be a boolean on an others command",
                ));
            }
        };
        let handlers = self.handlers.get(&command.name);
        let handler = if dry_run {
            handlers.and_then(|h| h.plan.as_ref()).ok_or_else(|| {
                problem(
                    &self.catalog.name,
                    "no-preview",
                    2,
                    &command.name,
                    "this command has no preview, so nothing was done",
                )
            })?
        } else {
            handlers
                .and_then(|h| h.run.as_ref())
                .filter(|_| command.runs)
                .ok_or_else(|| {
                    problem(
                        &self.catalog.name,
                        "not-runnable",
                        1,
                        &command.name,
                        "this command has no registered run handler",
                    )
                })?
        };
        if !dry_run {
            if let Some(name) = &command.needs {
                let check = self.switches.get(name).ok_or_else(|| {
                    problem(
                        &self.catalog.name,
                        "switch-unchecked",
                        1,
                        &command.name,
                        "the required person-owned switch has not been checked",
                    )
                })?;
                if !check()? {
                    return Err(problem(
                        &self.catalog.name,
                        "switch-off",
                        2,
                        &command.name,
                        "the required person-owned switch is off",
                    ));
                }
            }
        }
        handler(&input, context)
    }

    /// Run one CLI invocation without writing to process-global streams.
    pub fn run_cli(&self, argv: &[String]) -> CliOutput {
        let json_requested = json_requested(argv);
        match self.parse_and_run(argv) {
            Ok((value, json)) => self.render_result(value, json),
            Err(error) => CliOutput {
                stdout: if json_requested {
                    format!(
                        "{}\n",
                        serde_json::to_string_pretty(&error_json(&error.shape))
                            .expect("error serializes")
                    )
                } else {
                    String::new()
                },
                stderr: format!("{}\n", error_line(&self.catalog.name, &error.shape)),
                exit: error.exit(),
            },
        }
    }

    fn render_result(&self, value: Value, json: bool) -> CliOutput {
        if is_outcome(&value) {
            if let Ok(outcome) = serde_json::from_value::<Outcome>(value.clone()) {
                let exit = outcome_exit(&outcome, &self.catalog.exits, None).unwrap_or(1);
                let rendered = if json {
                    text_json(&value)
                } else {
                    outcome_text(&outcome, &self.catalog.name)
                };
                let rendered = line(&rendered);
                if !json
                    && outcome.error.is_some()
                    && matches!(outcome.state, OutcomeState::Refused | OutcomeState::Failed)
                {
                    return CliOutput {
                        stdout: String::new(),
                        stderr: rendered,
                        exit,
                    };
                }
                return CliOutput {
                    stdout: rendered,
                    stderr: String::new(),
                    exit,
                };
            }
        }
        if is_wait(&value) {
            if let Ok(wait) = serde_json::from_value::<Wait>(value.clone()) {
                return CliOutput {
                    stdout: line(&if json {
                        text_json(&value)
                    } else {
                        wait_text(&wait)
                    }),
                    stderr: String::new(),
                    exit: wait_exit(&wait, &self.catalog.exits, None).unwrap_or(1),
                };
            }
        }
        CliOutput {
            stdout: line(&if json {
                text_json(&value)
            } else {
                text(&value)
            }),
            stderr: String::new(),
            exit: 0,
        }
    }

    fn parse_and_run(&self, argv: &[String]) -> Result<(Value, bool), AxProblem> {
        let json = json_requested(argv);
        let lead = argv
            .iter()
            .take_while(|word| matches!(word.as_str(), "--json" | "--json=true" | "--json=false"))
            .count();
        let mut reordered = Vec::new();
        if lead > 0 {
            let rest = &argv[lead..];
            let end = rest
                .iter()
                .position(|word| word == "--")
                .unwrap_or(rest.len());
            reordered.extend_from_slice(&rest[..end]);
            reordered.extend_from_slice(&argv[..lead]);
            reordered.extend_from_slice(&rest[end..]);
        }
        let argv = if lead > 0 { reordered.as_slice() } else { argv };
        if argv.is_empty() && self.catalog.default_command.is_none()
            || argv.first().is_some_and(|s| s == "help" || s == "--help")
        {
            let topic = argv
                .iter()
                .skip(1)
                .filter(|s| !matches!(s.as_str(), "--json" | "--json=true" | "--json=false"))
                .cloned()
                .collect::<Vec<_>>()
                .join(" ");
            if topic.is_empty() {
                return Ok((
                    if json {
                        self.catalog.help_json()
                    } else {
                        Value::String(render_overview(&self.catalog, &OverviewOptions::default()))
                    },
                    json,
                ));
            }
            let command = self.catalog.command(&topic).ok_or_else(|| {
                problem(
                    &self.catalog.name,
                    "unknown-topic",
                    2,
                    "help",
                    "unknown help topic",
                )
            })?;
            return Ok((self.command_help(command, json), json));
        }
        let named = self
            .catalog
            .commands
            .iter()
            .filter(|c| self.catalog.default_command.as_deref() != Some(&c.name));
        let mut found: Option<(&CommandDefinition, usize)> = None;
        for command in named {
            for name in std::iter::once(&command.name).chain(&command.aliases) {
                let words: Vec<_> = name.split_whitespace().collect();
                if words.len() <= argv.len()
                    && words.iter().zip(argv).all(|(a, b)| *a == b)
                    && found.is_none_or(|(_, n)| words.len() > n)
                {
                    found = Some((command, words.len()));
                }
            }
        }
        let (command, offset) = found
            .or_else(|| {
                self.catalog
                    .default_command
                    .as_deref()
                    .and_then(|name| self.catalog.command(name).map(|c| (c, 0)))
            })
            .ok_or_else(|| {
                problem(
                    &self.catalog.name,
                    "unknown-command",
                    2,
                    argv.first().map_or("", String::as_str),
                    "unknown command",
                )
            })?;
        let mut input = Map::new();
        let mut positionals = Vec::new();
        let mut index = offset;
        let mut flags = true;
        let mut json_seen = false;
        while index < argv.len() {
            let word = &argv[index];
            if flags && word == "--" {
                flags = false;
                index += 1;
                continue;
            }
            if flags && word.starts_with("--") {
                let (name, inline) = word[2..]
                    .split_once('=')
                    .map_or((&word[2..], None), |(n, v)| (n, Some(v)));
                if matches!(name, "help" | "json")
                    && inline.is_some_and(|v| v != "true" && v != "false")
                {
                    return Err(problem(
                        &self.catalog.name,
                        "usage",
                        2,
                        &format!("--{name}"),
                        "boolean flag takes no value",
                    ));
                }
                if name == "help" {
                    if inline == Some("false") {
                        index += 1;
                        continue;
                    }
                    return Ok((self.command_help(command, json), json));
                }
                if name == "json" {
                    if json_seen {
                        return Err(problem(
                            &self.catalog.name,
                            "duplicate-flag",
                            2,
                            "--json",
                            "flag was given more than once",
                        ));
                    }
                    json_seen = true;
                    index += 1;
                    continue;
                }
                let spec = flag_spec(command, name).ok_or_else(|| {
                    problem(
                        &self.catalog.name,
                        "unknown-flag",
                        2,
                        &format!("--{name}"),
                        "unknown flag",
                    )
                })?;
                let value = if spec.kind == FlagType::Boolean {
                    if inline.is_some_and(|v| v != "true" && v != "false") {
                        return Err(problem(
                            &self.catalog.name,
                            "usage",
                            2,
                            &format!("--{name}"),
                            "boolean flag takes no value",
                        ));
                    }
                    Value::Bool(inline != Some("false"))
                } else {
                    let raw = if let Some(raw) = inline {
                        raw
                    } else {
                        index += 1;
                        argv.get(index)
                            .filter(|s| !s.starts_with("--"))
                            .map(String::as_str)
                            .ok_or_else(|| {
                                problem(
                                    &self.catalog.name,
                                    "usage",
                                    2,
                                    &format!("--{name}"),
                                    "needs a value",
                                )
                            })?
                    };
                    if spec.kind == FlagType::Number {
                        let number = raw
                            .parse::<f64>()
                            .ok()
                            .and_then(serde_json::Number::from_f64)
                            .ok_or_else(|| {
                                problem(
                                    &self.catalog.name,
                                    "usage",
                                    2,
                                    &format!("--{name}"),
                                    "needs a finite number",
                                )
                            })?;
                        Value::Number(number)
                    } else {
                        Value::String(raw.into())
                    }
                };
                if spec.kind == FlagType::List && input.contains_key(name) {
                    return Err(problem(
                        &self.catalog.name,
                        "duplicate-flag",
                        2,
                        &format!("--{name}"),
                        "flag was given more than once",
                    ));
                }
                if spec.kind == FlagType::List || spec.repeat == Some(true) {
                    let list = input.entry(name.to_string()).or_insert_with(|| json!([]));
                    let list = list.as_array_mut().expect("list input is an array");
                    if spec.kind == FlagType::List {
                        list.extend(
                            value
                                .as_str()
                                .unwrap()
                                .split(',')
                                .map(|s| Value::String(s.into())),
                        );
                    } else {
                        list.push(value);
                    }
                } else if input.insert(name.into(), value).is_some() {
                    return Err(problem(
                        &self.catalog.name,
                        "duplicate-flag",
                        2,
                        &format!("--{name}"),
                        "flag was given more than once",
                    ));
                }
            } else {
                positionals.push(word.clone());
            }
            index += 1;
        }
        let mut words = positionals.into_iter();
        for arg in &command.args {
            if arg.rest == Some(RestArgument::Mode("list".into())) {
                let rest: Vec<_> = words.by_ref().map(Value::String).collect();
                if !rest.is_empty() {
                    input.insert(arg.name.clone(), Value::Array(rest));
                }
            } else if arg.rest == Some(RestArgument::Enabled(true)) {
                let rest: Vec<_> = words.by_ref().collect();
                if !rest.is_empty() {
                    input.insert(arg.name.clone(), Value::String(rest.join(" ")));
                }
            } else if let Some(word) = words.next() {
                input.insert(arg.name.clone(), Value::String(word));
            }
        }
        if words.next().is_some() {
            return Err(problem(
                &self.catalog.name,
                "usage",
                2,
                &command.name,
                "too many arguments",
            ));
        }
        for arg in &command.args {
            if arg.stdin == Some(true) && input.get(&arg.name) == Some(&Value::String("-".into())) {
                return Err(problem(
                    &self.catalog.name,
                    "stdin-unavailable",
                    2,
                    &arg.name,
                    "stdin is not available in this CLI adapter",
                ));
            }
        }
        for (name, value) in &input {
            if flag_spec(command, name).is_some_and(|spec| spec.stdin == Some(true)) && value == "-"
            {
                return Err(problem(
                    &self.catalog.name,
                    "stdin-unavailable",
                    2,
                    &format!("--{name}"),
                    "stdin is not available in this CLI adapter",
                ));
            }
        }
        let input = validate(&self.catalog, command, Value::Object(input), true)?;
        Ok((self.dispatch(command, input, RunContext { json })?, json))
    }

    fn command_help(&self, command: &CommandDefinition, json: bool) -> Value {
        if json {
            command_help_json(&self.catalog, &command.name).expect("command is in catalog")
        } else {
            Value::String(render_command(&self.catalog, command, None))
        }
    }
}

fn line(value: &str) -> String {
    format!("{}\n", value.trim_end_matches('\n'))
}

fn json_requested(argv: &[String]) -> bool {
    argv.iter()
        .take_while(|word| word.as_str() != "--")
        .any(|word| word == "--json" || word == "--json=true")
}

fn text_json(value: &Value) -> String {
    serde_json::to_string_pretty(value).expect("JSON value serializes")
}

fn text(value: &Value) -> String {
    match value {
        Value::String(text) => text.clone(),
        _ => serde_json::to_string_pretty(value).expect("JSON value serializes"),
    }
}

fn problem(tool: &str, code: &str, exit: i32, thing: &str, message: &str) -> AxProblem {
    AxProblem::new(AxErrorShape {
        code: code.into(),
        exit,
        thing: if thing.is_empty() {
            tool.into()
        } else {
            thing.into()
        },
        problem: message.into(),
        fix: None,
        precise_failure: None,
    })
}

fn flag_spec(command: &CommandDefinition, name: &str) -> Option<FlagSpec> {
    if let Some(flag) = command.flags.get(name) {
        return Some(flag.clone());
    }
    let why = command.why_requirement();
    let (kind, required) = match name {
        "why" if why != WhyRequirement::None => (FlagType::String, why == WhyRequirement::Required),
        "dry-run" if command.effect == Effect::Others => (FlagType::Boolean, false),
        _ => return None,
    };
    Some(FlagSpec {
        kind,
        description: String::new(),
        required: Some(required),
        placeholder: None,
        values: None,
        min: None,
        max: None,
        stdin: None,
        unless: None,
        sensitive: None,
        repeat: None,
        default: None,
    })
}

fn unless_present(unless: &Option<Value>, input: &Map<String, Value>) -> bool {
    match unless {
        Some(Value::String(name)) => input.contains_key(name),
        Some(Value::Array(names)) => names
            .iter()
            .filter_map(Value::as_str)
            .any(|name| input.contains_key(name)),
        _ => false,
    }
}

fn validate(
    catalog: &CliCatalog,
    command: &CommandDefinition,
    input: Value,
    cli: bool,
) -> Result<Value, AxProblem> {
    let mut input = input.as_object().cloned().ok_or_else(|| {
        problem(
            &catalog.name,
            "invalid-input",
            2,
            &command.name,
            "input must be an object",
        )
    })?;
    // A blank reason is none: an optional one stays out of the record, and a required one is still missing.
    if input
        .get("why")
        .and_then(Value::as_str)
        .is_some_and(|why| why.trim().is_empty())
        && command.why_requirement() != WhyRequirement::None
    {
        input.remove("why");
    }
    for key in input.keys() {
        let argument = command
            .args
            .iter()
            .find(|a| a.name == *key && (cli || a.cli_only != Some(true)));
        if argument.is_none() && flag_spec(command, key).is_none() {
            return Err(problem(
                &catalog.name,
                "invalid-input",
                2,
                key,
                "unknown input",
            ));
        }
    }
    for arg in &command.args {
        if (cli || arg.cli_only != Some(true))
            && arg.required == Some(true)
            && !input.contains_key(&arg.name)
            && !unless_present(&arg.unless, &input)
        {
            return Err(problem(
                &catalog.name,
                "invalid-input",
                2,
                &arg.name,
                "required argument is missing",
            ));
        }
    }
    let mut names: BTreeSet<String> = command.flags.keys().cloned().collect();
    for name in ["why", "dry-run"] {
        if flag_spec(command, name).is_some() {
            names.insert(name.into());
        }
    }
    for name in &names {
        let spec = flag_spec(command, name).expect("known flag");
        if spec.required == Some(true)
            && !input.contains_key(name)
            && !unless_present(&spec.unless, &input)
        {
            return Err(problem(
                &catalog.name,
                "invalid-input",
                2,
                &format!("--{name}"),
                "required flag is missing",
            ));
        }
    }
    for arg in &command.args {
        if (cli || arg.cli_only != Some(true)) && !input.contains_key(&arg.name) {
            if let Some(default) = &arg.default {
                input.insert(arg.name.clone(), Value::String(default.clone()));
            }
        }
    }
    for (name, spec) in &command.flags {
        if !input.contains_key(name) {
            if let Some(default) = &spec.default {
                input.insert(name.clone(), default.clone());
            }
        }
    }
    for arg in &command.args {
        if !cli && arg.cli_only == Some(true) {
            continue;
        }
        if let Some(value) = input.get(&arg.name) {
            let list = arg.rest == Some(RestArgument::Mode("list".into()));
            let valid = if list {
                value
                    .as_array()
                    .is_some_and(|v| v.iter().all(Value::is_string))
            } else {
                value.is_string()
            };
            if !valid {
                return Err(problem(
                    &catalog.name,
                    "invalid-input",
                    2,
                    &arg.name,
                    "argument has the wrong type",
                ));
            }
            if arg.rest != Some(RestArgument::Enabled(true))
                && let Some(values) = &arg.values
            {
                let valid = if list {
                    value
                        .as_array()
                        .unwrap()
                        .iter()
                        .all(|v| values.iter().any(|s| v == s))
                } else {
                    values.iter().any(|s| value == s)
                };
                if !valid {
                    return Err(problem(
                        &catalog.name,
                        "invalid-input",
                        2,
                        &arg.name,
                        "argument is not an allowed value",
                    ));
                }
            }
        }
    }
    for name in names {
        let spec = flag_spec(command, &name).expect("known flag");
        if let Some(value) = input.get(&name) {
            let list = spec.kind == FlagType::List || spec.repeat == Some(true);
            let valid = if list {
                value
                    .as_array()
                    .is_some_and(|v| v.iter().all(Value::is_string))
            } else {
                match spec.kind {
                    FlagType::Boolean => value.is_boolean(),
                    FlagType::Number => value.as_f64().is_some_and(|n| {
                        spec.min.is_none_or(|min| n >= min) && spec.max.is_none_or(|max| n <= max)
                    }),
                    _ => value.is_string(),
                }
            };
            if !valid {
                return Err(problem(
                    &catalog.name,
                    "invalid-input",
                    2,
                    &format!("--{name}"),
                    "flag has the wrong type or is out of range",
                ));
            }
            if let Some(values) = &spec.values {
                let valid = if list {
                    value
                        .as_array()
                        .unwrap()
                        .iter()
                        .all(|v| values.iter().any(|s| v == s))
                } else {
                    values.iter().any(|s| value == s)
                };
                if !valid {
                    return Err(problem(
                        &catalog.name,
                        "invalid-input",
                        2,
                        &format!("--{name}"),
                        "flag is not an allowed value",
                    ));
                }
            }
        }
    }
    Ok(Value::Object(input))
}
