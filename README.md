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

Both **Attach** buttons and the floating **+** send the current URL to the backend. The server writes only **Date** (Asia/Bangkok) and **Job Link**. The tracker’s date filters place the entry in the appropriate weekly view. Repeat saves for the same URL and date reuse the existing row. Detaching leaves the entry in Notion.

## Backend

Einer uses the [Python backend in Astra](https://github.com/polarismeio/astra/tree/main/ops/einer) for PDF analysis, profile storage, Notion writes, and Google Drive authorization. Backend source, dependency updates, and service configuration are maintained there.

On the sign-in screen, sign in with your Astra administrator email and password. No manual Einer token is needed. Only the administrator account can use the current shared Drive and Notion integrations. Sessions expire after seven days; Sign out revokes the session. The extension stores the session token, never your password. Until Astra verifies the session, only sign-in and Pin/Unpin are available. Profile viewing, creation, editing, deletion, PDF imports, and job attachment require authentication. The popup checks its session every 30 seconds and rechecks access before local profile operations; expired/revoked sessions lock the workspace. For this private deployment, keep your SSH tunnel open:

```powershell
ssh -NT -o ExitOnForwardFailure=yes -L 127.0.0.1:8765:127.0.0.1:8765 user@your-server
```

Astra stores extracted profile fields and uploads PDFs to the connected Google Drive. After verification, it clears the server PDF bytes and retains the Drive file ID. Reviewed profile edits are saved in the extension.

## Using Einer

- The **Pin / Unpin** switch in the header shows a green circular **+** in the top-right corner of HTTP and HTTPS pages after you allow website access. Drag **+** to move it. New pages remember its position. Click or tap it to save the current URL to the connected Notion job tracker. The floating + hides while the Einer popup is open, where Attach handles the current job link; it returns when the popup closes if still pinned. Unpin removes the button across tabs. Chrome restricts extensions on its internal pages and the Web Store.
- **Attach / Remove**, below the header, associates Einer with the active tab for the current browser session. Closing the tab removes its attachment. Einer reads structured company metadata to look up application history; it does not submit applications.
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

## Greenhouse autofill baseline

On a Greenhouse application, open **Application**. Below any past applications, **Application fields** lists the visible fields and marks required ones with `*`. Choose a saved profile, review the proposed values, and click **Fill fields**. The attached profile is preferred when there is no previous selection; a single saved profile is selected automatically. A green circular check beside a field means Einer filled it and verified that the page retained the value without a native/ARIA validation error. Changing or clearing the value removes that success state on the next scan.

The baseline supports first name, last name, full name, email, phone, LinkedIn, GitHub, website/portfolio, and plain-text location fields when present. First/last names are suggested by splitting the saved Name at its first space: review and edit those suggestions, especially for compound names. GitHub/website values not saved in a profile can be entered in the preview. These per-application edits are temporary; they do not rewrite the saved profile.

Custom questions, consent controls, selects and autocomplete widgets (including Greenhouse's city, country and education dropdowns) are listed as **Manual**. Existing page answers are preserved. CV/other file uploads and application submission remain manual. Filling fields does not mark the application as applied in Notion.

Hosted modern and legacy Greenhouse forms and accessible embedded forms are supported. Embedded forms may show **Enable embedded Greenhouse form**, requesting access only to their Greenhouse origin. Other platforms and custom API-built forms on employer domains remain unsupported. Newly revealed fields are scanned while Application is open; **Scan fields** also reloads profiles. The extension sends only the reviewed field values to the selected application document; no form content is uploaded to Astra or OpenAI.

![Greenhouse field previews and verified success indicators](docs/screenshots/greenhouse-autofill.png)

Run `node qa/greenhouse-autofill.mjs` and `node qa/greenhouse-permissions.mjs` with the Playwright setup above. Tests cover field discovery, profile switching, input events, retained values, invalid/rejected values, preservation of existing answers, dynamic fields, hidden/unrelated frames, legacy markup, iframe permissions, and signing out during pending authorization. Fixtures are local; the public Greenhouse page was inspected read-only to verify its field structure.

Reference: [Greenhouse career-site integration options](https://support.greenhouse.io/hc/en-us/articles/200721644-Choose-a-careers-page-integration-option) and [Job Board API field model](https://docs.greenhouse.io/job-board.html).
