# Project Context — longpress-edit

## Purpose
SillyTavern frontend extension (no server half): long-press a word in a rendered chat
message on mobile → ST's native raw-text editor opens with the caret pre-positioned at that
word; tap outside the editor saves & closes. The extension NEVER writes `chat[].mes` itself —
all saves go through native `.mes_edit_done` / `.mes_edit_cancel`.

Driving spec: `spec.md` (Confirmed 2026-07-13). Read it before changing behavior — it fixes
the option choices (native editor + caret jump; Android Chrome/Edge/Firefox targets; tap
outside = save; iOS best-effort only) and the out-of-scope list (no popup editor, no
contenteditable, no TH-iframe editing).

## Quick Start
- New session: read `plan.md` current section, then this file's Task Router.
- Testing: harness mount `st-plugin-dev/scripts/harness-mount-longpress-edit.jsonc`
  (frontend: ".", server: null). Regenerate mounts + restart harness from HOST after changes
  to the descriptor. Source edits need only an ST tab refresh (mount is live, read-only).

## File:Line Index
| Concern | File | Lines / Symbol |
|---|---|---|
| Extension manifest | `manifest.json` | whole file |
| Settings store + defaults | `index.js` | `settings()` ~L16-28 |
| Gesture layer (arm/slop/cancel, contextmenu+selectstart+click suppression) | `index.js` | `onPointerDown()` L61, `onPointerMove()` L88, `onContextMenu()` L103, `onClickCapture()` L121 |
| Fire: map point → open native editor → set caret | `index.js` | `firePress()` L137, `caretFromPoint()` L183 |
| Caret centering (mirror-div measurement, screen-space drift, stabilization loop) | `index.js` | `measureCaretY()` L211, `caretDrift()` L252, `centerCaret()` L265, `settleAndCenter()` L278 |
| Rendered→raw mapping (comment offset table, fingerprint, word needle+delta, md-stripped search, ordinal fallback) | `index.js` | `stripComments()` L312, `stripChars()` L393, `mapPointToRawOffset()` L425 |
| Dismiss (tap decided on pointerUP — scroll-safe; excludes textarea + edit buttons only) | `index.js` | `DISMISS_EXCLUDE` L494, `onOutsidePointerDown()` L497, `onOutsidePointerUp()` L507 |
| Settings UI drawer + live toggle | `index.js` | `renderSettings()` L535, `applyEnabledState()` L531 |
| iOS callout suppression CSS (body.longpress-edit-on) | `style.css` | whole file |

## Architecture
Four layers in one module (`index.js`), all vanilla JS:
1. **Gesture** — delegated Pointer Events on `document` (touch/pen only, `isPrimary`),
   500 ms timer (setting), ~10 px slop cancel, `contextmenu`+`selectstart` suppressed only
   while a press is armed over `.mes_text`.
2. **Mapping** — capture caret via `caretPositionFromPoint` → `caretRangeFromPoint` fallback
   BEFORE the DOM is swapped for the textarea. Comment stripping uses an exact offset table;
   paragraph located by fingerprint (strip tags/markdown/whitespace) with block-ordinal
   tie-break; word located by needle + occurrence count. Degradation chain: word → paragraph
   start → positional ordinal (block count == paragraph count) → null (native caret-at-end).
3. **Editor bridge** — click native `.mes_edit`, poll for `#curEditTextarea`, offset-shift by
   `raw.indexOf(textarea.value)` (handles `trim_spaces` power setting), `setSelectionRange`,
   best-effort scroll to caret. Tap-outside listener triggers `.mes_edit_done` (changed) or
   `.mes_edit_cancel` (unchanged); skipped when the tap is another `.mes_edit` button
   (native auto-save flow owns that).
4. **Settings** — `extensionSettings.longpressEdit` {enabled, delayMs}; drawer appended to
   extensions panel; disable = handlers no-op immediately (no reload).

## Task Router
- Long-press doesn't fire / fires while scrolling → Gesture layer symbols; check slop and
  pointercancel handling. Firefox delivers pointercancel when native scroll takes over.
- Caret lands in wrong place → `mapPointToRawOffset()`; reproduce with the harness test
  message (markdown + comments + duplicate paragraphs). Remember: wrong-PLACE is a mapping
  bug; wrong-TEXT after save would be a spec violation (extension must not write text).
- Native selection menu appears on Android → contextmenu suppression path; verify the press
  was armed (target inside `.mes_text`, not the edit textarea).
- Editor doesn't open → native `.mes_edit` guard clauses (delete mode, no character
  selected) — see `references/SillyTavern/public/script.js` ~L11767.
- Tap-outside misbehaves → `onOutsidePointerDown()`; check the same-`.mes` containment and
  `.mes_edit` exclusion guards.

## Working Rules
- `references/` is read-only ground truth for ST internals used here:
  `messageFormatting()` ~L1753 (render pipeline), `messageEdit()` ~L8195 (textarea swap,
  caret-at-end), edit button delegation ~L11767-11940 (script.js).
- Never modify `chat[].mes` or call save functions directly — native buttons only.
- Don't touch other `sillytavern-extensions/` projects or `tavernhelper-dev/多功能轮盘/`
  (predecessor, reference only).
- Session end: update `plan.md` + `changelog.md` (`### YYYY-MM-DD / Session N`).
