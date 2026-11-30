import { google } from 'googleapis';
import { randomUUID } from 'node:crypto';

// Saves reviews as rows in one tab of a Google spreadsheet, using a service account.
// Values are written RAW, so text a visitor types is never run as a formula.

const SHEET_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

export const HEADERS = [
  'Submitted At',
  'Review ID',
  'Client Name',
  'Rating',
  'Feedback',
  'Marketing Consent',
  'Status',
];

export const STATUSES = ['Pending', 'Uploaded'];

export class SheetSetupError extends Error {}

const normalize = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const quote = (title) => `'${title.replaceAll("'", "''")}'`;

export function spreadsheetIdFrom(value) {
  const text = String(value ?? '').trim();
  return text.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]+)/)?.[1] || text;
}

// Hosting panels sometimes keep the surrounding quotes or store newlines as "\n".
export function privateKeyFrom(value) {
  return String(value ?? '').trim().replace(/^["']|["']$/g, '').replace(/\\n/g, '\n');
}

function columnLetters(index) {
  let letters = '';
  for (let value = index; value > 0; value = Math.floor((value - 1) / 26)) {
    letters = String.fromCharCode(65 + ((value - 1) % 26)) + letters;
  }
  return letters;
}

function timestamp(timeZone) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map((part) => [part.type, part.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
}

// Turns Google API failures into a message that says what to fix.
function explain(error, { serviceAccountEmail }) {
  const status = error?.code || error?.response?.status;
  if (status === 403) {
    return new SheetSetupError(`The service account cannot edit the spreadsheet. Share it with ${serviceAccountEmail} as Editor.`);
  }
  if (status === 404) {
    return new SheetSetupError('Spreadsheet not found. Check GOOGLE_SHEET_ID (the part between /d/ and /edit).');
  }
  if (String(error?.message || '').match(/invalid_grant|DECODER|PEM|private key/i)) {
    return new SheetSetupError('Google rejected the service-account credentials. Check GOOGLE_SERVICE_ACCOUNT_EMAIL and GOOGLE_PRIVATE_KEY.');
  }
  return error;
}

export function missingSettings(env) {
  return ['GOOGLE_SHEET_ID', 'GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY'].filter((name) => !String(env[name] || '').trim());
}

export function createReviewSheet({
  spreadsheetId,
  sheetName = 'Reviews',
  serviceAccountEmail,
  privateKey,
  timeZone = 'America/Chicago',
}, api = google) {
  const sheets = api.sheets({
    version: 'v4',
    auth: new api.auth.JWT({ email: serviceAccountEmail, key: privateKeyFrom(privateKey), scopes: [SHEET_SCOPE] }),
  });

  // One write at a time, so two reviews submitted together can't race on header setup.
  let queue = Promise.resolve();
  const serialize = (task) => {
    const run = queue.then(task, task);
    queue = run.catch(() => {});
    return run;
  };

  // Finds the reviews tab (creating it if needed) and makes sure every review
  // column exists. Columns staff already have stay where they are.
  async function ensureTab() {
    const { data } = await sheets.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties(sheetId,title)' });
    const tabs = (data.sheets || []).map((sheet) => sheet.properties);
    let tab = tabs.find((props) => props.title === sheetName) || tabs.find((props) => normalize(props.title) === normalize(sheetName));

    if (!tab) {
      const created = await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: { requests: [{ addSheet: { properties: { title: sheetName, gridProperties: { frozenRowCount: 1 } } } }] },
      });
      tab = created.data.replies[0].addSheet.properties;
    }

    const headerResponse = await sheets.spreadsheets.values.get({ spreadsheetId, range: `${quote(tab.title)}!1:1` });
    const headers = (headerResponse.data.values?.[0] || []).map((header) => String(header ?? '').trim());
    while (headers.length && !headers.at(-1)) headers.pop();

    const missing = HEADERS.filter((header) => !headers.some((existing) => normalize(existing) === normalize(header)));
    if (missing.length) {
      const start = headers.length + 1;
      await sheets.spreadsheets.values.update({
        spreadsheetId,
        range: `${quote(tab.title)}!${columnLetters(start)}1:${columnLetters(start + missing.length - 1)}1`,
        valueInputOption: 'RAW',
        requestBody: { values: [missing] },
      });
      await formatNewHeaders(tab, start, missing);
      headers.push(...missing);
    }

    if (statusRuleFor !== tab.sheetId) {
      await applyStatusDropdown(tab, headers.findIndex((header) => normalize(header) === normalize('Status')));
      statusRuleFor = tab.sheetId;
    }

    return { title: tab.title, headers };
  }

  // Sets the Status dropdown once per server start, replacing any older list
  // of options, so changing STATUSES updates sheets that already exist.
  let statusRuleFor = null;
  async function applyStatusDropdown(tab, column) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId,
      requestBody: {
        requests: [{
          setDataValidation: {
            range: { sheetId: tab.sheetId, startRowIndex: 1, startColumnIndex: column, endColumnIndex: column + 1 },
            rule: { condition: { type: 'ONE_OF_LIST', values: STATUSES.map((value) => ({ userEnteredValue: value })) }, showCustomUi: true, strict: true },
          },
        }],
      },
    });
  }

  async function formatNewHeaders(tab, start, added) {
    const requests = [
      {
        repeatCell: {
          range: { sheetId: tab.sheetId, startRowIndex: 0, endRowIndex: 1, startColumnIndex: start - 1, endColumnIndex: start - 1 + added.length },
          cell: { userEnteredFormat: { textFormat: { bold: true } } },
          fields: 'userEnteredFormat.textFormat.bold',
        },
      },
      { updateSheetProperties: { properties: { sheetId: tab.sheetId, gridProperties: { frozenRowCount: 1 } }, fields: 'gridProperties.frozenRowCount' } },
    ];
    await sheets.spreadsheets.batchUpdate({ spreadsheetId, requestBody: { requests } });
  }

  async function addReview(review) {
    return serialize(async () => {
      try {
        const tab = await ensureTab();
        const reviewId = randomUUID().slice(0, 8).toUpperCase();
        const values = {
          [normalize('Submitted At')]: timestamp(timeZone),
          [normalize('Review ID')]: reviewId,
          [normalize('Client Name')]: review.clientName,
          [normalize('Rating')]: review.rating,
          [normalize('Feedback')]: review.feedback,
          [normalize('Marketing Consent')]: review.marketingConsent,
          [normalize('Status')]: 'Pending',
        };
        const row = tab.headers.map((header) => values[normalize(header)] ?? '');

        await sheets.spreadsheets.values.append({
          spreadsheetId,
          range: `${quote(tab.title)}!A1`,
          valueInputOption: 'RAW',
          insertDataOption: 'INSERT_ROWS',
          requestBody: { values: [row] },
        });
        return reviewId;
      } catch (error) {
        throw explain(error, { serviceAccountEmail });
      }
    });
  }

  return { addReview, ensureTab: () => serialize(() => ensureTab().catch((error) => { throw explain(error, { serviceAccountEmail }); })) };
}
