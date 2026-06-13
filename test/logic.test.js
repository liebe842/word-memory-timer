const test = require('node:test');
const assert = require('node:assert/strict');
const { formatDuration, validateRecord } = require('../src/logic.js');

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
