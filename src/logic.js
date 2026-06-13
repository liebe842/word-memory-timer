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

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { formatDuration, validateRecord, computeRankings };
}
