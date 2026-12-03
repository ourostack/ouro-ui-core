use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::exit_codes::ExitTable;

pub const WHY_FLAG: &str = "why";
pub const WHY_PLACEHOLDER: &str = "<who asked you, and what they said>";

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Effect {
    Private,
    Others,
}

impl Effect {
    fn label(self, headings: &EffectHeadings) -> &str {
        match self {
            Self::Private => &headings.private,
            Self::Others => &headings.others,
        }
    }

    fn as_str(self) -> &'static str {
        match self {
            Self::Private => "private",
            Self::Others => "others",
        }
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectHeadings {
    pub private: String,
    pub others: String,
}

impl Default for EffectHeadings {
    fn default() -> Self {
        Self {
            private: "Only you see these".into(),
            others: "Other people see these".into(),
        }
    }
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum FlagType {
    Boolean,
    String,
    Number,
    Enum,
    List,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum WhyRequirement {
    Required,
    Optional,
    None,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(untagged)]
pub enum RestArgument {
    Enabled(bool),
    Mode(String),
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FlagSpec {
    #[serde(rename = "type")]
    pub kind: FlagType,
    pub description: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub required: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub placeholder: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub values: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub max: Option<f64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stdin: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unless: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sensitive: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub repeat: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default: Option<Value>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ArgSpec {
    pub name: String,
    pub description: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub required: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub rest: Option<RestArgument>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stdin: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unless: Option<Value>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub missing: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub values: Option<Vec<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub default: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub cli_only: Option<bool>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommandDefinition {
    pub name: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    pub summary: String,
    pub effect: Effect,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub needs: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub read_only: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub why: Option<WhyRequirement>,
    #[serde(default)]
    pub args: Vec<ArgSpec>,
    #[serde(default)]
    pub flags: BTreeMap<String, FlagSpec>,
    #[serde(default)]
    pub examples: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub output: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub hidden: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub streams: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub protocol: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub loose: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub plan: Option<bool>,
    #[serde(default = "yes")]
    pub runs: bool,
}

impl CommandDefinition {
    pub fn new(name: impl Into<String>, summary: impl Into<String>, effect: Effect) -> Self {
        Self {
            name: name.into(),
            aliases: Vec::new(),
            summary: summary.into(),
            effect,
            needs: None,
            read_only: None,
            why: None,
            args: Vec::new(),
            flags: BTreeMap::new(),
            examples: Vec::new(),
            output: None,
            hidden: None,
            streams: None,
            protocol: None,
            loose: None,
            plan: None,
            runs: true,
        }
    }
}

fn yes() -> bool {
    true
}

#[derive(Clone, Debug, PartialEq)]
pub struct CliDefinition {
    pub name: String,
    pub about: Vec<String>,
    pub command: Option<CommandDefinition>,
    pub commands: Option<Vec<CommandDefinition>>,
    pub headings: Option<EffectHeadings>,
    pub exits: Option<ExitTable>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct CliCatalog {
    pub name: String,
    pub about: Vec<String>,
    pub commands: Vec<CommandDefinition>,
    pub default_command: Option<String>,
    pub single: bool,
    pub headings: EffectHeadings,
    pub exits: ExitTable,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CatalogError(pub String);

impl std::fmt::Display for CatalogError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for CatalogError {}

impl CliCatalog {
    pub fn define(definition: CliDefinition) -> Result<Self, CatalogError> {
        if definition.name.trim().is_empty() {
            return Err(CatalogError("CLI name is empty".into()));
        }
        let has_default = definition.command.is_some();
        let has_commands = definition.commands.is_some();
        let default_command_name = definition
            .command
            .as_ref()
            .map(|command| command.name.clone());
        if !has_default && !has_commands {
            return Err(CatalogError(format!(
                "{}: defineCli needs command (one thing to do) or commands (several). Fix: define a command or commands.",
                definition.name
            )));
        }
        let single = has_default && !has_commands;
        let named = definition.commands.unwrap_or_default();
        let mut commands = Vec::with_capacity(named.len() + usize::from(has_default));
        if let Some(command) = definition.command {
            commands.push(command);
        }
        commands.extend(named);
        if commands.is_empty() {
            return Err(CatalogError(format!(
                "{}: defineCli needs at least one command. Fix: add a command definition.",
                definition.name
            )));
        }
        if single && !commands[0].aliases.is_empty() {
            return Err(CatalogError(format!(
                "{}: aliases name command words, and a tool with command has none. Fix: remove them, or define commands instead.",
                definition.name
            )));
        }
        if !single && has_default && !commands[0].aliases.is_empty() {
            return Err(CatalogError(format!(
                "{}: aliases name command words, and the default command takes none. Fix: remove them from command.",
                definition.name
            )));
        }

        let mut names = HashSet::new();
        let first_named = usize::from(has_default);
        for command in commands.iter().skip(first_named) {
            for name in std::iter::once(&command.name).chain(command.aliases.iter()) {
                if !names.insert(name.as_str()) {
                    return Err(CatalogError(format!(
                        "{}: two commands are named \"{name}\". Fix: rename one.",
                        definition.name
                    )));
                }
            }
        }
        for command in &commands {
            validate_command(command, &definition.name)?;
        }
        let headings = definition.headings.unwrap_or_default();
        if headings.private.trim().is_empty() || headings.others.trim().is_empty() {
            return Err(CatalogError("CLI effect headings must not be empty".into()));
        }
        Ok(Self {
            name: definition.name,
            about: definition.about,
            commands,
            default_command: default_command_name,
            single,
            headings,
            exits: definition.exits.unwrap_or_default(),
        })
    }

    pub fn command(&self, name: &str) -> Option<&CommandDefinition> {
        self.commands
            .iter()
            .find(|command| command.name == name || command.aliases.iter().any(|a| a == name))
    }

    pub fn help_json(&self) -> Value {
        let commands = self
            .commands
            .iter()
            .map(|command| self.command_manifest(command))
            .collect::<Vec<_>>();
        json!({
            "tool": self.name,
            "about": self.about,
            "effects": {
                "private": self.headings.private,
                "others": self.headings.others,
            },
            "commands": commands,
            "switches": [],
            "agents": [],
            "personOnly": [],
            "exitCodes": self.exits.codes,
            "voice": [],
            "errorShape": {
                "error": {
                    "code": "<slug>",
                    "exit": "<exit code>",
                    "thing": "<command or flag>",
                    "problem": "<what's wrong>",
                    "fix": "<exact code to run instead, or null>",
                    "message": "<thing>: <problem>. Fix: <fix>."
                }
            }
        })
    }

    fn command_manifest(&self, command: &CommandDefinition) -> Value {
        let required_why = why_required(command);
        let default = self.default_command.as_deref() == Some(&command.name);
        let mut manifest = json!({
            "name": command.name,
            "aliases": command.aliases,
            "effect": command.effect.as_str(),
            "whoSees": command.effect.label(&self.headings),
            "readOnly": command.read_only.unwrap_or(false),
            "needsWhy": required_why,
            "dryRun": command.effect == Effect::Others && command.plan.unwrap_or(false),
            "runs": command.runs && !command.loose.unwrap_or(false),
            "summary": command.summary,
            "usage": self.usage(command),
            "inputSchema": self.input_schema(command),
            "output": command.output,
            "examples": command.examples,
            "hidden": command.hidden.unwrap_or(false),
        });
        if command.protocol == Some(true) {
            manifest["protocol"] = json!(true);
        }
        if let Some(needs) = &command.needs {
            manifest["needs"] = json!(needs);
        }
        if default {
            manifest["single"] = json!(true);
        }
        manifest
    }

    fn usage(&self, command: &CommandDefinition) -> String {
        let mut parts = Vec::new();
        if self.default_command.as_deref() != Some(&command.name) {
            parts.extend(command.name.split(' ').map(str::to_string));
        }
        for arg in &command.args {
            parts.push(arg_usage(arg));
        }
        let flags = effective_flags(command);
        for (name, spec) in &flags {
            if matches!(name.as_str(), "json" | "help") {
                continue;
            }
            if spec.required.unwrap_or(false) {
                parts.push(flag_usage(name, spec));
            }
        }
        for (name, spec) in &flags {
            if matches!(name.as_str(), "json" | "help") || spec.required.unwrap_or(false) {
                continue;
            }
            parts.push(format!("[{}]", flag_usage(name, spec)));
        }
        std::iter::once(self.name.as_str())
            .chain(parts.iter().map(String::as_str))
            .collect::<Vec<_>>()
            .join(" ")
    }

    fn input_schema(&self, command: &CommandDefinition) -> Value {
        let mut properties = serde_json::Map::new();
        let mut required = Vec::new();
        for arg in &command.args {
            if arg.cli_only == Some(true) {
                continue;
            }
            let mut field = if arg.rest == Some(RestArgument::Mode("list".into())) {
                json!({"type": "array", "items": {"type": "string"}})
            } else {
                json!({"type": "string"})
            };
            if let Some(values) = &arg.values
                && arg.rest != Some(RestArgument::Enabled(true))
            {
                field["enum"] = json!(values);
            }
            if let Some(default) = &arg.default {
                field["default"] = json!(default);
            }
            field["description"] = json!(with_unless(&arg.description, &arg.unless));
            if arg.required.unwrap_or(false) && !has_unless(&arg.unless) {
                required.push(json!(arg.name));
            }
            properties.insert(arg.name.clone(), field);
        }
        for (name, spec) in effective_flags(command) {
            if matches!(name.as_str(), "json" | "help") {
                continue;
            }
            let is_array = spec.kind == FlagType::List || spec.repeat == Some(true);
            let kind = match spec.kind {
                FlagType::Boolean => "boolean",
                FlagType::Number => "number",
                _ if is_array => "array",
                _ => "string",
            };
            let mut field = json!({
                "type": kind,
                "description": with_unless(&spec.description, &spec.unless),
            });
            if let Some(min) = spec.min {
                field["minimum"] = json!(min);
            }
            if let Some(max) = spec.max {
                field["maximum"] = json!(max);
            }
            if is_array {
                field["items"] = json!({"type": "string"});
            }
            if let Some(values) = &spec.values {
                field["enum"] = json!(values);
            }
            if let Some(default) = &spec.default {
                field["default"] = default.clone();
            }
            if spec.required.unwrap_or(false) && !has_unless(&spec.unless) {
                required.push(json!(name));
            }
            properties.insert(name, field);
        }
        json!({
            "type": "object",
            "properties": properties,
            "required": required,
            "additionalProperties": false,
        })
    }
}

fn validate_command(command: &CommandDefinition, cli_name: &str) -> Result<(), CatalogError> {
    if command.name.trim().is_empty() || command.summary.trim().is_empty() {
        return Err(CatalogError(format!(
            "{cli_name}: every command needs a name and summary"
        )));
    }
    if command.flags.contains_key("dry-run") || command.args.iter().any(|arg| arg.name == "dry-run")
    {
        return Err(CatalogError(format!(
            "{cli_name}: --dry-run is reserved for previews. Fix: rename the input."
        )));
    }
    let flags = effective_flags(command);
    for (name, flag) in &flags {
        if flag
            .repeat
            .is_some_and(|repeat| !repeat || flag.kind != FlagType::String)
        {
            return Err(CatalogError(format!(
                "{cli_name}: --{name} takes repeat only as true on a string flag. Fix: use a string flag with repeat: true, or leave repeat out."
            )));
        }
        if flag.required == Some(true) && flag.default.is_some() {
            return Err(CatalogError(format!(
                "{cli_name}: --{name} is required, so it takes no default. Fix: remove default, or leave out required."
            )));
        }
        if flag.default.is_some() && (flag.kind == FlagType::List || flag.repeat == Some(true)) {
            return Err(CatalogError(format!(
                "{cli_name}: --{name} takes a list of values, so it takes no default. Fix: remove default."
            )));
        }
    }
    for (index, arg) in command.args.iter().enumerate() {
        if arg.name.trim().is_empty() || arg.description.trim().is_empty() {
            return Err(CatalogError(format!(
                "{cli_name}: every argument needs a name and description"
            )));
        }
        if arg.rest.is_some() && index + 1 != command.args.len() {
            return Err(CatalogError(format!(
                "{cli_name}: <{}> takes the rest of the words, so it must be the last argument. Fix: move it last.",
                arg.name
            )));
        }
        if flags.contains_key(&arg.name) {
            return Err(CatalogError(format!(
                "{cli_name}: <{}> and --{} share one input key. Fix: rename one.",
                arg.name, arg.name
            )));
        }
        if arg.default.is_some()
            && (arg.required == Some(true)
                || arg.stdin == Some(true)
                || arg.rest == Some(RestArgument::Mode("list".into())))
        {
            return Err(CatalogError(format!(
                "{cli_name}: <{}> takes no default in this form. Fix: remove default.",
                arg.name
            )));
        }
    }
    Ok(())
}

fn effective_flags(command: &CommandDefinition) -> BTreeMap<String, FlagSpec> {
    let mut flags = BTreeMap::new();
    flags.insert(
        "json".into(),
        flag(
            FlagType::Boolean,
            "Print one JSON document on stdout instead of text.",
        ),
    );
    flags.insert(
        "help".into(),
        flag(FlagType::Boolean, "This command's help."),
    );
    if command.why.unwrap_or(if command.effect == Effect::Others {
        WhyRequirement::Required
    } else {
        WhyRequirement::None
    }) != WhyRequirement::None
    {
        let mut why = flag(
            FlagType::String,
            "Who asked you, and what they said, like \"Riley asked me to post the banner\"; it is logged with the action.",
        );
        why.required = Some(why_required(command));
        why.placeholder = Some(format!("\"{WHY_PLACEHOLDER}\""));
        flags.insert(WHY_FLAG.into(), why);
    }
    if command.effect == Effect::Others {
        flags.insert(
            "dry-run".into(),
            flag(
                FlagType::Boolean,
                "Show what it would do and who would see it, and do nothing.",
            ),
        );
    }
    flags.extend(command.flags.clone());
    flags
}

fn flag(kind: FlagType, description: &str) -> FlagSpec {
    FlagSpec {
        kind,
        description: description.into(),
        required: None,
        placeholder: None,
        values: None,
        min: None,
        max: None,
        stdin: None,
        unless: None,
        sensitive: None,
        repeat: None,
        default: None,
    }
}

fn why_required(command: &CommandDefinition) -> bool {
    command.why.unwrap_or(if command.effect == Effect::Others {
        WhyRequirement::Required
    } else {
        WhyRequirement::None
    }) == WhyRequirement::Required
}

fn has_unless(value: &Option<Value>) -> bool {
    match value {
        Some(Value::String(value)) => !value.is_empty(),
        Some(Value::Array(values)) => !values.is_empty(),
        _ => false,
    }
}

fn with_unless(description: &str, value: &Option<Value>) -> String {
    let values = match value {
        Some(Value::String(value)) => vec![value.as_str()],
        Some(Value::Array(values)) => values.iter().filter_map(Value::as_str).collect(),
        _ => Vec::new(),
    };
    if values.is_empty() {
        description.into()
    } else {
        format!("{description} Not needed with {}.", values.join(" or "))
    }
}

fn arg_usage(arg: &ArgSpec) -> String {
    let rest = match &arg.rest {
        Some(RestArgument::Enabled(true) | RestArgument::Mode(_)) => "...",
        _ => "",
    };
    let name = format!("<{}{rest}>", arg.name);
    if let Some(default) = &arg.default {
        format!("[{name}={default}]")
    } else if arg.required == Some(true) && !has_unless(&arg.unless) {
        name
    } else {
        format!("[{name}]")
    }
}

fn flag_usage(name: &str, spec: &FlagSpec) -> String {
    if spec.kind == FlagType::Boolean {
        return format!("--{name}");
    }
    let placeholder = spec.placeholder.clone().unwrap_or_else(|| match spec.kind {
        FlagType::Enum => spec
            .values
            .as_ref()
            .map(|values| values.join("|"))
            .unwrap_or_else(|| format!("<{name}>")),
        FlagType::Number => "<N>".into(),
        FlagType::List => format!("<{name},{name}>"),
        _ => format!("<{name}>"),
    });
    format!(
        "--{name} {placeholder}{}",
        if spec.repeat == Some(true) { "..." } else { "" }
    )
}
