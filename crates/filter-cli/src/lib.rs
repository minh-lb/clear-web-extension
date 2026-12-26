use serde_json::{Value, json};

#[derive(Debug, PartialEq)]
pub enum Parsed {
    Ignored,
    Network(Value),
    Cosmetic(Value),
    Unsupported { reason: String, exception: bool },
}
const TYPES: &[&str] = &[
    "sub_frame",
    "stylesheet",
    "script",
    "image",
    "font",
    "object",
    "xmlhttprequest",
    "ping",
    "media",
    "websocket",
    "webtransport",
    "webbundle",
    "other",
];
fn resource_type(value: &str) -> Option<&str> {
    match value {
        "subdocument" => Some("sub_frame"),
        "xhr" => Some("xmlhttprequest"),
        "beacon" => Some("ping"),
        _ => TYPES.iter().copied().find(|t| *t == value),
    }
}
fn domain(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 253
        && value.contains('.')
        && value.split('.').all(|p| {
            !p.is_empty()
                && p.len() <= 63
                && p.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
                && !p.starts_with('-')
                && !p.ends_with('-')
        })
}
fn scopes(value: &str, sep: char) -> Option<(Vec<String>, Vec<String>)> {
    let mut included = Vec::new();
    let mut excluded = Vec::new();
    for token in value.split(sep) {
        let (negative, host) = token
            .strip_prefix('~')
            .map_or((false, token), |h| (true, h));
        if !domain(host) {
            return None;
        }
        let dest = if negative {
            &mut excluded
        } else {
            &mut included
        };
        dest.push(host.to_ascii_lowercase());
    }
    included.sort();
    included.dedup();
    excluded.sort();
    excluded.dedup();
    if included.iter().any(|v| excluded.contains(v)) {
        return None;
    }
    Some((included, excluded))
}
/// Deliberately restrictive: selectors can only consist of plain class/id tokens,
/// or a non-critical tag plus a class/id. More expressive CSS is an explicit miss.
fn safe_selector(s: &str) -> bool {
    if s.is_empty() || s.len() > 1024 || !s.is_ascii() {
        return false;
    }
    let mut parts = s.split(['.', '#']);
    let tag = parts.next().unwrap_or_default();
    if !tag.is_empty()
        && !matches!(
            tag,
            "div"
                | "span"
                | "aside"
                | "section"
                | "article"
                | "li"
                | "ul"
                | "ol"
                | "img"
                | "iframe"
                | "ins"
        )
    {
        return false;
    }
    let mut count = 0;
    for part in parts {
        if part.is_empty()
            || !part
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
            || part.as_bytes()[0].is_ascii_digit()
            || part == "-"
        {
            return false;
        }
        count += 1;
    }
    count > 0
}
fn valid_pattern(p: &str, allow: bool) -> bool {
    if p.is_empty()
        || p.len() > 2048
        || !p.is_ascii()
        || p.bytes()
            .any(|b| b.is_ascii_whitespace() || b.is_ascii_control() || b == b'\\')
        || p.starts_with('/') && p.ends_with('/') && p.len() > 1
    {
        return false;
    }
    let core = p
        .strip_prefix("||")
        .or_else(|| p.strip_prefix('|'))
        .unwrap_or(p);
    let core = core.strip_suffix('|').unwrap_or(core);
    if core.is_empty() || core.contains('|') || !core.bytes().any(|b| b.is_ascii_alphanumeric()) {
        return false;
    }
    if p.starts_with("||") {
        let host = core
            .split(['^', '/', '*', ':', '?'])
            .next()
            .unwrap_or_default();
        let wildcard_host = core.split(['^', '/', ':', '?']).next().unwrap_or_default();
        let wildcard_allow = allow && wildcard_host.strip_suffix(".*").is_some_and(domain);
        if (!domain(host) && !wildcard_allow) || core.starts_with('*') {
            return false;
        }
    }
    true
}
// Restricted data grammar shared with the top-document matcher. No regex or wildcard.
fn document_pattern(pattern: &str) -> bool {
    let Some(body) = pattern.strip_prefix("||") else {
        return false;
    };
    if let Some(host) = body.strip_suffix('^') {
        return domain(host);
    }
    let Some((host, tail)) = body.split_once('/') else {
        return false;
    };
    let tail = tail.strip_suffix('|').unwrap_or(tail);
    domain(host)
        && tail
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"/?=&_.-%:".contains(&b))
}
pub fn parse(line: &str) -> Result<Parsed, String> {
    let line = line.trim();
    if line.len() > 32768 {
        return Err("line exceeds 32KiB".into());
    }
    if line.is_empty()
        || line.starts_with('!') && !line.starts_with("!#")
        || line.starts_with("[Adblock") && line.ends_with(']')
    {
        return Ok(Parsed::Ignored);
    }
    let exception = line.starts_with("@@")
        || line.contains("#@#")
        || line.contains("#@?#")
        || line.contains("#@$#")
        || line.contains("#@%#")
        || line.contains("$badfilter")
        || line.contains(",badfilter");
    let skip = |reason: &str| {
        Ok(Parsed::Unsupported {
            reason: reason.into(),
            exception,
        })
    };
    if line.starts_with("!#") || line.starts_with("%include") {
        return skip("directive");
    }
    if let Some((scope, selector, exception)) = line
        .split_once("#@#")
        .map(|(a, b)| (a, b, true))
        .or_else(|| line.split_once("##").map(|(a, b)| (a, b, false)))
    {
        let (domains, excluded) = if scope.is_empty() {
            (vec![], vec![])
        } else {
            match scopes(scope, ',') {
                Some(v) => v,
                None => return skip("cosmetic-domain"),
            }
        };
        if !safe_selector(selector) {
            return skip("cosmetic-selector");
        }
        return Ok(Parsed::Cosmetic(
            json!({"domains":domains,"excludedDomains":excluded,"selector":selector,"exception":exception}),
        ));
    }
    if line.contains("#?#")
        || line.contains("#$#")
        || line.contains("#%#")
        || line.contains("#@?#")
        || line.contains("#@$#")
        || line.contains("#@%#")
    {
        return skip("cosmetic-procedural");
    }
    let (is_allow, body) = line.strip_prefix("@@").map_or((false, line), |p| (true, p));
    let (pattern, options) = body
        .split_once('$')
        .map_or((body, None), |(p, o)| (p, Some(o)));
    if !valid_pattern(pattern, is_allow) {
        return skip("network-pattern");
    }
    if let Some(options) = options {
        let modifiers: Vec<_> = options.split(',').collect();
        if modifiers.contains(&"document") {
            if !is_allow
                || !document_pattern(pattern)
                || !matches!(
                    modifiers.as_slice(),
                    ["document"] | ["document", "subdocument"] | ["subdocument", "document"]
                )
            {
                return skip("unsupported-document-scope");
            }
            return Ok(Parsed::Network(
                json!({"priority":210,"action":{"type":"allowAllRequests"},"condition":{"urlFilter":pattern,"resourceTypes":["main_frame","sub_frame"]}}),
            ));
        }
    }
    let mut condition = json!({"urlFilter":pattern});
    let mut types = Vec::new();
    let mut neg_types = Vec::new();
    let mut seen_domain = false;
    let mut seen_party = false;
    let mut seen_case = false;
    if let Some(options) = options {
        for opt in options.split(',') {
            let (neg, name) = opt.strip_prefix('~').map_or((false, opt), |p| (true, p));
            if let Some(t) = resource_type(name) {
                let dest = if neg { &mut neg_types } else { &mut types };
                if dest.contains(&t) {
                    return skip("duplicate-modifier");
                }
                dest.push(t);
            } else if name == "third-party" && !seen_party {
                condition["domainType"] = json!(if neg { "firstParty" } else { "thirdParty" });
                seen_party = true;
            } else if name == "match-case" && !neg && !seen_case {
                condition["isUrlFilterCaseSensitive"] = json!(true);
                seen_case = true;
            } else if let Some(v) = name.strip_prefix("domain=") {
                if neg || seen_domain {
                    return skip("duplicate-domain");
                }
                seen_domain = true;
                let Some((include, exclude)) = scopes(v, '|') else {
                    return skip("network-domain");
                };
                if !include.is_empty() {
                    condition["initiatorDomains"] = json!(include);
                }
                if !exclude.is_empty() {
                    condition["excludedInitiatorDomains"] = json!(exclude);
                }
            } else {
                return skip("unsupported-modifier");
            }
        }
    }
    if types.iter().any(|t| neg_types.contains(t)) {
        return skip("contradictory-type");
    }
    let mut final_types: Vec<_> = TYPES
        .iter()
        .copied()
        .filter(|t| (types.is_empty() || types.contains(t)) && !neg_types.contains(t))
        .collect();
    if final_types.is_empty() {
        return skip("empty-type-scope");
    }
    final_types.sort_unstable();
    condition["resourceTypes"] = json!(final_types);
    Ok(Parsed::Network(
        json!({"priority":if is_allow {200}else{100},"action":{"type":if is_allow{"allow"}else{"block"}},"condition":condition}),
    ))
}

mod compile;
pub use compile::*;
