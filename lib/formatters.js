import { AUS_SCALE, levelMeta } from './scale.js';
import { buildTrendPayload, renderAsciiSparkline } from './history.js';

const CLI_UA_RE = /\b(curl|wget|httpie|xh|fetch|python-requests|python-urllib|go-http-client|powershell|invoke-webrequest|libwww-perl|lynx|w3m)\b/i;

const AU_DATE_FMT = new Intl.DateTimeFormat('en-AU', {
  timeZone: 'Australia/Sydney',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short'
});

function formatAuTime(iso) {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return String(iso || '');
  return AU_DATE_FMT.format(new Date(ts));
}

export function resolveFormat(queryFormat, acceptHeader = '', userAgent = '') {
  const q = String(queryFormat || '').trim().toLowerCase();
  if (q === 'json') return 'json';
  if (q === 'text' || q === 'txt' || q === 'plain') return 'text';
  if (q === 'short' || q === 'one' || q === 'line') return 'short';
  if (q === 'number' || q === 'num' || q === 'score') return 'number';
  if (q === 'md' || q === 'markdown') return 'md';
  if (q === 'svg' || q === 'badge') return 'svg';
  if (q === 'html') return 'html';

  const accept = String(acceptHeader || '').toLowerCase();
  if (accept.includes('application/json')) return 'json';
  if (accept.includes('image/svg+xml')) return 'svg';
  if (accept.includes('text/markdown')) return 'md';
  if (accept.includes('text/plain')) return 'text';
  if (CLI_UA_RE.test(String(userAgent || ''))) return 'text';
  if (accept.includes('text/html')) return 'html';
  return 'json';
}

function asciiBar(score) {
  const filled = Math.max(0, Math.min(10, score));
  return '[' + '#'.repeat(filled) + '-'.repeat(10 - filled) + ']';
}

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return '';
  try {
    const u = new URL(cleaned);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.toString();
  } catch {
    return '';
  }
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export function renderShort(data) {
  return `${data.score}/10 ${data.status}\n`;
}

export function renderNumber(data) {
  return `${data.score}\n`;
}

export function renderText(data) {
  const updated = formatAuTime(data.generatedAt);
  const sportsNote = data.sportsIncluded === false ? ' | no sports' : '';
  const lines = [
    `AUSTRALIA STATUS: ${data.score}/10 - ${data.status}`,
    `${asciiBar(data.score)}  (score ${data.rawScore}/10 | last ${data.windowHours}h | ${data.articleCount} stories${sportsNote})`,
    data.blurb
  ];

  const spark = renderAsciiSparkline(data.trend);
  if (spark) {
    lines.push(spark);
  }
  lines.push('');

  const catParts = Object.values(data.categories)
    .filter((c) => c.count > 0)
    .map((c) => `${c.label}: ${c.score}/10 (${c.count})`);
  if (catParts.length) {
    lines.push('CATEGORIES: ' + catParts.join(' | '));
  }

  if (data.drivers.positive.length) {
    lines.push('');
    lines.push('GOOD NEWS:');
    for (const d of data.drivers.positive.slice(0, 5)) {
      lines.push(`  + [${d.source}] ${d.title}`);
    }
  }
  if (data.drivers.negative.length) {
    lines.push('');
    lines.push('ROUGH PATCHES:');
    for (const d of data.drivers.negative.slice(0, 5)) {
      lines.push(`  - [${d.source}] ${d.title}`);
    }
  }

  lines.push('');
  lines.push(`Updated: ${updated} | Formats: ?format=text|short|number|json|md|svg|html (&sports=0, /history.json)`);
  return lines.join('\n') + '\n';
}

export function renderMarkdown(data) {
  const updated = formatAuTime(data.generatedAt);
  const sportsNote = data.sportsIncluded === false ? ', sports excluded' : '';
  const lines = [
    `# Australia Status: ${data.score}/10 - ${data.status}`,
    '',
    `> ${data.blurb}`,
    '',
    `- **Score:** ${data.score}/10 (raw ${data.rawScore})`,
    `- **Window:** Last ${data.windowHours} hours (${data.articleCount} stories${sportsNote})`,
    `- **Updated:** ${updated}`,
    ''
  ];

  const spark = renderAsciiSparkline(data.trend);
  if (spark) {
    lines.push(`- **${spark.replace(/^TREND/, 'Trend')}**`, '');
  }

  const cats = Object.values(data.categories).filter((c) => c.count > 0);
  if (cats.length) {
    lines.push('## Categories', '', '| Category | Score | Stories |', '| :--- | :---: | ---: |');
    for (const c of cats) {
      lines.push(`| ${c.label} | ${c.score}/10 | ${c.count} |`);
    }
    lines.push('');
  }

  if (data.drivers.positive.length) {
    lines.push('## Bright Spots', '');
    for (const d of data.drivers.positive.slice(0, 5)) {
      const href = safeHttpUrl(d.link) || '#';
      lines.push(`- **${d.source}:** [${d.title}](${href})`);
    }
    lines.push('');
  }

  if (data.drivers.negative.length) {
    lines.push('## Rough Patches', '');
    for (const d of data.drivers.negative.slice(0, 5)) {
      const href = safeHttpUrl(d.link) || '#';
      lines.push(`- **${d.source}:** [${d.title}](${href})`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function renderSvgBadge(data) {
  const label = 'Australia';
  const value = `${data.score}/10 ${data.status}`;
  const labelW = 70;
  const valueW = Math.max(96, Math.round(value.length * 6.8 + 18));
  const totalW = labelW + valueW;
  const color = data.color || '#eab308';
  const ink = data.ink || '#0b1120';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="24" role="img" aria-label="${escapeXml(label)}: ${escapeXml(value)}">
  <title>${escapeXml(label)}: ${escapeXml(value)}</title>
  <clipPath id="r"><rect width="${totalW}" height="24" rx="4" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${labelW}" height="24" fill="#1e293b"/>
    <rect x="${labelW}" width="${valueW}" height="24" fill="${escapeXml(color)}"/>
  </g>
  <g text-anchor="middle" font-family="ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif" font-size="12" font-weight="700">
    <text x="${labelW / 2}" y="16" fill="#ffffff">${escapeXml(label)}</text>
    <text x="${labelW + valueW / 2}" y="16" fill="${escapeXml(ink)}">${escapeXml(value)}</text>
  </g>
</svg>`;
}

export function renderHtml(data, baseUrl = '') {
  const origin = baseUrl || 'https://aus-status.vercel.app';
  const updated = formatAuTime(data.generatedAt);
  const sportsOn = data.sportsIncluded !== false;
  const sq = sportsOn ? '' : '?sports=0';
  const sa = sportsOn ? '' : '&sports=0';

  const trend =
    data.trend ||
    buildTrendPayload(
      { version: 1, updatedAt: data.generatedAt, days: [] },
      {
        sportsIncluded: sportsOn,
        todayRecord: {
          date: new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(
            new Date(Date.parse(data.generatedAt) || Date.now())
          ),
          updatedAt: data.generatedAt,
          all: { score: data.score, rawScore: data.rawScore, articleCount: data.articleCount },
          noSports: { score: data.score, rawScore: data.rawScore, articleCount: data.articleCount }
        }
      }
    );

  const cats = Object.values(data.categories);
  const scoredCats = cats.filter((c) => c.score !== null && c.score !== undefined);
  const catScores = scoredCats.map((c) => c.score);
  const catSummary = catScores.length
    ? `${Math.min(...catScores)}–${Math.max(...catScores)}/10`
    : `${cats.length} cats`;

  const posList = (data.drivers?.positive || []).slice(0, 5);
  const negList = (data.drivers?.negative || []).slice(0, 5);

  const catsHtml = cats
    .map((c) => {
      const hasScore = c.score !== null && c.score !== undefined;
      const catColor = hasScore ? levelMeta(c.score).color : '#475569';
      const pct = hasScore ? c.score * 10 : 0;
      const val = hasScore ? `${c.score}/10` : 'No stories';
      return `<div class="cat-card">
        <div class="cat-head"><span>${escapeXml(c.label)}</span><strong style="color:${escapeXml(catColor)}">${escapeXml(val)}</strong></div>
        <div class="bar"><div class="bar-fill" style="width:${pct}%;background:${escapeXml(catColor)}"></div></div>
        <div class="cat-meta">${c.count} ${c.count === 1 ? 'story' : 'stories'}</div>
      </div>`;
    })
    .join('');

  const scaleHtml = [...AUS_SCALE]
    .reverse()
    .map((s) => {
      const isCurrent = s.level === data.score;
      return `<li class="${isCurrent ? 'active' : ''}"${isCurrent ? ' aria-current="true"' : ''}>
      <span class="lvl" style="background:${escapeXml(s.color)};color:${escapeXml(s.ink)}">${s.level}</span>
      <span class="lbl">${escapeXml(s.status)}</span>
    </li>`;
    })
    .join('');

  const renderDriverList = (list, emptyText) => {
    if (!list.length) return `<p class="muted">${escapeXml(emptyText)}</p>`;
    return `<ul class="story-list">${list
      .map(
        (d) =>
          `<li><a href="${escapeXml(safeHttpUrl(d.link) || '#')}" target="_blank" rel="noopener noreferrer"><span class="story-title">${escapeXml(d.title)}</span><span class="src">${escapeXml(d.source)} ↗</span></a></li>`
      )
      .join('')}</ul>`;
  };

  const mainCurl = sportsOn ? `curl ${origin}` : `curl "${origin}/?sports=0"`;
  const r7 = trend.ranges['7d'];
  const initialTrendSummary = r7.earlyState
    ? `Day ${trend.daysLogged} of 7`
    : r7.avg !== null
      ? `7D Avg ${Number(r7.avg).toFixed(1)}${r7.delta !== null ? (r7.delta >= 0 ? ' ▲' : ' ▼') + Math.abs(r7.delta).toFixed(1) : ''}`
      : '7D';

  const scaleJson = safeJsonForScript(AUS_SCALE);
  const trendJson = safeJsonForScript(trend);
  const chevronSvg = `<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`;

  return `<!doctype html>
<html lang="en" data-sports="${sportsOn ? 'on' : 'off'}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>Australia Status: ${data.score}/10 - ${escapeXml(data.status)}</title>
  <script>
    (function () {
      try {
        var hasNoSportsCookie = /(?:^|;\\s*)aus_sports=0(?:;|$)/.test(document.cookie);
        var url = new URL(window.location.href);
        var explicit = url.searchParams.has('sports') || url.searchParams.has('exclude');
        if (hasNoSportsCookie && !explicit && document.documentElement.getAttribute('data-sports') === 'on') {
          url.searchParams.set('sports', '0');
          window.location.replace(url.toString());
        }
      } catch (e) {}
    })();
  </script>
  <style>
    :root {
      --bg:#0b1120;
      --card:#111a2e;
      --card-recede:#0e1628;
      --sub:#0d1527;
      --border:#1f2e4d;
      --ink:#f1f5f9;
      --muted:#94a3b8;
      --accent:${escapeXml(data.color)};
      --accent-ink:${escapeXml(data.ink || '#0b1120')};
      --topbar-h:50px;
      --stack-base:58px;
      --step:38px;
      --end-pad:16px;
    }
    @media (max-height: 740px) {
      :root { --step:33px; }
    }
    * { box-sizing:border-box; }
    html { scroll-behavior:smooth; background:var(--bg); }
    body {
      margin:0;
      font-family:ui-sans-serif,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;
      background:var(--bg);
      color:var(--ink);
      line-height:1.45;
      -webkit-text-size-adjust:100%;
      overflow-x:clip;
    }

    /* Slim pinned top bar that morphs in once Hero scrolls past */
    .pinned-bar {
      position:fixed;
      top:0;
      left:0;
      right:0;
      z-index:100;
      background:rgba(11, 17, 32, 0.9);
      backdrop-filter:blur(12px);
      -webkit-backdrop-filter:blur(12px);
      border-bottom:1px solid var(--border);
      transform:translateY(-110%);
      opacity:0;
      pointer-events:none;
      transition:transform .24s cubic-bezier(.2,.8,.2,1), opacity .2s ease;
    }
    .pinned-bar.visible {
      transform:translateY(0);
      opacity:1;
      pointer-events:auto;
    }
    .pinned-inner {
      max-width:680px;
      margin:0 auto;
      height:var(--topbar-h);
      padding:0 12px;
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:8px;
    }
    .pinned-score {
      display:inline-flex;
      align-items:center;
      gap:8px;
      min-height:44px;
      padding:0 4px 0 0;
      border:0;
      background:transparent;
      color:var(--ink);
      font-family:inherit;
      cursor:pointer;
      min-width:0;
      text-align:left;
    }
    .pinned-badge {
      min-width:26px;
      height:26px;
      padding:0 6px;
      border-radius:7px;
      background:var(--accent);
      color:var(--accent-ink);
      font-size:12.5px;
      font-weight:900;
      display:inline-grid;
      place-items:center;
      flex-shrink:0;
      font-variant-numeric:tabular-nums;
    }
    .pinned-title {
      font-size:14px;
      font-weight:800;
      white-space:nowrap;
      overflow:hidden;
      text-overflow:ellipsis;
    }
    .pinned-right { display:flex; align-items:center; gap:6px; flex-shrink:0; }
    .deck-dots { display:flex; align-items:center; gap:5px; }
    .deck-dot {
      width:6px; height:6px; border-radius:99px; background:#263759;
      border:0; padding:0; cursor:pointer;
      transition:width .2s ease, background .2s ease;
    }
    .deck-dot.active { width:16px; background:var(--accent); }

    main {
      max-width:680px;
      margin:0 auto;
      padding:14px 12px var(--end-pad);
      display:flex;
      flex-direction:column;
      gap:12px;
    }
    main > * { min-width:0; }

    /* Hero card */
    .hero {
      background:var(--card);
      border:1px solid var(--border);
      border-top:4px solid var(--accent);
      border-radius:14px;
      padding:16px;
      position:relative;
      transition:transform .15s linear, opacity .15s linear;
      will-change:transform, opacity;
    }
    .hero-top { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:28px; }
    .kicker { font-size:11.5px; letter-spacing:.09em; text-transform:uppercase; color:var(--muted); font-weight:700; min-width:0; }
    .prefs-btn {
      display:inline-flex; align-items:center; justify-content:center; gap:6px;
      min-width:44px; min-height:44px; margin:-10px -10px -10px 0; padding:0 10px;
      border:1px solid transparent; border-radius:8px; background:transparent;
      color:var(--muted); font-family:inherit; font-size:12px; font-weight:600;
      cursor:pointer; flex-shrink:0;
    }
    .prefs-btn:hover, .prefs-btn[aria-expanded="true"] { color:var(--ink); background:#172542; border-color:var(--border); }
    .pill {
      font-size:11px; padding:2px 8px; border-radius:99px;
      background:#1e293b; color:#e2e8f0; border:1px solid #334155;
      letter-spacing:0; text-transform:none; font-weight:600; white-space:nowrap;
    }
    .prefs-panel { margin-top:10px; padding:12px 14px; border-radius:10px; background:var(--sub); border:1px solid var(--border); }
    .prefs-panel[hidden] { display:none; }
    .pref-row { display:flex; align-items:center; justify-content:space-between; gap:12px; }
    .pref-label { font-size:14px; font-weight:700; color:var(--ink); display:block; }
    .pref-desc { font-size:12px; color:var(--muted); display:block; margin-top:2px; }
    .switch { position:relative; display:inline-flex; align-items:center; min-width:48px; min-height:44px; justify-content:flex-end; cursor:pointer; flex-shrink:0; }
    .switch input { position:absolute; opacity:0; width:1px; height:1px; }
    .track { width:44px; height:24px; border-radius:99px; background:#334155; border:1px solid #475569; position:relative; transition:background .15s, border-color .15s; }
    .track::after { content:''; position:absolute; top:2px; left:2px; width:18px; height:18px; border-radius:50%; background:#f8fafc; transition:transform .15s; }
    .switch input:checked + .track { background:#22c55e; border-color:#22c55e; }
    .switch input:checked + .track::after { transform:translateX(20px); background:#0b1120; }
    .switch input:focus-visible + .track { outline:2px solid var(--accent); outline-offset:2px; }
    .pref-foot { font-size:11.5px; color:var(--muted); margin:8px 0 0; }
    .score-row { display:flex; align-items:baseline; gap:6px 12px; flex-wrap:wrap; margin:8px 0 6px; font-weight:900; }
    .score-num { font-size:clamp(36px,9.5vw,52px); font-weight:900; color:var(--accent); line-height:1; font-variant-numeric:tabular-nums; }
    .status-text { font-size:clamp(24px,6.5vw,38px); font-weight:900; line-height:1.1; }
    .blurb { margin:4px 0 0; font-size:15px; color:#e2e8f0; }
    .meter { display:grid; grid-template-columns:repeat(10,minmax(0,1fr)); gap:4px; margin:12px 0 9px; }
    .seg { height:10px; border-radius:3px; background:#1e293b; }
    .seg.on { background:var(--accent); }
    .meta { font-size:12.5px; color:var(--muted); line-height:1.45; }

    /* ==================== PARALLAX COLLAPSING DECK ==================== */
    .deck { display:flex; flex-direction:column; gap:14px; position:relative; }
    .deck-slot {
      position:sticky;
      top:calc(var(--stack-base) + var(--i) * var(--step));
      z-index:calc(10 + var(--i));
      min-width:0;
      margin-bottom:4px;
    }
    .deck-end-slot {
      position:relative;
      z-index:20;
      display:flex;
      flex-direction:column;
      gap:12px;
      min-width:0;
      background:var(--bg);
      border-radius:14px 14px 0 0;
      box-shadow:0 200px 0 0 var(--bg);
    }
    .deck-card {
      --p: 0;
      --depth: 0;
      background:var(--card);
      border:1px solid var(--border);
      border-radius:14px;
      overflow:hidden;
      transform-origin:top center;
      transform:
        translate3d(0, calc(var(--p) * -3px), 0)
        scale(calc(1 - var(--p) * 0.032 - var(--depth) * 0.018));
      box-shadow:0 10px 28px rgba(3, 7, 18, 0.45);
      transition:border-color .2s ease, background-color .2s ease;
      will-change:transform;
    }
    .deck-card.pos-accent { border-top:3px solid #22c55e; }
    .deck-card.neg-accent { border-top:3px solid #ef4444; }
    .deck-slot.is-covered .deck-card {
      background:var(--card-recede);
      border-color:#26395e;
      box-shadow:0 4px 16px rgba(3, 7, 18, 0.55);
    }
    .deck-slot.is-active .deck-card,
    .deck-end-slot.is-active .scale-card {
      border-color:#2c4370;
      box-shadow:0 -10px 30px rgba(3, 7, 18, 0.72), 0 12px 26px rgba(3, 7, 18, 0.45);
    }
    .deck-slot .deck-card.pos-accent { border-top-color:#22c55e; }
    .deck-slot .deck-card.neg-accent { border-top-color:#ef4444; }

    .api-drawer {
      background:var(--card);
      border:1px solid var(--border);
      border-radius:14px;
      overflow:hidden;
      box-shadow:0 6px 20px rgba(3, 7, 18, 0.35);
      transition:border-color .2s ease;
    }
    .api-drawer:not(.is-collapsed) { border-color:#2c4370; }

    .deck-head {
      width:100%;
      min-height:44px;
      padding:8px 14px;
      border:0;
      background:transparent;
      color:var(--ink);
      font-family:inherit;
      display:flex;
      align-items:center;
      justify-content:space-between;
      gap:8px;
      cursor:pointer;
      text-align:left;
      position:relative;
      z-index:2;
    }
    .deck-head-left { display:flex; align-items:center; gap:7px; min-width:0; }
    .deck-head h2 {
      margin:0;
      font-size:12px;
      text-transform:uppercase;
      letter-spacing:.05em;
      color:var(--muted);
      font-weight:800;
      white-space:nowrap;
      overflow:hidden;
      text-overflow:ellipsis;
    }
    .deck-slot.is-active .deck-head h2,
    .deck-end-slot.is-active .scale-card .deck-head h2,
    .api-drawer:not(.is-collapsed) .deck-head h2 { color:#cbd5e1; }
    .deck-head-right { display:flex; align-items:center; gap:7px; flex-shrink:0; }
    .deck-summary {
      font-size:11.5px; font-weight:700; color:#cbd5e1; background:#0d1629;
      border:1px solid var(--border); border-radius:99px; padding:2px 8px;
      font-variant-numeric:tabular-nums; white-space:nowrap;
    }
    .deck-summary .dot {
      display:inline-block; width:7px; height:7px; border-radius:50%;
      margin-right:5px; vertical-align:middle;
    }
    .chev { color:var(--muted); transition:transform .24s cubic-bezier(.2,.8,.2,1); flex-shrink:0; }
    .is-collapsed > .deck-card .chev,
    .api-drawer.is-collapsed .chev,
    .deck-slot.is-covered .chev { transform:rotate(-90deg); }

    .deck-body-wrap { display:grid; grid-template-rows:1fr; transition:grid-template-rows .28s cubic-bezier(.25,.8,.25,1); }
    .is-collapsed > .deck-card .deck-body-wrap,
    .api-drawer.is-collapsed .deck-body-wrap { grid-template-rows:0fr; }
    .deck-body-inner { overflow:hidden; min-height:0; }
    .deck-body {
      padding:0 14px 14px;
      opacity:calc(1 - var(--p) * 1.15);
      transform:translate3d(0, calc(var(--p) * -12px), 0);
      will-change:opacity, transform;
    }
    .is-collapsed > .deck-card .deck-body,
    .api-drawer.is-collapsed .deck-body { opacity:0; }

    .end-foot {
      display:flex; align-items:center; justify-content:space-between; gap:8px;
      padding:2px 4px 4px; font-size:11.5px; color:#64748b;
    }
    .top-link {
      display:inline-flex; align-items:center; gap:4px; min-height:36px; padding:0 10px;
      border-radius:99px; border:1px solid var(--border); background:var(--sub);
      color:#cbd5e1; font-family:inherit; font-size:11.5px; font-weight:700; cursor:pointer;
    }
    .top-link:hover { border-color:var(--accent); }

    /* ==================== TREND CARD COMPONENTS ==================== */
    .tf-tabs {
      display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:4px;
      background:var(--sub); border:1px solid var(--border); border-radius:10px;
      padding:3px; margin-bottom:10px;
    }
    .tf-tab {
      min-height:44px; border:1px solid transparent; border-radius:7px;
      background:transparent; color:var(--muted); font-family:inherit;
      font-size:13px; font-weight:700; font-variant-numeric:tabular-nums;
      cursor:pointer; padding:0 4px;
    }
    .tf-tab.active { background:#1c2b4a; border-color:#365082; color:var(--ink); }
    .tf-tab[aria-disabled="true"] { color:#64748b; opacity:.65; cursor:not-allowed; }

    .readout {
      display:flex; align-items:center; justify-content:space-between; gap:8px;
      background:var(--sub); border:1px solid var(--border); border-radius:10px;
      padding:9px 11px; margin-bottom:10px;
    }
    .readout-left { display:flex; align-items:center; gap:9px; min-width:0; }
    .lvl {
      width:26px; height:26px; border-radius:7px;
      display:inline-grid; place-items:center; font-weight:900; font-size:13px;
      flex-shrink:0; font-variant-numeric:tabular-nums;
    }
    .readout-title { font-size:13.5px; font-weight:800; color:var(--ink); line-height:1.2; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .readout-sub { font-size:11.5px; color:var(--muted); font-variant-numeric:tabular-nums; margin-top:1px; }
    .readout-right { text-align:right; flex-shrink:0; }
    .readout-date { font-size:12px; font-weight:700; color:#e2e8f0; font-variant-numeric:tabular-nums; }
    .readout-hint { font-size:11px; color:var(--muted); margin-top:1px; }

    .bars-wrap {
      background:var(--sub); border:1px solid var(--border); border-radius:10px;
      padding:12px 10px 8px; margin-bottom:10px; position:relative;
    }
    .chart-grid-area {
      position:relative; height:122px; display:grid;
      grid-template-columns:22px minmax(0,1fr); gap:6px; align-items:stretch;
    }
    .y-axis {
      display:flex; flex-direction:column; justify-content:space-between;
      font-size:10.5px; color:var(--muted); font-variant-numeric:tabular-nums;
      text-align:right; padding:2px 0;
    }
    .bars-plot {
      position:relative; display:grid; grid-template-columns:repeat(7,minmax(0,1fr));
      gap:4px; align-items:end; height:100%;
    }
    .guide-line { position:absolute; left:0; right:0; border-top:1px dashed #243454; pointer-events:none; }
    .guide-line.mid { border-top:1px dashed #3b5078; }
    .bar-col {
      position:relative; height:100%; display:flex; flex-direction:column;
      justify-content:flex-end; align-items:center; z-index:1;
      border:0; background:transparent; padding:0; cursor:pointer;
    }
    .bar-col:disabled { cursor:default; }
    .bar-track {
      width:18px; height:100%; background:#152038; border-radius:6px;
      display:flex; align-items:flex-end; position:relative; overflow:hidden;
    }
    .bar-col.selected .bar-track { outline:2px solid #f1f5f9; outline-offset:2px; background:#1b2a47; }
    .bar-track.pending { background:transparent; border:1.5px dashed #2b3d61; }
    .bar-fill-v { width:100%; border-radius:5px; transition:height .25s ease; }
    .x-axis-7d { display:grid; grid-template-columns:22px minmax(0,1fr); gap:6px; margin-top:6px; }
    .x-labels-7d {
      display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:4px;
      text-align:center; font-size:11px; color:var(--muted); font-variant-numeric:tabular-nums;
    }
    .x-labels-7d .sel { color:var(--ink); font-weight:800; }
    .x-labels-7d .dim { color:#64748b; }

    .svg-wrap {
      background:var(--sub); border:1px solid var(--border); border-radius:10px;
      padding:10px 10px 8px; margin-bottom:10px;
      touch-action:pan-y; user-select:none; -webkit-user-select:none;
    }
    .svg-wrap svg { display:block; width:100%; height:auto; cursor:crosshair; }
    .svg-x {
      display:flex; justify-content:space-between; padding-left:26px;
      margin-top:4px; font-size:11px; color:var(--muted); font-variant-numeric:tabular-nums;
    }

    .stats-row { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; }
    .stat-box { background:var(--sub); border:1px solid var(--border); border-radius:8px; padding:7px 8px; min-width:0; }
    .stat-k { font-size:10.5px; text-transform:uppercase; letter-spacing:.06em; color:var(--muted); font-weight:700; }
    .stat-v { font-size:14.5px; font-weight:800; color:var(--ink); font-variant-numeric:tabular-nums; margin-top:2px; display:flex; align-items:baseline; gap:4px; }
    .stat-s { font-size:11px; color:var(--muted); margin-top:1px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .delta-down { color:#fb923c; font-size:11.5px; font-weight:700; }
    .delta-up { color:#4ade80; font-size:11.5px; font-weight:700; }

    .early-note {
      background:#0f1c34; border:1px solid #28406b; border-radius:8px;
      padding:9px 11px; font-size:12px; color:#cbd5e1; line-height:1.45;
      display:flex; align-items:flex-start; gap:8px;
    }
    .early-dot { width:8px; height:8px; border-radius:50%; background:#38bdf8; margin-top:4px; flex-shrink:0; }

    /* Category Breakdown */
    .cat-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:8px; }
    .cat-card { background:var(--sub); border:1px solid var(--border); border-radius:10px; padding:10px 11px; display:flex; flex-direction:column; min-width:0; }
    .cat-card:last-child:nth-child(odd) { grid-column:1 / -1; }
    .cat-head { display:flex; justify-content:space-between; gap:8px; align-items:baseline; font-size:13px; margin-bottom:8px; }
    .cat-head strong { flex-shrink:0; font-variant-numeric:tabular-nums; }
    .bar { height:6px; background:#1e293b; border-radius:99px; overflow:hidden; margin-top:auto; }
    .bar-fill { height:100%; border-radius:99px; }
    .cat-meta { font-size:12px; color:var(--muted); margin-top:6px; }

    /* Stories */
    .story-list { list-style:none; margin:0; padding:0; }
    .story-list li a { display:block; padding:9px 0; min-height:44px; border-bottom:1px solid var(--border); color:#e2e8f0; text-decoration:none; }
    .story-list li:first-child a { padding-top:2px; }
    .story-list li:last-child a { border-bottom:0; padding-bottom:2px; }
    .story-list li a:hover .story-title { text-decoration:underline; }
    .story-title { display:block; font-size:13.5px; line-height:1.38; }
    .src { display:block; margin-top:2px; font-size:11.5px; color:var(--muted); }
    .muted { color:var(--muted); font-size:14px; margin:0; }

    /* Scale */
    .scale { list-style:none; margin:0; padding:0; display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:7px; }
    .scale li { display:flex; align-items:center; gap:8px; padding:8px; border-radius:9px; background:var(--sub); border:1px solid transparent; font-size:12.5px; min-width:0; }
    .scale li.active { border-color:var(--accent); font-weight:800; background:#15223d; }
    .lbl { overflow-wrap:anywhere; line-height:1.25; }

    /* API & curl */
    .api-actions { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:10px; }
    .chip { display:inline-flex; align-items:center; justify-content:center; min-height:44px; padding:0 12px; border-radius:8px; background:var(--sub); border:1px solid var(--border); color:#e2e8f0; text-decoration:none; font-size:13px; font-weight:600; cursor:pointer; font-family:inherit; }
    .chip:hover { border-color:var(--accent); }
    .chip.copy-btn { background:#172542; border-color:#334a77; }
    pre { margin:0; padding:11px; background:#070c18; border:1px solid var(--border); border-radius:8px; overflow-x:auto; -webkit-overflow-scrolling:touch; max-width:100%; font-size:11.5px; line-height:1.7; color:#cbd5e1; }

    a:focus-visible, button:focus-visible { outline:2px solid var(--accent); outline-offset:2px; border-radius:6px; }

    @media (min-width: 680px) {
      .scale { grid-template-columns:repeat(5,minmax(0,1fr)); }
    }
    @media (prefers-reduced-motion: reduce) {
      html { scroll-behavior:auto; }
      .deck-card, .deck-body, .deck-body-wrap, .pinned-bar, .chev { transition:none !important; }
    }
  </style>
</head>
<body>
  <header class="pinned-bar" id="pinnedBar" aria-label="Current Australia status">
    <div class="pinned-inner">
      <button type="button" class="pinned-score" id="scrollTopBtn" title="Back to top">
        <span class="pinned-badge">${data.score}</span>
        <span class="pinned-title">${escapeXml(data.status)}</span>
        ${sportsOn ? '' : '<span class="pill">No sports</span>'}
      </button>
      <div class="pinned-right">
        <div class="deck-dots" id="deckDots" aria-label="Jump to section"></div>
      </div>
    </div>
  </header>

  <main>
    <section class="hero" id="heroCard">
      <div class="hero-top">
        <div class="kicker">Australia State of Affairs · Last ${data.windowHours}h</div>
        <button type="button" class="prefs-btn" id="prefsToggle" aria-expanded="false" aria-controls="prefsPanel" aria-label="Settings"${sportsOn ? '' : ' title="Sports hidden — tap to change"'}>
          ${sportsOn ? '' : '<span class="pill">No sports</span>'}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" y1="6" x2="20" y2="6"/><circle cx="9" cy="6" r="2" fill="currentColor"/><line x1="4" y1="12" x2="20" y2="12"/><circle cx="15" cy="12" r="2" fill="currentColor"/><line x1="4" y1="18" x2="20" y2="18"/><circle cx="11" cy="18" r="2" fill="currentColor"/></svg>
        </button>
      </div>
      <div class="prefs-panel" id="prefsPanel" hidden>
        <div class="pref-row">
          <div>
            <label class="pref-label" for="sportsToggle">Sports news</label>
            <span class="pref-desc">${sportsOn ? 'Included in the overall score and headlines' : 'Excluded from the overall score and headlines'}</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="sportsToggle"${sportsOn ? ' checked' : ''} aria-label="Include sports news" />
            <span class="track" aria-hidden="true"></span>
          </label>
        </div>
        <p class="pref-foot">Saved on this device via cookie. API callers can also pass <code>?sports=0</code>.</p>
      </div>
      <h1 class="score-row">
        <span class="score-num">${data.score}/10</span>
        <span class="status-text">${escapeXml(data.status)}</span>
      </h1>
      <p class="blurb">${escapeXml(data.blurb)}</p>
      <div class="meter" role="meter" aria-label="Australia status" aria-valuemin="1" aria-valuemax="10" aria-valuenow="${data.score}" aria-valuetext="${data.score} out of 10, ${escapeXml(data.status)}">
        ${Array.from({ length: 10 }, (_, i) => `<div class="seg ${i < data.score ? 'on' : ''}"></div>`).join('')}
      </div>
      <div class="meta">Score ${data.rawScore}/10 · ${data.articleCount} stories${sportsOn ? '' : ' · Sports hidden'} · Updated ${escapeXml(updated)}</div>
    </section>

    <div class="deck" id="deck">
      <section class="deck-slot" data-idx="0" style="--i:0" id="sec-trend">
        <div class="deck-card">
          <button type="button" class="deck-head" aria-expanded="true" aria-controls="body-trend">
            <span class="deck-head-left">
              <h2>Status Trend</h2>
              ${sportsOn ? '' : '<span class="pill">No sports</span>'}
            </span>
            <span class="deck-head-right">
              <span class="deck-summary" id="trendSummary">${escapeXml(initialTrendSummary)}</span>
              ${chevronSvg}
            </span>
          </button>
          <div class="deck-body-wrap" id="body-trend">
            <div class="deck-body-inner">
              <div class="deck-body">
                <div class="tf-tabs" role="tablist" aria-label="Trend timeframe" id="tfTabs">
                  <button type="button" class="tf-tab active" role="tab" aria-selected="true" data-tf="7d">7D</button>
                  <button type="button" class="tf-tab" role="tab" aria-selected="false" data-tf="30d"${trend.unlocked['30d'] ? '' : ' aria-disabled="true"'}>30D</button>
                  <button type="button" class="tf-tab" role="tab" aria-selected="false" data-tf="12w"${trend.unlocked['12w'] ? '' : ' aria-disabled="true"'}>12W</button>
                  <button type="button" class="tf-tab" role="tab" aria-selected="false" data-tf="1y"${trend.unlocked['1y'] ? '' : ' aria-disabled="true"'}>1Y</button>
                </div>
                <div class="readout" aria-live="polite" id="trendReadout"></div>
                <div id="trendPlot"></div>
                <div id="trendFooter"></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="deck-slot" data-idx="1" style="--i:1" id="sec-cats">
        <div class="deck-card">
          <button type="button" class="deck-head" aria-expanded="true" aria-controls="body-cats">
            <span class="deck-head-left"><h2>Category Breakdown</h2></span>
            <span class="deck-head-right">
              <span class="deck-summary">${escapeXml(catSummary)}</span>
              ${chevronSvg}
            </span>
          </button>
          <div class="deck-body-wrap" id="body-cats">
            <div class="deck-body-inner">
              <div class="deck-body">
                <div class="cat-grid">${catsHtml}</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="deck-slot" data-idx="2" style="--i:2" id="sec-pos">
        <div class="deck-card pos-accent">
          <button type="button" class="deck-head" aria-expanded="true" aria-controls="body-pos">
            <span class="deck-head-left"><h2>Bright Spots (24h)</h2></span>
            <span class="deck-head-right">
              <span class="deck-summary"><span class="dot" style="background:#22c55e"></span>${posList.length} stories</span>
              ${chevronSvg}
            </span>
          </button>
          <div class="deck-body-wrap" id="body-pos">
            <div class="deck-body-inner">
              <div class="deck-body">
                ${renderDriverList(posList, 'No standout positive headlines in this window.')}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="deck-slot" data-idx="3" style="--i:3" id="sec-neg">
        <div class="deck-card neg-accent">
          <button type="button" class="deck-head" aria-expanded="true" aria-controls="body-neg">
            <span class="deck-head-left"><h2>Rough Patches (24h)</h2></span>
            <span class="deck-head-right">
              <span class="deck-summary"><span class="dot" style="background:#ef4444"></span>${negList.length} stories</span>
              ${chevronSvg}
            </span>
          </button>
          <div class="deck-body-wrap" id="body-neg">
            <div class="deck-body-inner">
              <div class="deck-body">
                ${renderDriverList(negList, 'No standout negative headlines in this window.')}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div class="deck-end-slot" data-idx="4" id="sec-end">
        <section id="sec-scale">
          <div class="deck-card scale-card">
            <button type="button" class="deck-head" aria-expanded="true" aria-controls="body-scale">
              <span class="deck-head-left"><h2>The 1–10 Scale</h2></span>
              <span class="deck-head-right">
                <span class="deck-summary"><span class="dot" style="background:${escapeXml(data.color)}"></span>Now ${data.score}/10</span>
                ${chevronSvg}
              </span>
            </button>
            <div class="deck-body-wrap" id="body-scale">
              <div class="deck-body-inner">
                <div class="deck-body">
                  <ol class="scale">${scaleHtml}</ol>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="api-drawer is-collapsed" id="sec-api">
          <button type="button" class="deck-head" id="apiHead" aria-expanded="false" aria-controls="body-api">
            <span class="deck-head-left"><h2>API &amp; curl</h2></span>
            <span class="deck-head-right">
              <span class="deck-summary">JSON · TXT · SVG</span>
              ${chevronSvg}
            </span>
          </button>
          <div class="deck-body-wrap" id="body-api">
            <div class="deck-body-inner">
              <div class="deck-body">
                <div class="api-actions">
                  <button type="button" class="chip copy-btn" id="copyCurl" data-cmd="${escapeXml(mainCurl)}">Copy curl</button>
                  <a class="chip" href="/status.json${sq}">JSON</a>
                  <a class="chip" href="/history.json${sq}">History</a>
                  <a class="chip" href="/status.md${sq}">Markdown</a>
                  <a class="chip" href="/status.txt${sq}">Plain text</a>
                  <a class="chip" href="/?format=short${sa}">Short</a>
                  <a class="chip" href="/badge.svg${sq}">SVG badge</a>
                </div>
                <pre>${escapeXml(mainCurl)}
curl "${escapeXml(origin)}?format=short${sa}"
curl "${escapeXml(origin)}?format=number${sa}"
curl ${escapeXml(origin + '/status.json' + sq)}
curl ${escapeXml(origin + '/history.json' + sq)}
curl ${escapeXml(origin + '/status.md' + sq)}
curl ${escapeXml(origin + '/badge.svg' + sq)}${sportsOn ? `\ncurl "${escapeXml(origin)}?sports=0"` : ''}</pre>
              </div>
            </div>
          </div>
        </section>

        <footer class="end-foot">
          <span>Updated ${escapeXml(updated)}</span>
          <button type="button" class="top-link" id="backTopFoot">Back to top ↑</button>
        </footer>
      </div>
    </div>
  </main>

  <script>
    (function () {
      var SCALE = ${scaleJson};
      var TREND = ${trendJson};

      function esc(str) {
        return String(str == null ? '' : str)
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;')
          .replace(/'/g, '&#39;');
      }

      function metaFor(level) {
        var idx = Math.max(1, Math.min(10, Math.round(level || 5))) - 1;
        return SCALE[idx];
      }

      /* ==================== SETTINGS & COPY ==================== */
      var prefsBtn = document.getElementById('prefsToggle');
      var prefsPanel = document.getElementById('prefsPanel');
      var sportsToggle = document.getElementById('sportsToggle');
      if (prefsBtn && prefsPanel) {
        prefsBtn.addEventListener('click', function () {
          var open = !prefsPanel.hasAttribute('hidden');
          if (open) {
            prefsPanel.setAttribute('hidden', '');
            prefsBtn.setAttribute('aria-expanded', 'false');
          } else {
            prefsPanel.removeAttribute('hidden');
            prefsBtn.setAttribute('aria-expanded', 'true');
          }
          syncLayout();
        });
      }
      if (sportsToggle) {
        sportsToggle.addEventListener('change', function () {
          var includeSports = sportsToggle.checked;
          var secureAttr = window.location.protocol === 'https:' ? '; Secure' : '';
          document.cookie = 'aus_sports=' + (includeSports ? '1' : '0') + '; path=/; max-age=31536000; SameSite=Lax' + secureAttr;
          var url = new URL(window.location.href);
          url.searchParams.delete('exclude');
          if (includeSports) url.searchParams.delete('sports');
          else url.searchParams.set('sports', '0');
          window.location.assign(url.toString());
        });
      }
      var copyBtn = document.getElementById('copyCurl');
      if (copyBtn && navigator.clipboard) {
        copyBtn.addEventListener('click', function () {
          var cmd = copyBtn.getAttribute('data-cmd') || '';
          navigator.clipboard.writeText(cmd).then(function () {
            var prev = copyBtn.textContent;
            copyBtn.textContent = 'Copied';
            setTimeout(function () { copyBtn.textContent = prev; }, 1600);
          }).catch(function () {});
        });
      }

      /* ==================== LIVE STATUS TREND CHART ==================== */
      var activeTf = '7d';
      var selectedIdx = {
        '7d': Math.max(0, (TREND.ranges['7d'].items.length || 1) - 1),
        '30d': Math.max(0, (TREND.ranges['30d'].items.length || 1) - 1),
        '12w': Math.max(0, (TREND.ranges['12w'].items.length || 1) - 1),
        '1y': Math.max(0, (TREND.ranges['1y'].items.length || 1) - 1)
      };

      var tfTabsEl = document.getElementById('tfTabs');
      var readoutEl = document.getElementById('trendReadout');
      var plotEl = document.getElementById('trendPlot');
      var footerEl = document.getElementById('trendFooter');
      var summaryEl = document.getElementById('trendSummary');

      function scoreToY(val) {
        var clamped = Math.max(1, Math.min(10, Number(val) || 5));
        return +(8 + ((10 - clamped) / 9) * 108).toFixed(1);
      }

      function deltaBadge(delta) {
        if (delta === null || delta === undefined) return '';
        var cls = delta >= 0 ? 'delta-up' : 'delta-down';
        var sym = delta >= 0 ? '▲' : '▼';
        return ' <span class="' + cls + '">' + sym + Math.abs(delta).toFixed(1) + '</span>';
      }

      function renderReadout(badgeLevel, title, sub, dateLabel, hintLabel) {
        var m = metaFor(badgeLevel);
        readoutEl.innerHTML =
          '<div class="readout-left">' +
            '<span class="lvl" style="background:' + esc(m.color) + ';color:' + esc(m.ink) + '">' + esc(badgeLevel) + '</span>' +
            '<div style="min-width:0">' +
              '<div class="readout-title">' + esc(title) + '</div>' +
              '<div class="readout-sub">' + esc(sub) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="readout-right">' +
            '<div class="readout-date">' + esc(dateLabel) + '</div>' +
            '<div class="readout-hint">' + esc(hintLabel) + '</div>' +
          '</div>';
      }

      function renderTrend() {
        tfTabsEl.querySelectorAll('.tf-tab').forEach(function (t) {
          var tf = t.getAttribute('data-tf');
          var unlocked = Boolean(TREND.unlocked && TREND.unlocked[tf]);
          t.setAttribute('aria-disabled', unlocked ? 'false' : 'true');
          var isAct = tf === activeTf;
          t.classList.toggle('active', isAct);
          t.setAttribute('aria-selected', isAct ? 'true' : 'false');
        });

        if (activeTf === '7d') {
          var r7 = TREND.ranges['7d'];
          var items = r7.items || [];
          var sel7 = Math.max(0, Math.min(items.length - 1, selectedIdx['7d']));
          var cur7 = items[sel7];
          if (cur7) {
            var sub7 = Number(cur7.rawScore).toFixed(1) + '/10 · ' + (TREND.sportsIncluded ? cur7.articleCount + ' stories' : 'Sports hidden');
            if (r7.earlyState && sel7 > 0 && items[sel7 - 1]) {
              var diff = +(cur7.rawScore - items[sel7 - 1].rawScore).toFixed(1);
              sub7 = Number(cur7.rawScore).toFixed(1) + '/10 · ' + (diff >= 0 ? '▲' : '▼') + Math.abs(diff).toFixed(1) + ' vs prior day';
            }
            renderReadout(cur7.score, cur7.status, sub7, cur7.dateFull, cur7.isToday ? 'Today' : 'Selected');
          }

          if (r7.earlyState) {
            summaryEl.textContent = 'Day ' + TREND.daysLogged + ' of 7';
          } else if (r7.avg !== null) {
            summaryEl.textContent = '7D Avg ' + Number(r7.avg).toFixed(1) + (r7.delta !== null ? (r7.delta >= 0 ? ' ▲' : ' ▼') + Math.abs(r7.delta).toFixed(1) : '');
          }

          var colsHtml = items.map(function (d, idx) {
            var pct = Math.max(12, Math.round((Number(d.rawScore) / 10) * 100));
            return '<button type="button" class="bar-col' + (idx === sel7 ? ' selected' : '') + '" data-bar-idx="' + idx + '" aria-label="' + esc(d.dateFull) + ' ' + esc(d.score) + ' out of 10">' +
              '<div class="bar-track"><div class="bar-fill-v" style="height:' + pct + '%;background:' + esc(d.color) + '"></div></div></button>';
          }).join('');
          var xHtml = items.map(function (d, idx) {
            return '<span class="' + (idx === sel7 ? 'sel' : '') + '">' + esc(d.dayShort) + '</span>';
          }).join('');

          if (r7.earlyState && Array.isArray(r7.pendingSlots)) {
            r7.pendingSlots.forEach(function (slot) {
              colsHtml += '<button type="button" class="bar-col" disabled aria-label="Upcoming day"><div class="bar-track pending"></div></button>';
              xHtml += '<span class="dim">' + esc(slot.dayShort) + '</span>';
            });
          }

          plotEl.innerHTML =
            '<div class="bars-wrap"><div class="chart-grid-area"><div class="y-axis"><span>10</span><span>5</span><span>1</span></div>' +
            '<div class="bars-plot"><div class="guide-line" style="top:0"></div><div class="guide-line mid" style="top:50%"></div><div class="guide-line" style="bottom:0"></div>' +
            colsHtml + '</div></div><div class="x-axis-7d"><div></div><div class="x-labels-7d">' + xHtml + '</div></div></div>';

          if (r7.earlyState) {
            var dayWord = TREND.daysLogged === 1 ? '1 day' : TREND.daysLogged + ' days';
            footerEl.innerHTML =
              '<div class="early-note"><span class="early-dot"></span><span>Just ' + esc(dayWord) + ' in the books. Hang tight, 30D, 12W and 1Y fill themselves in as the weeks tick over.</span></div>';
          } else {
            footerEl.innerHTML =
              '<div class="stats-row">' +
                '<div class="stat-box"><div class="stat-k">7D Avg</div><div class="stat-v">' + Number(r7.avg).toFixed(1) + deltaBadge(r7.delta) + '</div><div class="stat-s">' + (r7.delta !== null ? 'vs prev 7d' : 'last 7 days') + '</div></div>' +
                '<div class="stat-box"><div class="stat-k">Best</div><div class="stat-v" style="color:' + esc(metaFor(r7.best.score).color) + '">' + esc(r7.best.score) + '/10</div><div class="stat-s">' + esc(r7.best.dateShort) + '</div></div>' +
                '<div class="stat-box"><div class="stat-k">Lowest</div><div class="stat-v" style="color:' + esc(metaFor(r7.lowest.score).color) + '">' + esc(r7.lowest.score) + '/10</div><div class="stat-s">' + esc(r7.lowest.dateShort) + '</div></div>' +
              '</div>';
          }

          plotEl.querySelectorAll('[data-bar-idx]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              selectedIdx['7d'] = Number(btn.getAttribute('data-bar-idx'));
              renderTrend();
            });
          });
          return;
        }

        if (activeTf === '30d') {
          var r30 = TREND.ranges['30d'];
          var items30 = r30.items || [];
          var sel30 = Math.max(0, Math.min(items30.length - 1, selectedIdx['30d']));
          var cur30 = items30[sel30];
          renderReadout(cur30.score, cur30.status, Number(cur30.rawScore).toFixed(1) + '/10 · ' + (TREND.sportsIncluded ? cur30.articleCount + ' stories' : 'Sports hidden'), cur30.dateFull, cur30.isToday ? 'Today' : 'Selected');
          summaryEl.textContent = '30D Avg ' + Number(r30.avg).toFixed(1) + (r30.delta !== null ? (r30.delta >= 0 ? ' ▲' : ' ▼') + Math.abs(r30.delta).toFixed(1) : '');

          var pts = items30.map(function (d, i) {
            var x = items30.length === 1 ? 154 : +(26 + (i / (items30.length - 1)) * 256).toFixed(1);
            return { x: x, y: scoreToY(d.rawScore), d: d };
          });
          var lineD = pts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x + ',' + p.y; }).join(' ');
          var areaD = lineD + ' L' + pts[pts.length - 1].x + ',116 L' + pts[0].x + ',116 Z';
          var selP = pts[sel30];
          var lastP = pts[pts.length - 1];
          var midA = items30[Math.floor(items30.length / 3)]?.dateShort || '';
          var midB = items30[Math.floor((items30.length * 2) / 3)]?.dateShort || '';

          plotEl.innerHTML =
            '<div class="svg-wrap"><svg id="scrubSvg" viewBox="0 0 286 124" role="img" aria-label="30-day status score trend line">' +
              '<defs><linearGradient id="sg30" x1="0" y1="8" x2="0" y2="116" gradientUnits="userSpaceOnUse">' +
                '<stop offset="0%" stop-color="#059669"/><stop offset="28%" stop-color="#22c55e"/><stop offset="55%" stop-color="#eab308"/><stop offset="78%" stop-color="#d97706"/><stop offset="100%" stop-color="#dc2626"/>' +
              '</linearGradient><linearGradient id="sf30" x1="0" y1="8" x2="0" y2="116" gradientUnits="userSpaceOnUse">' +
                '<stop offset="0%" stop-color="#22c55e" stop-opacity="0.22"/><stop offset="55%" stop-color="#eab308" stop-opacity="0.14"/><stop offset="100%" stop-color="#dc2626" stop-opacity="0.03"/>' +
              '</linearGradient></defs>' +
              '<text x="18" y="12" fill="#94a3b8" font-size="10" text-anchor="end">10</text>' +
              '<text x="18" y="66" fill="#94a3b8" font-size="10" text-anchor="end">5</text>' +
              '<text x="18" y="118" fill="#94a3b8" font-size="10" text-anchor="end">1</text>' +
              '<line x1="26" y1="8" x2="282" y2="8" stroke="#243454" stroke-dasharray="3 3"/>' +
              '<line x1="26" y1="62" x2="282" y2="62" stroke="#3b5078" stroke-dasharray="3 3"/>' +
              '<line x1="26" y1="116" x2="282" y2="116" stroke="#243454" stroke-dasharray="3 3"/>' +
              '<line x1="' + selP.x + '" y1="8" x2="' + selP.x + '" y2="116" stroke="#94a3b8" stroke-width="1" stroke-dasharray="2 2"/>' +
              '<path d="' + areaD + '" fill="url(#sf30)"/>' +
              '<path d="' + lineD + '" fill="none" stroke="url(#sg30)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>' +
              '<circle cx="' + lastP.x + '" cy="' + lastP.y + '" r="3.2" fill="' + esc(lastP.d.color) + '" stroke="#0d1527" stroke-width="1.5"/>' +
              '<circle cx="' + selP.x + '" cy="' + selP.y + '" r="8" fill="' + esc(cur30.color) + '" fill-opacity="0.25"/>' +
              '<circle cx="' + selP.x + '" cy="' + selP.y + '" r="4.5" fill="' + esc(cur30.color) + '" stroke="#f1f5f9" stroke-width="2"/>' +
            '</svg><div class="svg-x"><span>' + esc(items30[0].dateShort) + '</span><span>' + esc(midA) + '</span><span>' + esc(midB) + '</span><span>Now</span></div></div>';
          footerEl.innerHTML =
            '<div class="stats-row">' +
              '<div class="stat-box"><div class="stat-k">30D Avg</div><div class="stat-v">' + Number(r30.avg).toFixed(1) + deltaBadge(r30.delta) + '</div><div class="stat-s">' + (r30.delta !== null ? 'vs prior 30d' : items30.length + ' days logged') + '</div></div>' +
              '<div class="stat-box"><div class="stat-k">Best</div><div class="stat-v" style="color:' + esc(metaFor(r30.best.score).color) + '">' + esc(r30.best.score) + '/10</div><div class="stat-s">' + esc(r30.best.dateShort) + '</div></div>' +
              '<div class="stat-box"><div class="stat-k">Lowest</div><div class="stat-v" style="color:' + esc(metaFor(r30.lowest.score).color) + '">' + esc(r30.lowest.score) + '/10</div><div class="stat-s">' + esc(r30.lowest.dateShort) + '</div></div>' +
            '</div>';
          bindSvgScrub('30d', pts);
          return;
        }

        var isYear = activeTf === '1y';
        var rP = TREND.ranges[activeTf];
        var series = rP.items || [];
        var selR = Math.max(0, Math.min(series.length - 1, selectedIdx[activeTf]));
        var curR = series[selR];
        renderReadout(curR.score, curR.status, 'Avg ' + Number(curR.avg).toFixed(1) + ' · Range ' + curR.min + '–' + curR.max, curR.label, curR.hint);
        summaryEl.textContent = (isYear ? '1Y' : '12W') + ' Avg ' + Number(rP.avg).toFixed(1);

        var rPts = series.map(function (item, i) {
          var x = series.length === 1 ? 154 : +(32 + (i / (series.length - 1)) * 242).toFixed(1);
          return { x: x, y: scoreToY(item.avg), yHi: scoreToY(item.max), yLo: scoreToY(item.min), d: item };
        });
        var rLine = rPts.map(function (p, i) { return (i === 0 ? 'M' : 'L') + p.x + ',' + p.y; }).join(' ');
        var whiskers = rPts.map(function (p, i) {
          var isSel = i === selR;
          return '<line x1="' + p.x + '" y1="' + p.yHi + '" x2="' + p.x + '" y2="' + p.yLo + '" stroke="' + (isSel ? '#64748b' : '#334a77') + '" stroke-width="4" stroke-linecap="round" opacity="' + (isSel ? '1' : '0.65') + '"/>';
        }).join('');
        var dots = rPts.map(function (p, i) {
          var c = esc(p.d.color);
          if (i === selR) {
            return '<circle cx="' + p.x + '" cy="' + p.y + '" r="8" fill="' + c + '" fill-opacity="0.25"/><circle cx="' + p.x + '" cy="' + p.y + '" r="4.5" fill="' + c + '" stroke="#f1f5f9" stroke-width="2"/>';
          }
          return '<circle cx="' + p.x + '" cy="' + p.y + '" r="3.5" fill="' + c + '"/>';
        }).join('');

        var xLabels = [series[0].monthShort];
        if (series.length >= 4) {
          xLabels.push(series[Math.floor(series.length / 3)].monthShort);
          xLabels.push(series[Math.floor((series.length * 2) / 3)].monthShort);
        }
        xLabels.push(series[series.length - 1].monthShort);

        plotEl.innerHTML =
          '<div class="svg-wrap"><svg id="scrubSvg" viewBox="0 0 286 124" role="img" aria-label="Rolling average with high-low range whiskers">' +
            '<defs><linearGradient id="sgR" x1="0" y1="8" x2="0" y2="116" gradientUnits="userSpaceOnUse">' +
              '<stop offset="0%" stop-color="#059669"/><stop offset="28%" stop-color="#22c55e"/><stop offset="55%" stop-color="#eab308"/><stop offset="78%" stop-color="#d97706"/><stop offset="100%" stop-color="#dc2626"/>' +
            '</linearGradient></defs>' +
            '<text x="18" y="12" fill="#94a3b8" font-size="10" text-anchor="end">10</text>' +
            '<text x="18" y="66" fill="#94a3b8" font-size="10" text-anchor="end">5</text>' +
            '<text x="18" y="118" fill="#94a3b8" font-size="10" text-anchor="end">1</text>' +
            '<line x1="26" y1="8" x2="282" y2="8" stroke="#243454" stroke-dasharray="3 3"/>' +
            '<line x1="26" y1="62" x2="282" y2="62" stroke="#3b5078" stroke-dasharray="3 3"/>' +
            '<line x1="26" y1="116" x2="282" y2="116" stroke="#243454" stroke-dasharray="3 3"/>' +
            whiskers + '<path d="' + rLine + '" fill="none" stroke="url(#sgR)" stroke-width="2.5" stroke-linejoin="round"/>' + dots +
          '</svg><div class="svg-x">' + xLabels.map(function (l) { return '<span>' + esc(l) + '</span>'; }).join('') + '</div></div>';
        footerEl.innerHTML =
          '<div class="stats-row">' +
            '<div class="stat-box"><div class="stat-k">' + (isYear ? '1Y Avg' : '12W Avg') + '</div><div class="stat-v">' + Number(rP.avg).toFixed(1) + deltaBadge(rP.delta) + '</div><div class="stat-s">' + (rP.delta !== null ? 'vs prior' : series.length + (isYear ? ' months' : ' weeks')) + '</div></div>' +
            '<div class="stat-box"><div class="stat-k">Best ' + (isYear ? 'Mo' : 'Wk') + '</div><div class="stat-v" style="color:' + esc(metaFor(rP.best.score).color) + '">' + Number(rP.best.avg).toFixed(1) + '</div><div class="stat-s">' + esc(rP.best.label) + '</div></div>' +
            '<div class="stat-box"><div class="stat-k">Lowest</div><div class="stat-v" style="color:' + esc(metaFor(rP.lowest.score).color) + '">' + Number(rP.lowest.avg).toFixed(1) + '</div><div class="stat-s">' + esc(rP.lowest.label) + '</div></div>' +
          '</div>';
        bindSvgScrub(activeTf, rPts);
      }

      function bindSvgScrub(tfKey, pts) {
        var svg = document.getElementById('scrubSvg');
        if (!svg) return;
        function pickFromClientX(clientX) {
          var rect = svg.getBoundingClientRect();
          if (!rect.width) return;
          var svgX = ((clientX - rect.left) / rect.width) * 286;
          var bestIdx = 0;
          var bestDist = Infinity;
          for (var i = 0; i < pts.length; i++) {
            var d = Math.abs(pts[i].x - svgX);
            if (d < bestDist) { bestDist = d; bestIdx = i; }
          }
          if (selectedIdx[tfKey] !== bestIdx) {
            selectedIdx[tfKey] = bestIdx;
            renderTrend();
          }
        }
        var dragging = false;
        svg.addEventListener('pointerdown', function (e) { dragging = true; pickFromClientX(e.clientX); });
        svg.addEventListener('pointermove', function (e) { if (dragging) pickFromClientX(e.clientX); });
        window.addEventListener('pointerup', function () { dragging = false; });
      }

      tfTabsEl.querySelectorAll('.tf-tab').forEach(function (tab) {
        tab.addEventListener('click', function () {
          if (tab.getAttribute('aria-disabled') === 'true') return;
          activeTf = tab.getAttribute('data-tf');
          renderTrend();
          syncLayout();
        });
      });

      /* ==================== PARALLAX STACK + ANCHORED END ENGINE ==================== */
      var rootEl = document.documentElement;
      var heroCard = document.getElementById('heroCard');
      var pinnedBar = document.getElementById('pinnedBar');
      var scrollTopBtn = document.getElementById('scrollTopBtn');
      var backTopFoot = document.getElementById('backTopFoot');
      var stickySlots = Array.prototype.slice.call(document.querySelectorAll('.deck-slot'));
      var endSlot = document.getElementById('sec-end');
      var scaleSec = document.getElementById('sec-scale');
      var apiDrawer = document.getElementById('sec-api');
      var apiHead = document.getElementById('apiHead');
      var allSections = stickySlots.concat([endSlot]);
      var deckDotsEl = document.getElementById('deckDots');

      allSections.forEach(function (slot, i) {
        var dot = document.createElement('button');
        dot.type = 'button';
        dot.className = 'deck-dot' + (i === 0 ? ' active' : '');
        dot.setAttribute('aria-label', 'Jump to ' + slot.querySelector('h2').textContent);
        dot.addEventListener('click', function () { jumpToSlot(i); });
        deckDotsEl.appendChild(dot);
      });
      var dotEls = Array.prototype.slice.call(deckDotsEl.querySelectorAll('.deck-dot'));

      var slotAnchors = [];
      function measureAnchors() {
        var prevPositions = stickySlots.map(function (s) { return s.style.position; });
        stickySlots.forEach(function (s) { s.style.position = 'static'; });
        slotAnchors = allSections.map(function (s) {
          return s.getBoundingClientRect().top + window.scrollY;
        });
        stickySlots.forEach(function (s, i) { s.style.position = prevPositions[i]; });
      }

      function syncEndSpacer() {
        var stackBase = parseFloat(getComputedStyle(rootEl).getPropertyValue('--stack-base')) || 58;
        var step = parseFloat(getComputedStyle(rootEl).getPropertyValue('--step')) || 38;
        var scaleTargetTop = stackBase + stickySlots.length * step;
        var endHeight = endSlot.getBoundingClientRect().height;
        var needed = Math.round(window.innerHeight - scaleTargetTop - endHeight);
        var scaleCollapsed = scaleSec.classList.contains('is-collapsed');
        var pad = scaleCollapsed ? 20 : Math.max(16, Math.min(220, needed));
        rootEl.style.setProperty('--end-pad', pad + 'px');
      }

      function syncLayout() {
        syncEndSpacer();
        measureAnchors();
        updateParallax();
      }

      function jumpToSlot(idx) {
        var slot = allSections[idx];
        if (!slot) return;
        if (idx < stickySlots.length) {
          slot.classList.remove('is-collapsed');
          slot.querySelector('.deck-head').setAttribute('aria-expanded', 'true');
        } else {
          scaleSec.classList.remove('is-collapsed');
          scaleSec.querySelector('.deck-head').setAttribute('aria-expanded', 'true');
        }
        syncEndSpacer();
        measureAnchors();
        var stackBase = parseFloat(getComputedStyle(rootEl).getPropertyValue('--stack-base')) || 58;
        var step = parseFloat(getComputedStyle(rootEl).getPropertyValue('--step')) || 38;
        var targetTop = stackBase + idx * step;
        var destY = Math.max(0, (slotAnchors[idx] || 0) - targetTop);
        window.scrollTo({ top: destY, behavior: 'smooth' });
      }

      function scrollToTop() { window.scrollTo({ top: 0, behavior: 'smooth' }); }
      scrollTopBtn.addEventListener('click', scrollToTop);
      if (backTopFoot) backTopFoot.addEventListener('click', scrollToTop);

      stickySlots.forEach(function (slot, idx) {
        var head = slot.querySelector('.deck-head');
        head.addEventListener('click', function () {
          if (slot.classList.contains('is-covered')) {
            jumpToSlot(idx);
            return;
          }
          var willCollapse = !slot.classList.contains('is-collapsed');
          slot.classList.toggle('is-collapsed', willCollapse);
          head.setAttribute('aria-expanded', willCollapse ? 'false' : 'true');
          setTimeout(syncLayout, 290);
        });
      });

      var scaleHead = scaleSec.querySelector('.deck-head');
      scaleHead.addEventListener('click', function () {
        var willCollapse = !scaleSec.classList.contains('is-collapsed');
        scaleSec.classList.toggle('is-collapsed', willCollapse);
        scaleHead.setAttribute('aria-expanded', willCollapse ? 'false' : 'true');
        setTimeout(syncLayout, 290);
      });

      apiHead.addEventListener('click', function () {
        var willOpen = apiDrawer.classList.contains('is-collapsed');
        apiDrawer.classList.toggle('is-collapsed', !willOpen);
        apiHead.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        setTimeout(function () {
          syncLayout();
          if (willOpen) {
            apiDrawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        }, 290);
      });

      var rafId = 0;
      function scheduleParallax() {
        if (rafId) return;
        rafId = window.requestAnimationFrame(function () {
          rafId = 0;
          updateParallax();
        });
      }

      function updateParallax() {
        var heroRect = heroCard.getBoundingClientRect();
        pinnedBar.classList.toggle('visible', heroRect.bottom < 42);

        if (heroRect.top < 16 && heroRect.bottom > 0) {
          var hp = Math.max(0, Math.min(1, (16 - heroRect.top) / Math.max(120, heroRect.height)));
          heroCard.style.opacity = String((1 - hp * 0.55).toFixed(3));
          heroCard.style.transform = 'scale(' + (1 - hp * 0.03).toFixed(4) + ')';
        } else {
          heroCard.style.opacity = '';
          heroCard.style.transform = '';
        }

        var activeIdx = 0;
        var step = parseFloat(getComputedStyle(rootEl).getPropertyValue('--step')) || 38;

        for (var i = 0; i < stickySlots.length; i++) {
          var card = stickySlots[i].querySelector('.deck-card');
          var rect = stickySlots[i].getBoundingClientRect();
          var nextEl = (i + 1 < stickySlots.length) ? stickySlots[i + 1] : endSlot;
          var nextRect = nextEl.getBoundingClientRect();
          var startDist = Math.max(180, rect.height * 0.85);
          var endTop = rect.top + step + 6;
          var dist = nextRect.top - endTop;
          var p = 0;
          if (dist < startDist) {
            p = Math.max(0, Math.min(1, 1 - dist / startDist));
          }

          card.style.setProperty('--p', p.toFixed(3));
          var covered = p > 0.42;
          stickySlots[i].classList.toggle('is-covered', covered);
          if (!covered && rect.top <= window.innerHeight * 0.55) {
            activeIdx = i;
          }
        }

        var endRect = endSlot.getBoundingClientRect();
        if (endRect.top <= window.innerHeight * 0.52) {
          activeIdx = stickySlots.length;
        }
        endSlot.classList.toggle('is-active', activeIdx === stickySlots.length);

        for (var j = 0; j < stickySlots.length; j++) {
          stickySlots[j].classList.toggle('is-active', j === activeIdx);
          var depth = j < activeIdx ? Math.max(0, activeIdx - j - 1) : 0;
          stickySlots[j].querySelector('.deck-card').style.setProperty('--depth', String(depth));
        }
        for (var k = 0; k < dotEls.length; k++) {
          dotEls[k].classList.toggle('active', k === activeIdx);
        }
      }

      window.addEventListener('scroll', scheduleParallax, { passive: true });
      window.addEventListener('resize', syncLayout);

      renderTrend();
      syncLayout();
    })();
  </script>
</body>
</html>`;
}

export function formatResponse(data, format, baseUrl = '') {
  switch (format) {
    case 'short':
      return { contentType: 'text/plain; charset=utf-8', body: renderShort(data) };
    case 'number':
      return { contentType: 'text/plain; charset=utf-8', body: renderNumber(data) };
    case 'text':
      return { contentType: 'text/plain; charset=utf-8', body: renderText(data) };
    case 'md':
      return { contentType: 'text/markdown; charset=utf-8', body: renderMarkdown(data) };
    case 'svg':
      return { contentType: 'image/svg+xml; charset=utf-8', body: renderSvgBadge(data) };
    case 'html':
      return { contentType: 'text/html; charset=utf-8', body: renderHtml(data, baseUrl) };
    case 'json':
    default:
      return { contentType: 'application/json; charset=utf-8', body: JSON.stringify(data, null, 2) + '\n' };
  }
}
