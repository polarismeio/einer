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

**Settings → OpenAI API** shows the server key status, model and estimated USD spend for today and this month across all Einer profiles (UTC). Counts begin at the first tracked response. Estimates use standard short-context list rates with cached input discounts. They exclude other apps, credits, taxes and billing adjustments. Use **View balance** and **OpenAI usage** for official account figures.

![Example OpenAI usage with simulated costs](docs/screenshots/openai-usage.png)

On the sign-in screen, sign in with your Astra administrator email and password. No manual Einer token is needed. Only the administrator account can use the current shared Drive and Notion integrations. Sessions expire after seven days; Sign out revokes the session. The extension stores the session token, never your password. Until Astra verifies the session, only sign-in and Pin/Unpin are available. Profile viewing, creation, editing, deletion, PDF imports, and job attachment require authentication. The panel checks its session every 30 seconds and rechecks access before local profile operations; expired/revoked sessions lock the workspace. Einer connects directly to `https://e-astra.duckdns.org`; no SSH tunnel is needed.

Astra stores extracted profile fields and uploads PDFs to the connected Google Drive. After verification, it clears the server PDF bytes and retains the Drive file ID. Reviewed profile edits are saved in the extension.

## Using Einer

After a refresh or interruption, reopen the same application and press **Apply**. Einer checks the current page for restored answers and résumé uploads before filling gaps. Workday continues from the open step and stops at Review. If the site discarded unsaved information, Einer can only see what remains on the page. Clear an answer or remove a file first if you want it replaced.

- The **Pin / Unpin** switch in the header shows a green circular **+** in the top-right corner of HTTP and HTTPS pages after you allow website access. Drag **+** to move it. New pages remember its position. Click or tap it to save the current URL to the connected Notion job tracker. The floating + hides while the Einer panel is open, where Attach handles the current job link; it returns when the panel closes if still pinned. Unpin removes the button across tabs. Chrome restricts extensions on its internal pages and the Web Store.
- **Attach / Remove**, in the header immediately left of Pin, reflects the current URL in Notion. Attach saves the job; Remove trashes its matching row(s). **Apply**, below the header, tailors and attaches a resume and fills available application fields using the selected profile. It does not submit applications.
- Under **Profile → Add profile**, choose your LinkedIn profile PDF (up to 5 MB). Review Name, Headline, Location, Phone, Email, LinkedIn URL, GitHub URL and Portfolio or demo URL, then review or add education entries (school, discipline, degree, GPA). Missing values stay blank. Save writes the reviewed details to Astra and the browser; cards show contact and education details under **Show details**. Each card starts collapsed and expands independently; **Hide details** collapses it again.
- Click the pencil immediately to the left of **×** to edit Name, Headline, Location, Phone, Email, LinkedIn URL, and education entries. **Save changes** updates the same profile in Astra and this browser; **Cancel** discards the draft. The original PDF and saved work history are preserved.
- Profiles can share a job title and have different names. Click a profile name to rename it. Older profiles display their saved job title until renamed.
- Choose **Attach** beside a saved profile to use it on the current tab. Select **Attached** to clear that selection. Hover over a profile or focus its controls to reveal **×** on the right, then confirm **Delete?** to remove the profile. The server first marks its Drive PDF filename with `[removed] `, then deletes its stored profile and extraction data; the browser card is removed after success. A Drive failure leaves the card for retry. If other saved profiles share the PDF, it is marked only when the last one is removed. Older local-only profiles without a uniquely matching server import cannot be used to guess a Drive file; the removal status explains when no linked server PDF was found.
- Reviewed profile details are stored in IndexedDB for this extension. PDF imports require Astra sign-in and always go through the backend; they do not silently fall back to local parsing. PDFs are archived in Drive. Removing the extension clears its local data.

Click the Einer toolbar icon to open the Chrome side panel. It follows the active tab in that window. Chrome controls its size and side. Job pages no longer trigger a toolbar popup.

## Authentication regression check

With Playwright and Chromium installed in your QA environment, run `node qa/auth-gate.mjs` from the repository root. If Playwright is installed separately, set `EINER_PLAYWRIGHT_MODULE` to its module path. Run `npm run build` first. This browser check mocks API responses to exercise signed-out access, login, non-admin rejection, session revocation, and signing out during a pending import. It does not use production credentials.

Run `EINER_HEADED=1 node qa/auto-open.mjs` to check the toolbar configuration and floating button across panel opening, navigation and closing. Run `node qa/popup-launcher.mjs` for pin and unpin behavior.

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

## Availability and currency

Greenhouse, Ashby, ApplyToJob, Gem, Workable, Zoho Recruit and Workday share the Chrome side panel. For start availability, Einer prefers **2 weeks** or an equivalent such as **14 days**. If only ranges are available, it chooses **1–2 weeks** before **2–4 weeks**. It leaves incompatible choices for review. For a separate currency field, Einer selects **USD** or its U.S. dollar equivalent. It does not convert the salary amount.

## Workday applications

On a hosted `*.myworkdayjobs.com` job posting, choose a profile and click **Apply** in Einer. The panel shows filling and saving progress and stays open through **Save and Continue**.

If a privacy notice locks the registration fields, review it on Workday and press **Apply** again once the fields unlock. A disabled **Create Account** button alone does not prevent filling the fields.

Einer then:

1. Generates and checks a tailored PDF before clicking Workday’s **Apply**. After selecting **Autofill with Resume**, Einer waits for Workday to show the next screen. It uploads directly when the uploader is ready. If Create Account or sign-in appears first, it keeps the same PDF and waits until the account screen closes before uploading. If generation fails or autofill is unavailable, Einer stops.
2. For a new account, chooses **Sign in with Email** and **Create Account**. Fills your profile email and a generated password, ticks the required agreements and presses **Create Account**.
3. If Workday asks you to verify the email, reads the link from the Gmail account connected in **Settings** and opens it. The link must be on the same Workday site.
4. Signs in with the saved password.
5. Fills each application step from your profile and saved answers and presses **Save and Continue**. Einer reuses the prepared PDF if a later step still requires a résumé. It keeps saved résumés after refresh and leaves **Additional Attachments** and **Cover Letter** for you.
6. For **How did you hear about us?**, Einer types **LinkedIn** and presses Enter in searchable fields. It selects the first enabled exact match when LinkedIn appears more than once and keeps existing answers.
7. Stops at **Review**, where Einer shows its own **Submit** button. Review the application on Workday, then press it to send. Einer never submits without that press.

If Workday opens the same job’s upload screen in a new active tab, Einer follows it. If you are already on **Autofill with Resume**, press **Apply** in the panel. When the job details are missing, Einer temporarily opens the original posting in a background tab. It waits for the uploaded filename or Workday confirmation before continuing.

When no matching download is present, Workday can use its existing internal PDF cache before generating a résumé. A match requires the same Astra account, profile data, posting content and selected template ID. Template modification time and version are checked when available. A different tracking query does not invalidate the match. Files in Downloads alone cannot establish which job and profile they belong to.

On **My Experience**, check the imported history for omissions. Einer tidies role descriptions and fills required blanks from the work history extracted from your LinkedIn PDF. It matches each existing row by company, title and dates, independent of row order. If a match is ambiguous, complete the indicated field on Workday and press **Apply** again. Einer never adds jobs. Check imported roles, dates and employers before submitting. Einer matches education by school, dates and field of study. If the selected profile has at least one education entry, Apply removes extra numbered Workday education rows from the end, even if populated. Check the profile count before applying. If Workday requests confirmation, confirm on the page and press Apply again. The saved profile stays unchanged.

Under **Profile → Application answers**, set relocation, contact method, recruiting SMS, drug test, relatives and prior employment when the employer is absent from your history. Desired total annual compensation uses your saved pay amount. An unanswered required question pauses Apply. For unfamiliar Workday wording, Astra sends screening labels and saved screening preferences to OpenAI. For questions about meeting education and experience requirements, it also sends the job description and relevant work and education records. Review matches before submitting.

Under **Profile → Application answers**, Language defaults to English with the fluency box checked and reading, speaking and writing set to Fluent. Clear Language to skip this section. Workday uses the matching language row or adds one when needed. Existing choices are preserved.

In **Profile → Edit**, enter **Postal / ZIP code** below City. Einer keeps leading zeros, spaces and hyphens and uses the saved value for ZIP, postcode and postal code questions.

Under **Application fields**, each required Workday question gets a green checkmark when the form contains a valid answer. Review shows required questions from steps saved by Einer.

On Workday’s **Self Identify** step, Einer fills an empty Name with the selected profile’s full name and Date with today’s date in the browser’s local time zone. Employee ID stays untouched.
For the Workday disability form (CC-305), Einer treats the three checkboxes as one question. It uses the saved Disability preference and keeps existing selections. For unfamiliar wording, Astra asks OpenAI to classify the question and three options without sending your selection. If the mapping is ambiguous or the preference is blank, choose the answer yourself.


Under **Profile → Application answers**, each profile defaults to Yes for age 18 or older, a high school diploma or GED, and U.S. work authorization. Choose No or Leave blank separately for each question. Einer matches these questions locally.

For Workday screening, Einer answers **Yes** to the generic job-country and Spain work authorization questions and **2 weeks** for start availability. Sponsorship and U.S. work authorization follow the selected profile separately. Desired annual salary uses the profile compensation amount. Check the currency before submitting a local-currency form. Einer does not convert the USD amount.

While the Workday tab is in front, Einer works it with the same pointer, scroll and typing model as Greenhouse (see [docs/input-rhythm.md](docs/input-rhythm.md)); text over 120 characters is inserted in one step, like a paste. A full application takes a few minutes. If you switch tabs, it carries on by setting fields directly. **Cancel** on Chrome’s debugging bar stops it. If Cloudflare (or the employer's site) shows a “verify you are human” check, Einer stops, releases the page and says so in the panel. It never clicks or types into the check and does not try to get past it: complete it yourself in that tab and Einer carries on from where it was, within ten minutes. If Cloudflare blocks the connection outright (a 1020-style refusal, which is not a check you can complete) the run stops with that message; try again later or from another network.

It also stops, and names what it needs, when it cannot find the verification email (the profile email must be the connected Gmail), when a required field has no answer in your profile (add your street address and postal code to the profile so those are filled), and at agreements about marketing, background checks, arbitration or waivers, which it never accepts. Do that on Workday, then press **Apply** again; values already on the page are kept.

The password is stored unencrypted in this Chrome profile, one per employer site and email. Removing the extension deletes it.

Run `EINER_REAPPLY_TEST=1 node qa/workday.mjs` to check saved résumés after a reload. Run `node qa/workday.mjs` after building to run the whole flow against an offline Chromium fixture. Use `EINER_HEADED=1 EINER_PANEL_TEST=1 node qa/workday.mjs` to test the side panel across page navigation.

## Check an existing résumé and the installed version

**Generate résumé** and **Apply** check Chrome’s download history for the selected profile and posting before reading the job description. Both actions stop and display “Résumé already exists in Downloads/Einer.” when a matching PDF is present. No fields are filled and no attachment is uploaded. A match on the same profile, company and position folder can also stop a different requisition with the same title. Move the PDF elsewhere if you need to start again. Files copied by hand or removed from Chrome’s download history may be invisible to Einer.

For a new résumé, expand the full job description before generating. Einer uses the longer structured posting when it extends a visible excerpt and rejects obvious truncation. The bottom-right corner of the panel shows the last six characters of the personal build revision. Hover for the full revision. Other builds show the extension version.

## Generate a résumé without a form

If Einer cannot read a posting, a **Job description** box appears above **Generate résumé**. Paste one complete listing with the job title and employer if known (100 to 50,000 characters). Click **Generate résumé** again. OpenAI extracts the title and employer, then uses the full pasted text to tailor your résumé. Cancel clears the paste and returns to automatic reading. Switching jobs or profiles also clears the text.

Open a job posting, choose a profile in the Application tab and click **Generate résumé** beside **Application fields**. Allow downloads if prompted. Keep the posting and side panel open while Astra prepares the PDF using your connected Drive template. Einer saves it as `Downloads/Einer/<profile name>/<company>-<position title>/<profile name>.pdf` and shows the downloaded filename. You can then attach it to your email. This action leaves page controls untouched and sends no messages.

## Embedded job applications

On Comeet, open the job posting and choose **Allow www.comeet.co** if prompted. Approve the site in Chrome, select a profile and click **Apply**. The job title, employer and description come from the posting. The contact fields and résumé picker belong to the application frame. Review the result and submit on the site yourself.

Einer also checks direct, visible HTTPS frames on other sites for an application title or path and a recognizable form. If more than one qualifies, open the intended application directly. Frames nested inside other frames and redirected frame addresses are outside this workflow.

## Gem

Open a posting on `jobs.gem.com` and click **Apply** in Einer. The scanner recognizes inline application sections with separate **Apply and save** and **Apply without saving** buttons. Review the answers and résumé on the page, then choose the submission option yourself.

Run `node qa/gem.mjs` to test a posting with detached labels, separate radio questions, a hidden résumé picker and a compensation section in offline Chrome.

## Workable

Start on the **Overview** or open a direct Workable application link, including `/apply/?autofill`. On a fresh application, Einer loads the public posting for the same account and verifies the job code and title before generating the résumé. Choose a profile in Einer and click **Apply**. Einer opens the matching application, downloads the tailored PDF and sends the same PDF through **Import resume from → My computer**. It waits for parsing, rescans the form and fills empty supported fields. Existing résumés are kept. If the posting has no import menu, Einer uses the standard résumé attachment first.

After import, or when a résumé is already attached, Einer checks Education and Experience separately. It fills empty sections from your saved education and work history, preserving any existing rows or open edits. Month pickers use only dates with a known month and year. Review partial sections yourself.

Matching contact values get a checkmark. Differences stay on the page for review. Check the imported history, cover letter and written answers before submitting on Workable. If Workable displays a cookie dialog, choose your preferences and press Apply again. If the posting cannot be loaded, open Overview and retry.

Run `node qa/workable.mjs` with Playwright for an offline test. Use `EINER_WORKABLE_DIRECT=1` for direct entry, add `EINER_WORKABLE_MISMATCH=1` for a different job code, or set `EINER_WORKABLE_ERROR=1` for import rejection. To replay saved rendered HTML, set `EINER_WORKABLE_REPLAY=1` and provide `/tmp/work-posting.html` and `/tmp/work-form.html`.

## Zoho Recruit

Open a hosted posting at `https://<company>.zohorecruit.com/jobs/Careers/<job-id>/<title>`. Choose your profile and press **Apply** in the side panel. Einer reads the description before opening **I’m interested**, uploads the tailored PDF to **Autofill Application**, waits for Zoho to confirm parsing, then fills empty contact and address fields. On postings without the parser, Einer uses the standard Resume attachment first. If you opened the form before Einer could read the description, reopen the posting to generate a résumé.

Check the country and phone prefix, complete custom questions, optional history and any CAPTCHA, then submit on Zoho. Einer skips the photo input and keeps existing résumés. If parsing fails, check the uploader before retrying.

Run `node qa/zoho.mjs` with the Playwright setup for the offline test. To replay saved rendered copies, put the posting and form HTML in `/tmp/zoho-posting.html` and `/tmp/zoho-form.html` and set `EINER_ZOHO_REPLAY=1`. Use `EINER_ZOHO_ERROR=1` or `EINER_ZOHO_FALLBACK=1` separately to test failed parsing or the standard attachment.

## ApplyToJob (JazzHR)

Open a hosted HTTPS posting at `<company>.applytojob.com/apply/<job-id>/<title>`, choose your profile in the side panel and click **Apply**. Einer fills contact and address fields, uses the existing compensation rules, and can draft professional questionnaire answers, including optional text areas. It reads the JobPosting metadata and selects the tailored PDF through **Attach resume**. Existing field values and pasted or attached résumés are kept. Complete any Human Check, review the application and submit on the site.

Run `node qa/applytojob.mjs` with the Playwright setup to test the extension offline. Set `EINER_JAZZ_HTML` to a saved Return posting to replay its HTML with external requests and page scripts blocked.

## Ashby autofill

From **Overview** or **Application** on a hosted `jobs.ashbyhq.com` posting, select an Einer profile and click **Apply** once. From Overview, Einer reads the posting, opens the matching Application link in the same browser tab, and checks the employer and job title before filling. Opening a posting alone never starts Apply. The extension uses Ashby’s structured job description, the saved profile, and the same Astra services used for Greenhouse. It can select a matching city, fill contact details and supported questions, and select a tailored PDF in the dedicated résumé field. The separate résumé parser and cover letter are left alone.

Under **Profile → Application answers → Work arrangement**, new and existing profiles default to **Remote**. You can select Hybrid, On-site or Leave blank. Einer preserves existing choices and skips ambiguous options. Review communication consent and upload confirmation on Ashby. Submit on the website. A selected file alone does not confirm an upload. Custom company domains and other application layouts have not been tested.

After building with Playwright available, run `node qa/ashby.mjs` for the offline Overview flow and `EINER_ASHBY_DIRECT=1 node qa/ashby.mjs` for direct entry.

## Greenhouse autofill

Open **Application**, choose a saved profile and click **Apply**. Field names and profile values are read-only text. Make changes in **Profile**, then return to Application to load the updated values. Green circular checks appear only after Einer verifies that the page retained an entered value or a committed dropdown selection. Search text alone never counts as a selected school or country. Empty history hides its heading, description and Refresh button.

Direct Greenhouse pages use browser mouse and keyboard input automatically. Chrome requires debugger access in the installed manifest; it cannot be requested as an optional permission. After updating from an older version, reload Einer in `chrome://extensions` and approve any Chrome permission prompt before filling. Chrome shows its debugging banner while Einer operates the current, directly opened Greenhouse tab. The driver uses a shared variable session tempo, lognormal key timings, Shift transitions, distance/target-size dependent curved pointer paths, varied in-target landing points and wheel bursts ([model details](docs/input-rhythm.md)). It approaches controls with pointer movement, rechecks the target before pressing, sends wheel steps to reveal off-screen fields and dropdown options, types with key-down/key-up events, and verifies the page's retained value (including phone formatting). This adapts the focus, movement, wheel, key-release and read-back patterns from the local Bot Virus desktop implementation; it does not control the Windows desktop cursor or claim human identity.

Start **Apply** on the job tab. Once filling starts, you can close the panel or switch tabs. Closing the panel keeps browser input active. Switching to another tab or Chrome window moves the rest of that run to direct filling in the original Greenhouse form. Switching to a different desktop app alone can leave Chrome input active, including use of the clipboard for LinkedIn. Embedded forms use direct filling from the start. Background tabs may run more slowly. Reopen Einer on the job tab to check the results. Press **Escape** on the job page during filling to stop. Closing, discarding or navigating the tab interrupts the workflow. Browser input is limited to the authenticated foreground document for up to three minutes.

The saved LinkedIn profile URL is copied to the clipboard and pasted into its application field with Ctrl+V, then verified. This replaces the clipboard contents with that URL, as a normal copy does. Chrome requires `offscreen` and `clipboardWrite` permissions for the background copy helper; the extension does not read unrelated clipboard contents. The helper closes after copying.

The panel remembers its last tab, each tab's scroll position, expanded profile cards and the selected application profile. It validates the Astra session before revealing protected content, without displaying intermediate Settings or Profile screens. Authentication failures still show sign-in. Successful fills use the individual checkmarks rather than a completion paragraph.

Profiles now separate **Phone country code** (country + calling code) and **Phone number**. Existing international numbers are split with libphonenumber metadata; national numbers without a country are not assigned a country from location. Shared codes such as +1 retain the region, so Canada is not confused with the US. Greenhouse receives the selected phone country and the national number separately. A manually selected conflicting country is preserved and the number is not filled until the country matches. Ordinary single-phone-input forms still receive the combined international number.

Supported fields include name, email, phone, LinkedIn, plain-text location and available profile links. School, degree, discipline and GPA use the saved education entries. On modern Greenhouse forms, Einer adds the necessary education rows using the page's Add another button. Degree aliases cover associate, bachelor, master, MBA, MD, PhD, JD, engineer’s degree and high school; BEng stays a bachelor’s degree. A generic “Doctorate” requires review rather than guessing MD or PhD. UC Berkeley matches the full University of California - Berkeley name (including comma/“at” variants), searches by Berkeley, and retains that equivalence when filling its degree and discipline. Other campuses are not treated as equivalent. Searchable dropdowns focus and clear the search input, type the query character by character, wait for suggestions, then select and verify the committed value. Typing stops if focus moves, the user intervenes, the page cancels input, or the application changes. The embedded-form fallback uses extension events. Direct Greenhouse pages use Chrome’s input API. For schools, degrees and disciplines, Einer selects the first enabled match in the displayed order, including recognized aliases.

Existing page answers are preserved. Einer selects the first matching city suggestion, using the saved region to distinguish locations with the same name. On Apply, Einer checks recognized standalone applicant privacy agreements and verifies the browser’s checkbox state. Bundled terms, optional marketing, and ambiguous consent remain manual. **Apply** never submits the form or marks a job applied in Notion. Embedded forms may request permission for their Greenhouse origin. Hidden and unrelated frames are excluded.

### Greenhouse questions

In **Profile**, enter **City** below **Location**. Expand **Application answers** to configure each profile separately. New profiles start with a copy of the current account answers. Edit any response or select **Leave blank**. Saving changes only this profile. Older profiles that used account defaults copy those values the next time you save them. The U.S. residence setting can use the profile location or an explicit answer. Transgender identity stays blank unless you choose an answer. Saved choices are matched locally and applied before drafting begins. Keep the application tab active while the menus open. Some Greenhouse menus require foreground keyboard input. If you switch away during selection, return to the form and press Apply again for any remaining menus.

**U.S. person (export controls)** defaults to Yes. Review it separately for each profile. Direct U.S. person questions use this choice locally. Tax and certification questions require manual review.

**U.S. citizen** and **Authorized to work in the United States** each default to Yes and can be changed independently. Check both for each profile. Sponsorship is a separate question.

While simple fields fill, Astra sends batches of unfilled custom question labels to OpenAI to identify which profile fields they ask about. Saved personal answers stay out of this label-only classification request. Clear local matches take priority. The extension checks unfamiliar matches against the wording before using a saved answer.

**Referral** starts at N/A. **Hispanic/Latino** and **Veteran status** start at No. Change these per profile or clear them for manual entry. **Default annual base pay** is in whole USD. For expected salary fields, Einer asks Astra to extract the job’s annual USD base range with OpenAI and uses the midpoint. Without one clear range it uses your saved amount. Leave the default empty to review those cases manually. Current salary, hourly rates and total compensation stay manual.

Set **State of permanent residence** yourself. It starts blank and stays independent of your city. Greenhouse can show the state name, abbreviation or both.

**Current contract role questions** defaults to **N/A for all companies**, including profiles with the former Maven Clinic default or a saved N/A. Select specific employers using a semicolon-separated list or choose **Answer manually**. Explicit contractor questions can be answered locally before the job description or AI results arrive. A conflicting employer name blocks this answer. A matching current or undated role in your profile also leaves the question for review. For unfamiliar wording, Astra sends only the company name and question text to OpenAI for classification.

![Application answers in the profile editor](docs/screenshots/profile-answers.png)

A red asterisk marks required fields. Checkmarks indicate values retained by the page. Check answers before clicking **Submit**, particularly if you change profiles.

Einer sends supported required professional text questions and the job posting to Astra. Astra uses OpenAI with the profile headline, work history and education to draft and review answers of up to 200 words each. Project answers draw on descriptions under the relevant company and position. Astra reviews answers individually and retries rejected drafts once. When a past incident is missing, a draft may describe a proposed approach in conditional language. Verify each draft and supply any missing facts before submitting. For a 150–250 word request, Einer accepts 150–200 words. Incompatible ranges remain manual. The model receives no fixed answer preferences. Existing answers, unavailable options, unclear locations, combined eligibility questions and unsupported questions remain for manual review. Drafts appear on the job page and in the Application tab.

Run `node --test tests/questions.test.js` and `node qa/questions.mjs` to check phrasing, sensitive question handling, field matching, preservation of manual answers and response limits with simulated services.

![Read-only profile values and verified success indicators](docs/screenshots/greenhouse-autofill.png)

Browser input has a loaded-extension fixture test (`node qa/browser-input.mjs`) and transport authorization tests. To run the isolated browser input fixture under Linux, run `xvfb-run -a env EINER_HEADED=1 node qa/browser-input-popup.mjs` with the same Playwright environment. The fixture uses a synthetic profile and a test-only authentication stub; production authentication is unchanged. `node qa/browser-input-live.mjs` is an opt-in live smoke check using synthetic values with non-read requests blocked.

With the Playwright setup above, run `node qa/education-aliases.mjs`, `node qa/phone-education.mjs`, `node qa/greenhouse-autofill.mjs`, and `node qa/greenhouse-permissions.mjs`. They cover phone storage and migration, shared calling codes, read-only values, controlled dropdowns, degree aliases, repeated education, missing options, native validation, existing answers, stale documents, and iframe permissions. Phone parsing also has Node unit tests. Live dropdown smoke checks use synthetic values with non-read network requests blocked; no application is submitted.

Reference: [Greenhouse integration options](https://support.greenhouse.io/hc/en-us/articles/200721644-Choose-a-careers-page-integration-option), [education field model](https://docs.greenhouse.io/job-board.html), and [libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js).

### Google accounts per Chrome profile

In **Settings**, sign in with the Astra administrator account, then connect **Google Drive** and **Gmail** separately. Google opens an account chooser; the accounts can differ. Return to Settings to see the connected email addresses. Each Chrome profile receives its own local identifier, so signing into the same Astra account does not share these Google connections across Chrome profiles. Do not clone an existing Chrome user-data directory if you want a new connection identity.

Drive uses `drive.file` for new PDFs uploaded by Einer. Gmail requests `gmail.readonly` and verifies the selected mailbox; Einer uses it to find a matching Greenhouse application security code. Google credentials stay encrypted on Astra, not in extension storage. Disconnect removes this browser's stored grant and cancels pending authorization without deleting Drive files. It does not revoke Google's app-wide permission, which can also affect other connections to the same Google account.

New profile records and uploaded PDFs are isolated by browser. Profiles created before this release retain their original server/Drive association for editing and removal; they are not silently moved to a newly selected account. Reupload a PDF as a new profile to store it in the newly connected Drive. Switching an existing Drive connection to a different account is blocked while that browser has archived PDFs; use another Chrome profile or remove those profiles first.

The backend and Google callback use `https://e-astra.duckdns.org`; no local port forwarding is required. In the Polaris Google Cloud OAuth client, register `https://e-astra.duckdns.org/oauth/google/callback` as an authorized redirect. Enable Drive API and Gmail API, and add each account as a test user while the OAuth app is in Testing. Consent must be completed by the account owner.

### Submit a Greenhouse application

![Separate Apply and Submit controls](docs/screenshots/submit.png)

Review your answers and attachments after **Apply**. Click **Submit** to check the form and click the visible Greenhouse submission button once. Missing required fields, unfinished file uploads and ambiguous targets block the click. Greenhouse may enforce additional requirements.

Start **Submit** on the active job tab. You can switch away while Einer waits for the code. If a security-code prompt appears within 20 seconds, Einer checks this Chrome profile’s connected Gmail for a recent matching message for up to 12 attempts, five seconds apart. It fills a single eight-character field or eight separate boxes. A code you type yourself is preserved. If the prompt is already open, use **Fill code from Gmail** to retry. Check Greenhouse for confirmation and click any separate final Verify button yourself. A Submit click alone does not confirm acceptance.

### Instant panel status

Reopening Einer restores the last selected tab, account and Google connection statuses, local profiles, and the last application display for the same browser tab and URL. Session validation and live status checks run in the background, updating the existing view when they finish. Cached data is display-only: protected controls wait for session validation, and filling still rescans/verifies the live page. A temporary network failure preserves the saved view; an expired/revoked session or sign-out clears it. Status is stored locally in extension-origin IndexedDB, bound to the current Astra session, and never synchronized across Chrome profiles.

Browser regression checks: `qa/popup-cache.mjs` holds network responses to verify immediate rendering, background updates, offline display, expiry clearing and rejection of stale writes after session replacement. `qa/popup-state.mjs` verifies tab, expansion and scroll restoration.

### Tailor and attach a resume with Apply

Under **Profile → Show details → Résumé template**, drop a DOCX or a text-based PDF up to 3 MB, or click to browse. Select the same profile on the Application tab and click **Generate résumé** to download the tailored PDF or **Apply** to use it on a supported form. A matching PDF in Downloads stops both actions before generation.

Einer makes one AI request for each new résumé draft. Einer ranks technologies for each job, puts supported matches first in Skills and highlights them under the employers where you used them. When a posting favors a different platform, the draft emphasizes relevant engineering work that carries over. The two most recent roles get priority, including documented leadership and mentoring. Astra converts the draft to PDF immediately, without a second AI request or editorial review. The download confirmation shows only the filename. After **Generate résumé** saves the PDF, use **Download DOCX** to save the editable Word copy in the same job folder. For uploaded templates, download the Word copy promptly while the generated files are cached. **Apply** attaches only the PDF.

![Profile template drop zone](docs/screenshots/profile-template.png)

Use a matching name, a Skills section and a separate bullet list for each position under Experience. DOCX preserves the Word styles and structure, though fonts and page breaks can vary. Use a single-column PDF with selectable text. PDF formatting is rebuilt and scanned images are unsupported.

The file belongs to this profile in this browser and takes precedence over Drive. Click or drop to replace it. Remove restores the Drive fallback. Deleting the profile also removes its local template. During generation Astra receives the file, uses the tailoring prompt, and converts the result to PDF without Google access. The uploaded file is temporary on Astra. The generated PDF stays available in memory for up to 15 minutes, and the generated edits can be reused to rebuild it.

#### Optional Drive fallback

![Resume template selection in Settings](docs/screenshots/resume-template.png)

In **Settings → Drive template (optional) → Select template from Drive**, choose your connected account’s `Resume/template.docs` once. The template must be a native Google document or DOCX (up to 5 MB). This keeps the existing `drive.file` access: Einer can read explicitly selected files and manage files it creates, without permission to read your whole Drive. The original template stays unchanged.

Enable [Google Picker API in the Polaris project](https://console.cloud.google.com/apis/library/picker.googleapis.com?project=794737705956) for the one-time selection. The Google callback uses the same public HTTPS hostname. Google authorization can expire or be revoked; reconnect when requested.

On a Greenhouse job, choose your saved profile and click **Apply**. Einer captures the job description, excluding application inputs, and sends it to Astra. Astra reads the editable Drive template and sends the job, skill rows, position headings, bullets and saved work history for drafting. Use a template with the selected profile’s name, accurate employment history and real bullet lists. Replace any sample claims before using it. Keep the positions in reverse chronological order. Astra edits only Skills and experience bullets. The prompt targets at least 15 bullets for the most recent role, at least 7 for the second and 5 to 6 for each earlier role. It prioritizes documented technical work, cybersecurity, leadership and mentoring in the latest role and aims to demonstrate 90% of the job’s required skills across the first two roles combined. Shorter or longer lists still download. If the draft omits a role, Einer retains its original bullets. Astra preserves the summary, title, education and remaining Word content. Verify facts and inspect the PDF before submitting.

In Settings, click **Select Resume folder** once and choose the existing **Resume** folder containing your template. Astra creates a job folder inside it, such as `Python+FastAPI+MongoDB+AWS [Ritual]`, containing `<Name>.docx` and `<Name>.pdf`. Folder technologies describe the target job, not necessarily the candidate’s skills. The editor retains the Word styles, numbering, images, headers and section settings. Google conversion may change line wrapping. Check the facts and page breaks before submitting. A temporary Google document used for PDF conversion is trashed after verification. The original template is neither moved nor changed.

Einer drafts 100–150 words for empty cover letter text fields, including optional ones. Astra uses the job description, saved work history and the matching tailored résumé when available. If the template is missing or generation fails, the letter can still use the profile and job description. Roles without descriptions appear with their saved titles and employers, without inferred duties. Existing letters and file uploads stay untouched. Timezone answers use the profile city and location, including daylight saving adjustments. Ambiguous locations and unmatched options need review.

Apply sends the job title, company, URL and description to Astra before field entry. Astra prepares the resume while Einer fills the supported fields. Download and attachment wait for both steps to finish. If resume generation succeeds, Einer saves the PDF as `Downloads/Einer/<profile name>/<company>-<position title>/<profile name>.pdf`, relative to Chrome’s download location. Chrome adds a number to duplicate filenames to preserve previous downloads. The attachment keeps the profile name, such as `Jane Doe.pdf`. Einer uses the PDF returned for the current task and rechecks the posting before attaching. If the posting changed or the filename differs from the selected profile, it stops. Review any existing attachment and remove it on Greenhouse before retrying. If the resume step fails, your filled fields remain on the page. There is no preview step. It preserves an existing resume and does not touch cover-letter uploads or submit the application. Review the website’s upload status and application before submitting.

The backend task continues if the panel closes. Return to the same job and press Apply again after an interruption; unchanged inputs reuse the task and files. Attachment continues in the original tab when you switch away. Signing out or changing the selected profile stops attachment. Files are processed in memory on Astra; only task state, generated text, IDs and hashes persist in the database. Generated PDFs also remain in Downloads and this Chrome profile’s extension storage.

Validation: `qa/browser-input-popup.mjs` tests the full extension path with mocked generation, a real PDF download/file input and 14 browser-filled fields. Set `EINER_SWITCH_TAB=1` to switch tabs during first-name entry and verify background completion. `qa/drive-resume.mjs` tests failure protections; `qa/job-description.mjs` tests extraction boundaries. Google consent and a real template/OpenAI/Drive conversion require an interactive live check after setup.

## AI fallback for application fields

Choose a profile and click **Apply** on an HTTPS application page. On a custom site, open one identifiable application form in the top tab. Einer scans the current form and starts résumé preparation when a suitable upload is present. It matches saved profile values locally and requests drafts for professional questions from Astra. It waits for the answer batches before typing, checks each control again and rescans for follow-up questions. The PDF is attached after field entry. After the hosted form adapters or on a Workday questions step, the same assistant checks remaining visible controls.

### Matching different wording

Einer checks **Profile → Application answers** for common screening questions. It recognizes variations such as “Would you consider moving for this role?” and “How would you prefer to be contacted?” The same matching code runs on hosted boards, Workday and custom forms. It can choose an equivalent dropdown label or a unique pay range. For a two-week start, it prefers an exact match and then a range ending at two weeks.

For unfamiliar wording, Einer asks Astra to identify the profile field in batches of up to 24 questions. This may use OpenAI credits. The request includes the question and, when available, short standard choices. For screening preferences it also includes the relevant saved choices. Review your answers before submission. An ambiguous match, an explicitly blank preference or an unavailable service can leave a field for review. On custom forms the panel explains these cases. Use **Apply** again after correcting the profile or retry an individual field.

After the page accepts a match, Einer can remember up to 256 question mappings for contact method, relocation and compensation in this Chrome profile. Each entry contains a question hash and the profile field name. Einer reads the current profile each time. A successful write confirms the page retained the value. You still need to check that the answer fits the question.

### Professional answers

For unresolved professional fields, the extension sends Astra the label, type, choices, group, placeholder, help, required flag and limits, plus available job description and the selected profile ID. Astra uses professional history and education to propose and review answers. This can use OpenAI credits. Saved language and work arrangement references resolve locally. On custom forms, the assistant also recognizes hash-routed application steps and isolated groups of controls without a form tag. For unfamiliar phone or email labels, AI can return a profile key. Einer resolves that key locally without including the saved phone number or email address in the model request. A mismatched country code requires review. Einer processes questions in batches of eight, rescans after each pass and checks again for delayed controls. A 24-pass limit prevents loops on changing forms. On custom forms the side panel lists scanned fields, marks verified fills with a checkmark and distinguishes existing answers from fields needing review.

The side panel reports the shared assistant’s results separately from résumé generation and platform-specific drafting. “Profile filled” counts saved answers verified locally. “AI checked” counts fields that reached the model, “answered” counts reviewed answers returned by Astra, and “applied” counts answers verified in the browser. Fields filtered by Astra and failed requests are reported separately.

### Answer one question

After scanning, click **✦ AI** beside an unanswered question in the Application tab. Einer requests a draft for that question or uses an available saved answer. It shows the result below the question and tries to fill only the corresponding empty control. A checkmark means the page accepted the entry. If the page rejects it, the draft remains available to copy. Review any unanswered questions on the page. This action leaves existing answers and attachments alone and never submits the form.

### Résumé uploads on custom forms

Apply looks for one clearly identified résumé target. It checks visible and hidden file inputs, linked labels and buttons, form-associated controls outside the form, open shadow roots, accessible same-origin frames and explicit résumé drop zones. The permission check only inspects the page. Apply can activate an unambiguous résumé upload button and wait briefly for a picker to appear. Selection is verified from the input or a matching preview. A selected file still requires review before submission.

Einer waits for upload progress to finish and recognizes filename previews with file sizes and replacement controls. Existing files are preserved. Ambiguous fields, incompatible formats, closed shadow roots, inaccessible frames and native file dialogs can require manual attachment. The scanner does not choose an arbitrary PDF field. Review answers, attachments and validation messages on the page.

If the normal job reader fails, Einer can send visible posting text from the open tab to Astra. Astra uses OpenAI to select the original description lines, title and employer. The extraction request excludes form controls, account panels, cookies and the page URL. Keep the posting visible while Einer works. A login screen or an application without posting text cannot supply a résumé description.

Professional written answers use the matching tailored résumé when available. Profile preferences and factual fields still come from saved answers.

When the posting and application appear together, sign in if needed and click **Apply** on that tab. Einer reads the rendered job page. If structured metadata is missing, it can recognize a single job column with responsibilities and qualifications alongside a separate form. It requires an identifiable title and employer and skips ambiguous listings.

When an application omits the description, Einer can read a linked parent job page on the same site. It checks the role title and structured job metadata and omits referral parameters, cookies and the referrer from that request. Keep the job tab active. Einer preserves existing files. Missing job metadata, multiple résumé fields or incompatible formats require manual attachment. Submit on the site after reviewing the selected file. Press Apply again on the next step. Unrecognized widgets, ambiguous choices, protected questions without saved mappings and unsupported embedded forms may require manual completion. Run `node qa/hidden-resumes.mjs`, `node qa/dynamic-forms.mjs` and `node qa/dynamic-panel.mjs` using the Playwright setup below. The panel check loads the built extension to exercise Chrome’s field metadata serialization.
