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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatDuration, validateRecord };
}
