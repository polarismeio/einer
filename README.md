# Einer

A Chrome / Chromium Manifest V3 extension for keeping job application profiles in your browser.

## Screenshots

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

Configure the single-user backend with `NOTION_TOKEN` and `NOTION_DATA_SOURCE_ID` in the root-only file `/etc/einer-pdf/notion.env`, then restart the service. Grant the integration read and insert access to **Remote Engineering Jobs**. Connect the extension to your Einer server in Settings.

Both **Attach** buttons and the floating **+** send the current URL to the backend. The server writes only **Date** (Asia/Bangkok) and **Job Link**. The tracker’s date filters place the entry in the appropriate weekly view. Repeat saves for the same URL and date reuse the existing row. Detaching leaves the entry in Notion.

## Backend

Einer uses the [backend worker in Astra](https://github.com/polarismeio/astra/tree/main/backend/einer) for PDF analysis, profile storage, Notion writes, and Google Drive authorization. Backend source, dependency updates, and service configuration are maintained there.

In **Settings → Einer server**, enter your existing server token. For this private deployment, keep your SSH tunnel open:

```powershell
ssh -NT -o ExitOnForwardFailure=yes -L 127.0.0.1:8765:127.0.0.1:8765 user@your-server
```

Uploaded PDFs and analysis results are stored by the Astra worker. Google Drive upload and removal of server copies remain pending authorization and implementation. Reviewed profile edits are saved in the extension.

## Using Einer

- The **Pin / Unpin** switch in the header shows a green circular **+** in the top-right corner of HTTP and HTTPS pages after you allow website access. Drag **+** to move it. New pages remember its position. Click or tap it to save the current URL to the connected Notion job tracker. Unpin removes the button across tabs. Chrome restricts extensions on its internal pages and the Web Store.
- **Attach / Remove**, below the header, associates Einer with the active tab for the current browser session. Closing the tab removes its attachment. This scaffold does not read page content or submit applications.
- Under **Profile → Add profile**, choose your LinkedIn profile PDF (up to 5 MB). Review the suggested Name, Headline and Location, fill in any missing details, and save.
- Profiles can share a job title and have different names. Click a profile name to rename it. Older profiles display their saved job title until renamed.
- Choose **Attach** beside a saved profile to use it on the current tab. Select **Attached** to clear that selection. Hover over a profile or focus its controls to reveal **×** on the right, then confirm **Delete?** to remove the profile and its résumé.
- Profile details and original documents are stored in IndexedDB for this extension. LinkedIn PDF processing follows the server setting. Removing the extension clears its data.

Popup dimensions are controlled by `--popup-width` and `--popup-height` in `extension/popup.css`. The initial size is 360 × 440 CSS pixels.
