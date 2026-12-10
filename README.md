# Einer

A Chrome / Chromium Manifest V3 extension for keeping job application profiles in your browser.

## Screenshots

| Saved profiles | Résumé import | Settings |
| --- | --- | --- |
| ![Profile list showing two sample job titles and locations, with Attach and Add profile buttons](docs/screenshots/profiles.png) | ![Expanded Add profile form with title and location filled from a sample résumé](docs/screenshots/resume-import.png) | ![Settings tab with résumé prefilling enabled and the Remove button visible](docs/screenshots/settings.png) |

## Load the extension

Using Node.js 22.13+ or 24+, run:

```sh
npm ci
npm run build
```

Open `chrome://extensions`, enable developer mode, choose **Load unpacked**, and select **dist/**. Pin Einer and open it on a browser tab.

## Connect the Notion job tracker

Create an internal Notion connection with read and insert content access. Grant it access to the job database through the database’s Connections menu. In Einer Settings, enter the database link and connection token once. The token is kept in the extension’s local IndexedDB. Disconnect in Settings to remove it.

Click the floating **+** on a job page to write only **Date** (Asia/Bangkok) and **Job Link**. The tracker’s date filters place the row in its existing weekly view. A second click for the same URL and date reports that it is already saved. The toolbar popup’s Attach controls still use the local tracker.

## Private LinkedIn PDF backend

The single-user service reads the first page of a text-based LinkedIn PDF with PDF.js. It stores each successfully analyzed PDF and its original extracted fields together in SQLite. Identical uploads reuse the existing row. The server receives the file when you select it. Edits you make afterward are saved in your browser. Disconnecting stops future uploads. Image-only PDFs require manual entry.

For OpenAI-assisted field extraction, configure `OPENAI_API_KEY` on the backend (the systemd unit reads `/etc/einer-pdf/openai.env`). In the LinkedIn import form, select **Send parsed PDF text to OpenAI** before choosing the file. The server sends up to 12,000 characters from the first page through the Responses API with `store: false`. It caches successful results per PDF and model. The default model is `gpt-5-mini`; set `EINER_OPENAI_MODEL` to override it.

For a development server, install the Node dependencies above and run the following in Bash with Node 24:

```bash
export EINER_TOKEN="$(openssl rand -hex 32)"
export EINER_DATA_DIR="$HOME/.local/share/einer-pdf"
node backend/server.mjs
```

The server listens on 127.0.0.1:8765. For a remote server, keep an SSH tunnel open from the computer running Chrome:

```powershell
ssh -NT -o ExitOnForwardFailure=yes -L 127.0.0.1:8765:127.0.0.1:8765 user@your-server
```

In **Settings → LinkedIn PDF storage**, enter the server token and choose **Connect server**. With the server disconnected, PDFs are analyzed inside Chrome. The supplied Linux systemd unit uses a private service account, reads its token from `/etc/einer-pdf/token.env`, and stores PDFs in `/var/lib/einer-pdf/profiles.sqlite`. Back up that database to preserve the uploads.

## Using Einer

- The **Pin / Unpin** switch in the header shows a green circular **+** in the top-right corner of HTTP and HTTPS pages after you allow website access. Drag **+** to move it. New pages remember its position. Click or tap it to save the current URL to the connected Notion job tracker. Unpin removes the button across tabs. Chrome restricts extensions on its internal pages and the Web Store.
- **Attach / Remove**, below the header, associates Einer with the active tab for the current browser session. Closing the tab removes its attachment. This scaffold does not read page content or submit applications.
- Clicking either **Attach** control on a job page records its exact URL and today’s date locally. View jobs saved with the floating **+** in your Notion tracker. Each URL is recorded once. Detaching leaves its saved row in place.
- Under **Profile**, expand **Add profile**. Give the profile a name, enter its headline and location, or choose or drop a PDF, DOCX or TXT résumé of up to 5 MB. Review the fields and save. You can create multiple profiles.
- Choose **LinkedIn profile** to import your details. Select your downloaded LinkedIn profile PDF (up to 5 MB), archive ZIP, or English-language Profile.csv and Positions.csv files. A text-based PDF suggests the name, headline and location from its first page. Review the suggested Headline before saving. CSV imports use the profile headline when available and fall back to the most recently started ongoing position. Missing fields can be entered manually. Einer saves the reviewed Name, Headline and Location in this browser.
- Profiles can share a job title and have different names. Click a profile name to rename it. Older profiles display their saved job title until renamed.
- Choose **Attach** beside a saved profile to use it on the current tab. Select **Attached** to clear that selection. Hover over a profile or focus its controls to reveal **×** on the right, then confirm **Delete?** to remove the profile and its résumé.
- **Settings** controls résumé prefilling. The importer recognizes explicit labels such as `Job title: Designer` and `Location: Berlin`. For PDFs it reads up to three pages of embedded text. The filename provides a fallback title. Scanned PDFs can be attached and completed manually.
- Profile details and original documents are stored in IndexedDB for this extension. Résumé and ZIP/CSV imports run locally. LinkedIn PDF processing follows the server setting. Removing the extension clears its data.

Popup dimensions are controlled by `--popup-width` and `--popup-height` in `extension/popup.css`. The initial size is 360 × 440 CSS pixels.
