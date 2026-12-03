use ouro_ax::help;
use ouro_ax::{CliDefinition, ExitTable};
use serde_json::json;

pub use ouro_ax::{
    ArgSpec, CliCatalog, CommandDefinition, Effect, FlagSpec, FlagType, RestArgument, WHY_FLAG,
    WHY_PLACEHOLDER, WhyRequirement,
};

fn fixture() -> CliCatalog {
    CliCatalog::define(CliDefinition {
        name: "tool".into(),
        about: vec!["The interface.".into()],
        command: None,
        commands: Some(vec![
            CommandDefinition {
                name: "send".into(),
                aliases: vec!["post".into()],
                summary: "Send a message.".into(),
                effect: Effect::Others,
                needs: None,
                read_only: None,
                why: Some(WhyRequirement::Required),
                args: vec![ArgSpec {
                    name: "conversation".into(),
                    description: "Where the message goes.".into(),
                    required: Some(true),
                    rest: None,
                    stdin: None,
                    unless: None,
                    source: None,
                    missing: None,
                    values: None,
                    default: None,
                    cli_only: None,
                }],
                flags: Default::default(),
                examples: vec!["tool send design --why Riley asked".into()],
                output: Some("a typed outcome".into()),
                hidden: None,
                streams: None,
                protocol: None,
                loose: None,
                plan: Some(true),
                runs: true,
            },
            CommandDefinition {
                name: "status".into(),
                aliases: vec![],
                summary: "Read the fixture status.".into(),
                effect: Effect::Private,
                read_only: Some(true),
                needs: None,
                why: None,
                args: vec![],
                flags: Default::default(),
                examples: vec![],
                output: Some("a status object".into()),
                hidden: None,
                streams: None,
                protocol: None,
                loose: None,
                plan: None,
                runs: true,
            },
        ]),
        headings: None,
        exits: Some(ExitTable::default()),
    })
    .expect("fixture catalog")
}

#[test]
fn wraps_every_line_and_keeps_long_words() {
    assert_eq!(
        help::wrap("a very-long-token remains whole", 4, Some(2), Some(12)),
        vec!["  a", "    very-long-token", "    remains", "    whole"]
    );
}

#[test]
fn renders_catalog_overview_under_effect_headings() {
    let text = help::render_overview(
        &fixture(),
        &help::OverviewOptions {
            width: Some(100),
            ..Default::default()
        },
    );
    assert!(text.contains("The interface."));
    assert!(text.contains("Only you see these"));
    assert!(text.contains("  status"));
    assert!(text.contains("Other people see these"));
    assert!(text.contains("  send"));
    assert!(text.contains("tool help <command>"));
}

#[test]
fn renders_actionable_command_help_from_definition() {
    let catalog = fixture();
    let command = catalog.command("send").expect("send command");
    let text = help::render_command(&catalog, command, Some(100));
    assert!(text.contains("run it only when a human asked you to"));
    assert!(text.contains("tool send"));
    assert!(text.contains("<conversation>"));
    assert!(text.contains("--why"));
    assert!(text.contains("--json"));
    assert!(text.contains("a typed outcome"));
    assert!(text.contains("Exit codes:"));
}

#[test]
fn per_command_json_matches_catalog_manifest() {
    let catalog = fixture();
    let manifest = help::command_help_json(&catalog, "post").expect("alias manifest");
    assert_eq!(manifest["name"], "send");
    assert_eq!(manifest["effect"], "others");
    assert_eq!(manifest["needsWhy"], true);
    assert_eq!(manifest["dryRun"], true);
    assert_eq!(
        manifest["usage"],
        "tool send <conversation> --why \"<who asked you, and what they said>\" [--dry-run]"
    );
    assert_eq!(
        manifest["inputSchema"]["required"],
        json!(["conversation", "why"])
    );
}

#[test]
fn help_json_uses_the_catalog_output() {
    let catalog = fixture();
    let manifest = help::help_json(&catalog);
    assert_eq!(manifest["tool"], "tool");
    assert_eq!(manifest["commands"].as_array().unwrap().len(), 2);
    assert_eq!(manifest["exitCodes"][0]["code"], 0);
}

#[test]
fn each_command_projection_matches_overview_including_false_plan() {
    let mut catalog = fixture();
    catalog.commands[0].plan = Some(false);
    let overview = catalog.help_json();
    for (index, command) in catalog.commands.iter().enumerate() {
        let manifest = help::command_help_json(&catalog, &command.name).unwrap();
        assert_eq!(manifest, overview["commands"][index]);
        assert_eq!(
            help::input_schema(&catalog, command),
            manifest["inputSchema"]
        );
    }
    assert_eq!(overview["commands"][0]["dryRun"], false);
}
