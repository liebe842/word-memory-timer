const test = require('node:test');
const assert = require('node:assert/strict');
const { formatDuration, validateRecord, computeRankings } = require('../src/logic.js');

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
