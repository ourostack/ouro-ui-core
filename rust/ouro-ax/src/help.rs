//! Catalog-backed text and JSON help for Ouro AX CLIs.
//!
//! This module deliberately derives every public help view from `CliCatalog`.
//! It mirrors the shape of the upstream TypeScript `help.ts` so Rust callers
//! can use the same help fields and command-first presentation.

use serde_json::Value;

use crate::{
    ArgSpec, CliCatalog, Effect, FlagSpec, FlagType, RestArgument, WHY_FLAG, WHY_PLACEHOLDER,
    WhyRequirement,
};

pub const DEFAULT_WIDTH: usize = 100;
pub const COL: usize = 34;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct OverviewOptions {
    pub width: Option<usize>,
    pub others_note: Option<String>,
    pub footer: Option<Vec<String>>,
}

/// Wrap text at `width`, keeping indentation on every line. Long words stay whole.
pub fn wrap(text: &str, indent: usize, first: Option<usize>, width: Option<usize>) -> Vec<String> {
    let width = width.unwrap_or(DEFAULT_WIDTH);
    let first = first.unwrap_or(indent);
    let mut lines = Vec::new();
    let mut line = " ".repeat(first);
    let mut empty = true;

    for word in text.split_whitespace() {
        if !empty && line.len() + 1 + word.len() > width {
            lines.push(line);
            line = " ".repeat(indent);
            empty = true;
        }
        if !empty {
            line.push(' ');
        }
        line.push_str(word);
        empty = false;
    }
    lines.push(line);
    lines
}

pub fn arg_usage(arg: &ArgSpec) -> String {
    let rest = match arg.rest {
        Some(RestArgument::Enabled(true) | RestArgument::Mode(_)) => "...",
        _ => "",
    };
    let name = format!("<{}{rest}>", arg.name);
    if arg.default.is_some() {
        format!("[{name}={}]", arg.default.as_deref().unwrap_or(""))
    } else if arg.required == Some(true) && !has_unless(&arg.unless) {
        name
    } else {
        format!("[{name}]")
    }
}

pub fn flag_usage(name: &str, spec: &FlagSpec) -> String {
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

fn why_required(command: &crate::CommandDefinition) -> bool {
    command.why.unwrap_or(if command.effect == Effect::Others {
        WhyRequirement::Required
    } else {
        WhyRequirement::None
    }) == WhyRequirement::Required
}

fn effective_flags(command: &crate::CommandDefinition) -> Vec<(String, FlagSpec)> {
    let mut flags = std::collections::BTreeMap::<String, FlagSpec>::new();
    flags.insert(
        "json".into(),
        FlagSpec {
            kind: FlagType::Boolean,
            description: "Print one JSON document on stdout instead of text.".into(),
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
        },
    );
    flags.insert(
        "help".into(),
        FlagSpec {
            kind: FlagType::Boolean,
            description: "This command's help.".into(),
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
        },
    );
    if command.why.unwrap_or(if command.effect == Effect::Others {
        WhyRequirement::Required
    } else {
        WhyRequirement::None
    }) != WhyRequirement::None
    {
        let mut why = FlagSpec {
            kind: FlagType::String,
            description: "Who asked you, and what they said, like \"Riley asked me to post the banner\"; it is logged with the action.".into(),
            required: Some(why_required(command)),
            placeholder: Some(format!("\"{WHY_PLACEHOLDER}\"")),
            values: None,
            min: None,
            max: None,
            stdin: None,
            unless: None,
            sensitive: None,
            repeat: None,
            default: None,
        };
        if command.why == Some(WhyRequirement::Optional) {
            why.required = Some(false);
        }
        flags.insert(WHY_FLAG.into(), why);
    }
    if command.effect == Effect::Others {
        flags.insert(
            "dry-run".into(),
            FlagSpec {
                kind: FlagType::Boolean,
                description: "Preview the action without doing it.".into(),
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
            },
        );
    }
    for (name, spec) in &command.flags {
        flags.insert(name.clone(), spec.clone());
    }
    flags.into_iter().collect()
}

pub fn usage_of(catalog: &CliCatalog, command: &crate::CommandDefinition) -> String {
    let mut parts = Vec::new();
    if catalog.default_command.as_deref() != Some(&command.name) {
        parts.extend(command.name.split_whitespace().map(str::to_string));
    }
    for arg in &command.args {
        parts.push(arg_usage(arg));
    }
    let flags = effective_flags(command);
    for (name, spec) in &flags {
        if matches!(name.as_str(), "json" | "help") {
            continue;
        }
        if spec.required == Some(true) {
            parts.push(flag_usage(name, spec));
        }
    }
    for (name, spec) in &flags {
        if matches!(name.as_str(), "json" | "help") || spec.required == Some(true) {
            continue;
        }
        parts.push(format!("[{}]", flag_usage(name, spec)));
    }
    std::iter::once(catalog.name.as_str())
        .chain(parts.iter().map(String::as_str))
        .collect::<Vec<_>>()
        .join(" ")
}

pub(crate) fn invocation(catalog: &CliCatalog, command: &crate::CommandDefinition) -> String {
    if catalog.single {
        catalog.name.clone()
    } else {
        format!("{} {}", catalog.name, command.name)
    }
}

fn columns(left: &str, text: &str, width: usize) -> Vec<String> {
    if left.len() + 4 < COL {
        let wrapped = wrap(text, COL, Some(COL), Some(width));
        let mut out = Vec::new();
        if let Some(head) = wrapped.first() {
            out.push(format!("  {left:<COL$}{}", &head[COL..]));
        }
        out.extend(wrapped.into_iter().skip(1));
        out
    } else {
        let mut out = wrap(left, 4, Some(2), Some(width));
        out.extend(wrap(text, COL, Some(COL), Some(width)));
        out
    }
}

fn arg_lines(
    catalog: &CliCatalog,
    command: &crate::CommandDefinition,
    width: usize,
) -> Vec<String> {
    let mut lines = Vec::new();
    for arg in &command.args {
        let mut text = with_unless(&arg.description, &arg.unless);
        if let Some(source) = &arg.source {
            text.push_str(&format!(" \"{} {}\" lists them.", catalog.name, source));
        }
        if arg.stdin == Some(true) {
            text.push_str(" \"-\" reads it from stdin.");
        }
        lines.extend(columns(&arg_usage(arg), &text, width));
    }
    lines
}

pub fn flag_lines(
    catalog: &CliCatalog,
    command: &crate::CommandDefinition,
    width: Option<usize>,
) -> Vec<String> {
    let width = width.unwrap_or(DEFAULT_WIDTH);
    let mut lines = Vec::new();
    for (name, spec) in effective_flags(command) {
        if matches!(name.as_str(), "json" | "help") || catalog.name.is_empty() {
            continue;
        }
        let mut text = spec.description.clone();
        if let Some(default) = &spec.default {
            text.push_str(&format!(" (default: {default})"));
        }
        if spec.required == Some(true) {
            if let Some(unless) = &spec.unless {
                let alternatives = match unless {
                    Value::String(value) => vec![format!("--{value}")],
                    Value::Array(values) => values
                        .iter()
                        .filter_map(Value::as_str)
                        .map(|value| format!("--{value}"))
                        .collect(),
                    _ => Vec::new(),
                };
                if alternatives.is_empty() {
                    text.push_str(" Required.");
                } else {
                    text.push_str(&format!(" Required unless {}.", alternatives.join(" or ")));
                }
            } else {
                text.push_str(" Required.");
            }
        }
        if spec.repeat == Some(true) {
            text.push_str(" Repeat it for each value.");
        }
        if spec.stdin == Some(true) {
            text.push_str(" \"-\" reads it from stdin.");
        }
        lines.extend(columns(&flag_usage(&name, &spec), &text, width));
    }
    lines
}

pub fn definition_lines(
    catalog: &CliCatalog,
    command: &crate::CommandDefinition,
    width: Option<usize>,
) -> Vec<String> {
    let width = width.unwrap_or(DEFAULT_WIDTH);
    let mut lines = vec!["Definition".to_string()];
    lines.extend(wrap(
        &format!("{} {}", catalog.name, usage_of(catalog, command)),
        4,
        Some(2),
        Some(width),
    ));
    lines.extend(arg_lines(catalog, command, width));
    lines.extend(flag_lines(catalog, command, Some(width)));
    lines
}

pub fn render_command(
    catalog: &CliCatalog,
    command: &crate::CommandDefinition,
    width: Option<usize>,
) -> String {
    let width = width.unwrap_or(DEFAULT_WIDTH);
    let mut lines = Vec::new();
    if command.effect == Effect::Others {
        lines.extend(wrap(
            &format!(
                "{}: run it only when a human asked you to, with --{WHY_FLAG}.",
                catalog.headings.others
            ),
            0,
            Some(0),
            Some(width),
        ));
        lines.push(String::new());
    }
    if let Some(needs) = &command.needs {
        lines.extend(wrap(
            &format!(
                "Needs the {needs} switch, which only the person turns on. Refused while it is off."
            ),
            0,
            Some(0),
            Some(width),
        ));
        lines.push(String::new());
    }
    lines.extend(wrap(
        &format!("{}: {}", invocation(catalog, command), command.summary),
        2,
        Some(0),
        Some(width),
    ));
    lines.push(String::new());
    lines.extend(definition_lines(catalog, command, Some(width)));
    if let Some(output) = &command.output {
        lines.push(String::new());
        lines.push("--json".into());
        lines.extend(wrap(output, 4, Some(2), Some(width)));
    }
    if !command.examples.is_empty() {
        lines.push(String::new());
        lines.push("Examples".into());
        lines.extend(
            command
                .examples
                .iter()
                .map(|example| format!("  {example}")),
        );
    }
    lines.push(String::new());
    lines.extend(wrap(&catalog.exits.line(), 0, Some(0), Some(width)));
    lines.push(String::new());
    lines.join("\n")
}

fn overview_rows(catalog: &CliCatalog, effect: Effect) -> Vec<(String, String)> {
    let mut rows = Vec::new();
    for command in &catalog.commands {
        if command.hidden == Some(true) || catalog.default_command.as_deref() == Some(&command.name)
        {
            continue;
        }
        if command.effect != effect {
            continue;
        }
        let head = command
            .name
            .split_whitespace()
            .next()
            .unwrap_or(&command.name);
        let name = if command.name.contains(' ') {
            head
        } else {
            &command.name
        };
        if !rows.iter().any(|(existing, _)| existing == name) {
            rows.push((name.to_string(), command.summary.clone()));
        }
    }
    rows
}

fn default_lines(
    catalog: &CliCatalog,
    command: &crate::CommandDefinition,
    width: usize,
) -> Vec<String> {
    let usage = usage_of(catalog, command);
    let mut lines = columns(&usage, &command.summary, width);
    lines.extend(arg_lines(catalog, command, width));
    lines.extend(flag_lines(catalog, command, Some(width)));
    lines
}

pub fn render_overview(catalog: &CliCatalog, options: &OverviewOptions) -> String {
    let width = options.width.unwrap_or(DEFAULT_WIDTH);
    let footer = options.footer.clone().unwrap_or_else(|| {
        let mut lines = wrap(
            &format!(
                "Output: --json on every command. {} Errors: one line that says what to do instead.",
                catalog.exits.line()
            ),
            0,
            Some(0),
            Some(width),
        );
        lines.push(format!(
            "Details: {}",
            if catalog.single {
                format!("{} --help", catalog.name)
            } else {
                format!("{} help <command>", catalog.name)
            }
        ));
        lines
    });

    if catalog.single {
        if let Some(command) = catalog.commands.first() {
            let heading = if command.effect == Effect::Others {
                format!(
                    "{}{}",
                    catalog.headings.others,
                    options.others_note.as_deref().unwrap_or("")
                )
            } else {
                catalog.headings.private.clone()
            };
            let mut lines = catalog.about.clone();
            lines.push(String::new());
            lines.push(heading);
            lines.extend(columns(
                &usage_of(catalog, command),
                &command.summary,
                width,
            ));
            lines.push(String::new());
            lines.extend(footer);
            lines.push(String::new());
            return lines.join("\n");
        }
    }

    let mine = overview_rows(catalog, Effect::Private);
    let theirs = overview_rows(catalog, Effect::Others);
    let pad = mine
        .iter()
        .chain(theirs.iter())
        .map(|(name, _)| name.len())
        .max()
        .unwrap_or(0)
        + 2;
    let mut lines = catalog.about.clone();
    lines.push(String::new());
    lines.push(catalog.headings.private.clone());
    if let Some(default) = catalog
        .default_command
        .as_deref()
        .and_then(|name| catalog.command(name))
    {
        if default.effect == Effect::Private && default.hidden != Some(true) {
            lines.extend(default_lines(catalog, default, width));
        }
    }
    for (name, summary) in &mine {
        lines.extend(column_row(name, summary, pad, width));
    }
    lines.push(String::new());
    lines.push(format!(
        "{}{}",
        catalog.headings.others,
        options.others_note.as_deref().unwrap_or("")
    ));
    if let Some(default) = catalog
        .default_command
        .as_deref()
        .and_then(|name| catalog.command(name))
    {
        if default.effect == Effect::Others && default.hidden != Some(true) {
            lines.extend(default_lines(catalog, default, width));
        }
    }
    for (name, summary) in &theirs {
        lines.extend(column_row(name, summary, pad, width));
    }
    let needing = catalog
        .commands
        .iter()
        .filter_map(|command| command.needs.as_ref().map(|name| (name, &command.name)))
        .fold(
            std::collections::BTreeMap::<&str, Vec<&str>>::new(),
            |mut out, (need, name)| {
                out.entry(need).or_default().push(name);
                out
            },
        );
    if !needing.is_empty() {
        lines.push(String::new());
        let text = needing
            .iter()
            .map(|(name, commands)| format!("{name} ({})", commands.join(", ")))
            .collect::<Vec<_>>()
            .join("; ");
        lines.extend(wrap(
            &format!("Needs a switch only the person turns on: {text}. Refused while it is off."),
            0,
            Some(0),
            Some(width),
        ));
    }
    lines.push(String::new());
    lines.extend(footer);
    lines.push(String::new());
    lines.join("\n")
}

fn column_row(name: &str, summary: &str, pad: usize, width: usize) -> Vec<String> {
    let wrapped = wrap(summary, pad + 3, Some(pad + 3), Some(width));
    let mut out = Vec::new();
    if let Some(first) = wrapped.first() {
        out.push(format!("  {name:<pad$}{}", &first[pad + 3..]));
    }
    out.extend(wrapped.into_iter().skip(1));
    out
}

pub fn input_schema(catalog: &CliCatalog, command: &crate::CommandDefinition) -> Value {
    command_manifest(catalog, command)["inputSchema"].clone()
}

pub fn command_manifest(catalog: &CliCatalog, command: &crate::CommandDefinition) -> Value {
    catalog.help_json()["commands"]
        .as_array()
        .and_then(|commands| commands.iter().find(|item| item["name"] == command.name))
        .cloned()
        .expect("command must belong to this catalog")
}

pub fn help_json(catalog: &CliCatalog) -> Value {
    catalog.help_json()
}

pub fn command_help_json(catalog: &CliCatalog, name: &str) -> Option<Value> {
    catalog
        .command(name)
        .map(|command| command_manifest(catalog, command))
}
