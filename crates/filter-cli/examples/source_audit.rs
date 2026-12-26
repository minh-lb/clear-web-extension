use filter_cli::{Parsed, SourceInput, compile, parse};
use serde_json::{Value, json};
use std::{collections::BTreeMap, env, fs, path::Path};
fn main() {
    let root = env::args()
        .nth(1)
        .expect("usage: source_audit <prepared audit directory>");
    let mut sources = Vec::new();
    let mut summaries = Vec::new();
    for id in ["ads", "privacy", "vn"] {
        let text = fs::read_to_string(Path::new(&root).join(format!("{id}.txt")))
            .expect("prepared source");
        let mut counts: BTreeMap<String, usize> = BTreeMap::new();
        for line in text.lines() {
            let key = match parse(line) {
                Ok(Parsed::Ignored) => "ignored".into(),
                Ok(Parsed::Network(v)) => format!(
                    "network-{}",
                    v["action"]["type"].as_str().unwrap_or("unknown")
                ),
                Ok(Parsed::Cosmetic(v)) => {
                    if v["exception"] == true {
                        "cosmetic-exception".into()
                    } else {
                        "cosmetic-hide".into()
                    }
                }
                Ok(Parsed::Unsupported { reason, exception }) => format!(
                    "unsupported-{}:{reason}",
                    if exception { "exception" } else { "rule" }
                ),
                Err(_) => "invalid".into(),
            };
            *counts.entry(key).or_default() += 1;
        }
        let s = SourceInput {
            id: id.into(),
            revision: "verified-by-prepare".into(),
            license: "candidate-not-approved".into(),
            text,
            core_budget: 10000,
        };
        let result = compile(std::slice::from_ref(&s));
        summaries.push(json!({"id":id,"parseCounts":counts,"partitionResult":summary(result)}));
        sources.push(s);
    }
    println!("{}",serde_json::to_string_pretty(&json!({"mode":"audit-only-not-a-package","sourceResults":summaries,"privacyAndVn":summary(compile(&sources[1..])),"allSources":summary(compile(&sources))})).unwrap());
}
fn summary(result: Result<filter_cli::Compilation, String>) -> Value {
    match result {
        Err(error) => json!({"admitted":false,"reason":error}),
        Ok(out) => {
            json!({"admitted":false,"compilerCouldEmit":true,"reason":"candidate audit; no production admission","crossSourceDuplicates":out.cross_source_duplicates,"sources":out.sources.iter().map(|s|json!({"id":s.id,"read":s.report.read,"parsed":s.report.parsed,"core":s.core.len(),"optional":s.optional.len(),"cosmetics":s.cosmetics.len(),"cosmeticHides":s.cosmetics.iter().filter(|r|r["exception"]==false).count(),"cosmeticGuards":s.cosmetic_guards.len(),"documentExemptions":s.core.iter().filter(|r|r["action"]["type"]=="allowAllRequests").count(),"unsupported":s.report.unsupported,"invalid":s.report.invalid,"suppressed":s.report.suppressed,"deduplicated":s.report.deduplicated})).collect::<Vec<_>>()})
        }
    }
}
