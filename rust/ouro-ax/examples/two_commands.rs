use std::time::Duration;

use ouro_ax::{
    AxErrorShape, AxProblem, CliCatalog, CliDefinition, CommandDefinition, CommandRegistry,
    WaitFields, WaitState, next_step, parse_duration, wait,
};
use serde_json::json;

fn main() {
    let commands: Vec<CommandDefinition> = serde_json::from_value(json!([
        {"name":"status", "summary":"Read status", "effect":"private"},
        {"name":"watch", "summary":"Wait for an event", "effect":"private",
         "flags":{
           "wait":{"type":"boolean","description":"Wait for an event"},
           "timeout":{"type":"string","description":"Maximum wait duration","default":"1s"}
         }}
    ]))
    .unwrap();
    let catalog = CliCatalog::define(CliDefinition {
        name: "example".into(),
        about: vec!["Example AX CLI".into()],
        command: None,
        commands: Some(commands),
        headings: None,
        exits: None,
    })
    .unwrap();
    let mut cli = CommandRegistry::new(catalog).unwrap();
    cli.register("status", |_| Ok(json!({"status":"ok"})))
        .unwrap();
    cli.register("watch", |input| {
        if input["wait"] != true {
            return Ok(json!({"status":"not waiting"}));
        }
        let duration = input["timeout"]
            .as_str()
            .and_then(parse_duration)
            .filter(|ms| *ms <= 1000)
            .ok_or_else(|| {
                AxProblem::new(AxErrorShape {
                    code: "bad-timeout".into(),
                    exit: 2,
                    thing: "--timeout".into(),
                    problem: "use a duration up to 1s".into(),
                    fix: Some("example watch --wait --timeout 1s".into()),
                    precise_failure: None,
                })
            })?;
        std::thread::sleep(Duration::from_millis(duration));
        let mut fields =
            WaitFields::new("an event", WaitState::TimedOut, "2026-01-01T00:00:00.000Z");
        fields.resume = Some(next_step("example watch --wait --timeout 1s", "wait again"));
        Ok(serde_json::to_value(wait(fields)).unwrap())
    })
    .unwrap();
    let output = cli.run_cli(&std::env::args().skip(1).collect::<Vec<_>>());
    print!("{}", output.stdout);
    eprint!("{}", output.stderr);
    std::process::exit(output.exit);
}
