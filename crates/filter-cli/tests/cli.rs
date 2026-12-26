use std::{
    fs,
    path::PathBuf,
    process::Command,
    sync::atomic::{AtomicUsize, Ordering},
};
static NEXT: AtomicUsize = AtomicUsize::new(0);
fn temp() -> PathBuf {
    let p = std::env::temp_dir().join(format!(
        "clearweb-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    fs::create_dir(&p).unwrap();
    p
}
#[test]
fn corrupted_lock_input_does_not_publish_any_output() {
    let p = temp();
    fs::write(p.join("rules.txt"), "||ads.example.test^").unwrap();
    fs::write(p.join("lock.json"),r#"{"schemaVersion":1,"mode":"fixture","sources":[{"id":"ads","revision":"fixture","license":"synthetic","attribution":"fixture","path":"rules.txt","sha256":"wrong","coreBudget":10000}]}"#).unwrap();
    let result = Command::new(env!("CARGO_BIN_EXE_filter-cli"))
        .args(["compile", "--lock"])
        .arg(p.join("lock.json"))
        .args(["--target", "chrome121", "--out"])
        .arg(p.join("out"))
        .output()
        .unwrap();
    assert!(!result.status.success());
    assert!(String::from_utf8_lossy(&result.stderr).contains("checksum mismatch"));
    assert!(!p.join("out").exists());
    fs::remove_dir_all(p).unwrap();
}
#[test]
fn unreviewed_production_lock_is_rejected() {
    let p = temp();
    fs::write(
        p.join("lock.json"),
        r#"{"schemaVersion":1,"mode":"production","sources":[]}"#,
    )
    .unwrap();
    let result = Command::new(env!("CARGO_BIN_EXE_filter-cli"))
        .args(["compile", "--lock"])
        .arg(p.join("lock.json"))
        .args(["--target", "chrome121", "--out"])
        .arg(p.join("out"))
        .output()
        .unwrap();
    assert!(!result.status.success());
    assert!(!p.join("out").exists());
    fs::remove_dir_all(p).unwrap();
}
