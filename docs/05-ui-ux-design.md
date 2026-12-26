# UI / UX Design (Chrome Extension)

## 1. Experience goals

Protect by default; communicate *effective* status, not merely stored intent; recover from broken pages within two interactions; keep control names understandable in Vietnamese and English. Use Preact + accessible native controls.

## 2. Popup specification

Target viewport 340–400 CSS px wide; vertical scrolling allowed; responsive to OS zoom.

```text
┌──────────────────────────────────────┐
│ [Shield] Clear Web      [Settings]   │
│ example.com                  Active  │
│                                      │
│ Protection for this website [ON]     │
│ [Pause everywhere]                   │
│                                      │
│ Current rule sources: 3 active       │
│ Last update: bundled version ...     │
│ [Manage filters] [Troubleshoot]      │
└──────────────────────────────────────┘
```

Do **not** show unsupported claims like "37 requests blocked" unless the underlying implementation measures them accurately. Where relevant, show "No exact blocked-request counter available in this Chrome mode."

**States:** Loading, Active, Globally paused, Site allowlisted, Applying, Partial, Error, Unsupported site, Permission missing. Each state provides feedback and a recoverable action. A blocked/unsupported URL still allows access to global settings.

## 3. Options screens

| Screen | Controls | Error states |
|---|---|---|
| General | Global protection; language; explain browser restrictions | Persistence failure |
| Sites | Search/filter allowlist, remove entry, subdomain scope | Invalid hostname |
| Filter sources | Bundled source toggles, versions, status; P1 update | Ruleset quota, download/validation |
| Custom rules (P1) | Scoped network and cosmetic rule editor, dry-run | Syntax, quota, conflicts |
| Diagnostics (P1) | Versions, skipped rule counts, current DNR status, local export | Permission, limited instrumentation |
| About | Build version, licenses, upstream attribution, privacy statement | None |

## 4. Design behavior

- Committed protection state changes only after confirmed API operations; durable pending intent is journaled first. Show Applying and disable duplicate submission; require reload for site toggles and distinguish document state from configured policy.
- Show if reload is required and explain why (always after site allowlist changes; global changes may require reload for already loaded resources); do not auto-reload tabs without explicit preference/consent.
- Distinguish master pause from site allowlist; global pause is not implemented by merely hiding the UI badge.
- When enabled sources exceed browser quota, show actionable error and preserve already active selection.
- No deceptive "100% blocked" or inaccurate saved-bandwidth estimates.
- Every screenshot/statistics demonstration must be marked as sample data.

## 5. Accessibility and localization

WCAG 2.2 AA target: labeled buttons/switches, focus visible, keyboard-only access, no color-only state, minimum practical hit targets, aria-live for pending/error, contrast checked, respect reduced motion. Use message keys with English and Vietnamese catalogs, not strings embedded in logic. Display domain via text (escape, never HTML), truncate long hosts safely and provide tooltip. Honor light/dark browser preference with optional user override.

## 6. Component contracts

```typescript
interface ProtectionSummary {
  supported: boolean;
  globalEnabled: boolean;
  siteAllowlisted: boolean;
  effectiveState: 'active'|'paused'|'partial'|'unsupported'|'error';
  revision: number;
  documentState: 'active'|'paused'|'unknown'|'reload-required';
  reason?: string;
  needsReload: boolean;
  activeSources: number;
}
```

Popup fetches active tab and status; options talks to coordinator via typed messages; UI never imports DNR APIs directly. Ensure all controls have loading/error/retry outcomes. No background web requests solely to render the popup.
