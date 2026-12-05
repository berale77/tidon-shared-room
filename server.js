'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const QR=require('./vendor/QRCode'), ECC=require('./vendor/QRCode/QRErrorCorrectLevel');
const TTL=2*60*60*1000, rooms=new Map(), limits=new Map();
const assets={ '/':['index.html','text/html; charset=utf-8'], '/shared.js':['shared.js','text/javascript; charset=utf-8'], '/shared.css':['shared.css','text/css; charset=utf-8']};
const token=()=>crypto.randomBytes(24).toString('hex');
function json(res,status,data){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
function room(code,rid){const r=rooms.get(code);if(!r||r.expires<=Date.now()||(rid&&rid!==r.rid))return null;return r;}
function view(r,host){return {code:r.code,rid:r.rid,expires:r.expires,epoch:r.epoch,round:r.round,open:r.open,players:r.players,count:Object.keys(r.votes).length,scanners:[...r.clients].filter(c=>!c.host).length,...(host?{votes:r.votes}:{})};}
function send(c,event,data){if(!c.res.destroyed)c.res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);}
function broadcast(r){for(const c of r.clients)send(c,'state',view(r,c.host));}
function expire(r){rooms.delete(r.code);for(const c of r.clients){send(c,'expired',{});c.res.end();}r.clients.clear();}
function rate(req,key,max,windowMs){const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',').pop().trim();const k=key+':'+ip;let x=limits.get(k);if(!x||x.until<Date.now())limits.set(k,x={n:0,until:Date.now()+windowMs});return ++x.n<=max;}
async function body(req){let s='';for await(const c of req){s+=c;if(s.length>16000)throw Error('large');}return JSON.parse(s||'{}');}

const lockedPrintPdfs=new Map();
function cardsPdf(large=false){
 if(lockedPrintPdfs.has(large))return lockedPrintPdfs.get(large);
 const html=fs.readFileSync(path.join(__dirname,'public','index.html'),'utf8');
 const qr=JSON.parse(html.match(/(?:const|let|var) donutQR\s*=\s*(\[[^\n]*?\]);/)[1]);
 const people=JSON.parse(html.match(/const LOCKED_PEOPLE=(\[[^\n]*?\]);/)[1]);
 const cards=people.flatMap(p=>[1,2,3].map(n=>({label:p.name,n,m:qr[p.id*3+n-1]})));
 if(cards.length!==123||cards.some(c=>!/^[01]{841}$/.test(c.m)||!/^\d+$/.test(c.label)))throw Error('Invalid locked deck');
 const pdfBuffer=Buffer.from((function buildPDF(cards){
 const objects=['','<< /Type /Catalog /Pages 2 0 R >>','','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>'];
 const kids=[],fmt=n=>Number(n.toFixed(3)).toString();
 const cols=large?2:3,rows=large?2:3,perPage=cols*rows;
 for(let offset=0;offset<cards.length;offset+=perPage){
 let stream='1 1 1 rg 0 0 595.276 841.89 re f\n';
 cards.slice(offset,offset+perPage).forEach((c,i)=>{
 const col=i%cols,row=Math.floor(i/cols),cw=large?284:190,ch=large?398:270;
 const x=(large?12:11)+col*(cw+2),y=841.89-(large?20:12)-(row+1)*(ch+2);
 // The existing 29x29 matrix already includes a four-module quiet zone.
 const size=large?276:184,mod=size/29,ox=x+(cw-size)/2,oy=y+(ch-size)/2;
 const stripe=large?42:33,labelSize=large?30:23;
 const color=['0.13 0.39 0.85','0.07 0.52 0.23','0.83 0.15 0.23'][c.n-1];
 stream+=`${color} RG 1.5 w ${x} ${fmt(y)} ${cw} ${ch} re S\n${color} rg ${fmt(x+1)} ${fmt(y+ch-stripe-1)} ${cw-2} ${stripe} re f\n0 0 0 rg\n`;
 for(let r=0;r<29;r++){for(let j=0;j<29;){if(c.m[r*29+j]!=='1'){j++;continue;}let k=j+1;while(k<29&&c.m[r*29+k]==='1')k++;stream+=`${fmt(ox+j*mod)} ${fmt(oy+(28-r)*mod)} ${fmt((k-j)*mod)} ${fmt(mod)} re\n`;j=k;}}
 stream+=`f\n${color} rg BT /F1 ${labelSize} Tf ${fmt(x+(cw-labelSize*3.1)/2)} ${fmt(y+(large?23:14))} Td (${c.label} / ${c.n}) Tj ET\n`;
 });
 const page=objects.length,cont=page+1;kids.push(page+' 0 R');
 objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.276 841.89] /Resources << /Font << /F1 3 0 R >> >> /Contents ${cont} 0 R >>`,`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
 }
 objects[2]=`<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`;
 let pdf='%PDF-1.4\n',offsets=[0];for(let i=1;i<objects.length;i++){offsets.push(pdf.length);pdf+=`${i} 0 obj\n${objects[i]}\nendobj\n`;}
 const xref=pdf.length;pdf+=`xref\n0 ${objects.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
 return pdf;
})(cards),'ascii');
 lockedPrintPdfs.set(large,pdfBuffer);
 return pdfBuffer;
}

function hanukkahPlayer(){
 const params=new URLSearchParams(location.search);
 if(params.has('room')||params.has('scan'))return;
 const songs=[{"name":"מחרוזת דאנס חנוכה – מענדל דייטש","url":"/music/hanukkah-1.mp3","credit":"מענדל דייטש · לשימוש בתי חב״ד ושלוחים","source":"https://chabad.info/musicnews/637258/","direct":"https://chabad.info/wp-content/uploads/2020/12/02-12-2020-12-28-54-%D7%9E%D7%A2%D7%A0%D7%93%D7%9C-%D7%93%D7%99%D7%99%D7%98%D7%A9-%D7%9E%D7%97%D7%A8%D7%95%D7%96%D7%AA-%D7%93%D7%90%D7%A0%D7%A1-%D7%97%D7%A0%D7%95%D7%9B%D7%94.mp3"},{"name":"מחרוזת חנוכה חסידית – ישראליק בש וזבולון נתנוב (טעימה)","url":"/music/hanukkah-2.mp3","credit":"ישראליק בש וזבולון נתנוב · מחרוזת לבתי חב״ד","source":"https://chabad.info/musicnews/640980/","direct":"https://chabad.info/wp-content/uploads/2020/12/16-12-2020-11-25-28-%D7%97%D7%91%D7%93.mp3"}];
 let list=songs.slice(),idx=0,started=false,enabled=true,failed=0,loading=false,localUrls=[],generation=0,pending=false,volume=65;
 try{enabled=localStorage.getItem('tidonMusicEnabled')!=='0';const stored=localStorage.getItem('tidonMusicVolume');if(stored!==null&&Number.isFinite(+stored))volume=Math.max(0,Math.min(100,+stored));}catch{}
 const a=new Audio();a.preload='auto';a.volume=.4;let retryTimer=0,attempt=0,direct=false,lastError=0;
 const box=document.createElement('aside');box.id='hanukkahMusic';box.dir='rtl';box.setAttribute('aria-label','מוזיקת חנוכה');
 box.innerHTML='<div class="tidonMusicRow"><button type="button" id="tidonMusicToggle"></button><button type="button" id="tidonMusicNext" aria-label="שיר הבא" title="שיר הבא">⏭</button><input id="tidonMusicVolume" type="range" min="0" max="100" aria-label="עוצמת מוזיקת הרקע"><button type="button" id="tidonMusicFiles" title="בחר קובצי שמע מהמחשב">＋ MP3</button></div><div class="tidonMusicRow"><span id="tidonMusicName"></span><a id="tidonMusicCredit" target="_blank" rel="noopener noreferrer">מקור</a><button type="button" id="tidonMusicReset" hidden>שירי חנוכה</button></div><input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" multiple hidden><div id="tidonMusicStatus" role="status" aria-live="polite"></div>';
 const style=document.createElement('style');style.textContent='#hanukkahMusic{position:fixed;bottom:max(12px,env(safe-area-inset-bottom));left:12px;z-index:90;max-width:calc(100vw - 24px);background:#30213f;color:#fff;border:1px solid #ffffff55;padding:8px 12px;border-radius:16px;box-shadow:0 4px 20px #0005;font-size:12px}#hanukkahMusic[hidden],#hanukkahMusic [hidden]{display:none!important}.tidonMusicRow{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.tidonMusicRow button{background:#493653;border-radius:8px;padding:5px 8px;color:white;min-height:32px}.tidonMusicRow a{color:#fce68a}#tidonMusicName{max-width:225px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#tidonMusicStatus{font-size:11px;color:#ddd}#tidonMusicVolume{width:62px;accent-color:#ffe16b}@media print{#hanukkahMusic{display:none!important}}';
 document.head.append(style);document.body.append(box);
 const q=id=>box.querySelector('#'+id),toggle=q('tidonMusicToggle'),next=q('tidonMusicNext'),range=q('tidonMusicVolume'),name=q('tidonMusicName'),credit=q('tidonMusicCredit'),status=q('tidonMusicStatus'),input=box.querySelector('input[type=file]'),reset=q('tidonMusicReset');
 range.value=String(volume);
 function remember(){try{localStorage.setItem('tidonMusicEnabled',enabled?'1':'0');localStorage.setItem('tidonMusicVolume',String(volume));}catch{}}
 function show(){toggle.textContent=enabled&&started?'♫ מוזיקה פעילה':'▶ הפעל מוזיקה';toggle.setAttribute('aria-pressed',String(enabled));const s=list[idx];name.textContent=s.name;credit.hidden=!s.source;if(s.source){credit.href=s.source;credit.title=s.credit;}else credit.removeAttribute('href');reset.hidden=list===songs||!localUrls.length;next.disabled=list.length<2;}
 function scanner(){const el=document.getElementById('scanner');return !!el&&!el.hidden;}
 function shouldPlay(){return enabled&&started&&!document.hidden&&!scanner();}
 function sync(gesture=false){
  box.hidden=scanner();
  let phase='';try{phase=S.page==='game'?(active()?.phase||''):'';}catch{}
  const target=volume/100*(phase==='count'?.16:phase==='photo'||phase==='scan'||phase==='review'?.35:.62);
  a.volume=gesture?target:Math.max(0,Math.min(1,a.volume+(target-a.volume)*.45));
  if(!shouldPlay()){if(!a.paused)a.pause();return;}
  if(!loading){load();return;}
  if(a.paused&&!pending&&!retryTimer&&gesture){if(a.error){load();}else play();}
 }
 function clearRetry(){if(retryTimer){clearTimeout(retryTimer);retryTimer=0;}}
 function play(){if(!shouldPlay()||pending||retryTimer)return;const g=generation;pending=true;let promise;try{promise=a.play();}catch(e){pending=false;onFailure(g,e);return;}Promise.resolve(promise).then(()=>{if(g!==generation)return;pending=false;failed=0;attempt=0;lastError=0;status.textContent='';if(!shouldPlay())a.pause();}).catch(e=>{if(g!==generation)return;pending=false;if(e.name==='NotAllowedError'){status.textContent='לחצו על הפעל מוזיקה';return;}if(e.name!=='AbortError')onFailure(g,e);});}
 function load(useDirect=false){clearRetry();generation++;pending=false;a.pause();loading=true;direct=useDirect;const track=list[idx];a.src=useDirect&&track.direct?track.direct:track.url;a.loop=list.length===1;show();status.textContent='טוען מוזיקה…';if(shouldPlay())play();}
 function onFailure(g){if(g!==generation||retryTimer)return;const now=Date.now();if(now-lastError<250)return;lastError=now;pending=false;const track=list[idx];if(!direct&&track.direct){load(true);return;}failed++;if(failed<list.length){idx=(idx+1)%list.length;load();return;}failed=0;attempt++;status.textContent='מנסה לחדש את המוזיקה… אפשר גם לבחור MP3';retryTimer=setTimeout(()=>{retryTimer=0;if(shouldPlay()){idx=0;load();}},Math.min(15000,3000*attempt));}
 function advance(){clearRetry();failed=attempt=0;idx=(idx+1)%list.length;load();}
 a.addEventListener('ended',advance);
 a.addEventListener('error',()=>{if(loading&&!pending&&shouldPlay())onFailure(generation);});
 a.addEventListener('playing',()=>{status.textContent='';attempt=failed=0;});
 a.addEventListener('waiting',()=>{if(shouldPlay())status.textContent='טוען מוזיקה…';});
 toggle.addEventListener('click',()=>{if(enabled&&started&&!a.paused&&!retryTimer){enabled=false;clearRetry();a.pause();}else{enabled=started=true;failed=attempt=lastError=0;clearRetry();if(!loading||a.error)load();else play();}remember();show();sync(true);});
 next.addEventListener('click',()=>{started=true;enabled=true;failed=attempt=lastError=0;remember();advance();sync(true);});
 range.addEventListener('input',()=>{volume=+range.value;remember();started=true;sync(true);});
 q('tidonMusicFiles').addEventListener('click',()=>input.click());
 function release(){for(const u of localUrls)URL.revokeObjectURL(u);localUrls=[];}
 input.addEventListener('change',()=>{const files=[...input.files];if(!files.length)return;a.pause();release();list=files.map(file=>{const url=URL.createObjectURL(file);localUrls.push(url);return{name:file.name,url};});idx=0;failed=0;enabled=started=true;remember();load();sync(true);});
 reset.addEventListener('click',()=>{a.pause();release();list=songs.slice();idx=0;failed=0;enabled=started=true;remember();load();sync(true);});
 document.addEventListener('click',e=>{if(!box.contains(e.target)&&!scanner()){if(!started){started=true;show();}sync(true);}},{passive:true});
 document.addEventListener('visibilitychange',()=>{sync(true);});
 window.addEventListener('pagehide',()=>a.pause());
 let wasAllowed=false;setInterval(()=>{const allowed=shouldPlay();sync(allowed&&!wasAllowed);wasAllowed=allowed;},250);
 show();sync();
}

const hanukkahSources=["https://chabad.info/wp-content/uploads/2020/12/02-12-2020-12-28-54-%D7%9E%D7%A2%D7%A0%D7%93%D7%9C-%D7%93%D7%99%D7%99%D7%98%D7%A9-%D7%9E%D7%97%D7%A8%D7%95%D7%96%D7%AA-%D7%93%D7%90%D7%A0%D7%A1-%D7%97%D7%A0%D7%95%D7%9B%D7%94.mp3","https://chabad.info/wp-content/uploads/2020/12/16-12-2020-11-25-28-%D7%97%D7%91%D7%93.mp3"];
async function streamHanukkah(req,res,index){
 const url=hanukkahSources[index];
 if(!url)return json(res,404,{error:'Music not found'});
 const headers={'Accept':'audio/mpeg, audio/*;q=0.9, */*;q=0.1','User-Agent':'Mozilla/5.0','Referer':'https://chabad.info/'};
 if(req.headers.range&&/^bytes=\d*-\d*$/.test(req.headers.range))headers.Range=req.headers.range;
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),25000);
 res.once('close',()=>controller.abort());
 try{
  const upstream=await fetch(url,{headers,signal:controller.signal,redirect:'follow'});
  const type=upstream.headers.get('content-type')||'';
  if(![200,206].includes(upstream.status)||!/^(audio\/|application\/(octet-stream|force-download|download))/.test(type)){await upstream.body?.cancel();clearTimeout(timeout);return json(res,502,{error:'Music source unavailable',status:upstream.status});}
  clearTimeout(timeout);
  const out={'Content-Type':'audio/mpeg','Cache-Control':'private, max-age=3600'};
  for(const key of ['content-length','content-range','accept-ranges']){const value=upstream.headers.get(key);if(value&&!upstream.headers.get('content-encoding'))out[key]=value;}
  res.writeHead(upstream.status,out);
  if(!upstream.body)return res.end();
  await require('node:stream/promises').pipeline(require('node:stream').Readable.fromWeb(upstream.body),res);
 }catch(e){clearTimeout(timeout);if(!res.headersSent&&!res.destroyed)json(res,502,{error:'Music source unavailable'});else if(!res.destroyed)res.destroy();}
}

const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost');const p=u.pathname;
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(self), microphone=()');
 const musicMatch=p.match(/^\/music\/hanukkah-([12])\.mp3$/);if(req.method==='GET'&&musicMatch)return await streamHanukkah(req,res,Number(musicMatch[1])-1);
 if(req.method==='GET'&&p==='/cards.pdf'){const data=cardsPdf(u.searchParams.get('size')==='large');res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':u.searchParams.has('download')?'attachment; filename="tidon-cards.pdf"':'inline; filename="tidon-cards.pdf"','Content-Length':data.length,'Cache-Control':'no-store'});return res.end(data);}
 if(req.method==='GET'&&assets[p]){const [f,type]=assets[p];let data=fs.readFileSync(path.join(__dirname,'public',f));if(p==='/'){data=data.toString('utf8').replace(/\(\(\)=>\{const a=new Audio\('(data:audio\/mpeg;base64,[A-Za-z0-9+/=]+)'\);a\.loop=true;[\s\S]*?(?=<\/script>)/,()=> '('+hanukkahPlayer.toString()+')();');}res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});return res.end(data);}
 if(p==='/health')return json(res,200,{ok:true});
 if(p==='/api/rooms'&&req.method==='POST'){
  if(!rate(req,'create',30,60000)||rooms.size>=500)return json(res,429,{error:'יותר מדי חדרים. נסו שוב מאוחר יותר.'});
  let code;do{code=String(crypto.randomInt(1000,10000));}while(rooms.has(code));
  const r={code,rid:token(),host:token(),expires:Date.now()+TTL,epoch:'',round:0,open:false,players:[],votes:{},clients:new Set(),seq:0};rooms.set(code,r);setTimeout(()=>{if(rooms.get(code)===r)expire(r);},TTL).unref();return json(res,201,{...view(r,true),host:r.host});
 }
 const m=p.match(/^\/api\/rooms\/(\d{4})\/(join|events|state|votes|close|qr)$/);if(!m)return json(res,404,{error:'לא נמצא'});
 const [,code,op]=m;
 if(op==='join'&&req.method==='GET'){
  if(!rate(req,'join',120,60000))return json(res,429,{error:'יותר מדי ניסיונות. נסו שוב.'});
  const r=room(code);return r?json(res,200,view(r,false)):json(res,404,{error:'החדר לא נמצא או שפג תוקפו.'});
 }
 if(op==='qr'&&req.method==='GET'){
  if(!room(code))return json(res,404,{error:'חדר לא נמצא'});
  // Use the browser's own origin, not a remote QR service. Only encode a matching HTTP(S) URL.
  const origin=u.searchParams.get('origin');let base;try{base=new URL(origin);if(!['http:','https:'].includes(base.protocol)||base.origin!==origin||origin.length>200)throw Error();}catch{return json(res,400,{error:'כתובת לא תקינה'});}
  const q=new QR(-1,ECC.M);q.addData(base.origin+'/?room='+code);q.make();const n=q.getModuleCount();let d='';for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(q.isDark(y,x))d+=`M${x+4} ${y+4}h1v1h-1z`;
  res.writeHead(200,{'Content-Type':'image/svg+xml','Cache-Control':'no-store'});return res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n+8} ${n+8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="${d}" fill="black"/></svg>`);
 }
 if(op==='events'&&req.method==='GET'){
  const r=room(code,u.searchParams.get('rid'));if(!r||!u.searchParams.get('rid'))return json(res,404,{error:'חדר לא נמצא'});
  const host=u.searchParams.get('host')===r.host;if(r.clients.size>=150)return json(res,429,{error:'יותר מדי חיבורים'});
  res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});res.flushHeaders();res.write('retry: 1500\n\n');
  const c={res,host};r.clients.add(c);broadcast(r);res.on('close',()=>{r.clients.delete(c);broadcast(r);});return;
 }
 if(req.method!=='POST')return json(res,405,{error:'פעולה לא נתמכת'});
 const b=await body(req),r=room(code,b.rid);if(!r||!b.rid)return json(res,404,{error:'החדר לא נמצא או שפג תוקפו.'});
 if(op==='state'||op==='close'){
  if(req.headers.authorization!=='Bearer '+r.host)return json(res,403,{error:'רק המנחה יכול לבצע פעולה זו'});
  if(op==='close'){expire(r);return json(res,200,{ok:true});}
  if(!Number.isSafeInteger(b.seq)||b.seq<1||typeof b.epoch!=='string'||b.epoch.length>150||!Number.isInteger(b.round)||b.round<0||!Array.isArray(b.players)||b.players.length>120||b.players.some(x=>!Number.isInteger(x)||x<0||x>=120)||new Set(b.players).size!==b.players.length||typeof b.open!=='boolean')return json(res,400,{error:'מצב לא תקין'});
  if(b.seq<=r.seq)return json(res,200,view(r,true));
  if(r.epoch!==b.epoch)r.votes={};r.seq=b.seq;r.epoch=b.epoch;r.round=b.round;r.players=b.players;r.open=b.open;broadcast(r);return json(res,200,view(r,true));
 }
 if(op==='votes'){
  if(!rate(req,'votes',500,60000))return json(res,429,{error:'יותר מדי סריקות'});
  if(!r.open||b.epoch!==r.epoch)return json(res,409,{error:'הסיבוב הסתיים או עוד לא נפתח.'});
  if(!Array.isArray(b.votes)||!b.votes.length||b.votes.length>120||b.votes.some(v=>!v||!r.players.includes(v.id)||![1,2,3].includes(v.answer)||Object.keys(v).some(k=>!['id','answer'].includes(k))))return json(res,400,{error:'תשובה לא תקינה'});
  let added=0;for(const v of b.votes)if(!Object.hasOwn(r.votes,v.id)){r.votes[v.id]=v.answer;added++;}
  if(added)broadcast(r);return json(res,200,{added,count:Object.keys(r.votes).length});
 }
 return json(res,404,{error:'לא נמצא'});
 }catch(e){if(!res.headersSent)json(res,400,{error:'בקשה לא תקינה'});else res.end();}});
setInterval(()=>{for(const r of rooms.values()){if(r.expires<=Date.now()){expire(r);continue;}for(const c of r.clients){if(!c.res.destroyed)c.res.write(': heartbeat\n\n');}}for(const [k,v] of limits)if(v.until<Date.now())limits.delete(k);},10000).unref();
server.listen(Number(process.env.PORT)||3000,'0.0.0.0',()=>console.log('Tidon shared room server listening'));
