// Pure, sheet-independent logic. Runs in Google Apps Script (V8) and in Node.
// In GAS, `module` is undefined, so the export block at the bottom is skipped.

// (functions added in later tasks)

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatDuration, validateRecord, computeRankings };
}
