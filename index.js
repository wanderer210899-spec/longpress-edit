// Long-press Edit — SillyTavern extension.
// Long-press (touch/pen) a word in a rendered message to open ST's native raw-text editor
// with the caret mapped to that word; tap outside the editor to save (or cancel if
// unchanged). This module never writes chat[].mes — all saves go through the native
// .mes_edit_done / .mes_edit_cancel flow.

const MODULE = 'longpressEdit';
const BODY_CLASS = 'longpress-edit-on';
const DEFAULTS = Object.freeze({ enabled: true, delayMs: 500, slopPx: 10 });
const WORD_RE = /[\p{L}\p{N}_]/u;

function ctx() {
    return SillyTavern.getContext();
}

function settings() {
    const all = ctx().extensionSettings;
    if (!all[MODULE] || typeof all[MODULE] !== 'object') {
        all[MODULE] = {};
    }
    for (const [key, value] of Object.entries(DEFAULTS)) {
        if (all[MODULE][key] === undefined) {
            all[MODULE][key] = value;
        }
    }
    return all[MODULE];
}

// ------------------------------------------------------------------
// Gesture layer
// ------------------------------------------------------------------

const press = {
    active: false,
    fired: false,
    pointerId: null,
    x: 0,
    y: 0,
    timer: null,
    target: null,
};
let suppressNativeUntil = 0;
let suppressClickUntil = 0;
let firedMesText = null;

function resetPress() {
    if (press.timer) {
        clearTimeout(press.timer);
        press.timer = null;
    }
    press.active = false;
    press.pointerId = null;
    press.target = null;
}

function toElement(target) {
    if (target instanceof Element) return target;
    return target?.parentElement ?? null;
}

function onPointerDown(event) {
    onOutsidePointerDown(event);

    if (!press.active) press.fired = false;
    if (!settings().enabled) return;
    if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
    if (!event.isPrimary) {
        resetPress();
        return;
    }
    resetPress();

    const el = toElement(event.target);
    const mesText = el?.closest('.mes_text');
    if (!mesText) return;
    // Don't hijack the open editor or embedded media/controls.
    if (el.closest('.edit_textarea, textarea, input, select, button, img, video, audio, canvas, iframe')) return;

    press.active = true;
    press.fired = false;
    press.pointerId = event.pointerId;
    press.x = event.clientX;
    press.y = event.clientY;
    press.target = el;
    press.timer = setTimeout(firePress, settings().delayMs);
}

function onPointerMove(event) {
    if (!press.active || event.pointerId !== press.pointerId) return;
    const slop = settings().slopPx ?? DEFAULTS.slopPx;
    if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > slop) {
        resetPress();
    }
}

function onPointerEnd(event) {
    if (event.type === 'pointerup') onOutsidePointerUp(event);
    else outsideTap = null; // pointercancel: browser took the gesture (scroll/zoom)
    if (event.pointerId !== press.pointerId) return;
    resetPress();
}

function onContextMenu(event) {
    if (!settings().enabled) return;
    if (!press.active && !press.fired && Date.now() >= suppressNativeUntil) return;
    const el = toElement(event.target);
    if (el?.closest('.mes_text') && !el.closest('.edit_textarea')) {
        event.preventDefault();
    }
}

function onSelectStart(event) {
    if (!settings().enabled) return;
    if (!press.active && !press.fired) return;
    const el = toElement(event.target);
    if (el?.closest('.mes_text') && !el.closest('.edit_textarea')) {
        event.preventDefault();
    }
}

function onClickCapture(event) {
    if (Date.now() >= suppressClickUntil) return;
    // Only swallow the synthetic click from the long-press pointer sequence, which lands
    // inside the pressed message's text — not taps on edit buttons or other UI.
    const el = toElement(event.target);
    if (firedMesText && el && firedMesText.contains(el)) {
        suppressClickUntil = 0;
        event.preventDefault();
        event.stopPropagation();
    }
}

// ------------------------------------------------------------------
// Fire: map the press point, open the native editor, place the caret
// ------------------------------------------------------------------

async function firePress() {
    press.timer = null;
    if (!press.active) return;
    press.active = false;
    press.fired = true;
    suppressNativeUntil = Date.now() + 800;

    const el = press.target;
    const mes = el?.closest('.mes');
    const mesText = el?.closest('.mes_text');
    if (!mes || !mesText) return;
    if (mesText.querySelector('#curEditTextarea')) return;

    const mesId = Number(mes.getAttribute('mesid'));
    const raw = ctx().chat?.[mesId]?.mes;
    if (Number.isNaN(mesId) || typeof raw !== 'string') return;

    // Snapshot the caret BEFORE .mes_edit swaps the rendered DOM for the textarea.
    const caret = caretFromPoint(press.x, press.y);
    const rawOffset = caret ? mapPointToRawOffset(caret, mesText, raw) : null;

    try { window.getSelection()?.removeAllRanges(); } catch { /* no-op */ }
    try { navigator.vibrate?.(15); } catch { /* no-op */ }

    const editButton = mes.querySelector('.mes_edit');
    if (!editButton) return;
    editButton.click();
    // Swallow the synthetic click some browsers fire after a long-press pointerup.
    firedMesText = mesText;
    suppressClickUntil = Date.now() + 600;

    const textarea = await waitForEl('#curEditTextarea', 1500);
    if (!textarea || rawOffset === null) return; // native caret-at-end fallback

    // The textarea may hold a trimmed copy of raw (power_user.trim_spaces).
    let shift = 0;
    if (textarea.value !== raw) {
        const idx = raw.indexOf(textarea.value);
        if (idx > 0) shift = idx;
    }
    const pos = Math.max(0, Math.min(rawOffset - shift, textarea.value.length));
    textarea.focus();
    textarea.setSelectionRange(pos, pos);
    await settleAndCenter(textarea, pos);
}

function caretFromPoint(x, y) {
    try {
        if (typeof document.caretPositionFromPoint === 'function') {
            const p = document.caretPositionFromPoint(x, y);
            if (p?.offsetNode) return { node: p.offsetNode, offset: p.offset };
        }
    } catch { /* fall through */ }
    try {
        if (typeof document.caretRangeFromPoint === 'function') {
            const r = document.caretRangeFromPoint(x, y);
            if (r?.startContainer) return { node: r.startContainer, offset: r.startOffset };
        }
    } catch { /* fall through */ }
    return null;
}

function waitForEl(selector, timeoutMs) {
    return new Promise((resolve) => {
        const started = performance.now();
        (function poll() {
            const el = document.querySelector(selector);
            if (el) return resolve(el);
            if (performance.now() - started > timeoutMs) return resolve(null);
            requestAnimationFrame(poll);
        })();
    });
}

function measureCaretY(textarea, pos) {
    // Mirror the textarea's text layout in a hidden div; the marker's offsetTop is the
    // caret line's y within the textarea content.
    const cs = getComputedStyle(textarea);
    const div = document.createElement('div');
    for (const prop of [
        'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
        'textTransform', 'wordSpacing', 'textIndent', 'paddingTop', 'paddingRight',
        'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth',
        'borderBottomWidth', 'borderLeftWidth', 'boxSizing',
    ]) div.style[prop] = cs[prop];
    div.style.width = textarea.clientWidth + 'px';
    div.style.position = 'absolute';
    div.style.top = '-9999px';
    div.style.visibility = 'hidden';
    div.style.whiteSpace = 'pre-wrap';
    div.style.overflowWrap = 'break-word';
    div.textContent = textarea.value.slice(0, pos);
    const marker = document.createElement('span');
    marker.textContent = '​';
    div.appendChild(marker);
    document.body.appendChild(div);
    const y = marker.offsetTop;
    document.body.removeChild(div);
    return y;
}

let caretMeasureCache = null;

function measuredCaretY(textarea, pos) {
    if (caretMeasureCache
        && caretMeasureCache.ta === textarea
        && caretMeasureCache.pos === pos
        && caretMeasureCache.width === textarea.clientWidth) {
        return caretMeasureCache.y;
    }
    const y = measureCaretY(textarea, pos);
    caretMeasureCache = { ta: textarea, pos, width: textarea.clientWidth, y };
    return y;
}

function caretDrift(textarea, pos) {
    // Screen-space distance (px) between the caret line and its target: 40% of the VISIBLE
    // viewport, so the caret clears the keyboard + input bar. Screen-space is essential —
    // tall messages get a max-height'd textarea that scrolls internally, and an
    // internal-only measure is blind to the chat being scrolled (on-device pass 2, bug 1).
    const caretY = measuredCaretY(textarea, pos);
    const vv = window.visualViewport;
    const viewTop = vv ? vv.offsetTop : 0;
    const viewHeight = vv ? vv.height : window.innerHeight;
    const caretScreenY = textarea.getBoundingClientRect().top + caretY - textarea.scrollTop;
    return caretScreenY - (viewTop + viewHeight * 0.4);
}

function centerCaret(textarea, pos) {
    let drift = caretDrift(textarea, pos);
    if (textarea.scrollHeight > textarea.clientHeight + 1) {
        // Internally scrolling textarea: absorb as much drift as its scroll range allows.
        const prev = textarea.scrollTop;
        textarea.scrollTop = Math.max(0, Math.min(prev + drift, textarea.scrollHeight - textarea.clientHeight));
        drift -= textarea.scrollTop - prev;
    }
    if (Math.abs(drift) < 1) return;
    const chat = document.getElementById('chat');
    if (chat) chat.scrollTop += drift;
}

async function settleAndCenter(textarea, pos) {
    // Several actors scroll after the editor opens: ST restores the pre-edit scroll
    // position when editing the last message, and the browser re-reveals the focused caret
    // on each keyboard animation step. Instead of racing them once, keep correcting drift
    // during a short stabilization window; any user touch cancels immediately so we never
    // fight a real scroll.
    const deadline = Date.now() + 1300;
    let cancelled = false;
    const cancel = () => { cancelled = true; };
    document.addEventListener('pointerdown', cancel, { capture: true, once: true });
    document.addEventListener('wheel', cancel, { capture: true, once: true });
    try {
        let stableSince = Date.now();
        while (!cancelled && Date.now() < deadline) {
            if (document.getElementById('curEditTextarea') !== textarea) return;
            if (Math.abs(caretDrift(textarea, pos)) > 24) {
                centerCaret(textarea, pos);
                stableSince = Date.now();
            } else if (Date.now() - stableSince >= 350) {
                return;
            }
            await new Promise(r => setTimeout(r, 100));
        }
    } finally {
        document.removeEventListener('pointerdown', cancel, { capture: true });
        document.removeEventListener('wheel', cancel, { capture: true });
    }
}

// ------------------------------------------------------------------
// Rendered → raw mapping
// Degradation chain: word → paragraph start → positional ordinal → null (caret at end).
// ------------------------------------------------------------------

function stripComments(raw) {
    const re = /<!--[\s\S]*?-->/g;
    let text = '';
    const toRaw = [];
    let last = 0;
    let m;
    while ((m = re.exec(raw)) !== null) {
        for (let i = last; i < m.index; i++) toRaw.push(i);
        text += raw.slice(last, m.index);
        last = m.index + m[0].length;
    }
    for (let i = last; i < raw.length; i++) toRaw.push(i);
    text += raw.slice(last);
    toRaw.push(raw.length); // sentinel: offset == text.length maps to raw end
    return { text, toRaw };
}

function fingerprint(s) {
    return s
        .replace(/<[^>]*>/g, '')
        .replace(/[\s*_~`#>|\\[\]()-]/g, '')
        .toLowerCase();
}

function splitParagraphs(text) {
    const paras = [];
    const re = /\n{2,}/g;
    let last = 0;
    let m;
    while ((m = re.exec(text)) !== null) {
        paras.push({ start: last, text: text.slice(last, m.index) });
        last = m.index + m[0].length;
    }
    paras.push({ start: last, text: text.slice(last) });
    return paras.filter(p => p.text.trim().length > 0);
}

function textBeforePoint(block, node, offset) {
    let before = '';
    let found = false;
    (function walk(n) {
        if (found) return;
        if (n === node) {
            if (n.nodeType === Node.TEXT_NODE) {
                before += n.textContent.slice(0, offset);
            } else {
                const kids = n.childNodes;
                for (let i = 0; i < offset && i < kids.length; i++) before += kids[i].textContent;
            }
            found = true;
            return;
        }
        if (n.nodeType === Node.TEXT_NODE) {
            before += n.textContent;
            return;
        }
        for (const child of n.childNodes) {
            walk(child);
            if (found) return;
        }
    })(block);
    return found ? before : null;
}

function wordAt(text, idx) {
    if (!text) return null;
    let i = Math.min(idx, text.length - 1);
    if (i >= 0 && !WORD_RE.test(text[i]) && i > 0 && WORD_RE.test(text[i - 1])) i--;
    if (i < 0 || !WORD_RE.test(text[i])) return null;
    let start = i;
    let end = i + 1;
    while (start > 0 && WORD_RE.test(text[start - 1])) start--;
    while (end < text.length && WORD_RE.test(text[end])) end++;
    // Cap unsegmented (CJK) runs to a needle around the press point.
    if (end - start > 24) {
        start = Math.max(start, i - 8);
        end = Math.min(end, i + 8);
    }
    return { word: text.slice(start, end), start };
}

function stripChars(text, charRe) {
    // Removes single chars matching charRe; map[i] = original index of stripped char i.
    let out = '';
    const map = [];
    for (let i = 0; i < text.length; i++) {
        if (charRe.test(text[i])) continue;
        out += text[i];
        map.push(i);
    }
    map.push(text.length);
    return { text: out, map };
}

function countBefore(hay, needle, limit) {
    let count = 0;
    let i = hay.indexOf(needle);
    while (i !== -1 && i < limit) {
        count++;
        i = hay.indexOf(needle, i + needle.length);
    }
    return count;
}

function nthIndexOf(hay, needle, n) {
    let i = -1;
    for (let k = 0; k <= n; k++) {
        i = hay.indexOf(needle, i + 1);
        if (i === -1) return -1;
    }
    return i;
}

function mapPointToRawOffset(caret, mesText, raw) {
    const { text: stripped, toRaw } = stripComments(raw);
    const paras = splitParagraphs(stripped);
    if (!paras.length) return null;

    // Locate the pressed top-level block and the rendered text before the press point.
    let node = caret.node instanceof Element ? caret.node : caret.node.parentElement;
    if (!node || !mesText.contains(node)) return null;
    let block = node;
    while (block !== mesText && block.parentElement !== mesText) block = block.parentElement;
    if (block === mesText) block = node === mesText ? mesText : node;
    const blockText = block.textContent ?? '';
    const ordinal = block === mesText ? 0 : Array.prototype.indexOf.call(mesText.children, block);
    const before = textBeforePoint(block, caret.node, caret.offset);

    // Paragraph by fingerprint containment, block ordinal as tie-break.
    const blockFp = fingerprint(blockText);
    let chosen = null;
    if (blockFp.length >= 3) {
        const candidates = paras
            .map((p, i) => ({ p, i }))
            .filter(x => fingerprint(x.p.text).includes(blockFp));
        if (candidates.length === 1) {
            chosen = candidates[0];
        } else if (candidates.length > 1) {
            chosen = candidates.reduce((best, x) =>
                Math.abs(x.i - ordinal) < Math.abs(best.i - ordinal) ? x : best);
        }
    }
    if (!chosen) {
        // Regex-rewritten display (or unmatchable block): positional fallback.
        const blockCount = mesText.children.length;
        if (blockCount === paras.length && ordinal >= 0 && ordinal < paras.length) {
            chosen = { p: paras[ordinal], i: ordinal, positional: true };
        }
    }
    if (!chosen) return null;

    let strippedOffset = chosen.p.start;
    if (!chosen.positional && before !== null) {
        const w = wordAt(blockText, before.length);
        if (w) {
            // Press position inside the needle — without it, capped CJK needles land the
            // caret up to 8 chars early (needle start instead of the pressed character).
            const delta = Math.max(0, Math.min(before.length - w.start, w.word.length));
            const occurrence = countBefore(blockText, w.word, w.start);
            // Search a markdown-stripped copy first so needles crossing **emphasis** still
            // match; the rendered needle has no markdown chars either.
            const md = stripChars(chosen.p.text, /[*_~`]/);
            const mdIdx = nthIndexOf(md.text, w.word, occurrence);
            if (mdIdx !== -1) {
                strippedOffset = chosen.p.start + md.map[Math.min(mdIdx + delta, md.map.length - 1)];
            } else {
                const rawIdx = nthIndexOf(chosen.p.text, w.word, occurrence);
                if (rawIdx !== -1) strippedOffset = chosen.p.start + rawIdx + delta;
            }
        }
    }
    return toRaw[Math.min(strippedOffset, toRaw.length - 1)];
}

// ------------------------------------------------------------------
// Tap outside the open editor: save if changed, cancel if not
// ------------------------------------------------------------------

// A scroll gesture also starts with a pointerdown, so the close decision must wait for
// pointerup: close only on a genuine tap (small movement, short duration). Dismiss scope:
// any tap that is NOT on the edit textarea itself, the ✓/✕ edit buttons, or another edit
// pencil — including taps elsewhere within the same message (avatar, name, padding).
const DISMISS_EXCLUDE = '#curEditTextarea, .mes_edit_buttons, .mes_edit';
let outsideTap = null;

function onOutsidePointerDown(event) {
    outsideTap = null;
    if (!settings().enabled) return;
    const textarea = document.getElementById('curEditTextarea');
    if (!textarea) return;
    const el = toElement(event.target);
    if (!el || el.closest(DISMISS_EXCLUDE)) return;
    outsideTap = { id: event.pointerId, x: event.clientX, y: event.clientY, t: Date.now() };
}

function onOutsidePointerUp(event) {
    if (!outsideTap || event.pointerId !== outsideTap.id) return;
    const tap = outsideTap;
    outsideTap = null;
    if (Date.now() - tap.t > 600) return; // long hold (e.g. long-press elsewhere), not a tap
    const slop = settings().slopPx ?? DEFAULTS.slopPx;
    if (Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > slop) return; // scroll/drag
    const textarea = document.getElementById('curEditTextarea');
    if (!textarea) return;
    const el = toElement(event.target);
    if (el && el.closest(DISMISS_EXCLUDE)) return;
    const mes = textarea.closest('.mes');
    if (!mes) return;

    const mesId = Number(mes.getAttribute('mesid'));
    const original = ctx().chat?.[mesId]?.mes ?? '';
    const changed = textarea.value.trim() !== original.trim();
    mes.querySelector(changed ? '.mes_edit_done' : '.mes_edit_cancel')?.click();
}

// ------------------------------------------------------------------
// Settings UI
// ------------------------------------------------------------------

function applyEnabledState() {
    document.body.classList.toggle(BODY_CLASS, !!settings().enabled);
}

function renderSettings() {
    const host = document.getElementById('extensions_settings2') || document.getElementById('extensions_settings');
    if (!host || document.getElementById('longpress_edit_settings')) return;
    host.insertAdjacentHTML('beforeend', `
        <div id="longpress_edit_settings">
            <div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header">
                    <b>Long-press Edit</b>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
                </div>
                <div class="inline-drawer-content">
                    <label class="checkbox_label">
                        <input id="longpress_edit_enabled" type="checkbox">
                        <span>Enabled (long-press message text to edit at that word)</span>
                    </label>
                    <label>
                        <span>Long-press delay (ms)</span>
                        <input id="longpress_edit_delay" class="text_pole" type="number" min="200" max="2000" step="50">
                    </label>
                </div>
            </div>
        </div>
    `);
    const enabled = document.getElementById('longpress_edit_enabled');
    const delay = document.getElementById('longpress_edit_delay');
    enabled.checked = !!settings().enabled;
    delay.value = settings().delayMs;
    enabled.addEventListener('change', () => {
        settings().enabled = enabled.checked;
        applyEnabledState();
        ctx().saveSettingsDebounced();
    });
    delay.addEventListener('change', () => {
        const value = Number(delay.value);
        settings().delayMs = value >= 200 && value <= 2000 ? value : DEFAULTS.delayMs;
        delay.value = settings().delayMs;
        ctx().saveSettingsDebounced();
    });
}

// ------------------------------------------------------------------
// Init
// ------------------------------------------------------------------

(function init() {
    settings();
    applyEnabledState();
    renderSettings();
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, { capture: true, passive: true });
    document.addEventListener('pointerup', onPointerEnd, true);
    document.addEventListener('pointercancel', onPointerEnd, true);
    document.addEventListener('contextmenu', onContextMenu, true);
    document.addEventListener('selectstart', onSelectStart, true);
    document.addEventListener('click', onClickCapture, true);
    console.log('[Long-press Edit] loaded');
})();
