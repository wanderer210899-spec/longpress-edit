# Changelog — longpress-edit

## How To Use
- Read this file for recent changes only; search before opening old sections.

## Recent

### 2026-07-13 / Session 1
- What: Project created. Spec interviewed + confirmed (`spec.md`); state files scaffolded.
  Why: Replace the fragile TavernHelper 长按编辑.js approach (fuzzy match + regex replace on
  rendered text) with an ST extension that reuses the native editor and only maps the caret.
- What: v0.1.0 implemented (`manifest.json`, `index.js`, `style.css`) and mounted in the
  Docker harness (`harness-mount-longpress-edit.jsonc`). All spec acceptance checks that are
  provable with synthetic touch events verified in the harness (see plan.md Session 1);
  on-device Android pass is the remaining gap.
  Why: Native-editor-plus-caret-jump design — the extension never writes `chat[].mes`.
- What: Fix during verification — post-longpress click suppressor scoped to the pressed
  `.mes_text` (was swallowing any click for 600 ms, including a fast tap on ✕ cancel).
  Why: Belt-and-braces synthetic-click swallow must not block real UI taps.

### 2026-07-13 / Session 2
- What: v0.1.1 — three fixes from the first on-device Android pass
  (`bugs/2026-07-13-ondevice-pass.md`): (1) caret precision — press-point delta inside the
  needle + markdown-stripped needle search with offset map; (2) tap-outside close decided on
  pointerup with slop+duration (scrolling no longer closes the editor); (3) centering via
  mirror-div caret measurement against the visualViewport, re-run after the keyboard settles.
  Why: CJK caret landed up to 8 chars early (needle-start bug); every scroll starts with a
  pointerdown so the old close-on-pointerdown made scrolling impossible while editing; the
  old one-shot proportional centering ran before the keyboard reflowed the layout.
- What: Harness regression all-exact (CJK ×3 incl. emphasis-crossing and comment-adjacent,
  English, scroll-keeps-editor, tap-closes). Keyboard-settle path needs on-device re-test.

### 2026-07-13 / Session 3
- What: v0.1.2 — two fixes from the second on-device pass
  (`bugs/2026-07-13-ondevice-pass-2.md`): (1) centering glitch — replaced the two-shot
  centering with a 1.3 s stabilization loop over a screen-space `caretDrift()` (corrects
  ST's last-message scrollTop restore and the browser's keyboard caret-reveal; cancelled by
  any user touch). Root-caused during regression: tall messages get max-height'd
  internally-scrolling textareas, and the old internal-branch drift was blind to chat
  scroll. (2) dismiss scope — any tap except on the textarea / ✓✕ buttons / another pencil
  now closes (tapping the edited message's own container used to strand the editor after
  the keyboard dismissed). Spec must-have 6 refined.
  Why: multiple scrollers legitimately fire after the editor opens; winning once isn't
  enough — correct until stable, but never fight the user.
- What: Harness regression green: mapping exact, dismiss matrix (container closes / textarea
  stays / outside closes / scroll stays), rogue-scroll corrected to 0 px, user-cancel
  respected. Third on-device pass pending (keyboard interplay is device-only).
