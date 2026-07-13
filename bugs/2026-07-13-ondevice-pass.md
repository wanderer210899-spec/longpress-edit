# Bug report — first on-device pass (Android)

- **Date:** 2026-07-13
- **Where:** longpress-edit v0.1.0, on-device Android (user's phone → harness)
- **Verified working:** tap outside closes the editor; cursor does jump (editor opens at a
  mapped position).

## Bug 1 — cursor doesn't jump to the exact word
- **Steps:** long-press a word in a plain message (no hidden content, no regex).
- **Expected:** caret lands on the pressed word.
- **Actual:** caret lands elsewhere (not exact) even with nothing hidden.
- **Root cause (code):** `wordAt()` caps unsegmented CJK runs to a needle around the press
  point but the mapper places the caret at the **needle start**, ~8 chars early for CJK; and
  a needle window crossing markdown emphasis fails the raw search → paragraph-start fallback.
- **Fix:** carry the press-point delta inside the needle to the final offset; search the
  needle in a markdown-stripped copy of the paragraph (with offset map), raw search as
  fallback.

## Bug 2 — scrolling closes the editor
- **Steps:** open editor; try to scroll the chat to bring the edit area into view.
- **Expected:** scroll scrolls; only a deliberate tap outside closes.
- **Actual:** the moment the finger touches outside the message, the editor saves & closes —
  scrolling is impossible while editing.
- **Root cause (code):** `onOutsidePointerDown()` closes on **pointerdown**; every scroll
  begins with one.
- **Fix:** record the outside pointerdown, decide on **pointerup**: close only if movement ≤
  slop and duration ≤ 600 ms (a real tap). pointercancel clears the candidate.

## Bug 3 — edit area not centered; keyboard + input area force the screen up
- **Steps:** long-press mid-message on a long message.
- **Expected:** the sentence being edited is visible/centered on screen.
- **Actual:** must scroll to find the caret (which triggers Bug 2). Opening the editor pops
  the keyboard AND the chat input area, shoving the layout up after our one-shot centering.
- **Root cause (code):** `scrollCaretIntoView()` ran once, immediately on open — before the
  keyboard/visualViewport reflow — and used a proportional (chars-fraction) estimate.
- **Fix:** measure the caret line precisely with a style-mirrored div; center against the
  **visualViewport**; re-center after `visualViewport` resize settles (timeout fallback).
- **Note:** keyboard behavior is device-only — harness can verify measurement + scroll-safe
  close, but the settle-after-keyboard path needs an on-device re-test.
