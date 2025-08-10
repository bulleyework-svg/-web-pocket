// PocketStock App (v2 lean)
const dbName = 'pocketstock-db'; const dbVersion = 2; let db;
function openDB(){return new Promise((resolve,reject)=>{const req=indexedDB.open(dbName,dbVersion);req.onupgradeneeded=(e)=>{const db=e.target.result;
  if(!db.objectStoreNames.contains('products')){const s=db.createObjectStore('products',{keyPath:'id',autoIncrement:true}); s.createIndex('sku','sku'); s.createIndex('barcode','barcode'); s.createIndex('name','name');}
  if(!db.objectStoreNames.contains('locations')){db.createObjectStore('locations',{keyPath:'id',autoIncrement:true});}
  if(!db.objectStoreNames.contains('transactions')){const t=db.createObjectStore('transactions',{keyPath:'id',autoIncrement:true}); t.createIndex('type','type'); t.createIndex('productId','productId'); t.createIndex('date','date');}
  if(!db.objectStoreNames.contains('settings')){db.createObjectStore('settings',{keyPath:'key'});}
  if(!db.objectStoreNames.contains('reservations')){const r=db.createObjectStore('reservations',{keyPath:'id',autoIncrement:true}); r.createIndex('status','status'); r.createIndex('productId','productId'); r.createIndex('date','date');}
}; req.onsuccess=()=>{db=req.result; resolve(db)}; req.onerror=()=>reject(req.error);});}
function tx(ns,mode='readonly'){return db.transaction(ns,mode)}; const $=(s)=>document.querySelector(s); const $$=(s)=>Array.from(document.querySelectorAll(s));
function fmtDate(ts){return new Date(ts).toLocaleString();}
async function add(store,val){return new Promise((res,rej)=>{const r=tx([store],'readwrite').objectStore(store).add(val); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);});}
async function put(store,val){return new Promise((res,rej)=>{const r=tx([store],'readwrite').objectStore(store).put(val); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);});}
async function del_(store,key){return new Promise((res,rej)=>{const r=tx([store],'readwrite').objectStore(store).delete(key); r.onsuccess=()=>res(); r.onerror=()=>rej(r.error);});}
async function all(store){return new Promise((res,rej)=>{const r=tx([store]).objectStore(store).getAll(); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error);});}

function checkPIN(){const o=$('#pinOverlay'),ok=$('#pinOk'),inp=$('#pinInput'); const PIN='0615'; ok.onclick=()=>{ if(inp.value===PIN) o.style.display='none'; else alert('Неверный PIN'); };}
function switchTab(n){ $$('.tab').forEach(t=>t.classList.toggle('active',t.dataset.tab===n)); $$('section[id^=\"view-\"]').forEach(v=>v.classList.add('hidden')); document.getElementById('view-'+n).classList.remove('hidden'); }
$$('.tab').forEach(t=>t.addEventListener('click',()=>switchTab(t.dataset.tab)));

async function loadSettings(){const map=Object.fromEntries((await all('settings')).map(s=>[s.key,s.value])); $('#s-company').value=map.company||''; $('#s-currency').value=map.currency||'₽';}
async function saveSettings(){await put('settings',{key:'company',value:$('#s-company').value.trim()}); await put('settings',{key:'currency',value:$('#s-currency').value.trim()||'₽'}); alert('Сохранено');}
async function fileToDataURL(f){return await new Promise((res,rej)=>{const r=new FileReader(); r.onload=()=>res(r.result); r.onerror=rej; r.readAsDataURL(f);});}

async function renderProducts(){const ps=await all('products'); const tb=$('#productsTable tbody'); tb.innerHTML=''; for(const p of ps){const tr=document.createElement('tr'); tr.innerHTML=`<td>${p.photo? `<img src='${p.photo}' style='width:42px;height:42px;object-fit:cover;border-radius:6px;'>`:''}</td>
<td>${p.sku||''}</td><td>${p.name||''}</td><td>${p.barcode||''}</td><td>${p.price??''}</td><td>${p.cost??''}</td><td><button class=\"btn\" data-del=\"${p.id}\">Удалить</button></td>`; tb.appendChild(tr);} 
tb.querySelectorAll('button[data-del]').forEach(b=>b.onclick=async()=>{ if(confirm('Удалить товар?')){ await del_('products',Number(b.dataset.del)); renderProducts(); refreshKPIs(); }});}
async function addProduct(){const name=$('#p-name').value.trim(), sku=$('#p-sku').value.trim(), barcode=$('#p-barcode').value.trim(), price=Number($('#p-price').value||0), cost=Number($('#p-cost').value||0);
let photo=null; const f=document.getElementById('p-photo').files[0]; if(f){try{photo=await fileToDataURL(f);}catch(e){}}
if(!name||!sku) return alert('Нужно как минимум Название и SKU'); await add('products',{name,sku,barcode,price,cost,photo});
$('#p-name').value=''; $('#p-sku').value=''; $('#p-barcode').value=''; $('#p-price').value=''; $('#p-cost').value=''; $('#p-photo').value=''; renderProducts(); refreshKPIs();}

async function renderLocations(){const locs=await all('locations'); const tb=$('#locationsTable tbody'); tb.innerHTML=''; for(const l of locs){const tr=document.createElement('tr'); tr.innerHTML=`<td>${l.name}</td><td>${l.code||''}</td><td><button class=\"btn\" data-del=\"${l.id}\">Удалить</button></td>`; tb.appendChild(tr);}
tb.querySelectorAll('button[data-del]').forEach(b=>b.onclick=async()=>{ if(confirm('Удалить локацию?')){ await del_('locations',Number(b.dataset.del)); renderLocations(); refreshKPIs(); fillLocationSelects(); }}); fillLocationSelects();}
async function addLocation(){const name=$('#l-name').value.trim(), code=$('#l-code').value.trim(); if(!name) return alert('Название обязательно'); await add('locations',{name,code}); $('#l-name').value=''; $('#l-code').value=''; renderLocations(); refreshKPIs();}
function fillLocationSelects(){const sels=['#qsale-loc','#qret-loc','#qr-loc','#qtr-from','#qtr-to','#inv-loc','#res-loc'].map(id=>$(id)); all('locations').then(locs=>{ for(const s of sels){ s.innerHTML=locs.map(l=>`<option value=\"${l.id}\">${l.name}</option>`).join(''); }});}

async function addTx({type,productId,qty,fromLocId=null,toLocId=null,note=''}){await add('transactions',{type,productId,qty:Number(qty),fromLocId,toLocId,note,date:Date.now()});}
async function findProductBySkuOrBarcode(s){const q=s.trim().toLowerCase(); const ps=await all('products'); return ps.find(p=>(p.sku||'').toLowerCase()===q||(p.barcode||'').toLowerCase()===q||(p.name||'').toLowerCase()===q);}
async function computeStockSnapshot(){const [ps,locs,txs]=await Promise.all([all('products'),all('locations'),all('transactions')]); const stock=new Map(); const ensure=(pid,lid)=>{if(!stock.has(pid)) stock.set(pid,new Map()); const m=stock.get(pid); if(!m.has(lid)) m.set(lid,0); return m;};
for(const t of txs){switch(t.type){case'receive':case'return':case'transfer-in':{const m=ensure(t.productId,t.toLocId); m.set(t.toLocId,(m.get(t.toLocId)||0)+t.qty); break;} case'ship':case'sale':case'transfer-out':{const m=ensure(t.productId,t.fromLocId); m.set(t.fromLocId,(m.get(t.fromLocId)||0)-t.qty); break;} case'adjustment':{const lid=(t.toLocId||t.fromLocId); const m=ensure(t.productId,lid); m.set(lid,(m.get(lid)||0)+t.qty); break;}}}
const rows=[]; for(const p of ps){const m=stock.get(p.id)||new Map(); for(const l of locs){rows.push({product:p,loc:l,qty:m.get(l.id)||0});}} return rows;}
async function renderStockTable(){const rows=await computeStockSnapshot(); const tb=$('#stockTable tbody'); tb.innerHTML=''; for(const r of rows){if(!r.product) continue; const tr=document.createElement('tr'); tr.innerHTML=`<td>${r.product.sku||''}</td><td>${r.product.name||''}</td><td>${r.loc?.name||''}</td><td>${r.qty}</td>`; tb.appendChild(tr);}}
async function refreshKPIs(){const [ps,locs,rows]=await Promise.all([all('products'),all('locations'),computeStockSnapshot()]); $('#kpi-sku').textContent=ps.length; $('#kpi-loc').textContent=locs.length; $('#kpi-qty').textContent=rows.reduce((a,r)=>a+(r.qty||0),0); await refreshFinanceKPIs();}

async function doSearch(){const q=$('#search').value.trim().toLowerCase(); if(!q){$('#searchResults').textContent=''; return;} const ps=await all('products'); const m=ps.filter(p=>(p.name||'').toLowerCase().includes(q)||(p.sku||'').toLowerCase().includes(q)||(p.barcode||'').toLowerCase().includes(q)).slice(0,5);
$('#searchResults').textContent=m.length? 'Нашлось: '+m.map(x=>`${x.name} (SKU ${x.sku})`).join(', ') : 'Ничего не найдено';}

async function renderTxList(){const [txs,ps,locs]=await Promise.all([all('transactions'),all('products'),all('locations')]); const pMap=new Map(ps.map(p=>[p.id,p])); const lMap=new Map(locs.map(l=>[l.id,l]));
const type=$('#filter-type').value; const q=$('#filter-query').value.trim().toLowerCase(); const filtered=txs.filter(t=>{if(type&&t.type!==type) return false; if(q){const p=pMap.get(t.productId); const hay=`${p?.name||''} ${p?.sku||''}`.toLowerCase(); if(!hay.includes(q)) return false;} return true;}).sort((a,b)=>b.date-a.date);
const tb=$('#txTable tbody'); tb.innerHTML=''; for(const t of filtered){const p=pMap.get(t.productId); const tr=document.createElement('tr'); tr.innerHTML=`<td>${fmtDate(t.date)}</td><td>${t.type}</td><td>${p?.sku||''}</td><td>${p?.name||''}</td><td>${t.fromLocId?(lMap.get(t.fromLocId)?.name||''):''}</td><td>${t.toLocId?(lMap.get(t.toLocId)?.name||''):''}</td><td>${t.qty}</td><td>${t.note||''}</td>`; tb.appendChild(tr);}}

async function quickSale(){const p=await findProductBySkuOrBarcode($('#qsale-sku').value); const qty=Number($('#qsale-qty').value||0); const locId=Number($('#qsale-loc').value); if(!p||!qty||!locId) return alert('Проверьте SKU/кол-во/локацию'); await addTx({type:'sale',productId:p.id,qty,fromLocId:locId,note:'quick'}); $('#qsale-sku').value=''; $('#qsale-qty').value=''; renderTxList(); renderStockTable(); refreshKPIs();}
async function quickReturn(){const p=await findProductBySkuOrBarcode($('#qret-sku').value); const qty=Number($('#qret-qty').value||0); const locId=Number($('#qret-loc').value); if(!p||!qty||!locId) return alert('Проверьте SKU/кол-во/локацию'); await addTx({type:'return',productId:p.id,qty,toLocId:locId,note:'quick'}); $('#qret-sku').value=''; $('#qret-qty').value=''; renderTxList(); renderStockTable(); refreshKPIs();}
async function quickReceive(){const p=await findProductBySkuOrBarcode($('#qr-sku').value); const qty=Number($('#qr-qty').value||0); const locId=Number($('#qr-loc').value); if(!p||!qty||!locId) return alert('Проверьте SKU/кол-во/локацию'); await addTx({type:'receive',productId:p.id,qty,toLocId:locId,note:'quick'}); $('#qr-sku').value=''; $('#qr-qty').value=''; renderTxList(); renderStockTable(); refreshKPIs();}
async function quickShip(){const p=await findProductBySkuOrBarcode($('#qr-sku').value); const qty=Number($('#qr-qty').value||0); const locId=Number($('#qr-loc').value); if(!p||!qty||!locId) return alert('Проверьте SKU/кол-во/локацию'); await addTx({type:'ship',productId:p.id,qty,fromLocId:locId,note:'quick'}); $('#qr-sku').value=''; $('#qr-qty').value=''; renderTxList(); renderStockTable(); refreshKPIs();}
async function quickTransfer(){const p=await findProductBySkuOrBarcode($('#qtr-sku').value); const qty=Number($('#qtr-qty').value||0); const fromId=Number($('#qtr-from').value); const toId=Number($('#qtr-to').value);
if(!p||!qty||!fromId||!toId||fromId===toId) return alert('Проверьте SKU/кол-во и разные локации'); await addTx({type:'transfer-out',productId:p.id,qty,fromLocId:fromId,note:'transfer'}); await addTx({type:'transfer-in',productId:p.id,qty,toLocId:toId,note:'transfer'}); $('#qtr-sku').value=''; $('#qtr-qty').value=''; renderTxList(); renderStockTable(); refreshKPIs();}

async function exportJSON(){const [products,locations,transactions,settings,reservations]=await Promise.all([all('products'),all('locations'),all('transactions'),all('settings'),all('reservations')]);
const payload={version:2,exportedAt:new Date().toISOString(),products,locations,transactions,settings,reservations}; const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='pocketstock-backup.json'; a.click(); URL.revokeObjectURL(url);}
async function importJSON(file){const text=await file.text(); const data=JSON.parse(text); const stores=['products','locations','transactions','settings','reservations'];
async function clearStore(s){return new Promise((res,rej)=>{const r=tx([s],'readwrite').objectStore(s).clear(); r.onsuccess=()=>res(); r.onerror=()=>rej(r.error);});}
if(!confirm('Импорт заменит текущую базу. Продолжить?')) return; for(const s of stores) await clearStore(s);
for(const p of (data.products||[])) await add('products',p); for(const l of (data.locations||[])) await add('locations',l); for(const t of (data.transactions||[])) await add('transactions',t);
for(const s of (data.settings||[])) await put('settings',s); for(const r of (data.reservations||[])) await add('reservations',r); alert('Импортировано'); renderProducts(); renderLocations(); renderTxList(); renderStockTable(); refreshKPIs(); loadSettings(); renderReservations();}
async function exportCSV(){const rows=await computeStockSnapshot(); const header=['SKU','Название','Локация','Кол-во']; const csv=[header.join(',')];
for(const r of rows){csv.push([r.product?.sku||'', (r.product?.name||'').replace(/,/g,' '), r.loc?.name||'', r.qty].join(','));}
const blob=new Blob([csv.join('\n')],{type:'text/csv'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='pocketstock-stock.csv'; a.click(); URL.revokeObjectURL(url);}
async function exportForWebsite(){const [ps,locs,res]=await Promise.all([all('products'),all('locations'),all('reservations')]); const stock=await computeStockSnapshot(); const active=res.filter(r=>r.status==='reserved');
const rq=(pid,lid)=>active.filter(r=>r.productId===pid&&r.locId===lid).reduce((a,b)=>a+b.qty,0); const items=stock.map(r=>({sku:r.product?.sku||'',name:r.product?.name||'',price:r.product?.price||0,cost:r.product?.cost||0,location:r.loc?.name||'',qty:r.qty||0,reserved:rq(r.product?.id,r.loc?.id),available:(r.qty||0)-rq(r.product?.id,r.loc?.id),barcode:r.product?.barcode||'',photo:r.product?.photo||null}));
const settings=await all('settings'); const currency=(settings.find(s=>s.key==='currency')?.value)||'₽'; const payload={exportedAt:new Date().toISOString(),currency,items}; const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='inventory.json'; a.click(); URL.revokeObjectURL(url);}

async function computeFinanceKPIs(){const [txs,ps]=await Promise.all([all('transactions'),all('products')]); const pMap=new Map(ps.map(p=>[p.id,p])); let revenue=0,profit=0;
for(const t of txs) if(t.type==='sale'){const p=pMap.get(t.productId); const price=Number(p?.price||0), cost=Number(p?.cost||0); revenue+=price*t.qty; profit+=(price-cost)*t.qty;} return {revenue,profit};}
async function refreshFinanceKPIs(){const {revenue,profit}=await computeFinanceKPIs(); $('#kpi-rev').textContent=Math.round(revenue); $('#kpi-profit').textContent=Math.round(profit);}

async function makeLabels(){const q=$('#lab-sku').value.trim().toLowerCase(); const copies=Math.max(1,Number($('#lab-copies').value||1)); const showPrice=$('#lab-price').value;
const ps=await all('products'); const p=ps.find(p=>(p.sku||'').toLowerCase()===q||(p.name||'').toLowerCase()===q||(p.barcode||'').toLowerCase()===q); if(!p) return alert('Товар не найден');
const area=document.getElementById('labelsArea'); area.innerHTML=''; for(let i=0;i<copies;i++){const wrap=document.createElement('div'); wrap.style.cssText='display:inline-block;border:1px dashed #000;margin:6px;padding:8px;width:200px;height:120px;overflow:hidden;';
const title=document.createElement('div'); title.textContent=(p.name||'').slice(0,40); title.style.fontSize='12px'; title.style.fontWeight='700';
const sku=document.createElement('div'); sku.textContent='SKU: '+(p.sku||''); sku.style.fontSize='11px';
const price=document.createElement('div'); price.textContent=showPrice? ('Цена: '+showPrice):''; price.style.fontSize='12px'; price.style.fontWeight='700';
wrap.appendChild(title); wrap.appendChild(sku); if(showPrice) wrap.appendChild(price); area.appendChild(wrap);}}
function printLabels(){window.print();}

async function applyInventoryCount(){const locId=Number($('#inv-loc').value); const sku=$('#inv-sku').value.trim(); const qtyFact=Number($('#inv-count').value||0);
const p=await findProductBySkuOrBarcode(sku); if(!p||!locId) return alert('Проверьте SKU и локацию'); const snap=await computeStockSnapshot(); const row=snap.find(r=>r.product?.id===p.id&&r.loc?.id===locId);
const current=row? (row.qty||0):0; const delta=qtyFact-current; if(!delta) return alert('Уже совпадает'); await addTx({type:'adjustment',productId:p.id,qty:delta,toLocId:locId,note:'inventory'});
$('#inv-sku').value=''; $('#inv-count').value=''; renderTxList(); renderStockTable(); refreshKPIs();}

async function addReservation(){const sku=$('#res-sku').value.trim(); const qty=Number($('#res-qty').value||0); const locId=Number($('#res-loc').value); const note=$('#res-note').value.trim();
const p=await findProductBySkuOrBarcode(sku); if(!p||!qty||!locId) return alert('Проверьте поля'); await add('reservations',{productId:p.id,qty,locId,note,status:'reserved',date:Date.now()});
$('#res-sku').value=''; $('#res-qty').value=''; $('#res-note').value=''; renderReservations();}
async function renderReservations(){const [rows,ps,locs]=await Promise.all([all('reservations'),all('products'),all('locations')]); const pMap=new Map(ps.map(p=>[p.id,p])); const lMap=new Map(locs.map(l=>[l.id,l]));
const tb=$('#reserveTable tbody'); tb.innerHTML=''; for(const r of rows.sort((a,b)=>b.date-a.date)){const tr=document.createElement('tr'); tr.innerHTML=`<td>${fmtDate(r.date)}</td><td>${pMap.get(r.productId)?.sku||''}</td><td>${pMap.get(r.productId)?.name||''}</td>
<td>${lMap.get(r.locId)?.name||''}</td><td>${r.qty}</td><td>${r.status}</td><td>${r.note||''}</td>
<td><button class=\"btn good\" data-fulfill=\"${r.id}\">Выдать</button><button class=\"btn bad\" data-cancel=\"${r.id}\">Отменить</button></td>`; tb.appendChild(tr);} 
tb.querySelectorAll('button[data-fulfill]').forEach(b=>b.onclick=async()=>{const id=Number(b.dataset.fulfill); const allR=await all('reservations'); const r=allR.find(x=>x.id===id); if(!r||r.status!=='reserved') return;
await addTx({type:'sale',productId:r.productId,qty:r.qty,fromLocId:r.locId,note:'reserve-fulfill'}); r.status='fulfilled'; await put('reservations',r); renderReservations(); renderTxList(); renderStockTable(); refreshKPIs();});
tb.querySelectorAll('button[data-cancel]').forEach(b=>b.onclick=async()=>{const id=Number(b.dataset.cancel); const allR=await all('reservations'); const r=allR.find(x=>x.id===id); if(!r) return; r.status='cancelled'; await put('reservations',r); renderReservations();});}

async function scanBarcode(){ if('BarcodeDetector' in window){try{const detector=new BarcodeDetector({formats:['ean_13','ean_8','code_128','qr_code']}); const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}});
const video=document.createElement('video'); video.srcObject=stream; await video.play(); const canvas=document.createElement('canvas'); const ctx=canvas.getContext('2d'); const start=Date.now();
return await new Promise((resolve,reject)=>{const tick=async()=>{if(Date.now()-start>15000){stream.getTracks().forEach(t=>t.stop()); reject(new Error('Timeout')); return;}
canvas.width=video.videoWidth; canvas.height=video.videoHeight; ctx.drawImage(video,0,0); const bmp=await createImageBitmap(canvas);
detector.detect(bmp).then(codes=>{if(codes.length){stream.getTracks().forEach(t=>t.stop()); resolve(codes[0].rawValue);} else requestAnimationFrame(tick);}).catch(()=>requestAnimationFrame(tick));}; tick();});}
catch(e){alert('Сканер недоступен: '+e.message);} } else { alert('Сканер не поддерживается в вашем браузере.'); }}

async function refreshAll(){await Promise.all([renderProducts(),renderLocations(),renderTxList(),renderStockTable(),loadSettings(),refreshKPIs()]); await renderReservations();}

document.addEventListener('DOMContentLoaded', async ()=>{checkPIN(); await openDB(); if((await all('locations')).length===0) await add('locations',{name:'Основной склад',code:'MAIN'});
$('#btn-add-product').onclick=addProduct; $('#btn-add-location').onclick=addLocation; $('#btn-save-settings').onclick=saveSettings;
$('#btn-qsale').onclick=quickSale; $('#btn-qreturn').onclick=quickReturn; $('#btn-qreceive').onclick=quickReceive; $('#btn-qship').onclick=quickShip; $('#btn-qtransfer').onclick=quickTransfer;
$('#btn-export-json').onclick=exportJSON; $('#btn-import-json').onclick=()=>{const f=document.getElementById('importFile').files?.[0]; if(!f) return alert('Выберите файл .json'); importJSON(f);};
$('#btn-export-csv').onclick=exportCSV; $('#btn-export-web').onclick=exportForWebsite; $('#btn-refresh-stock').onclick=renderStockTable;
$('#btn-filter').onclick=renderTxList; $('#btn-clear-filter').onclick=()=>{ $('#filter-type').value=''; $('#filter-query').value=''; renderTxList(); };
$('#search').addEventListener('input',doSearch); $('#btn-scan').onclick=async()=>{const code=await scanBarcode(); if(code) document.getElementById('p-barcode').value=code;};
$('#btn-make-labels').onclick=makeLabels; $('#btn-print-labels').onclick=printLabels; $('#btn-inv-apply').onclick=applyInventoryCount; $('#btn-reserve').onclick=addReservation;
await refreshAll();});
