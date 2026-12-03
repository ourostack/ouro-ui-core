# `ouro-ax`

`ouro-ax` is the Rust command catalog and runtime contract for Ouro AX. It exposes one serializable catalog for CLI help and MCP listing, dispatches typed command inputs, and returns a consistent JSON outcome.

After a core release containing `ouro-ax` is published, pin that release tag:

```toml
[dependencies]
ouro-ax = { git = "https://github.com/ourostack/ouro-ui-core", tag = "vX.Y.Z" }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
```

A binary can declare two typed commands and use the same registry to serve its command catalog:

```rust
use ouro_ax::{Command, CommandSpec, Effect, Problem, Registry, Wait};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

#[derive(Deserialize)]
struct GreetInput {
    name: String,
}

#[derive(Serialize)]
struct GreetOutput {
    message: String,
}

fn main() -> Result<(), Problem> {
    let registry = Registry::new(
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
                |input: GreetInput, _wait| {
                    Ok(GreetOutput {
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
    )?;

    println!("{}", registry.help(None).expect("catalog help"));
    let outcome = registry.call("greet", json!({"name":"Ari"}), Wait::Unbounded);
    println!("{}", outcome.to_json().expect("JSON outcome"));
    Ok(())
}
```

## Public API

- Types: `Effect`, `CommandSpec`, `Catalog`, `Wait`, `ExitCode`, `Problem`, `OutcomeState`, `Outcome`, `Command`, and `Registry`.
- `CommandSpec::new` and `CommandSpec::read_only` declare command metadata.
- `Command::new` binds that metadata to a typed handler; `Command::spec` returns the metadata.
- `Catalog::new`, `Catalog::list`, `Catalog::find`, and `Catalog::to_json` validate and expose the serializable catalog.
- `Registry::new`, `Registry::catalog`, `Registry::call`, `Registry::help`, and `Registry::help_json` provide dispatch and text/JSON help.
- `Wait::parse` and `Wait::from_cli` parse `--wait` into `Wait::Unbounded` or `Wait::Timeout(Duration)`.
- `Problem::new`, `Problem::usage`, and `Problem::with_fix` create command problems; `ExitCode::value` returns process status.
- `Outcome::to_json` serializes results. The free function `help_json` builds the standard catalog help JSON value.

`Registry::catalog()` is the MCP-facing listing source. MCP servers can serialize its `Catalog`, list its `CommandSpec`s, and dispatch tool calls through `Registry::call`; calls use a typed `Wait` value and return an `Outcome`.

The CLI help is generated from the same catalog. `--json` command results use the `outcome/1` envelope; `--json` help uses `help/1`. `--wait` accepts non-negative integer durations with `ms`, `s`, `m`, or `h` units.
