use filter_cli::{MAX_BYTES, SourceInput, compile, digest};
use serde::Deserialize;
use serde_json::{Value, json};
use std::{
    env, fs,
    io::Read,
    path::{Path, PathBuf},
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Lock {
    schema_version: u32,
    mode: String,
    sources: Vec<LockedSource>,
}
#[derive(Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct LockedSource {
    id: String,
    revision: String,
    license: String,
    attribution: String,
    path: PathBuf,
    sha256: String,
    core_budget: usize,
}
fn limited(path: &Path, limit: usize) -> Result<Vec<u8>, String> {
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if !meta.is_file() || meta.len() > limit as u64 {
        return Err("invalid input file size or type".into());
    }
    let mut bytes = Vec::new();
    fs::File::open(path)
        .map_err(|e| e.to_string())?
        .take((limit + 1) as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| e.to_string())?;
    if bytes.len() > limit {
        return Err("input exceeds byte limit".into());
    }
    Ok(bytes)
}
fn write_json(base: &Path, name: &str, v: &impl serde::Serialize) -> Result<Value, String> {
    write_json_as(base, name, v, false)
}
fn write_json_as(
    base: &Path,
    name: &str,
    v: &impl serde::Serialize,
    compact: bool,
) -> Result<Value, String> {
    let mut bytes = if compact {
        serde_json::to_vec(v)
    } else {
        serde_json::to_vec_pretty(v)
    }
    .map_err(|e| e.to_string())?;
    bytes.push(b'\n');
    fs::write(base.join(name), &bytes).map_err(|e| e.to_string())?;
    Ok(json!({"path":name,"sha256":digest(&bytes),"bytes":bytes.len()}))
}
fn run() -> Result<(), String> {
    let args: Vec<String> = env::args().skip(1).collect();
    if args.len() != 7
        || !matches!(args[0].as_str(), "compile" | "compile-candidate")
        || args[1] != "--lock"
        || args[3] != "--target"
        || args[4] != "chrome121"
        || args[5] != "--out"
    {
        return Err("usage: filter-cli compile --lock filters/fixtures.lock --target chrome121 --out generated/".into());
    }
    let lock_path = Path::new(&args[2]);
    let out = Path::new(&args[6]);
    let parent = lock_path
        .parent()
        .unwrap_or(Path::new("."))
        .canonicalize()
        .map_err(|e| e.to_string())?;
    let raw = limited(lock_path, 1024 * 1024)?;
    let lock: Lock = serde_json::from_slice(&raw).map_err(|e| e.to_string())?;
    if lock.schema_version != 1
        || (args[0] == "compile" && lock.mode != "fixture")
        || (args[0] == "compile-candidate" && lock.mode != "local-candidate")
    {
        return Err("only fixture or explicitly local candidate locks are admitted by their respective commands; production locks are prohibited".into());
    }
    let mut inputs = Vec::new();
    for s in &lock.sources {
        if s.path.is_absolute() || s.attribution.trim().is_empty() {
            return Err("invalid lock path or attribution".into());
        }
        let path = parent
            .join(&s.path)
            .canonicalize()
            .map_err(|e| e.to_string())?;
        if !path.starts_with(&parent) {
            return Err("source path escapes lock directory".into());
        }
        let bytes = limited(&path, MAX_BYTES)?;
        if digest(&bytes) != s.sha256 {
            return Err(format!("{}: checksum mismatch", s.id));
        }
        inputs.push(SourceInput {
            id: s.id.clone(),
            revision: s.revision.clone(),
            license: s.license.clone(),
            text: String::from_utf8(bytes).map_err(|_| "not UTF-8")?,
            core_budget: s.core_budget,
        });
    }
    let compiled = compile(&inputs)?;
    if out.exists() {
        return Err(
            "output directory must not exist; preserve previous artifacts on failure".into(),
        );
    }
    fs::create_dir_all(out.parent().unwrap_or(Path::new("."))).map_err(|e| e.to_string())?;
    let tmp = out.with_extension(format!("staging-{}", std::process::id()));
    fs::create_dir(&tmp).map_err(|e| e.to_string())?;
    let result = (|| {
        let mut resources = Vec::new();
        let mut reports = Vec::new();
        let mut registry = Vec::new();
        let compact = lock.mode == "local-candidate";
        for s in &compiled.sources {
            let core = format!("{}-core.json", s.id);
            let optional = format!("{}-optional.json", s.id);
            let css = format!("{}-cosmetics.json", s.id);
            let map = format!("{}-mapping.json", s.id);
            let document = format!("{}-documents.json", s.id);
            let guards = format!("{}-cosmetic-guards.json", s.id);
            let document_patterns: Vec<_> = s
                .core
                .iter()
                .filter(|r| r["action"]["type"] == "allowAllRequests")
                .filter_map(|r| r["condition"]["urlFilter"].as_str())
                .collect();
            let files = vec![
                write_json_as(&tmp, &core, &s.core, compact)?,
                write_json_as(&tmp, &optional, &s.optional, compact)?,
                write_json_as(&tmp, &css, &s.cosmetics, compact)?,
                write_json_as(&tmp, &document, &document_patterns, compact)?,
                write_json_as(&tmp, &guards, &s.cosmetic_guards, compact)?,
                write_json_as(&tmp, &map, &s.mapping, compact)?,
            ];
            resources.push(json!({"id":format!("{}-core",s.id),"enabled":true,"path":core}));
            if !s.optional.is_empty() {
                resources.push(
                    json!({"id":format!("{}-optional",s.id),"enabled":false,"path":optional}),
                );
            }
            let attribution = lock
                .sources
                .iter()
                .find(|l| l.id == s.id)
                .map(|l| &l.attribution)
                .ok_or("source metadata missing")?;
            registry.push(json!({"id":s.id,"revision":s.revision,"core":s.report.core,"optional":s.report.optional,"cosmetics":s.report.cosmetics,"unsupported":s.report.unsupported,"suppressed":s.report.suppressed}));
            reports.push(json!({"id":s.id,"revision":s.revision,"license":s.license,"attribution":attribution,"sha256":s.sha256,"counts":s.report,"files":files}));
        }
        write_json(
            &tmp,
            "source-registry.json",
            &json!({"schemaVersion":1,"mode":lock.mode,"sources":registry}),
        )?;
        write_json(
            &tmp,
            "manifest-fragment.json",
            &json!({"rule_resources":resources}),
        )?;
        write_json(
            &tmp,
            "compilation-report.json",
            &json!({"schemaVersion":1,"mode":lock.mode,"compilerVersion":env!("CARGO_PKG_VERSION"),"chromeTarget":"chrome121","lockHash":digest(&raw),"crossSourceDuplicates":compiled.cross_source_duplicates,"sources":reports}),
        )?;
        fs::rename(&tmp, out).map_err(|e| e.to_string())
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&tmp);
    }
    result
}
fn main() {
    if let Err(e) = run() {
        eprintln!("{e}");
        std::process::exit(1);
    }
}
