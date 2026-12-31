# Ouro AX for Rust

The `ouro-ax` crate contains the Rust catalog, command registry, help, errors,
outcomes and waits ([source](src/lib.rs)). The registry owns the catalog used
to validate and dispatch commands. An adopter supplies handlers and, for
commands naming a person-owned switch, a switch check.

## Install

```toml
[dependencies]
ouro-ax = { git = "https://github.com/ourostack/ouro-ui-core", tag = "v1.18.28" }
serde_json = "1"
```

`v1.14.0` is the first release that includes the MCP server and work events.

## Two commands

This binary registers `status` and `echo`, and renders either text or JSON:

```rust
use ouro_ax::{CliCatalog, CliDefinition, CommandDefinition, CommandRegistry};
use serde_json::json;

fn main() {
    let commands: Vec<CommandDefinition> = serde_json::from_value(json!([
        {"name":"status", "summary":"Read status", "effect":"private"},
        {"name":"echo", "summary":"Echo a word", "effect":"private",
         "args":[{"name":"word","description":"The word","required":true}]}
    ])).unwrap();
    let catalog = CliCatalog::define(CliDefinition {
        name: "example".into(), about: vec!["Example AX CLI".into()],
        command: None, commands: Some(commands), headings: None, exits: None,
    }).unwrap();
    let mut cli = CommandRegistry::new(catalog).unwrap();
    cli.register("status", |_| Ok(json!({"status":"ok"}))).unwrap();
    cli.register("echo", |input| Ok(input["word"].clone())).unwrap();
    let output = cli.run_cli(&std::env::args().skip(1).collect::<Vec<_>>());
    print!("{}", output.stdout);
    eprint!("{}", output.stderr);
    std::process::exit(output.exit);
}
```

For a runnable `--wait --timeout` example, see
[`examples/two_commands.rs`](examples/two_commands.rs). Its `watch` handler
simulates a timeout; it is not an event source. The library's `wait_for`
accepts an adopter's event reader, clock and sleep functions
([tests](tests/wait.rs)).
The deadline is checked around each read, but cannot interrupt a read or sleep
future that never completes. Adopters must bound those futures themselves.

## A reason is optional

`--why` never stops a command. When a call leaves it out, or it is blank, the
handler's input has no `why`, and the receipt says no reason was given.

If you used `WhyRequirement::Required`, which is gone:

- Remove `why: Some(WhyRequirement::Required)`, and `"why": "required"` from a
  definition you load as JSON; neither is accepted now.
- Read the reason with `input["why"].as_str()` and keep `None` when it is
  absent. Code that unwraps it panics on a call without one.
- Expect `needsWhy: false` in `help --json`.

## MCP server

Serve the registry's catalog over newline-delimited JSON-RPC on stdin/stdout:

```rust
use std::io;
use ouro_ax::{CommandRegistry, McpServer};

fn serve(registry: &CommandRegistry) -> io::Result<()> {
    McpServer::new(registry).serve(io::stdin().lock(), io::stdout().lock())
}
```

`McpServer` lists non-hidden, non-loose, non-streaming commands as tools and
dispatches calls through `CommandRegistry::call`; a listed command without a
run handler returns `not-runnable` when called. `serve_mcp` is the equivalent
free function.
For action attribution, `work_event_of` maps outcomes to `work-event/1`;
`check_work_event` validates an event and `fold_work` summarizes events by
target.

A person's event may carry `origin`, how their press arrived: `pointer`, `keyboard` or `assistive-technology` (`PRESS_ORIGINS`, the action model's names). `work_event_of` takes it from `WorkEventContext::origin`, and `check_work_event` refuses an unknown value and an origin on an agent's event ([tests](tests/work_event.rs)). An origin is a hint, not proof that a person acted.

```sh
cargo run --manifest-path rust/ouro-ax/Cargo.toml --features conformance-fixture --bin ouro-ax-example -- watch --wait --timeout 0ms --json
cargo test --manifest-path rust/ouro-ax/Cargo.toml --features conformance-fixture --locked
```

`run_cli` returns captured output instead of reading stdin or writing process
streams. Commands that consume stdin need an adopter-provided adapter; `-` is
refused by this adapter for stdin-enabled inputs.
