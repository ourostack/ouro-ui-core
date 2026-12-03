use std::collections::HashSet;

use serde::Serialize;

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
pub struct ExitCode {
    pub code: i32,
    pub name: String,
    pub short: String,
    pub meaning: String,
}

pub const BASE_EXIT_CODES: [(i32, &str, &str, &str); 3] = [
    (0, "ok", "ok", "ok"),
    (1, "error", "error", "error: the message says what to do"),
    (
        2,
        "usage",
        "usage",
        "usage: a missing or wrong argument; nothing was done",
    ),
];

pub const FINDINGS_EXIT_CODE: (i32, &str, &str, &str) = (
    3,
    "findings",
    "findings",
    "findings: a check found a problem; its fix says what to do",
);

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExitCodeError(pub String);

impl std::fmt::Display for ExitCodeError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.0)
    }
}

impl std::error::Error for ExitCodeError {}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ExitTable {
    pub codes: Vec<ExitCode>,
}

impl Default for ExitTable {
    fn default() -> Self {
        Self::new(None).expect("the built-in exit table is valid")
    }
}

impl ExitTable {
    pub fn new(codes: Option<Vec<ExitCode>>) -> Result<Self, ExitCodeError> {
        let codes = codes.unwrap_or_else(|| {
            BASE_EXIT_CODES
                .iter()
                .map(|(code, name, short, meaning)| ExitCode {
                    code: *code,
                    name: (*name).into(),
                    short: (*short).into(),
                    meaning: (*meaning).into(),
                })
                .collect()
        });
        for (index, entry) in codes.iter().enumerate() {
            if entry.code != index as i32 {
                return Err(ExitCodeError(format!(
                    "exit codes: code {} is at position {index}. Fix: number the codes 0, 1, 2, ... with no gaps.",
                    entry.code
                )));
            }
            if let Some((_, name, _, _)) = BASE_EXIT_CODES.get(index)
                && entry.name != *name
            {
                return Err(ExitCodeError(format!(
                    "exit codes: code {index} is named \"{}\". Fix: name it \"{name}\", as every Ouro AX tool does.",
                    entry.name
                )));
            }
        }
        if codes.len() < BASE_EXIT_CODES.len() {
            return Err(ExitCodeError(
                "exit codes: the table needs 0 ok, 1 error and 2 usage. Fix: start from BASE_EXIT_CODES."
                    .into(),
            ));
        }
        let mut names = HashSet::new();
        if codes.iter().any(|entry| !names.insert(entry.name.as_str())) {
            return Err(ExitCodeError(
                "exit codes: two codes share a name. Fix: give each code its own name.".into(),
            ));
        }
        Ok(Self { codes })
    }

    pub fn code(&self, name: &str) -> Result<i32, ExitCodeError> {
        self.codes
            .iter()
            .find(|entry| entry.name == name)
            .map(|entry| entry.code)
            .ok_or_else(|| {
                let names = self
                    .codes
                    .iter()
                    .map(|entry| entry.name.as_str())
                    .collect::<Vec<_>>()
                    .join(", ");
                ExitCodeError(format!(
                    "exit codes: no code named \"{name}\". Fix: one of {names}."
                ))
            })
    }

    pub fn has(&self, name: &str) -> bool {
        self.codes.iter().any(|entry| entry.name == name)
    }

    pub fn line(&self) -> String {
        format!(
            "Exit codes: {}.",
            self.codes
                .iter()
                .map(|entry| format!("{} {}", entry.code, entry.short))
                .collect::<Vec<_>>()
                .join(", ")
        )
    }
}
