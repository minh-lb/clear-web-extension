use filter_cli::{SourceInput, compile};

fn input(id: &str, text: &str, budget: usize) -> SourceInput {
    SourceInput {
        id: id.into(),
        revision: "fixture-v1".into(),
        license: "test-fixture".into(),
        text: text.into(),
        core_budget: budget,
    }
}
#[test]
fn deterministic_deduplication_and_exact_line_mapping() {
    let src = input(
        "ads",
        "||ads.example.test^\n||ads.example.test^\n@@||ads.example.test/ok.js|$script\nexample.test##.ad-slot\n",
        10,
    );
    let first = compile(std::slice::from_ref(&src)).unwrap();
    assert_eq!(first, compile(&[src]).unwrap());
    let out = &first.sources[0];
    assert_eq!(out.core.len(), 2);
    assert_eq!(out.cosmetics.len(), 1);
    assert_eq!(out.mapping[0].rule_id, out.mapping[1].rule_id);
    assert_eq!(out.mapping[0].line, 1);
    assert_eq!(out.report.deduplicated, 1);
}
#[test]
fn preserve_all_allows_and_put_optional_blocks_in_expansion() {
    let out = compile(&[input(
        "ads",
        "||a.example.test^\n@@||a.example.test/ok\n||b.example.test^\n",
        2,
    )])
    .unwrap();
    assert_eq!(out.sources[0].core.len(), 2);
    assert_eq!(out.sources[0].optional.len(), 1);
    assert!(
        out.sources[0]
            .core
            .iter()
            .any(|r| r["action"]["type"] == "allow")
    );
    assert!(compile(&[input("ads", "@@||a.example.test^\n@@||b.example.test^", 1)]).is_err());
}
#[test]
fn unsupported_exception_suppresses_intersection_across_sources() {
    let out = compile(&[
        input(
            "ads",
            "||ads.example.test^\n||safe.example.test^\n/any-ad.js\n",
            10,
        ),
        input("vn", "@@||ads.example.test^$unknown\n", 10),
    ])
    .unwrap();
    let r = &out.sources[0];
    assert_eq!(r.core.len(), 1);
    assert_eq!(r.core[0]["condition"]["urlFilter"], "||safe.example.test^");
    assert_eq!(r.report.suppressed, 2);
}
#[test]
fn ambiguous_document_exception_is_a_blocking_error() {
    assert!(
        compile(&[input(
            "ads",
            "||a.example.test^\n@@||web.example.test^$document,domain=other.test",
            10
        )])
        .is_err()
    );
}
#[test]
fn conditional_directive_is_rejected_not_inlined() {
    assert!(
        compile(&[input(
            "ads",
            "!#if ext_ublock\n||a.example.test^\n!#endif",
            10
        )])
        .is_err()
    );
}
#[test]
fn unsupported_cosmetic_exception_suppresses_hides_not_network() {
    let out = compile(&[input(
        "ads",
        "||a.example.test^\n##.ad\nexample.test#@#div > .ad",
        10,
    )])
    .unwrap();
    assert_eq!(out.sources[0].core.len(), 1);
    assert_eq!(out.sources[0].cosmetics.len(), 1);
    assert_eq!(out.sources[0].cosmetic_guards.len(), 1);
}
#[test]
fn generic_hide_exemption_suppresses_generic_not_specific_css() {
    let out = compile(&[input(
        "vn",
        "##.generic\nexample.test##.domain-ad\n@@||example.test^$generichide\n",
        10,
    )])
    .unwrap();
    let s = &out.sources[0];
    assert_eq!(s.cosmetics.len(), 2);
    assert_eq!(s.cosmetic_guards[0]["kind"], "generic");
    assert_eq!(s.report.suppressed, 0);
}
#[test]
fn unsupported_attribute_exception_cannot_intersect_compound_selector_identity() {
    let out = compile(&[input(
        "vn",
        "example.test##.ad\nexample.test#@#div[id*=\"ad\"]",
        10,
    )])
    .unwrap();
    assert_eq!(out.sources[0].cosmetics.len(), 1);
    assert_eq!(out.sources[0].report.unsupported, 1);
}

#[test]
fn document_allow_is_never_optional_and_unknown_frame_request_exception_stays_conservative() {
    let out = compile(&[input(
        "ads",
        "||a.example.test^\n@@||web.example.test^$document\n||b.example.test^",
        1,
    )])
    .unwrap();
    assert_eq!(out.sources[0].core[0]["action"]["type"], "allowAllRequests");
    assert_eq!(out.sources[0].optional.len(), 2);
    let out = compile(&[input(
        "ads",
        "||a.example.test^\n||b.example.test^\n@@||a.example.test^$subdocument,csp",
        2,
    )])
    .unwrap();
    assert_eq!(out.sources[0].report.suppressed, 1);
}

#[test]
fn popup_only_exception_with_party_modifier_cannot_intersect_network_rules() {
    let out = compile(&[input(
        "ads",
        "||a.example.test^\n@@||a.example.*/search$popup,third-party",
        2,
    )])
    .unwrap();
    assert_eq!(out.sources[0].core.len(), 1);
    assert_eq!(out.sources[0].report.unsupported, 1);
}

#[test]
fn guard_scopes_are_source_owned_and_preserve_unrelated_hides() {
    let out=compile(&[input("ads","##.generic\nexample.test##.specific\n",5),input("vn","@@||web.example.*^$generichide\nexample.test#@#div > .ad\n@@$generichide,domain=another.test",5)]).unwrap();
    assert_eq!(out.sources[0].cosmetics.len(), 2);
    assert_eq!(out.sources[1].cosmetic_guards.len(), 3);
    assert!(out.sources[0].cosmetic_guards.is_empty());
}
