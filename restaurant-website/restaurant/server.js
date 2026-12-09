// Run: node server.js   (Node 18+)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto'),webpush=require('web-push');
const PORT=process.env.PORT||3000;
const DELIVERY_FEE=Number(process.env.DELIVERY_FEE??30);
const PINS={owner:process.env.OWNER_PIN||'1111',delivery:process.env.DELIVERY_PIN||'2222'};
const MENU={
 biryani:['Biryani',{'Dum Biryani':240,'Fry Biryani':260,'Curry Biryani':250,'Leg Fry Biryani':240,'Lollipop Biryani':270,'Boneless Chicken Curry Biryani':280,'Mini Dum Biryani':280,'Mini Fry Biryani':170,'Biryani Rice':180,'Mutton Dum Biryani':450,'Mutton Curry Biryani':400}],
 starters:['Non-veg starters',{'Chicken Fry':160,'Chicken Lollipop (2 pcs)':100,'Liver Fry':140,'Prawns Fry':230,'Chicken Leg Piece (1 pc)':110,'Tandoori Joint':160,'Chicken Wings (6 pcs)':180}],
 rice:['Rice',{'Curd Rice':150}],
 tiffin:['Tiffins and veg',{'Dosa':45,'Idly':35,'Pulka':40,'Chapati':60}],
 other:['Parotta and shawarma',{'Parotta':60,'Shawarma':100}]};
const PRICE=Object.assign({},...Object.values(MENU).map(c=>c[1]));
let orders=[];try{orders=JSON.parse(fs.readFileSync('orders.json'))}catch{}
let outOfStock=[];try{outOfStock=JSON.parse(fs.readFileSync('stock.json'))}catch{}
let subs=[];try{subs=JSON.parse(fs.readFileSync('subscriptions.json'))}catch{}
let VAPID={publicKey:process.env.VAPID_PUBLIC_KEY,privateKey:process.env.VAPID_PRIVATE_KEY};
if(!VAPID.publicKey||!VAPID.privateKey){
 try{VAPID=JSON.parse(fs.readFileSync('vapid.json'))}catch{
  VAPID=webpush.generateVAPIDKeys();
  fs.writeFileSync('vapid.json',JSON.stringify(VAPID));
 }
}
webpush.setVapidDetails('mailto:orders@goodfoodkitchen.local',VAPID.publicKey,VAPID.privateKey);
const clients=new Set();
const changed=()=>{fs.writeFileSync('orders.json',JSON.stringify(orders));clients.forEach(c=>c.write('data: x\n\n'))};
const stockChanged=()=>{fs.writeFileSync('stock.json',JSON.stringify(outOfStock));clients.forEach(c=>c.write('data: x\n\n'))};
// who may move an order from which status to which
const MOVES={owner:{new:['preparing','rejected'],preparing:['ready']},delivery:{ready:['out'],out:['paid']}};
const send=(res,code,body)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(body))};
const body=req=>new Promise((ok,no)=>{let d='';req.on('data',c=>{d+=c;if(d.length>1e4)req.destroy()});req.on('end',()=>{try{ok(JSON.parse(d))}catch(e){no(e)}})});
async function sendNtfy(title,msg){
 const ntfy=process.env.NTFY_TOPIC||'goodfood-karthik-8499808087';
 if(!ntfy)return;
 try{
  const r=await fetch(`https://ntfy.sh/${encodeURIComponent(ntfy)}`,{method:'POST',headers:{Title:title},body:msg});
  console.log('ntfy:',ntfy,'status:',r.status);
  if(!r.ok)console.error('ntfy error:',r.status,await r.text());
 }catch(e){console.error('ntfy failed:',e.message)}
}
async function sendWebPush(title,bodyText){
 if(!subs.length){console.log('webpush skipped: no subscribed devices');return}
 const payload=JSON.stringify({title,body:bodyText,url:'/staff.html?owner'});
 const keep=[];
 for(const sub of subs){
  try{await webpush.sendNotification(sub,payload);keep.push(sub)}
  catch(e){console.error('webpush error:',e.statusCode||e.message);if(e.statusCode!==404&&e.statusCode!==410)keep.push(sub)}
 }
 console.log('webpush delivered to',keep.length,'device(s)');
 if(keep.length!==subs.length){subs=keep;fs.writeFileSync('subscriptions.json',JSON.stringify(subs))}
}
async function notifyKarthikWhatsApp(o){
 const lines=o.items.map(i=>`${i.qty}x ${i.name} (₹${i.qty*i.price})`).join('\n');
 const msg=`New Order #${o.no} (₹${o.total})\nCustomer: ${o.name} (${o.phone})\nAddress: ${o.address}\nItems:\n${lines}`;
 sendWebPush(`New order #${o.no} has been successfully ordered`,`₹${o.total} • ${o.name}`);
 const disc=process.env.DISCORD_WEBHOOK_URL;
 if(disc){
  try{
   const r=await fetch(disc,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:`**New Order #${o.no} (₹${o.total})**\n${msg}`})});
   console.log('discord status:',r.status);
   if(!r.ok)console.error('Discord error:',r.status,await r.text());
  }catch(e){console.error('Discord failed:',e.message)}
 }
 const tgTok=process.env.TELEGRAM_BOT_TOKEN,tgChat=process.env.TELEGRAM_CHAT_ID;
 if(tgTok&&tgChat){
  try{
   const r=await fetch(`https://api.telegram.org/bot${tgTok}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:tgChat,text:msg})});
   console.log('telegram status:',r.status);
   if(!r.ok)console.error('Telegram error:',r.status,await r.text());
  }catch(e){console.error('Telegram failed:',e.message)}
 }
 sendNtfy(`New Order #${o.no} (Rs.${o.total})`,msg);
 const cmbKey=process.env.CALLMEBOT_API_KEY;
 if(cmbKey){
  try{
   const r=await fetch(`https://api.callmebot.com/whatsapp.php?phone=918499808087&text=${encodeURIComponent(msg)}&apikey=${encodeURIComponent(cmbKey)}`);
   if(!r.ok)console.error('CallMeBot error:',r.status,await r.text());
  }catch(e){console.error('CallMeBot failed:',e.message)}
 }
 const sid=process.env.TWILIO_ACCOUNT_SID,tok=process.env.TWILIO_AUTH_TOKEN,from=process.env.TWILIO_WHATSAPP_FROM||'whatsapp:+14155238886',to=process.env.KARTHIK_WHATSAPP_TO||'whatsapp:+918499808087';
 if(!sid||!tok)return;
 try{
  const r=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,{
   method:'POST',
   headers:{Authorization:'Basic '+Buffer.from(`${sid}:${tok}`).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},
   body:new URLSearchParams({From:from.startsWith('whatsapp:')?from:`whatsapp:${from}`,To:to.startsWith('whatsapp:')?to:`whatsapp:${to}`,Body:msg})
  });
  if(!r.ok)console.error('WhatsApp error:',r.status,await r.text());
 }catch(e){console.error('WhatsApp failed:',e.message)}
}

http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://x'),p=u.pathname,role=req.headers['x-role'],rider=String(req.headers['x-rider']||'').trim().slice(0,40);
 const staff=Object.hasOwn(PINS,role)&&req.headers['x-pin']===PINS[role];
 if(p==='/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});res.write('\n');clients.add(res);return req.on('close',()=>clients.delete(res))}
 if(p==='/api/menu')return send(res,200,MENU);
 if(p==='/api/config')return send(res,200,{deliveryFee:DELIVERY_FEE,outOfStock});
 if(p==='/api/push/key')return send(res,200,{publicKey:VAPID.publicKey});
 if(p==='/api/push/subscribe'&&req.method==='POST'){
  if(!staff||role!=='owner')return send(res,401,{error:'Wrong PIN'});
  const sub=await body(req);
  if(!sub?.endpoint)return send(res,400,{error:'Invalid subscription'});
  if(!subs.some(s=>s.endpoint===sub.endpoint)){subs.push(sub);fs.writeFileSync('subscriptions.json',JSON.stringify(subs))}
  return send(res,200,{ok:true})}
 if(p==='/api/stock'&&req.method==='POST'){
  if(!staff||role!=='owner')return send(res,401,{error:'Wrong PIN'});
  const{name,inStock}=await body(req);
  if(!Object.hasOwn(PRICE,name))return send(res,400,{error:'Unknown dish'});
  outOfStock=inStock?outOfStock.filter(x=>x!==name):[...new Set([...outOfStock,name])];
  stockChanged();return send(res,200,{outOfStock})}
 if(p==='/api/orders'&&req.method==='POST'){
  const b=await body(req);
  const items=Object.entries(b.items||{}).filter(([n,q])=>Object.hasOwn(PRICE,n)&&Number.isInteger(q)&&q>0&&q<=20).map(([name,qty])=>({name,qty,price:PRICE[name]}));
  const unavailable=items.filter(i=>outOfStock.includes(i.name)).map(i=>i.name);
  if(unavailable.length)return send(res,400,{error:'Out of stock right now: '+unavailable.join(', ')});
  const name=String(b.name||'').trim().slice(0,50),phone=String(b.phone||'').trim(),address=String(b.address||'').trim().slice(0,200);
  if(!items.length||!name||!address||!/^\d{10}$/.test(phone))return send(res,400,{error:'Add items, your name, a 10-digit phone number and address.'});
  const subtotal=items.reduce((s,i)=>s+i.qty*i.price,0),deliveryFee=DELIVERY_FEE;
  const o={id:crypto.randomUUID(),no:101+orders.length,name,phone,address,items,subtotal,deliveryFee,total:subtotal+deliveryFee,status:'new',at:Date.now()};
  orders.push(o);changed();notifyKarthikWhatsApp(o);return send(res,201,o)}
 if(p==='/api/orders'){
  if(!staff)return send(res,401,{error:'Wrong PIN'});
  if(role==='owner')return send(res,200,orders);
  return send(res,200,orders.filter(o=>o.status==='ready'||(['out','paid'].includes(o.status)&&(!rider||!o.rider||o.rider.toLowerCase()===rider.toLowerCase()))))}
 const m=p.match(/^\/api\/orders\/([\w-]+)$/);
 if(m){const o=orders.find(o=>o.id===m[1]);if(!o)return send(res,404,{error:'Order not found'});
  if(req.method==='POST'){const{status}=await body(req);
   if(!staff||!MOVES[role][o.status]?.includes(status))return send(res,403,{error:'This order was already updated.'});
   if(role==='delivery'&&o.rider&&rider&&o.rider.toLowerCase()!==rider.toLowerCase())return send(res,403,{error:'Assigned to another delivery boy.'});
   o.status=status;
   if(role==='delivery'){o.rider=o.rider||rider||'Rider';if(status==='out')o.pickedAt=Date.now()}
   if(status==='paid')o.paidAt=Date.now();
   changed()}
  return send(res,200,o)}
 const root=path.join(__dirname,'public'),f=path.join(root,p==='/'?'index.html':p);
 if(!f.startsWith(root+path.sep))return send(res,404,{});
 fs.readFile(f,(e,d)=>{if(e)return send(res,404,{});res.writeHead(200,{'Content-Type':{'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.json':'application/json'}[path.extname(f)]||'text/plain'});res.end(d)});
}catch{send(res,400,{error:'Bad request'})}}).listen(PORT,()=>console.log('Open http://localhost:'+PORT));
