const express = require('express');
const puppeteer = require('puppeteer');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const SOURCE_URL = 'https://gotov.org/charity/maor-kaparot';
const REFRESH_MS = Math.max(60_000, Number(process.env.REFRESH_MS || 120_000));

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
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      ...(process.env.PUPPETEER_EXECUTABLE_PATH ? { executablePath: process.env.PUPPETEER_EXECUTABLE_PATH } : {}),
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
    });
    const page = await browser.newPage();
    await page.setViewport({ width: 1365, height: 1000 });
    await page.setUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36 MAOR-public-display/1.0');
    await page.goto(SOURCE_URL, { waitUntil: 'domcontentloaded', timeout: 45_000 });

    // GOTOV hydrates the public donation feed after the first interaction.
    await page.evaluate(() => {
      const menu = [...document.querySelectorAll('button')].find(b => /Меню/.test(b.innerText || ''));
      if (menu) menu.click();
    });
    const countVisibleRows = () => page.evaluate(() => {
      const lines = document.body.innerText.split(/\n+/).map(v => v.replace(/\u00a0/g, ' ').trim()).filter(Boolean);
      let count = 0;
      for (let i = 1; i < lines.length - 1; i += 1) {
        if (/^[\d ]+\s*₽$/.test(lines[i]) && /^\d{2}\.\d{2}\.\d{4}$/.test(lines[i + 1])) count += 1;
      }
      return count;
    });
    await page.waitForFunction(() => /Загрузить еще/.test(document.body.innerText) || /Пожертвований\s*[—-]\s*\d+/.test(document.body.innerText), { timeout: 20_000 });
    await new Promise(resolve => setTimeout(resolve, 800));

    for (let i = 0; i < 20; i += 1) {
      const before = await countVisibleRows();
      const clicked = await page.evaluate(() => {
        const button = [...document.querySelectorAll('button')].find(b => /Загрузить еще/.test(b.innerText || '') && !b.disabled);
        if (!button) return false;
        button.click();
        return true;
      });
      if (!clicked) break;
      await page.waitForFunction(previous => {
        const lines = document.body.innerText.split(/\n+/).map(v => v.replace(/\u00a0/g, ' ').trim()).filter(Boolean);
        let current = 0;
        for (let j = 1; j < lines.length - 1; j += 1) {
          if (/^[\d ]+\s*₽$/.test(lines[j]) && /^\d{2}\.\d{2}\.\d{4}$/.test(lines[j + 1])) current += 1;
        }
        const more = [...document.querySelectorAll('button')].some(b => /Загрузить еще/.test(b.innerText || ''));
        return current > previous || !more;
      }, { timeout: 10_000 }, before).catch(() => {});
    }

    const result = await page.evaluate(() => {
      const clean = value => String(value || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
      const lines = document.body.innerText.split(/\n+/).map(clean).filter(Boolean);
      const rows = [];
      for (let i = 1; i < lines.length - 1; i += 1) {
        if (/^[\d ]+\s*₽$/.test(lines[i]) && /^\d{2}\.\d{2}\.\d{4}$/.test(lines[i + 1])) {
          rows.push({ name: lines[i - 1], amount: Number(lines[i].replace(/[^\d]/g, '')), date: lines[i + 1] });
        }
      }
      const pageText = clean(document.body.innerText);
      const countMatch = pageText.match(/Пожертвований\s*[—-]\s*(\d+)/);
      return { rows, count: countMatch ? Number(countMatch[1]) : rows.length };
    });

    const rows = result.rows.map(row => ({
      name: /Анонимный пользователь/i.test(normalize(row.name)) ? 'Анонимный даритель' : normalize(row.name),
      amount: Number(row.amount),
      date: row.date
    }));
    if (!rows.length) throw new Error('Public donation list was empty');
    if (result.count && rows.length < result.count) throw new Error(`Loaded ${rows.length} of ${result.count} public donations`);

    snapshot = {
      source: SOURCE_URL,
      count: result.count || rows.length,
      rows,
      total: rows.reduce((sum, row) => sum + row.amount, 0),
      updatedAt: new Date().toISOString(),
      status: 'ok',
      error: null
    };
  } catch (error) {
    snapshot = { ...snapshot, status: snapshot.rows.length ? 'stale' : 'error', error: error.message };
    console.error('[GOTOV sync]', error.message);
  } finally {
    if (browser) await browser.close().catch(() => {});
    scraping = false;
  }
}

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public'), { maxAge: '5m' }));
app.get('/api/donations', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(snapshot);
});
app.get('/healthz', (_req, res) => res.status(snapshot.rows.length ? 200 : 503).json({ status: snapshot.status, count: snapshot.count }));

app.listen(PORT, () => {
  console.log(`MAOR screen listening on ${PORT}`);
  scrape();
  setInterval(scrape, REFRESH_MS).unref();
});
