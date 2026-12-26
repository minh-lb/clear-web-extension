use filter_cli::{Parsed, parse};
use serde_json::json;

#[test]
fn block_and_exception_keep_types_and_scope() {
    let Parsed::Network(block) =
        parse("||ads.example.com^$script,domain=example.com|~except.example.com").unwrap()
    else {
        panic!("expected network block")
    };
    assert_eq!(block["action"]["type"], "block");
    assert_eq!(block["priority"], 100);
    assert_eq!(block["condition"]["urlFilter"], "||ads.example.com^");
    assert_eq!(block["condition"]["resourceTypes"], json!(["script"]));
    assert_eq!(
        block["condition"]["initiatorDomains"],
        json!(["example.com"])
    );
    assert_eq!(
        block["condition"]["excludedInitiatorDomains"],
        json!(["except.example.com"])
    );
    let Parsed::Network(allow) = parse("@@||ads.example.com/legit.js$script").unwrap() else {
        panic!("expected network exception")
    };
    assert_eq!(allow["priority"], 200);
    assert_eq!(allow["action"]["type"], "allow");
}
#[test]
fn unsupported_rule_never_partially_lowers() {
    for line in [
        "||example.com^$important",
        "@@||example.com^$document,domain=other.test",
        "||example.com^$badfilter",
        "/foo.*/",
        "||example.com^$script,unknown",
        "||example.com^$popup",
    ] {
        assert!(
            matches!(parse(line).unwrap(), Parsed::Unsupported { .. }),
            "{line}"
        );
    }
}
#[test]
fn cosmetics_keep_exception_and_domain() {
    let Parsed::Cosmetic(rule) = parse("example.com#@#.sponsor").unwrap() else {
        panic!("expected cosmetic exception")
    };
    assert_eq!(rule["domains"], json!(["example.com"]));
    assert_eq!(rule["selector"], ".sponsor");
    assert_eq!(rule["exception"], true);
}
#[test]
fn rejects_css_declarations_and_critical_selector() {
    for line in [
        "##body",
        "##form",
        "##.ad{display:block}",
        "##.ad:has-text(foo)",
        "##.ad;display:none",
    ] {
        assert!(
            matches!(parse(line).unwrap(), Parsed::Unsupported { .. }),
            "{line}"
        );
    }
}
#[test]
fn default_rules_never_include_main_frame_and_negation_is_explicit() {
    let Parsed::Network(r) = parse("||example.com^$~image,third-party").unwrap() else {
        panic!()
    };
    assert_eq!(r["condition"]["domainType"], "thirdParty");
    let types = r["condition"]["resourceTypes"].as_array().unwrap();
    assert!(!types.contains(&json!("main_frame")));
    assert!(!types.contains(&json!("image")));
    assert!(types.contains(&json!("script")));
}
#[test]
fn unsupported_exceptions_are_marked() {
    for r in [
        "@@||example.com^$document,domain=other.test",
        "||example.com^$script,badfilter",
        "example.com#@#div > .ad",
    ] {
        assert!(
            matches!(
                parse(r).unwrap(),
                Parsed::Unsupported {
                    exception: true,
                    ..
                }
            ),
            "{r}"
        );
    }
}
#[test]
fn supported_wildcard_suffix_is_allowed_only_for_exception() {
    let Parsed::Network(r) =
        parse("@@||ads.example.*^*wildcard.js|$script,domain=example.test").unwrap()
    else {
        panic!("expected supported exception")
    };
    assert_eq!(r["condition"]["urlFilter"], "||ads.example.*^*wildcard.js|");
    assert_eq!(r["condition"]["initiatorDomains"], json!(["example.test"]));
    assert!(matches!(
        parse("||ads.example.*^").unwrap(),
        Parsed::Unsupported { .. }
    ));
}

#[test]
fn document_exceptions_are_frame_scoped_and_outrank_ordinary_allows() {
    for line in [
        "@@||example.com^$document",
        "@@||example.com/path?id=$document,subdocument",
        "@@||example.com/path/|$subdocument,document",
    ] {
        let Parsed::Network(rule) = parse(line).unwrap() else {
            panic!("{line}")
        };
        assert_eq!(rule["action"]["type"], "allowAllRequests");
        assert_eq!(rule["priority"], 210);
        assert_eq!(
            rule["condition"]["resourceTypes"],
            json!(["main_frame", "sub_frame"])
        );
    }
    let Parsed::Network(rule) = parse("@@||example.com^$subdocument").unwrap() else {
        panic!()
    };
    assert_eq!(rule["action"]["type"], "allow");
    assert_eq!(rule["condition"]["resourceTypes"], json!(["sub_frame"]));
    for line in [
        "||example.com^$document",
        "@@||example.com/path*$document",
        "@@||example.com^$document,domain=other.test",
        "@@||example.com^$document,script",
        "@@||example.com^$document,document",
    ] {
        assert!(
            matches!(parse(line).unwrap(), Parsed::Unsupported { .. }),
            "{line}"
        );
    }
}
