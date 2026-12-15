# Browser input model

This implementation adapts the local `bot-virus2/solutions/bot_virus_v2/bot.py` reviewed for this change (SHA-256 `f42f6d85e085aa9706503229461d1db71a0cc5a652155d4fa9c8f90c42ba3eda`). It is a browser-input adaptation, not a claim of identical desktop behavior or human identity.

| Local bot behavior | Einer implementation |
| --- | --- |
| One session tempo, initially 0.85–1.2, bounded drift 0.7–1.4 | `InputRhythm` is created per authenticated input session and shared across mouse, wheel and keyboard actions. |
| Lognormal holds and gaps | Character holds use median 105 ms, sigma 0.3, bounds 45–250 ms. Start-to-start intervals use median 115 ms, sigma 0.45, bounds 40–600 ms, with occasional 250–800 ms pauses. Scheduling uses a monotonic clock and accounts for elapsed time. |
| Shift around capitals and shifted ASCII punctuation | US ASCII key/code descriptors, Shift press, variable lead, character press/release, variable tail, Shift release; cancellation releases held modifiers. Shift goes down only after the key before it, so that key is never capitalised (the desktop bot's schedule allows that). |
| Overlapping key presses | Text is typed in stretches of up to 12 characters (`type` action). A key goes down before the previous one is up whenever the sampled gap is shorter than the hold; the same key never overlaps itself. Focus and the retained value are checked between stretches. |
| Gaps by hand and finger | Each gap is the lognormal interval times a factor from a QWERTY touch-typing map: alternating hands 0.85, same hand 1.0, same finger 1.3, repeated key 1.1, plus 5 % per key width of distance beyond 2. |
| Slips that are noticed and erased | In plain text boxes only (not masked, numeric, search or combobox fields), a stretch of six or more characters gets one slip with probability min(0.45, 2.5 % per character): a neighbouring key, sometimes one more character, a 120–900 ms pause, then Backspace. The stretch ends with the exact text and the retained-value check still applies. |
| Modifier chords | Ctrl is pressed and released around Select All and paste, with releases on cancellation. |
| Movement depends on distance and target width | Duration follows the local `90 + 105 × log2(1 + distance / max(8, width))` millisecond formula and session tempo. |
| Lognormal speed profile and curved paths | Normalized lognormal progress, bend/wave components, fading correlated variation, nominal 8 ms samples. CDP and browser scheduling can deliver these more slowly. |
| Avoid other controls and viewport edges | Curvature is flipped or reduced against visible button/link rectangles; generated points are bounded to the viewport. The target is hit-tested again after approach and hover pause. |
| Varied landing points and corrections | Gaussian samples inside the visible target with edge margins (whole pixels). A long move ends past or short of the target 70 % of the time and then corrects after a short pause; every move of more than 12 px stops 0.5–2.5 spread short, rests 120–300 ms and finishes in one-pixel steps 4–12 ms apart. |
| Whole-pixel reports | Pointer positions are whole pixels; a report at an unchanged pixel survives 11 % of the time and the report times carry 0–1.9 ms of slot jitter. |
| Mouse-button holds and press drift | Median 85 ms lognormal hold, bounded 50–200 ms. In 97 % of clicks the pointer shifts 1–3 whole pixels the way it was moving while the button is down (`buttons: 1`), never more than the control leaves room for, and the button comes up 25–45 ms after the last shift, where the pointer is. A click that follows a movement rests 90 ms on the control before pressing. |
| First movement of a session | The pointer enters from the toolbar side (right edge, top) instead of the viewport corner; 70 % of sessions drift 15–70 px and pause before the first deliberate move. |
| Keyboard/mouse transitions | Variable pauses before switching interaction modes. |
| Wheel ticks and settling | The requested distance becomes whole 100 px notches (at least one), with tempo-linked pauses and a settling pause. Geometry is measured again before more scrolling, so the notch rounding is corrected by the next measurement. |
| Focus and read-back checks | Existing focus, document, active-tab, retained-value and selected-option checks remain. LinkedIn URLs still use the requested clipboard paste. |

Not imported: clicks outside the chosen control, drag-like movement during a press, leaving and entering a control by its edge (needs the previous control's rectangle) and the desktop bot's 45 % slip rate per field. Application data must stay exact, which the retained-value check enforces after every stretch. Browser input cannot read or move the Windows desktop pointer and does not reproduce XTest/USB polling. The 8 ms slots are nominal; CDP and browser scheduling can deliver them more slowly. The initial browser pointer location is the transport's known position, not an OS pointer query.

## Validation

Deterministic unit tests exercise 250 path seeds, whole-pixel paths and the share of repeated reports, narrow edge targets, key schedules (no key goes down twice, text order, Shift ordering, rollover, exact text after slips) and the wheel notches. Background tests check typing, release of held keys on failure, and the click sequence with press drift. Browser tests verify retained form values, clipboard paste, native selects, cancellation and generated events. The actual toolbar-popup workflow is tested separately under headed Chrome.

`qa/input-profile.mjs` runs the shipped background code through a real Chromium page and prints what the page received next to the human ranges of the local Bot Virus calibration (24 sessions). Keyboard and click rows are inside those ranges. The pointer-speed rows depend on stroke length and target size: the calibration covers long moves to large buttons, while form fields are short moves to 32 px targets, so they can fall below the range. This is a reference measurement, not a detector score and not a claim of indistinguishability from human activity.
