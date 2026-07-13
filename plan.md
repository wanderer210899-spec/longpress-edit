# Implementation Plan — longpress-edit

Spec: `spec.md` (Confirmed 2026-07-13). Acceptance checks live there; verify against them.

## Current Session — 2026-07-13 / Session 1
- [Completed] Spec intake + confirmation (`spec.md`)
- [Completed] Project scaffolding (agent.md / plan.md / changelog.md)
- [Completed] Implement `manifest.json`, `index.js`, `style.css`
- [Completed] Harness wiring: `harness-mount-longpress-edit.jsonc` + generate + compose up (host)
- [Completed] Harness verification via Chrome DevTools MCP (synthetic touch pointer events,
  Chrome/Blink): markdown word caret exact (`*⸡italic*`); comment-adjacent mapping exact
  across `<!-- -->`; duplicate-paragraph ordinal picks correct copy (offset 201==expected);
  `<q>` quote paragraph exact; slop cancel; tap-outside save (changed) / cancel (unchanged);
  positional fallback when display≠raw (caret at paragraph start, no corruption); settings
  toggle live both ways; no console errors. Bug found+fixed during verification: click
  suppressor was eating any click within 600 ms — now scoped to the pressed `.mes_text`.

## Current Session — 2026-07-13 / Session 2 (same day, after first on-device pass)
- [Completed] Bug intake from on-device Android test → `bugs/2026-07-13-ondevice-pass.md`
  (verified working: tap-outside close, caret jump; bugs: caret not exact, scroll closes
  editor, no centering + keyboard reflow fight)
- [Completed] Fix 1 — caret precision: press-point delta carried inside the needle (CJK was
  landing up to 8 chars early) + needle searched in markdown-stripped paragraph with offset
  map (needles crossing **emphasis** no longer fall back to paragraph start)
- [Completed] Fix 2 — tap-outside decides on pointerUP with slop+duration check; scroll and
  pointercancel never close the editor
- [Completed] Fix 3 — centering: mirror-div caret-line measurement, centered against
  visualViewport at 40% height, re-centered after keyboard/viewport settles; v0.1.1
- [Completed] Harness regression: CJK exact after emphasis (176==176), mid-sentence
  (190==190), after hidden comment (212==212); English exact; scroll keeps editor open;
  clean tap closes; zero console errors

## Current Session — 2026-07-13 / Session 3 (after second on-device pass)
- [Completed] Bug intake → `bugs/2026-07-13-ondevice-pass-2.md` (centering flash→glitch on
  last/user messages = conflict with ST's last-message scrollTop restore + browser caret
  reveal; tap inside message container stranded the editor with keyboard closed)
- [Completed] Centering rework: screen-space `caretDrift()` (tall messages have max-height'd
  internally-scrolling textareas — internal-only measure was blind to chat scroll),
  correction split textarea-scroll-then-chat-scroll, 1.3 s stabilization loop (corrects
  >24 px drift until 350 ms stable, cancelled by any user pointerdown/wheel)
- [Completed] Dismiss scope: close on any tap except textarea / `.mes_edit_buttons` /
  `.mes_edit` (spec must-have 6 refined); v0.1.2
- [Completed] Harness regression: mapping exact (CJK after emphasis); tap-inside-container
  closes; tap-on-textarea stays; scroll-outside stays; tap-outside closes; rogue scroll
  during window corrected to 0 px residual; loop respects user-touch cancel

## Follow-Up
- [ ] THIRD on-device pass (Android Chrome/Edge/Firefox): keyboard-open centering with the
      stabilization loop, dismiss-anywhere feel, caret exactness on real Chinese chats.
      Keyboard interplay remains device-only proof.
- [ ] Still unproven on-device: native selection-UI/context-menu suppression quality per
      browser (passes 1-2 didn't flag it — likely OK).
- [ ] Nice-to-haves (spec): whole-word selection, desktop double-click, haptic tick
      (vibrate call is already in; verify it fires on device)

## Testing notes (synthetic rig)
- Inject a 5-paragraph test message (markdown / comment / duplicates / quotes) and dispatch
  `PointerEvent`s with `pointerType:'touch'`. ALWAYS dispatch a matching `pointerup` after
  any synthetic `pointerdown` (incl. tap-outside taps) or a stray long-press arms and fires.
- `.mes_edit_cancel` handlers are async — poll for `#curEditTextarea` removal + re-rendered
  children, never assert synchronously.
- Never leave `chat[n].mes` mutated while an editor close re-renders, or display/raw desync.
