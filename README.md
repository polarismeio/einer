# Einer

A Chrome / Chromium Manifest V3 extension for keeping job application profiles in your browser.

## Screenshots

![Signed-out screen with Astra login and Pin/Unpin](docs/screenshots/sign-in.png)

| Saved profiles | LinkedIn PDF import | Settings |
| --- | --- | --- |
| ![Profile list showing two sample job titles and locations, with Attach and Add profile buttons](docs/screenshots/profiles.png) | ![LinkedIn PDF import with extracted profile details](docs/screenshots/linkedin-import.png) | ![Settings tab showing the Einer server connection](docs/screenshots/settings.png) |

## Load the extension

Using Node.js 22.13+ or 24+, run:

```sh
npm ci
npm run build
```

Open `chrome://extensions`, enable developer mode, choose **Load unpacked**, and select **dist/**. Pin Einer and open it on a browser tab.

## Connect the Notion job tracker

Configure `EINER_NOTION_TOKEN` and `EINER_NOTION_SOURCE` in Astra’s private `/etc/astra/app.env` configuration. Grant the integration read and insert access to **Remote Engineering Jobs**. Sign in to Astra in the extension Settings.

Both **Attach** buttons and the floating **+** send the current URL to the backend. The server writes only **Date** (Asia/Bangkok) and **Job Link**. The tracker’s date filters place the entry in the appropriate weekly view. Repeat saves for the same exact URL reuse the existing row across dates. The header Remove action moves the entire matching row to Notion trash.

## Backend

Einer uses the [Python backend in Astra](https://github.com/polarismeio/astra/tree/main/ops/einer) for PDF analysis, profile storage, Notion writes, and Google Drive authorization. Backend source, dependency updates, and service configuration are maintained there.

On the sign-in screen, sign in with your Astra administrator email and password. No manual Einer token is needed. Only the administrator account can use the current shared Drive and Notion integrations. Sessions expire after seven days; Sign out revokes the session. The extension stores the session token, never your password. Until Astra verifies the session, only sign-in and Pin/Unpin are available. Profile viewing, creation, editing, deletion, PDF imports, and job attachment require authentication. The popup checks its session every 30 seconds and rechecks access before local profile operations; expired/revoked sessions lock the workspace. For this private deployment, keep your SSH tunnel open:

```powershell
ssh -NT -o ExitOnForwardFailure=yes -L 127.0.0.1:8765:127.0.0.1:8765 user@your-server
```

Astra stores extracted profile fields and uploads PDFs to the connected Google Drive. After verification, it clears the server PDF bytes and retains the Drive file ID. Reviewed profile edits are saved in the extension.

## Using Einer

- The **Pin / Unpin** switch in the header shows a green circular **+** in the top-right corner of HTTP and HTTPS pages after you allow website access. Drag **+** to move it. New pages remember its position. Click or tap it to save the current URL to the connected Notion job tracker. The floating + hides while the Einer popup is open, where Attach handles the current job link; it returns when the popup closes if still pinned. Unpin removes the button across tabs. Chrome restricts extensions on its internal pages and the Web Store.
- **Attach / Remove**, in the header immediately left of Pin, reflects the current URL in Notion. Attach saves the job; Remove trashes its matching row(s). **Apply**, below the header, discovers and fills available job-application fields using the selected profile. It does not submit applications.
- Under **Profile → Add profile**, choose your LinkedIn profile PDF (up to 5 MB). Review Name, Headline, Location, Phone, Email and LinkedIn URL, then review or add education entries (school, discipline, degree, GPA). Missing values stay blank. Save writes the reviewed details to Astra and the browser; cards show contact and education details under **Show details**. Each card starts collapsed and expands independently; **Hide details** collapses it again.
- Click the pencil immediately to the left of **×** to edit Name, Headline, Location, Phone, Email, LinkedIn URL, and education entries. **Save changes** updates the same profile in Astra and this browser; **Cancel** discards the draft. The original PDF and saved work history are preserved.
- Profiles can share a job title and have different names. Click a profile name to rename it. Older profiles display their saved job title until renamed.
- Choose **Attach** beside a saved profile to use it on the current tab. Select **Attached** to clear that selection. Hover over a profile or focus its controls to reveal **×** on the right, then confirm **Delete?** to remove the profile. The server first marks its Drive PDF filename with `[removed] `, then deletes its stored profile and extraction data; the browser card is removed after success. A Drive failure leaves the card for retry. If other saved profiles share the PDF, it is marked only when the last one is removed. Older local-only profiles without a uniquely matching server import cannot be used to guess a Drive file; the removal status explains when no linked server PDF was found.
- Reviewed profile details are stored in IndexedDB for this extension. PDF imports require Astra sign-in and always go through the backend; they do not silently fall back to local parsing. PDFs are archived in Drive. Removing the extension clears its local data.

Popup dimensions are controlled by `--popup-width` and `--popup-height` in `extension/popup.css`. The initial size is 360 × 440 CSS pixels.

## Authentication regression check

With Playwright and Chromium installed in your QA environment, run `node qa/auth-gate.mjs` from the repository root. If Playwright is installed separately, set `EINER_PLAYWRIGHT_MODULE` to its module path. Run `npm run build` first. This browser check mocks API responses to exercise signed-out access, login, non-admin rejection, session revocation, and signing out during a pending import. It does not use production credentials.

Run `node qa/popup-launcher.mjs` with the same Playwright setup to verify floating-button visibility across popup open/close, multiple popups, navigation, and unpinning.

Run `node qa/profile-details.mjs` with the same Playwright setup to check education/phone editing, backend payloads, expanded cards, and deletion failure/retry.

Run `node qa/profile-edit.mjs` with the same Playwright setup to check edit/cancel, failed-save recovery, preserved profile/PDF identity, and legacy record migration.

## Application history

Open a job page while signed in. **Application**, to the left of Profile, shows matching Notion positions and the profile used to apply. A **non-empty Profile** marks a row as applied; the Applied checkbox is ignored. The search covers the last three calendar months using **Date** in Notion (the date the job was added, not a separately recorded application date). Blank Profile rows are excluded.

The Application history heading, description, and Refresh button appear only when matching past applications exist. History errors remain visible separately.

When pinned, the floating + smoothly widens when matches are found and shows the same results below. It remains draggable and still saves the current link. The panel clears when the company changes or you sign out, and hides while the extension popup is open. **Refresh** bypasses the server's 60-second history cache.

Company identification uses the saved job URL, supported recruiting-platform tenant URLs, the company website in **Company Name** (a hyperlink or a `[https://…]` text suffix), or JobPosting structured metadata. Shared job-board domains are not treated as company identities. Unidentified or conflicting companies and service failures display an explicit status. Only the current URL and structured company name/site are sent to Astra; page text is not uploaded. This search does not modify Notion records or fill Profile automatically.

![Application tab with sample positions and profiles](docs/screenshots/applications.png)

![Expanded floating button with sample application history](docs/screenshots/application-launcher.png)

Run `node qa/application-history.mjs` with the Playwright setup above to verify the Application tab, profile attribution, refresh/errors, company navigation, stale responses, floating expansion, and sign-out. The test uses fixture records and does not write to Notion.

## Greenhouse autofill

Open **Application**, choose a saved profile and click **Apply**. Field names and profile values are read-only text. Make changes in **Profile**, then return to Application to load the updated values. Green circular checks appear only after Einer verifies that the page retained an entered value or a committed dropdown selection. Search text alone never counts as a selected school or country. Empty history hides its heading, description and Refresh button.

Direct Greenhouse pages use browser mouse and keyboard input automatically. Chrome requires debugger access in the installed manifest; it cannot be requested as an optional permission. After updating from an older version, reload Einer in `chrome://extensions` and approve any Chrome permission prompt before filling. Chrome shows its debugging banner while Einer operates the current, directly opened Greenhouse tab. The driver uses a shared variable session tempo, lognormal key timings, Shift transitions, distance/target-size dependent curved pointer paths, varied in-target landing points and wheel bursts ([model details](docs/input-rhythm.md)). It approaches controls with pointer movement, rechecks the target before pressing, sends wheel steps to reveal off-screen fields and dropdown options, types with key-down/key-up events, and verifies the page's retained value (including phone formatting). This adapts the focus, movement, wheel, key-release and read-back patterns from the local Bot Virus desktop implementation; it does not control the Windows desktop cursor or claim human identity.

Chrome may close the popup when the job page receives a mouse click. The background worker owns the fill operation and finishes independently; reopen Einer to see verified field results. Press **Escape on the job page** to stop. Switching tabs, navigating, signing out or the three-minute session limit also stops browser input and detaches the debugger. CV uploads and submission remain manual. For browser-level input, open an embedded application directly on Greenhouse; embedded forms use the existing DOM mode automatically. Debugger commands are restricted to input actions for the authenticated session's exact active document. No arbitrary DevTools commands are accepted.

The saved LinkedIn profile URL is copied to the clipboard and pasted into its application field with Ctrl+V, then verified. This replaces the clipboard contents with that URL, as a normal copy does. Chrome requires `offscreen` and `clipboardWrite` permissions for the background copy helper; the extension does not read unrelated clipboard contents. The helper closes after copying.

The popup remembers its last tab, each tab's scroll position, expanded profile cards and the selected application profile. It validates the Astra session before revealing protected content, without displaying intermediate Settings or Profile screens. Authentication failures still show sign-in. Successful fills use the individual checkmarks rather than a completion paragraph.

Profiles now separate **Phone country code** (country + calling code) and **Phone number**. Existing international numbers are split with libphonenumber metadata; national numbers without a country are not assigned a country from location. Shared codes such as +1 retain the region, so Canada is not confused with the US. Greenhouse receives the selected phone country and the national number separately. A manually selected conflicting country is preserved and the number is not filled until the country matches. Ordinary single-phone-input forms still receive the combined international number.

Supported fields include name, email, phone, LinkedIn, plain-text location and available profile links. School, degree, discipline and GPA use the saved education entries. On modern Greenhouse forms, Einer adds the necessary education rows using the page's Add another button. Degree aliases cover associate, bachelor, master, MBA, MD, PhD, JD, engineer’s degree and high school; BEng stays a bachelor’s degree. A generic “Doctorate” requires review rather than guessing MD or PhD. UC Berkeley matches the full University of California - Berkeley name (including comma/“at” variants), searches by Berkeley, and retains that equivalence when filling its degree and discipline. Other campuses are not treated as equivalent. Searchable dropdowns focus and clear the search input, type the query character by character, wait for suggestions, then select and verify the committed value. Typing stops if focus moves, the user intervenes, the page cancels input, or the application changes. The embedded-form fallback uses extension events. Direct Greenhouse pages use Chrome’s input API. Schools and disciplines require a unique matching option; unavailable or ambiguous options are marked for review instead of silently choosing another qualification.

Existing page answers are preserved. City autocomplete, custom questions, consent, CV uploads and submission remain manual. Filling does not mark an application as applied in Notion. Embedded forms may request permission for their Greenhouse origin; hidden and unrelated frames are excluded. No application-form content is sent to Astra or OpenAI.

![Read-only profile values and verified success indicators](docs/screenshots/greenhouse-autofill.png)

Browser input has a loaded-extension fixture test (`node qa/browser-input.mjs`) and transport authorization tests. To test the actual toolbar popup under Linux, run `xvfb-run -a env EINER_HEADED=1 node qa/browser-input-popup.mjs` with the same Playwright environment. The fixture uses a synthetic profile and a test-only authentication stub; production authentication is unchanged. `node qa/browser-input-live.mjs` is an opt-in live smoke check using synthetic values with non-read requests blocked.

With the Playwright setup above, run `node qa/education-aliases.mjs`, `node qa/phone-education.mjs`, `node qa/greenhouse-autofill.mjs`, and `node qa/greenhouse-permissions.mjs`. They cover phone storage and migration, shared calling codes, read-only values, controlled dropdowns, degree aliases, repeated education, missing options, native validation, existing answers, stale documents, and iframe permissions. Phone parsing also has Node unit tests. Live dropdown smoke checks use synthetic values with non-read network requests blocked; no application is submitted.

Reference: [Greenhouse integration options](https://support.greenhouse.io/hc/en-us/articles/200721644-Choose-a-careers-page-integration-option), [education field model](https://docs.greenhouse.io/job-board.html), and [libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js).

### Google accounts per Chrome profile

In **Settings**, sign in with the Astra administrator account, then connect **Google Drive** and **Gmail** separately. Google opens an account chooser; the accounts can differ. Return to Settings to see the connected email addresses. Each Chrome profile receives its own local identifier, so signing into the same Astra account does not share these Google connections across Chrome profiles. Do not clone an existing Chrome user-data directory if you want a new connection identity.

Drive uses `drive.file` for new PDFs uploaded by Einer. Gmail requests `gmail.readonly` and verifies the selected mailbox; this release adds authentication, not automatic verification-code retrieval or entry. Google credentials stay encrypted on Astra, not in extension storage. Disconnect removes this browser's stored grant and cancels pending authorization without deleting Drive files. It does not revoke Google's app-wide permission, which can also affect other connections to the same Google account.

New profile records and uploaded PDFs are isolated by browser. Profiles created before this release retain their original server/Drive association for editing and removal; they are not silently moved to a newly selected account. Reupload a PDF as a new profile to store it in the newly connected Drive. Switching an existing Drive connection to a different account is blocked while that browser has archived PDFs; use another Chrome profile or remove those profiles first.

The existing SSH tunnel must forward the backend on local port **8765** and the configured Google callback on **18765**:

```powershell
ssh -NT -o ExitOnForwardFailure=yes -L 127.0.0.1:8765:127.0.0.1:8765 -L 127.0.0.1:18765:127.0.0.1:8765 root@134.209.211.194
```

Use the existing tunnel if these forwards are already active. In the Google Cloud project used by Einer, enable both Drive API and Gmail API and, while the OAuth app is in Testing, add each account as a test user. Keep `http://localhost:18765/oauth/google/callback` as the configured authorized redirect. Consent and any Google account approval must be completed by the account owner.

Validation: `node --test tests/*.test.js`, `npm run build`, and `qa/google-connections.mjs` (two isolated Chrome contexts with mocked Google consent/API responses).

### Instant popup status

Reopening Einer restores the last selected tab, account and Google connection statuses, local profiles, and the last application display for the same browser tab and URL. Session validation and live status checks run in the background, updating the existing view when they finish. Cached data is display-only: protected controls wait for session validation, and filling still rescans/verifies the live page. A temporary network failure preserves the saved view; an expired/revoked session or sign-out clears it. Status is stored locally in extension-origin IndexedDB, bound to the current Astra session, and never synchronized across Chrome profiles.

Browser regression checks: `qa/popup-cache.mjs` holds network responses to verify immediate rendering, background updates, offline display, expiry clearing and rejection of stale writes after session replacement. `qa/popup-state.mjs` verifies tab, expansion and scroll restoration.

### Attach a resume from Google Drive

Resume controls live in Settings; the Application tab contains application fields and verification controls. Einer currently uses the specific Drive file you select. It does not rank resumes against a job description or automatically select the best one.

On a Greenhouse application, open **Settings → Resume / CV → Choose from Google Drive**. Select one PDF, DOC, DOCX or Google document from the Drive account connected in this Chrome profile. Return to the job page, reopen Einer, review the selected filename and click **Download resume**. Allow Chrome’s download permission when prompted. Einer saves the file under **Downloads/Einer** and a copy inside this Chrome profile. Click **Attach resume** to attach the saved browser copy, without another Drive download or Google prompt. **Update local copy** downloads a fresh copy when the Drive document changes. Editing or deleting the Downloads file does not change the browser copy; you can also select that downloaded file manually using the website’s Attach button. Local copies are scoped to the signed-in Astra account and Chrome profile. Google authorization can still expire or be revoked, and selecting a new file can require consent. Google documents are exported as PDF. Files are limited to 5 MB, downloaded through Astra in memory, and never retained as server files by this workflow.

Enable [Google Picker API in the Polaris project](https://console.cloud.google.com/apis/library/picker.googleapis.com?project=794737705956) before using the chooser. This uses Google's native Picker OAuth flow and the existing `drive.file` permission; it does not request access to all Drive files or require a browser API key. The existing OAuth callback tunnel must remain open.

Attachment is explicit and independent of **Apply**. Einer targets only an unambiguous Resume/CV file input on an accessible Greenhouse form. It preserves an already selected file, rejects incompatible types, and stops if the active tab/document/session changes. A successful selection means the file reached the page's input and its change handler; review the site's own upload status before submitting. Einer never submits the application. Cover-letter attachments and other applicant-tracking systems are not included.

`qa/drive-resume.mjs` tests the extension/background/page path with a synthetic PDF and mocked backend, including file preservation, cover-letter exclusion and no submission. Google Picker consent itself must be completed interactively by the user.

### Fill a Greenhouse email verification code

Connect **Gmail** in Settings for this Chrome profile. When the job page displays its security-code prompt, open **Application → Security code → Fill code from Gmail**. Einer reads the newest matching message and fills the code; you review and click Submit yourself. It supports a single input or eight one-character inputs on the supported Greenhouse job-board hosts. No additional Gmail scope is needed beyond the existing read-only connection.

Matching requires the application email on the page, the company from Greenhouse's page title, the exact application-code subject, an approved Greenhouse sender with Gmail's passing DKIM result, and a recent message (within ten minutes and no earlier than one minute before the prompt was first observed). Other mail, spam/trash, older codes, ambiguous codes and populated code fields are left alone. Codes and email bodies are not persisted or logged. Missing metadata, changed templates, or unsupported prompts require manual entry. An expired or revoked Google grant requires reconnection in Settings.

`qa/gmail-code.mjs` exercises single and split inputs, matching context, no-match status, active-tab checks, user-entry races and no submission in Chrome with a synthetic Gmail response. Astra's `test_einer_verification.py` covers server-side matching, isolation and connection changes. A live email and application are not exercised by these tests.

### Floating + / X button

The pinned button checks whether the current exact URL is saved in the configured Notion job tracker, across all dates. **+** adds Date and Job Link; **X** moves the entire matching row to Notion's trash. If duplicate rows contain that exact URL, X removes all those duplicates. It does not clear only the Job Link cell. Other URLs remain untouched; query strings and fragments remain part of the exact match.

The button refreshes on navigation, returning to the tab, closing Einer and periodically while the page is visible. It waits for a confirmed status before enabling an action. Dragging does not activate removal. Failed or partial removals recheck Notion rather than showing a false success. Trashed rows remain recoverable through Notion.

### Automatic opening on job pages

With website access granted, Einer opens its toolbar popup when you enter or switch to a recognized job/career page. Detection uses job/career URL patterns and structured JobPosting metadata, including navigation inside a site. It does not repeatedly reopen after dismissal or open over a background tab. If access has not been granted, use **Settings → Enable job-page access** once. Unpin hides the floating button; it retains website access for automatic opening.

Chrome 127+ supports automatic toolbar-popup opening, but Chrome closes the popup when you click outside it. Einer cannot keep this native popup permanently open. Page detection is heuristic and may miss custom career pages without recognizable URLs or metadata. Scanning runs automatically; separate Scan fields and Fill fields buttons are removed. An unidentified company no longer produces the Notion Company Name instruction; saved-job status is shown by Attach/Remove.
