<!-- Written by spec-communication intake, 2026-07-13. Confirm before building. -->

# Spec: Long-press Edit (mobile caret-accurate message editing)

- **Date:** 2026-07-13
- **Project / where it lives:** new — `sillytavern-extensions/longpress-edit/` (folder name provisional)
- **Status:** Confirmed (user: "build exactly this", 2026-07-13)

## One line
A SillyTavern frontend extension that lets you long-press any word in a chat message on a
mobile browser to open ST's native raw-text editor with the caret already positioned at that
word, and tap outside to save.

## The problem & who it's for
- **Problem today:** Editing a message on mobile means tapping the tiny pencil button, then
  hunting through a long raw textarea whose caret starts at the end. The rendered text also
  differs from the raw text (markdown syntax, hidden `<!-- -->` comments, display regexes),
  which makes finding the right spot slow and error-prone. A previous TavernHelper attempt
  (`tavernhelper-dev/多功能轮盘/长按编辑.js`) edited the rendered text via fuzzy match +
  regex replace, which corrupts or misses text and breaks differently per browser.
- **Who feels it:** The user, on Android phones — Chrome, Edge, and Firefox (three engines).

## Key scenarios
1. As a mobile user, I want to long-press a word and start typing right there, so that I
   don't scroll a huge textarea hunting for the sentence I can see on screen.
2. As a user whose messages contain hidden `<!-- -->` notes, I want to press the visible text
   beside them and land next to the hidden comment in the raw editor, so that invisible
   content is reachable by touch.
3. As a user with display-altering regex scripts, I want the caret to land at least at the
   correct paragraph, so that rewritten display text never sends my edit to the wrong place
   or corrupts the message.
4. As a mobile user, I want to tap outside the editor to save and close, so that dismissal is
   one natural gesture.

## Must-have behaviors
1. **Long-press opens the native editor.** Pointer-Events gesture: default 500 ms hold,
   cancelled by ~10 px movement (scroll), pointer-up, or pointer-cancel.
   ✓ Done when: in the harness with Android emulation for Chrome, Edge, and Firefox,
   long-pressing message text opens ST's edit textarea, and slow-scrolling with a resting
   finger does NOT open it.
2. **Caret lands on the pressed word** for plain text and markdown-formatted text.
   ✓ Done when: pressing a word inside a `**bold**`/list/header paragraph places the caret at
   that word inside the raw markdown, verified in the harness.
3. **Comment-safe mapping.** Mapping uses an exact offset table that skips `<!-- -->` spans,
   so interleaved hidden comments never shift the caret.
   ✓ Done when: in a message with comments mid-paragraph, pressing visible text lands the
   caret correctly beside/around the comment, and saving the edit preserves the comment.
4. **Regex-safe degradation, never corruption.** When a display regex rewrites text, the
   caret falls back to the start of the correct raw paragraph (matched by block position, not
   content); if even that fails, caret at end (today's native behavior). The extension never
   writes message text itself — all saves go through the native editor.
   ✓ Done when: a display-regex-rewritten paragraph long-press lands the caret in the correct
   paragraph, and no test produces altered/corrupted message content.
5. **Native selection UI suppressed during the gesture** on Android Chrome, Edge, Firefox.
   ✓ Done when: long-press over message text shows no context menu and no selection handles
   in all three browsers.
6. **Tap outside = save & close.** ST's native ✓ save / ✕ cancel buttons keep working.
   ✓ Done when: tapping anywhere except the edit textarea, the ✓/✕ buttons, or another edit
   pencil — including elsewhere within the same message — saves the change and closes the
   editor (no-op close if nothing changed). Scrolling never closes it.
   *(Refined 2026-07-13 after on-device pass 2: original wording excluded the whole message
   container, which stranded the editor when the tap only dismissed the keyboard.)*
7. **Settings panel:** enable/disable toggle and long-press delay, taking effect without a
   page reload.
   ✓ Done when: toggling off restores completely stock behavior immediately.

### Nice to have (only if there's time)
- Select the whole pressed word instead of a collapsed caret.
- Desktop trigger (double-click) for parity.
- Haptic tick (`navigator.vibrate`) when the long-press arms.

## Out of scope — do NOT build this
- No popup/mini-editor — the native editor is the only edit surface.
- No in-place `contenteditable` editing, no HTML→markdown de-rendering.
- No editing of reasoning blocks or content inside TavernHelper-rendered iframes.
- No iOS loupe/magnifier suppression — iOS is best-effort only (feature works, native
  magnifier may briefly appear alongside).
- No server plugin component.
- No changes to SillyTavern core or to other workspace projects.

## Guardrails / non-negotiables (the project "constitution")
- **Platform / tech:** ST frontend extension only. Support targets: Android Chrome, Edge,
  Firefox. Gesture layer = Pointer Events (`pointerdown/move/up/cancel` + `contextmenu`
  suppression). Caret detection = `caretPositionFromPoint` with `caretRangeFromPoint`
  fallback.
- **Reuse, don't fork:** trigger ST's own `.mes_edit` flow and `#curEditTextarea`; the
  extension only positions the caret and triggers native save/cancel. It must NEVER modify
  `chat[].mes` directly.
- **Do NOT touch:** `references/` (read-only), other `sillytavern-extensions/` projects,
  `tavernhelper-dev/多功能轮盘/` (predecessor stays as-is for reference), `st-plugin-dev/`
  except adding a `harness-mount-longpress-edit.jsonc` descriptor.
- **Ask before rewriting** any working code — don't replace it just because you'd write it
  differently.
- **No leftover code** — if something is replaced, remove the old version.

## Look & feel / references
- Invisible UI: no new visible chrome. The only visible effects are the native editor opening
  and the caret position. Optional subtle highlight flash on the pressed word while the
  gesture arms is acceptable if it aids feedback.
- Predecessor for UX reference only (not code reuse): `tavernhelper-dev/多功能轮盘/长按编辑.js`.

## Success check
> I'll know this is right when I can **long-press a word mid-message on my Android phone in
> Chrome, Edge, and Firefox** and see **the raw editor open with the caret at that word,
> type, tap outside, and the message is saved — with markdown, hidden comments, and regex
> scripts all present and unharmed.**

## Assumptions & open questions
- **Assumption:** folder/extension name `longpress-edit` — rename freely before scaffolding.
- **Assumption:** collapsed caret at the pressed word's start (whole-word selection is
  nice-to-have).
- **Assumption:** works on user and AI messages alike (anything the native editor can edit).
- **Assumption:** 500 ms default delay, 10 px movement slop; both may be tuned in settings.
- **Assumption:** "tap outside = save" only triggers a real save when text changed;
  otherwise it just closes.
- **Open question:** interaction with ST's power-user "click to edit" option — assumed
  compatible (different gesture); verify during testing.
