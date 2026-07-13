# Bug report — second on-device pass (Android)

- **Date:** 2026-07-13
- **Where:** longpress-edit v0.1.1, on-device Android (user's phone → harness)

## Bug 1 — centering flashes, then glitches to another place
- **Steps:** long-press to edit; observe scroll position.
- **Expected:** the sentence being edited stays centered.
- **Actual:** correct position flashes briefly, then jumps ~one message down. Seems to
  happen only for user-sent messages. User suspected a conflict with SillyTavern's own
  scrolling.
- **Root cause (code + ST):** confirmed conflict. When editing the LAST message (usually the
  user's own latest — hence "only user messages"), ST's `messageEdit()` restores the
  pre-edit chat scrollTop (`script.js` ~L8233); the browser additionally re-reveals the
  focused caret on each keyboard animation step. v0.1.1 centered once + once more after the
  FIRST viewport resize — mid-keyboard-animation — so a later scroller won.
- **Fix (v0.1.2):** stabilization window: keep correcting caret drift (>24 px) for up to
  1.3 s until stable for 350 ms; any user pointerdown/wheel cancels instantly so the loop
  never fights a real scroll. Caret-line measurement cached.

## Bug 2 — tap inside the message container doesn't dismiss
- **Steps:** editor open; tap the edited message's own area outside the textarea.
- **Expected (user):** editor dismisses like tapping outside.
- **Actual:** only the keyboard closes (textarea blur); editor stays open, stranded.
- **Root cause (code):** dismiss scope in v0.1.1 excluded the entire `.mes` container.
- **Fix (v0.1.2):** dismiss on any qualifying tap EXCEPT on the textarea itself, the ✓/✕
  `.mes_edit_buttons`, or a `.mes_edit` pencil. Spec must-have 6 refined accordingly.
