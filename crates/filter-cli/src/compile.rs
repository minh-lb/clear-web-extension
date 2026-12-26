use crate::{Parsed, parse};
use serde::Serialize;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

pub const MAX_BYTES: usize = 20 * 1024 * 1024;
pub const MAX_LINES: usize = 500_000;
pub const MAX_CORE: usize = 30_000;
#[derive(Clone, Debug)]
pub struct SourceInput {
    pub id: String,
    pub revision: String,
    pub license: String,
    pub text: String,
    pub core_budget: usize,
}
#[derive(Debug, PartialEq, Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub read: usize,
    pub ignored: usize,
    pub parsed: usize,
    pub deduplicated: usize,
    pub unsupported: usize,
    pub invalid: usize,
    pub suppressed: usize,
    pub quota_pruned: usize,
    pub core: usize,
    pub optional: usize,
    pub cosmetics: usize,
    pub diagnostics: Vec<Diagnostic>,
}
#[derive(Debug, PartialEq, Serialize)]
pub struct Diagnostic {
    pub line: usize,
    pub reason: String,
}
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Mapping {
    pub line: usize,
    pub source_hash: String,
    pub rule_id: Option<u32>,
    pub partition: Option<&'static str>,
    pub status: &'static str,
}
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SourceOutput {
    pub id: String,
    pub revision: String,
    pub license: String,
    pub sha256: String,
    pub core: Vec<Value>,
    pub optional: Vec<Value>,
    pub cosmetics: Vec<Value>,
    pub cosmetic_guards: Vec<Value>,
    pub mapping: Vec<Mapping>,
    pub report: Report,
}
#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Compilation {
    pub sources: Vec<SourceOutput>,
    pub cross_source_duplicates: usize,
}
pub fn digest(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}
fn bounded_anchor(pattern: &str) -> Option<&str> {
    let p = pattern.strip_prefix("||")?;
    let end = p.find(['^', '/', ':', '?'])?;
    let host = &p[..end];
    if crate::domain(host) {
        Some(host)
    } else {
        None
    }
}
fn host_overlap(a: &str, b: &str) -> bool {
    let a = a.to_ascii_lowercase();
    let b = b.to_ascii_lowercase();
    a == b || a.ends_with(&format!(".{b}")) || b.ends_with(&format!(".{a}"))
}
fn network_is_block(rule: &Value) -> bool {
    rule["action"]["type"] == "block"
}
struct Candidate {
    value: Value,
    line: usize,
    hash: String,
}
#[derive(Default)]
struct Suppress {
    hosts: BTreeSet<String>,
    cosmetics: bool,
    generic_cosmetics: bool,
    specific_cosmetics: bool,
}
// Conservative runtime masks retain the exception site boundary instead of dropping hides globally.
// All mask patterns are inert data; unknown forms continue to fall back to global suppression.
fn scoped_cosmetic_guard(line: &str, reason: &str) -> Option<Value> {
    if reason.starts_with("cosmetic") {
        let (scope, _) = line.split_once("#@#")?;
        let (include, _) = crate::scopes(scope, ',')?;
        return (!include.is_empty())
            .then(|| json!({"kind":"all","match":"suffix","values":include}));
    }
    let (pattern, options) = line.strip_prefix("@@")?.split_once('$')?;
    let mods: Vec<_> = options.split(',').collect();
    let kind = if mods.contains(&"elemhide") {
        "all"
    } else if mods.contains(&"generichide") && !mods.contains(&"specifichide") {
        "generic"
    } else if mods.contains(&"specifichide") && !mods.contains(&"generichide") {
        "specific"
    } else {
        return None;
    };
    if !mods.iter().all(|m| {
        matches!(*m, "generichide" | "specifichide" | "elemhide") || m.starts_with("domain=")
    }) {
        return None;
    }
    if pattern.is_empty() {
        let value = mods.iter().find_map(|m| m.strip_prefix("domain="))?;
        let (include, _) = crate::scopes(value, '|')?;
        return (!include.is_empty())
            .then(|| json!({"kind":kind,"match":"suffix","values":include}));
    }
    if let Some(body) = pattern.strip_prefix("||") {
        let prefix = body.split(['^', '/', '*', ':', '?']).next()?;
        if prefix.is_empty()
            || prefix.len() > 253
            || !prefix
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'.' || b == b'-')
        {
            return None;
        }
        // Host prefix also covers ambiguous/no-separator anchors and trailing wildcard TLD;
        // deliberately overinclusive rather than ignoring an applicable exception.
        return Some(json!({"kind":kind,"match":"prefix","values":[prefix.to_ascii_lowercase()]}));
    }
    if pattern.starts_with("://")
        && pattern.len() <= 128
        && pattern
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b":/.-".contains(&b))
    {
        return Some(
            json!({"kind":kind,"match":"substring","values":[pattern.to_ascii_lowercase()]}),
        );
    }
    None
}
impl Suppress {
    fn network(&self, rule: &Value) -> bool {
        if !network_is_block(rule) || self.hosts.is_empty() {
            return false;
        }
        let Some(host) = rule["condition"]["urlFilter"]
            .as_str()
            .and_then(bounded_anchor)
        else {
            return true;
        };
        self.hosts
            .iter()
            .any(|unsafe_host| host_overlap(host, unsafe_host))
    }
    fn record(&mut self, line: &str, reason: &str, exception: bool) -> Result<(), String> {
        if reason == "directive" {
            return Err("unresolved conditional or inclusion directive".into());
        }
        if !exception {
            return Ok(());
        }
        if reason.starts_with("cosmetic") {
            // Plain attribute-selector exceptions cannot equal our admitted compound
            // class/ID selector identity. Retain the diagnostic, not a broad suppression.
            if reason == "cosmetic-selector"
                && let Some((_, selector)) = line.split_once("#@#")
                && selector.contains('[')
                && selector.contains(']')
                && !selector.contains(['\\', ','])
            {
                return Ok(());
            }
            self.cosmetics = true;
            return Ok(());
        }
        let body = line.trim().trim_start_matches("@@");
        let (pattern, opts) = body.split_once('$').unwrap_or((body, ""));
        let modifiers: Vec<_> = opts.split(',').collect();
        // These actions address only hide behavior. Suppressing all hides is a deliberately
        // conservative fallback until scope-equivalent lowering can be proven.
        if modifiers
            .iter()
            .any(|m| matches!(*m, "generichide" | "elemhide" | "specifichide"))
        {
            if modifiers.contains(&"elemhide") {
                self.cosmetics = true;
            }
            if modifiers.contains(&"generichide") {
                self.generic_cosmetics = true;
            }
            if modifiers.contains(&"specifichide") {
                self.specific_cosmetics = true;
            }
            if modifiers.iter().all(|m| {
                matches!(*m, "generichide" | "elemhide" | "specifichide")
                    || m.starts_with("domain=")
            }) {
                return Ok(());
            }
        }
        // A popup-only exception cannot intersect emitted subresource rules.
        if modifiers.contains(&"popup")
            && modifiers.iter().all(|m| {
                matches!(*m, "popup" | "third-party" | "~third-party" | "match-case")
                    || m.starts_with("domain=")
            })
        {
            return Ok(());
        }
        if modifiers
            .iter()
            .any(|m| matches!(*m, "document" | "genericblock" | "all"))
        {
            return Err(
                "unsupported document/frame exemption, no safe cross-source partition proof".into(),
            );
        }
        let Some(host) = bounded_anchor(pattern) else {
            return Err("unsupported network exception without provably bounded host".into());
        };
        self.hosts.insert(host.to_ascii_lowercase());
        Ok(())
    }
}
pub fn compile(inputs: &[SourceInput]) -> Result<Compilation, String> {
    if inputs.is_empty() || inputs.len() > 50 {
        return Err("invalid source count".into());
    }
    if inputs
        .iter()
        .try_fold(0usize, |n, s| n.checked_add(s.core_budget))
        .is_none_or(|n| n > MAX_CORE)
    {
        return Err("combined core budget exceeds 30000".into());
    }
    let mut seen = BTreeSet::new();
    let mut suppression = Suppress::default();
    let mut staged = Vec::new();
    for s in inputs {
        if s.id.is_empty()
            || s.id.len() > 32
            || !s
                .id
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
            || !seen.insert(&s.id)
            || s.revision.is_empty()
            || s.license.is_empty()
            || s.text.len() > MAX_BYTES
            || s.core_budget == 0
        {
            return Err("invalid source metadata, size or budget".into());
        }
        let mut report = Report::default();
        let mut candidates = Vec::new();
        let mut cosmetics = Vec::new();
        let mut cosmetic_guards = BTreeMap::new();
        for (i, line) in s.text.lines().enumerate() {
            let line_no = i + 1;
            report.read += 1;
            if line_no > MAX_LINES {
                return Err(format!("{}: line-count limit", s.id));
            }
            match parse(line).map_err(|e| format!("{}:{line_no}: {e}", s.id))? {
                Parsed::Ignored => report.ignored += 1,
                Parsed::Unsupported { reason, exception } => {
                    if exception && let Some(guard) = scoped_cosmetic_guard(line, &reason) {
                        cosmetic_guards.insert(guard.to_string(), guard);
                    } else {
                        suppression
                            .record(line, &reason, exception)
                            .map_err(|e| format!("{}:{line_no}: {e}", s.id))?;
                    }
                    report.unsupported += 1;
                    report.diagnostics.push(Diagnostic {
                        line: line_no,
                        reason,
                    });
                }
                Parsed::Network(value) => {
                    report.parsed += 1;
                    candidates.push(Candidate {
                        value,
                        line: line_no,
                        hash: digest(line.as_bytes()),
                    });
                }
                Parsed::Cosmetic(value) => {
                    report.parsed += 1;
                    cosmetics.push(Candidate {
                        value,
                        line: line_no,
                        hash: digest(line.as_bytes()),
                    });
                }
            }
        }
        staged.push((s, report, candidates, cosmetics, cosmetic_guards));
    }
    let mut outputs = Vec::new();
    let mut across = BTreeSet::new();
    let mut cross_source_duplicates = 0;
    for (s, mut report, candidates, cosmetics, cosmetic_guards) in staged {
        let mut allocated = BTreeSet::new();
        let mut distinct: BTreeMap<String, (Value, u32, Vec<Candidate>)> = BTreeMap::new();
        let mut mapping = Vec::new();
        for candidate in candidates {
            if suppression.network(&candidate.value) {
                report.suppressed += 1;
                report.diagnostics.push(Diagnostic {
                    line: candidate.line,
                    reason: "unsupported-exception-overlap".into(),
                });
                mapping.push(Mapping {
                    line: candidate.line,
                    source_hash: candidate.hash,
                    rule_id: None,
                    partition: None,
                    status: "suppressed",
                });
                continue;
            }
            let key = candidate.value.to_string();
            if let Some(entry) = distinct.get_mut(&key) {
                entry.2.push(candidate);
                report.deduplicated += 1;
            } else {
                distinct.insert(key, (candidate.value.clone(), 0, vec![candidate]));
            }
        }
        for (key, (_, id, _)) in &mut distinct {
            if !across.insert(key.clone()) {
                cross_source_duplicates += 1;
            }
            let hash = Sha256::digest(key.as_bytes());
            let mut n = u32::from_be_bytes(hash[..4].try_into().unwrap()) & 0x7fff_ffff;
            if n == 0 {
                n = 1;
            }
            while !allocated.insert(n) {
                n = if n == 0x7fff_ffff { 1 } else { n + 1 };
            }
            *id = n;
        }
        // All supported exceptions belong to core. Expansion can never enable a block
        // without also enabling its applicable source exceptions.
        let allows = distinct
            .values()
            .filter(|(v, _, _)| !network_is_block(v))
            .count();
        if allows > s.core_budget {
            return Err(format!("{}: allow rules exceed core budget", s.id));
        }
        let mut core = Vec::new();
        let mut optional = Vec::new();
        let mut blocks_left = s.core_budget - allows;
        for (_, (mut value, id, origins)) in distinct {
            let partition = if !network_is_block(&value) {
                "core"
            } else if blocks_left > 0 {
                blocks_left -= 1;
                "core"
            } else {
                "optional"
            };
            value["id"] = Value::from(id);
            if partition == "core" {
                core.push(value);
            } else {
                optional.push(value);
            }
            for c in origins {
                mapping.push(Mapping {
                    line: c.line,
                    source_hash: c.hash,
                    rule_id: Some(id),
                    partition: Some(partition),
                    status: "emitted",
                });
            }
        }
        core.sort_by_key(|v| v["id"].as_u64());
        optional.sort_by_key(|v| v["id"].as_u64());
        let mut css = BTreeMap::new();
        for c in cosmetics {
            let generic = c.value["domains"].as_array().is_some_and(Vec::is_empty);
            if (suppression.cosmetics
                || (generic && suppression.generic_cosmetics)
                || (!generic && suppression.specific_cosmetics))
                && c.value["exception"] != true
            {
                report.suppressed += 1;
                report.diagnostics.push(Diagnostic {
                    line: c.line,
                    reason: "unsupported-cosmetic-exception".into(),
                });
                mapping.push(Mapping {
                    line: c.line,
                    source_hash: c.hash,
                    rule_id: None,
                    partition: None,
                    status: "suppressed",
                });
                continue;
            }
            if css.insert(c.value.to_string(), c.value).is_some() {
                report.deduplicated += 1;
            }
            mapping.push(Mapping {
                line: c.line,
                source_hash: c.hash,
                rule_id: None,
                partition: Some("cosmetic"),
                status: "emitted",
            });
        }
        let cosmetics: Vec<_> = css.into_values().collect();
        mapping.sort_by_key(|m| m.line);
        report.diagnostics.sort_by_key(|d| d.line);
        report.core = core.len();
        report.optional = optional.len();
        report.cosmetics = cosmetics.len();
        outputs.push(SourceOutput {
            id: s.id.clone(),
            revision: s.revision.clone(),
            license: s.license.clone(),
            sha256: digest(s.text.as_bytes()),
            core,
            optional,
            cosmetics,
            cosmetic_guards: cosmetic_guards.into_values().collect(),
            mapping,
            report,
        });
    }
    outputs.sort_by(|a, b| a.id.cmp(&b.id));
    Ok(Compilation {
        sources: outputs,
        cross_source_duplicates,
    })
}
