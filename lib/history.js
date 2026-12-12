import { get, put } from '@vercel/blob';
import { levelMeta } from './scale.js';

export const HISTORY_BLOB_PATH = 'history/daily.json';
const MAX_STORED_DAYS = 400;
const AUTO_SAVE_INTERVAL_MS = 60 * 60 * 1000; // Refresh today's stored point at most hourly on live visits

const AU_YMD_FMT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Australia/Sydney',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
});

const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SPARK_CHARS = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];

export function toAuDateKey(ms = Date.now()) {
  const parts = AU_YMD_FMT.formatToParts(new Date(ms));
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function parseYmdUtc(ymd) {
  const [y, m, d] = String(ymd || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
}

function shiftYmd(ymd, deltaDays) {
  const dt = parseYmdUtc(ymd);
  if (!dt) return ymd;
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatShortDate(ymd) {
  const dt = parseYmdUtc(ymd);
  if (!dt) return String(ymd || '');
  return `${dt.getUTCDate()} ${SHORT_MONTHS[dt.getUTCMonth()]}`;
}

export function formatFullDate(ymd) {
  const dt = parseYmdUtc(ymd);
  if (!dt) return String(ymd || '');
  return `${SHORT_DAYS[dt.getUTCDay()]} ${dt.getUTCDate()} ${SHORT_MONTHS[dt.getUTCMonth()]}`;
}

export function formatDayShort(ymd) {
  const dt = parseYmdUtc(ymd);
  if (!dt) return '';
  return SHORT_DAYS[dt.getUTCDay()];
}

function getIsoWeekKey(ymd) {
  const dt = parseYmdUtc(ymd);
  if (!dt) return null;
  const target = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()));
  const dayNum = (target.getUTCDay() + 6) % 7; // Mon=0..Sun=6
  target.setUTCDate(target.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);
  const weekNo = 1 + Math.round((target - firstThursday) / (7 * 86400000));
  const weekYear = target.getUTCFullYear();

  const monday = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate() - dayNum));
  const sunday = new Date(Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 6));
  const label =
    monday.getUTCMonth() === sunday.getUTCMonth()
      ? `${monday.getUTCDate()}–${sunday.getUTCDate()} ${SHORT_MONTHS[sunday.getUTCMonth()]}`
      : `${monday.getUTCDate()} ${SHORT_MONTHS[monday.getUTCMonth()]}–${sunday.getUTCDate()} ${SHORT_MONTHS[sunday.getUTCMonth()]}`;

  return {
    key: `${weekYear}-W${String(weekNo).padStart(2, '0')}`,
    weekNo,
    label,
    monthShort: SHORT_MONTHS[sunday.getUTCMonth()]
  };
}

export function normalizeHistoryDoc(doc) {
  const days = Array.isArray(doc?.days) ? doc.days : [];
  const byDate = new Map();
  for (const row of days) {
    if (!row || typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date)) continue;
    const cleanSide = (s) => {
      if (!s || typeof s !== 'object') return null;
      const raw = Number(s.rawScore);
      const score = Number(s.score);
      if (!Number.isFinite(raw) && !Number.isFinite(score)) return null;
      const safeRaw = Number.isFinite(raw) ? +Math.max(1, Math.min(10, raw)).toFixed(2) : Math.max(1, Math.min(10, Math.round(score)));
      const safeScore = Number.isFinite(score) ? Math.max(1, Math.min(10, Math.round(score))) : Math.max(1, Math.min(10, Math.round(safeRaw)));
      return {
        score: safeScore,
        rawScore: safeRaw,
        articleCount: Math.max(0, Math.round(Number(s.articleCount) || 0))
      };
    };
    const all = cleanSide(row.all);
    const noSports = cleanSide(row.noSports);
    if (!all && !noSports) continue;
    byDate.set(row.date, {
      date: row.date,
      updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : null,
      all: all || noSports,
      noSports: noSports || all
    });
  }
  const sorted = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  return {
    version: 1,
    updatedAt: typeof doc?.updatedAt === 'string' ? doc.updatedAt : null,
    days: sorted.slice(-MAX_STORED_DAYS)
  };
}

export function buildDailyRecord(allResult, noSportsResult, nowMs = Date.now()) {
  const date = toAuDateKey(nowMs);
  const updatedAt = new Date(nowMs).toISOString();
  const pick = (r) =>
    r
      ? {
          score: Math.max(1, Math.min(10, Math.round(Number(r.score) || 5))),
          rawScore: Number.isFinite(Number(r.rawScore)) ? +Number(r.rawScore).toFixed(2) : Number(r.score) || 5,
          articleCount: Math.max(0, Math.round(Number(r.articleCount) || 0))
        }
      : null;

  const all = pick(allResult);
  const noSports = pick(noSportsResult);
  return {
    date,
    updatedAt,
    all: all || noSports,
    noSports: noSports || all
  };
}

export function upsertDailyRecord(doc, record) {
  const base = normalizeHistoryDoc(doc);
  if (!record || !record.date) return base;
  const map = new Map(base.days.map((d) => [d.date, d]));
  const existing = map.get(record.date);
  map.set(record.date, {
    date: record.date,
    updatedAt: record.updatedAt || new Date().toISOString(),
    all: record.all || existing?.all || record.noSports,
    noSports: record.noSports || existing?.noSports || record.all
  });
  const sorted = [...map.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-MAX_STORED_DAYS);
  return {
    version: 1,
    updatedAt: record.updatedAt || new Date().toISOString(),
    days: sorted
  };
}

export function shouldAutoSaveToday(doc, nowMs = Date.now(), minIntervalMs = AUTO_SAVE_INTERVAL_MS) {
  const today = toAuDateKey(nowMs);
  const existing = normalizeHistoryDoc(doc).days.find((d) => d.date === today);
  if (!existing) return true;
  const lastTs = Date.parse(existing.updatedAt || '');
  if (!Number.isFinite(lastTs)) return true;
  return nowMs - lastTs >= minIntervalMs;
}

export async function readHistoryBlob() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return normalizeHistoryDoc(null);
  }
  try {
    const res = await get(HISTORY_BLOB_PATH, { access: 'private', useCache: false });
    if (!res || !res.stream) return normalizeHistoryDoc(null);
    const parsed = await new Response(res.stream).json();
    return normalizeHistoryDoc(parsed);
  } catch (err) {
    if (err && (err.status === 404 || /not found/i.test(String(err.message)))) {
      return normalizeHistoryDoc(null);
    }
    throw err;
  }
}

export async function writeHistoryBlob(doc) {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return false;
  const clean = normalizeHistoryDoc(doc);
  await put(HISTORY_BLOB_PATH, JSON.stringify(clean), {
    access: 'private',
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: 'application/json'
  });
  return true;
}

function summarizeDailySlice(items, prevItems = []) {
  if (!items.length) return { avg: null, delta: null, best: null, lowest: null };
  const avg = +(items.reduce((s, x) => s + x.rawScore, 0) / items.length).toFixed(1);
  let delta = null;
  if (prevItems.length >= Math.min(3, items.length)) {
    const prevAvg = prevItems.reduce((s, x) => s + x.rawScore, 0) / prevItems.length;
    delta = +(avg - prevAvg).toFixed(1);
  }
  const best = items.reduce((a, b) => (b.rawScore > a.rawScore ? b : a));
  const lowest = items.reduce((a, b) => (b.rawScore < a.rawScore ? b : a));
  return {
    avg,
    delta,
    best: { score: best.score, rawScore: best.rawScore, date: best.date, dateShort: best.dateShort },
    lowest: { score: lowest.score, rawScore: lowest.rawScore, date: lowest.date, dateShort: lowest.dateShort }
  };
}

function summarizePeriodSlice(periods, prevPeriods = []) {
  if (!periods.length) return { avg: null, delta: null, best: null, lowest: null };
  const avg = +(periods.reduce((s, x) => s + x.avg, 0) / periods.length).toFixed(1);
  let delta = null;
  if (prevPeriods.length >= Math.min(2, periods.length)) {
    const prevAvg = prevPeriods.reduce((s, x) => s + x.avg, 0) / prevPeriods.length;
    delta = +(avg - prevAvg).toFixed(1);
  }
  const best = periods.reduce((a, b) => (b.avg > a.avg ? b : a));
  const lowest = periods.reduce((a, b) => (b.avg < a.avg ? b : a));
  return {
    avg,
    delta,
    best: { score: best.score, avg: best.avg, label: best.label },
    lowest: { score: lowest.score, avg: lowest.avg, label: lowest.label }
  };
}

export function buildTrendPayload(historyDoc, { sportsIncluded = true, todayRecord = null, nowMs = Date.now() } = {}) {
  let doc = normalizeHistoryDoc(historyDoc);
  if (todayRecord) {
    doc = upsertDailyRecord(doc, todayRecord);
  }
  const todayKey = toAuDateKey(nowMs);
  const key = sportsIncluded ? 'all' : 'noSports';

  const daily = doc.days.map((row) => {
    const s = row[key] || row.all || row.noSports;
    const meta = levelMeta(s.score);
    const isToday = row.date === todayKey;
    return {
      date: row.date,
      score: s.score,
      rawScore: s.rawScore,
      articleCount: s.articleCount,
      status: meta.status,
      color: meta.color,
      ink: meta.ink,
      dayShort: isToday ? 'Now' : formatDayShort(row.date),
      dateShort: isToday ? 'Now' : formatShortDate(row.date),
      dateFull: formatFullDate(row.date),
      isToday
    };
  });

  const daysLogged = daily.length;

  // 7D slice (with upcoming placeholder day names when < 7 days logged)
  const slice7 = daily.slice(-7);
  const prev7 = daily.length > 7 ? daily.slice(-14, -7) : [];
  const stats7 = summarizeDailySlice(slice7, prev7);
  const earlySlots = [];
  if (daysLogged < 7) {
    const anchorDate = slice7.length ? slice7[slice7.length - 1].date : todayKey;
    const missing = 7 - slice7.length;
    for (let i = 1; i <= missing; i++) {
      const futureYmd = shiftYmd(anchorDate, i);
      earlySlots.push({ date: futureYmd, dayShort: formatDayShort(futureYmd), pending: true });
    }
  }

  // 30D slice (unlocked at 8+ logged days)
  const slice30 = daily.slice(-30);
  const prev30 = daily.length > 30 ? daily.slice(-60, -30) : [];
  const stats30 = summarizeDailySlice(slice30, prev30);

  // Weekly rollup (12W, unlocked at 3+ weeks)
  const weekMap = new Map();
  for (const d of daily) {
    const wk = getIsoWeekKey(d.date);
    if (!wk) continue;
    if (!weekMap.has(wk.key)) {
      weekMap.set(wk.key, { ...wk, items: [] });
    }
    weekMap.get(wk.key).items.push(d);
  }
  const allWeeks = [...weekMap.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((w, idx, arr) => {
      const avg = +(w.items.reduce((s, x) => s + x.rawScore, 0) / w.items.length).toFixed(1);
      const min = Math.min(...w.items.map((x) => x.score));
      const max = Math.max(...w.items.map((x) => x.score));
      const score = Math.max(1, Math.min(10, Math.round(avg)));
      const meta = levelMeta(score);
      return {
        key: w.key,
        label: w.label,
        monthShort: w.monthShort,
        hint: idx === arr.length - 1 ? 'This week' : `Week ${w.weekNo}`,
        avg,
        score,
        min,
        max,
        days: w.items.length,
        status: meta.status,
        color: meta.color,
        ink: meta.ink
      };
    });
  const slice12w = allWeeks.slice(-12);
  const prev12w = allWeeks.length > 12 ? allWeeks.slice(-24, -12) : [];
  const stats12w = summarizePeriodSlice(slice12w, prev12w);

  // Monthly rollup (1Y, unlocked at 2+ months)
  const monthMap = new Map();
  for (const d of daily) {
    const ym = d.date.slice(0, 7);
    if (!monthMap.has(ym)) {
      const [y, m] = ym.split('-').map(Number);
      monthMap.set(ym, {
        key: ym,
        label: `${SHORT_MONTHS[(m || 1) - 1]} ${y}`,
        monthShort: SHORT_MONTHS[(m || 1) - 1],
        items: []
      });
    }
    monthMap.get(ym).items.push(d);
  }
  const allMonths = [...monthMap.values()]
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((m, idx, arr) => {
      const avg = +(m.items.reduce((s, x) => s + x.rawScore, 0) / m.items.length).toFixed(1);
      const min = Math.min(...m.items.map((x) => x.score));
      const max = Math.max(...m.items.map((x) => x.score));
      const score = Math.max(1, Math.min(10, Math.round(avg)));
      const meta = levelMeta(score);
      return {
        key: m.key,
        label: m.label,
        monthShort: m.monthShort,
        hint: idx === arr.length - 1 ? 'This month' : 'Monthly avg',
        avg,
        score,
        min,
        max,
        days: m.items.length,
        status: meta.status,
        color: meta.color,
        ink: meta.ink
      };
    });
  const slice1y = allMonths.slice(-12);
  const stats1y = summarizePeriodSlice(slice1y, []);

  return {
    sportsIncluded,
    daysLogged,
    updatedAt: doc.updatedAt,
    unlocked: {
      '7d': true,
      '30d': daysLogged >= 8,
      '12w': allWeeks.length >= 3,
      '1y': allMonths.length >= 2
    },
    ranges: {
      '7d': {
        earlyState: daysLogged < 7,
        items: slice7,
        pendingSlots: earlySlots,
        ...stats7
      },
      '30d': {
        items: slice30,
        ...stats30
      },
      '12w': {
        items: slice12w,
        ...stats12w
      },
      '1y': {
        items: slice1y,
        ...stats1y
      }
    }
  };
}

export function renderAsciiSparkline(trend) {
  if (!trend || !trend.ranges?.['7d']?.items?.length) return '';
  const items = trend.ranges['7d'].items;
  if (items.length === 1) {
    const only = items[0];
    return `TREND: Day 1 logged (${only.score}/10 today) — builds daily`;
  }
  const bars = items
    .map((d) => {
      const idx = Math.max(0, Math.min(SPARK_CHARS.length - 1, Math.round(((d.rawScore - 1) / 9) * (SPARK_CHARS.length - 1))));
      return SPARK_CHARS[idx];
    })
    .join('');
  const avg = trend.ranges['7d'].avg;
  const label = items.length < 7 ? `Day ${items.length}/7` : '7D';
  return `TREND (${label}): ${bars}  avg ${avg}/10`;
}
