# B. Beckford Law Firm – Reviews Website

A simple, responsive client review submission website for B. Beckford Law Firm.

## Project Overview

This website allows clients to share their experience with the firm by submitting a rating and written feedback.

Submitted reviews are saved to a Google Sheet through a Google Apps Script web app.

## Technologies Used

- HTML5
- CSS3
- JavaScript
- GitHub Pages (Hosting)
- Google Apps Script (Backend)
- Google Sheets (Database)

## Project Structure

```text
bbeckford-reviews/
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── config.js      # Apps Script web app URL goes here
│   └── script.js
├── apps-script/
│   └── Code.gs        # Paste into the spreadsheet's Apps Script editor
└── README.md
```

## Current Features

- Client name input
- Interactive five-star rating
- Written feedback form
- Character counter
- Required Yes/No marketing permission
- Form validation
- Responsive layout
- Saves reviews to Google Sheets with a "Pending" status for approval
- Server-side validation and spam protection

## Google Sheets Setup

1. Open your Google Spreadsheet and go to **Extensions > Apps Script**.
2. Delete any code in `Code.gs`, then paste in the contents of [`apps-script/Code.gs`](apps-script/Code.gs). Save.
3. In the function dropdown, select **`setup`** and click **Run**. Approve the permission prompt.
   This creates a **Reviews** tab with these headers:
   `Submitted At | Review ID | Client Name | Rating | Feedback | Marketing Consent | Status`
4. Click **Deploy > New deployment**, choose type **Web app**, and set:
   - Execute as: **Me**
   - Who has access: **Anyone**
5. Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).
6. Paste that URL into `js/config.js`:
   ```js
   window.REVIEWS_CONFIG = {
       APPS_SCRIPT_URL: "https://script.google.com/macros/s/XXXX/exec"
   };
   ```
7. Commit and push. Submit a test review and check that a new row appears in the sheet.

**After changing `Code.gs`**, go to **Deploy > Manage deployments > Edit > Version: New version** so the same URL picks up the change.

### Approving reviews

New reviews arrive with Status **Pending**. Use the dropdown to change Status to **Approved** or **Rejected**. Only use a review in marketing when its Marketing Consent is **Yes**.

## Development Status

**Phase 2: Google Sheets Integration**

- [x] HTML structure
- [x] CSS styling
- [x] JavaScript interactions
- [x] Google Sheets integration
- [x] Google Apps Script backend
- [x] Review approval process (Status column)
- [ ] Production deployment

## Important Notice

Reviews are stored in Google Sheets. Keep the spreadsheet's sharing limited to firm staff, since it contains client names and feedback.

## Developer

B. Beckford Law Firm – Reviews Website
