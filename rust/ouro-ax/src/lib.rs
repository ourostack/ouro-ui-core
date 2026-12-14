mod catalog;
mod dispatch;
mod exit_codes;
pub mod help;
mod json;
mod mcp;
mod outcome;
mod problem;
pub mod wait;
mod work_event;

pub use catalog::{
    ArgSpec, CatalogError, CliCatalog, CliDefinition, CommandDefinition, Effect, EffectHeadings,
    FlagSpec, FlagType, RestArgument, WHY_FLAG, WHY_PLACEHOLDER, WhyRequirement,
};
pub use dispatch::{CliOutput, CommandRegistry, RunContext};
pub use exit_codes::{BASE_EXIT_CODES, ExitCode, ExitCodeError, ExitTable, FINDINGS_EXIT_CODE};
pub use json::{canonical_json, pretty_json};
pub use mcp::{
    MCP_CAPABILITIES_KEY, MCP_VERSION_KEY, McpAnnotations, McpServer, McpTool, PROTOCOL_VERSIONS,
    serve_mcp,
};
pub use outcome::{
    Audience, AxRef, DEFAULT_OUTCOME_EXITS, NextStep, OUTCOME_STATES, OUTCOME_VERSION, Outcome,
    OutcomeDraft, OutcomeHuman, OutcomeState, OutcomeValidation, Postcondition, Receipt,
    is_generic_audience, is_outcome, next_step, outcome, outcome_exit, outcome_text,
    validate_outcome,
};
pub use problem::{
    AxErrorBody, AxErrorShape, AxProblem, command_line, did_you_mean, error_json, error_line,
    error_message, shell_word,
};
pub use wait::{
    AxEvent, CancellationToken, DEFAULT_WAIT_EXITS, Fresh, WAIT_FLAGS, WAIT_STATES, WAIT_VERSION,
    Wait, WaitExits, WaitFields, WaitFlag, WaitForOptions, WaitRead, WaitState, WaitValidation,
    format_duration, is_wait, parse_duration, validate_wait, wait, wait_exit, wait_for, wait_text,
};
pub use work_event::{
    PRESS_ORIGINS, PressOrigin, WORK_EVENT_VERSION, WORK_KINDS, WorkActor, WorkEvent,
    WorkEventContext, WorkEventProblem, WorkFold, WorkKind, actor_of, check_work_event, fold_work,
    work_event_of,
};
