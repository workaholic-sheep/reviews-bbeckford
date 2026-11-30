import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SheetSetupError, createReviewSheet, missingSettings, spreadsheetIdFrom } from './reviews-sheet.js';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.PORT || 3000);

const missing = missingSettings(process.env);
const sheetName = process.env.GOOGLE_SHEET_NAME || 'Reviews';
const reviewSheet = missing.length
  ? null
  : createReviewSheet({
    spreadsheetId: spreadsheetIdFrom(process.env.GOOGLE_SHEET_ID),
    sheetName,
    serviceAccountEmail: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL.trim(),
    privateKey: process.env.GOOGLE_PRIVATE_KEY,
    timeZone: process.env.TIME_ZONE || 'America/Chicago',
  });

if (missing.length) {
  console.error(`Reviews cannot be saved until these environment variables are set: ${missing.join(', ')}`);
}

const SAVE_FAILED = 'Your review could not be saved. Please try again later.';

class ReviewError extends Error {}

function reviewInput(body) {
  const clientName = String(body?.clientName ?? '').trim();
  const feedback = String(body?.feedback ?? '').trim();
  const rating = Number(body?.rating);
  const consent = String(body?.marketingConsent ?? '').toLowerCase();

  if (clientName.length < 1 || clientName.length > 100) throw new ReviewError('Please enter your name (up to 100 characters).');
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ReviewError('Please select a rating from 1 to 5 stars.');
  if (feedback.length < 10 || feedback.length > 1000) throw new ReviewError('Feedback must be between 10 and 1000 characters.');
  if (consent !== 'yes' && consent !== 'no') throw new ReviewError('Please answer the marketing permission question.');

  return { clientName, rating, feedback, marketingConsent: consent === 'yes' ? 'Yes' : 'No' };
}

const app = express();
// Hostinger serves Node.js apps behind a proxy; needed for per-visitor rate limits.
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '16kb' }));

const submitLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { success: false, error: 'Too many reviews from this connection. Please try again later.' },
});

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', sheetConfigured: Boolean(reviewSheet), sheetName });
});

app.post('/api/reviews', submitLimiter, async (request, response, next) => {
  let review;
  try {
    review = reviewInput(request.body);
  } catch (error) {
    if (error instanceof ReviewError) return response.status(400).json({ success: false, error: error.message });
    return next(error);
  }

  if (!reviewSheet) {
    console.error(`Review not saved: missing ${missing.join(', ')}`);
    return response.status(503).json({ success: false, error: SAVE_FAILED });
  }

  try {
    const reviewId = await reviewSheet.addReview(review);
    return response.json({ success: true, reviewId });
  } catch (error) {
    return next(error);
  }
});

app.use('/api', (_request, response) => {
  response.status(404).json({ success: false, error: 'Not found.' });
});

// Hostinger's CDN tells browsers to keep CSS and JS for 7 days. Stamping their
// links with a hash of their contents makes every deploy load fresh copies.
const publicDir = resolve(root, 'public');
const pageHtml = versionedPage();

function versionedPage() {
  const html = readFileSync(resolve(publicDir, 'index.html'), 'utf8');
  return html.replace(/(href|src)="((?:css|js)\/[^"?]+)"/g, (_match, attribute, path) => {
    const hash = createHash('sha256').update(readFileSync(resolve(publicDir, path))).digest('hex').slice(0, 10);
    return `${attribute}="${path}?v=${hash}"`;
  });
}

app.get(['/', '/index.html'], (_request, response) => {
  response.set('Cache-Control', 'no-cache').type('html').send(pageHtml);
});

app.use(express.static(publicDir, { maxAge: 0, index: false }));

app.use((error, _request, response, _next) => {
  if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
    return response.status(400).json({ success: false, error: 'The review could not be read. Please try again.' });
  }
  // Setup problems are logged in full for the site owner; visitors get a plain message.
  console.error(error instanceof SheetSetupError ? `Google Sheets setup: ${error.message}` : error);
  return response.status(500).json({ success: false, error: SAVE_FAILED });
});

const onListening = () => {
  console.log(`Reviews site listening on port ${port}`);
  if (!reviewSheet) return;
  console.log(`Saving reviews to the "${sheetName}" tab`);
  // Checks access and creates the tab and headers at startup, so setup problems show in the logs right away.
  reviewSheet.ensureTab().then(
    () => console.log('Google Sheets connection OK'),
    (error) => console.error(`Google Sheets setup: ${error.message}`),
  );
};
if (process.env.HOST) app.listen(port, process.env.HOST, onListening);
else app.listen(port, onListening);

export default app;
