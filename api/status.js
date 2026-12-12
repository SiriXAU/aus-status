import { AUSTRALIA_FEEDS, fetchAllFeeds } from '../lib/feeds.js';
import { analyzeAustralianNews } from '../lib/analyzer.js';
import { formatResponse, resolveFormat } from '../lib/formatters.js';
import {
  buildDailyRecord,
  buildTrendPayload,
  readHistoryBlob,
  shouldAutoSaveToday,
  upsertDailyRecord,
  writeHistoryBlob
} from '../lib/history.js';

const ALLOWED_CATEGORIES = new Set(['all', 'government', 'finance', 'sports', 'weather', 'general']);
const SAFE_HOST_RE = /^[a-z0-9.-]+(?::\d{1,5})?$/i;
const HTML_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
export const SPORTS_COOKIE_NAME = 'aus_sports';

export function resolveSafeRequestUrl(req, fallbackPath = '/') {
  const rawProto = String(req.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim().toLowerCase();
  const proto = rawProto === 'http' ? 'http' : 'https';
  const rawHost = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
  const host = SAFE_HOST_RE.test(rawHost) ? rawHost : '';
  const baseUrl = host ? `${proto}://${host}` : '';
  let urlObj;
  try {
    urlObj = new URL(req.url || fallbackPath, baseUrl || 'http://localhost');
  } catch {
    urlObj = new URL(fallbackPath, 'http://localhost');
  }
  return { baseUrl, urlObj };
}

export function applySecurityHeaders(res, { isHtml = false } = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (isHtml) {
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', HTML_CSP);
  }
}

export function parseCookies(cookieHeader = '') {
  const out = Object.create(null);
  if (!cookieHeader || typeof cookieHeader !== 'string' || cookieHeader.length > 8192) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function resolveSportsPreference(req, urlObj) {
  const rawSports = req.query?.sports ?? urlObj.searchParams.get('sports');
  if (rawSports !== null && rawSports !== undefined && String(rawSports).trim() !== '') {
    const v = String(rawSports).trim().toLowerCase();
    if (['0', 'false', 'off', 'no'].includes(v)) {
      return { excludeSports: true, fromCookie: false, explicitParam: true };
    }
    if (['1', 'true', 'on', 'yes'].includes(v)) {
      return { excludeSports: false, fromCookie: false, explicitParam: true };
    }
  }

  const rawExclude = String(req.query?.exclude ?? urlObj.searchParams.get('exclude') ?? '').toLowerCase();
  if (rawExclude.split(',').map((s) => s.trim()).includes('sports')) {
    return { excludeSports: true, fromCookie: false, explicitParam: true };
  }

  const cookies = parseCookies(req.headers?.cookie || '');
  if (cookies[SPORTS_COOKIE_NAME] === '0') {
    return { excludeSports: true, fromCookie: true, explicitParam: false };
  }
  return { excludeSports: false, fromCookie: false, explicitParam: false };
}

export function createStatusHandler({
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
      const { baseUrl, urlObj } = resolveSafeRequestUrl(req, '/');

      const queryFormat = req.query?.format ?? urlObj.searchParams.get('format') ?? '';
      const rawHours = Number(req.query?.hours ?? urlObj.searchParams.get('hours') ?? 24);
      const windowHours = Number.isFinite(rawHours) ? Math.max(1, Math.min(72, Math.round(rawHours))) : 24;
      const rawCat = String(req.query?.category ?? urlObj.searchParams.get('category') ?? 'all').toLowerCase();
      const categoryFilter = ALLOWED_CATEGORIES.has(rawCat) ? rawCat : 'all';

      const { excludeSports, fromCookie } = resolveSportsPreference(req, urlObj);
      const format = resolveFormat(queryFormat, req.headers?.accept, req.headers?.['user-agent']);
      const nowMs = now();

      const needsTrend = format === 'html' || format === 'text' || format === 'md' || format === 'json';
      const [{ items, feedStatus }, historyDoc] = await Promise.all([
        fetchAll(feeds),
        needsTrend ? readHistory().catch(() => ({ version: 1, updatedAt: null, days: [] })) : Promise.resolve(null)
      ]);

      const result = analyzeAustralianNews(items, {
        nowMs,
        windowHours,
        categoryFilter,
        excludeSports,
        feedStatus
      });

      // Build live trend payload & hourly fallback snapshot write (standard 24h all-categories only)
      let trend = null;
      if (needsTrend) {
        let todayRecord = null;
        if (windowHours === 24 && categoryFilter === 'all') {
          const companion = analyzeAustralianNews(items, {
            nowMs,
            windowHours: 24,
            categoryFilter: 'all',
            excludeSports: !excludeSports,
            feedStatus
          });
          const allRes = excludeSports ? companion : result;
          const noSportsRes = excludeSports ? result : companion;
          todayRecord = buildDailyRecord(allRes, noSportsRes, nowMs);

          if (shouldAutoSaveToday(historyDoc, nowMs)) {
            const nextDoc = upsertDailyRecord(historyDoc, todayRecord);
            await writeHistory(nextDoc).catch(() => {});
          }
        }
        trend = buildTrendPayload(historyDoc, {
          sportsIncluded: !excludeSports,
          todayRecord,
          nowMs
        });
      }

      const payload = trend ? { ...result, trend } : result;
      const { contentType, body } = formatResponse(payload, format, baseUrl);
      res.setHeader('Content-Type', contentType);
      applySecurityHeaders(res, { isHtml: format === 'html' });
      if (fromCookie) {
        res.setHeader('Cache-Control', 'private, no-store');
      } else {
        res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=300');
      }
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Vary', 'Accept, User-Agent');
      res.setHeader('X-Aus-Score', String(result.score));
      res.setHeader('X-Aus-Status', result.status);
      res.setHeader('X-Aus-Sports', result.sportsIncluded ? 'included' : 'excluded');

      if (method === 'HEAD') {
        return res.status(200).end();
      }
      return res.status(200).end(body);
    } catch {
      applySecurityHeaders(res);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(500).end(JSON.stringify({ error: 'Internal server error' }));
    }
  };
}

export default createStatusHandler();
