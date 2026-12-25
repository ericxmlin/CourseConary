# Course Canary for Chrome

A desktop Chrome visit can request a refresh of a source you already connected to a Course Canary account. The extension reads no page content. A private calendar URL, an AI key and a Canvas password should never go into the popup.

## Pair a page

1. Use Chrome 120 or later with permission to load unpacked extensions. [Download and extract the ZIP](https://ericxmlin.github.io/CourseConary/course-canary-extension.zip) or use this repository’s `extension` folder. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the folder containing `manifest.json`.
2. Open a course in Course Canary and choose **Sources**. For a connected source with an eligible HTTPS course page, expand **Optional browser extension** and choose **Create and copy pairing**. This replaces the previous code for this source. Keep the copied code private.
3. Open the Course Canary toolbar popup, paste the code, check the course page and app address, then select **Pair course page**. Grant access only if both sites are familiar. Chrome grants access by host. The extension checks the exact scheme, host, port and path before making a request.
4. Open or reload the paired page in a regular tab. Check **Sources** in Course Canary for the outcome. Repeat for other sources.

Pairing requires the account server. The static demo cannot issue codes. Use HTTPS for the app, or `http://localhost:3000` or `http://127.0.0.1:3000` in development. Course pages must have a specific path without query parameters. Gradescope and calendar feed addresses are excluded. Visits ignore a trailing slash, query and fragment. Navigating within a single-page app may require a reload.

## Privacy and removal

The worker stores pairings in local extension storage restricted to trusted extension contexts. Chrome grants no course access on installation. A registered top-level page sends the worker a visit signal. After validating the sender and grants, the worker sends a bearer token and connection ID to the paired app's `POST /api/extension`. It sends no cookies, page text, URL or browsing history. An accepted request means the server received the trigger. Refreshes follow your source settings and may be throttled.

Use **Unpair** in the popup to remove a local trigger. Chrome permissions still needed by other pairings remain active. Use **Revoke pairing** in **Sources** to invalidate the code on the server, especially if the code was exposed or a device was lost. Pairing codes expire after 30 days. Revoking a Chrome site permission also prevents new requests for that pairing.

## Verification

From the repository root, `npm test` exercises client behavior against a mock Chrome API and server authorization against a local fixture. The Playwright suite loads the unpacked extension in a fresh bundled Chromium profile and checks the worker, popup and initial grants. The installation test skips managed browsers selected through `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.
