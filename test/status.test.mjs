import test from 'node:test';
import assert from 'node:assert/strict';
import { AUS_SCALE, levelMeta } from '../lib/scale.js';
import { parseFeedXml, decodeEntities, safeHttpUrl } from '../lib/feeds.js';
import { analyzeAustralianNews, excludeSportsArticles, isAustralianArticle, isSportsArticle } from '../lib/analyzer.js';
import { formatResponse, resolveFormat } from '../lib/formatters.js';
import { createStatusHandler, parseCookies, resolveSafeRequestUrl } from '../api/status.js';
import { createHistoryHandler } from '../api/history.js';
import { createSnapshotHandler } from '../api/snapshot.js';
import { buildDailyRecord, buildTrendPayload, renderAsciiSparkline, upsertDailyRecord } from '../lib/history.js';

test('scale spans 1 ("C**t\'s F**ked!") to 10 ("Fark Yeah!")', () => {
  assert.equal(AUS_SCALE.length, 10);
  assert.equal(levelMeta(1).status, "C**t's F**ked!");
  assert.equal(levelMeta(10).status, 'Fark Yeah!');
  assert.equal(levelMeta(0).level, 1);
  assert.equal(levelMeta(15).level, 10);
});

test('parseFeedXml parses both RSS 2.0 and Atom feeds', () => {
  const rss = `<?xml version="1.0"?>
  <rss version="2.0"><channel>
    <item>
      <title><![CDATA[RBA delivers surprise rate cut as inflation eases]]></title>
      <link>https://example.com.au/rba-cut</link>
      <pubDate>Sat, 12 Dec 2026 00:30:00 GMT</pubDate>
      <description>Australian mortgage holders get relief.</description>
      <category>Business</category>
    </item>
  </channel></rss>`;

  const atom = `<?xml version="1.0"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Matildas win historic thriller in Sydney</title>
      <link rel="alternate" href="https://example.com.au/matildas" />
      <updated>2026-12-12T00:45:00Z</updated>
      <summary>Huge crowd celebrates Aussie victory.</summary>
      <category term="Sport" />
    </entry>
  </feed>`;

  const rssItems = parseFeedXml(rss, { name: 'ABC News' });
  assert.equal(rssItems.length, 1);
  assert.equal(rssItems[0].title, 'RBA delivers surprise rate cut as inflation eases');
  assert.equal(rssItems[0].link, 'https://example.com.au/rba-cut');

  const atomItems = parseFeedXml(atom, { name: 'Guardian Australia' });
  assert.equal(atomItems.length, 1);
  assert.equal(atomItems[0].title, 'Matildas win historic thriller in Sydney');
  assert.equal(atomItems[0].link, 'https://example.com.au/matildas');
});

test('filters strictly to 24h window and Australian news', () => {
  const nowMs = Date.UTC(2026, 11, 12, 1, 0, 0);
  const items = [
    {
      title: 'RBA cuts rates as Australian inflation cools',
      summary: 'Sydney and Melbourne households celebrate relief.',
      publishedAt: new Date(nowMs - 2 * 3600000).toISOString(),
      publishedMs: nowMs - 2 * 3600000,
      source: 'ABC',
      strictAusFeed: true
    },
    {
      title: 'Old Canberra story from 3 days ago',
      summary: 'Should be filtered out.',
      publishedAt: new Date(nowMs - 72 * 3600000).toISOString(),
      publishedMs: nowMs - 72 * 3600000,
      source: 'ABC',
      strictAusFeed: true
    },
    {
      title: 'White House and Congress clash over Wall Street bill',
      summary: 'US domestic lawmakers debate federal spending.',
      publishedAt: new Date(nowMs - 1 * 3600000).toISOString(),
      publishedMs: nowMs - 1 * 3600000,
      source: 'ABC',
      strictAusFeed: true
    }
  ];

  assert.equal(isAustralianArticle(items[0]), true);
  assert.equal(isAustralianArticle(items[2]), false);

  const res = analyzeAustralianNews(items, { nowMs, windowHours: 24, feedStatus: [{ name: 'ABC', ok: true, count: 3 }] });
  assert.equal(res.articleCount, 1);
  assert.ok(res.score >= 8, `expected high score for rate cut + cooling inflation, got ${res.score}`);
});

test('maps extreme crisis to 1 and booming news to 10', () => {
  const nowMs = Date.UTC(2026, 11, 12, 1, 0, 0);
  const mk = (title, idx) => ({
    title,
    summary: 'Australia update',
    publishedAt: new Date(nowMs - idx * 600000).toISOString(),
    publishedMs: nowMs - idx * 600000,
    source: 'Test Feed',
    strictAusFeed: true
  });

  const bleak = analyzeAustralianNews([
    mk('Catastrophic bushfire emergency warning in NSW with mass evacuation', 1),
    mk('RBA rate hike sparks recession fears as ASX plunges', 2),
    mk('Canberra corruption scandal and major outage hit Australia', 3),
    mk('Cyclone warning and devastating flood chaos across Queensland', 4)
  ], { nowMs });
  assert.equal(bleak.score, 1);
  assert.equal(bleak.status, "C**t's F**ked!");

  const booming = analyzeAustralianNews([
    mk('RBA rate cut as inflation eases and budget surplus hits record', 1),
    mk('Australia wins Ashes clean sweep and Matildas triumph with gold medal', 2),
    mk('Australian jobs boom and wage growth surge as ASX hits record high', 3),
    mk('Landmark clean energy breakthrough and cost-of-living relief approved in Canberra', 4)
  ], { nowMs });
  assert.equal(booming.score, 10);
  assert.equal(booming.status, 'Fark Yeah!');
});

test('content negotiation serves text to curl, html to browsers, and honours ?format', async () => {
  assert.equal(resolveFormat('', '*/*', 'curl/8.7.1'), 'text');
  assert.equal(resolveFormat('', 'application/json', 'curl/8.7.1'), 'json');
  assert.equal(resolveFormat('', 'text/html,application/xhtml+xml', 'Mozilla/5.0'), 'html');
  assert.equal(resolveFormat('short', 'text/html', 'Mozilla/5.0'), 'short');
  assert.equal(resolveFormat('number', '*/*', 'curl/8.7.1'), 'number');
  assert.equal(resolveFormat('svg', '*/*', 'curl/8.7.1'), 'svg');

  const nowMs = Date.UTC(2026, 11, 12, 1, 0, 0);
  const handler = createStatusHandler({
    now: () => nowMs,
    fetchAll: async () => ({
      items: [{
        title: 'Australia jobs growth steady in Melbourne and Perth',
        summary: 'ABS figures show resilient Australian economy.',
        link: 'https://example.com.au/jobs',
        publishedAt: new Date(nowMs - 3600000).toISOString(),
        publishedMs: nowMs - 3600000,
        source: 'ABC',
        strictAusFeed: true
      }],
      feedStatus: [{ name: 'ABC', url: 'https://example.com.au/rss', ok: true, count: 1, error: null }]
    })
  });

  for (const fmt of ['text', 'short', 'number', 'json', 'md', 'svg', 'html']) {
    const headers = new Map();
    let code = 0;
    let body = '';
    const res = {
      setHeader(k, v) { headers.set(k.toLowerCase(), v); },
      status(c) { code = c; return this; },
      end(b = '') { body = String(b); return this; }
    };
    await handler({ method: 'GET', url: `/api/status?format=${fmt}`, headers: { host: 'aus-status.vercel.app' } }, res);
    assert.equal(code, 200);
    assert.ok(body.length > 0);
    if (fmt === 'json') assert.equal(typeof JSON.parse(body).score, 'number');
    if (fmt === 'number') assert.match(body.trim(), /^([1-9]|10)$/);
    if (fmt === 'svg') assert.ok(body.startsWith('<svg'));
    if (fmt === 'html') assert.ok(body.includes('<!doctype html>'));
  }

  const formatted = formatResponse(analyzeAustralianNews([], { nowMs }), 'short');
  assert.equal(formatted.body, "5/10 She'll Be Right\n");
});

test('excludeSports removes sports articles and recalculates score cleanly', async () => {
  const nowMs = Date.UTC(2026, 11, 12, 1, 0, 0);
  const items = [
    {
      title: 'Australia wins Ashes clean sweep and Matildas triumph with gold medal',
      summary: 'Historic win in Sydney.',
      link: 'https://example.com.au/sport/ashes-win',
      publishedAt: new Date(nowMs - 1 * 3600000).toISOString(),
      publishedMs: nowMs - 1 * 3600000,
      source: 'ABC',
      strictAusFeed: true
    },
    {
      title: 'Australian teen makes history with figure skating gold',
      summary: 'Breakthrough performance.',
      link: 'https://example.com.au/news/skating-gold',
      publishedAt: new Date(nowMs - 2 * 3600000).toISOString(),
      publishedMs: nowMs - 2 * 3600000,
      source: 'ABC',
      strictAusFeed: true
    },
    {
      title: 'NAB customer loses $110,000 amid Australia cyberattack crisis',
      summary: 'Major data breach and scam fears across Australia.',
      link: 'https://example.com.au/business/cyber-crisis',
      publishedAt: new Date(nowMs - 1 * 3600000).toISOString(),
      publishedMs: nowMs - 1 * 3600000,
      source: '7NEWS',
      strictAusFeed: true
    },
    {
      title: 'Urgent heatwave warning for multiple Australian states as temperatures soar',
      summary: 'Extreme heat across NSW and Victoria.',
      link: 'https://example.com.au/weather/heatwave',
      publishedAt: new Date(nowMs - 1 * 3600000).toISOString(),
      publishedMs: nowMs - 1 * 3600000,
      source: '7NEWS',
      strictAusFeed: true
    }
  ];

  assert.equal(isSportsArticle(items[0]), true);
  assert.equal(isSportsArticle(items[1]), true);
  assert.equal(isSportsArticle(items[2]), false);
  assert.equal(excludeSportsArticles(items).length, 2);

  const withSports = analyzeAustralianNews(items, { nowMs, excludeSports: false });
  const withoutSports = analyzeAustralianNews(items, { nowMs, excludeSports: true });

  assert.equal(withSports.sportsIncluded, true);
  assert.equal(withoutSports.sportsIncluded, false);
  assert.equal(withSports.articleCount, 4);
  assert.equal(withoutSports.articleCount, 2);
  assert.equal(withoutSports.categories.sports, undefined);
  assert.equal(withoutSports.drivers.positive.length, 0);
  assert.ok(
    withoutSports.rawScore < withSports.rawScore,
    `expected score without positive sports (${withoutSports.rawScore}) < with sports (${withSports.rawScore})`
  );

  // Verify cookie and query parameter handling in HTTP handler
  const handler = createStatusHandler({
    now: () => nowMs,
    fetchAll: async () => ({ items, feedStatus: [{ name: 'ABC', ok: true, count: 4 }] })
  });

  const runReq = async (url, headers = {}) => {
    const outHeaders = new Map();
    let body = '';
    const res = {
      setHeader(k, v) { outHeaders.set(k.toLowerCase(), v); },
      status() { return this; },
      end(b = '') { body = String(b); return this; }
    };
    await handler({ method: 'GET', url, headers: { host: 'aus-status.vercel.app', ...headers } }, res);
    return { headers: outHeaders, body };
  };

  // Cookie disables sports and marks Cache-Control private
  const cookieRes = await runReq('/api/status?format=json', { cookie: 'aus_sports=0' });
  const cookieJson = JSON.parse(cookieRes.body);
  assert.equal(cookieJson.sportsIncluded, false);
  assert.equal(cookieJson.articleCount, 2);
  assert.equal(cookieRes.headers.get('x-aus-sports'), 'excluded');
  assert.equal(cookieRes.headers.get('cache-control'), 'private, no-store');

  // Explicit ?sports=0 disables sports and stays publicly cacheable by URL
  const paramRes = await runReq('/api/status?format=json&sports=0');
  const paramJson = JSON.parse(paramRes.body);
  assert.equal(paramJson.sportsIncluded, false);
  assert.equal(paramRes.headers.get('x-aus-sports'), 'excluded');
  assert.match(paramRes.headers.get('cache-control'), /public/);

  // Explicit ?sports=1 overrides cookie
  const overrideRes = await runReq('/api/status?format=json&sports=1', { cookie: 'aus_sports=0' });
  const overrideJson = JSON.parse(overrideRes.body);
  assert.equal(overrideJson.sportsIncluded, true);
  assert.equal(overrideJson.articleCount, 4);

  // Main HTML renders Parallax Stack, Status Trend, collapsed API drawer, and honours sports filter
  const htmlOn = await runReq('/api/status?format=html');
  assert.match(htmlOn.headers.get('content-type') || '', /text\/html/);
  assert.ok(htmlOn.body.includes('id="sec-trend"'));
  assert.ok(htmlOn.body.includes('id="sec-cats"'));
  assert.ok(htmlOn.body.includes('id="sec-pos"'));
  assert.ok(htmlOn.body.includes('id="sec-neg"'));
  assert.ok(htmlOn.body.includes('id="sec-scale"'));
  assert.ok(htmlOn.body.includes('class="api-drawer is-collapsed" id="sec-api"'));
  assert.ok(htmlOn.body.includes('id="apiHead" aria-expanded="false"'));
  assert.ok(htmlOn.body.includes('/history.json'));
  assert.ok(htmlOn.body.includes('in the books. Hang tight, 30D, 12W and 1Y fill themselves in as the weeks tick over.'));

  const htmlOff = await runReq('/api/status?format=html&sports=0');
  assert.ok(htmlOff.body.includes('data-sports="off"'));
  assert.ok(htmlOff.body.includes('No sports'));
});

test('history rollups compute 7D, 30D, 12W, 1Y, early state, sparkline, snapshot, and /history.json', async () => {
  const nowMs = Date.UTC(2026, 11, 12, 1, 0, 0);

  // Day 1 early state
  const day1 = buildDailyRecord(
    { score: 4, rawScore: 4.2, articleCount: 52 },
    { score: 3, rawScore: 3.1, articleCount: 40 },
    nowMs
  );
  const doc1 = upsertDailyRecord(null, day1);
  const trend1All = buildTrendPayload(doc1, { sportsIncluded: true, nowMs });
  const trend1NoSports = buildTrendPayload(doc1, { sportsIncluded: false, nowMs });

  assert.equal(trend1All.daysLogged, 1);
  assert.equal(trend1All.ranges['7d'].earlyState, true);
  assert.equal(trend1All.ranges['7d'].pendingSlots.length, 6);
  assert.equal(trend1All.unlocked['30d'], false);
  assert.equal(trend1All.ranges['7d'].items[0].score, 4);
  assert.equal(trend1NoSports.ranges['7d'].items[0].score, 3);
  assert.match(renderAsciiSparkline(trend1All), /Day 1 logged/);

  // 45 days of history unlocks 7D, 30D, 12W (6+ weeks), and 1Y (2+ months)
  let doc45 = null;
  for (let i = 44; i >= 0; i--) {
    const ms = nowMs - i * 86400000;
    const raw = 3 + ((45 - i) % 5);
    doc45 = upsertDailyRecord(
      doc45,
      buildDailyRecord(
        { score: Math.round(raw), rawScore: raw, articleCount: 50 },
        { score: Math.max(1, Math.round(raw - 1)), rawScore: Math.max(1, raw - 1), articleCount: 38 },
        ms
      )
    );
  }
  const trend45 = buildTrendPayload(doc45, { sportsIncluded: true, nowMs });
  assert.equal(trend45.daysLogged, 45);
  assert.equal(trend45.ranges['7d'].earlyState, false);
  assert.equal(trend45.ranges['7d'].items.length, 7);
  assert.equal(trend45.ranges['30d'].items.length, 30);
  assert.equal(trend45.unlocked['30d'], true);
  assert.equal(trend45.unlocked['12w'], true);
  assert.equal(trend45.unlocked['1y'], true);
  assert.ok(trend45.ranges['12w'].items.length >= 6);
  assert.ok(trend45.ranges['1y'].items.length >= 2);
  assert.match(renderAsciiSparkline(trend45), /^TREND \(7D\): [▁▂▃▄▅▆▇█]{7}/);

  // Snapshot + History handlers with in-memory store
  let stored = null;
  const mockItems = [{
    title: 'Australia jobs growth steady in Melbourne and Perth',
    summary: 'ABS figures show resilient Australian economy.',
    link: 'https://example.com.au/jobs',
    publishedAt: new Date(nowMs - 3600000).toISOString(),
    publishedMs: nowMs - 3600000,
    source: 'ABC',
    strictAusFeed: true
  }];
  const snapHandler = createSnapshotHandler({
    now: () => nowMs,
    fetchAll: async () => ({ items: mockItems, feedStatus: [{ name: 'ABC', ok: true, count: 1 }] }),
    readHistory: async () => stored || { version: 1, updatedAt: null, days: [] },
    writeHistory: async (doc) => { stored = doc; return true; }
  });
  let snapBody = '';
  await snapHandler(
    { method: 'GET', url: '/api/snapshot', headers: { 'x-vercel-cron': '1' } },
    { setHeader() {}, status() { return this; }, end(b = '') { snapBody = String(b); return this; } }
  );
  const snapJson = JSON.parse(snapBody);
  assert.equal(snapJson.ok, true);
  assert.equal(snapJson.saved, true);
  assert.equal(snapJson.daysLogged, 1);

  const histHandler = createHistoryHandler({
    now: () => nowMs,
    readHistory: async () => stored,
    writeHistory: async () => true
  });
  const histHeaders = new Map();
  let histBody = '';
  await histHandler(
    { method: 'GET', url: '/history.json', headers: { host: 'aus-status.vercel.app', cookie: 'aus_sports=0' } },
    { setHeader(k, v) { histHeaders.set(k.toLowerCase(), v); }, status() { return this; }, end(b = '') { histBody = String(b); return this; } }
  );
  const histJson = JSON.parse(histBody);
  assert.equal(histJson.sportsIncluded, false);
  assert.equal(histJson.daysLogged, 1);
  assert.equal(histHeaders.get('cache-control'), 'private, no-store');
});

test('security hardening sanitizes feed links, entities, headers, cookies, and snapshot throttling', async () => {
  // Reject non-http(s) links in feeds and formatters
  assert.equal(safeHttpUrl('javascript:alert(1)'), '');
  assert.equal(safeHttpUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(safeHttpUrl('https://www.abc.net.au/news/123'), 'https://www.abc.net.au/news/123');

  const maliciousAtom = `<?xml version="1.0"?>
  <feed xmlns="http://www.w3.org/2005/Atom">
    <entry>
      <title>Australia update &#99999999; &#x110000; test</title>
      <link rel="alternate" href="javascript:alert(1)" />
      <updated>2026-12-12T00:45:00Z</updated>
      <summary>Sydney news.</summary>
    </entry>
  </feed>`;
  const parsed = parseFeedXml(maliciousAtom, { name: 'Test' });
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].link, '');
  assert.equal(decodeEntities('&#99999999;&#x110000;ok'), 'ok');

  const nowMs = Date.UTC(2026, 11, 12, 1, 0, 0);
  const badLinkData = analyzeAustralianNews(
    [{
      title: 'Australia wins Ashes thriller',
      summary: 'Sydney celebration.',
      link: 'javascript:alert(1)',
      publishedAt: new Date(nowMs - 60000).toISOString(),
      publishedMs: nowMs - 60000,
      source: 'Test',
      strictAusFeed: true
    }],
    { nowMs }
  );
  const htmlOut = formatResponse(badLinkData, 'html', 'https://aus-status.vercel.app').body;
  assert.equal(htmlOut.includes('javascript:alert'), false);

  // Reject spoofed host/proto headers and prototype-polluting cookies
  const safeReq = resolveSafeRequestUrl({
    url: '/?format=html',
    headers: { 'x-forwarded-proto': 'javascript', 'x-forwarded-host': 'evil.com/path"onclick=1' }
  });
  assert.equal(safeReq.baseUrl, '');

  const cookies = parseCookies('__proto__=polluted; constructor=bad; aus_sports=0');
  assert.equal(Object.getPrototypeOf(cookies), null);
  assert.equal(cookies.aus_sports, '0');
  assert.equal(({}).polluted, undefined);

  // Verify security headers on HTML response
  const handler = createStatusHandler({
    now: () => nowMs,
    fetchAll: async () => ({ items: [], feedStatus: [] }),
    readHistory: async () => ({ version: 1, updatedAt: null, days: [] }),
    writeHistory: async () => false
  });
  const hdrs = new Map();
  await handler(
    { method: 'GET', url: '/?format=html', headers: { host: 'aus-status.vercel.app' } },
    { setHeader(k, v) { hdrs.set(k.toLowerCase(), v); }, status() { return this; }, end() { return this; } }
  );
  assert.equal(hdrs.get('x-content-type-options'), 'nosniff');
  assert.equal(hdrs.get('referrer-policy'), 'no-referrer');
  assert.equal(hdrs.get('x-frame-options'), 'DENY');
  assert.match(hdrs.get('content-security-policy') || '', /default-src 'none'/);

  // Spoofed x-vercel-cron must NOT bypass the 10-minute throttle without CRON_SECRET
  const recentDoc = upsertDailyRecord(
    null,
    buildDailyRecord({ score: 5, rawScore: 5, articleCount: 10 }, { score: 5, rawScore: 5, articleCount: 10 }, nowMs - 60_000)
  );
  const snapHandler = createSnapshotHandler({
    now: () => nowMs,
    fetchAll: async () => ({ items: [], feedStatus: [] }),
    readHistory: async () => recentDoc,
    writeHistory: async () => true
  });
  let throttledBody = '';
  await snapHandler(
    { method: 'GET', url: '/api/snapshot', headers: { 'x-vercel-cron': '1' } },
    { setHeader() {}, status() { return this; }, end(b = '') { throttledBody = String(b); return this; } }
  );
  const throttledJson = JSON.parse(throttledBody);
  assert.equal(throttledJson.saved, false);
  assert.equal(throttledJson.reason, 'recently_updated');

  // When CRON_SECRET is set, unauthorized callers receive 401 and authorized callers succeed
  const prevSecret = process.env.CRON_SECRET;
  process.env.CRON_SECRET = 'test-cron-secret-value';
  try {
    let statusCode = 0;
    await snapHandler(
      { method: 'GET', url: '/api/snapshot', headers: { authorization: 'Bearer wrong' } },
      { setHeader() {}, status(c) { statusCode = c; return this; }, end() { return this; } }
    );
    assert.equal(statusCode, 401);

    let okStatus = 0;
    let okBody = '';
    await snapHandler(
      { method: 'GET', url: '/api/snapshot', headers: { authorization: 'Bearer test-cron-secret-value' } },
      { setHeader() {}, status(c) { okStatus = c; return this; }, end(b = '') { okBody = String(b); return this; } }
    );
    assert.equal(okStatus, 200);
    assert.equal(JSON.parse(okBody).saved, true);
  } finally {
    if (prevSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevSecret;
  }
});
