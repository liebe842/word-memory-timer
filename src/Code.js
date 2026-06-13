// Server side. Uses functions from logic.js (formatDuration, validateRecord,
// computeRankings) which are global in GAS once pushed.

// Paste your spreadsheet ID here after creating the sheet (deploy step).
const SPREADSHEET_ID = 'PASTE_SPREADSHEET_ID_HERE';

const SHEET_RECORDS = '기록';
const SHEET_ROSTER = '명단';
const SHEET_RANGES = '범위';

const HEADERS_RECORDS = ['측정일시', '반', '학습자', '테스트범위', '소요시간(초)', '메모'];
const HEADERS_ROSTER = ['반', '학습자'];
const HEADERS_RANGES = ['테스트범위'];

function doGet() {
  ensureSheets_();
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('낱말 외우기 기록')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function ss_() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  if (sh.getLastRow() === 0) {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
  }
  return sh;
}

function ensureSheets_() {
  const ss = ss_();
  ensureSheet_(ss, SHEET_RECORDS, HEADERS_RECORDS);
  ensureSheet_(ss, SHEET_ROSTER, HEADERS_ROSTER);
  ensureSheet_(ss, SHEET_RANGES, HEADERS_RANGES);
}

function rowToRecord_(row, tz) {
  // Sheets may auto-coerce the 'yyyy-MM-dd HH:mm' string into a Date on read.
  // Normalize back to the canonical string so date-slicing and comparisons work.
  const dt = row[0];
  const datetime =
    dt instanceof Date
      ? Utilities.formatDate(dt, tz, 'yyyy-MM-dd HH:mm')
      : String(dt);
  return {
    datetime: datetime,
    class: row[1],
    student: row[2],
    range: row[3],
    seconds: Number(row[4]),
    memo: row[5] || '',
  };
}

// { '1반': ['홍길동','김영희'], '2반': ['이철수'] }
function getRoster() {
  const sh = ensureSheet_(ss_(), SHEET_ROSTER, HEADERS_ROSTER);
  const values = sh.getDataRange().getValues().slice(1);
  const byClass = {};
  for (const row of values) {
    const cls = row[0];
    const student = row[1];
    if (!cls || !student) continue;
    if (!byClass[cls]) byClass[cls] = [];
    byClass[cls].push(String(student));
  }
  return byClass;
}

// ['Day 1','Day 2','Unit 5']
function getRanges() {
  const sh = ensureSheet_(ss_(), SHEET_RANGES, HEADERS_RANGES);
  return sh
    .getDataRange()
    .getValues()
    .slice(1)
    .map((row) => row[0])
    .filter((v) => v !== '' && v != null)
    .map(String);
}

function addRecord(record) {
  const v = validateRecord(record);
  if (!v.ok) throw new Error(v.message);
  const ss = ss_();
  const sh = ensureSheet_(ss, SHEET_RECORDS, HEADERS_RECORDS);
  const stamp = Utilities.formatDate(
    new Date(),
    ss.getSpreadsheetTimeZone(),
    'yyyy-MM-dd HH:mm'
  );
  sh.appendRow([
    stamp,
    record.class,
    record.student,
    record.range,
    Number(record.seconds),
    record.memo || '',
  ]);
  return { datetime: stamp };
}

function getRecentRecords(n) {
  const ss = ss_();
  const sh = ensureSheet_(ss, SHEET_RECORDS, HEADERS_RECORDS);
  const tz = ss.getSpreadsheetTimeZone();
  const values = sh
    .getDataRange()
    .getValues()
    .slice(1)
    .map(function (row) { return rowToRecord_(row, tz); });
  return values
    .slice(-n)
    .reverse()
    .map(function (r) {
      return {
        datetime: r.datetime,
        class: r.class,
        student: r.student,
        range: r.range,
        seconds: r.seconds,
        memo: r.memo,
        display: formatDuration(r.seconds),
      };
    });
}

function getRankings() {
  const ss = ss_();
  const sh = ensureSheet_(ss, SHEET_RECORDS, HEADERS_RECORDS);
  const tz = ss.getSpreadsheetTimeZone();
  const records = sh
    .getDataRange()
    .getValues()
    .slice(1)
    .map(function (row) { return rowToRecord_(row, tz); });
  const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  return computeRankings(records, today);
}
