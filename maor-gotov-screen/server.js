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
    if(!excelVerified){
      const donors=listForExcel(),cfg={changes:[],extra:[],view:'מפת תרומות',mode:'פעילים',roll:'רגילה',names:'מוסתרים'};
      try{
        const projection=buildEvent(cfg,donors);
        console.log('[Excel ready]',projection.count,projection.total,'privacy',projection.rows.every(d=>d.name===anonymous),
          digest(JSON.stringify(donors.map(d=>JSON.stringify([d.name,d.amount])).sort())).slice(0,24));
        excelVerified=true;
      }catch{console.error('[Excel ready] incompatible source')}
    }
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

// Excel controls only the separate event screen. The public feed and raffle are unchanged.
const crypto = require('node:crypto');
const digest = v=>crypto.createHash('sha256').update(v).digest('hex');
const operatorHash='5da65736f28de13057003c18c96bfb59e3038cc2b0fc45926fdb2c49f40bf1b4';
function listForExcel() {
 const seen = new Map();
 return snapshot.rows.map(({name,amount,date})=>{
  const key=JSON.stringify([SOURCE_URL,name,amount,date]);
  const occ=(seen.get(key)||0)+1;seen.set(key,occ);
  return {id:'M'+digest(key+'#'+occ).slice(0,14),name,amount,date};
 });
}
function gate(req,res,next){
 res.set('Cache-Control','no-store');
 req.sheets=digest(req.get('X-Maor-Key')||'')==='b9234059e67bae642b6e99035074a4639528890ae9d696c2bdb85bc4d5aae158';
 if (!req.sheets && digest(req.get('X-Maor-Key')||'')!==operatorHash) return res.sendStatus(403);
 next();
}
const rooms=new Map(); let excelVerified=false;
const anonymous='Анонимно';
function buildEvent(cfg,source){
 const choices=(s,a)=>{if(!a.includes(s))throw Error('בחירה לא תקינה');return s};
 const amount=n=>{if(!Number.isSafeInteger(n)||n<1||n>1e9)throw Error('הסכום חייב להיות מספר שלם וחיובי');return n};
 function nameFor(name){
  if(typeof name!=='string'||name.length>80||/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(name))throw Error('בדוק את השם להקרנה');
  return !name.trim()||/аноним|anonymous|אנונימ|@|\d[\d ()-]{7}/i.test(name)?anonymous:name.trim();
 }
 const poster=choices(cfg.view,['כרזה','מפת תרומות'])==='כרזה';
 const hiddenNames=choices(cfg.names,['מוסתרים','גלויים'])==='מוסתרים';
 const rollMs={'רגילה':3800,'איטית':6800,'עצירה':0}[choices(cfg.roll,['רגילה','איטית','עצירה'])];
 const raw=choices(cfg.mode,['פעילים','מקור בלבד'])==='מקור בלבד';
 if(!Array.isArray(cfg.changes)||cfg.changes.length>500||!Array.isArray(cfg.extra)||cfg.extra.length>100)throw Error('רשימה לא תקינה');
 const ids=new Set(source.map(d=>d.id)),changes=new Map();
 if(!raw) for(const d of cfg.changes){
   if(!ids.has(d.id)||changes.has(d.id))throw Error('תיקון עם מזהה חסר או כפול');
   choices(d.mode,['','להציג','להסתיר','אנונימי']);
   if(d.amount!=null)amount(d.amount);
   changes.set(d.id,d);
 }
 const rows=[];
 for(const item of source){
   const d=changes.get(item.id)||{};
   if(d.mode==='להסתיר')continue;
   const name=hiddenNames||d.mode==='אנונימי'||nameFor(item.name)===anonymous?anonymous:nameFor(d.name||item.name);
   rows.push({name,amount:d.amount??item.amount});
 }
 if(!raw)for(const d of cfg.extra) rows.push({name:hiddenNames?anonymous:nameFor(d.name),amount:amount(d.amount)});
 return {source:SOURCE_URL,status:snapshot.status,updatedAt:snapshot.updatedAt,
   rollMs,poster,hiddenNames,edited:!raw&&(changes.size+cfg.extra.length)>0,
   rows,count:rows.length,total:rows.reduce((n,r)=>n+r.amount,0)};
}
app.get('/api/excel/source',gate,(_req,res)=>{
 lastViewer=Date.now();
 if(!snapshot.rows.length)return res.status(503).send('Waiting for GOTOV');
 const rows=listForExcel();
 if(_req.get('X-Maor-Format')==='text'){
   const words=[SOURCE_URL,snapshot.status,snapshot.updatedAt,rows.length,snapshot.total];
   return res.type('text/plain').send([words.join('\t'),...rows.map(({id,name,amount})=>[id,amount,encodeURIComponent(name)].join('\t'))].join('\n'));
 }
 res.json({source:SOURCE_URL,rows,updatedAt:snapshot.updatedAt,status:snapshot.status});
});
app.post('/api/excel/publish',gate,express.json({limit:'240kb'}),(req,res)=>{
 lastViewer=Date.now();
 const cfg=req.body;
 if(!/^[a-f0-9]{32}$/.test(cfg.room||'')||cfg.source!==SOURCE_URL)return res.sendStatus(400);
 if ((digest(cfg.room)==='320534fdb22141af0430bac5e2688f858eec41c8e029160f6851012f920dd65b')!==!!req.sheets)return res.sendStatus(403);
 if(req.sheets && cfg.stop===true){rooms.delete(cfg.room);return res.json({stopped:true})}
 if(!snapshot.rows.length)return res.status(503).json({error:'ממתין לטעינה מ־GOTOV'});
 if(!rooms.has(cfg.room)&&rooms.size>=20)return res.sendStatus(429);
 const source=listForExcel();
 if (!Array.isArray(cfg.ids)||cfg.ids.length!==source.length||JSON.stringify(cfg.ids.slice().sort())!==JSON.stringify(source.map(x=>x.id).sort()))return res.status(409).json({error:'יש לרענן את נתוני המקור באקסל'});
 try{
  const payload=buildEvent(cfg,source);payload.sheets=!!req.sheets;
  if(payload.total!==cfg.total)throw Error('הסכום באקסל שונה מהסכום המחושב');
  const prev=rooms.get(cfg.room),revision=digest(JSON.stringify(payload));
  rooms.set(cfg.room,{payload,revision,time:Date.now(),seen:prev?.seen||0});
  res.json({count:payload.count,total:payload.total,viewing:!!prev&&Date.now()-prev.seen<12000});
 }catch(e){res.status(422).json({error:e.message})}
});
app.get('/api/excel/view',(req,res)=>{
 res.set('Cache-Control','no-store');
 const room=rooms.get(req.get('X-Maor-Room'));
 if(!room||Date.now()-room.time>(room.payload.sheets?200000:25000))return res.status(204).end();
 room.seen=Date.now();
 if(req.get('X-Maor-Revision')===room.revision)return res.json({same:true});
 if(room.payload.poster)return res.json({...room.payload,rows:[],count:0,total:0,revision:room.revision});
 res.json({...room.payload,revision:room.revision});
});
setInterval(()=>{for(const [k,r] of rooms)if(Date.now()-r.time>(r.payload.sheets?250000:120000))rooms.delete(k)},30000).unref();

app.get('/event',(_req,res)=>{res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});const html=require('node:fs').readFileSync(path.join(__dirname,'public/index.html'),'utf8');
if(!html.includes('draw();sync();'))return res.sendStatus(503);res.type('html').send(html.replace('/3800,order.length','/pace,order.length').replace('draw();sync();',()=>"const room=location.hash.slice(1);\nlet revision='',pace=3800;\nconst cover=document.createElement('div');\ncover.style.cssText='position:fixed;inset:0;z-index:10;display:grid;place-items:center;background:#05162f';\ncover.innerHTML='<div class=\"flash-art\" style=\"width:min(100vw,205vh)\"></div>';\nconst label=document.createElement('span');label.style.cssText='position:absolute;bottom:1em;color:#ffe19a';cover.append(label);\ndocument.body.append(cover);cover.ondblclick=()=>$('full').click();\n$('names').removeAttribute('title');$('names').hidden=true;\nreel.onclick=null;reel.onkeydown=null;reel.removeAttribute('role');reel.removeAttribute('title');reel.style.cursor='auto';\ndocument.querySelector('.raffle-link')?.remove();\nfunction standby(msg){document.querySelector('main').inert=true;cover.style.display='grid';label.textContent=msg}\nlet lastSeen=0;\nasync function eventPoll(){\n const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);\n try{\n   const res=await fetch('/api/excel/view',{headers:{'X-Maor-Room':room,'X-Maor-Revision':revision},signal:controller.signal,cache:'no-store'});\n   if(!res.ok||res.status===204)throw Error();\n   const d=await res.json();\n   lastSeen=performance.now();\n   if(d.same)return;\n   if(d.source!==$('campaign').href||d.rows.length!==d.count||d.total!==d.rows.reduce((n,r)=>n+r.amount,0))throw Error();\n   const old=previous;\n   previous=d;\n   hidden=d.hiddenNames;paused=d.rollMs===0;pace=d.rollMs||3800;\n   $('total').textContent=fmt(d.total);$('count').textContent=d.count;\n   document.querySelector('.stats .kicker').textContent=d.edited?'На экране':'Собрано';\n   if(!d.count){order=[];tiles.clear();board.replaceChildren();reel.style.visibility='hidden'}\n   else{reel.style.visibility='visible';if(!old||JSON.stringify(d.rows)!==JSON.stringify(old.rows))draw()}\n   const fresh=d.status==='ok'&&(Date.parse(res.headers.get('Date'))-Date.parse(d.updatedAt))<120000;\n   $('status').classList.toggle('warn',!fresh);\n   $('status').textContent=(d.sheets?'Sheets':'Excel')+' · '+(d.edited?'с правками':'GOTOV')+(fresh?'':' · GOTOV без связи');\n   if(d.poster)standby('');else {document.querySelector('main').inert=false;cover.style.display='none'};\n   if(old&&!d.poster&&!old.poster&&d.count>old.count&&d.total>old.total)celebrate(d.total-old.total);\n   revision=d.revision;\n }catch{\n   revision='';\n   if(!previous||performance.now()-lastSeen>12000)standby('Ожидаем связь с таблицей');\n }finally{clearTimeout(timer);setTimeout(eventPoll,1750)}\n}\nif(/^[a-f0-9]{32}$/.test(room)){standby('Подключение к таблице…');eventPoll()}\nelse standby('Откройте ссылку на экран из таблицы');\nwindow.addEventListener('hashchange',()=>location.reload());\n"));});
app.listen(PORT, () => {
  console.log(`MAOR screen listening on ${PORT}`);
  scrape();
  setInterval(()=>{
    const now = Date.now();
    if (now>=retryAfter && now-started>=(now-lastViewer<70_000 ? ACTIVE_MS : IDLE_MS)) scrape();
  },1000).unref();
});
