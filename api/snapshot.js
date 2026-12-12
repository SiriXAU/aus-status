import { createHash, timingSafeEqual } from 'node:crypto';
import { AUSTRALIA_FEEDS, fetchAllFeeds } from '../lib/feeds.js';
import { analyzeAustralianNews } from '../lib/analyzer.js';
import {
  buildDailyRecord,
  readHistoryBlob,
  shouldAutoSaveToday,
  upsertDailyRecord,
  writeHistoryBlob
} from '../lib/history.js';
import { applySecurityHeaders } from './status.js';

function constantTimeEquals(a, b) {
  const hashA = createHash('sha256').update(String(a)).digest();
  const hashB = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(hashA, hashB);
}

export function createSnapshotHandler({
  feeds = AUSTRALIA_FEEDS,
  fetchAll = fetchAllFeeds,
  readHistory = readHistoryBlob,
  writeHistory = writeHistoryBlob,
  now = () => Date.now()
} = {}) {
  return async function handler(req, res) {
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(405).end(JSON.stringify({ error: 'Method not allowed' }));
    }

    try {
      const cronSecret = process.env.CRON_SECRET || '';
      let isAuthorizedCron = false;
      if (cronSecret) {
        const auth = String(req.headers?.authorization || '');
        if (!constantTimeEquals(auth, `Bearer ${cronSecret}`)) {
          applySecurityHeaders(res);
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          return res.status(401).end(JSON.stringify({ error: 'Unauthorized' }));
        }
        isAuthorizedCron = true;
      }

      const nowMs = now();
      const existing = await readHistory();

      // Only allow verified CRON_SECRET invocations to bypass the 10-minute throttle
      if (!isAuthorizedCron && !shouldAutoSaveToday(existing, nowMs, 10 * 60 * 1000)) {
        applySecurityHeaders(res);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        const latest = existing.days[existing.days.length - 1] || null;
        return res.status(200).end(
          JSON.stringify({
            ok: true,
            saved: false,
            reason: 'recently_updated',
            daysLogged: existing.days.length,
            latest
          })
        );
      }

      const { items, feedStatus } = await fetchAll(feeds);
      const allRes = analyzeAustralianNews(items, {
        nowMs,
        windowHours: 24,
        excludeSports: false,
        feedStatus
      });
      const noSportsRes = analyzeAustralianNews(items, {
        nowMs,
        windowHours: 24,
        excludeSports: true,
        feedStatus
      });

      const record = buildDailyRecord(allRes, noSportsRes, nowMs);
      const nextDoc = upsertDailyRecord(existing, record);
      const saved = await writeHistory(nextDoc);

      applySecurityHeaders(res);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).end(
        JSON.stringify({
          ok: true,
          saved,
          date: record.date,
          daysLogged: nextDoc.days.length,
          all: record.all,
          noSports: record.noSports
        })
      );
    } catch {
      applySecurityHeaders(res);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(500).end(JSON.stringify({ error: 'Internal server error' }));
    }
  };
}

export default createSnapshotHandler();
