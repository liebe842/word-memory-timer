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
