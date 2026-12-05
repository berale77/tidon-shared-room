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
 // Original dance arrangement of the traditional, public-domain Maoz Tzur melody.
 function makeWav(){
  const sr=22050,beat=60/144;
  const phrases=[
   [[53,1],[48,1],[53,1],[58,1],[57,1],[55,1],[53,1],[60,1],[62,1],[55,1],[58,1],[57,1],[55,1],[53,3]],
   [[53,1],[48,1],[53,1],[58,1],[57,1],[55,1],[53,1],[60,1],[62,1],[55,1],[58,1],[57,1],[55,1],[53,3]],
   [[60,1],[60,1],[62,1],[64,1],[65,1],[60,1],[65,1],[64,1],[62,1],[60,1],[60,1],[58,1],[57,1],[58,1],[55,2]],
   [[57,1],[58,1],[60,1],[55,1],[57,1],[58,1],[57,1],[55,1],[53,1],[58,1],[57,1],[55,1],[53,1],[57,.5],[55,.5],[53,1],[53,1]]
  ];
  const bars=[53,53,60,53,53,53,60,53,53,53,58,60,53,58,60,53];
  const count=Math.round(64*beat*sr),mix=new Float32Array(count),tau=2*Math.PI;
  const hz=n=>440*Math.pow(2,(n-69)/12);
  function tone(at,d,n,v,kind){
   const start=Math.round(at*beat*sr),len=Math.min(count-start,Math.round(d*beat*sr)),freq=hz(n);
   for(let i=0;i<len;i++){const t=i/sr,p=t*freq*tau,env=Math.min(1,i/130,(len-i)/350)*Math.exp(-t*(kind===1?4:1.9));let w=kind===1?Math.sin(p)+.12*Math.sin(2*p):Math.sin(p+.13*Math.sin(p*2))+.28*Math.sin(2*p)+.13*Math.sin(3*p);mix[start+i]+=w*env*v;}
  }
  let pos=0;for(const phrase of phrases)for(const [n,d] of phrase){tone(pos,d*.88,n+12,.13,0);tone(pos,d*.8,n+24,.037,0);pos+=d;}
  let seed=3187;
  function noise(){seed=(Math.imul(seed,1664525)+1013904223)|0;return seed/2147483648;}
  function drum(at,kind){const start=Math.round(at*beat*sr),len=Math.min(count-start,Math.round((kind===0?.19:kind===1?.12:.045)*sr));let prev=0;for(let i=0;i<len;i++){const t=i/sr,n=noise(),w=kind===0?Math.sin(tau*(44*t+4.5*(1-Math.exp(-t*24)))):n-prev;prev=n;mix[start+i]+=w*Math.exp(-t*(kind===0?21:kind===1?32:75))*(kind===0?.23:kind===1?.07:.025);}}
  for(let b=0;b<64;b++){const root=bars[Math.floor(b/4)];tone(b,.77,root-24+(b%4===2?7:0),.15,1);drum(b,0);if(b%2===1)drum(b,1);drum(b+.5,2);drum(b,2);for(const n of [root,root+4,root+7])tone(b+.5,.43,n,.038,0);}
  const bytes=new ArrayBuffer(44+count*2),v=new DataView(bytes);const tag=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i));};
  tag(0,'RIFF');v.setUint32(4,36+count*2,true);tag(8,'WAVE');tag(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);tag(36,'data');v.setUint32(40,count*2,true);
  for(let i=0;i<count;i++){const env=Math.min(1,i/250,(count-i)/300);v.setInt16(44+2*i,Math.round(Math.max(-1,Math.min(1,mix[i]*env))*32767),true);}
  return bytes;
 }
 const builtIn={name:'מעוז צור – דאנס אינסטרומנטלי מובנה',url:null};
 const songs=[builtIn,{name:'מחרוזת חנוכה – מענדל דייטש',url:'/music/hanukkah-1.mp3',source:'https://chabad.info/musicnews/637258/'},{name:'מחרוזת חסידית – ישראליק בש וזבולון נתנוב',url:'/music/hanukkah-2.mp3',source:'https://chabad.info/musicnews/640980/'}];
 let list=songs.slice(),idx=0,on=false,touched=false,version=0,timeout=0,localUrls=[],vol=75;
 try{const x=localStorage.getItem('tidonMusicVolumeV2');if(x!==null&&Number.isFinite(+x))vol=Math.max(0,Math.min(100,+x));}catch{}
 const a=document.createElement('audio');a.preload='auto';a.loop=true;a.playsInline=true;a.setAttribute('playsinline','');
 const box=document.createElement('aside');box.id='hanukkahMusic';box.dir='rtl';
 box.innerHTML='<div class="tidonMusicRow"><button type="button" id="tidonMusicToggle">▶ הפעל מוזיקה</button><input id="tidonMusicVolume" type="range" min="0" max="100" aria-label="עוצמת מוזיקה"><button type="button" id="tidonMusicNext" title="שיר הבא">⏭</button><button type="button" id="tidonMusicFiles">＋ MP3</button></div><div class="tidonMusicRow"><select id="tidonMusicChoice" aria-label="בחירת מוזיקה"></select><a id="tidonMusicCredit" target="_blank" rel="noopener noreferrer" hidden>מקור</a></div><input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" multiple hidden><div id="tidonMusicStatus" role="status">לחיצה אחת להפעלה</div>';
 const style=document.createElement('style');style.textContent='#hanukkahMusic{position:fixed;bottom:max(12px,env(safe-area-inset-bottom));left:12px;z-index:90;max-width:calc(100vw - 24px);background:#30213f;color:white;border:1px solid #ffffff55;padding:9px 12px;border-radius:16px;box-shadow:0 4px 20px #0005;font-size:12px}#hanukkahMusic[hidden],#hanukkahMusic [hidden]{display:none!important}.tidonMusicRow{display:flex;align-items:center;gap:7px;flex-wrap:wrap}.tidonMusicRow button,.tidonMusicRow select{background:#493653;border-radius:8px;padding:6px;color:white;min-height:34px}.tidonMusicRow select{max-width:265px}#tidonMusicToggle{background:#ffe16b;color:#201a28;font-weight:800}#tidonMusicVolume{width:64px;accent-color:#ffe16b}#tidonMusicStatus{color:#ddd}#tidonMusicCredit{color:#ffe16b}@media print{#hanukkahMusic{display:none!important}}';
 document.head.append(style);document.body.append(box);box.append(a);
 const q=id=>box.querySelector('#'+id),toggle=q('tidonMusicToggle'),volume=q('tidonMusicVolume'),choice=q('tidonMusicChoice'),credit=q('tidonMusicCredit'),status=q('tidonMusicStatus'),input=box.querySelector('input[type=file]');
 volume.value=vol;function scanner(){return !!document.getElementById('scanner')&&!document.getElementById('scanner').hidden;}
 function update(){box.hidden=scanner();toggle.textContent=on?'⏸ עצור מוזיקה':'▶ הפעל מוזיקה';toggle.setAttribute('aria-pressed',String(on));choice.value=String(idx);credit.hidden=!list[idx].source;if(list[idx].source)credit.href=list[idx].source;}
 function choices(){choice.replaceChildren();list.forEach((s,i)=>{const o=document.createElement('option');o.value=i;o.textContent=s.name;choice.append(o);});update();}
 function prepare(){if(!builtIn.url)builtIn.url=URL.createObjectURL(new Blob([makeWav()],{type:'audio/wav'}));}
 function level(){let phase='';try{phase=S.page==='game'?(active()?.phase||''):'';}catch{}a.volume=vol/100*(phase==='count'?.40:phase==='photo'||phase==='scan'||phase==='review'?.75:1);}
 function clear(){clearTimeout(timeout);timeout=0;}
 function stop(){version++;clear();on=false;a.pause();status.textContent='מוזיקה כבויה';update();}
 function fallback(g){if(g!==version||!on)return;clear();if(idx===0){on=false;status.textContent='לחצו שוב להפעלת המוזיקה';update();return;}idx=0;start('המחרוזת לא נטענה – הוחלפה במעוז צור');}
 function start(message=''){
  if(scanner())return;try{prepare();}catch(e){status.textContent='לא ניתן ליצור שמע במכשיר זה';return;}
  touched=on=true;clear();const g=++version;const track=list[idx];if(a.getAttribute('src')!==track.url){a.src=track.url;a.load();}a.loop=idx===0||list.length===1;level();update();status.textContent=message||'טוען מוזיקה…';
  let p;try{p=a.play();}catch(e){fallback(g);return;}
  if(idx!==0)timeout=setTimeout(()=>{if(g===version&&on&&a.readyState<3)fallback(g);},6500);
  Promise.resolve(p).then(()=>{if(g!==version)return;clear();status.textContent=message||'♫ מתנגן';}).catch(e=>{if(g!==version)return;if(e.name==='NotAllowedError'){on=false;status.textContent='לחצו על הפעל מוזיקה';update();}else if(e.name!=='AbortError')fallback(g);});
 }
 toggle.onclick=()=>{touched=true;if(on)stop();else start();};
 q('tidonMusicNext').onclick=()=>{idx=(idx+1)%list.length;start();};
 choice.onchange=()=>{idx=Number(choice.value)||0;start();};
 volume.oninput=()=>{vol=+volume.value;try{localStorage.setItem('tidonMusicVolumeV2',String(vol));}catch{}level();};
 q('tidonMusicFiles').onclick=()=>input.click();
 input.onchange=()=>{const files=[...input.files];if(!files.length)return;a.pause();localUrls.forEach(u=>URL.revokeObjectURL(u));localUrls=[];list=songs.concat(files.map(file=>{const url=URL.createObjectURL(file);localUrls.push(url);return {name:file.name,url};}));idx=songs.length;choices();start();};
 a.onended=()=>{if(!on)return;idx=idx>=songs.length&&idx+1<list.length?idx+1:0;start();};
 a.onerror=()=>{if(on)fallback(version);};
 a.onplaying=()=>{clear();if(on)status.textContent='♫ מתנגן';};
 // Do not restart or reload audio when questions change; only adjust volume.
 document.addEventListener('click',e=>{if(!touched&&!box.contains(e.target)&&!scanner()){touched=true;start();}},{capture:true});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&on&&a.paused)start();});
 setInterval(()=>{if(scanner()){if(on)stop();box.hidden=true;return;}box.hidden=false;level();},300);
 window.tidonMusicToggle=()=>{toggle.click();};
 window.TIDON_MUSIC_VERSION='local-dance-v4';
 choices();try{prepare();a.src=builtIn.url;}catch{}
}

const hanukkahSources=["https://chabad.info/wp-content/uploads/2020/12/02-12-2020-12-28-54-%D7%9E%D7%A2%D7%A0%D7%93%D7%9C-%D7%93%D7%99%D7%99%D7%98%D7%A9-%D7%9E%D7%97%D7%A8%D7%95%D7%96%D7%AA-%D7%93%D7%90%D7%A0%D7%A1-%D7%97%D7%A0%D7%95%D7%9B%D7%94.mp3","https://media.chabad.info/chabadinfoheb/wp-content/uploads/2020/12/16-12-2020-11-25-28-%D7%97%D7%91%D7%93.mp3"];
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
 if(req.method==='GET'&&assets[p]){const [f,type]=assets[p];let data=fs.readFileSync(path.join(__dirname,'public',f));if(p==='/'){data=data.toString('utf8').replace(/\(\(\)=>\{const a=new Audio\('(data:audio\/mpeg;base64,[A-Za-z0-9+/=]+)'\);a\.loop=true;[\s\S]*?(?=<\/script>)/,()=> '('+hanukkahPlayer.toString()+')();');}if(p==='/shared.js'){data=data.toString('utf8').replace("if(phase==='preview')return;let step=0;","return;let step=0;").replace("button.onclick=()=>{muted=!muted;if(!audio)muted=false;unlock();decorate();};b.append(button);","button.onclick=()=>window.tidonMusicToggle?.();button.textContent='🎵 מוזיקה';b.append(button);").replace("button(settings,sound?tr('כיבוי מוזיקה','Выключить музыку'):tr('הפעלת מוזיקה','Включить музыку'),()=>{sound=!sound;unlock();last='';paint();});","button(settings,tr('מוזיקה','Музыка'),()=>window.tidonMusicToggle?.());");}res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});return res.end(data);}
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
