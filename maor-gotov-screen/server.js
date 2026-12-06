const express = require('express');
const puppeteer = require('puppeteer');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const SOURCE_URL = 'https://gotov.org/charity/maor-kaparot';
const ACTIVE_MS = 30_000;
const IDLE_MS = Math.max(120_000, Number(process.env.REFRESH_MS) || 120_000);
let lastViewer = 0, started = 0, retryAfter = 0, failures = 0;
let browser, browserRuns = 0;
const waiting = new Set();

let snapshot = {
  source: SOURCE_URL,
  count: 0,
  rows: [],
  total: 0,
  updatedAt: null,
  status: 'starting',
  error: null
};
let scraping = false;

const normalize = value => String(value || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();

async function scrape() {
  if (scraping) return;
  scraping = true;
  started = Date.now();
  let page;
  try {
    if (!browser?.connected) browser = await puppeteer.launch({
      headless: true,
      ...(process.env.PUPPETEER_EXECUTABLE_PATH ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH } : {}),
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--blink-settings=imagesEnabled=false']
    });
    page = await browser.newPage();
    await page.setViewport({ width: 1365, height: 1000 });
    await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36 MAOR-public-display/1.0');
    const response = await page.goto(SOURCE_URL, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    if (!response?.ok()) {
      const delay = response?.headers()['retry-after'];
      if (delay) retryAfter = Number.isFinite(+delay) ? Date.now() + Number(delay)*1000 : Date.parse(delay)||0;
      throw new Error('Campaign HTTP '+response?.status());
    }

    const navigated = Date.now();
    // Read only the public, rendered list. Check progress without waiting for
    // unrelated resources or repeatedly triggering layout on animation frames.
    const result = await page.evaluate(async () => {
      const begin = Date.now();
      const clean = value => String(value || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      let first = null, clicks = 0, pending = -1, interacted = false, retried = false, clickedAt = 0;
      let rows = [], count = null;
      while (Date.now()-begin < 75_000) {
        const text = document.body.innerText;
        const countMatch = text.match(/Пожертвований\s*[—-]\s*(\d+)/);
        count = countMatch ? Number(countMatch[1]) : null;
        const lines = text.split(/\n+/).map(clean).filter(Boolean);
        rows = [];
        for (let i=1; i<lines.length-1; ++i) {
          if (/^[\d ]+\s*₽$/.test(lines[i]) && /^\d{2}\.\d{2}\.\d{4}$/.test(lines[i+1])) {
            rows.push({name:lines[i-1],amount:Number(lines[i].replace(/[^\d]/g,'')),date:lines[i+1]});
          }
        }
        if (rows.length && first===null) first = Date.now()-begin;
        if (count && rows.length===count) break;
        const buttons = [...document.querySelectorAll('button')].filter(b=>!b.disabled);
        const more = buttons.find(b=>/Загрузить ещ[её]/.test(b.innerText));
        if (!rows.length && Date.now()-begin>15000 && !retried) {interacted=false; retried=true;}
        if (Date.now()-clickedAt>18000) pending=-1;
        if (!interacted && (document.readyState==='complete'||Date.now()-begin>3000)) {
          const menu = buttons.find(b=>/Меню/.test(b.innerText));
          if (menu) menu.click();
          interacted=true;
        } else if (more && rows.length && rows.length>pending && clicks<20 && (interacted||Date.now()-begin>3000)) {
          clickedAt=Date.now(); pending=rows.length; clicks++; more.click();
        }
        await new Promise(resolve=>setTimeout(resolve,350));
      }
      return {rows,count,first,clicks};
    });
    console.log('[GOTOV timing]',navigated-started,result.first,result.clicks,Date.now()-navigated);

    const rows = result.rows.map(row => ({
      name: /аноним|anonymous|אנונימ|@|^\+?[\d\s()-]{8,}$/i.test(normalize(row.name)) ? 'Анонимный даритель' : normalize(row.name),
      amount: Number(row.amount),
      date: row.date
    }));
    if (!rows.length) throw new Error('Public donation list was empty');
    if (rows.length !== result.count || rows.some(r=>!Number.isSafeInteger(r.amount)||r.amount<=0)) throw new Error(`Loaded ${rows.length} of ${result.count} public donations`);

    snapshot = {
      source: SOURCE_URL,
      count: result.count || rows.length,
      rows,
      total: rows.reduce((sum, row) => sum + row.amount, 0),
      updatedAt: new Date().toISOString(),
      status: 'ok',
      error: null
    };
    failures = 0;
    console.log('[GOTOV sync]',snapshot.updatedAt,snapshot.count,'rows in',Date.now()-started,'ms');
  } catch (error) {
    retryAfter = Math.max(retryAfter, Date.now()+Math.min(900_000, 30_000*2**failures++));
    snapshot = { ...snapshot, status: snapshot.rows.length ? 'stale' : 'error', error: 'Source unavailable' };
    console.error('[GOTOV sync]', error.message);
  } finally {
    for (const notify of waiting) notify();
    if (page) await page.close().catch(()=>{});
    if (browser && (failures || ++browserRuns >= 12 || Date.now()-lastViewer>70_000)) {
      await browser.close().catch(() => {});
      browser = null; browserRuns = 0;
    }
    scraping = false;
  }
}

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0 }));
app.get('/api/donations', (req, res) => {
  lastViewer = Date.now();
  res.set('Cache-Control', 'no-store');
  if (req.query.since !== (snapshot.updatedAt || 'starting') || req.query.state !== snapshot.status || waiting.size >= 500) return res.json(snapshot);
  const cleanup = () => {clearTimeout(timer); waiting.delete(notify)};
  const notify = () => {cleanup(); res.json(snapshot)};
  const timer = setTimeout(()=>{cleanup(); res.status(204).end()},17_000);
  waiting.add(notify);
  res.once('close',cleanup);
});
app.get('/healthz', (_req, res) => res.status(snapshot.rows.length ? 200 : 503).json({ status: snapshot.status, count: snapshot.count }));

app.listen(PORT, () => {
  console.log(`MAOR screen listening on ${PORT}`);
  scrape();
  setInterval(()=>{
    const now = Date.now();
    if (now>=retryAfter && now-started>=(now-lastViewer<70_000 ? ACTIVE_MS : IDLE_MS)) scrape();
  },1000).unref();
});
