use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AxErrorShape {
    pub code: String,
    pub exit: i32,
    pub thing: String,
    pub problem: String,
    pub fix: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub precise_failure: Option<String>,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct AxErrorBody {
    #[serde(flatten)]
    pub shape: AxErrorShape,
    pub message: String,
}

#[derive(Clone, Debug, PartialEq)]
pub struct AxProblem {
    pub shape: AxErrorShape,
    pub message: String,
}

impl AxProblem {
    pub fn new(shape: AxErrorShape) -> Self {
        let message = error_message(&shape);
        Self { shape, message }
    }

    pub fn exit(&self) -> i32 {
        self.shape.exit
    }
}

impl std::fmt::Display for AxProblem {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for AxProblem {}

pub fn error_message(shape: &AxErrorShape) -> String {
    let head = format!("{}: {}.", shape.thing, sentence(&shape.problem));
    match &shape.fix {
        Some(fix) => format!("{head} Fix: {}.", sentence(fix)),
        None => head,
    }
}

pub fn error_line(tool: &str, shape: &AxErrorShape) -> String {
    let message = if shape.thing == tool {
        let without_thing = AxErrorShape {
            thing: String::new(),
            ..shape.clone()
        };
        error_message(&without_thing)
            .strip_prefix(": ")
            .unwrap_or("")
            .to_string()
    } else {
        error_message(shape)
    };
    format!("{tool}: {}", one_line(&message))
}

pub fn error_json(shape: &AxErrorShape) -> Value {
    let mut body = serde_json::to_value(shape).expect("error shape serializes");
    body.as_object_mut()
        .expect("error shape serializes to an object")
        .insert("message".into(), Value::String(error_message(shape)));
    json!({ "error": body })
}

pub fn shell_word(word: &str) -> String {
    let placeholder =
        word.starts_with('<') && word.ends_with('>') && !word.chars().any(char::is_whitespace);
    if placeholder
        || (!word.is_empty()
            && word
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "_./:@#,=+-".contains(c)))
    {
        return word.to_string();
    }
    let mut quoted = String::with_capacity(word.len() + 2);
    quoted.push('"');
    for character in word.chars() {
        if matches!(character, '"' | '\\' | '$' | '`') {
            quoted.push('\\');
        }
        quoted.push(character);
    }
    quoted.push('"');
    quoted
}

pub fn command_line(words: &[impl AsRef<str>]) -> String {
    words
        .iter()
        .map(|word| shell_word(word.as_ref()))
        .collect::<Vec<_>>()
        .join(" ")
}

pub fn did_you_mean(word: &str, candidates: &[impl AsRef<str>]) -> Option<String> {
    if word.is_empty() {
        return None;
    }
    let max_edits = (word.chars().count() / 3).clamp(1, 2);
    let mut best: Option<(usize, String)> = None;
    for candidate in candidates {
        let candidate = candidate.as_ref();
        let distance = damerau_levenshtein(word, candidate);
        if distance <= max_edits
            && best
                .as_ref()
                .is_none_or(|(best_distance, _)| distance < *best_distance)
        {
            best = Some((distance, candidate.to_string()));
        }
    }
    if let Some((_, candidate)) = best {
        return Some(candidate);
    }
    let prefixes = candidates
        .iter()
        .map(AsRef::as_ref)
        .filter(|candidate| candidate.starts_with(word) || word.starts_with(candidate))
        .collect::<Vec<_>>();
    (prefixes.len() == 1).then(|| prefixes[0].to_string())
}

fn sentence(text: &str) -> String {
    text.trim_end_matches(|c: char| c == '.' || c.is_whitespace())
        .trim()
        .to_string()
}

fn one_line(text: &str) -> String {
    let mut result = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(character) = chars.next() {
        if character == '\r' || character == '\n' {
            while result.chars().last().is_some_and(char::is_whitespace) {
                result.pop();
            }
            while chars
                .peek()
                .is_some_and(|next| *next == '\r' || *next == '\n')
            {
                chars.next();
            }
            while chars.peek().is_some_and(|next| next.is_whitespace()) {
                chars.next();
            }
            result.push(' ');
        } else {
            result.push(character);
        }
    }
    result
}

fn damerau_levenshtein(a: &str, b: &str) -> usize {
    let a = a.chars().collect::<Vec<_>>();
    let b = b.chars().collect::<Vec<_>>();
    let mut rows = vec![vec![0; b.len() + 1]; a.len() + 1];
    for (i, row) in rows.iter_mut().enumerate() {
        row[0] = i;
    }
    for (j, cell) in rows[0].iter_mut().enumerate() {
        *cell = j;
    }
    for i in 1..=a.len() {
        for j in 1..=b.len() {
            rows[i][j] = (rows[i - 1][j] + 1)
                .min(rows[i][j - 1] + 1)
                .min(rows[i - 1][j - 1] + usize::from(a[i - 1] != b[j - 1]));
            if i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1] {
                rows[i][j] = rows[i][j].min(rows[i - 2][j - 2] + 1);
            }
        }
    }
    rows[a.len()][b.len()]
}
