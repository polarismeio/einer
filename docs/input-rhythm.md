# Browser input model

This implementation adapts the local `bot-virus2/solutions/bot_virus_v2/bot.py` reviewed for this change (SHA-256 `f42f6d85e085aa9706503229461d1db71a0cc5a652155d4fa9c8f90c42ba3eda`). It is a browser-input adaptation, not a claim of identical desktop behavior or human identity.

| Local bot behavior | Einer implementation |
| --- | --- |
| One session tempo, initially 0.85–1.2, bounded drift 0.7–1.4 | `InputRhythm` is created per authenticated input session and shared across mouse, wheel and keyboard actions. |
| Lognormal holds and gaps | Character holds use median 105 ms, sigma 0.3, bounds 45–250 ms. Start-to-start intervals use median 115 ms, sigma 0.45, bounds 40–600 ms, with occasional 250–800 ms pauses. Scheduling uses a monotonic clock and accounts for elapsed time. |
| Shift around capitals and shifted ASCII punctuation | US ASCII key/code descriptors, Shift press, variable lead, character press/release, variable tail, Shift release; cancellation releases held modifiers. |
| Modifier chords | Ctrl is pressed and released around Select All and paste, with releases on cancellation. |
| Movement depends on distance and target width | Duration follows the local `90 + 105 × log2(1 + distance / max(8, width))` millisecond formula and session tempo. |
| Lognormal speed profile and curved paths | Normalized lognormal progress, bend/wave components, fading correlated variation, nominal 8 ms samples. CDP and browser scheduling can deliver these more slowly. |
| Avoid other controls and viewport edges | Curvature is flipped or reduced against visible button/link rectangles; generated points are bounded to the viewport. The target is hit-tested again after approach and hover pause. |
| Varied landing points and corrections | Gaussian samples inside the visible target with edge margins, followed by a small bounded short landing and correction. |
| Mouse-button holds | Median 85 ms lognormal hold, bounded 50–200 ms. |
| Keyboard/mouse transitions | Variable pauses before switching interaction modes. |
| Wheel ticks and settling | The requested scroll distance is split into 80–140 px steps plus an exact remainder, with tempo-linked pauses and a settling pause. Geometry is measured again before more scrolling. |
| Focus and read-back checks | Existing focus, document, active-tab, retained-value and selected-option checks remain. LinkedIn URLs still use the requested clipboard paste. |

Intentional mistypes, idle wandering, clicks outside the chosen control and drag-like movement during a press are not imported. Application data must stay exact. Per-character validation serializes key presses instead of overlapping letters as the desktop scheduler sometimes does. Browser input cannot read or move the Windows desktop pointer and does not reproduce XTest/USB polling. The initial browser pointer location is the transport's known position, not an OS pointer query.

## Validation

Deterministic unit tests exercise 250 path seeds, narrow edge targets, path endpoints, varied durations and key timings, and exact wheel-distance totals. Browser tests verify retained form values, clipboard paste, native selects, cancellation, generated Shift events, measured hold variation, non-central click locations and bounded wheel ticks. The actual toolbar-popup workflow is tested separately under headed Chrome. There is no detector score or claim that these tests establish indistinguishability from human activity.

## Workday

Workday runs use this model for clicks, wheel scrolling, typing, Enter and Escape. Text longer than 120 characters or containing line breaks is inserted with one `Input.insertText` call. A session belongs to one document and ends on navigation. Background tabs fall back to setting values and clicking from the page script.
