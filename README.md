# B. Beckford Law Firm – Reviews Website

A client review form. Reviews are saved as new rows in a Google Sheet by a small Node.js (Express) server, set up the same way as the Case Management Tool: a Google service account plus environment variables.

## Project structure

```text
ReviewBBeckford/
├── public/              # The page visitors see
│   ├── index.html
│   ├── css/style.css
│   └── js/script.js     # Posts reviews to /api/reviews
├── server.js            # Entry file for Hostinger (same as index.js)
├── index.js             # Entry file (package.json "main" / npm start)
├── server/
│   ├── index.js         # Express server: serves public/ and the API
│   └── reviews-sheet.js # Writes rows to Google Sheets
├── .env.example         # Environment variables to set
└── package.json
```

## Environment variables

| Variable | Required | Value |
| --- | --- | --- |
| `GOOGLE_SHEET_ID` | Yes | ID of the spreadsheet (the part between `/d/` and `/edit`). The full URL also works. |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | Yes | Service-account email. The one the Case Management Tool uses works. |
| `GOOGLE_PRIVATE_KEY` | Yes | `private_key` from the service-account JSON, including the BEGIN/END lines. |
| `GOOGLE_SHEET_NAME` | No | Tab name. Default `Reviews`. |
| `TIME_ZONE` | No | Time zone for "Submitted At". Default `America/Chicago`. |

Share the spreadsheet with the service-account email as **Editor**.

The **Reviews** tab and its headers are created automatically:
`Submitted At | Review ID | Client Name | Rating | Feedback | Marketing Consent | Status`.
If staff add or move columns, each value still goes under its matching header.

## Deploy on Hostinger

Hostinger runs Node.js apps on Business and Cloud plans.

1. In hPanel, go to **Websites → Add website → Node.js Apps**, and pick **Import Git repository** (this GitHub repo). Alternatively upload the files as a ZIP, without `node_modules` and `.env`.
2. Build settings:
   - Node version: **20** or newer
   - Entry file: `server.js` (Hostinger's default; `index.js` also works)
   - Start command: `npm start` (install: `npm install`)
3. Under **Environment variables**, add the variables from the table above.
4. Deploy, then attach the domain `reviews.bbeckfordlawfirm.com`. If the subdomain is currently a static site in `public_html`, remove or replace it so the Node.js app serves the domain.
5. Open `https://reviews.bbeckfordlawfirm.com/api/health`. It should show `"sheetConfigured": true`. Check the app's logs for `Google Sheets connection OK`.
6. Submit a test review and check the new row in the sheet.

After changing environment variables, redeploy or restart the app.

## Local development

Requires Node.js 20.6 or newer.

```sh
npm install
copy .env.example .env   # then fill in the values
npm run dev
```

Open `http://localhost:3000`.

## Review status

New reviews arrive with Status **Pending**. Once a review has been posted, set Status to **Uploaded** from the dropdown. Only upload a review when its Marketing Consent is **Yes**.

The dropdown options come from `STATUSES` in `server/reviews-sheet.js` and are reapplied to the Status column each time the server starts.

## Security

- `.env` is ignored by Git. Never commit the service-account key.
- Values are written to the sheet as plain text, never as formulas.
- Submissions are validated on the server and rate-limited to 5 per 15 minutes per visitor.
- CSS and JS links get a `?v=<hash>` stamp at startup, so Hostinger's 7-day CDN cache never serves stale files after a deploy.
- Keep the spreadsheet shared only with firm staff and the service account. It contains client names and feedback.
