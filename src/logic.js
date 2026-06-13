// Pure, sheet-independent logic. Runs in Google Apps Script (V8) and in Node.
// In GAS, `module` is undefined, so the export block at the bottom is skipped.

function formatDuration(seconds) {
  const totalTenths = Math.round(seconds * 10);
  const mins = Math.floor(totalTenths / 600);
  const secs = Math.floor((totalTenths % 600) / 10);
  const tenths = totalTenths % 10;
  const pad = (n) => String(n).padStart(2, '0');
  return pad(mins) + ':' + pad(secs) + '.' + tenths;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatDuration };
}
