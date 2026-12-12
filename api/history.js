import { AUSTRALIA_FEEDS, fetchAllFeeds } from '../lib/feeds.js';
import { analyzeAustralianNews } from '../lib/analyzer.js';
import {
  buildDailyRecord,
  buildTrendPayload,
  readHistoryBlob,
  upsertDailyRecord,
  writeHistoryBlob
} from '../lib/history.js';
import { applySecurityHeaders, resolveSafeRequestUrl, resolveSportsPreference } from './status.js';

export function createHistoryHandler({
  feeds = AUSTRALIA_FEEDS,
  fetchAll = fetchAllFeeds,
  readHistory = readHistoryBlob,
  writeHistory = writeHistoryBlob,
  now = () => Date.now()
} = {}) {
  return async function handler(req, res) {
    const method = String(req.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.status(405).end(JSON.stringify({ error: 'Method not allowed' }));
    }

    try {
      const { urlObj } = resolveSafeRequestUrl(req, '/history.json');
      const { excludeSports, fromCookie } = resolveSportsPreference(req, urlObj);
      const nowMs = now();

      let historyDoc = await readHistory().catch(() => ({ version: 1, updatedAt: null, days: [] }));
      let todayRecord = null;

      if (!historyDoc.days.length) {
        const { items, feedStatus } = await fetchAll(feeds);
        const allRes = analyzeAustralianNews(items, { nowMs, windowHours: 24, excludeSports: false, feedStatus });
        const noSportsRes = analyzeAustralianNews(items, { nowMs, windowHours: 24, excludeSports: true, feedStatus });
        todayRecord = buildDailyRecord(allRes, noSportsRes, nowMs);
        historyDoc = upsertDailyRecord(historyDoc, todayRecord);
        await writeHistory(historyDoc).catch(() => {});
      }

      const trend = buildTrendPayload(historyDoc, {
        sportsIncluded: !excludeSports,
        todayRecord,
        nowMs
      });

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      applySecurityHeaders(res);
      if (fromCookie) {
        res.setHeader('Cache-Control', 'private, no-store');
      } else {
        res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=300');
      }
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('X-Aus-Sports', excludeSports ? 'excluded' : 'included');
      res.setHeader('X-Aus-Days-Logged', String(trend.daysLogged));

      if (method === 'HEAD') {
        return res.status(200).end();
      }
      return res.status(200).end(JSON.stringify(trend, null, 2) + '\n');
    } catch {
      applySecurityHeaders(res);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(500).end(JSON.stringify({ error: 'Internal server error' }));
    }
  };
}

export default createHistoryHandler();
