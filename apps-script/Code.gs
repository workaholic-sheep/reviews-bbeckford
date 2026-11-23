/**
 * B. BECKFORD LAW FIRM - REVIEWS BACKEND
 * Google Apps Script web app that saves review submissions to Google Sheets.
 *
 * Setup: open your spreadsheet > Extensions > Apps Script, paste this file,
 * then Deploy > New deployment > Web app (Execute as: Me, Access: Anyone).
 */

// Name of the tab (sheet) that stores the reviews. Created if missing.
const SHEET_NAME = "Reviews";

// Leave empty when this script is opened from the spreadsheet itself
// (Extensions > Apps Script). Otherwise paste the spreadsheet ID here.
const SPREADSHEET_ID = "";

const HEADERS = [
  "Submitted At",
  "Review ID",
  "Client Name",
  "Rating",
  "Feedback",
  "Marketing Consent",
  "Status"
];

// ----------------------------------------
// Web app entry points
// ----------------------------------------

function doPost(e) {
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || "{}");

    // Honeypot: real visitors never fill this hidden field.
    if (data.website) {
      return jsonResponse({ success: true });
    }

    const review = validateReview(data);
    const reviewId = saveReview(review);

    return jsonResponse({ success: true, reviewId: reviewId });
  } catch (error) {
    return jsonResponse({
      success: false,
      error: error.userMessage || "Your review could not be saved. Please try again later."
    });
  }
}

// Visiting the web app URL in a browser confirms the deployment works.
function doGet() {
  return jsonResponse({ success: true, message: "Reviews API is running." });
}

// ----------------------------------------
// Validation
// ----------------------------------------

function validateReview(data) {
  const clientName = String(data.clientName || "").trim();
  const feedback = String(data.feedback || "").trim();
  const rating = Number(data.rating);
  const marketingConsent = String(data.marketingConsent || "").toLowerCase();

  if (clientName.length < 1 || clientName.length > 100) {
    throw userError("Please enter your name (up to 100 characters).");
  }
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw userError("Please select a rating from 1 to 5 stars.");
  }
  if (feedback.length < 10 || feedback.length > 1000) {
    throw userError("Feedback must be between 10 and 1000 characters.");
  }
  if (marketingConsent !== "yes" && marketingConsent !== "no") {
    throw userError("Please answer the marketing permission question.");
  }

  return {
    clientName: clientName,
    rating: rating,
    feedback: feedback,
    marketingConsent: marketingConsent === "yes" ? "Yes" : "No"
  };
}

function userError(message) {
  const error = new Error(message);
  error.userMessage = message;
  return error;
}

// ----------------------------------------
// Spreadsheet
// ----------------------------------------

function saveReview(review) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);

  try {
    const sheet = getReviewsSheet();
    const reviewId = Utilities.getUuid().slice(0, 8).toUpperCase();

    const values = {
      "Submitted At": new Date(),
      "Review ID": reviewId,
      "Client Name": sanitizeCell(review.clientName),
      "Rating": review.rating,
      "Feedback": sanitizeCell(review.feedback),
      "Marketing Consent": review.marketingConsent,
      "Status": "Pending"
    };

    // Place each value under its matching header, wherever that column is.
    const headers = getHeaderRow(sheet);
    const row = headers.map(function (header) {
      const key = HEADERS.find(function (h) {
        return normalize(h) === normalize(header);
      });
      return key ? values[key] : "";
    });

    sheet.appendRow(row);

    return reviewId;
  } finally {
    lock.releaseLock();
  }
}

function getReviewsSheet() {
  const spreadsheet = SPREADSHEET_ID
    ? SpreadsheetApp.openById(SPREADSHEET_ID)
    : SpreadsheetApp.getActiveSpreadsheet();

  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEET_NAME);
  }

  ensureHeaders(sheet);

  return sheet;
}

// Adds any missing review columns to the end of row 1, keeping
// columns that already exist in the sheet where they are.
function ensureHeaders(sheet) {
  const existing = sheet.getLastRow() === 0 ? [] : getHeaderRow(sheet);
  const existingNormalized = existing.map(normalize);

  const missing = HEADERS.filter(function (header) {
    return existingNormalized.indexOf(normalize(header)) === -1;
  });

  if (missing.length === 0) {
    return;
  }

  const startColumn = existing.length + 1;
  sheet.getRange(1, startColumn, 1, missing.length)
    .setValues([missing])
    .setFontWeight("bold");
  sheet.setFrozenRows(1);

  // Status dropdown so reviews can be approved or rejected by hand.
  if (missing.indexOf("Status") !== -1 && sheet.getMaxRows() > 1) {
    const statusColumn = startColumn + missing.indexOf("Status");
    const statusRule = SpreadsheetApp.newDataValidation()
      .requireValueInList(["Pending", "Approved", "Rejected"], true)
      .build();
    sheet.getRange(2, statusColumn, sheet.getMaxRows() - 1, 1)
      .setDataValidation(statusRule);
  }
}

function getHeaderRow(sheet) {
  const lastColumn = sheet.getLastColumn();
  if (lastColumn === 0) {
    return [];
  }
  const headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0];

  // Ignore trailing blank header cells.
  while (headers.length && String(headers[headers.length - 1]).trim() === "") {
    headers.pop();
  }
  return headers;
}

function normalize(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Stop text starting with =, +, -, @ from being run as a spreadsheet formula.
function sanitizeCell(value) {
  return /^[=+\-@\t\r]/.test(value) ? "'" + value : value;
}

function jsonResponse(body) {
  return ContentService
    .createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

// Run this once from the Apps Script editor to create the sheet and
// grant permissions before deploying.
function setup() {
  getReviewsSheet();
}
