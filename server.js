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

const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost');const p=u.pathname;
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Permissions-Policy','camera=(self), microphone=()');
 if(req.method==='GET'&&p==='/cards.pdf'){const data=cardsPdf(u.searchParams.get('size')==='large');res.writeHead(200,{'Content-Type':'application/pdf','Content-Disposition':u.searchParams.has('download')?'attachment; filename="tidon-cards.pdf"':'inline; filename="tidon-cards.pdf"','Content-Length':data.length,'Cache-Control':'no-store'});return res.end(data);}
 if(req.method==='GET'&&assets[p]){const [f,type]=assets[p];res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});return res.end(fs.readFileSync(path.join(__dirname,'public',f)));}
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
