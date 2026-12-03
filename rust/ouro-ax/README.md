# Ouro AX for Rust

The `ouro-ax` crate contains the Rust catalog, command registry, help, errors,
outcomes and waits ([source](src/lib.rs)). The registry owns the catalog used
to validate and dispatch commands. An adopter supplies handlers and, for
commands naming a person-owned switch, a switch check.

## Install

```toml
[dependencies]
ouro-ax = { git = "https://github.com/ourostack/ouro-ui-core", tag = "REPLACE_WITH_FIRST_RUST_RELEASE_TAG" }
serde_json = "1"
```

Replace the placeholder with the first release tag that actually includes this
crate; `v1.12.0` predates it. Pin a real release before building.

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

```sh
cargo run --manifest-path rust/ouro-ax/Cargo.toml --features conformance-fixture --bin ouro-ax-example -- watch --wait --timeout 0ms --json
cargo test --manifest-path rust/ouro-ax/Cargo.toml --features conformance-fixture --locked
```

`CommandRegistry::call` accepts MCP-shaped JSON input; it is not an MCP
transport. `run_cli` returns captured output instead of reading stdin or writing
process streams. Commands that consume stdin need an adopter-provided adapter;
`-` is refused by this adapter for stdin-enabled inputs.
