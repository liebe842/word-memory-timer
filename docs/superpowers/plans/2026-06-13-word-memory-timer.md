# 낱말 외우기 기록 프로그램 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Google Apps Script web app that lets a pair of students time how long it takes to recite English words, save the result to a Google Sheet, and view recent records plus three rankings.

**Architecture:** One GAS project. Pure logic (`formatDuration`, `validateRecord`, `computeRankings`) lives in `src/logic.js` — plain JS that runs unchanged in GAS *and* is unit-tested locally with Node's built-in test runner. Sheet I/O and the web entry point live in `src/Code.js` (server). `src/index.html` is the client UI calling server functions via `google.script.run`. Files are pushed to GAS with `clasp`.

**Tech Stack:** Google Apps Script (V8 runtime), Google Sheets, `clasp` for deploy, Node.js `node:test` + `node:assert` for unit tests (zero dependencies).

**Key decision — DRY across server/client:** All times *stored or read from the sheet* are formatted by the canonical, tested `formatDuration` on the **server**, which returns a `display` string alongside each record. The client only formats the *live ticking* timer with a trivial inline helper. This keeps one tested source of truth for stored values without trying to share a `.js` module into GAS-served HTML.

---

## File Structure

- `package.json` — test script only; no runtime dependencies. **Not** pushed to GAS (outside `rootDir`).
- `src/logic.js` — pure functions: `formatDuration`, `validateRecord`, `computeRankings`. Guarded `module.exports` so Node can require it; the export line is a no-op in GAS. Pushed to GAS as `logic.gs`.
- `src/Code.js` — server: `doGet`, `getRoster`, `getRanges`, `addRecord`, `getRecentRecords`, `getRankings`, `ensureSheets_`, helpers. Pushed as `Code.gs`.
- `src/index.html` — client UI + stopwatch + `google.script.run` calls.
- `src/appsscript.json` — GAS manifest (timezone, web app access). Pushed.
- `.clasp.json` — clasp config pointing `rootDir` at `src`. **Not** pushed (clasp config).
- `test/logic.test.js` — unit tests for the three pure functions.

Each file has one responsibility: `logic.js` = decisions, `Code.js` = sheet/web plumbing, `index.html` = presentation.

---

## Data Contracts (used by every task — read first)

**Record object** (one measurement, as passed around in JS):

```js
{
  datetime: '2026-06-13 14:30', // 'YYYY-MM-DD HH:MM', stamped by server on save
  class:    '1반',
  student:  '홍길동',
  range:    'Day 3',
  seconds:  73.4,               // number, elapsed seconds
  memo:     ''
}
```

**`addRecord` input** from client: same shape **without** `datetime` (server stamps it).

**`computeRankings(records, today)` return shape** (`today` is `'YYYY-MM-DD'`):

```js
{
  todayTop5: [   // today's records grouped by test range, fastest first
    { range: 'Day 3', entries: [ { student, class, seconds, display } ] }
  ],
  classTop5: [   // today's records grouped by class, fastest first
    { class: '1반', entries: [ { student, range, seconds, display } ] }
  ],
  improvedTop5: [ // biggest time reductions vs. that student's previous same-range record
    { student, class, range, prev, curr, delta, display: { prev, curr, delta } }
  ]
}
```

---

## Task 1: Project scaffold

**Files:**
- Create: `package.json`
- Create: `src/logic.js` (stub with export wiring only)
- Create: `test/logic.test.js` (empty smoke test)

- [ ] **Step 1: Create `package.json`**

```json
{
  "name": "word-memory-timer",
  "version": "1.0.0",
  "private": true,
  "type": "commonjs",
  "scripts": {
    "test": "node --test"
  }
}
```

- [ ] **Step 2: Create `src/logic.js` with the export guard**

```js
// Pure, sheet-independent logic. Runs in Google Apps Script (V8) and in Node.
// In GAS, `module` is undefined, so the export block at the bottom is skipped.

// (functions added in later tasks)

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatDuration, validateRecord, computeRankings };
}
```

- [ ] **Step 3: Create `test/logic.test.js` smoke test**

```js
const test = require('node:test');
const assert = require('node:assert/strict');

test('test runner works', () => {
  assert.equal(1 + 1, 2);
});
```

- [ ] **Step 4: Run the smoke test**

Run: `npm test`
Expected: 1 test passing. (It will also error on `logic.js` referencing undefined `formatDuration` in the export line — that's fine, no test requires it yet. If `node --test` reports the smoke test as passing, proceed. If the require in a later task fails, the functions will exist by then.)

> Note: `test/logic.test.js` does not `require` `logic.js` yet, so the undefined-reference in the export line is never evaluated. The first `require('../src/logic.js')` appears in Task 2, by which point `formatDuration` is defined.

- [ ] **Step 5: Commit**

```bash
git add package.json src/logic.js test/logic.test.js
git commit -m "chore: scaffold word-memory-timer project and test runner"
```

---

## Task 2: `formatDuration` (pure)

Converts elapsed seconds (e.g. `73.4`) to `mm:ss.s` display (e.g. `01:13.4`). Rounds to one tenth of a second.

**Files:**
- Modify: `src/logic.js`
- Test: `test/logic.test.js`

- [ ] **Step 1: Write the failing tests**

Replace the smoke test in `test/logic.test.js` with:

```js
const test = require('node:test');
const assert = require('node:assert/strict');
const { formatDuration } = require('../src/logic.js');

test('formatDuration: sub-minute', () => {
  assert.equal(formatDuration(58.2), '00:58.2');
});

test('formatDuration: over a minute', () => {
  assert.equal(formatDuration(73.4), '01:13.4');
});

test('formatDuration: zero', () => {
  assert.equal(formatDuration(0), '00:00.0');
});

test('formatDuration: rounds to one tenth', () => {
  assert.equal(formatDuration(9.96), '00:10.0');
});

test('formatDuration: exact minutes', () => {
  assert.equal(formatDuration(120), '02:00.0');
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `formatDuration is not a function` (it is undefined in `logic.js`).

- [ ] **Step 3: Implement `formatDuration`**

In `src/logic.js`, add above the export block:

```js
function formatDuration(seconds) {
  const totalTenths = Math.round(seconds * 10);
  const mins = Math.floor(totalTenths / 600);
  const secs = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  const pad = (n) => String(n).padStart(2, '0');
  return pad(mins) + ':' + pad(secs) + '.' + tenths;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all 5 `formatDuration` tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/logic.js test/logic.test.js
git commit -m "feat: add formatDuration with tests"
```

---

## Task 3: `validateRecord` (pure)

Blocks saving when class / student / range is empty or no time was measured. Returns `{ ok, message }`.

**Files:**
- Modify: `src/logic.js`
- Test: `test/logic.test.js`

- [ ] **Step 1: Write the failing tests**

Append to `test/logic.test.js` (and add `validateRecord` to the destructured require at the top so it reads `const { formatDuration, validateRecord } = require('../src/logic.js');`):

```js
test('validateRecord: ok when all fields present', () => {
  const r = { class: '1반', student: '홍길동', range: 'Day 3', seconds: 73.4 };
  assert.deepEqual(validateRecord(r), { ok: true });
});

test('validateRecord: missing class', () => {
  const r = { class: '', student: '홍길동', range: 'Day 3', seconds: 73.4 };
  const v = validateRecord(r);
  assert.equal(v.ok, false);
  assert.match(v.message, /반/);
});

test('validateRecord: missing student', () => {
  const r = { class: '1반', student: '   ', range: 'Day 3', seconds: 73.4 };
  const v = validateRecord(r);
  assert.equal(v.ok, false);
  assert.match(v.message, /학습자/);
});

test('validateRecord: missing range', () => {
  const r = { class: '1반', student: '홍길동', range: '', seconds: 73.4 };
  const v = validateRecord(r);
  assert.equal(v.ok, false);
  assert.match(v.message, /범위/);
});

test('validateRecord: no time measured', () => {
  const r = { class: '1반', student: '홍길동', range: 'Day 3', seconds: 0 };
  const v = validateRecord(r);
  assert.equal(v.ok, false);
  assert.match(v.message, /시간/);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `validateRecord is not a function`.

- [ ] **Step 3: Implement `validateRecord`**

In `src/logic.js`, add above the export block:

```js
function validateRecord(rec) {
  const has = (v) => typeof v === 'string' && v.trim().length > 0;
  if (!rec || !has(rec.class)) return { ok: false, message: '반을 선택하세요.' };
  if (!has(rec.student)) return { ok: false, message: '학습자를 선택하거나 입력하세요.' };
  if (!has(rec.range)) return { ok: false, message: '테스트 범위를 선택하세요.' };
  if (!(Number(rec.seconds) > 0)) {
    return { ok: false, message: '측정 시간이 없습니다. 시작/정지로 측정하세요.' };
  }
  return { ok: true };
}
```

Then extend the export block so the test can import it (it currently lists only `formatDuration`):

```js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatDuration, validateRecord };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all `formatDuration` + `validateRecord` tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/logic.js test/logic.test.js
git commit -m "feat: add validateRecord with tests"
```

---

## Task 4: `computeRankings` (pure) — today's Top5 by range, class Top5, improved Top5

The core ranking logic. Rules from the spec:

- **todayTop5**: today's records grouped by `range`; within a group keep each student's **fastest** record, sort ascending by seconds, take top 5.
- **classTop5**: today's records grouped by `class`; within a class keep each student's **fastest** record, sort ascending, top 5.
- **improvedTop5**: for each today record, find the **most recent prior** record (any date) with the same `student` and `range`; `delta = prev.seconds - curr.seconds`. Students with no prior same-range record are excluded. Dedup to one entry per `student|range` (keep the largest delta), sort by delta descending, top 5.

**Files:**
- Modify: `src/logic.js`
- Test: `test/logic.test.js`

- [ ] **Step 1: Write the failing tests**

Add `computeRankings` to the require destructure at the top of `test/logic.test.js`, then append:

```js
const SAMPLE = [
  // earlier day — prior records for improvement calc
  { datetime: '2026-06-12 10:00', class: '1반', student: '홍길동', range: 'Day 3', seconds: 85.4, memo: '' },
  { datetime: '2026-06-12 10:05', class: '1반', student: '김영희', range: 'Day 3', seconds: 60.0, memo: '' },
  // today
  { datetime: '2026-06-13 14:30', class: '1반', student: '홍길동', range: 'Day 3', seconds: 73.4, memo: '' },
  { datetime: '2026-06-13 14:35', class: '1반', student: '김영희', range: 'Day 3', seconds: 58.2, memo: '' },
  { datetime: '2026-06-13 14:40', class: '2반', student: '이철수', range: 'Day 3', seconds: 66.0, memo: '' },
  { datetime: '2026-06-13 15:00', class: '2반', student: '박민수', range: 'Unit 5', seconds: 90.0, memo: '' },
];

test('computeRankings: todayTop5 groups by range, fastest first', () => {
  const r = computeRankings(SAMPLE, '2026-06-13');
  const day3 = r.todayTop5.find((g) => g.range === 'Day 3');
  assert.ok(day3, 'Day 3 group exists');
  assert.deepEqual(day3.entries.map((e) => e.student), ['김영희', '이철수', '홍길동']);
  assert.equal(day3.entries[0].display, '00:58.2');
  const unit5 = r.todayTop5.find((g) => g.range === 'Unit 5');
  assert.deepEqual(unit5.entries.map((e) => e.student), ['박민수']);
});

test('computeRankings: classTop5 groups by class', () => {
  const r = computeRankings(SAMPLE, '2026-06-13');
  const c1 = r.classTop5.find((g) => g.class === '1반');
  assert.deepEqual(c1.entries.map((e) => e.student), ['김영희', '홍길동']);
  const c2 = r.classTop5.find((g) => g.class === '2반');
  assert.deepEqual(c2.entries.map((e) => e.student), ['이철수', '박민수']);
});

test('computeRankings: improvedTop5 vs prior same-range record', () => {
  const r = computeRankings(SAMPLE, '2026-06-13');
  // 홍길동 85.4 -> 73.4 = +12.0 ; 김영희 60.0 -> 58.2 = +1.8 ; others have no prior
  assert.deepEqual(
    r.improvedTop5.map((e) => [e.student, Number(e.delta.toFixed(1))]),
    [['홍길동', 12.0], ['김영희', 1.8]]
  );
  assert.equal(r.improvedTop5[0].display.delta, '12.0');
});

test('computeRankings: excludes students with no prior same-range record', () => {
  const r = computeRankings(SAMPLE, '2026-06-13');
  assert.ok(!r.improvedTop5.some((e) => e.student === '이철수'));
  assert.ok(!r.improvedTop5.some((e) => e.student === '박민수'));
});

test('computeRankings: excludes regressions from improvedTop5', () => {
  const recs = [
    { datetime: '2026-06-12 10:00', class: '1반', student: '홍길동', range: 'Day 1', seconds: 50.0, memo: '' },
    { datetime: '2026-06-13 09:00', class: '1반', student: '홍길동', range: 'Day 1', seconds: 65.0, memo: '' },
  ];
  const r = computeRankings(recs, '2026-06-13');
  assert.deepEqual(r.improvedTop5, []);
});

test('computeRankings: empty input yields empty groups', () => {
  const r = computeRankings([], '2026-06-13');
  assert.deepEqual(r.todayTop5, []);
  assert.deepEqual(r.classTop5, []);
  assert.deepEqual(r.improvedTop5, []);
});

test('computeRankings: keeps each student\'s fastest within a range group', () => {
  const recs = [
    { datetime: '2026-06-13 09:00', class: '1반', student: '홍길동', range: 'Day 1', seconds: 80.0, memo: '' },
    { datetime: '2026-06-13 09:10', class: '1반', student: '홍길동', range: 'Day 1', seconds: 70.0, memo: '' },
  ];
  const r = computeRankings(recs, '2026-06-13');
  const g = r.todayTop5.find((x) => x.range === 'Day 1');
  assert.equal(g.entries.length, 1);
  assert.equal(g.entries[0].seconds, 70.0);
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `computeRankings is not a function`.

- [ ] **Step 3: Implement `computeRankings`**

In `src/logic.js`, add above the export block:

```js
function computeRankings(records, today) {
  const todays = records.filter((r) => String(r.datetime).slice(0, 10) === today);

  // Keep the fastest (min seconds) record per key.
  function bestPer(list, keyFn) {
    const map = new Map();
    for (const r of list) {
      const k = keyFn(r);
      const cur = map.get(k);
      if (!cur || r.seconds < cur.seconds) map.set(k, r);
    }
    return Array.from(map.values());
  }

  function groupBy(list, keyFn) {
    const map = new Map();
    for (const r of list) {
      const k = keyFn(r);
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return map;
  }

  // todayTop5 — grouped by range
  const todayTop5 = Array.from(groupBy(todays, (r) => r.range).entries()).map(
    function (pair) {
      const range = pair[0];
      const list = pair[1];
      const entries = bestPer(list, (r) => r.student)
        .sort((a, b) => a.seconds - b.seconds)
        .slice(0, 5)
        .map((r) => ({
          student: r.student,
          class: r.class,
          seconds: r.seconds,
          display: formatDuration(r.seconds),
        }));
      return { range: range, entries: entries };
    }
  );

  // classTop5 — grouped by class
  const classTop5 = Array.from(groupBy(todays, (r) => r.class).entries()).map(
    function (pair) {
      const cls = pair[0];
      const list = pair[1];
      const entries = bestPer(list, (r) => r.student)
        .sort((a, b) => a.seconds - b.seconds)
        .slice(0, 5)
        .map((r) => ({
          student: r.student,
          range: r.range,
          seconds: r.seconds,
          display: formatDuration(r.seconds),
        }));
      return { class: cls, entries: entries };
    }
  );

  // improvedTop5 — today vs most-recent prior same-range record
  const impMap = new Map();
  for (const r of todays) {
    const priors = records.filter(
      (p) =>
        p.student === r.student &&
        p.range === r.range &&
        String(p.datetime) < String(r.datetime)
    );
    if (priors.length === 0) continue;
    priors.sort((a, b) => (String(a.datetime) < String(b.datetime) ? 1 : -1)); // newest first
    const prev = priors[0];
    const delta = prev.seconds - r.seconds;
    if (delta <= 0) continue; // only count actual improvements ("단축"), not regressions
    const entry = {
      student: r.student,
      class: r.class,
      range: r.range,
      prev: prev.seconds,
      curr: r.seconds,
      delta: delta,
      display: {
        prev: formatDuration(prev.seconds),
        curr: formatDuration(r.seconds),
        delta: delta.toFixed(1),
      },
    };
    const key = r.student + '|' + r.range;
    const cur = impMap.get(key);
    if (!cur || entry.delta > cur.delta) impMap.set(key, entry);
  }
  const improvedTop5 = Array.from(impMap.values())
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 5);

  return { todayTop5: todayTop5, classTop5: classTop5, improvedTop5: improvedTop5 };
}
```

Then extend the export block to include all three functions (it currently lists `formatDuration, validateRecord`):

```js
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatDuration, validateRecord, computeRankings };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: ALL tests PASS (formatDuration + validateRecord + computeRankings).

- [ ] **Step 5: Commit**

```bash
git add src/logic.js test/logic.test.js
git commit -m "feat: add computeRankings with tests"
```

---

## Task 5: GAS server — `src/Code.js`

Sheet I/O and the web entry point. **Not unit-testable locally** (requires `SpreadsheetApp`); verified by deploy + manual checklist in Task 8. Write it fully now.

**Files:**
- Create: `src/Code.js`

- [ ] **Step 1: Write `src/Code.js`**

```js
// Server side. Uses functions from logic.js (formatDuration, validateRecord,
// computeRankings) which are global in GAS once pushed.

// Paste your spreadsheet ID here after creating the sheet (Task 8, Step 2).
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

function rowToRecord_(row) {
  // Sheets may auto-coerce the 'yyyy-MM-dd HH:mm' string into a Date on read.
  // Normalize back to the canonical string so date-slicing and comparisons work.
  const dt = row[0];
  const datetime =
    dt instanceof Date
      ? Utilities.formatDate(dt, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm')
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
  const sh = ensureSheet_(ss_(), SHEET_RECORDS, HEADERS_RECORDS);
  const values = sh.getDataRange().getValues().slice(1).map(rowToRecord_);
  return values
    .slice(-n)
    .reverse()
    .map((r) => ({
      datetime: r.datetime,
      class: r.class,
      student: r.student,
      range: r.range,
      seconds: r.seconds,
      memo: r.memo,
      display: formatDuration(r.seconds),
    }));
}

function getRankings(today) {
  const sh = ensureSheet_(ss_(), SHEET_RECORDS, HEADERS_RECORDS);
  const records = sh.getDataRange().getValues().slice(1).map(rowToRecord_);
  return computeRankings(records, today);
}
```

- [ ] **Step 2: Sanity-check (no test framework — read-through)**

Confirm by inspection: every server function called by the client (`getRoster`, `getRanges`, `addRecord`, `getRecentRecords`, `getRankings`) exists and returns the contract shapes in the Data Contracts section. `addRecord` calls `validateRecord` and throws its message on failure (the client's `withFailureHandler` will show it).

- [ ] **Step 3: Commit**

```bash
git add src/Code.js
git commit -m "feat: add GAS server functions for roster, ranges, records, rankings"
```

---

## Task 6: GAS manifest — `src/appsscript.json`

**Files:**
- Create: `src/appsscript.json`

- [ ] **Step 1: Write `src/appsscript.json`**

```json
{
  "timeZone": "Asia/Seoul",
  "dependencies": {},
  "exceptionLogging": "STACKDRIVER",
  "runtimeVersion": "V8",
  "webapp": {
    "executeAs": "USER_DEPLOYING",
    "access": "ANYONE_ANONYMOUS"
  }
}
```

> `executeAs: USER_DEPLOYING` runs the script as you (the owner), so it can write to your sheet. `access: ANYONE_ANONYMOUS` lets students open the link without a Google login. Change `access` to `ANYONE` if you prefer requiring login.

- [ ] **Step 2: Commit**

```bash
git add src/appsscript.json
git commit -m "chore: add GAS manifest with web app config"
```

---

## Task 7: Client UI — `src/index.html`

Single HTML file: dropdowns (class → student, range), big `mm:ss.s` stopwatch, start/stop/save, and the recent-records + three-rankings panels. Calls server via `google.script.run`. On failure, keeps the form values and measured time so the user can retry (no data loss).

**Files:**
- Create: `src/index.html`

- [ ] **Step 1: Write `src/index.html`**

```html
<!DOCTYPE html>
<html lang="ko">
<head>
  <base target="_top" />
  <meta charset="utf-8" />
  <style>
    body { font-family: system-ui, "Malgun Gothic", sans-serif; max-width: 480px; margin: 0 auto; padding: 12px; }
    h1 { font-size: 1.3rem; text-align: center; }
    .row { margin: 8px 0; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    label { min-width: 72px; }
    select, input { font-size: 1rem; padding: 4px; }
    #timer { font-size: 3rem; text-align: center; font-variant-numeric: tabular-nums; margin: 12px 0; }
    button { font-size: 1.05rem; padding: 8px 16px; cursor: pointer; }
    .btns { display: flex; gap: 12px; justify-content: center; }
    .panel { border-top: 1px solid #ddd; margin-top: 16px; padding-top: 8px; }
    .panel h2 { font-size: 1rem; margin: 6px 0; }
    .group { margin: 4px 0; }
    .group b { color: #444; }
    #msg { color: #c0392b; text-align: center; min-height: 1.2em; }
    .muted { color: #999; }
    ol { margin: 2px 0 8px 0; padding-left: 20px; }
  </style>
</head>
<body>
  <h1>낱말 외우기 기록</h1>

  <div class="row">
    <label>반</label>
    <select id="classSel"></select>
    <label>학습자</label>
    <select id="studentSel"></select>
    <input id="studentText" placeholder="직접 입력" style="width:90px" />
  </div>
  <div class="row">
    <label>테스트 범위</label>
    <select id="rangeSel"></select>
  </div>

  <div id="timer">00:00.0</div>
  <div class="btns">
    <button id="startBtn">시작</button>
    <button id="stopBtn" disabled>정지</button>
  </div>
  <div class="row">
    <label>메모</label>
    <input id="memo" style="flex:1" />
    <button id="saveBtn">저장</button>
  </div>
  <div id="msg"></div>

  <div class="panel">
    <h2>🏆 오늘의 Top5 (범위별)</h2>
    <div id="todayTop5"></div>
  </div>
  <div class="panel">
    <h2>📚 반별 Top5</h2>
    <div id="classTop5"></div>
  </div>
  <div class="panel">
    <h2>📉 가장 많이 단축된 Top5</h2>
    <div id="improvedTop5"></div>
  </div>
  <div class="panel">
    <h2>최근 기록</h2>
    <div id="recent"></div>
  </div>

  <script>
    // ----- live timer (client-only formatting for the ticking display) -----
    var startMs = 0, rafTimer = null, elapsedSec = 0, running = false;

    function fmtLive(sec) {
      var t = Math.round(sec * 10);
      var m = Math.floor(t / 600);
      var s = Math.floor((t % 600) / 10);
      var d = t % 10;
      function p(n) { return (n < 10 ? '0' : '') + n; }
      return p(m) + ':' + p(s) + '.' + d;
    }
    function tick() {
      elapsedSec = (performance.now() - startMs) / 1000;
      document.getElementById('timer').textContent = fmtLive(elapsedSec);
      rafTimer = setTimeout(tick, 50);
    }
    document.getElementById('startBtn').onclick = function () {
      startMs = performance.now();
      running = true;
      document.getElementById('startBtn').disabled = true;
      document.getElementById('stopBtn').disabled = false;
      tick();
    };
    document.getElementById('stopBtn').onclick = function () {
      clearTimeout(rafTimer);
      running = false;
      document.getElementById('startBtn').disabled = false;
      document.getElementById('stopBtn').disabled = true;
    };
    function resetTimer() {
      clearTimeout(rafTimer);
      running = false;
      elapsedSec = 0;
      document.getElementById('timer').textContent = '00:00.0';
      document.getElementById('startBtn').disabled = false;
      document.getElementById('stopBtn').disabled = true;
    }

    // ----- dropdowns -----
    var roster = {};
    function fillClassDropdown() {
      var sel = document.getElementById('classSel');
      sel.innerHTML = '';
      Object.keys(roster).forEach(function (cls) {
        var o = document.createElement('option');
        o.value = cls; o.textContent = cls; sel.appendChild(o);
      });
      fillStudentDropdown();
    }
    function fillStudentDropdown() {
      var cls = document.getElementById('classSel').value;
      var sel = document.getElementById('studentSel');
      sel.innerHTML = '';
      (roster[cls] || []).forEach(function (st) {
        var o = document.createElement('option');
        o.value = st; o.textContent = st; sel.appendChild(o);
      });
    }
    document.getElementById('classSel').onchange = fillStudentDropdown;

    function fillRanges(ranges) {
      var sel = document.getElementById('rangeSel');
      sel.innerHTML = '';
      ranges.forEach(function (r) {
        var o = document.createElement('option');
        o.value = r; o.textContent = r; sel.appendChild(o);
      });
    }

    // ----- save -----
    document.getElementById('saveBtn').onclick = function () {
      var typed = document.getElementById('studentText').value.trim();
      var record = {
        class: document.getElementById('classSel').value,
        student: typed || document.getElementById('studentSel').value,
        range: document.getElementById('rangeSel').value,
        seconds: Math.round(elapsedSec * 10) / 10,
        memo: document.getElementById('memo').value
      };
      if (running) { setMsg('정지 후 저장하세요.'); return; }
      if (!record.seconds) { setMsg('측정 시간이 없습니다.'); return; }
      if (!record.class) { setMsg('반을 선택하세요.'); return; }
      if (!record.student) { setMsg('학습자를 선택하거나 입력하세요.'); return; }
      if (!record.range) { setMsg('테스트 범위를 선택하세요.'); return; }

      setMsg('저장 중...');
      document.getElementById('saveBtn').disabled = true;
      google.script.run
        .withSuccessHandler(function () {
          setMsg('');
          document.getElementById('memo').value = '';
          document.getElementById('studentText').value = '';
          resetTimer();
          document.getElementById('saveBtn').disabled = false;
          refresh();
        })
        .withFailureHandler(function (err) {
          // keep all inputs + measured time so the user can retry
          setMsg('저장 실패: ' + err.message + ' (다시 저장을 눌러주세요)');
          document.getElementById('saveBtn').disabled = false;
        })
        .addRecord(record);
    };

    function setMsg(t) { document.getElementById('msg').textContent = t; }

    // ----- rendering panels -----
    function renderGrouped(elId, groups, labelKey) {
      var el = document.getElementById(elId);
      if (!groups || groups.length === 0) { el.innerHTML = '<span class="muted">아직 기록 없음</span>'; return; }
      el.innerHTML = groups.map(function (g) {
        var head = '[' + g[labelKey] + '] ';
        var items = g.entries.map(function (e, i) {
          return (i + 1) + '.' + e.student + ' ' + e.display;
        }).join('  ');
        return '<div class="group"><b>' + head + '</b>' + items + '</div>';
      }).join('');
    }
    function renderImproved(groups) {
      var el = document.getElementById('improvedTop5');
      if (!groups || groups.length === 0) { el.innerHTML = '<span class="muted">아직 기록 없음</span>'; return; }
      el.innerHTML = groups.map(function (e, i) {
        return '<div class="group">' + (i + 1) + '.' + e.student + ' -' + e.display.delta + 's (' +
          e.display.prev + '→' + e.display.curr + ', ' + e.range + ')</div>';
      }).join('');
    }
    function renderRecent(rows) {
      var el = document.getElementById('recent');
      if (!rows || rows.length === 0) { el.innerHTML = '<span class="muted">아직 기록 없음</span>'; return; }
      el.innerHTML = rows.map(function (r) {
        var hm = r.datetime.slice(11);
        return '<div class="group">' + hm + ' ' + r.class + ' ' + r.student + ' ' + r.range + ' ' + r.display + '</div>';
      }).join('');
    }

    function todayStr() {
      var d = new Date();
      function p(n) { return (n < 10 ? '0' : '') + n; }
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    }

    function refresh() {
      google.script.run.withSuccessHandler(function (rk) {
        renderGrouped('todayTop5', rk.todayTop5, 'range');
        renderGrouped('classTop5', rk.classTop5, 'class');
        renderImproved(rk.improvedTop5);
      }).getRankings(todayStr());
      google.script.run.withSuccessHandler(renderRecent).getRecentRecords(15);
    }

    // ----- init -----
    google.script.run.withSuccessHandler(function (r) {
      roster = r || {}; fillClassDropdown();
    }).getRoster();
    google.script.run.withSuccessHandler(fillRanges).getRanges();
    refresh();
  </script>
</body>
</html>
```

> Note: the client's pre-submit checks mirror `validateRecord`'s messages for fast feedback; `addRecord` re-validates on the server as the authoritative gate. The `today` date is computed in the browser's local time and passed to `getRankings`; the server stamps save time in the sheet's `Asia/Seoul` timezone. For students in Korea these agree.

- [ ] **Step 2: Commit**

```bash
git add src/index.html
git commit -m "feat: add client UI with stopwatch, dropdowns, and ranking panels"
```

---

## Task 8: Deploy to Google Apps Script + manual verification

**Interactive steps — the user runs these** (clasp login opens a browser; sheet creation is manual). When working in this session, suggest the user run interactive commands with the `!` prefix (e.g. `! npx clasp login`).

**Files:**
- Modify: `.clasp.json` (created by `clasp create`)
- Modify: `src/Code.js` (paste real `SPREADSHEET_ID`)

- [ ] **Step 1: Authenticate and create the GAS project**

```bash
npx clasp login
npx clasp create --type webapp --title "낱말 외우기 기록" --rootDir src
```

This writes `.clasp.json` with `scriptId` and `"rootDir": "src"`. If `rootDir` is missing or wrong, set it manually:

```json
{ "scriptId": "<generated>", "rootDir": "src" }
```

- [ ] **Step 2: Create the spreadsheet and wire its ID**

1. Create a new Google Sheet (any name) in your Drive.
2. Copy its ID from the URL: `https://docs.google.com/spreadsheets/d/<THIS_IS_THE_ID>/edit`.
3. In `src/Code.js`, replace `PASTE_SPREADSHEET_ID_HERE` with that ID.

- [ ] **Step 3: Add `.clasp.json` to git ignore (it holds project-specific IDs)**

```bash
echo ".clasp.json" >> .gitignore
git add .gitignore
git commit -m "chore: ignore .clasp.json"
```

- [ ] **Step 4: Push code and deploy the web app**

```bash
npx clasp push
npx clasp deploy --description "v1"
```

Then open the script in the browser (`npx clasp open`), and the first time, run `doGet` once from the editor to grant the spreadsheet authorization scope. Get the web app URL from **Deploy → Manage deployments**.

- [ ] **Step 5: Seed roster and ranges**

In the spreadsheet, the `명단` / `범위` / `기록` tabs are auto-created on first `doGet`. Fill `명단` with `반 / 학습자` rows and `범위` with test-range values.

- [ ] **Step 6: Manual verification checklist (from spec §8)**

Open the web app URL and confirm:

1. [ ] 명단/범위 등록 후 드롭다운에 제대로 뜬다
2. [ ] 반 변경 시 학생 목록이 갱신된다
3. [ ] 시작/정지로 시간이 정확히 측정된다 (스톱워치와 대조)
4. [ ] 저장 후 `기록` 탭에 한 줄 추가된다 (측정일시 자동 기록 포함)
5. [ ] 같은 범위 두 반이 전체 Top5에서 같은 그룹으로 묶인다
6. [ ] 같은 학생·같은 범위 두 번 측정 시 단축 Top5에 단축폭이 맞게 뜬다
7. [ ] 저장 실패 시 입력값과 측정시간이 유지된다 (네트워크 차단 후 저장으로 테스트)

- [ ] **Step 7: Final commit (only `Code.js` change is tracked; IDs in `.clasp.json` are ignored)**

```bash
git add src/Code.js
git commit -m "chore: wire spreadsheet id (placeholder kept in repo; real id local only)"
```

> If you don't want the real ID in git history, keep `PASTE_SPREADSHEET_ID_HERE` committed and only set the real ID in your local working copy.

---

## Self-Review (completed during planning)

**Spec coverage:**
- §1–2 architecture (GAS single project, server/client split) → Tasks 5, 6, 7
- §3 sheet structure (3 tabs + headers + seconds-as-number) → `ensureSheets_`/headers in Task 5
- §4 UI (class→student cascade, direct input, range dropdown, big mm:ss.s timer) → Task 7
- §5 data flow (load → measure → save → refresh/reset) → Task 7 init/save/refresh
- §6 rankings (todayTop5 by range, classTop5, improvedTop5 same-range prior) → Task 4
- §7 error handling (input validation, failure keeps inputs, sheet auto-create, empty-state "아직 기록 없음", no-prior exclusion) → Tasks 3, 4, 5, 7
- §8 testing (pure-function tests + manual checklist) → Tasks 2–4 (automated) + Task 8 Step 6
- §9 out-of-scope items are not built — confirmed no tasks add them.

**Placeholder scan:** No TBD/TODO in code steps; every code step shows full code. The single intentional placeholder `PASTE_SPREADSHEET_ID_HERE` is a runtime config value the user supplies in Task 8, not an unwritten implementation.

**Type consistency:** `formatDuration`, `validateRecord`, `computeRankings` signatures match between `logic.js`, the export block, the tests, and their callers in `Code.js`. Record field names (`datetime/class/student/range/seconds/memo`) and ranking return shapes (`todayTop5`/`classTop5`/`improvedTop5`, `entries`, `display`) are identical across Tasks 4, 5, and 7.

---

## Post-Implementation Revisions

Changes made during execution (subagent-driven) beyond the task bodies above. The committed source is the source of truth; this records the deltas.

**During implementation:**
1. **Test script** — `node --test test/` fails on Node v24 (`Cannot find module ...\test`); changed to `node --test` (built-in discovery). *(Edited inline in Task 1.)*
2. **Incremental exports** — the `module.exports` block can only list functions that already exist (referencing an undefined name throws `ReferenceError` at load). Each of Tasks 2/3/4 extends the export as its function is added. *(Edited inline.)*
3. **Test typo** — Task 4 `todayTop5` Day 3 ascending order corrected to `['김영희', '이철수', '홍길동']` (58.2 < 66.0 < 73.4). *(Edited inline.)*
4. **Regression guard** — `improvedTop5` now skips non-improvements: `if (delta <= 0) continue;`, since the board is "가장 많이 단축된" (most shortened). Added a test. *(Edited inline; commit `d701cb0`.)*

**From the final holistic review (commit `8b2889f`):**
5. **XSS fix (Critical)** — render functions wrote sheet-sourced strings into `innerHTML` unescaped while the app is `ANYONE_ANONYMOUS`. Added an `esc()` helper and wrapped every user-data field (`student`, `class`, `range`, group label) in `renderGrouped`/`renderImproved`/`renderRecent`. Server-generated fields (`display`, time substring) are left as-is.
6. **Failure handlers (spec §7)** — added `.withFailureHandler` to the `getRoster`, `getRanges`, `getRankings`, and `getRecentRecords` calls (previously only the save call had one); each surfaces a Korean error via `setMsg`.
7. **Server-side `today`** — removed the client `todayStr()` helper; `getRankings()` now takes no argument and computes `today` server-side with `Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd')`, eliminating browser-timezone/midnight mismatch.
8. **Timezone consistency** — `rowToRecord_(row, tz)` now takes the timezone as a parameter; `getRankings`/`getRecentRecords` pass `ss.getSpreadsheetTimeZone()` (matching how `addRecord` stamps), instead of `Session.getScriptTimeZone()`.

**Reviewed and intentionally NOT changed (spec-compliant):**
- `improvedTop5` baseline is the *immediately preceding* same-range record even if it's earlier the same day — spec §6 says "직전 기록 대비".
- `classTop5` ranks purely by speed within a class and does not display the range — matches the spec §4 wireframe; range-fairness is handled by `todayTop5`.
- Full-sheet reads in `getRankings`/`getRecentRecords` are fine at expected scale (YAGNI); revisit with tail-range reads only if the sheet grows to tens of thousands of rows.
