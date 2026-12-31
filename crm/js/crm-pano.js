/* =====================================================================
   CRM panosu (crm-pano.js) — /crm/ ana ekranı
   Tasarım, grafikler, filtreler ve etkileşimler: prototypes/crm-pano/BendeVar-Pano.html (değiştirilmeden saklanır).
   Veri /api/crm/desk ucundan gelir; kayıtlar var olan /api/crm ve /api/admin uçlarına yazılır.
   Metinler DOM'a yalnız metin düğümü olarak girer. Yetki her istekte sunucuda denetlenir.
   ===================================================================== */
(function(){'use strict';
const YOL = {
  ara: "M17 17l5 5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  asistan: "M4.5 5.5h15v10.5H11l-4.5 3.5V16h-2zM8.5 10.8l2.2 2.1 4.6-4.6",
  genel: "M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z",
  ekip: "M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2.5 19c0-3 2.4-5 5.5-5 1.3 0 2.4.3 3.3.9M17 12l4 1.6v2.7c0 2.3-1.6 3.9-4 4.7-2.4-.8-4-2.4-4-4.7v-2.7z",
  segmentler: "M12 3a9 9 0 1 0 9 9h-9zM16 3.9A9 9 0 0 1 20.1 8H16z",
  musteriler: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.3a3.5 3.5 0 0 1 0 6.4M18 14.4c2.1.8 3.5 2.8 3.5 5.6",
  kiralamalar: "M4 7h13l-3-3M20 17H7l3 3M4 7v4M20 17v-4",
  ilanlar: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
  finans: "M4 7h16v12H4zM4 11h16M8 15h3",
  hizmet: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5",
  pazarlama: "M4 10v4h3l8 5V5l-8 5zM18.5 9a4 4 0 0 1 0 6",
  analitik: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  sistem: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1",
  takvim: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h3M13 14h3M8 17h3",
  gorevler: "M9 6h11M9 12h11M9 18h11M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M4 18h2",
  menu: "M4 7h16M4 12h16M4 17h16", kapat: "M6 6l12 12M18 6L6 18", geri: "M15 5l-7 7 7 7", yenile: "M20 11a8 8 0 1 0-2 6M20 5v6h-6",
  cikis: "M14 4H5v16h9M10 12h11M17 8l4 4-4 4", site: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6", arti: "M12 5v14M5 12h14", sirala: "M7 10l5 5 5-5", bos: "M4 13l3-8h10l3 8v6H4zM4 13h5l1 3h4l1-3h5", duzenle: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
};
function simge(ad) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  s.setAttribute("class", "simge");
  s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", YOL[ad]);
  s.append(p);
  return s;
}

/* ---------- Biçimler ---------- */
const tam = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 0 });
const ondalik = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 });
const kisa = new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 });
const sayi = (n) => (n === null || n === undefined ? "—" : tam.format(n));
const tl = (k) => (k === null || k === undefined ? "—" : tam.format(Math.round(k / 100)) + " TL"); // gösterge: tam lira
const tlKisa = (k) => kisa.format(k / 100);
const yuzde = (n) => (n === null || n === undefined ? "—" : "%" + ondalik.format(n));
const sure = (s) => (s === null || s === undefined ? "—" : s < 1 / 60 ? "1 dk’dan az" : s < 1 ? Math.round(s * 60) + " dk" : s < 48 ? ondalik.format(s) + " sa" : ondalik.format(s / 24) + " gün");
const gunB = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const gunK = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: "UTC" });
const ayB = new Intl.DateTimeFormat("tr-TR", { month: "short", year: "numeric", timeZone: "UTC" });
const anB = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Istanbul" });
// Tarihin parçaları satır sonunda ayrılmasın: boşluklar bölünmez
const bitisik = (m) => m.replace(/ /g, "\u00a0");
const gun = (s, kisaMi) => (s ? bitisik((kisaMi ? gunK : gunB).format(new Date(s + "T00:00:00Z"))) : "—");
const ay = (s) => ayB.format(new Date(s + "-01T00:00:00Z"));
const an = (iso) => (iso ? anB.format(new Date(iso)) : "—");
const gunAn = (iso) => (iso ? new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Istanbul" }).format(new Date(iso)).replace(/ /g, "\u00a0") : "—");
const aralik = (a, b) => `${gun(a, a.slice(0, 4) === b.slice(0, 4))} – ${gun(b)}`;

const AD = {
  tur: { renter: "Kiralayan", owner: "Eşya sahibi", both: "Kiralayan ve sahip", unknown: "Belirsiz" },
  musteriDurum: { active: "Etkin", suspended: "Askıda", inactive: "Kayıt kapalı" }, // hesap/kayıt durumu; yaşam durumu ayrı (yasam)
  yasam: { active: "Aktif", new: "Yeni müşteri", passive: "Pasif müşteri", not_completed: "İşlemi tamamlanmadı", no_activity: "Hiç işlem yok" },
  musteriRol: { renter: "Kiracı", owner: "Eşya sahibi", both: "Kiracı ve eşya sahibi", unknown: "Rolü belli değil" },
  kanal: { web: "Web", app: "Uygulama", referral: "Tavsiye" },
  kampanyaKanal: { email: "E-posta", sms: "SMS", in_app: "Uygulama içi" },
  kaynak: { web: "Web", crm: "CRM", synthetic: "Örnek veri" },
  talep: { open: "Yeni ya da yanıt bekliyor", in_progress: "İnceleniyor", waiting_user: "Kullanıcıdan Bilgi Bekleniyor", resolved: "Çözüldü", closed: "Kapatıldı" }, // toplu süzgeç; tek kayıtta sunucunun stageLabel adı yazılır
  oncelik: { urgent: "Acil", high: "Yüksek", normal: "Normal", low: "Düşük" },
  sla: { met: "Hedefte yanıtlandı", missed: "Geç yanıtlandı", overdue: "Hedef geçti", waiting: "Süre işliyor", unmeasured: "Ölçülemiyor" },
  uyusmazlik: { none: "Yok", open: "Açık", resolved: "Karara bağlandı" },
  // P18-D6: ilk yanıt ve çözüm hedefinin durumu (iç operasyon hedefi; hizmet garantisi değildir)
  hedef: { within: "Hedef süresi içinde", approaching: "Hedef süre yaklaşıyor", breached: "Hedef süre aşıldı", completed: "Tamamlandı", unmeasured: "Hesaplanamıyor" },
  rol: { admin: "Yönetici", ops: "Operasyon", marketing: "Pazarlama" },
  aktor: { renter: "Kiracı", owner: "Eşya sahibi", ops: "Operasyon", admin: "Yönetici", system: "Sistem", staff: "Ekip" },
};
function adres(yol, q) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q || {})) if (v !== undefined && v !== null && v !== "") p.set(k, v);
  const s = p.toString();
  return "#/" + yol + (s ? "?" + s : "");
}

// Kaynaktan gelen kuruşlar yalnızca gösterimde TL'ye çevrilir. Günler İstanbul takvimindedir.
const add=(s,n)=>new Date(Date.parse(s+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000)+1;
const sum=(rows,key)=>rows.reduce((s,x)=>s+(x[key]??0),0);
const ratio=(x,n)=>n?100*x/n:null;
const mean=(a,key)=>a.length?sum(a,key)/a.length:null;
const unique=values=>[...new Set(values.filter(x=>x!=null))];
function groups(rows,fn){
  const map=new Map();
  for(const x of rows){const k=fn(x)??'Belirtilmemiş';if(!map.has(k))map.set(k,[]);map.get(k).push(x)}
  return [...map].map(([name,rows])=>({name,rows,n:rows.length})).sort((a,b)=>b.n-a.n)
}
function period(d,q){
  const max=d.scope.end,min=d.scope.start;
  let end=q.end||max, start=q.start||add(end,-29);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(end)||!Number.isFinite(Date.parse(end))||end<min||end>max)end=max;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!Number.isFinite(Date.parse(start))||start>end)start=add(end,-29);
  if(start<min)start=min;
  return {start,end}
}
function range(max,n){
  const m=max.slice(0,7)+'-01';
  if(n==='month')return {start:m,end:max};
  if(n==='prev')return {start:add(m,-1).slice(0,7)+'-01',end:add(m,-1)};
  if(n==='half'){const x=new Date(m);x.setUTCMonth(x.getUTCMonth()-5);return {start:x.toISOString().slice(0,10),end:max}}
  return {start:add(max,1-Number(n)),end:max}
}
function estimateOpen(t,end,now){
  if(t.created>end)return false;
  if(end>=now)return !['resolved','closed'].includes(t.status);
  const state=t.history?.filter(h=>h[0]<=end).at(-1)?.[1];
  return state?!['resolved','closed'].includes(state):!t.resolved||t.resolved>end
}
function series(rows,start,end){
  const count=days(start,end), monthly=count>93, step=count<=32?1:7;
  const out=[];
  for(let a=start;a<=end;){
    let b=monthly?new Date(Date.UTC(+a.slice(0,4),+a.slice(5,7),0)).toISOString().slice(0,10):add(a,step-1);
    if(b>end)b=end;
    const list=rows.filter(x=>x.day>=a&&x.day<=b);
    out.push({a,b,n:list.length,rows:list,net:sum(list,'net'),fee:sum(list,'fee'),gross:sum(list,'gross')});
    a=add(b,1)
  }
  return out;
}
function rank(rows,who){
  return groups(rows.filter(r=>r[who]!=null),r=>r[who]).map(g=>({...g,net:sum(g.rows,'net'),last:g.rows.reduce((a,r)=>a>r.day?a:r.day,'')})).sort((a,b)=>b.n-a.n||b.net-a.net||a.name-b.name)
}
function model(d,q={}){
  const {start,end}=period(d,q), count=days(start,end);
  const byId=new Map(d.people.map(x=>[x.id,x]));
  const {city,kind,status,channel}=q,category=kategoriAdi(q.category);
  const same=(p)=>p&&(!city||p.city===city)&&(!kind||p.kind===kind);
  const people=d.people.filter(same);
  // Bölge ve rol kiralayanın profiline aittir. Kategori halinde yalnız o kalemin tutarı toplanır.
  const selected=[];
  for(const r of d.rentals){
    if((city||kind)&&!same(byId.get(r.renter))||status&&r.status!==status||channel&&r.channel!==channel)continue;
    if(!category){selected.push(r);continue}
    const items=r.items.filter(x=>x[1]===category);if(!items.length)continue;
    const cost=i=>items.reduce((s,x)=>s+x[i],0);
    selected.push({...r,items,net:cost(2),fee:cost(3),gross:cost(4),discount:cost(5),refund:cost(6)})
  }
  const ids=new Set(selected.map(x=>x.id));
  const tickets=d.tickets.filter(t=>(!(category||status||channel)||ids.has(t.rental))&&(!(city||kind)||same(byId.get(t.user))));
  const forPeriod=(a,b)=>{
    const inside=x=>x&&x>=a&&x<=b;
    const done=selected.filter(r=>r.valid&&inside(r.day)).sort((x,y)=>y.day.localeCompare(x.day));
    const orders=selected.filter(r=>inside(r.created)).sort((x,y)=>y.created.localeCompare(x.created));
    const renters=rank(done,'renter'),owners=rank(done,'owner'),repeat=renters.filter(x=>x.n>=2);
    const newRenters=renters.filter(x=>inside(byId.get(x.name)?.first));
    const newcomers=people.filter(x=>inside(x.created));
    const cancelled=orders.filter(x=>x.status==='cancelled'), rejected=orders.filter(x=>['expired','rejected'].includes(x.status));
    const opened=tickets.filter(t=>inside(t.created)), resolved=tickets.filter(t=>inside(t.resolved));
    const open=tickets.filter(t=>estimateOpen(t,b,d.today)),answered=tickets.filter(t=>inside(t.answered));
    const timely=resolved.filter(t=>t.met===true),measured=resolved.filter(t=>typeof t.met==='boolean');
    const listings=d.listings.filter(l=>(!category||l.category===category)&&l.status==='published'&&l.available!=='busy');
    const categoryGroups=new Map();
    for(const r of done)for(const name of unique(r.items.map(x=>x[1]))){
      if(!categoryGroups.has(name))categoryGroups.set(name,{name,rows:[],net:0,n:0,supply:listings.filter(x=>x.category===name).length});
      const g=categoryGroups.get(name);g.rows.push(r);g.n++;g.net+=r.items.filter(x=>x[1]===name).reduce((v,x)=>v+x[2],0)
    }
    const categories=[...categoryGroups.values()].sort((x,y)=>y.n-x.n||y.net-x.net);
    return {a,b,done,orders,renters,owners,repeat,newRenters,newcomers,cancelled,rejected,opened,resolved,open,answered,timely,measured,categories,listings,
      series:series(done,a,b),gross:sum(done,'gross'),net:sum(done,'net'),fee:sum(done,'fee'),avg:mean(done,'net'),repeatPct:ratio(repeat.length,renters.length),
      cancelPct:ratio(cancelled.length,orders.length),resolution:mean(resolved,'hours'),response:mean(answered,'reply'),sla:ratio(timely.length,measured.length)}
  };
  const cur=forPeriod(start,end), prevStart=add(start,-count),prev=prevStart>=d.scope.start?forPeriod(prevStart,add(start,-1)):null;
  const active=selected.filter(r=>r.status==='in_progress'), waiting=selected.filter(r=>r.status==='pending');
  const pickups=selected.filter(r=>r.status==='confirmed'&&r.start===d.today),returns=active.filter(r=>r.end===d.today);
  const overdue=active.filter(r=>r.end<d.today),disputes=selected.filter(r=>r.dispute==='open');
  const live=tickets.filter(t=>!['closed','resolved'].includes(t.status));
  const damage=live.filter(t=>/hasar|damage|eksik parça/i.test(t.category));
  const past=live.filter(t=>t.state==='breached');
  return {d,q,start,end,count,byId,people,cur,prev,active,waiting,pickups,returns,overdue,disputes,live,damage,past,selected,tickets}
}

// Taşınabilir XLSX. Metinler açıkça inlineStr olarak yazılır, formül çalıştırılmaz.
const enc=new TextEncoder();
const U16=n=>[n&255,(n>>>8)&255],U32=n=>[...U16(n),...U16(n>>>16)];
function crc(bytes){
 let c=-1;for(const byte of bytes){c^=byte;for(let i=0;i<8;i++)c=c&1?(c>>>1)^0xedb88320:c>>>1}return ~c
}
function zip(files){
 const parts=[],index=[];let offset=0;
 for(const [path,xml] of Object.entries(files)){
  const name=enc.encode(path),data=enc.encode(xml);
  const info=[...U16(20),0,0,0,0,0,0,33,0,...U32(crc(data)),...U32(data.length),...U32(data.length),...U16(name.length),0,0];
  const head=new Uint8Array([80,75,3,4,...info,...name]);
  parts.push(head,data);index.push(...[80,75,1,2,20,0,...info,0,0,0,0,0,0,0,0,0,0,...U32(offset),...name]);offset+=head.length+data.length
 }
 const n=Object.keys(files).length;
 return new Blob([...parts,new Uint8Array(index),new Uint8Array([80,75,5,6,0,0,0,0,...U16(n),...U16(n),...U32(index.length),...U32(offset),0,0])],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}
function workbook(rows){
 const ns='http://schemas.openxmlformats.org/',sheet=ns+'spreadsheetml/2006/main',rel=ns+'officeDocument/2006/relationships';
 const rels=(type,target)=>`<Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`;
 const xml=v=>String(v??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 const ct='application/vnd.openxmlformats-officedocument.spreadsheetml.';
 const cell=v=>Number.isFinite(v)?'<c><v>'+v+'</v></c>':'<c t="inlineStr"><is><t>'+xml(v)+'</t></is></c>';
 return zip({'[Content_Types].xml':`<Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${ct}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${ct}worksheet+xml"/></Types>`,
 '_rels/.rels':rels('officeDocument','xl/workbook.xml'),
 'xl/workbook.xml':`<workbook xmlns="${sheet}" xmlns:r="${rel}"><sheets><sheet name="BendeVar" sheetId="1" r:id="rId1"/></sheets></workbook>`,
 'xl/_rels/workbook.xml.rels':rels('worksheet','worksheets/sheet1.xml'),
 'xl/worksheets/sheet1.xml':`<worksheet xmlns="${sheet}"><cols><col min="1" max="1" width="37" customWidth="1"/><col min="2" max="6" width="23" customWidth="1"/></cols><sheetData>${rows.map(r=>'<row>'+r.map(cell).join('')+'</row>').join('')}</sheetData></worksheet>`})
}
function excel(rows,name){
 const url=URL.createObjectURL(workbook(rows)),a=document.createElement('a');a.href=url;a.download=name+'.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)
}

function el(tag,attrs,...children){
 const e=document.createElement(tag);
 for(const [k,v] of Object.entries(attrs||{})){
  if(v==null||v===false)continue;
  if(k.startsWith('on')&&typeof v==='function')e.addEventListener(k.slice(2),v);
  else e.setAttribute(k,v===true?'':String(v))
 }
 e.append(...children.flat(Infinity).filter(x=>x!==false&&x!=null));return e
}
/* ---------- Veri: sunucudan, bütün kayıtlar tek listede ---------- */
let db=null,original=[],isler=[],ekip=[];
const D={oturum:null,git(url){if(/^#\/musteriler\/\d+/.test(url)){openPerson(+url.split('/')[2].split('?')[0]);return}panelKapat();if(location.hash!==url)location.hash=url;else render()}};
// Örnek işletme verisinin kiralama, talep ve ilan numaraları bu sınırın üstündedir (sunucu: crm-veri.js DERS_NO)
const ORNEK_NO=1e9,ornek=id=>id>ORNEK_NO,yerelNo=id=>id-ORNEK_NO;
const api={get:async path=>path.includes('campaigns/performance')?{campaigns:db.campaigns,attributionWindowDays:db.window}:db};
// Varsayılan dönem: son 30 gün (kapsamın başından önceye taşmaz)
const donemBasi=()=>[add(db.today,-29),db.scope.start].sort().at(-1);
// Sitedeki ve örnek verideki benzer kategoriler panoda tek adla toplanır; kayıtlardaki ad değişmez
let kategoriGrubu={};
const kategoriAdi=k=>kategoriGrubu[k]||k;
let yukSira=0;
/* Değişen konu → panonun yeniden istediği listeler. Yalnız destek değiştiyse kiralama ve müşteri listesi taşınmaz. */
const PARCA={customers:['people'],rentals:['people','rentals','listings','cohort'],listings:['people','listings'],support:['tickets','messages'],finance:['rentals'],campaigns:['campaigns'],tasks:[],system:[]};
async function yukle(konular){
 const no=++yukSira,q='?source=all',parca=konular&&db?[...new Set(konular.flatMap(k=>PARCA[k]||[]))]:null;
 const [veri,is]=await Promise.all([parca&&!parca.length?{}:BV.get('/api/crm/desk'+q+(parca?'&parts='+parca.join(','):'')),BV.get('/api/crm/work'+q)]);
 if(no!==yukSira){if(parca)eksik=[...new Set([...eksik,...konular])];return false}
 if(veri.categoryGroups)kategoriGrubu=veri.categoryGroups;
 for(const r of veri.rentals||[])for(const i of r.items)i[1]=kategoriAdi(i[1]);
 for(const l of veri.listings||[])l.category=kategoriAdi(l.category);
 db={...(parca?db:{}),...veri,segments:D.oturum.segments};isler=is.items;return true
}
let eksik=[]; // daha yeni bir istek yüzünden atılan parçalar bir sonraki yenilemede yeniden istenir
const hataMetni=e=>e?.message||'İşlem tamamlanamadı. Yeniden dene.';
/** Sunucuya yazar, sonra ekranı güncel veriyle yeniler. Hata olursa false döner. */
async function islem(is,mesaj,hata){
 try{const y=await is();if(mesaj)bildir(mesaj);return y??true}
 catch(e){if(e.status===401)kapi('giris');if(hata)hata.textContent=hataMetni(e);else bildir(hataMetni(e));return false}
}
async function tazele(){menuSayaci();if(await yukle()){await render(false);akis?.guncellendi()}}
const KIRA={pending:'Onay bekliyor',approved:'Onaylandı',confirmed:'Kesinleşti',in_progress:'Kirada',completed:'Tamamlandı',cancelled:'İptal edildi',rejected:'Reddedildi',expired:'Süresi doldu',refunded:'Bedeli iade edildi'};
// Kiralamanın yedi aşaması; sunucu hesaplar (kiralama-akis.js), site kullanıcıya aynı adı gösterir
const ASAMA={new:'Yeni Talep',awaiting:'Onay Bekliyor',approved:'Onaylandı',active:'Devam Ediyor',returning:'İade Bekliyor',completed:'Tamamlandı',cancelled:'İptal Edildi'};
const asamaRengi=s=>s==='completed'||s==='active'||s==='approved'?'ok':s==='cancelled'?'bad':'amber';
const $=q=>document.querySelector(q);
const modal=$('[data-panel]'),body=$('[data-panel-ic]'),stack=[];
function panel(title,fn){stack.push({title,fn});repaint()}
function repaint(){
 const top=stack.at(-1);if(!top){panelKapat();return}
 $('[data-panel-baslik]').textContent=top.title;$('[data-panel-geri]').hidden=stack.length<2;
 body.replaceChildren(top.fn());body.scrollTop=0;
 if(!modal.open)modal.showModal();
 $('[data-panel-baslik]').focus()
}
function panelKapat(){stack.length=0;if(modal.open)modal.close()}
// Örnek kayıtlar salt okunurdur; onlara yazılan notlar yalnız bu tarayıcıda durur ve hiçbir göstergeyi etkilemez
const key='bendevar.pano.deneme',fresh=()=>({notes:{}});
let local=fresh();
try{local={...local,...JSON.parse(localStorage.getItem(key)||'{}')}}catch{}
let delay;
function bildir(s){
 const n=$('#notice');n.hidden=false;n.textContent=s;clearTimeout(delay);delay=setTimeout(()=>n.hidden=true,3100)
}
function save(s='Değişiklik kaydedildi'){
 try{localStorage.setItem(key,JSON.stringify(local));bildir(s)}catch{bildir('Bu tarayıcıda değişiklikler yalnızca sayfa açıkken saklanır.')}
 render(false)
}
/* Ekip notları sunucuya yazılır; yalnız örnek kiralama ve taleplerin notu bu tarayıcıda durur. */
const NOT_UCU={p:id=>({oku:'/api/crm/customers/'+id,yaz:['/api/crm/customers/'+id+'/notes',m=>({body:m})]}),
 r:id=>({oku:'/api/admin/rentals/'+id,yaz:['/api/admin/notes',m=>({targetType:'rental',targetId:id,body:m})]}),
 t:id=>({oku:'/api/crm/service/tickets/'+id+'?source=web',yaz:['/api/crm/service/tickets/'+id+'/notes',m=>({body:m})]})};
const noteBox=(type,id)=>{
 const yerel=type!=='p'&&ornek(id),k=type+(yerel?yerelNo(id):id),uc=yerel?null:NOT_UCU[type](id),box=div('dk-notes'),error=div('dk-error'),input=el('textarea',{placeholder:'Yalnız ekip için bir not yaz…','aria-label':'İç not',maxlength:'600',rows:3});
 const paint=a=>box.replaceChildren(...(a||[]).map(x=>div('dk-evidence',sub([x.time||an(x.createdAt),x.author||'Ekip'].join(' · ')),txt(x.text||x.body))));
 if(yerel)paint(local.notes[k]);
 else BV.get(uc.oku).then(y=>paint(y.notes)).catch(()=>box.replaceChildren(sub('Eski notlar yüklenemedi.')));
 const ekle=btn('dk-btn',async()=>{
  const m=input.value.trim();error.textContent='';if(m.length<3){error.textContent='Not en az 3 karakter olmalı.';input.focus();return}
  if(yerel){(local.notes[k]??=[]).unshift({time:new Date().toLocaleDateString('tr-TR'),text:m,author:'Sen'});input.value='';save('Not bu tarayıcıya kaydedildi');paint(local.notes[k]);return}
  ekle.disabled=true;const y=await islem(()=>BV.post(uc.yaz[0],uc.yaz[1](m)),'Not kaydedildi',error);ekle.disabled=false;if(y){input.value='';paint(y.notes)}
 },icon('arti'),'Not ekle');
 return div('dk-form',E('h3','','Ekip notları'),box,input,error,ekle,yerel&&sub('Bu kayıt sunucuda değiştirilemez; not yalnız bu tarayıcıda durur.'))
};
/** Profil fotoğrafı; yoksa ya da açılmazsa adın baş harfleri. Ad her zaman yanında yazdığı için süslemedir. */
const yuz=(ad,src,buyuk)=>{
 const harf=String(ad||'').split(/\s+/).filter(x=>/^\p{L}/u.test(x)).slice(0,2).map(x=>x[0].toLocaleUpperCase('tr')).join('')||'?',kap=div('dk-yuz'+(buyuk?' dk-yuz--buyuk':''));
 kap.setAttribute('aria-hidden','true');
 if(!src){kap.textContent=harf;return kap}
 const im=el('img',{src,alt:'',width:buyuk?64:32,height:buyuk?64:32,decoding:'async'});im.addEventListener('error',()=>{kap.textContent=harf});kap.append(im);return kap
};
const infoBlock=rows=>div('dk-math',rows.map(([k,x])=>line(txt(k),b(x??'—'))));
const yonetimBagi=(yol,ad)=>el('a',{href:'/crm/operasyon#/'+yol,class:'dk-link'},ad,icon('arrow'));
/** Müşteri kartı: hesap bilgileri, işlem toplamı, kayıt, kiralama ve destek geçmişi ile hareketler. Hepsi sunucudan okunur. */
function musteriKarti(id){
 const kap=div('dk',sub('Müşteri bilgileri yükleniyor…')),yol='/api/crm/customers/'+id;
 const satirlar=(kayitlar,cevir)=>div('dk-results',kayitlar.map(x=>{const y=cevir(x);return btn('dk-result',y.run,div('',b(y.title),sub(y.detail)),txt(y.value),icon('arrow'))}));
 /** Sayfalı geçmiş: ilk sayfa hemen gelir, kalanlar "Daha fazla" ile eklenir. */
 const gecmis=(baslik,uc,ad,cevir,bosluk)=>{
  const govde=div('dk'),alt=div('dk-nav');let sayfa=0;
  const getir=async()=>{
   try{const y=await BV.get(yol+uc+(uc.includes('?')?'&':'?')+'page='+(sayfa+1));sayfa=y.page;
    if(!y.total)govde.replaceChildren(sub(bosluk));else govde.append(cevir(y[ad]));
    alt.replaceChildren(...(y.page<y.pageCount?[btn('dk-btn',e=>{e.currentTarget.disabled=true;getir()},'Daha fazla göster')]:[]))
   }catch(e){alt.replaceChildren(sub(hataMetni(e)),btn('dk-btn',getir,'Yeniden dene'))}
  };
  getir();return div('dk dk-gecmis',E('h3','',baslik),govde,alt)
 };
 const hareket=l=>div('dk-hareket',l.map(x=>div('',txt(x.text),sub(an(x.at)))));
 BV.get(yol).then(v=>{
  const m=v.customer,a=m.activity,hesap=infoBlock([['Müşteri ID',m.code],['Adı ve soyadı',m.name],['E-posta',m.email||'Kayıtlı değil'],['Telefon',m.phone||'Kayıtlı değil'],['Kayıt tarihi',an(m.createdAt)],['Kayıt yöntemi',yontemAdi(m)],['Hesap durumu',m.accountLabel+(m.accountNote?' ('+m.accountNote+')':'')],['Müşteri türü',musteriTuru(m.kind)],m.userId&&['Site hesabı','#'+m.userId],m.userId&&['Son giriş',m.lastLoginAt?an(m.lastLoginAt):'Henüz yok'],['Konum',[m.district,m.city].filter(Boolean).join(', ')||'Kayıtlı değil']].filter(Boolean)),
  toplam=infoBlock([['Toplam işlem',sayi(a.total)],['Kiralama talebi',sayi(a.rented)],['Kiraya verme talebi',sayi(a.rentedOut)],['İlan',sayi(a.listings)],['Destek talebi',sayi(a.tickets)],['Toplam kiralama',sayi(m.rentalTotal)+(m.rentals!==m.rentalTotal?' ('+sayi(m.rentals)+' tamamlandı)':'')],['Toplam harcama',money(m.netSpendKurus)],['Eşya sahibi payı',money(m.ownerEarningKurus)],['Son işlem',m.lastActivityAt?an(m.lastActivityAt):'Henüz yok']]);
  hesap.classList.add('dk-duz');toplam.classList.add('dk-duz');
  kap.replaceChildren(div('dk-kisi-ust',yuz(m.name,m.avatar,true),div('',b(m.name),sub(m.code))),E('h3','','Kişisel hesap bilgileri'),hesap,E('h3','','İşlemler'),toplam,sub('Toplam kiralama onaylanan, süren ve tamamlananları sayar. Harcamaya yalnız tamamlananlar girer.'),
   div('dk dk-gecmis',E('h3','','Kayıt geçmişi'),hareket(v.registration)),
   gecmis('Kiralama geçmişi','/rentals','rentals',l=>satirlar(l,r=>({title:r.title,detail:[r.reference,r.role==='renter'?'Kiraladı':'Kiraya verdi',aralik(r.start,r.end)].join(' · '),value:r.stageLabel,run:()=>kiralamaAc({id:r.id,ref:r.reference})})),'Henüz kiralaması yok.'),
   gecmis('Destek talebi geçmişi','/support','records',l=>satirlar(l,t=>({title:t.subject,detail:[t.reference,an(t.createdAt),t.unverifiedSender&&'hesapsız form, aynı e-posta'].filter(Boolean).join(' · '),value:t.stageLabel,run:()=>t.kind==='contact'?destekAc('mesaj',t.id,t.reference):ornek(t.id)?sentetikTalep(t.id):destekAc('talep',t.id,t.reference)})),'Henüz destek talebi yok.'),
   gecmis('Müşteri hareketleri','/timeline','events',hareket,'Henüz hareket yok.'))
 }).catch(e=>kap.replaceChildren(empty(hataMetni(e))));
 return kap
}
function openPerson(id){
 const p=db.people.find(x=>x.id===id);
 if(!p){panel('Müşteri',()=>div('dk',musteriKarti(id),yonetimBagi('musteriler/'+id,'Düzenle ya da arşivle'),noteBox('p',id)));return} // pano verisinden yeni kayıt
 panel(p.name+' · '+p.code,()=>{
 const r=db.rentals.filter(x=>x.renter===id&&x.valid),owner=db.rentals.filter(x=>x.owner===id&&x.valid),l=db.listings.filter(x=>x.owner===id),t=db.tickets.filter(x=>x.user===id);
 return div('dk',line(tag(AD.musteriRol[p.kind],'ok'),tag(db.segments.find(x=>x.code===p.segment)?.label||'Yeni üye')),musteriKarti(id),
 div('dk-grid',[['Kiraladığı',r,'r'],['Kiraya verdiği',owner,'r'],['İlanlar',l,'l'],['Destek',t,'t']].map(([title,rows,k])=>btn('dk-btn',()=>show(activeDesk,title,k,rows),title+' · '+rows.length))),yonetimBagi('musteriler/'+id,'Düzenle ya da arşivle'),noteBox('p',id))
 })
}
const kisiAdi=k=>k&&E('span','dk-yuzlu',yuz(k.name,db.people.find(x=>x.id===k.id)?.avatar),txt(k.name));
const kiraGorsel=(r,buyuk)=>r.image?el('img',{class:'dk-urun'+(buyuk?' dk-urun--buyuk':''),src:r.image.src||r.image,alt:'',width:56,height:56,loading:'lazy'}):div('dk-urun dk-urun--bos',icon('kiralamalar'));
/** Kiralamanın sunucudaki güncel kaydı: kişiler, tarihler, tutar ve durum değiştirme. Site aynı satırı okur. */
const SIPARIS_KAYNAGI={web:'Web sitesi',assistant_web:'Web sitesi, asistan',assistant_desktop:'Masaüstü, asistan'};
/** Sipariş, ödeme, teslimat ve iptal alanları. tutar: pano verisinde olmayan yeni kayıtta bedel ve indirim de burada yazılır. */
function siparisBlogu(r,d,tutar){
 const zamanli=x=>x.at?x.label+', '+an(x.at):x.label,iade=d.refund&&{pending:'iade sürüyor',succeeded:'iade edildi',failed:'iade başarısız, yeniden denenecek'}[d.refund.status];
 const blok=infoBlock([['Kategori',d.category],['Adet',d.quantity+' eşya'],['Süre',d.days+' gün'],['Sipariş kaynağı',SIPARIS_KAYNAGI[r.requestSource]||'Web sitesi'],
  tutar&&['Kiralama bedeli',money(d.subtotalKurus)],tutar&&['İndirim',money(d.discountKurus)],['Ek ücret',d.feeKurus?money(d.feeKurus):'Yok'],
  ['Depozito',d.deposit.amountKurus?money(d.deposit.amountKurus)+', '+d.deposit.statusLabel:'Yok'],['Ödeme yöntemi',d.payment.method||'Henüz ödenmedi'],d.payment.paidAt&&['Ödeme tarihi',an(d.payment.paidAt)],
  d.payment.lastFailure&&['Son ödeme denemesi',d.payment.lastFailure],d.refund&&['Ödeme iadesi',money(d.refund.amountKurus)+', '+iade],['Teslimat',zamanli(d.delivery)],['İade',zamanli(d.return)],
  d.closed&&[r.status==='cancelled'?'İptal eden':'Kapatan',(AD.aktor[d.closed.by]||'Belirtilmedi')+', '+an(d.closed.at)]].filter(Boolean));
 blok.classList.add('dk-duz');return blok
}
function kiraKaydi(id,tutar){
 const kap=div('dk',sub('Kiralama yükleniyor…'));
 const ciz=v=>{
  const r=v.rental,g=v.transitions,acik=g.filter(x=>x.allowed);
  const blok=infoBlock([['Kiralama numarası',r.reference],['Kiralayan',kisiAdi(r.renter)],['Kiralayanın e-postası',r.renter?.email],['Ürün sahibi',kisiAdi(r.owner)],['Başlangıç',gun(r.start)],['Bitiş',gun(r.end)],['Toplam ücret',money(r.totalKurus)],['Ödeme',r.paymentLabel],['Oluşturulma',an(r.createdAt)],r.statusReason&&['Açıklama',r.statusReason]].filter(Boolean));
  blok.classList.add('dk-duz');
  const parca=[div('dk-kira-ust',kiraGorsel(r,true),div('',b(r.title),div('dk-kira-durum',tag(r.stageLabel,asamaRengi(r.stage))))),blok];
  if(v.detail)parca.push(E('h3','','Sipariş ayrıntısı'),siparisBlogu(r,v.detail,tutar));
  if(v.readOnly)parca.push(sub('Bu kaydın durumu değiştirilemez.'));
  else if(!acik.length)parca.push(sub(g[0]?.why||'Bu kiralamanın durumu değişmez.'));
  else{
   const sec=el('select',{'aria-label':'Yeni durum'},...acik.map(x=>el('option',{value:x.to},x.label))),not=E('p','dk-sub',''),hata=div('dk-error'),ek=div('dk-form');
   hata.setAttribute('role','alert');
   const alis=el('input',{type:'time',value:'10:00'}),iade=el('input',{type:'time',value:'18:00'}),neden=el('textarea',{rows:3,maxlength:250,placeholder:'En az 10 karakter'});
   const degis=()=>{not.textContent=acik.find(x=>x.to===sec.value).note;hata.textContent='';ek.replaceChildren(...(sec.value==='approved'?[E('label','','Teslim saati',alis),E('label','','İade saati',iade)]:sec.value==='cancelled'?[E('label','','İptal gerekçesi',neden)]:[]))};
   const kaydet=btn('dk-btn primary',async()=>{
    const to=sec.value,govde={to,expectedStage:r.stage};hata.textContent='';
    if(to==='approved'){if(!alis.value||!iade.value){hata.textContent='Teslim ve iade saatini seç.';return}govde.pickupTime=alis.value;govde.returnTime=iade.value}
    if(to==='cancelled'){govde.reason=neden.value.trim();if(govde.reason.length<10){hata.textContent='Gerekçe en az 10 karakter olmalı.';neden.focus();return}}
    kaydet.disabled=true;const y=await islem(()=>BV.post('/api/crm/rentals/'+id+'/status',govde),'Durum kaydedildi: '+ASAMA[to]+'.',hata);kaydet.disabled=false;
    if(y){ciz(y);await tazele()}
   },'Durumu kaydet');
   sec.onchange=degis;degis();
   const kapali=g.filter(x=>!x.allowed);
   parca.push(div('dk-form dk-kira-form',E('h3','','Durumu değiştir'),E('label','','Yeni durum',sec),not,ek,hata,kaydet,
    kapali.length&&el('details',null,el('summary',null,'Şu an seçilemeyen durumlar'),...kapali.map(x=>sub(x.label+': '+x.why)))))
  }
  kap.replaceChildren(...parca)
 };
 BV.get('/api/crm/rentals/'+id).then(ciz).catch(e=>kap.replaceChildren(empty(hataMetni(e))));
 return kap
}
function kiralamaAc(r){
 const raw=db.rentals.find(x=>x.id===r.id);
 if(!raw){panel('Kiralama',()=>div('dk',kiraKaydi(r.id,true)));return} // liste pano verisinden yeni olabilir
 panel('Kiralama · '+r.ref,()=>div('dk',kiraKaydi(r.id),E('h3','','Tutar ayrıntısı'),
 infoBlock([['Kiralama bedeli',money(raw.gross)],['İndirim',money(raw.discount)],['İade tutarı',money(raw.refund)],['Net hacme giren',money(raw.valid?raw.net:0)],['Kapanış',raw.day?gun(raw.day):'—'],['Komisyona giren',money(raw.valid?raw.fee:0)]]),
 div('dk-grid',btn('dk-btn',()=>openPerson(raw.renter),'Kiracı · '+code(activeDesk,raw.renter)),btn('dk-btn',()=>openPerson(raw.owner),'Sahip · '+code(activeDesk,raw.owner))),noteBox('r',r.id)))
}
// İlanın görünen numarası (siteninki #12, örnek ilanınki kendi kodu)
const ilanNo=id=>db.listings.find(x=>x.id===+id)?.ref||'#'+id;
const ILAN_DURUM={draft:'Taslak',pending_review:'Onay Bekliyor',changes_requested:'Düzeltme Bekliyor',published:'Yayında',rejected:'Reddedildi',paused:'Duraklatıldı',suspended:'Askıda',archived:'Arşivde',removed:'Kaldırıldı'};
function ilanAc(l){panel(l.title,()=>div('dk',infoBlock([['Kategori',l.category],['İlan durumu',ILAN_DURUM[l.status]||l.status],['Eklenme',gun(l.created)]]),btn('dk-link',()=>openPerson(l.owner),'Ürün sahibine git',icon('arrow')),!ornek(l.id)&&btn('dk-link',()=>ilanIncele(l.id),'İlan ayrıntısı ve onay kararı',icon('arrow')),list(activeDesk,'r',db.rentals.filter(r=>r.items.some(i=>i[0]===l.id)),'Bu ilan için açılmış tüm kiralama talepleri')))}
function sentetikTalep(id){
 panel('Destek kaydı',()=>{
  const t=db.tickets.find(x=>x.id===id),r=db.rentals.find(x=>x.id===t.rental);
  const who=selectBox('Sorumlu',unique(['Atanmadı',...ekip.map(x=>x.name),t.agent]),t.agent||'Atanmadı'),status=selectBox('Durum',['Açık','İnceleniyor','Müşteriyi bekliyor','Çözüldü'],AD.talep[t.status]),priority=selectBox('Öncelik',['Düşük','Normal','Yüksek','Acil'],AD.oncelik[t.priority]);
  const summary=el('textarea',{placeholder:'Çözerken ne yapıldığını kısaca yaz.','aria-label':'Çözüm özeti',rows:2,maxlength:400},t.summary||''),error=div('dk-error');
  const writable=!ornek(id)&&!t.resolved;
  const saveBtn=btn('dk-btn primary',async()=>{
   const st=Object.keys(AD.talep).find(k=>AD.talep[k]===status.value);
   if(st==='resolved'&&(!summary.value.trim()||who.value==='Atanmadı')){error.textContent='Çözümü kaydetmek için bir sorumlu ve çözüm özeti gir.';return}
    const kisi=ekip.find(x=>x.name===who.value)?.id??null,oncelik=Object.keys(AD.oncelik).find(k=>AD.oncelik[k]===priority.value),ozet=summary.value.trim();error.textContent='';saveBtn.disabled=true;
    const oldu=await islem(async()=>{
     if(who.value!==(t.agent||'Atanmadı'))await BV.post('/api/crm/service/tickets/'+id+'/assign',{assigneeId:kisi});
     const g={...(st!==t.status&&{status:st}),...(oncelik!==t.priority&&{priority:oncelik})};
     if(Object.keys(g).length)await BV.patch('/api/admin/support/tickets/'+id,g);
     if(ozet.length>2)await BV.post('/api/crm/service/tickets/'+id+'/notes',{body:(st==='resolved'?'Çözüm özeti: ':'')+ozet})
    },'Talep güncellendi.',error);
    saveBtn.disabled=false;if(oldu){panelKapat()}await tazele();return
  },'Güncelle');
  return div('dk',line(b(t.ref+' · '+t.category),tag(AD.talep[t.status],'ok')),infoBlock([['Durum',AD.talep[t.status]],['Sorumlu',t.agent||'Atanmadı'],['Açılış',gun(t.created)],['Öncelik',AD.oncelik[t.priority]],['İlk yanıt',hr(t.reply)],['Çözüm',t.resolved?hr(t.hours):'Bekliyor'],['Çözüm hedefi',db.resolutionTargets[t.priority]+' saat']]),
   r&&btn('dk-link',()=>kiralamaAc(r),r.ref+' · '+r.title,icon('arrow')),t.user&&btn('dk-link',()=>openPerson(t.user),'Müşteri profili',icon('arrow')),
   writable?div('dk-form',who.label,priority.label,status.label,summary,error,saveBtn,sub('Çözüldü seçilince müşteri sitede bildirim alır. Müşteriye yazmak için Ayrıntılı destek bölümünü kullan.')):sub(ornek(id)?'Örnek kayıt · salt okunur':'Çözülmüş kayıt · salt okunur'),noteBox('t',id))
 })
}
function selectBox(label,options,value){
 const a=el('select',{'aria-label':label},...options.map(x=>el('option',{value:x},x)));a.value=value||options[0];a.label=E('label','',label,a);return a
}

const E=(tag,cl,...children)=>el(tag,cl?{class:cl}:null,...children.flat(3));
const div=(cl,...c)=>E('div',cl,...c),txt=(s,cl='')=>E('span',cl,s),sub=s=>E('p','dk-sub',s),b=s=>E('strong','',s);
const btn=(cl,fn,...c)=>el('button',{type:'button',class:cl,onclick:fn},...c.flat(2));
const link=(url,...c)=>el('a',{href:url,class:'dk-link'},...c);
const num=(v,n=1)=>v==null?'—':v.toLocaleString('tr-TR',{maximumFractionDigits:n});
const money=v=>v==null?'—':(v/100).toLocaleString('tr-TR',{minimumFractionDigits:v%100?2:0,maximumFractionDigits:2})+' ₺';
const pct=v=>v==null?'—':'%'+num(v),hr=v=>v==null?'—':num(v)+' saat';
const tag=(v,color='')=>txt(v,'dk-tag '+color),line=(...c)=>div('dk-line',...c);
const empty=(s='Bu seçimde kayıt yok.')=>div('dk-empty',simge('bos'),txt(s));
const sc=(text)=>txt(text,'dk-caption');
const palette=['#0b9c61','#5274df','#f2a747','#8874ca','#d2635d','#32a8b3','#698683','#b4bfcd'];
const statusName=s=>KIRA[s]||({refunded:'Bedeli iade edildi',disputed:'İtiraz var'})[s]||s;
const category=s=>({account:'Hesap',listing:'İlan',rental:'Kiralama',payment:'Ödeme',damage:'Hasar',safety:'Güvenlik',other:'Diğer'})[s]||s;
/* Grafik renklerinin koyu mod karşılığı: yazılar açılır, kılavuz çizgileri ve beyaz halkalar zemine uyar; veri renkleri aynı kalır. */
const temaRengi=(ad,k,v)=>typeof v!=='string'?v:k==='fill'?(ad==='text'||ad==='svg'?BVTema.cift(v,'yazi'):ad==='circle'&&/^(#fff|white)$/.test(v)?BVTema.cift('#fff','zemin'):v):k==='stroke'?(/^(#fff|white)$/.test(v)?BVTema.cift('#fff','zemin'):/^(#dfe6e3|#dae4df|#ccd9d4|#dbe5e5|#c4cec8|#dde4e0|#eef1f2|#dfe7e3)$/.test(v)?BVTema.cift(v,'cizgi'):/^(#28483f|#2a4541|#74867c)$/.test(v)?BVTema.cift(v,'yazi'):v):v;
const S=(name,attrs={},...c)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',name);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,temaRengi(name,k,v));e.append(...c);return e};
const icon=(key)=>{
 const path={download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',filter:'M3 6h18M6 12h12M9 18h6',arrow:'M4 12h16m-6-6 6 6-6 6',search:'M17 17l5 5 M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0',spark:'M10 3q0 9 9 9-9 0-9 9 0-9-9-9 9 0 9-9ZM19 2v6m-3-3h6',up:'M4 17 17 4M6 4h11v11',info:'M12 22a10 10 0 1 1 0-20 10 10 0 1 1 0 20M12 11v5m0-9v.3'}[key];
 return path?S('svg',{class:'simge',viewBox:'0 0 24 24','aria-hidden':'true'},S('path',{d:path})):simge(key)
};
const tile=(title,about,content,action)=>E('section','dk-tile',div('dk-heading',div('',E('h2','',title),about&&sub(about)),action),content);
const moneyKeys={net:'Net hacim',gross:'Brüt hacim',fee:'Komisyon',n:'Kiralama'};
const code=(v,id)=>v.byId.get(id)?.code||'Üye #'+id;
const customer=id=>D.git('#/musteriler/'+id);
const choices=(opts,chosen,run)=>{
 const x=div('dk-choices');for(const [key,title] of opts){
 const a=btn('',()=>{for(const n of x.children)n.setAttribute('aria-pressed',String(a===n));run(key)},title);
 a.setAttribute('aria-pressed',String(key===chosen));x.append(a)}return x
};
const tip=(s)=>{const n=btn('dk-info',()=>panel('Nasıl hesaplanır?',()=>E('p','dk-def',s)),icon('info'));n.title=s;n.setAttribute('aria-label',s);return n};
const kelime=x=>String(x??'').toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replaceAll('ı','i');
const saatYaz=m=>m==null?'':' '+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
/** Kiralama listesinin zamanı: hepsi tamamlanmışsa tamamlanma anı, değilse talebin açıldığı an. Sıra ve satırdaki tarih aynı andır. */
const zamanEsasi=rows=>rows.length&&rows.every(r=>r.valid&&r.day)?'day':'created';
const zamanSirala=(rows,esas,yon)=>{const m=esas==='day'?1:0;return rows.slice().sort((x,y)=>yon*((x[esas]||'').localeCompare(y[esas]||'')||(x.min?.[m]??0)-(y.min?.[m]??0)||x.id-y.id))};
function record(v,type,r,esas){
 let title,detail,value,run,kisi=null;
 if(type==='p'){
   kisi=r;   title=r.name+' · '+r.code;detail=[AD.musteriRol[r.kind],r.city,gun(r.created)].filter(Boolean).join(' · ');value=sayi(r.count)+' kiralama';run=()=>customer(r.id)
 }else if(type==='t'){
   title=r.ref+' · '+category(r.category);detail=gun(r.created)+' · '+(r.agent||'Atanmamış')+' · '+AD.oncelik[r.priority];value=r.stageLabel||AD.talep[r.status];
   if(!ornek(r.id)&&r.subject)title=r.ref+' · '+r.subject;
   run=()=>ornek(r.id)?sentetikTalep(r.id):destekAc('talep',r.id,r.ref)
 }else if(type==='l'){
   title=r.title;detail=r.ref+' · '+r.category;value=ILAN_DURUM[r.status]||r.status;run=()=>ilanAc(r)
 }else if(type==='m'){
   title=r.ref+' · '+({kiralama:'Kiralama',odeme:'Ödeme',hasar:'Hasar',hesap:'Hesap',ilan:'İlan',oneri:'Öneri'}[r.topic]||r.topic);
   detail=an(r.at)+(r.test?' · Test':'')+(r.unread?' · Okunmadı':'');value=r.stageLabel;run=()=>destekAc('mesaj',r.id,r.ref)
 }else{
   title=r.title;detail=[r.ref,code(v,r.renter)+' → '+code(v,r.owner),...(esas==='day'?['Tamamlandı '+gun(r.day)+saatYaz(r.min?.[1])]:esas?['Talep '+gun(r.created)+saatYaz(r.min?.[0]),'Kiralama '+aralik(r.start,r.end)]:[r.valid?gun(r.day):aralik(r.start,r.end)]),r.status==='confirmed'&&r.pickup?an(r.pickup):r.status==='in_progress'&&r.due?an(r.due):null].filter(Boolean).join(' · ');
   value=r.valid?money(r.net):ASAMA[r.stage]||statusName(r.status);run=()=>kiralamaAc({...r,source:v.d.source})
 }
 return {title,detail,value,run,kisi}
}
function list(v,type,rows,desc=''){
 const box=div('dk-results'),bar=div('dk-nav'),area=div('dk-search');
 const input=el('input',{type:'search',placeholder:'Listede ara','aria-label':'Listede ara'});
 const esas=type==='r'?zamanEsasi(rows):null,hazirla=yon=>(esas?zamanSirala(rows,esas,yon):rows).map(x=>record(v,type,x,esas));
 let data=hazirla(-1),offset=0;
 const sira=esas&&rows.length>1&&choices([['-1','Yeniden eskiye'],['1','Eskiden yeniye']],'-1',k=>{data=hazirla(+k);offset=0;paint()});
 function paint(){
   const q=kelime(input.value),filtered=q?data.filter(x=>kelime(x.title+' '+x.detail+' '+x.value).includes(q)):data;
   const last=Math.min(filtered.length,offset+12);
   box.replaceChildren(...filtered.slice(offset,last).map(x=>btn('dk-result'+(x.kisi?' dk-result--kisi':''),x.run,x.kisi&&yuz(x.kisi.name,x.kisi.avatar),div('',b(x.title),sub(x.detail)),txt(x.value),icon('arrow'))));
   if(!filtered.length)box.append(empty('Eşleşen kayıt yok.'));
   bar.replaceChildren(sub(filtered.length?`${offset+1}–${last} / ${sayi(filtered.length)} kayıt`:'0 kayıt'));
   if(offset)bar.append(btn('dk-btn',()=>{offset-=12;paint()},'Geri'));
   if(last<filtered.length)bar.append(btn('dk-btn',()=>{offset+=12;paint()},'İleri'));
 }
 input.oninput=()=>{offset=0;paint()};area.append(icon('search'),input);paint();
 return div('dk',desc&&E('p','dk-def',desc),area,sira,bar,box)
}
const show=(v,title,type,rows,desc)=>panel(title+' · '+sayi(rows.length),()=>list(v,type,rows,desc));
const rentals=(v,t,rows,desc)=>show(v,t,'r',rows,desc);
const tickets=(v,t,rows,desc)=>show(v,t,'t',rows,desc);
function searchPanel(v){
 panel('Hızlı arama',()=>{
  const a=el('input',{type:'search',placeholder:'Müşteri kodu, ürün, talep veya işlem no','aria-label':'Kayıt ara'}),res=div('dk-results');
  const all=[...v.d.people.map(r=>['p',r]),...v.d.rentals.map(r=>['r',r]),...v.d.tickets.map(r=>['t',r]),...v.d.listings.map(r=>['l',r])];
  const index=all.map(([t,r])=>[kelime([r.title,r.name,r.ref,r.code,r.category].join(' ')),t,r]);
  a.oninput=()=>{res.replaceChildren();const q=kelime(a.value.trim());if(!q)return;
    const match=index.filter(x=>x[0].includes(q));res.append(sub(sayi(match.length)+' eşleşme'+(match.length>20?' · ilk 20 gösteriliyor':'')));
    match.slice(0,20).forEach(([,t,r])=>{const x=record(v,t,r);res.append(btn('dk-result',x.run,div('',b(x.title),sub(x.detail)),txt(x.value),icon('arrow')))})
  };setTimeout(()=>a.focus(),70);
  return div('dk',div('dk-search',icon('search'),a),sub('Bütün tarihler taranır. Ad, ürün veya kodla arayabilirsin.'),res)
 })
}
function delta(value,prev,invert=false,points=false){
 if(value==null||prev==null||(!points&&!prev))return sc(prev===0?'Önceki 0':'Karşılaştırma yok');
 const diff=points?value-prev:100*(value-prev)/prev;
 return tag((diff>0?'↗ ':diff<0?'↘ ':'')+(points?num(Math.abs(diff))+' puan':pct(Math.abs(diff))),!diff?'':(diff>0)!==invert?'ok':'bad')
}
function spark(arr,tone){
 if(!arr.length||Math.max(...arr)===0||arr.length<2)return null;
 const max=Math.max(...arr),path=arr.map((x,i)=>(i?'L':'M')+(i*74/(arr.length-1))+','+(25-x*22/max)).join(' ');
 return S('svg',{class:'dk-spark',viewBox:'0 0 76 28','aria-hidden':true},S('path',{d:path+' L74,28 L0,28 Z',fill:tone,opacity:.09}),S('path',{d:path,fill:'none',stroke:tone,'stroke-width':1.65,'stroke-linejoin':'round'}))
}
function metric(title,value,about,run,foot,series=[],i=0){
 const a=btn('dk-metric',run,line(txt(title),icon('up')),line(b(value),spark(series,palette[i])),div('dk-foot',foot));
 a.title=about;return div('dk-box',a,tip(about))
}
function bars(rows,fn,format=x=>sayi(x.n),max=null){
 if(!rows.length)return empty();
 const high=max??Math.max(...rows.map(x=>x.n),1);
 return div('dk-bars',rows.map((x,i)=>{
   const bar=div('dk-fill');bar.style.width=Math.max(0,Math.min(100,x.n/high*100))+'%';
   bar.style.background=x.color||palette[0];
   return btn('dk-bar',()=>fn(x),line(txt(x.name),b(format(x))),div('dk-track',bar),x.note&&sub(x.note))
 }))
}
function ring(title,about,rows,fn,unit='kayıt'){
 const total=sum(rows,'n');let at=0;
 const svg=S('svg',{viewBox:'0 0 130 130','aria-hidden':'true'});
 const legend=rows.map((x,i)=>{
   const len=x.n*100/total,color=palette[i%palette.length];
   const path=S('circle',{cx:65,cy:65,r:54,'pathLength':100,fill:'none',stroke:color,'stroke-width':15,'stroke-dasharray':Math.max(len*.8,len-(rows.length===1?0:.65))+' 100','stroke-dashoffset':-at,transform:'rotate(-90 65 65)'});
   const dot=txt('','dk-dot');dot.style.background=color;at+=len;
   const row=btn('dk-legend',()=>fn(x),dot,txt(x.name),b(sayi(x.n)),sc(pct(len)));
   for(const z of [row,path]){z.onmouseenter=()=>path.setAttribute('stroke-width','20');z.onmouseleave=()=>path.setAttribute('stroke-width','15')}
   path.onclick=()=>fn(x);svg.append(path);return row
 });
 return tile(title,about,total?div('dk-ringwrap',div('dk-ring',svg,div('',b(sayi(total)),sc(unit))),div('dk-legends',legend)):empty())
}
let gradientSeq=0;
function trend(v,key='n',columns=false){
 const area=div('dk-plot'),c=v.cur,p=v.prev,caption=sub(''),heading=E('h2','','');
 const summary=div('dk-sum');
 const time=x=>x.a===x.b?gun(x.a,true):aralik(x.a,x.b);
 function draw(k){
  heading.textContent=columns?'Komisyon geliri':k==='n'?'Tamamlanan kiralamalar':moneyKeys[k];
  const fmt=x=>k==='n'?sayi(x):money(x), val=x=>k==='n'?x.done.length:x[k];
  const s=c.series,last=p?.series, prior=last&&last.length===s.length?last:null;
  const max=Math.max(1,...s.map(a=>a[k]),...(prior||[]).map(a=>a[k]));
  const pow=10**Math.floor(Math.log10(max/4));
  const step=Math.max(1,Math.ceil(max/4/pow)*pow);
  const W=620,H=192,base=169,left=k==='n'?32:69,right=606;
  const x=i=>left+(right-left)*(columns||s.length===1?(i+.5)/s.length:i/(s.length-1));
  const y=a=>base-a[k]/(step*4)*151;
  const svg=S('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':heading.textContent+' · '+fmt(val(c))});
  const id='dkGrad'+(++gradientSeq);
  svg.append(S('defs',{},S('linearGradient',{id,x1:0,y1:0,x2:0,y2:1},S('stop',{offset:'0%','stop-color':'#0aaf63','stop-opacity':'.25'}),S('stop',{offset:'100%','stop-color':'#0aaf63','stop-opacity':'.018'}))));
  for(let i=0;i<5;i++){
   const h=base-i*151/4;
   svg.append(S('line',{x1:left,x2:right,y1:h,y2:h,stroke:'#dbe5e5','stroke-dasharray':i?'3 4':'0'}),S('text',{x:left-7,y:h+4,'text-anchor':'end'},k==='n'?sayi(step*i):num(step*i/100,2)))
  }
  const path=arr=>arr.map((a,i)=>(i?'L':'M')+x(i)+','+y(a)).join(' ');
  if(prior&&s.length>1)svg.append(S('path',{d:path(prior),fill:'none',stroke:'#98a6c4','stroke-width':1.8,'stroke-dasharray':'4 5','stroke-linejoin':'round'}));
  if(!columns&&s.length>1)svg.append(S('path',{d:path(s)+' L'+right+','+base+' L'+left+','+base+' Z',fill:'url(#'+id+')'}),S('path',{d:path(s),stroke:'#07965c','stroke-width':2.8,'stroke-linejoin':'round','stroke-linecap':'round',fill:'none'}));
  const guide=S('line',{y1:8,y2:base,stroke:'#218558','stroke-dasharray':'3 3',visibility:'hidden'}),hint=div('dk-hint');hint.hidden=true;
  const hide=()=>{hint.hidden=true;guide.setAttribute('visibility','hidden')};
  const interval=Math.ceil(s.length/7);
  svg.append(guide);
  s.forEach((a,i)=>{
   const cx=x(i),cy=y(a),width=(right-left)/s.length;
   const open=()=>rentals(v,time(a),a.rows,heading.textContent+' · '+fmt(a[k])+' · Tamamlanma tarihine göre.');
   const dot=columns?S('rect',{x:cx-width*.31,y:cy,width:width*.62,height:base-cy,rx:Math.min(5,width*.13),fill:'#12946a'}):S('circle',{cx,cy,r:s.length>17?2.7:4,fill:'white',stroke:'#07965c','stroke-width':2});
   svg.append(dot);
   if(i%interval===0&&s.length-1-i>=interval*.6||i===s.length-1){
    const date=new Date(a.a);
    svg.append(S('text',{x:cx,y:189,'text-anchor':i===0?'start':i===s.length-1?'end':'middle'},s.length===1?'Dönem':date.toLocaleDateString('tr-TR',v.count>93?{month:'short'}:{day:'numeric',month:'short'})))
   }
   const bar=S('rect',{x:cx-(columns?width:(right-left)/Math.max(s.length-1,1))/2,y:5,width:columns?width:(right-left)/Math.max(s.length-1,1),height:166,fill:'transparent',tabindex:0,role:'button','aria-label':time(a)+' · '+fmt(a[k])});
   bar.onmouseenter=bar.onfocus=()=>{
     hint.hidden=false;hint.style.left=Math.max(18,Math.min(82,100*cx/W))+'%';hint.replaceChildren(b(time(a)),txt(fmt(a[k])),prior?txt('Önceki dilim '+fmt(prior[i][k])):txt('Kayıtları aç'));
     guide.setAttribute('visibility','visible');guide.setAttribute('x1',cx);guide.setAttribute('x2',cx)
   };
   bar.onmouseleave=bar.onblur=hide;bar.onclick=open;bar.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open()}};
   svg.append(bar)
  });
  const high=s.reduce((a,x)=>x[k]>a[k]?x:a);
  summary.replaceChildren(b(fmt(val(c))),p?delta(val(c),val(p)):sc('Seçili dönem'),p&&prior?txt('Önceki dönem  '+fmt(val(p)),'dk-prev'):txt(''));
  caption.textContent=c.done.length?`${time(high)} döneminde ${fmt(high[k])}${k==='n'?' işlemle':' ile'} en yüksek değer görüldü. ${v.count>32?'İlk ve son dilim daha kısa olabilir.':'Noktayı seçerek kayıtları aç.'}`:'Bu dönemde filtreye uyan tamamlanmış kiralama yok.';
  area.replaceChildren(svg,hint)
 }
 draw(key);
 return E('section','dk-tile dk-trend',div('dk-heading',heading,!columns&&choices([['n','Adet'],['net','Net hacim'],['fee','Komisyon']],key,draw)),summary,area,caption)
}
/* Şampiyonlar ve Müşteriler bölümleri: bütün sayılar panonun yüklediği kayıtlardan hesaplanır.
   Dönem sıralamaları seçili tarihe ve filtrelere uyar; yaşam boyu değerler bütün geçmişi kapsar. */
const segmentAdi=k=>D.oturum.segments.find(x=>x.code===k)?.label||'Hiç kiralamadı';
const gecmisler=new WeakMap();
function gecmis(v){ // kişi başına bütün geçerli kiralamalar: kiraladıkları ve kiraya verdikleri ayrı
 if(gecmisler.has(v.d))return gecmisler.get(v.d);
 const al=who=>new Map(rank(v.d.rentals.filter(r=>r.valid),who).map(g=>[g.name,g]));
 const o={renter:al('renter'),owner:al('owner')};gecmisler.set(v.d,o);return o
}
const SIK_EN_AZ=3; // "En sık dönen" için gereken en az tamamlanmış kiralama
const siklik=x=>x<1.05?'Her gün':num(x)+' günde bir',adet=n=>sayi(n)+' kiralama';
const SIRALAMA={
 harcama:{ad:'En çok harcayan',kural:'Seçili dönemde tamamlanan kiralamaların net tutarı. İptal, tam iade ve depozito sayılmaz. Eşitlikte önce kiralama sayısına, sonra müşteri numarasına bakılır.',
  sira:[x=>x.net,x=>x.n],deger:x=>x.net,yaz:x=>money(x.net),yan:x=>adet(x.n),fark:(a,b)=>money(a.net-b.net)},
 kiralama:{ad:'En çok kiralayan',kural:'Seçili dönemde tamamlanan kiralama sayısı. Eşitlikte önce net harcamaya, sonra müşteri numarasına bakılır.',
  sira:[x=>x.n,x=>x.net],deger:x=>x.n,yaz:x=>adet(x.n),yan:x=>money(x.net),fark:(a,b)=>adet(a.n-b.n)},
 siklik:{ad:'En sık dönen',kural:'Bütün geçmişinde iki kiralaması arasındaki ortalama gün. En az '+SIK_EN_AZ+' kiralaması olan ve bu dönemde de kiralayanlar sıralanır. Eşitlikte önce kiralama sayısına, sonra harcamaya bakılır.',
  uygun:x=>x.hep.n>=SIK_EN_AZ&&x.ara!=null,sira:[x=>-x.ara,x=>x.hep.n,x=>x.hep.net],deger:x=>1/Math.max(x.ara,.5),yaz:x=>siklik(x.ara),yan:x=>'Toplam '+adet(x.hep.n),fark:(a,b)=>num(b.ara-a.ara)+' gün',
  bos:'Bu ölçüt için en az '+SIK_EN_AZ+' kiralaması olan ve bu dönemde kiralayan müşteri yok.'},
 omur:{ad:'Yaşam boyu değeri',kural:'İlk kiralamasından bugüne kadarki net harcaması. Seçili dönemden ve kategori filtresinden bağımsızdır, gelecek tahmini içermez.',hepsi:true,bos:'Tamamlanan kiralaması olan müşteri yok.',
  sira:[x=>x.hep.net,x=>x.hep.n],deger:x=>x.hep.net,yaz:x=>money(x.hep.net),yan:x=>adet(x.hep.n),fark:(a,b)=>money(a.hep.net-b.hep.net)},
 sahip:{ad:'Eşya sahipleri',kural:'Seçili dönemde tamamlanan kiralamalarda eşyasını en çok kiraya verenler. Eşitlikte net tutara bakılır. Tutar, komisyon düşülmeden önceki net kiralama bedelidir.',who:'owner',
  sira:[x=>x.n,x=>x.net],deger:x=>x.n,yaz:x=>adet(x.n),yan:x=>money(x.net),fark:(a,b)=>adet(a.n-b.n)}
};
function sirala(v,o){
 const who=o.who||'renter',hep=gecmis(v)[who],kapsam=new Set(v.people.map(x=>x.id));
 const kaynak=o.hepsi?[...hep.values()].filter(g=>kapsam.has(g.name)):who==='owner'?v.cur.owners:v.cur.renters;
 return kaynak.map(g=>{
  const kisi=v.byId.get(g.name),h=hep.get(g.name)||g;
  return {id:g.name,kisi,n:g.n,net:g.net,hep:h,ad:kisi?.name||code(v,g.name),kod:code(v,g.name),etiket:who==='owner'?AD.musteriRol[kisi?.kind||'owner']:segmentAdi(kisi?.segment),
   ara:kisi?.first&&kisi.last&&kisi.count>1?Math.round((days(kisi.first,kisi.last)-1)/(kisi.count-1)*10)/10:null}
 }).filter(o.uygun||(()=>true)).sort((x,y)=>{for(const f of o.sira){const d=f(y)-f(x);if(d)return d}return x.id-y.id})
}
const cizgi=(oran,en=1.5)=>{const x=div('sm-dolu');x.style.width=Math.max(en,Math.min(100,oran*100))+'%';return div('sm-cizgi',x)};
let sampSec='harcama';
function champions(v,kac=10){
 const govde=div('sm-samp'+(kac<10?' sm-samp--kisa':''));
 function paint(k){
  sampSec=k;const o=SIRALAMA[k],hepsi=sirala(v,o),ilk=hepsi.slice(0,kac),[bir,iki]=ilk;
  if(!bir){govde.replaceChildren(empty(o.bos||'Bu dönemde tamamlanan kiralama yok.'));return}
  const bilgi=[['Müşteri no',bir.kod],[k==='sahip'?'Rol':'Segment',bir.etiket],['Bütün geçmişi',money(bir.hep.net)+', '+adet(bir.hep.n)],[k==='sahip'?'Son kiraya verdiği':'Son kiralaması',gun(bir.hep.last)],iki&&['İkinciyle farkı',o.sira[0](bir)===o.sira[0](iki)?'Eşit':o.fark(bir,iki)]].filter(Boolean);
  const lider=div('sm-lider',txt('1. sırada','sm-lider-sira'),btn('sm-lider-ad',()=>customer(bir.id),yuz(bir.ad,bir.kisi?.avatar),txt(bir.ad),icon('arrow')),E('strong','sm-lider-deger',o.yaz(bir)),txt(o.yan(bir)),
   E('dl','',bilgi.map(([t,d])=>div('',E('dt','',t),E('dd','',d)))));
  const enCok=o.deger(bir)||1;
  const kural=div('sm-kural',b('Sıralama ölçütü'),sub(o.kural),hepsi.length>ilk.length&&btn('dk-link',()=>show(v,o.ad,'p',hepsi.map(x=>x.kisi).filter(Boolean),o.kural),'Tüm sıralama, '+sayi(hepsi.length)+' müşteri',icon('arrow')));
  const liste=E('ol','sm-sira',ilk.map((x,i)=>E('li','',btn('sm-kisi',()=>customer(x.id),txt(i+1,'sm-no'),yuz(x.ad,x.kisi?.avatar),E('span','sm-ad',b(x.ad),txt(x.kod+', '+x.etiket)),cizgi(o.deger(x)/enCok),E('span','sm-deger',b(o.yaz(x)),txt(o.yan(x)))))));
  govde.replaceChildren(...(kac<10?[lider,div('sm-sol',liste,kural)]:[div('sm-sol',lider,kural),liste]))
 }
 paint(sampSec);
 return sec('Şampiyon müşteriler','Bir isme basınca müşterinin bütün geçmişi açılır.',div('sm-sekme',choices(Object.entries(SIRALAMA).map(([k,o])=>[k,o.ad]),sampSec,paint)),govde)
}
const YASAM_AD={active:'Aktif',new:'Yeni müşteri',passive:'Pasif',not_completed:'İşlemi tamamlanmadı',no_activity:'Hiç işlem yok'};
function customerBoard(v,git,ozet=false){
 const c=v.cur,p=v.prev,kisiler=v.people,bul=rows=>rows.map(x=>v.byId.get(x.name)).filter(Boolean);
 const ac=(ad,rows,not)=>()=>show(v,ad,'p',rows,not),durum=k=>kisiler.filter(x=>x.lifecycle===k);
 const degisim=(x,y)=>!p?txt('Önceki dönem verisi yok'):!y?txt('Önceki dönemde yoktu'):x===y?txt('Önceki dönemle aynı'):E('span','sm-fark',delta(x,y),txt('Önceki '+sayi(y)));
 const kutu=(ad,rows,not,kural)=>btn('sm-kutu',ac(ad,rows,kural),txt(ad),b(sayi(rows.length)),not);
 const sira=[...D.oturum.segments.map(x=>x.code),null],seg=sira.map(k=>({ad:segmentAdi(k),rows:kisiler.filter(x=>(D.oturum.segments.some(y=>y.code===x.segment)?x.segment:null)===k)})).filter(g=>g.rows.length);
 const enCok=Math.max(1,...seg.map(g=>g.rows.length)),degerli=sirala(v,SIRALAMA.omur).filter(x=>x.hep.net>0),toplam=degerli.reduce((t,x)=>t+x.hep.net,0),ilk=degerli.slice(0,Math.max(5,Math.min(10,seg.length-1))); // iki sütun yakın boyda kalır
 const aktif=durum('active'),pasif=durum('passive');
 return sec('Müşteriler',sayi(kisiler.length)+' kayıt. Segment, bugüne kadarki bütün kiralamalardan hesaplanır.',git,
  div('sm-dortlu',
   kutu('Yeni müşteri',c.newcomers,degisim(c.newcomers.length,p?.newcomers.length),'Seçili dönemde kaydolanlar.'),
   kutu('Aktif',aktif,txt('Son 90 gün'),'Son 90 günde kiralayan veya eşyasını kiraya veren kişiler.'),
   kutu('Pasif',pasif,txt('90 günden eski'),'Son tamamlanan işlemi 90 günden eski olan kişiler.'),
   kutu('Tekrar kiralayan',bul(c.repeat),degisim(c.repeat.length,p?.repeat.length),'Seçili dönemde en az iki kiralaması tamamlananlar.')),
  div('sm-ikili sm-ikili--tek',
   ozet&&div('',E('h3','','Segment dağılımı'),E('ul','sm-liste'+(ozet?' sm-liste--iki':''),seg.map(g=>E('li','',btn('sm-satir',ac(g.ad,g.rows),txt(g.ad),cizgi(g.rows.length/enCok),b(sayi(g.rows.length)),txt(pct(ratio(g.rows.length,kisiler.length)))))))),
   !ozet&&div('',E('h3','','En değerli müşteriler'),ilk.length?[sub(ilk.length+' kişi bütün net harcamanın '+pct(ratio(ilk.reduce((t,x)=>t+x.hep.net,0),toplam))+' kadarını yaptı.'),
    E('ul','sm-liste',ilk.map(x=>E('li','',btn('sm-satir sm-satir--kisi',()=>customer(x.id),E('strong','dk-yuzlu',yuz(x.ad,x.kisi?.avatar),txt(x.ad)),txt(x.kod+', '+x.etiket),b(money(x.hep.net)),txt(pct(ratio(x.hep.net,toplam)))))))]:empty('Tamamlanan kiralaması olan müşteri yok.'))),
  E('details','sm-durum',E('summary','','Müşteri durumlarını gör'),E('ul','sm-liste',Object.entries(YASAM_AD).map(([k,ad])=>{const rows=durum(k);return E('li','',btn('sm-durum-satir',ac(ad,rows),txt(ad),b(sayi(rows.length))))}))))
}
const distribution=v=>ring('Talepler ne aşamada?','Dönemde açılan taleplerin güncel durumu',groups(v.cur.orders,r=>statusName(r.status)),g=>rentals(v,g.name,g.rows),'talep');
const roles=v=>ring('Eşyayı kim paylaşıyor?','Güncel profil rolleri · Her üye yalnızca bir grupta',groups(v.people,x=>AD.musteriRol[x.kind]),g=>show(v,g.name,'p',g.rows),'müşteri');
function categories(v){
 const data=v.cur.categories,top=data[0],c=v.cur;
 return tile('En çok kiralanan kategoriler',top?`${top.name}, ${c.done.length} kiralamanın ${top.n} tanesinde yer aldı.`:'Geçerli kiralamalar',
  [bars(data,x=>rentals(v,x.name,x.rows,'Bu kategoriyi içeren kiralamalar. Satır tutarı seçili işlemi gösterir.'),x=>sayi(x.n)+' · '+money(x.net)),sub('Bir kiralamada birden çok kategori olabilir. Hacim her kategorinin kendi kalemlerinden gelir.')])
}
function causes(v){
 const c=v.cur,p=v.prev,results=[];
 const item=(level,title,note,action,run,rule)=>results.push({level,title,note,action,run,rule});
 if(v.overdue.length)item('Acil',v.overdue.length+' iade gecikti','En eski iade tarihi '+gun(v.overdue.map(x=>x.end).sort()[0])+'.','İadeleri aç',()=>rentals(v,'Geciken iadeler',v.overdue),'Kirada olan ürünün planlanan bitiş günü geçti. Önce en eski kayıt için iki tarafın durumunu kontrol et.');
 if(v.past.length)item('Acil',v.past.length+' talepte çözüm süresi aşıldı','Açık destek kayıtlarındaki hedef süre doldu.','Sorumluları incele',()=>tickets(v,'Hedefi aşanlar',v.past),'Talebin güncel önceliğine tanımlı çözüm süresi esas alındı. Hâlâ açık olanları ekip içinde paylaştır.');
 if(v.d.messages.length)item('Takip',v.d.messages.length+' mesaj bekliyor',v.d.messages.filter(x=>x.unread).length+' okunmamış · '+v.d.messages.filter(x=>x.test).length+' test kaydı','Mesajları aç',()=>show(v,'Web mesajları','m',v.d.messages),'Web iletişim kutusunda çözülmeyen mesajlar. Test etiketi taşıyanları müşteri talebi olarak sayma.');
 if(c.resolution!=null&&p?.resolution!=null&&Math.round(c.resolution*10)>Math.round(p.resolution*10)){
 const slow=groups(c.resolved,t=>category(t.category)).sort((a,b)=>sum(b.rows,'hours')-sum(a.rows,'hours'))[0];
 item('Dikkat','Çözüm '+hr((Math.round(c.resolution*10)-Math.round(p.resolution*10))/10)+' uzadı',`${hr(p.resolution)} → ${hr(c.resolution)}. En çok bekleme “${slow.name}” grubunda.`,'Nedenini incele',()=>tickets(v,slow.name,slow.rows,`${slow.n} talepte toplam ${hr(sum(slow.rows,'hours'))} bekleme. Bunlar müşteri için geçen saatlerdir.`),'Önceki eşit döneme göre ortalama çözüm süresi uzadı. En yüksek toplam bekleme saatine sahip kategoriyi önce incele. Bu tek başına gecikmenin nedenini kanıtlamaz.')
 }
 if(p&&p.cancelPct!=null&&c.cancelPct>p.cancelPct)item('Dikkat','İptal oranı yükseldi',pct(p.cancelPct)+' → '+pct(c.cancelPct)+'. Hangi tarafın iptal ettiğine bak.','İptallere bak',()=>rentals(v,'İptaller',c.cancelled),'Oluşturulan taleplerin kaçının güncel durumu iptal? Reddedilenler ayrı tutulur.');
 if(p?.repeatPct!=null&&c.repeatPct!=null&&c.repeatPct<p.repeatPct)item('Takip','Tekrar kiralama düştü',pct(p.repeatPct)+' → '+pct(c.repeatPct)+'. Tek işlemde kalanları incele.','Kitleyi gör',()=>show(v,'Tek işlem yapanlar','p',c.renters.filter(x=>x.n===1).map(x=>v.byId.get(x.name)).filter(Boolean)),'Dönemde iki veya daha çok işlem yapanların aktif kiralayanlara oranı azaldı. Önce davranışı incele, otomatik indirim uygulama.');
 if(v.waiting.length)item('Takip',v.waiting.length+' talep onay bekliyor','Eşya sahibinden cevap bekleyen kayıtlar.','Talepleri gör',()=>rentals(v,'Onay bekleyenler',v.waiting),'Bekleme listesi güncel durumdan oluşturulur. Eski talepleri önce kontrol et.');
 const cat=c.categories.filter(x=>x.supply&&x.n>0).sort((x,y)=>y.n/y.supply-x.n/x.supply)[0];
 if(cat)item('Fırsat',cat.name,`${cat.n} kiralama · şimdi ${cat.supply} uygun ilan. En yüksek işlem / ilan oranı burada.`,'İlanlara bak',()=>show(v,cat.name,'l',c.listings.filter(l=>l.category===cat.name)),'Dönemin işlem sayısı bugünkü uygun ilan sayısına bölündü. Bu bir inceleme ipucu. Sonuçsuz aramalar ölçülmeden arz açığı olduğu söylenemez.');
 return results
}
function priorities(v){
 const a=causes(v);
 const entry=x=>btn('dk-action',x.run,div('',line(tag(x.level,x.level==='Acil'?'bad':x.level==='Fırsat'?'ok':'amber'),b(x.title)),sub(x.note)),icon('arrow'));
 return E('section','dk-tile dk-priority',div('dk-heading',line(icon('spark'),E('h2','','Önce neye bakmalı?')),tag(sayi(a.length))),
  a.length?a.slice(0,3).map(entry):empty('Şu an bir uyarı yok.'),
  a.length?btn('dk-link',()=>panel('Yönetici notları',()=>div('dk',sub(an(v.d.now)+' · '+aralik(v.start,v.end)+' · Kurallara dayalı öneriler'),a.map(x=>div('dk-evidence',entry(x),sub(x.rule),btn('dk-btn',x.run,x.action,icon('arrow')))))),'Tüm öneriler ve gerekçeleri',icon('arrow')):null)
}
const pair=(...c)=>div('dk-pair',c),kpis=(...c)=>div('dk-kpis',c);
function revenue(v){
 const c=v.cur;
 const data=[['Brüt kiralama tutarı',c.gross],['İndirimler',0-sum(c.done,'discount')],['İadeler',0-sum(c.done,'refund')],['Net işlem hacmi',c.net],['Eşya sahiplerinin payı',c.net-c.fee],['BendeVar komisyonu',c.fee]];
 return tile('Para nasıl dağılıyor?','Geçerli kiralamalarda, masraflar öncesi',div('dk-math',data.map(([k,x],i)=>line(txt(k),b(money(x)))),sub('Net hacimden eşya sahiplerinin payını çıkarınca komisyon kalır. Bu tutar kâr değildir.'),btn('dk-link',()=>rentals(v,'Hacme giren işlemler',c.done),'İşlemlere git',icon('arrow'))))
}
function pulse(v){
 const c=v.cur,p=v.prev;
 const open=()=>rentals(v,'Geçerli kiralamalar',c.done,`Brüt ${money(c.gross)} · Net ${money(c.net)} · BendeVar komisyonu ${money(c.fee)}. Satırda net tutar gösterilir.`);
 const amount=(title,key,rule,i)=>metric(title,money(c[key]),rule,open,delta(c[key],p?.[key]),c.series.map(x=>x[key]),i);
 const newOrders=c.series.map(x=>c.orders.filter(y=>y.created>=x.a&&y.created<=x.b).length);
 return kpis(
  metric('Kiralama talebi',sayi(c.orders.length),'Bu tarihler arasında açılmış tüm kiralama talepleri. İptal edilenler de dahildir.',()=>rentals(v,'Oluşturulan talepler',c.orders),delta(c.orders.length,p?.orders.length),newOrders,1),
  amount('Brüt işlem hacmi','gross','Seçilen dönemde tamamlanan geçerli işlemlerin indirim ve para iadelerinden önceki kiralama bedeli.',0),
  amount('Platform komisyonu','fee','İşlemlerde kayıtlı komisyonların toplamı. İptal ve tam iade dahil edilmez. Net kârı göstermez.',3),
  metric('Açık destek',sayi(c.open.length),'Seçilen son günün sonunda hâlâ çözüm bekleyen kayıtlar. Güncel durumları zaman içinde değişebilir.',()=>tickets(v,'Dönem sonunda açık',c.open,gun(v.end)+' sonunda açık olanlar. Satırdaki durum bugünkü durumu gösterir.'),delta(c.open.length,p?.open.length,true),[],2))
}
function daily(v){
 const both=[...v.pickups,...v.returns];
 const tasks=[['Teslim',v.pickups],['İade',v.returns],['Geciken iade',v.overdue],['Onay bekleyen',v.waiting],['Açık destek',v.live,'t'],['Hasar ve eksik parça',v.damage,'t']];
 tasks.push(['Uyuşmazlık',v.disputes],['İletişim mesajı',v.d.messages,'m']);
 const widget=(t,l,fn,note,ic)=>btn('dk-now',fn,icon(ic),div('',sc(t),b(sayi(l.length)),sub(note)));
 return [div('dk-section',E('h2','','Bugünkü durum'),sub(gun(v.d.today)+' · Tarih seçiminden bağımsız')),
  div('dk-nowlist',
   widget('Kayıtlı müşteri',v.people,()=>show(v,'Müşteriler','p',v.people),'Arşiv dahil · tüm roller','musteriler'),
   widget('Aktif kiralama',v.active,()=>rentals(v,'Şu an kirada',v.active),v.overdue.length+' geciken iade','kiralamalar'),
   widget('Aktif ilan',v.cur.listings,()=>show(v,'Aktif ilanlar','l',v.cur.listings),'Yayında ve bugün kirada değil','ilanlar'),
   widget('Teslim ve iade',both,()=>rentals(v,'Bugünün teslim ve iadeleri',both),v.pickups.length+' teslim · '+v.returns.length+' iade','takvim')),
   div('dk-queue',tasks.map(([t,rows,type])=>btn('dk-chip',()=>show(v,t,type||'r',rows),txt(t),b(sayi(rows.length)))))]
}
function customerScreen(v){
 const c=v.cur,p=v.prev;
 const active=unique(c.done.flatMap(r=>[r.renter,r.owner])).map(id=>v.byId.get(id)).filter(Boolean);
 const verified=v.people.filter(x=>x.verified),known=v.people.filter(x=>x.verified!=null);
 const customerSet=(title,rows)=>()=>show(v,title,'p',rows);
 const showRank=(title,arr)=>customerSet(title,arr.map(x=>v.byId.get(x.name)).filter(Boolean));
 const unconverted=v.people.filter(x=>!x.count&&x.kind!=='owner'&&!x.archived);
 const recent=c.newcomers.filter(x=>x.first&&x.first<=v.end);
 return [kpis(metric('Yeni kayıt',sayi(c.newcomers.length),'Dönemde ilk kez kaydolan tekil müşteriler. Kayıt tarihi esas alınır.',customerSet('Yeni üyeler',c.newcomers),delta(c.newcomers.length,p?.newcomers.length)),
  metric('İşlem yapan kişi',sayi(active.length),'Dönemde geçerli kiralama yapan kiracı ve sahiplerin tekil toplamı.',customerSet('Aktif kişiler',active),sc(c.renters.length+' kiracı · '+c.owners.length+' sahip')),
  metric('Tekrar kiralayan',pct(c.repeatPct),'Bu dönemde 2 veya daha çok kiralama yapanlar / kiralayanlar.',showRank('Tekrar kiralayanlar',c.repeat),delta(c.repeatPct,p?.repeatPct,false,true)),
  metric('E-postası doğrulanan',known.length?sayi(verified.length):'—','Yalnız sitede hesabı olanlar ölçülür. Kimlik doğrulaması anlamına gelmez.',customerSet('Doğrulanmış e-posta',verified),sc(known.length?known.length+' site hesabında':'Site hesabı yok'))),
  pair(tile('Yeni üyeler kiraladı mı?','Dönem sonunda · ilk tamamlanan işlem',[
    div('dk-rate',b(pct(ratio(recent.length,c.newcomers.length))),sub(`${c.newcomers.length} yeni üyeden ${recent.length} kişi ilk kiralamasını tamamladı. Geç kaydolanların süresi daha kısa olabilir.`)),
    btn('dk-link',customerSet('Yeni kiralayanlar',recent),'Kimler kiraladı?',icon('arrow')),
    div('dk-evidence',b(sayi(unconverted.length)+' kişi hâlâ ilk kiralamasını yapmadı'),sub('Tüm kayıtlarda yalnız eşya sahibi olanlar ve arşivdekiler hariç. İletişim iznini ayrıca kontrol et.'),btn('dk-link',customerSet('İlk kiralama fırsatı',unconverted),'Listeyi gör',icon('arrow')))
   ]),roles(v)),champions(v),customerBoard(v,link('/crm/operasyon#/musteriler','Müşteri listesi',icon('arrow'))),
   tile('Kişi başına komisyon','Seçili dönem',div('dk-rate',b(money(active.length?c.fee/active.length:null)),sub('Komisyon toplamı / tekil işlem yapan kişi. İki rolde de aktif olan bir kez sayılır.'),btn('dk-link',showRank('İlk defa kiralayanlar',c.newRenters),c.newRenters.length+' ilk kiralayan',icon('arrow'))))]
}
function orderScreen(v){
 const c=v.cur,p=v.prev;
 const out=c.done.filter(r=>r.end&&r.day),onTime=out.filter(r=>r.day<=r.end);
 const cancelled=groups(c.cancelled,r=>AD.aktor[r.cancelledBy]||'Taraf belirtilmedi');
 const phases=[['Talep',c.orders],['Devam ediyor',c.orders.filter(x=>x.status==='in_progress')],['Tamamlandı',c.orders.filter(x=>x.valid)],['İptal',c.cancelled],['Ret / süre dolumu',c.rejected]];
 return [kpis(metric('Gelen talep',sayi(c.orders.length),'Oluşturma tarihi',()=>rentals(v,'Yeni talepler',c.orders),delta(c.orders.length,p?.orders.length)),metric('Tamamlanan',sayi(c.done.length),'Tamamlanma tarihi. Net tutar pozitif olmalı.',()=>rentals(v,'Tamamlananlar',c.done),delta(c.done.length,p?.done.length)),metric('İptal oranı',pct(c.cancelPct),'İptal edilen / oluşturulan talepler. Retler ayrı sayılır.',()=>rentals(v,'İptaller',c.cancelled),delta(c.cancelPct,p?.cancelPct,true,true)),metric('Ortalama tutar',money(c.avg),'Net hacim / geçerli kiralama',()=>rentals(v,'Ortalamaya giren işlemler',c.done),delta(c.avg,p?.avg))),
  pair(distribution(v),tile('İptali kim başlattı?','Açılan talepler içindeki iptaller',bars(cancelled,g=>rentals(v,g.name,g.rows)))),
  pair(tile('Talep takibi','Aynı dönemde açılan taleplerin güncel durumları. İlk satır toplamdır.',bars(phases.map(([name,rows])=>({name,rows,n:rows.length})),g=>rentals(v,g.name,g.rows))),tile('Kapanış zamanında mı?','Planlanan son günle işlem kapanışını karşılaştırır',div('dk-rate',b(pct(ratio(onTime.length,out.length))),sub(`${out.length} işlemin ${onTime.length} tanesi planlanan gün veya öncesinde kapandı. Fiziksel iade saati ayrı bir bilgidir.`),btn('dk-link',()=>rentals(v,'Geç kapananlar',out.filter(r=>r.day>r.end)),'Geç kapananları gör',icon('arrow'))))),trend(v),...daily(v)]
}
function serviceScreen(v){
 const c=v.cur,p=v.prev;
 const table=groups(c.resolved,t=>category(t.category)).map(g=>({...g,n:mean(g.rows,'hours')})).sort((a,b)=>b.n-a.n);
 const assigned=groups(v.live,t=>t.agent||'Atama bilgisi yok');
 const pick=g=>tickets(v,g.name,g.rows);
 return [kpis(metric('Açılan talep',sayi(c.opened.length),'Dönem içinde açılan destek kayıtları.',()=>tickets(v,'Açılanlar',c.opened),delta(c.opened.length,p?.opened.length,true)),
 metric('İlk yanıt',hr(c.response),'Dönem içinde ilk yanıtı verilen taleplerin ortalama bekleme süresi.',()=>tickets(v,'İlk yanıtı verilenler',c.answered),delta(c.response,p?.response,true)),
 metric('Çözüm süresi',hr(c.resolution),'Dönemde çözülen taleplerde açılıştan çözüme kadar geçen ortalama saat.',()=>tickets(v,'Çözülenler',c.resolved),delta(c.resolution,p?.resolution,true)),
 metric('Hedefte çözüm',pct(c.sla),'Dönemde çözülen ve hedefi ölçülebilen taleplerin zamanında çözülen kısmı.',()=>tickets(v,'Hedefte çözülenler',c.timely),sc(c.timely.length+' / '+c.measured.length+' ölçülen'))),
 pair(tile('Hangi sorun daha sık?','Açılış tarihine göre',bars(groups(c.opened,t=>category(t.category)),pick)),tile('En uzun bekleme nerede?','Çözülenlerde ortalama saat',bars(table,pick,x=>hr(x.n)))),
 pair(tile('Açık işler kimde?','Şu anki iş dağılımı',bars(assigned,pick)),tile('Hangi talepleri ele alalım?','Güncel kuyruk · müşteri mesajları ayrı izlenir',div('dk-bars',
  [['Hedefi aşan',v.past],['Yüksek öncelikli',v.live.filter(t=>['high','urgent'].includes(t.priority))],['Hasar ve eksik parça',v.damage],['Dönem sonunda açık',c.open]].map(([name,rows])=>btn('dk-result',()=>tickets(v,name,rows,'Kayıtlar güncel durumlarıyla gösterilir.'),b(name),txt(rows.length),icon('arrow'))),
  btn('dk-link',()=>show(v,'Çözüm bekleyen mesajlar','m',v.d.messages),'İletişim kutusu · '+v.d.messages.length,icon('arrow')))))]
}
function scenario(c){
 const form=div('dk-scenario'),output=div('dk-math');
 const label=(title,max,n,unit,step=1)=>{
   const range=el('input',{type:'range',min:0,max,step,value:n,'aria-label':title});
   const value=b('');form.append(E('label','',line(txt(title),value),range));
   range.oninput=()=>{value.textContent=num(+range.value,2)+' '+unit;calc()};
   return range
 };
 const reach=label('Ulaşılabilen izinli kişi',5000,500,'kişi',10),rate=label('Ek kiralama oranı',30,5,'%',.5),budget=label('Toplam maliyet',20000,1000,'₺',50);
 function calc(){
  const qty=Math.round(reach.value*rate.value/100),fee=c.done.length?c.fee/c.done.length:null;
  const expected=fee==null?null:qty*fee,net=expected==null?null:expected-budget.value*100;
  output.replaceChildren(line(txt('Ek kiralama'),b(sayi(qty))),line(txt('Beklenen komisyon'),b(money(expected))),line(txt('Maliyet sonrası katkı'),b(money(net))),sub(fee?`Başa baş için en az ${sayi(Math.ceil(budget.value*100/fee))} ek işlem gerekir. İşlem başına ${money(fee)} komisyon varsayıldı.`:'Seçili dönemde hesaplanabilir komisyon yok.'))
 }
 for(const i of [reach,rate,budget])i.oninput();
 return tile('Bu kampanya masrafını çıkarır mı?','Senaryo · sürgüleri oynat. Her ek kişi için tek işlem varsayılır.',[form,output,sub('Varsayımlar kayıtları ve kampanyaları değiştirmez. Diğer işletme giderleri dahil edilmez.')])
}
function campaignScreen(v){
 const all=v.d.campaigns||[],c=v.cur;
 const content=div('dk-mkt');
 const channel=el('select',{'aria-label':'Kampanya kanalı'},el('option',{value:''},'Tüm kanallar'),...unique(all.map(x=>x.channel)).map(k=>el('option',{value:k},AD.kampanyaKanal[k]||k)));
 function draw(){
  const list=all.filter(x=>x.start<=v.end&&x.end>=v.start&&(!channel.value||x.channel===channel.value)).sort((x,y)=>(y.conversionRate??-1)-(x.conversionRate??-1));
  function inspect(x){
    panel(x.name,()=>div('dk',sub(aralik(x.start,x.end)+' · '+AD.kampanyaKanal[x.channel]),div('dk-math',[
     ['İzinli erişim',x.reach],['Tıklayan kişi',x.engaged],['Kiralayan kişi',x.convertingCustomers],['Dönüşüm oranı',pct(x.conversionRate)],['İlişkili kiralama',x.conversions],['Net işlem hacmi',money(x.attributedNetKurus)],['Komisyon',money(x.attributedCommissionKurus)],['Planlanan bütçe',money(x.plannedBudgetKurus)]].map(([k,n])=>line(txt(k),b(n)))),sub('Son uygun tıklamadan sonraki '+v.d.window+' gün içinde ilişkilendirilen işlemler. Harcama kaydı yok. Bütçeyi harcanmış gibi saymıyoruz.'),link('#/analitik/rfm','Müşteri gruplarını incele',icon('arrow'))))
  }
  const high=list.find(x=>x.reach>0);
  content.replaceChildren(list.length?bars(list.map(x=>({...x,n:x.conversionRate??0,note:`${AD.kampanyaKanal[x.channel]} · ${x.convertingCustomers} / ${x.reach} kişi · ${money(x.attributedCommissionKurus)} komisyon`})),inspect,x=>pct(x.conversionRate)):empty('Bu tarihlerde kampanya yok. Dönemi genişletebilirsin.'),high?div('dk-evidence',b(high.name+' · '+pct(high.conversionRate)),sub('En yüksek dönüşüm oranı. Kitle boyutunu karşılaştırmadan bütçe artırma. Bir kişi farklı kampanyalarda yer alabilir.')):txt(''))
 }
 channel.onchange=draw;draw();
 return [pair(tile('Hangi kampanya işe yaradı?','Dönemle kesişen kampanyaların tam sonuçları · kiralayan / erişilen kişi',content,channel),scenario(c)),
 tile('Kime odaklanmalı?','Güncel müşteri grupları · gönderim yapılmaz',div('dk-bars',[
 ['İlk kiralama',v.people.filter(p=>!p.archived&&!p.count&&p.kind!=='owner')],['Geri kazanım',v.people.filter(p=>!p.archived&&['at_risk','cant_lose'].includes(p.segment))],['Tekrar kiralama',v.people.filter(p=>!p.archived&&p.count===1)]].map(([t,rows])=>btn('dk-result',()=>show(v,t,'p',rows,'Kitle bir öneridir. İletişim izni ayrıca kontrol edilmelidir.'),b(t),txt(rows.length+' kişi'),icon('arrow'))),link('#/pazarlama','Kampanya yönetimi',icon('arrow'))))]
}
function analyticsScreen(v){
 const {cur:c,prev:p}=v;
 const price=c.avg,base=p?.avg;
 const volumeImpact=p&&base?(c.done.length-p.done.length)*base:null,priceImpact=volumeImpact==null?null:c.net-p.net-volumeImpact;
 const factors=groups(c.done,r=>new Date(r.day).toLocaleDateString('tr-TR',{weekday:'long',timeZone:'UTC'}));
 const matrix=div('dk-matrix'),week=['Pzt','Sal','Çar','Per','Cum','Cmt','Paz'];
 for(const label of week)matrix.append(sc(label));
 const cells=new Map(),first=add(v.end,-Math.min(v.count,70)+1);
 for(const r of c.done){if(!cells.has(r.day))cells.set(r.day,[]);cells.get(r.day).push(r)}
 const max=Math.max(1,...[...cells.values()].map(a=>a.length));
 for(let i=0;i<(new Date(first).getUTCDay()+6)%7;i++)matrix.append(txt(''));
 for(let a=first;a<=v.end;a=add(a,1)){
  const rows=cells.get(a)||[],title=gun(a)+' · '+rows.length+' kiralama';
  const cell=btn('dk-cell',()=>rentals(v,gun(a),rows),rows.length);
  cell.title=title;cell.setAttribute('aria-label',title);cell.style.backgroundColor='hsl(154 56% '+(96-rows.length/max*66)+'%)';cell.style.color=rows.length/max>.93?'white':'#17251c';
  matrix.append(cell)
 }
 const primary=volumeImpact!=null&&Math.abs(volumeImpact)>Math.abs(priceImpact)?'İşlem sayısı':'İşlem başına tutar';
 return [pair(tile('Hacmi ne değiştirdi?',p?'Önceki eşit döneme göre net fark':'Karşılaştırma için bir önceki dönem gerekli',p&&volumeImpact!=null?div('dk-rate',b(money(c.net-p.net)),sub(primary+' değişiminin etkisi daha büyük.'),div('dk-math',line(txt('Kiralama sayısının etkisi'),b(money(volumeImpact))),line(txt('Ortalama tutarın etkisi'),b(money(priceImpact)))),sub('Önce eski ortalama sabit tutularak yeni adetle hesaplanır. Kalan fark ortalama işlem tutarından gelir.')):empty('Önceki dönemde geçerli kiralama veya yeterli geçmiş yok.')),
 tile('Hangi günler yoğundu?','Son '+days(first,v.end)+' gün · koyu yeşil daha çok tamamlanma',[matrix,sub(aralik(first,v.end))])),
 pair(trend(v,'net'),tile('Haftanın günleri','Dönem içindeki toplam tamamlanma sayısı',bars(factors,x=>rentals(v,x.name,x.rows)))),
 pair(categories(v),revenue(v)),pair(tile('Müşteriler geri geliyor mu?','İlk kiralama ayına göre geri dönüşleri izle.',link('/crm/pazarlama#/analitik/kohort','Aylık geri dönüş tablosu',icon('arrow'))),tile('Kimleri kaybedebiliriz?','Hareketsizlik işaretlerini ve müşteri alışkanlıklarını incele.',line(link('#/analitik/pasif','Hareketsiz müşteriler'),link('#/analitik/rfm','RFM haritası'))))]
}
const titles={genel:'Genel bakış',musteriler:'Müşteriler',kiralamalar:'Kiralamalar',pazarlama:'Pazarlama',hizmet:'Müşteri hizmetleri',analitik:'Analitik'};
const purpose={genel:'İşler nasıl gidiyor?',musteriler:'Kimler geri geliyor?',kiralamalar:'Kiralamalar hangi aşamada?',pazarlama:'Nereye yatırım yapmalı?',hizmet:'Müşteriler ne kadar bekliyor?',analitik:'Büyüme nereden geliyor?'};
const native={genel:'Ayrıntılı rapor',musteriler:'Müşteri listesi',kiralamalar:'Tüm kiralamalar',pazarlama:'Kampanyaları yönet',hizmet:'Destek merkezi',analitik:'Tüm analizler'};
const path=m=>m==='genel'?'genel':m+'/pano';
const params=['start','end','category','city','channel','kind','status'];
let state={},activeDesk=null;
const canDesk=m=>titles[m]&&D.oturum?.can.personel;
function overviewUrl(m){
 return adres(path(m),m==='pazarlama'?{}:state)
}
function tabs(m,on=false){
 if(!canDesk(m)||['analitik','musteriler'].includes(m))return null; // liste görünümleri Pazarlama ve Operasyon panellerinde
 const n=el('nav',{class:'dk-switch','aria-label':'Görünüm'});
 for(const [s,url,label] of [[true,overviewUrl(m),'Özet'],[false,m==='genel'?'#/genel/rapor':'#/'+m,native[m]]])n.append(el('a',{href:url,'aria-current':s===on?'page':null},label));
 return n
}
function pickDates(v,go){
 panel('Rapor dönemi',()=>{
  const row=div('dk-grid'),max=v.d.scope.end,min=v.d.scope.start;
  for(const [k,title] of [...BVKart.DONEMLER.slice(0,-1),['half','Son 6 ay'],['hepsi','Bütün tarihler']]){
   const p=k==='hepsi'?{start:min,end:max}:k==='half'?range(max,k):BVKart.donemAraligi(k,max);if(p.end<min)continue;
   const start=p.start<min?min:p.start;
   row.append(btn('dk-btn',()=>go({start,end:p.end}),title))
  }
  const field=(id,value)=>el('input',{id,type:'date',value,min,max,required:true});
  const a=field('dk-start',v.start),b=field('dk-end',v.end),error=div('dk-error');
  const f=el('form',{class:'dk-form',onsubmit:e=>{e.preventDefault();if(b.value<a.value||days(a.value,b.value)>731){error.textContent='Başlangıç bitişi geçemez. En fazla iki yıl seç.';return}go({start:a.value,end:b.value})}},E('label','','İlk gün',a),E('label','','Son gün',b),error,el('button',{class:'dk-btn primary'},'Uygula'));
  return div('dk',sub('Veri kapsamı · '+aralik(min,max)),row,E('h3','','Özel tarih aralığı'),f)
 })
}
function filters(v,go){
 panel('Görünümü filtrele',()=>{
  const els={},box=div('dk-form');
  const select=(key,label,values)=>{
   const x=el('select',{'aria-label':label},el('option',{value:''},'Tümü'),...values.map(([key,title])=>el('option',{value:key},title)));
   x.value=v.q[key]||'';els[key]=x;box.append(E('label','',label,x))
  };
  select('category','Ürün kategorisi',unique(v.d.rentals.flatMap(r=>r.items.map(i=>i[1]))).sort().map(n=>[n,n]));
  select('status','Talebin bugünkü durumu',unique(v.d.rentals.map(x=>x.status)).map(n=>[n,statusName(n)]));
  select('kind','Kiralayanın profil rolü',Object.entries(AD.musteriRol));
  const cities=unique(v.d.people.map(x=>x.city));if(cities.length)select('city','Kiralayanın bölgesi',cities.sort().map(n=>[n,n]));
  select('channel','Kiralama kanalı',unique(v.d.rentals.map(x=>x.channel)).map(n=>[n,AD.kanal[n]||n]));
  return div('dk',box,sub('Profil dağılımlarında rol ve bölge, ilanlarda kategori geçerlidir. İşlem filtreleri destek kayıtlarını bağlı kiralamaya göre sınırlar. Dönem seçimi bugünkü görevleri değiştirmez.'),btn('dk-btn primary',()=>go(Object.fromEntries(Object.entries(els).map(([k,x])=>[k,x.value]))),'Sonuçları göster'))
 })
}
function overview(v){
 const c=v.cur,p=v.prev;
 const repeatNote=c.repeatPct!=null?`${c.renters.length} kiralayanın ${c.repeat.length} tanesi bu dönemde birden fazla kez kiraladı.`:'Bu dönemde geçerli kiralama yok.';
 return [pulse(v),div('dk-major',trend(v),priorities(v)),...daily(v),
 pair(distribution(v),categories(v)),champions(v),roles(v),pair(trend(v,'fee',true),revenue(v)),
 pair(tile('Müşteri sadakati',repeatNote,div('dk-rate',line(b(pct(c.repeatPct)),delta(c.repeatPct,p?.repeatPct,false,true)),link(overviewUrl('musteriler'),'Müşteri gruplarına bak',icon('arrow')))),
 tile('Ortalama kiralama tutarı',money(c.net)+' net hacim / '+c.done.length+' geçerli kiralama',div('dk-rate',line(b(money(c.avg)),delta(c.avg,p?.avg)),D.oturum.can.analytics&&link(overviewUrl('analitik'),'Değişimin kaynağına bak',icon('arrow')))))]
}
function reports(v,m){
 const c=v.cur;
 const data=[['BendeVar',titles[m]],['İlk gün',v.start],['Son gün',v.end],['Filtreler',params.slice(2).map(k=>v.q[k]).filter(Boolean).join(' · ')||'Tümü'],['Kiralama özeti','Değer'],['Talepler',c.orders.length],['Geçerli kiralamalar',c.done.length],['Brüt TL',c.gross/100],['Net TL',c.net/100],['Komisyon TL',c.fee/100],['Tekrar kiralama (%)',c.repeatPct],['Dönem sonu açık',c.open.length],['Çözüm (saat)',c.resolution],['Yeni üyeler',c.newcomers.length],['Bugünkü kiralamalar',v.active.length],['Aktif ilan',c.listings.length],['Bugünkü teslim ve iade',v.pickups.length+v.returns.length],[],['Dönem başı','Dönem sonu','Adet','Brüt TL','Net TL','Komisyon TL'],...c.series.map(x=>[x.a,x.b,x.n,x.gross/100,x.net/100,x.fee/100]),[],['Kategori','Adet','Net TL'],...c.categories.map(x=>[x.name,x.n,x.net/100]),[],['Destek konusu','Açılan'],...groups(c.opened,t=>category(t.category)).map(x=>[x.name,x.n]),[],['Rol','Güncel kişi'],...groups(v.people,p=>AD.musteriRol[p.kind]).map(x=>[x.name,x.n])];
 if(v.d.campaigns)data.push([],['Kesişen kampanyalar (tam süre)','Kanal','Erişim','Kiracı','Komisyon TL'],...v.d.campaigns.filter(x=>x.start<=v.end&&x.end>=v.start).map(x=>[x.name,AD.kampanyaKanal[x.channel],x.reach,x.convertingCustomers,x.attributedCommissionKurus/100]));
 panel('Raporu al',()=>div('dk',sub(aralik(v.start,v.end)),btn('dk-btn primary',()=>{excel(data,'BendeVar-'+m+'-'+v.end);panelKapat()},icon('download'),'Excel · yönetici özeti (.xlsx)'),sub('Kişi bilgileri olmadan dönem, kategori, rol ve destek toplamları. Pazarlamada tüm kanallar dahil.'),btn('dk-btn',()=>{panelKapat();setTimeout(()=>window.print(),150)},'Ekranı yazdır / PDF olarak kaydet'),sub('Yazdırma penceresinde “PDF olarak kaydet” seçeneğini kullan.')))
}
function launchSearch(){if(activeDesk)searchPanel(activeDesk)}
const views={genel:overview,musteriler:customerScreen,kiralamalar:orderScreen,pazarlama:campaignScreen,hizmet:serviceScreen,analitik:analyticsScreen};
async function desk(m,q){
 const d=await api.get('/api/crm/desk');
 if(m==='pazarlama'){
  const info=await api.get('/api/crm/campaigns/performance');d.campaigns=info.campaigns;d.window=info.attributionWindowDays
 }
 const fields=m==='pazarlama'?params.slice(0,2):params;
 let f=Object.fromEntries(fields.filter(k=>q[k]).map(k=>[k,q[k]]));
 if(!f.start&&!f.end)f={...f,start:donemBasi(),end:db.today};
 if(m==='pazarlama'&&!q.start&&!q.end)f={start:d.scope.start,end:d.scope.end};
 const v=model(d,f),p=v.prev;
 if(m!=='pazarlama')state={...f,start:v.start,end:v.end};activeDesk=v;
 const go=o=>{panelKapat();D.git(adres(path(m),{...f,...o}))};
 const selected=fields.slice(2).filter(k=>f[k]),s=aralik(v.start,v.end);
 const intro=div('dk-intro',div('',E('h2','dk-title',purpose[m]),sub(p?'Karşılaştırma · '+aralik(p.a,p.b):'Önceki eşit dönem için yeterli geçmiş yok')),
 div('dk-tools',btn('dk-btn',()=>pickDates(v,go),icon('takvim'),s,icon('sirala')),m!=='pazarlama'&&btn('dk-btn',()=>filters(v,go),icon('filter'),selected.length?'Filtre ('+selected.length+')':'Filtrele'),btn('dk-btn primary',()=>reports(v,m),icon('download'),'Rapor al')));
 const tags=selected.length?div('dk-queue',selected.map(k=>btn('dk-chip',()=>go({[k]:null}),k==='status'?statusName(f[k]):k==='kind'?AD.musteriRol[f[k]]:k==='channel'?AD.kanal[f[k]]:f[k],icon('kapat'))),btn('dk-link',()=>go(Object.fromEntries(selected.map(x=>[x,'']))),'Temizle')):null;
 const body=div('dk dk-page',m!=='genel'?tabs(m,true):null,intro,tags,modifiedViews(m,v),div('dk-print',txt('BendeVar · '+titles[m]+' · '+s)),null);
 return {baslik:titles[m],alt:new Date(d.now).toLocaleTimeString('tr-TR',{timeZone:'Europe/Istanbul',hour:'2-digit',minute:'2-digit'})+' itibarıyla',icerik:body}
}

function visual(o,choose){
 const {cat,lead,v,item}=o;
 const top=cat.bad.length>0;
 const issue=top?`Aynı ilanda ${lead.bad.length} talep sonuçsuz kaldı.`:'Bu grupta ret veya süre aşımı yok.';
 const desc=top?`${cat.name} grubunda ${cat.bad.length} istek reddedildi veya yanıtsız kaldı. Bunların ${lead.bad.length} tanesi ${ilanNo(lead.name)} numaralı “${item?.title||'İlan'}” ilanına ait.`:'Başka bir kategorinin taleplerini görmek için sağdaki binayı seç.';
 const title=div('hero-copy',line(label(top?'Öncelikli inceleme':'Kategori özeti'),txt('','hero-dot')),E('h2','',issue),E('p','',desc),
 div('hero-actions',btn('lime',()=>requestDetail(o),'Kayıtları incele',icon('arrow')),top&&btn('outline',()=>assign(o),icon('arti'),'Görev ata')));
 if(!o.lanes.length)return empty('Bu filtrelerde yeni talep yok. Filtreleri kaldırarak tüm kategorilere dön.');
 return div('hero-scene',title,div('art-zone',cityArt(o,choose),div('art-legend',txt('Bina yüksekliği · talep sayısı'),txt('Kategori no. · adet'))))
}
function lanesNav(o,choose){
 const nav=div('category-keys');
 [...o.lanes].sort((a,b)=>b.n-a.n).forEach((x,i)=>{
 const n=btn('cat-key',()=>choose(x.name),txt(i+1,'cat-index'),div('',b(x.name),sub(x.n+' talep · '+x.bad.length+' ret / süre aşımı')));
 n.setAttribute('aria-pressed',String(x.name===o.cat.name));nav.append(n)
 });return nav
}
function comparison(o){
 const {v,cat,lead,suspects}=o;
 const seen=lead.n,other=cat.n-seen,otherBad=cat.bad.length-lead.bad.length;
 const overview=div(''),groups=div('waffle');
 const modes=[['Olumlu / devam eden','#159367'],['Ret','#df7155'],['Süresi doldu','#eba638'],['İptal / bekleyen','#cbd5cf']];
 const all=cat.rows.map(r=>({r,i:r.status==='rejected'?1:r.status==='expired'?2:['cancelled','pending'].includes(r.status)?3:0})).sort((a,b)=>a.i-b.i);
 for(const x of all){
  const dot=btn('cell-dot',()=>kiralamaAc(x.r));
  dot.style.background=modes[x.i][1];dot.title=x.r.ref+' · '+statusName(x.r.status);dot.setAttribute('aria-label',dot.title);groups.append(dot)
 }
 overview.append(strongLine(cat.name),sub('Her kare bir talep. Kaydı görmek için seç.'),groups,div('matrix-key',modes.map(([t,c],i)=>{
  const dot=txt('','dk-dot');dot.style.background=c;
  return btn('key-item',()=>rentals(v,t,all.filter(x=>x.i===i).map(x=>x.r)),dot,t,b(all.filter(x=>x.i===i).length))
 })));
 const row=(tit,x,n,r)=>{const fill=div('loss-bar');fill.style.width=(ratio(x,n)||0)+'%';return btn('loss',()=>rentals(v,tit,r),line(b(tit),txt(x+' / '+n+' · '+pct(ratio(x,n)))),div('loss-bg',fill))};
 const detail=div('loss-chart',strongLine('Sorun tek ilanda mı?'),sub('Ret veya süre aşımının gelen talepler içindeki payı.'),row('İlan '+ilanNo(lead.name),lead.bad.length,seen,lead.bad),row('Diğer ilanlar',otherBad,other,cat.bad.filter(x=>!lead.rows.includes(x))),sub('İlanlar farklı günlerde yayına girmiş olabilir. Önce müşteri talebini ve takvim çakışmalarını kontrol et.'),btn('dk-link',()=>requestDetail(o),'Bu kişilere sonra ne oldu?',icon('arrow')));
 return pair(E('section','dk-tile',overview),E('section','dk-tile',detail))
}
function forecast(o){
 const {v,missing,cat}=o;
 const typical=v.cur.done.filter(r=>r.items[0][1]===cat.name);
 const avgFee=mean(typical,'fee');
 const people=unique(missing.map(r=>r.renter)).length;
 const x=el('input',{type:'range',min:0,max:people,value:Math.min(3,people),'aria-label':'Kazanılacak kişi sayısı'});
 const amount=el('input',{type:'number',min:0,max:1000000,value:100,'aria-label':'Örnek gider TL'});
 const output=div('scenario-out');
 function recalc(){
  const n=+x.value,cost=Number(amount.value)*100;
  if(cost<0||!amount.value||!Number.isFinite(cost)||cost>1e8){output.replaceChildren(sub('0 ile 1 milyon TL arasında gider gir.'));return}
  const net=avgFee*n-cost;
  output.replaceChildren(line(txt(n+' kişi ek kiralama yaparsa'),b(money(avgFee*n))),line(txt('Tahmini ek katkı'),b(money(net))),sub('Bu maliyeti karşılamak için '+Math.ceil(cost/avgFee)+' ek kiralama gerekir.'),div('recommend',!cost?'Maliyet kaydı girilmedi.':Math.ceil(cost/avgFee)>people?'Bu gruptaki herkes kiralasa bile komisyon gideri karşılamıyor.':net<0?'Bu varsayımda gider, ek komisyondan fazla.':'Bu varsayımda komisyon gideri karşılıyor.'))
 }
 x.oninput=amount.oninput=recalc;
 if(!avgFee||!people)return tile('Bir müdahale ne kazandırabilir?','Seçili kategori',empty('Hesaplamak için olgunlaşmış talepler ve komisyon geçmişi gerekiyor.'));
 recalc();
 return tile('İkinci bir ilan önersek?','Senaryo · planlanan tarihe kadar benzer işlem görünmeyen '+people+' kişi',div('lab-grid',div('dk-form',E('label','','Yeniden kazanılan kişi',x),E('label','','Toplam örnek gider (₺)',amount)),div('',output,sub('Kişi başına bir işlem ve '+money(avgFee)+' ortalama komisyon varsayımı. Bu bir tahmin veya gerçekleşen gelir değildir.'))))
}
function issueBoard(v,full=false){
 const root=div('issue'),stage=div('');
 function draw(which){
  const o=caseFile(v,which);
  const switchTo=next=>draw(next);
  const hero=visual(o,switchTo),keys=lanesNav(o,switchTo);
  const children=[hero,keys];
  if(full&&o.lanes.length)children.push(comparison(o),forecast(o));
  else if(o.lanes.length)children.push(div('drill',sub('Kategoriler ilk ürüne göre gruplandı. Bir kategori seçerek incele.'),btn('dk-link',()=>D.git(adres('firsatlar',{...v.q,group:o.cat.name})),'İlanları karşılaştır',icon('arrow'))));
  root.replaceChildren(...children)
 }
 draw(v.q.group);return root
}
function scorecards(v){
 const {cur:c,prev:p}=v;
 const card=(name,val,from,to,fn,prefix,series,i)=>btn('score',fn,line(sc(name),icon('up')),line(b(val),spark(series,palette[i])),div('dk-foot',delta(to,from,i===2,i===3),sc(prefix)));
 return div('score-row',
 card('Tamamlanan kiralama',sayi(c.done.length),p?.done.length,c.done.length,()=>rentals(v,'Tamamlanan kiralamalar',c.done),p?'önceki '+sayi(p.done.length):'işlem',c.series.map(a=>a.n),0),
 card('BendeVar komisyonu',money(c.fee),p?.fee,c.fee,()=>panel('BendeVar’ın payı',()=>revenue(v)),'masraflar öncesi',c.series.map(a=>a.fee),1),
 card('Ortalama çözüm',hr(c.resolution),p?.resolution,c.resolution,()=>tickets(v,'Çözülen destek kayıtları',c.resolved),p?.resolution?'önceki '+hr(p.resolution):'saat',[],2),
 card('Tekrar kiralama',pct(c.repeatPct),p?.repeatPct,c.repeatPct,()=>show(v,'Birden fazla kiralayanlar','p',c.repeat.map(r=>v.byId.get(r.name)).filter(Boolean)),c.repeat.length+' / '+c.renters.length+' kişi',[],3))
}
function meeting(v){
 const o=caseFile(v),c=v.cur,p=v.prev;
 const title=div(''),part=div(''),steps=[];
 const insight=p&&p.avg&&c.done.length;
 if(insight){
  const oldPrice=p.net/p.done.length,impact=(c.done.length-p.done.length)*oldPrice;
  steps.push(['Büyüme','Net işlem hacmi nasıl değişti?',money(c.net),`Önceki dönem ${money(p.net)}. Farkın ${money(impact)} kısmı işlem sayısından, ${money(c.net-p.net-impact)} kısmı işlem başına ortalama tutardan geliyor.`,'Hacim ile komisyonu ayır. BendeVar’ın komisyonu '+money(c.fee)+'.',()=>panel('Hesap dökümü',()=>revenue(v))])
 }
 if(o.cat.n&&o.cat.bad.length)steps.push(['Talep',o.cat.name+' kategorisinde ne oldu?',o.lead.bad.length+' / '+o.cat.bad.length,'Ret veya süre aşımıyla sonuçlanan '+o.cat.bad.length+' talebin '+o.lead.bad.length+' tanesi '+ilanNo(o.lead.name)+' numaralı ilanda toplandı.','Reklamı artırmadan önce takvim uygunluğunu incele.',()=>requestDetail(o)]);
 if(o.top)steps.push(['Hizmet','Müşteri en çok nerede bekliyor?',pct(ratio(o.top.wait,o.total)),`Çözülen taleplerdeki toplam bekleme süresinin bu kadarı “${o.top.name}” grubundan geliyor. ${o.top.n} çözümden ${o.top.miss.length} tanesi süre hedefini aşmış.`,'Önce bu grubun geciken kayıtlarına bak.',()=>tickets(v,o.top.name,o.top.rows)]);
 if(o.cat.n)steps.push(['Karar','Şimdi ne yapalım?',o.missing.length+' talep',`${o.cat.bad.length} olumsuz denemenin ${o.post.length} tanesinde aynı kategoride sonraki işlem var. ${o.future.length} tanesi için süre dolmadı. Geri kalan ${o.missing.length} talebin başka bir işlemle karşılandığını göremiyoruz.`,'Takip et. Bunların hepsini kesin kayıp sayma.',()=>requestDetail(o)]);
 if(!steps.length){panel('Sunum',()=>empty('Sunum için daha geniş tarih aralığı seç.'));return}
 let index=0;
 function paint(){
  const [k,q,val,n,action,open]=steps[index];
  const progress=div('pres-progress',steps.map((_,j)=>btn(j<=index?'passed':'',()=>{index=j;paint()},String(j+1))));
  const prev=btn('dk-btn',()=>{if(index>0){index--;paint()}},'Geri');prev.disabled=index===0;
  part.replaceChildren(progress,div('pres-card',label(k+'  /  '+aralik(v.start,v.end)),E('h2','',q),b(val),E('p','',n),E('p','pres-act',action),btn('lime',open,'Dayanağı göster',icon('arrow'))),line(prev,btn('dk-btn primary',()=>{if(index===steps.length-1)panelKapat();else{index++;paint()}},index===steps.length-1?'Sunumu bitir':'Sonraki',icon('arrow'))))
 }
 paint();panel('Yönetim toplantısı',()=>part)
}
function dashboard(v,full=false){
 const c=v.cur,p=v.prev,o=caseFile(v);
 const studioFilters=filters; const filtersBar=div('dk-tools');
 const go=change=>{panelKapat();D.git(adres(full?'firsatlar':'genel',{start:v.start,end:v.end,...change}))};
 filtersBar.append(btn('dk-btn',()=>pickDates(v,go),icon('takvim'),aralik(v.start,v.end),icon('sirala')),btn('dk-btn',()=>reports(v,'genel'),icon('download'),'Rapor'),btn('dk-btn primary',()=>meeting(v),icon('analitik'),'Sunum'));
 if(!full)filtersBar.insertBefore(btn('dk-btn',()=>filtersPanel(),icon('filter'),'Filtre'),filtersBar.children[1]);
 function filtersPanel(){studioFilters(v,go)}
 const lead=full?'Hangi talepler karşılanmadı?':p&&c.done.length>p.done.length&&c.resolution&&p.resolution&&c.resolution>p.resolution?'Kiralama arttı, destek yavaşladı.':'BendeVar’da neler oluyor?';
 const intro=head(lead,p?'Karşılaştırma · '+aralik(p.a,p.b):'Seçilen dönem için karşılaştırma verisi yok.',filtersBar);
 const selected=['category','status','kind','city','channel'].filter(k=>v.q[k]);
 const chips=selected.length?div('dk-queue',...selected.map(k=>tag(AD.kanal[v.q[k]]||AD.musteriRol[v.q[k]]||statusName(v.q[k]),'ok')),btn('dk-link',()=>go({}),'Tüm filtreleri kaldır')):null;
 const after=full?[]:[div('dk-major',trend(v),priorities(v)),...daily(v),pulse(v),pair(distribution(v),categories(v)),champions(v),roles(v),pair(trend(v,'fee',true),revenue(v)),link('#/analitik/pano','Büyümenin kaynağını incele',icon('arrow'))];
 return wrap(intro,chips,!full&&scorecards(v),issueBoard(v,full),after)
}
const strongLine=s=>E('h3','big-issue',s),label=s=>txt(s,'eyebrow');
function caseFile(v,which){
 const failed=r=>['rejected','expired'].includes(r.status);
 const breakdown=(rows,group)=>groups(rows,group).map(g=>({...g,bad:g.rows.filter(failed)})).sort((a,b)=>b.bad.length-a.bad.length||b.n-a.n);
 const lanes=breakdown(v.cur.orders,x=>x.items[0][1]);
 const none={n:0,rows:[],bad:[],name:'—'};
 const cat=lanes.find(g=>g.name===which)||lanes[0]||none;
 const suspects=breakdown(cat.rows,r=>r.items[0][0]),lead=suspects[0]||none;
 const item=db.listings.find(x=>x.id===lead.name),post=[],future=[],missing=[];
 for(const from of cat.bad){
  const to=db.rentals.find(y=>y.renter===from.renter&&y.created>=from.created&&y.created<=from.start&&y.created<=v.end&&y.items.some(i=>i[1]===cat.name)&&((y.valid&&y.day<=v.end)||(v.end===db.today&&['in_progress','confirmed'].includes(y.status))));
  if(to)post.push({from,to});else if(from.start>v.end)future.push(from);else missing.push(from)
 }
 const top=groups(v.cur.resolved,t=>t.category).map(g=>({...g,wait:sum(g.rows,'hours'),miss:g.rows.filter(x=>x.met===false)})).sort((a,b)=>b.wait-a.wait)[0];
 return {v,lanes,cat,suspects,lead,item,post,future,missing,top,total:sum(v.cur.resolved,'hours')}
}
function requestDetail(o){
 const {v,cat,lead,post,future,missing}=o;
 const rows=(t,a)=>btn('dk-result',()=>rentals(v,t,a),b(t),txt(a.length+' talep'),icon('arrow'));
 panel('Bu sonuca nasıl ulaştık?',()=>div('dk',tag(cat.name+' · '+aralik(v.start,v.end),'ok'),strongLine(`${cat.bad.length} başarısız talep, ${cat.bad.length} kayıp müşteri demek mi?`),sub('Bir kişi birden fazla deneme yapabilir. Başka bir eşya bulmuş da olabilir. Her talebin devamını ayrı izledim.'),
 div('wrap-lines',rows('Ret veya süre aşımı',cat.bad),btn('dk-result',()=>panel('Sonraki işlemler',()=>div('dk',sub('Aynı kişinin aynı kategorideki sonraki işlemi. İhtiyacın kesin karşılandığını kanıtlamaz.'),post.map(x=>div('repair',btn('dk-link',()=>kiralamaAc(x.from),x.from.ref+' · '+statusName(x.from.status)),icon('arrow'),btn('dk-link',()=>kiralamaAc(x.to),x.to.ref+' · '+statusName(x.to.status)))),!post.length&&empty())),b('Başka işlem görüldü'),txt(post.length+' talep'),icon('arrow')),rows('Takip süresi henüz bitmedi',future),rows('Başka işlem bulunamadı',missing)),
 div('dk-evidence',b(unique(missing.map(r=>r.renter)).length+' farklı kişi ayrıca incelenebilir.'),sub('Aynı kategoride, talebin açılışından planlanan başlangıç gününe kadar yapılan başka bir işlem arandı. Dönem sonuna dek tamamlananlar ve bugünkü kesinleşmiş veya süren kiralamalar sayıldı. Dış platformlardaki işlemleri bilmiyoruz.')),
 infoBlock([['İlan #'+lead.name+' · ret veya süre aşımı',lead.bad.length+' / '+lead.n+' · '+pct(ratio(lead.bad.length,lead.n))],['Diğer ilanlar',(cat.bad.length-lead.bad.length)+' / '+(cat.n-lead.n)+' · '+pct(ratio(cat.bad.length-lead.bad.length,cat.n-lead.n))]]),
 sub('Seçilen dönemde açılan talepler bugünkü durumlarına göre gruplandı. Çok ürünlü işlemlerde ilk ilan esas alındı. İptaller ayrı sayılır.'),o.item&&btn('dk-btn',()=>ilanAc(o.item),'İlanı aç',icon('arrow'))))
}
function assign(o){
 const {lead,v}=o,ids=lead.bad.map(r=>r.id),key='ilan'+lead.name+'-'+v.start+'-'+v.end,old=isler.find(t=>t.key===key);
 panel(old?'Görevi düzenle':'Ekibe görev ata',()=>{
  const who=selectBox('Sorumlu',ekip.map(x=>x.name),old?.who),due=el('input',{type:'date',min:db.today,value:old?.due||add(db.today,1)});
  const note=el('textarea',{'aria-label':'Görev notu',maxlength:400,rows:4},old?.desc||'Müsaitlik takvimini ve yanıtsız talepleri incele. Uygun değilse aynı ürünün başka ilanlarını karşılaştır.');
  const error=div('dk-error');
  const kaydet=btn('dk-btn primary',async()=>{
    if(!due.value||due.value<db.today||!note.value.trim()){error.textContent='Görev notu ve '+gun(db.today)+' veya sonrası bir tarih gir.';return}
    const g={title:(ilanNo(lead.name)+' · '+(o.item?.title||o.cat.name)+' · Takvim ve yanıt kontrolü').slice(0,200),ids,assigneeId:ekip.find(x=>x.name===who.value)?.id??null,due:due.value,desc:note.value.trim()};
    kaydet.disabled=true;const y=await islem(()=>old?BV.patch('/api/crm/work/'+old.id+'?source=all',g):BV.post('/api/crm/work',{source:'all',key,...g}),old?'Görev güncellendi.':'Görev oluşturuldu.',error);kaydet.disabled=false;
    if(y){isler=y.items;panelKapat();D.git('#/gorevler')}
   },old?'Görevi güncelle':'Görevi oluştur');
  return div('dk',label(o.cat.name),strongLine(ilanNo(lead.name)+' · '+(o.item?.title||'')),sub(ids.length+' kayıt göreve bağlanacak. Görev ekibin ortak listesinde görünür; bildirim gönderilmez.'),div('dk-form',who.label,E('label','','Kontrol tarihi',due),E('label','','Beklenen çalışma',note)),error,kaydet)
 })
}
/** Görevi tamamlar ya da yeniden açar; liste ekibin ortak listesidir. */
async function isDurumu(t){
 const y=await islem(()=>BV.patch('/api/crm/work/'+t.id,{done:!t.done}),t.done?'Görev yeniden açıldı.':'Görev tamamlandı.');
 if(y){isler=y.items;if(modal.open)repaint();await render(false)}
}
function taskCard(t){
 return div('case-line',line(tag(t.done?'Tamamlandı':'Takipte',t.done?'ok':'amber'),sc([t.who||'Atanmadı',t.due&&gun(t.due)].filter(Boolean).join(' · '))),b(t.title),sub(t.desc),
 div('dk-queue',btn('dk-link',()=>rentals(activeDesk,t.title,db.rentals.filter(x=>t.ids.includes(x.id))),t.ids.length+' bağlı kayıt',icon('arrow')),btn('dk-btn',()=>isDurumu(t),t.done?'Yeniden aç':'Tamamla')))
}
function cityArt(o,choose){
 const svg=S('svg',{class:'city-art',viewBox:'0 -27 550 350',role:'group','aria-label':'Kategorilere göre talep sayısı. İncelemek için bir bina seç.'});
 const face=(p,fill)=>S('polygon',{points:p.map(x=>x.join(',')).join(' '),fill});
 const block=(x,y,w,h,c)=>S('g',{},face([[x-w,y-h],[x,y+w*.47-h],[x,y+w*.47],[x-w,y]],c[0]),face([[x+w,y-h],[x,y+w*.47-h],[x,y+w*.47],[x+w,y]],c[1]),face([[x-w,y-h],[x,y-h-w*.47],[x+w,y-h],[x,y-h+w*.47]],c[2]));
 const grid=S('g',{opacity:.32});for(let x=-640;x<1190;x+=44)for(const m of [-.47,.47])grid.append(S('path',{d:'M'+x+' -20l'+(350/m)+' 350',stroke:'#558575','stroke-width':.8,fill:'none'}));svg.append(grid);
 const shades=[['#96e4b5','#459e7c','#dcffe2'],['#94c4dd','#5283a2','#e0f4ff'],['#b4afe3','#766da9','#e4e3ff'],['#f8c478','#c38043','#fff1cb'],['#76d6c4','#338e7d','#cdfdeb']];
 const locs=[[275,127],[148,188],[402,188],[224,251],[348,251]],ordered=[...o.lanes].sort((a,b)=>b.n-a.n).slice(0,5),max=ordered[0]?.n||1;
 const group=S('g',{});
 group.append(face([[12,189],[275,63],[538,189],[300,307],[257,307]],'#315f52'));
 for(const [x1,y1,x2,y2] of [[95,150,366,279],[190,106,463,235],[86,225,357,96],[181,270,455,138]])group.append(S('line',{x1,y1,x2,y2,stroke:'#b5cbbc','stroke-width':1.6,'stroke-dasharray':'6 7'}));
 for(const [i,[x,y]] of locs.entries()){
  group.append(block(x,y+4,59,7,['#688b76','#4d7e72','#81a98c']));
  const g=ordered[i];if(!g)continue;
  const h=17+Math.round(63*g.n/max),selected=g.name===o.cat.name,c=selected?['#d8fa63','#8fc340','#f5ffaf']:shades[i];
  const unit=S('g',{class:'building'+(selected?' current':''),role:'button',tabindex:0,'aria-label':g.name+' · '+g.n+' talep','aria-pressed':String(selected)});
  unit.append(S('title',{},g.name+' · '+g.n+' talep'),block(x,y+1,39,7,c),block(x,y-5,34,h,c));
  for(const side of [-1,1])for(let j=0;j<4;j++)for(let r=0;r<Math.floor((h-6)/13);r++){
   const z=x+side*(4+j*7.7),t=y-5-h+22-j*3.6+13*r;
   unit.append(face([[z,t],[z+side*4.7,t-2.21],[z+side*4.7,t+3.5],[z,t+5.71]],(i+j+r)%6===2?'#fffbd1':side<0?'#39746d':'#174b48'))
  }
  unit.append(block(x-5,y-h-9,12,7,c));
  const pole=y-h-24;
  unit.append(S('path',{d:'M'+x+' '+pole+'v-14',stroke:selected?'#ddff83':'#ffffffa6','stroke-width':1.3}),S('rect',{x:x-30,y:pole-37,width:60,height:24,rx:8,fill:selected?'#ddff83':'#103c32',stroke:selected?'#ddff83':'#69978a'}),S('text',{x,y:pole-20,style:'fill:'+(selected?'#0e372b':'#fff'),'text-anchor':'middle','font-size':16,'font-weight':700},(i+1)+' · '+g.n));
  unit.onclick=()=>choose(g.name);unit.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();choose(g.name)}};group.append(unit)
 }
 for(const [x,y] of [[60,187],[79,200],[493,186],[466,214],[150,252],[420,255],[273,293],[103,146],[480,164]])group.append(S('g',{transform:'translate('+x+' '+y+')'},S('ellipse',{cx:4,cy:0,rx:10,ry:5,fill:'#153c31',opacity:.45}),S('rect',{x:-1.5,y:-12,width:3,height:12,fill:'#956443'}),face([[-10,-7],[0,-36],[0,-3]],'#b4ed94'),face([[0,-36],[10,-7],[0,-3]],'#56aa75')));
 svg.append(group);return svg
}

// BendeVar · etkileşimli raporlama
const schemes={orman:['#087858','#43bd92','#9bdcb8','#7071d9','#f2ae53','#ce7059'],deniz:['#2854ac','#6e98f6','#9ce4ea','#7563ab','#eead48','#d45f78'],gece:['#6944b6','#a77ae8','#dab7fc','#099682','#e6a632','#c35383'],toprak:['#974c22','#dd8555','#f3bc85','#467e7a','#93ba88','#7560ab']};
const pref='bv-lens-v1',standard={metric:'n',break:'none',style:'area',scale:'auto',theme:'orman',compare:true,grid:true,show:true};
let setting={...standard},presets=[];
try{let s=JSON.parse(localStorage.getItem(pref)||'{}');setting={...standard,...s.setting};if(s.surum!==2&&setting.break==='group')setting.break='none';presets=s.presets||[]}catch{}
function keep(){try{localStorage.setItem(pref,JSON.stringify({surum:2,setting,presets}))}catch{bildir('Seçim bu pencere açıkken korunacak.')}}
const tones=()=>schemes[setting.theme]||schemes.orman;
const inkFor=(names,pal=tones())=>{
 const keys=[['El aletleri','Elektronik','Ev ve bakım','Kamp ve açık hava','Taşıma ve etkinlik'],Object.values(AD.kanal),Object.values(AD.musteriRol),['Geçmişi yok','Daha önce kiraladı']];
 const order=keys.find(list=>names.every(n=>list.includes(n)))||names;
 return names.map(n=>pal[order.indexOf(n)%pal.length])
};
const smallLabel=t=>txt(t,'ln-note');
const metaLabel=t=>txt(t,'ln-cap');
const fmtMoney=x=>money(x);
const icon2=k=>{
 const d={sliders:'M4 7h6m5 0h5M4 17h11m4 0h1M10 4v6h4V4zM15 14v6h4v-6z',more:'M4 12h.1M12 12h.1M20 12h.1',bookmark:'M6 3h12v18l-6-4-6 4z',zoom:'M3 9V3h6M15 3h6v6M3 15v6h6M15 21h6v-6',area:'M3 20V5m0 15h18M4 16L11 8l4 4 6-9M4 19l8-5 3 2 6-6',line:'M3 18l7-10 5 5 6-9',bars:'M5 19v-8M12 19V4M19 19V8',flow:'M3 5h4c5 0 5 14 10 14h4M3 19h4c5 0 5-14 10-14h4M3 9h4c5 0 5 6 10 6h4',brush:'M5 4v16m14-16v16M8 7h8M8 17h8',dots:'M3 20h18M6 17v-3m6 3V7m6 10V4',edit:'M4 17 16 5l3 3L7 20H4zM15 6l3 3',undo:'M9 4 3 10l6 6M4 10h9a7 7 0 0 1 7 7v2',help:'M12 22a10 10 0 1 0 0-20 10 10 0 1 0 0 20m0-5h.01M9 9a3 3 0 1 1 4 3q-1 .5-1 2',bell:'M18 10a6 6 0 0 0-12 0q0 5-2 6v1h16v-1q-2-1-2-6M10 20q2 2 4 0'}[k];
 return d?S('svg',{class:'simge',viewBox:'0 0 24 24','aria-hidden':'true'},S('path',{d,'stroke-width':k==='more'?3.6:k==='bars'?3:1.7})):icon(k)
};
const buttonIcon=(k,title,fn)=>{const x=btn('ln-icon',fn,icon2(k));x.title=title;x.setAttribute('aria-label',title);return x};
const dotColor=c=>{let n=txt('','ln-dot');n.style.background=c;return n};
const duo=(...x)=>div('ln-flex',...x);
const flexEnd=(...x)=>div('ln-end',...x);
const moneyShort=x=>x<100000?num(x/100,1)+'₺':num(x/100000,1)+'b';
const shortDay=d=>new Date(d+'T12:00Z').toLocaleDateString('tr-TR',{day:'numeric',month:'short',timeZone:'UTC'});
const datePair=(a,b)=>a===b?gun(a):a.slice(0,7)===b.slice(0,7)?(+a.slice(8))+' – '+gun(b):aralik(a,b);
const dayKey=d=>d.slice(0,7);
const weekDay=d=>new Date(d+'T12:00Z').toLocaleDateString('tr-TR',{weekday:'long',timeZone:'UTC'});
const blank=t=>div('ln-blank',icon('bos'),b(t));
const noteLine=(...s)=>div('ln-caption',...s);
const optSelect=(name,arr,value,run)=>{
 const sel=el('select',{'aria-label':name,class:'ln-select'},...arr.map(([k,v])=>el('option',{value:k},v)));sel.value=value;sel.onchange=()=>run(sel.value);return sel
};
const field=(s,n)=>E('label','ln-field',smallLabel(s),n);
const sec=(title,subt,extra,...content)=>E('section','ln-card',div('ln-head',div('ln-name',E('h2','',title),subt&&smallLabel(subt)),extra),content);
const sg=(w,h,label)=>S('svg',{xmlns:'http://www.w3.org/2000/svg',viewBox:'0 0 '+w+' '+h,width:'100%','aria-label':label,role:'group','font-family':'Inter, Arial, sans-serif','font-size':14,fill:'#53655f'});
const st=(x,y,word,a={})=>S('text',{x,y,...a},String(word));
const rect=(x,y,width,height,fill,a={})=>S('rect',{x,y,width:Math.max(0,width),height:Math.max(0,height),fill,...a});
const stroke=(d,color='#dde4e0',width=1,a={})=>S('path',{d,fill:'none',stroke:color,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round',...a});
const circ=(cx,cy,r,fill,a={})=>S('circle',{cx,cy,r,fill,...a});
const titleFor=(e,label,run)=>{
 e.setAttribute('aria-label',label);e.setAttribute('role','button');e.setAttribute('tabindex','0');e.setAttribute('cursor','pointer');
 e.append(S('title',{},label));e.onclick=run;e.onkeydown=a=>{if(['Enter',' '].includes(a.key)){a.preventDefault();run()}};return e
};
let serial=0;
function persistBlob(data,name){
 const a=el('a',{href:URL.createObjectURL(data),download:name});a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
function chartDownload(svg,name,v,title,keys=[]){
 const xml=svg.cloneNode(true),dims=xml.getAttribute('viewBox').split(' ').map(Number);
 xml.removeAttribute('xmlns');xml.setAttribute('width',dims[2]);xml.setAttribute('height',dims[3]);xml.setAttribute('style','background:white');
 xml.querySelectorAll('[data-transient]').forEach(x=>x.remove());
 const width=Math.max(dims[2]+48,730),height=dims[3]+125+Math.ceil(keys.length/3)*26;
 const report=sg(width,height,title);
 report.removeAttribute('xmlns');report.setAttribute('width',width);report.setAttribute('height',height);
 const meta=[datePair(v.start,v.end),v.q.category,v.q.city,AD.kanal[v.q.channel],AD.musteriRol[v.q.kind],v.q.status&&statusName(v.q.status)].filter(Boolean).join(' · ');
 report.append(rect(0,0,width,height,'white'),st(24,32,title,{'font-size':19,'font-weight':700,fill:'#153d32'}),st(24,55,meta,{'font-size':14}),st(width-24,32,'BendeVar',{'text-anchor':'end','font-size':18,'font-weight':700,fill:'#087858'}));
 xml.setAttribute('x',(width-dims[2])/2);xml.setAttribute('y',71);report.append(xml);
 for(const [i,item] of keys.entries()){
  const [name,col]=item,x=24+(width-40)/3*(i%3),y=94+dims[3]+Math.floor(i/3)*26;
  if(col)report.append(rect(x,y-9,10,10,col,{rx:3}));else report.append(stroke('M'+x+' '+(y-4)+'h12','#28483f',1.5,{'stroke-dasharray':'2 3'}));
  report.append(st(x+18,y,name,{'font-size':13.5,'font-weight':550,fill:'#27443b'}))
 }
 report.append(st(24,height-12,'BendeVar CRM  ·  '+(name==='egilim'?(setting.metric==='orders'?'Talep açılış tarihi':'Kiralama tamamlanma tarihi'):'Talep açılış tarihi'),{'font-size':13,fill:'#6d7e7a'}));
 persistBlob(new Blob([new XMLSerializer().serializeToString(report).replace(/light-dark\((#\w+), [^)]*\)\)/g,'$1')],{type:'image/svg+xml;charset=utf-8'}),'BendeVar-'+name+'.svg')
}
const allMetrics={n:'Tamamlanan kiralama',net:'Net işlem hacmi',fee:'Platform komisyonu',orders:'Gelen talep',gross:'Brüt kiralama tutarı'};
function totalFor(c,k){return k==='orders'?c.orders.length:k==='n'?c.done.length:c[k]}
const asMetric=(k,val)=>['n','orders'].includes(k)?sayi(val):money(val);
const outcomes={completed:'Tamamlandı',confirmed:'Teslim bekliyor',in_progress:'Kirada',pending:'Onay bekliyor',rejected:'Reddedildi',expired:'Süre doldu',cancelled:'İptal',refunded:'Tutar iade edildi'};
const pretty=n=>n.replace('Kiracı ve eşya sahibi','Her iki rol').replace('Kamp ve açık hava','Kamp').replace('Taşıma ve etkinlik','Taşıma').replace('Ev ve bakım','Ev & bakım');
const breakdowns=[['none','Toplam'],['group','Ürün kategorisi'],['channel','Kiralama kanalı'],['role','Müşteri rolü'],['frequency','İlk / tekrar']];
const layouts=[['area','Katman'],['bars','Sütun'],['line','Çizgi']];
const scales=[['auto','Otomatik'],['day','Günlük'],['week','7 günlük'],['month','Aylık']];
function where(v,r,key){
 if(key==='group')return r.items[0]?.[1]||'Diğer';
 if(key==='channel')return AD.kanal[r.channel]||r.channel;
 if(key==='role')return AD.musteriRol[v.byId.get(r.renter)?.kind]||'Diğer';
 if(key==='frequency'){const a=v.byId.get(r.renter);return !a?.first||r.created<=a.first?'Geçmişi yok':'Daha önce kiraladı'}
 return 'Toplam'
}
function buckets(v,c,opt){
 const len=days(c.a,c.b),sc=opt.scale==='auto'?(len<=48?'day':len<=150?'week':'month'):opt.scale;
 const k=opt.metric;
 const sets=[],lookup=new Map(),tot=new Map();
 for(let a=c.a;a<=c.b;){
  let end=sc==='week'?add(a,6):sc==='month'?new Date(Date.UTC(+a.slice(0,4),+a.slice(5,7),0)).toISOString().slice(0,10):a;
  end=end>c.b?c.b:end;
  const x={a,b:end,label:datePair(a,end),rows:[],values:new Map(),total:0};
  sets.push(x);for(let i=a;i<=end;i=add(i,1))lookup.set(i,x);
  a=add(end,1)
 }
 for(const r of (k==='orders'?c.orders:c.done)){
  const bin=lookup.get(k==='orders'?r.created:r.day);
  if(!bin)continue;
  bin.rows.push(r);
  const parts=opt.break==='group'&&['net','fee','gross'].includes(k)?r.items.map(i=>[i[1]||'Diğer',i[{net:2,fee:3,gross:4}[k]]]):[[where(v,r,opt.break),k==='orders'||k==='n'?1:r[k]]];
  for(const [name,val] of parts){
   const data=bin.values.get(name)||{n:0,rows:[]};data.n+=val;data.rows.push(r);bin.values.set(name,data);tot.set(name,(tot.get(name)||0)+val);bin.total+=val
  }
 }
 return {sets,labels:[...tot.keys()].sort((a,b)=>tot.get(b)-tot.get(a)),tot,sc}
}
function roundedPath(points,back=false){
 const list=back?[...points].reverse():points;
 if(!list.length)return '';
 let result=(back?'L':'M')+list[0].join(',');
 for(let i=1;i<list.length;i++){
  const [a,b]=list[i-1],[x,y]=list[i],m=(a+x)/2;
  result+=' C'+m+','+b+' '+m+','+y+' '+x+','+y
 }
 return result
}
function tickStep(top){
 const p=10**Math.floor(Math.log10(Math.max(1,top)/4));
 return Math.max(1,[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*p>=top/4)*p||Math.ceil(top/4))
}
function routeView(v,options={},base='genel'){
 const f={...v.q,start:v.start,end:v.end,...options};delete f.group;
 panelKapat();D.git(adres(base,f))
}
function editor(v){
 const draft={...setting},box=div('ln-config'),preview=div('ln-preview');
 const list=(label,k,options)=>field(label,optSelect(label,options,draft[k],x=>{draft[k]=x;paint()}));
 const choose=div('ln-themes');
 const tick=(key,title)=>{const x=el('input',{type:'checkbox',checked:draft[key]});x.onchange=()=>{draft[key]=x.checked;paint()};return E('label','ln-check',x,title)};
 const paint=()=>{
  const {sets,labels}=buckets(v,v.cur,draft);
  const prior=draft.compare&&v.prev?buckets(v,v.prev,draft).sets:null;
  preview.replaceChildren(labels.length?renderRiver(sets,labels,inkFor(labels,schemes[draft.theme]),draft,prior?.length===sets.length?prior:null,560,170).svg:blank('Bu ölçüde veri yok.'));
  choose.replaceChildren(...Object.entries(schemes).map(([k,colors])=>{
   const a=btn('ln-theme',()=>{draft.theme=k;paint()},colors.slice(0,5).map(dotColor));a.title={orman:'Orman',deniz:'Deniz',gece:'Menekşe',toprak:'Toprak'}[k];a.setAttribute('aria-label',a.title);a.setAttribute('aria-pressed',String(draft.theme===k));return a
  }))
 };
 const text=el('input',{class:'ln-select',placeholder:'Örn. Haftalık kanal hacmi',maxlength:42,'aria-label':'Görünüm adı'});
 box.append(preview,div('ln-editor',list('Gösterge','metric',Object.entries(allMetrics)),list('Kırılım','break',breakdowns),list('Grafik tipi','style',layouts),list('Zaman aralığı','scale',scales)),field('Renkler',choose),tick('compare','Önceki eşit dönemin toplamını göster'),tick('grid','Yatay kılavuzlar'),tick('show','Açıklamada toplamları göster'),field('Kaydetmek için görünüme ad ver',text),
 btn('ln-solid',()=>{
  setting={...draft};
  if(text.value.trim())presets=[{title:text.value.trim(),cfg:{...draft},q:{...v.q,start:v.start,end:v.end}},...presets.filter(p=>p.title!==text.value.trim())].slice(0,10);
  keep();panelKapat();render(false);bildir(text.value.trim()?'Grafik kaydedildi · '+text.value.trim():'Grafik güncellendi')
 },'Grafiği uygula',icon('arrow')),btn('dk-link',()=>{setting={...standard};keep();panelKapat();render(false)},'Varsayılan grafiğe dön'));
 paint();panel('Grafiği özelleştir',()=>box)
}
function savedViews(v){
 panel('Kayıtlı görünümler',()=>div('dk',presets.length?presets.map((p,i)=>div('ln-saved',btn('ln-view',()=>{setting={...p.cfg};keep();panelKapat();D.git(adres('genel',p.q))},b(p.title),sub(allMetrics[p.cfg.metric]+' · '+datePair(p.q.start,p.q.end))),buttonIcon('kapat','Görünümü kaldır',()=>{presets.splice(i,1);keep();repaint()}))):empty('İlk görünümünü oluşturmak için grafiğe ad ver.'),btn('ln-solid',()=>editor(v),'Yeni görünüm',icon('arti'))))
}
function renderRiver(sets,labels,colors,cfg,prior,W=760,H=258){
 const svg=sg(W,H,'Kiralama eğilimi'),L=cfg.metric==='n'||cfg.metric==='orders'?31:56,R=W-14,T=14,F=H-28,cap=R-L,N=sets.length;
 const peak=Math.max(...sets.map(x=>cfg.style==='line'&&sets.length>1?Math.max(...[...x.values.values()].map(item=>item.n),0):x.total),...(prior&&sets.length>1?prior:[]).map(x=>x.total),1);
 const step=tickStep(peak),scale=step*4;
 const x=i=>L+(i+.5)*cap/N,y=n=>F-n/scale*(F-T);
 for(let i=0;i<=4;i++){
  const m=i*step,h=y(m);
  if(!i||cfg.grid)svg.append(stroke(`M${L} ${h}H${R}`,'#dfe6e3',1,{'stroke-dasharray':i?'2 4':'0'}));
  svg.append(st(L-8,h+4,['orders','n'].includes(cfg.metric)?num(m):moneyShort(m),{'text-anchor':'end',fill:'#687872'}))
 }
 const stack=sets.map(()=>0),defs=S('defs',{});svg.append(defs);
 const yarim=N>2&&sets[N-1].b>=db.today,M=yarim&&cfg.style!=='bars'?N-1:N; // süren gün, hafta veya ay düşüş gibi görünmesin
 const layers=[];
 labels.forEach((name,j)=>{
  const layer=S('g',{}),col=colors[j%colors.length];
  const vals=sets.map(s=>s.values.get(name)?.n||0);
  const base=stack.map((s,i)=>[x(i),y(s)]),upper=vals.map((n,i)=>{
   if(cfg.style!=='line'||N===1)stack[i]+=n;
   return [x(i),y(cfg.style==='line'&&N>1?n:stack[i])]
  });
  if(cfg.style==='bars'||N===1){
   vals.forEach((n,i)=>{const bar=Math.max(1,Math.min(64,cap/N*.78));if(n)layer.append(rect(x(i)-bar/2,upper[i][1],bar,base[i][1]-upper[i][1],col,{rx:Math.min(3,bar/6),opacity:yarim&&i===N-1?.45:1}))})
  }else if(cfg.style==='line'){
   layer.append(stroke(roundedPath(upper.slice(0,M)),col,j===0?3:2.3));
   if(N<16)upper.slice(0,M).forEach(([a,b])=>layer.append(circ(a,b,2.7,'#fff',{stroke:col,'stroke-width':1.6})))
  }else{
   const id='rv'+(++serial);
   defs.append(S('linearGradient',{id,x1:'0%',y1:'0%',x2:'0%',y2:'100%'},S('stop',{offset:'0%','stop-color':col}),S('stop',{offset:'100%','stop-color':col,'stop-opacity':labels.length===1?.05:.76})));
   const path=roundedPath(upper.slice(0,M))+roundedPath(base.slice(0,M),true)+'Z';
   layer.append(S('path',{d:path,fill:'url(#'+id+')'}),stroke(roundedPath(upper.slice(0,M)),labels.length===1?col:'#fff',labels.length===1?2.5:.9))
  }
  layers.push(layer);svg.append(layer)
 });
 if(prior?.length===N&&N>1){
  const d=roundedPath(prior.map((s,i)=>[x(i),y(s.total)]));
  svg.append(stroke(d,'#fff',3.9,{opacity:.7,'stroke-dasharray':'4 5'}),stroke(d,'#2a4541',1.7,{'stroke-dasharray':'4 5',opacity:.83}))
 }
 if(M<N&&(cfg.style!=='line'||labels.length===1))svg.append(circ(x(N-1),y(sets[N-1].total),4,'#fff',{stroke:colors[0],'stroke-width':2}));
 const numTicks=Math.max(1,Math.min(N,Math.floor(cap/80)));
 for(let j=0;j<numTicks;j++){
  const i=numTicks===1?0:Math.round(j*(N-1)/(numTicks-1));
  svg.append(st(x(i),H-5,shortDay(sets[i].a),{'text-anchor':numTicks>1&&j===0?'start':j===numTicks-1&&numTicks>1?'end':'middle',fill:'#607570'}))
 }
 const maxPeriod=Math.max(...sets.map(s=>s.total)),first=sets.findIndex(x=>x.total===maxPeriod),labelsOn=cfg.show&&N<=12&&cfg.style!=='line';
 if(labelsOn)sets.forEach((a,i)=>{if(a.total&&W/N>55)svg.append(st(x(i),y(a.total)-5,['n','orders'].includes(cfg.metric)?num(a.total):moneyShort(a.total),{'text-anchor':'middle','font-size':12.5,'font-weight':600}))});
 return {svg,L,R,T,F,x,y,peak,first,layers,yarim}
}
function river(v){
 const opt={...setting},k=opt.metric,cur=v.cur;
 const {sets,labels,tot,sc:step}=buckets(v,cur,opt),pal=inkFor(labels);
 const prev=v.prev&&opt.compare?buckets(v,v.prev,opt):null;
 const prior=prev?.sets.length===sets.length?prev.sets:null;
 const cycle=(key,val)=>{setting[key]=val;keep();render(false)};
 const type=div('ln-modes',layouts.map(([key,title])=>{const a=buttonIcon(key,title,()=>cycle('style',key));a.setAttribute('aria-pressed',String(opt.style===key));return a}));
 const header=duo(type,buttonIcon('sliders','Grafiği özelleştir',()=>editor(v)));
 const subtitle=(k==='orders'?'Talebin açıldığı':'Kiralamanın tamamlandığı')+' tarihe göre';
 const out=sec(allMetrics[k],subtitle,header),N=sets.length;
 const top=duo(optSelect('Kırılım',breakdowns,opt.break,val=>cycle('break',val)),optSelect('Sıklık',scales,opt.scale,val=>cycle('scale',val)));
 const rangeinfo=div('ln-hover-title');
 out.append(div('ln-subrow',top,rangeinfo));
 if(!labels.length){out.append(blank('Bu filtrelerde sonuç yok.'));return out}
 const W=typeof matchMedia==='function'&&matchMedia('(max-width:600px)').matches?420:740,H=W<500?244:246;
 const {svg,L,R,T,F,x,y,peak,first,layers,yarim}=renderRiver(sets,labels,pal,opt,prior,W,H);
 const plot=div('ln-plot'),tooltip=div('ln-tooltip');tooltip.hidden=true;
 const selection=rect(0,T,0,F-T,'#2a655d',{opacity:.15,rx:4,'data-transient':1});
 const guide=stroke('M0 '+T+'V'+F,'#213e34',1.2,{'stroke-dasharray':'3 3',visibility:'hidden','data-transient':1});
 const marker=circ(0,0,4,'#fff',{stroke:'#124b39','stroke-width':2,visibility:'hidden','data-transient':1});
 const surface=rect(L,T,R-L,F-T,'transparent',{cursor:'crosshair',class:'ln-brush',tabindex:0,role:'slider','aria-label':'Tarih seçimi. Ok tuşlarıyla gez, Enter ile kayıtları aç.','aria-valuemin':1,'aria-valuemax':N,'aria-valuenow':1,'data-transient':1});
 svg.append(selection,guide,marker,surface);
 let anchor=null,idx=0;
 const peakInfo=()=>{rangeinfo.replaceChildren();if(N>1&&first>=0)rangeinfo.append(btn('ln-peak',()=>open(first),icon('analitik'),txt('Zirve · '+(step==='day'?shortDay(sets[first].a):sets[first].label)),b(asMetric(k,sets[first].total))))};
 const display=n=>asMetric(k,n);
 const locate=e=>{
  const frame=svg.getBoundingClientRect();
  return Math.max(0,Math.min(N-1,Math.floor(((e.clientX-frame.left)*W/frame.width-L)*N/(R-L))))
 };
 const showDay=i=>{
  idx=i;const bin=sets[i];
  guide.setAttribute('transform','translate('+x(i)+' 0)');guide.setAttribute('visibility','visible');
  const val=opt.style==='line'&&N>1?(bin.values.get(labels[0])?.n||0):bin.total;
  marker.setAttribute('cx',x(i));marker.setAttribute('cy',y(val));marker.setAttribute('visibility','visible');
  surface.setAttribute('aria-valuenow',i+1);surface.setAttribute('aria-valuetext',bin.label+' · '+display(bin.total));
  if(anchor!=null&&anchor!==i){
   const lo=Math.min(anchor,i),hi=Math.max(anchor,i),rows=sets.slice(lo,hi+1);
   selection.setAttribute('x',L+lo*(R-L)/N);selection.setAttribute('width',(hi+1-lo)*(R-L)/N);
   rangeinfo.textContent=datePair(sets[lo].a,sets[hi].b)+' · '+display(sum(rows,'total'));
   tooltip.hidden=true;return
  }
  selection.setAttribute('width',0);tooltip.hidden=false;if(!rangeinfo.children.length)peakInfo();
  tooltip.style.left=x(i)>W*.53?'auto':(x(i)/W*100+2)+'%';tooltip.style.right=x(i)>W*.53?(100-x(i)/W*100+2)+'%':'auto';
  tooltip.replaceChildren(line(txt(bin.label),b(display(bin.total))),...labels.map((n,j)=>line(duo(dotColor(pal[j]),txt(pretty(n))),txt(display(bin.values.get(n)?.n||0)))),...(prior?[line(txt('Önceki dilim'),b(display(prior[i].total)))]:[]))
 };
 const hide=()=>{tooltip.hidden=true;guide.setAttribute('visibility','hidden');marker.setAttribute('visibility','hidden');selection.setAttribute('width',0);peakInfo()};
 const open=i=>rentals(v,sets[i].label,sets[i].rows,allMetrics[k]+' · '+display(sets[i].total));
 peakInfo();
 surface.onpointerdown=e=>{if(e.button!==0)return;anchor=locate(e);surface.setPointerCapture(e.pointerId);showDay(anchor)};
 surface.onpointermove=e=>showDay(locate(e));
 surface.onpointerleave=()=>{if(anchor==null)hide()};
 surface.onpointercancel=()=>{anchor=null;hide()};
 surface.onpointerup=e=>{
  if(anchor==null)return;
  const i=locate(e),a=anchor;anchor=null;hide();
  if(i===a)return open(i);
  routeView(v,{start:sets[Math.min(a,i)].a,end:sets[Math.max(a,i)].b},location.hash.startsWith('#/analitik')?'analitik/pano':'genel')
 };
 surface.onkeydown=e=>{
  if(e.key==='Enter')return open(idx);
  if(e.key==='Escape')return hide();
  if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();showDay(Math.min(N-1,Math.max(0,idx+(e.key==='ArrowLeft'?-1:1))))}
 };surface.onblur=hide;surface.onfocus=()=>{if(anchor==null)showDay(idx)};
 const legend=div('ln-legend');
 labels.forEach((name,j)=>{
  const g=btn('ln-key',()=>{
   const rows=unique(sets.flatMap(x=>x.values.get(name)?.rows||[]));
   rentals(v,name,rows,allMetrics[k]+' · '+display(tot.get(name))+' · Çok ürünlü kiralamalarda kategori tutarı yalnız ilgili kalemlerden gelir.')
  },dotColor(pal[j]),pretty(name),opt.show&&b(display(tot.get(name))));
  g.onmouseenter=g.onfocus=()=>layers.forEach((t,n)=>t.setAttribute('opacity',j===n?1:.18));g.onmouseleave=g.onblur=()=>layers.forEach(t=>t.setAttribute('opacity',1));legend.append(g)
 });
 if(prior&&N>1)legend.append(txt('Önceki dönem','ln-prior'));
 if(yarim)legend.append(txt((step==='day'?'Bugün':step==='week'?'Bu hafta':'Bu ay')+' henüz bitmedi','ln-prior sm-yarim'));
 plot.append(svg,tooltip);
 const foot=div('ln-foot',duo(icon2('brush'),smallLabel('Sürükle ve yakınlaş · Tek tıkla kayıtları aç')),duo(buttonIcon('download','Grafiği SVG olarak kaydet',()=>chartDownload(svg,'egilim',v,allMetrics[k]+' · '+display(totalFor(cur,k)),labels.map((n,j)=>[pretty(n)+' · '+display(tot.get(n)),pal[j]]).concat(prior&&N>1?[['Önceki dönem toplamı',null]]:[]))),buttonIcon('info','Ölçüm yöntemi',()=>panel('Grafik nasıl okunur?',()=>div('dk',b(subtitle+' · '+datePair(v.start,v.end)),sub(k==='orders'?'Tüm yeni talepler dahildir.':'Yalnız geçerli, net tutarı pozitif tamamlanmalar gösterilir.'),sub('Adet dağılımında ilk ürün, tutar dağılımında her ürünün kendi kategorisi kullanılır. İki ayrı ürünü bir arada kiralayan müşteri adetlerde bir kez sayılır.'),sub(prior?'Kesik çizgi önceki dönemin toplamıdır. '+datePair(v.prev.a,v.prev.b):'Aynı sayıda tarih dilimi olan karşılaştırma yok veya karşılaştırma kapalı.'),sub('İlk / tekrar ayrımı, talebin açıldığı günden önce tamamlanmış bir kiralama olup olmadığına göre yapılır.'),sub('Yedi günlük gruplamada son dilim daha kısa olabilir. Tarih alanından klavyeyle de dönem seçebilirsin.'),btn('dk-btn',()=>rentals(v,allMetrics[k],k==='orders'?cur.orders:cur.done),'Tüm kayıtları gör'))))));
 out.append(plot,legend,foot);return out
}
function flowChart(v){
 const rows=v.cur.orders;
 const area=div('ln-flow'),stats=div('ln-facts'),hold=div('ln-flow-layout',area,stats);
 let key='group',element,lookup=[];
 const actions=duo(optSelect('Akış kaynağı',breakdowns.slice(0,3),key,k=>{key=k;draw()}),buttonIcon('download','Akışı SVG olarak kaydet',()=>element&&chartDownload(element,'akis',v,'Talep akışı · '+rows.length+' kayıt')));
 const out=sec('Gelen taleplere ne oldu?',sayi(rows.length)+' yeni talep · güncel durumlarına göre',actions,hold);
 if(!rows.length){hold.replaceChildren(blank('Bu dönemde açılmış talep yok.'));return out}
 function draw(){
  const W=856,H=305,l=166,r=687,top=23,base=290,order=['completed','in_progress','confirmed','pending','expired','rejected','cancelled','refunded'];
  const from=groups(rows,x=>where(v,x,key)),to=groups(rows,x=>x.status).sort((a,b)=>order.indexOf(a.name)-order.indexOf(b.name));
  const max=Math.max(from.length,to.length);
  const step=(base-top-18*(max-1))/rows.length;
  const positions=(set)=>{
   let pad=set.length===1?0:(base-top-step*rows.length)/(set.length-1),pos=set.length===1?(base+top-step*rows.length)/2:top;
   for(const g of set){g.y=pos;g.cursor=pos;pos+=step*g.n+pad}
  };positions(from);positions(to);
  element=sg(W,H,'Talep akışı · şerit genişliği talep adedini gösterir');
  const defs=S('defs',{});element.append(defs);
  const ends={completed:'#128666',confirmed:'#6eae90',in_progress:'#397aab',pending:'#849894',expired:'#e4a14a',rejected:'#dc6b50',cancelled:'#946ca6',refunded:'#a55d83'};
  const flows=[],shade=inkFor(from.map(x=>x.name));
  for(const [i,a] of from.entries())for(const g of to){
   const list=a.rows.filter(x=>x.status===g.name);
   if(!list.length)continue;
   const color=shade[i],color2=ends[g.name]||'#829195',thick=step*list.length;
   const id='s'+(++serial);
   defs.append(S('linearGradient',{id},S('stop',{offset:0,'stop-color':color}),S('stop',{offset:1,'stop-color':color2})));
   const path=`M${l} ${a.cursor}C${l+244} ${a.cursor} ${r-244} ${g.cursor} ${r} ${g.cursor}v${thick}C${r-244} ${g.cursor+thick} ${l+244} ${a.cursor+thick} ${l} ${a.cursor+thick}Z`;
   const e=S('path',{d:path,fill:'url(#'+id+')',opacity:.54,stroke:'#fff','stroke-width':.4});
   const caption=a.name+' → '+statusName(g.name);
   const current={e,a,g,list,caption};
   titleFor(e,caption+' · '+list.length,()=>rentals(v,caption,list));
   flows.push(current);element.append(e);a.cursor+=thick;g.cursor+=thick
  }
  lookup=flows;
  function focus(matches,caption,arr,of,denom){
   for(const f of flows)f.e.setAttribute('opacity',matches(f)?.9:.09);
   stats.replaceChildren(metaLabel('Seçili akış'),E('h3','',caption),b(arr.length+' / '+of),smallLabel(denom+' '+pct(ratio(arr.length,of))),btn('ln-inline',()=>rentals(v,caption,arr),'Kayıtları aç',icon('arrow')))
  }
  
  function reset(){
    flows.forEach(f=>f.e.setAttribute('opacity',.54));
    const lost=rows.filter(r=>['rejected','expired'].includes(r.status));
    stats.replaceChildren(metaLabel('Ret ve süre aşımı'),b(sayi(lost.length)),smallLabel('Toplam '+sayi(rows.length)+' talep içindeki payı '+pct(ratio(lost.length,rows.length))+'.'),lost.length?btn('ln-inline',()=>rentals(v,'Ret ve süre aşımı',lost),'İşlemleri gör',icon('arrow')):smallLabel('Bu dönemde ret veya süre aşımı yok.'))
  }
  const setHighlight=(e,fn)=>{e.onmouseenter=e.onfocus=fn;e.onblur=reset};
  flows.forEach(({e,a,g,list,caption})=>setHighlight(e,()=>focus(f=>f.e===e,caption,list,a.n,a.name+' içindeki payı')));
  for(const right of [false,true]){
   const set=right?to:from;
   for(const [j,g] of set.entries()){
    const x=right?r:l-9,c=right?(ends[g.name]||'#7d8390'):shade[j],name=right?statusName(g.name):g.name;
    const cy=g.y+step*g.n/2;
    const node=S('g',{},rect(x,g.y,9,Math.max(step*g.n,2),c,{rx:2}),st(right?W-5:2,cy+4,pretty(name),{'text-anchor':right?'end':'start','font-weight':580,'font-size':15,fill:'#203d34'}),st(right?r+19:l-18,cy+4,g.n,{'text-anchor':right?'start':'end','font-weight':700,'font-size':15,fill:'#19372e'}));
    setHighlight(node,()=>focus(f=>f[right?'g':'a']===g,name,g.rows,rows.length,'Tüm taleplerdeki payı'));
    element.append(titleFor(node,name+' · '+g.n,()=>rentals(v,name,g.rows)))
   }
  }
  element.onmouseleave=e=>{if(!e?.relatedTarget||!stats.contains(e.relatedTarget))reset()};reset();area.replaceChildren(element);
 }
 const table=()=>panel('Talep akışının ayrıntıları',()=>div('dk',sub('Her satırda kanal, sonuç ve işlem sayısı var. Kategori kırılımında ilk ürün esas alınır.'),
    ...lookup.map(f=>btn('dk-result',()=>rentals(v,f.caption,f.list),b(f.caption),txt(f.list.length+' / '+f.a.n),icon('arrow')))));
 draw();out.append(div('ln-linkbar',noteLine('Şerit kalınlığı talep sayısını gösterir. İlgili işlemleri açmak için şeride tıkla. Kategoride ilk ürün esas alınır.'),btn('ln-inline',table,icon('kiralamalar'),'Tüm akışlar')));return out
}
function arcChart(v){
 const all=v.cur.orders,n=all.length,sec_=(...k)=>all.filter(x=>k.includes(x.status)),bilinen=['completed','pending','expired','rejected','cancelled','refunded'];
 const list=[['Tamamlandı',sec_('completed'),'#148964'],['Devam ediyor',all.filter(x=>!bilinen.includes(x.status)),'#7cc9a8'],['Onay bekliyor',sec_('pending'),'#ecbb5c'],['Ret veya süre aşımı',sec_('rejected','expired'),'#e47551'],['İptal veya iade',sec_('cancelled','refunded'),'#a691cf']];
 const dial=sg(318,184,'Talep sonucu'),cx=159,cy=145;
 const point=(a,r)=>[cx+Math.cos(a)*r,cy+Math.sin(a)*r];
 const start=-Math.PI-0.12,len=Math.PI+.24;
 const path=(x,y,r)=>{let from=point(start+len*x,r),to=point(start+len*y,r);return `M${from} A${r} ${r} 0 ${y-x>Math.PI/len?1:0} 1 ${to}`};
 const frame=div('ln-dial');
 if(!n)return sec('Talep sonuçları','Oluşturma tarihine göre',null,blank('Bu seçimde talep yok.'));
 const number=st(cx,113,'',{'font-size':33,'font-weight':730,'text-anchor':'middle',fill:'#152e24','letter-spacing':-1.4}),name=st(cx,135,'',{'text-anchor':'middle','font-weight':550});
 for(let i=0;i<=50;i++){
  const a=start+len*i/50;
  dial.append(stroke('M'+point(a,127)+'L'+point(a,i%5===0?137:132),i%5===0?'#74867c':'#c4cec8',i%5===0?1.6:1.15))
 }
 let acc=0;const links=div('ln-outcomes');
 const set=([t,a])=>{number.textContent=pct(ratio(a.length,n));name.textContent=t};
 for(const [i,x] of list.entries()){
   const [title,rows,color]=x,a=acc/n;acc+=rows.length;
   const gap=Math.min(.004,rows.length/n/5);
   const arc=stroke(path(a+gap,acc/n-gap,107),color,23,{'stroke-linecap':'butt'});
   const run=()=>rentals(v,title,rows,'Seçili dönemde açılan '+n+' talep içindeki payı '+pct(ratio(rows.length,n))+'.');
   const node=btn('ln-outcome',run,dotColor(color),txt(title),b(sayi(rows.length)),txt(pct(ratio(rows.length,n)),'sm-pay'));
   for(const z of [node,arc]){z.onmouseenter=z.onfocus=()=>{set(x);arc.setAttribute('stroke-width',29)};z.onmouseleave=z.onblur=()=>{set(list[0]);arc.setAttribute('stroke-width',23)}}
   if(rows.length)dial.append(titleFor(arc,title+' · '+rows.length,run));
   links.append(node)
 }
 dial.append(number,name,st(cx,161,n+' talep',{'text-anchor':'middle',fill:'#71827b','font-size':13}));
 set(list[0]);frame.append(dial);
 return sec('Talep sonuçları','Bu dönemde açılan talepler',tip('Devam eden talepler onaylanmış veya şu an kirada olan işlemlerdir. Durumlar bugünkü son halleriyle sayılır. Ret ve süre aşımı müşterinin kesin olarak kaybedildiğini göstermez.'),frame,links)
}
function comparisonSignal(v){
 const o=caseFile(v),n=o.lead.n;
 if(!n||!o.lead.bad.length)return null;
 const l=o.lead,cat=o.cat,m=cat.n-n,other=cat.bad.length-l.bad.length;
 const ratioBars=(s,bad,total,rows)=>{
  const rail=div('ln-ratio');
  const color=div('ln-part');color.style.width=(ratio(bad,total)||0)+'%';
  rail.append(color);
  return btn('ln-peer',()=>rentals(v,s,rows),line(txt(s),b(pct(ratio(bad,total)))),rail,smallLabel(bad+' / '+total+' talep'))
 };
 return sec('Önce bu ilanı incele',cat.name+' · ret ve süre aşımı',null,div('ln-signal',
  E('h3','',o.item?.title||'İlan'),smallLabel(ilanNo(l.name)+' · '+l.bad.length+' olumsuz sonuç'),
  ratioBars('Bu ilan',l.bad.length,n,l.bad),m>0&&ratioBars('Aynı gruptaki diğer ilanlar',other,m,cat.bad.filter(x=>!l.rows.includes(x))),
  sub(m?'Müsaitlik takvimini ve yanıt süresini kontrol et. Farkın nedeni kayıtlardan doğrulanmalı.':'Aynı grupta karşılaştırılacak başka ilan yok.'),duo(btn('ln-solid',()=>assign(o),'Görev ata',icon('arrow')),btn('ln-inline',()=>requestDetail(o),'Sonraki işlemler'))))
}
function categoryRace(v,kac=99){
 const byKind=div('ln-rank'+(kac<99?' sm-kat--kisa':'')),c=v.cur;let sinir=kac;
 function paint(k){
   const a=k==='n'?'n':'net';
   const select=rec=>!rec?[]:k==='n'?groups(rec.done,r=>r.items[0]?.[1]||'Diğer'):rec.categories;
   const now=select(c),previous=select(v.prev);
   const sorted=unique([...now,...previous].map(x=>x.name)).map(name=>now.find(x=>x.name===name)||{name,net:0,n:0,rows:[]}).sort((x,y)=>y[a]-x[a]);
   if(!sorted.length){byKind.replaceChildren(empty());return}
   const max=Math.max(1,...sorted.map(g=>g[a]),...previous.map(g=>g[a]));
   const items=sorted.map((row,i)=>{
    const prev=previous.find(x=>x.name===row.name)?.[a]??0;
    const svg=sg(330,19,row.name);let x=5+row[a]/max*317,old=5+prev/max*317;
    svg.append(stroke('M5 10H322','#eef1f2',4),stroke('M'+old+' 10H'+x,x>=old?'#198a63':'#db6b53',4));
    if(v.prev)svg.append(circ(old,10,4.8,'#fff',{stroke:'#86978e','stroke-width':1.6}));
    svg.append(circ(x,10,5.5,x>=old?'#07825c':'#d65e46'));
    return btn('ln-racer',()=>rentals(v,row.name,row.rows,k==='n'?'Adetlerde ilk ürünün kategorisi kullanılır.':'Yalnızca seçilen kategoriye ait kalemler toplandı.'),line(b(row.name),b(asMetric(k,row[a]))),svg,smallLabel(v.prev?asMetric(k,prev)+' → '+asMetric(k,row[a]):'Seçili dönem'))
   });byKind.replaceChildren(...items.slice(0,sinir),...(items.length>sinir?[btn('ln-inline sm-kalan',()=>{sinir=99;paint(k);byKind.children[kac].focus()},'Kalan '+(items.length-sinir)+' kategoriyi göster')]:[]))
 }
 paint('n');return sec('Kategori değişimi',v.prev?'Boş nokta önceki dönemi, dolu nokta bu dönemi gösterir.':'Seçilen dönemin dağılımı',choices([['n','Adet'],['net','Net hacim']],'n',paint),byKind)
}
function serviceDots(v){
 const rows=v.cur.resolved.filter(x=>x.hours!=null);
 const low=rows.filter(x=>x.met===false),grid=div('ln-service');
 const main=sec('Hangi talepler geç çözüldü?',rows.length+' çözüm · her nokta bir destek kaydı',tag(low.length+' gecikme',low.length?'bad':'ok'),grid);
 if(!rows.length){grid.append(blank('Bu dönemde çözülen talep yok.'));return main}
 const lanes=groups(rows,x=>category(x.category)).sort((a,b)=>sum(b.rows,'hours')-sum(a.rows,'hours'));
 const mode=choices([['relative','Hedefe göre'],['absolute','Saat']],'relative',draw);
 const plot=div('ln-swarm'),legend=div('ln-legend',duo(dotColor('#148963'),'Zamanında'),duo(dotColor('#db6545'),'Geç çözüldü'));
 const hint=div('ln-instruction');
 grid.append(line(legend,mode),plot,hint);
 function draw(k){
  const rel=k==='relative',limits={urgent:24,high:48,normal:72,low:120}/* saat; backend/lib/crm-sla.js COZUM_HEDEF_SAAT */,pos=t=>rel?t.hours/limits[t.priority]:t.hours;
  const W=795,left=120,R=W-39,dy=51,H=lanes.length*dy+45;
  const end=rel?Math.ceil(Math.max(1.5,...rows.map(pos))):Math.ceil(Math.max(24,...rows.map(pos))/24)*24;
  const x=n=>left+n/end*(R-left);
  const svg=sg(W,H,'Talep süreleri');
  const reset=()=>{const g=lanes[0];hint.textContent='Toplam çözüm süresi en yüksek grup '+g.name.toLocaleLowerCase('tr-TR')+'. '+g.n+' talep · '+hr(sum(g.rows,'hours'))+'. '+(rel?'Kesik çizginin sağındakiler hedef süresini aştı.':'Hedefler önceliğe göre değişir.')};
  if(rel)svg.append(rect(x(1),28,R-x(1),H-42,BVTema.cift('#fff4ef','zemin')));
  const numSteps=rel?Math.min(end,8):Math.min(8,end/24);
  for(let i=0;i<=numSteps;i++){const z=end*i/numSteps;
   svg.append(stroke('M'+x(z)+' 28V'+(H-14),'#dfe7e3',1,{'stroke-dasharray':'3 3'}),st(x(z),16,num(z,1)+(rel?'×':' sa'),{'text-anchor':'middle'}))
  }
  if(rel)svg.append(stroke('M'+x(1)+' 26V'+(H-13),'#d45e3d',1.6,{'stroke-dasharray':'4 5'}));
  lanes.forEach((g,j)=>{
   const cy=49+j*dy;
   svg.append(st(4,cy+4,g.name,{'font-size':15,'font-weight':580}),stroke('M'+left+' '+cy+'H'+R,'#ccd9d4',1),st(W-5,cy+4,g.n,{'text-anchor':'end','font-weight':600}));
   const busy=[];
   for(const t of g.rows.slice().sort((a,b)=>pos(a)-pos(b))){
    const X=x(pos(t)),rad=rows.length>80?4:6;
    const offset=[0,-1,1,-2,2].find(n=>busy.every(p=>Math.hypot(X-p.x,n*rad*1.76-p.y)>rad*2))||0;
    const Y=offset*rad*1.76;busy.push({x:X,y:Y});
    const info=t.ref+' · '+g.name+' · '+hr(t.hours)+' / '+limits[t.priority]+' saat · '+(t.met?'Zamanında':'Hedef aşıldı');
    const q=titleFor(circ(X,cy+Y,rad,t.met?'#128863':'#d85f43',{stroke:'white','stroke-width':1.2}),info,()=>sentetikTalep(t.id));
    q.onmouseenter=q.onfocus=()=>{q.setAttribute('r',8);hint.textContent=info};
    q.onmouseleave=q.onblur=()=>{q.setAttribute('r',rad);reset()};svg.append(q)
   }
  });
  plot.replaceChildren(svg);reset()
 }
 draw('relative');return main
}
function campaignLanes(v){
 const choicesList=db.campaigns.filter(x=>x.start<=v.end&&x.end>=v.start);
 const root=div('ln-market'),out=sec('Hangi kampanya kiralamaya dönüştü?','Kampanya döneminin tamamı · her kanalda tekil kişiler',btn('ln-outline',()=>plan(),icon('arti'),'Yeni plan'),root);
 if(!choicesList.length){root.append(blank('Seçilen dönemde kampanya yok.'));return out}
 const picker=optSelect('Kampanya seç',choicesList.map(g=>[g.id,g.name]),String(choicesList[0].id),id=>draw(choicesList.find(x=>x.id===+id)));
 const abc=div('ln-conversion'),compare=div('ln-comps');
 const cards=choicesList.slice().sort((a,b)=>b.conversionRate-a.conversionRate);
 function draw(g){
  picker.value=String(g.id);
  const counts=[g.reach,g.engaged,g.convertingCustomers],labels=['Erişilen','Tıklayan','Kiralayan'];
  const svg=sg(528,168,'Kampanya dönüşümü'),cent=80;
  const h=counts.map(n=>Math.max(0,58*n/Math.max(g.reach,1)));
  const x=[38,264,490],pal=['#00775c','#4673be','#9263b4'];
  for(let i=0;i<2;i++){
   const x1=x[i],x2=x[i+1],a=h[i],b=h[i+1],id='pl'+(++serial);
   svg.append(S('defs',{},S('linearGradient',{id},S('stop',{offset:0,'stop-color':pal[i]}),S('stop',{offset:1,'stop-color':pal[i+1]}))));
   svg.append(S('path',{d:`M${x1},${cent-a} C${x1+100},${cent-a} ${x2-100},${cent-b} ${x2},${cent-b} v${2*b} C${x2-100},${cent+b} ${x1+100},${cent+a} ${x1},${cent+a}Z`,fill:'url(#'+id+')',opacity:.75}))
  }
  x.forEach((p,i)=>svg.append(rect(p-3,cent-h[i],6,2*h[i],pal[i],{rx:2}),circ(p,cent,22,'#fff',{stroke:pal[i],'stroke-width':2}),st(p,cent+5,counts[i],{'text-anchor':'middle','font-weight':700,'font-size':16,fill:'#143629'}),st(p,161,labels[i],{'text-anchor':'middle','font-size':15})));
  abc.replaceChildren(picker,svg,infoBlock([['Tıklamadan kiralamaya',pct(ratio(g.convertingCustomers,g.engaged))],['İlişkili komisyon',money(g.attributedCommissionKurus)]]),sub('En fazla '+db.window+' gün önceki son uygun tıklama esas alındı. Bu sayılar kampanyanın ek etkisini kanıtlamaz.'));
  compare.replaceChildren(...cards.map(row=>{
    const n=btn('ln-compare',()=>draw(row),line(b(row.name),b(pct(row.conversionRate))),sub(AD.kampanyaKanal[row.channel]+' · '+row.reach+' kişiden '+row.convertingCustomers+' kişi kiraladı.'));
    n.setAttribute('aria-pressed',String(g.id===row.id));return n
  }))
 }
 root.append(abc,compare);draw(cards[0]);return out
}
function retention(v){
 if(!db.cohort)return null;
 const rows=db.cohort.cohorts,box=div('ln-scroll'),table=E('table','ln-retention');
 const result=sec('İlk kiralamadan sonra geri döndüler mi?','Kohortlar · tüm kayıt dönemi · hücreyi seçerek müşterilere ulaş',tip('Her satır ilk geçerli kiralamasını o ay tamamlayan gruptur. Sonraki aylarda yeniden kiralayan tekil kişilerin payı gösterilir. Çizgi, henüz ölçülemeyen ayı belirtir.'),box);
 table.append(E('thead','',E('tr','',['İlk işlem','Üye',...rows.map((_,i)=>i===0?'İlk ay':'+'+i+' ay')].map(x=>E('th','',x)))));
 const t=E('tbody',''),olcek=BVKart.donusOlcegi(rows.flatMap(r=>r.cells.slice(1).map(x=>x?.rate)));
 for(const r of rows){
  const clients=v.d.people.filter(p=>p.first&&dayKey(p.first)===r.month);
  const label=new Date(r.month+'-01').toLocaleDateString('tr-TR',{month:'long',timeZone:'UTC'});
  const tr=E('tr','',E('th','',label),E('td','',r.size));
  for(let j=0;j<rows.length;j++){
   const cell=r.cells[j],block=E('td','');
   if(cell&&cell.rate!=null){
    const link=btn('ln-heat',()=>{
     const ids=new Set(v.d.rentals.filter(x=>x.valid&&dayKey(x.day)===cell.month).map(x=>x.renter));
     const arr=clients.filter(p=>ids.has(p.id));
     show(v,label+' grubu','p',arr,cell.month+' · '+arr.length+' / '+clients.length+' kişi · '+pct(cell.rate))
    },pct(cell.rate));[link.style.background,link.style.color]=j?olcek.renk(cell.rate):BVKart.DONUS_ILK;
    link.title=cell.month+' · '+cell.customers+' / '+r.size+' kişi';block.append(link)
   }else block.append(txt('—'));
   tr.append(block)
  }
  t.append(tr)
 }
 table.append(t);box.append(table);result.append(BVKart.donusAnahtari(olcek),noteLine('İlk ay herkes kiraladığı için hep %100’dür ve gri gösterilir. Ölçülmeyen aylar çizgiyle gösterilir.'));return result
}
function portfolio(v){
 const groupsByProduct=groups(v.cur.orders,r=>r.items[0]?.[0]).map(x=>({...x,title:db.listings.find(p=>p.id===x.name)?.title,failed:x.rows.filter(r=>['expired','rejected'].includes(r.status)),cat:x.rows[0].items[0][1]}));
 if(!groupsByProduct.length)return blank('Bu tarihlerde talep alan ilan yok.');
 const cats=unique(groupsByProduct.map(x=>x.cat)),legend=div('ln-legend');
 const svg=sg(780,315,'İlan başına talep ve ret / süre aşımı oranı');
 const max=Math.max(...groupsByProduct.map(x=>x.n),5),step=Math.ceil(max/5);
 const X=n=>50+n/(step*5)*687,Y=n=>264-2.32*n;
 for(let i=0;i<=4;i++)svg.append(stroke('M50 '+Y(25*i)+'H742','#dae4df',1,{'stroke-dasharray':'3 4'}),st(40,Y(25*i)+4,'%'+(25*i),{'text-anchor':'end'}));
 for(let i=0;i<=5;i++)svg.append(st(X(i*step),287,i*step,{'text-anchor':'middle'}));
 svg.append(st(50,16,'Ret ve süre aşımı oranı ↑',{'font-weight':600}),st(743,307,'Gelen talep →',{'text-anchor':'end'}));
 const bins=groups(groupsByProduct,g=>g.n+'-'+g.failed.length),details=div('ln-instruction'),colors=inkFor(cats);
 const hint='Aynı konumdaki ilanlar tek noktada toplandı. Büyük nokta daha çok ilan demek.';
 details.textContent=hint;
 let elements=[];
 for(const g of bins){
  const p=g.rows[0],xx=X(p.n),yy=Y(ratio(p.failed.length,p.n)),r=Math.min(16,5+Math.sqrt(g.n-1)*2);
  const caption=g.n===1?ilanNo(p.name)+' · '+p.title:g.n+' ilan';
  const note=caption+' · ilan başına '+p.n+' talep · '+p.failed.length+' ret veya süre aşımı';
  const inks=unique(g.rows.map(x=>x.cat));
  const node=titleFor(circ(xx,yy,r,inks.length===1?colors[cats.indexOf(p.cat)]:'#496a60',{stroke:'#fff','stroke-width':1.5,opacity:.9}),note,()=>panel(caption,()=>div('dk',sub(note),g.rows.map(z=>btn('dk-result',()=>rentals(v,z.title,z.rows),b(ilanNo(z.name)+' · '+z.title),txt(z.n+' talep'),icon('arrow'))))));
  node.onmouseenter=node.onfocus=()=>{details.textContent=note;node.setAttribute('stroke','#112f26')};
  node.onmouseleave=node.onblur=()=>{details.textContent=hint;node.setAttribute('stroke','#fff')};
  svg.append(node);elements.push({node,inks})
 }
 const best=groupsByProduct.sort((a,b)=>b.failed.length-a.failed.length)[0];
 if(best.failed.length){
 const x=X(best.n),y=Y(ratio(best.failed.length,best.n)),side=x>370?-1:1;
 svg.append(st(x+side*14,y-8,ilanNo(best.name)+' · '+best.failed.length+' / '+best.n,{'text-anchor':side<0?'end':'start',fill:'#12332c','font-weight':650,'pointer-events':'none'}))
 }
 cats.forEach((x,i)=>{
  let n=btn('ln-key',()=>routeView(v,{category:x},'firsatlar'),dotColor(colors[i]),pretty(x));n.onmouseenter=n.onfocus=()=>elements.forEach(g=>g.node.setAttribute('opacity',g.inks.includes(x)?1:.12));n.onmouseleave=n.onblur=()=>elements.forEach(g=>g.node.setAttribute('opacity',.9));legend.append(n)
 });
 const canvas=div('ln-scroll ln-bubbles',svg);
 return sec('Hangi ilanlar talebi karşılayamıyor?',groupsByProduct.length+' ilan · sağ üstte hem talep hem olumsuz sonuç oranı yüksek',buttonIcon('download','Nokta grafiğini kaydet',()=>chartDownload(svg,'ilanlar',v,'İlan bazında ret ve süre aşımı',cats.map((x,i)=>[pretty(x),colors[i]]).concat([['Farklı kategoriler','#496a60']]))),canvas,legend,details)
}
function compactStats(v){
 const {cur:c,prev:p}=v;
 return div('ln-stats',...['n','net','fee','orders'].map((k,i)=>{
  const now=totalFor(c,k),old=p?totalFor(p,k):null;
  const diff=old>0?(now/old-1)*100:null;
  const box=btn('ln-stat',()=>{setting.metric=k;keep();render(false)},
   line(duo(icon2(['kiralamalar','analitik','finans','gorevler'][i]),txt(allMetrics[k])),k===setting.metric?txt('','ln-selected'):null),
   b(asMetric(k,now)),duo(diff!=null?tag((diff>0?'↗ ':diff<0?'↘ ':'')+pct(Math.abs(diff)),diff>0?'ok':diff<0?'bad':''):null,smallLabel(old!=null?'Önceki '+(i===1||i===2?fmtMoney(old):sayi(old)):'Geçmiş yok')));
  box.title='Grafikte göster · '+allMetrics[k];box.setAttribute('aria-pressed',String(setting.metric===k));
  return box
 }))
}
function toolbar(v,base='genel'){
 const q=v.q,go=opts=>routeView(v,opts,base);
 const f=Object.fromEntries(['category','channel','status','kind','city'].filter(x=>q[x]).map(x=>[x,q[x]]));
 const tags=Object.entries(f).map(([k,n])=>btn('ln-active',()=>go({[k]:null}),AD.kanal[n]||AD.musteriRol[n]||statusName(n),icon('kapat')));
 const reset=()=>{const params={start:donemBasi(),end:db.today};panelKapat();D.git(adres(base,params))};
 const example=v.start!==donemBasi()||v.end!==db.today||tags.length;
 const periods=[['7','7 gün'],['30','30 gün'],['month','Bu ay'],['half','6 ay']];
 const t=duo(...periods.map(([x,title])=>{
  const d=range(v.d.scope.end,x);
  const n=btn('ln-period',()=>go(d),title);
  n.setAttribute('aria-pressed',String(v.start===d.start&&v.end===d.end));return n
 }));t.className='ln-periods';
 return div('ln-filter',div('ln-topline',duo(btn('ln-outline',()=>pickDates(v,go),icon('takvim'),datePair(v.start,v.end),icon('sirala')),t),flexEnd(
    btn('ln-outline',()=>filters(v,go),icon('filter'),'Filtreler'),base==='genel'?btn('ln-solid',()=>editor(v),icon2('sliders'),'Özelleştir'):btn('ln-solid',()=>reports(v,'genel'),icon('download'),'Rapor al'))),
  (example||tags.length)?duo(tags,btn('ln-inline',reset,icon2('undo'),'Tüm seçimi sıfırla')):null)
}
/* Bugünün durumu: tarih seçiminden bağımsız, filtrelere uyar. İlk üçü sıfırdan büyükse öne çıkar. */
function bugun(v){
 const enEski=v.overdue.map(r=>r.end).sort()[0];
 const isler_=[
  ['Geciken iade',v.overdue,'r',enEski?'En eskisi '+gun(enEski,true):'Geciken yok',true],
  ['Açık itiraz',v.disputes,'r',v.disputes.length?'Karar bekliyor':'İtiraz yok',true],
  ['Süresi aşan destek',v.past,'t',sayi(v.live.length)+' açık talep',true],
  ['Onay bekleyen talep',v.waiting,'r','Eşya sahibi yanıtlayacak'],
  ['Bugünkü teslim',v.pickups,'r','Kiralama başlıyor'],
  ['Bugünkü iade',v.returns,'r','Kiralama bitiyor']];
 return E('section','sm-bugun',div('ln-sectionhead',E('h2','','Bugün ilgilenilecekler'),btn('ln-inline',()=>D.git('#/gorevler'),'Günlük işler',icon('arrow'))),
  div('sm-isler',isler_.map(([ad,rows,tur,not,acil])=>btn('sm-is'+(!rows.length?' sm-is--yok':acil?' sm-is--acil':''),tur==='t'&&!rows.length?()=>tickets(v,'Açık destek',v.live):()=>show(v,ad,tur,rows),txt(ad),b(sayi(rows.length)),txt(not)))))
}
function stream(v){
 const c=v.cur,p=v.prev;
 const cases=c.resolved,late=cases.filter(x=>x.met===false),miss=groups(late,t=>category(t.category))[0],pattern=caseFile(v);
 const change=p&&(c.net-p.net);
 const list=[];
 if(p&&change!==0){
  const diffs=unique([...c.categories,...p.categories].map(g=>g.name)).map(name=>{
   const a=c.categories.find(x=>x.name===name),b=p.categories.find(x=>x.name===name);
   return {name,diff:(a?.net||0)-(b?.net||0),a,b}
  }).sort((a,b)=>b.diff-a.diff);
  const best=c.net>=p.net?diffs[0]:diffs.at(-1);
  if(best)list.push(['analitik',best.name+' · '+(best.diff>0?'+':'')+money(best.diff),`Net hacimde ${best.diff>0?'en büyük artış':'en büyük düşüş'}. Önceki ${money(best.b?.net||0)}, seçili dönem ${money(best.a?.net||0)}.`,()=>routeView(v,{category:best.name}),'Kategoriyi seç'])
 }
 if(miss)list.push(['hizmet',miss.name+' · '+miss.n+' gecikme',`Çözüm süresi hedefini aşan ${late.length} kaydın ${miss.n} tanesi bu grupta. Önce bunları incele.`,()=>tickets(v,miss.name,miss.rows),'Talepleri aç']);
 if(pattern.lead.bad.length){
  const l=pattern.lead,k=pattern.cat,kalan=k.n-l.n;
  list.push(['ilanlar',(pattern.item?.title||'İlan')+' · '+ilanNo(l.name),`${l.n} talebin ${l.bad.length} tanesi ret veya süre aşımı (${pct(ratio(l.bad.length,l.n))}).`+(kalan>0?` ${k.name} kategorisindeki diğer ilanlarda bu oran ${pct(ratio(k.bad.length-l.bad.length,kalan))}.`:'')+' Takvimini ve yanıt süresini kontrol et.',()=>assign(pattern),'Görev ata'])
 }
 if(!list.length)return empty('Bu seçimde öne çıkan bir değişim yok.');
 return div('ln-notes',list.map(([ic,h,n,fn,label])=>btn('ln-evidence',fn,icon(ic),div('',b(h),sub(n)),duo(txt(label),icon('arrow')))))
}
function cabinet(v,full){
 const o=caseFile(v);
 if(full){
  const shortlist=div('ln-table');
  const head=div('ln-tablerow ln-thead',...['Kategori','Gelen','Ret','Süre aşımı','Olumsuz payı',''].map(x=>txt(x)));
  shortlist.append(head);
  for(const g of o.lanes){
   const rejected=g.rows.filter(r=>r.status==='rejected').length;
   const row=btn('ln-tablerow',()=>routeView(v,{category:g.name},'firsatlar'),b(g.name),txt(g.n),txt(rejected),txt(g.bad.length-rejected),tag(pct(ratio(g.bad.length,g.n)),g.bad.length/g.n>.2?'amber':''),icon('arrow'));
   shortlist.append(row)
  }
  return wrap(toolbar(v,'firsatlar'),flowChart(v),sec('Kategori karşılaştırması','Bir kategori seçerek bağlı ilanları ve işlemleri incele.',null,o.lanes.length?shortlist:blank('Bu aralıkta talep yok.')),div('ln-two',portfolio(v),comparisonSignal(v)||arcChart(v)),o.cat.n>0&&forecast(o),o.cat.n>0&&btn('ln-outline',()=>requestDetail(o),'Sonraki kiralamaları incele',icon('arrow')))
 }
 const ornekler=v.cur.done.filter(r=>ornek(r.id)).length;
 return wrap(toolbar(v),compactStats(v),v.genel,
  div('ln-band',smallLabel([v.prev?'Karşılaştırma · '+datePair(v.prev.a,v.prev.b)+'.':'Önceki eşit dönem için yeterli geçmiş yok.',ornekler>0&&`Rakamlara örnek veri dahil: tamamlanan ${sayi(v.cur.done.length)} kiralamanın ${sayi(ornekler)} tanesi örnek.`].filter(Boolean).join(' ')),btn('ln-inline',()=>savedViews(v),icon2('bookmark'),'Kayıtlı grafikler')),
  bugun(v),div('ln-two',river(v),arcChart(v)),
  sec('Neye müdahale edelim?','Seçili işlemlere dayalı takip önerileri',null,stream(v)),
  champions(v,5),customerBoard(v,link(overviewUrl('musteriler'),'Müşteri analizi',icon('arrow')),true),
  pair(categoryRace(v,5),revenue(v)),
  line(smallLabel('Bugünün işleri '+gun(db.today)+' itibarıyla.'),btn('ln-outline',()=>reports(v,'genel'),'Excel / PDF',icon('download'))))
}
function modifiedViews(m,v){
 const c=views[m](v);
 if(m==='hizmet')return [c[0],serviceDots(v),c[2],c[1]];
 if(m==='pazarlama')return [campaignLanes(v),pair(scenario(v.cur),c[1])];
 if(m==='analitik')return [div('ln-two',river(v),categoryRace(v,5)),c[0],retention(v),c[3],revenue(v)];
 if(m==='kiralamalar')return [c[0],flowChart(v),portfolio(v),c[2],...c.slice(4)];
 if(m==='musteriler')return [c[0],c[2],c[3],c[1],c[4]];
 return c
}
function hintsPanel(){
 panel('Pano rehberi',()=>div('dk',E('h3','',gun(db.today)),sub('Bütün kayıtlar tek listede. Müşteri, not, talep ve görev değişiklikleri kaydedilir, ekibin tamamı görür. Örnek işletme verisinden gelen kiralama ve talepler sunucuda değiştirilemez; onlardaki değişiklik yalnız bu tarayıcıda durur.'),
 div('dk-evidence',b('Bir zaman aralığı seç'),txt('Üstteki göstergeler grafiğin ölçüsünü değiştirir. Grafiğin üzerinde sürükleyerek günleri seç, tek tıklamayla işlemleri gör. Tarih seçicisiyle de aynı işlemi yapabilirsin.')),
 div('dk-evidence',b('Kendi grafiğini kaydet'),txt('Özelleştir ile göstergeyi, renkleri, kanal veya kategori ayrımını ve grafik tipini değiştir. Bir ad verip uygula. Kayıtlı grafikler altında tekrar açabilirsin.')),
 div('dk-evidence',b('Talebin sonucunu izle'),txt('Akışta bir şeride dokun ve süresi dolan talepleri aç. Talep analizinde takvimi kontrol edecek kişiye görev ata.')),
 db.scope&&D.oturum.sources.synthetic&&btn('ln-outline',()=>panel('Bu tarayıcıdaki değişiklikleri sil',()=>div('dk',sub('Yalnız bu tarayıcıda duran, örnek kiralama ve taleplere yazdığın notlar silinir. Görevler, müşteri notları ve sitedeki kayıtlar kalır.'),btn('ln-solid',()=>{local=fresh();save('Bu tarayıcıdaki değişiklikler silindi.');panelKapat()},'Sil'))),'Bu tarayıcıdaki değişiklikleri sil')))
}
function quickTasks(){
 panel('İş takibi',()=>{
  const t=isler.filter(x=>!x.done);
  return div('dk',sub(gun(db.today)+' · '+t.length+' açık görev'),!t.length&&blank('Bekleyen görevin yok.'),...t.map(x=>x.ids.length?taskCard(x):btn('dk-result',()=>isDurumu(x),b(x.title),txt('Tamamla'),icon('arrow'))),btn('ln-solid',()=>D.git('#/gorevler'),'Tüm işleri gör',icon('arrow')))
 })
}


/* Bildirim zili (crm-bildirim.js): olayın kaydı panoda, panoda olmayan bölümler yönetici çalışma alanında açılır */
let zil=null;
const ZIL_AC={
 customer:h=>openPerson(h.id),listing:h=>ilanIncele(h.id),rental:h=>kiralamaAc({id:h.id,ref:'#'+h.id}),ticket:h=>destekAc('talep',h.id,h.ref),message:h=>destekAc('mesaj',h.id,h.ref),
 work:()=>quickTasks(),report:()=>{location.href='/crm/operasyon#/hizmet/sikayetler'},dispute:()=>{location.href='/crm/operasyon#/hizmet/uyusmazliklar'},segments:()=>{location.href='/crm/pazarlama#/segmentler'},campaign:h=>{location.href='/crm/pazarlama#/pazarlama/kampanya/'+h.id}
};
addEventListener('bvcrm:ac',e=>ZIL_AC[e.detail.kind]?.(e.detail)); // sohbet balonu (crm-bot.js) kaydı bu ekranda açtırır
const wrap=(...c)=>div('dk dk-page',c);
const action=(name,fn)=>btn('dk-btn primary',fn,icon('arti'),name);
const head=(title,about,act)=>div('dk-intro',div('',E('h2','dk-title',title),sub(about)),act);
function createCustomer(){
 panel('Müşteri ekle',()=>{
 const name=el('input',{maxlength:60,'aria-label':'Ad',autocomplete:'off'}),city=el('input',{maxlength:60,placeholder:'İsteğe bağlı','aria-label':'Şehir'}),mail=el('input',{type:'email',maxlength:300,placeholder:'İsteğe bağlı','aria-label':'E-posta',autocomplete:'off'}),type=selectBox('Rol',Object.values(AD.musteriRol)),error=div('dk-error');
 const ekle=btn('dk-btn primary',async()=>{
  error.textContent='';if(name.value.trim().length<2){error.textContent='Müşteri için en az 2 harfli bir ad gir.';name.focus();return}
  ekle.disabled=true;
  const y=await islem(()=>BV.post('/api/crm/customers',{displayName:name.value.trim(),city:city.value.trim()||null,email:mail.value.trim()||null,kind:Object.keys(AD.musteriRol).find(k=>AD.musteriRol[k]===type.value)}),'Müşteri eklendi.',error);
  ekle.disabled=false;if(!y)return;
  panelKapat();await tazele();openPerson(y.customer?.id??y.id)
 },'Müşteriyi ekle');
 return div('dk',sub('Kayıt CRM’e eklenir ve ekibin tamamı görür. Müşteriye ileti gitmez.'),div('dk-form',E('label','','Müşteri adı',name),E('label','','Şehir',city),E('label','','E-posta',mail),type.label,error,ekle))
 })
}
let kampanyalar=null; // { campaigns, segments, canEdit }
const KAMPANYA_KANAL={email:'E-posta',in_app:'Uygulama içi',sms:'SMS'},KAMPANYA_DURUM={draft:'Taslak',active:'Aktif',paused:'Duraklatıldı',completed:'Tamamlandı'};
function plan(old){
 if(!kampanyalar?.canEdit){D.git('#/pazarlama?view=plan');return} // kayıt yetkisi ve hedef kitleler o sayfada yüklenir
 panel(old?'Kampanyayı düzenle':'Kampanya tasarla',()=>{
  const deger={name:old?.name,a:old?.start,z:old?.end,amount:old?old.budgetKurus/100:null};
  const field=(s,k,type='text')=>{const a=el('input',{type,value:deger[k]??'',min:type==='number'?0:null,maxlength:80,required:true});a.lab=E('label','',s,a);return a};
  const bul=(o,ad)=>Object.keys(o).find(k=>o[k]===ad),kitle=Object.fromEntries(kampanyalar.segments.map(x=>[x.code,x.label]));
  const name=field('Ad','name'),target=selectBox('Hedef kitle',Object.values(kitle),old&&kitle[old.segment]),channel=selectBox('Kanal',Object.values(KAMPANYA_KANAL),old&&KAMPANYA_KANAL[old.channel]),a=field('Başlangıç','a','date'),z=field('Bitiş','z','date'),amount=field('Bütçe (TL)','amount','number');
  const err=div('dk-error'),gonder=el('button',{type:'submit',class:'dk-btn primary'},'Kampanyayı kaydet'),form=el('form',{class:'dk-form',onsubmit:async e=>{
    e.preventDefault();err.textContent='';if(!name.value.trim()||a.value>z.value){err.textContent='Adı ve tarih aralığını kontrol et.';return}
    const g={name:name.value.trim(),segment:bul(kitle,target.value),channel:bul(KAMPANYA_KANAL,channel.value),start:a.value,end:z.value,budgetKurus:Math.round(+amount.value*100)};
    gonder.disabled=true;const y=await islem(()=>old?BV.patch('/api/admin/campaigns/'+old.id,g):BV.post('/api/admin/campaigns',g),'Kampanya kaydedildi. Gönderim yapılmadı.',err);gonder.disabled=false;
    if(y){kampanyalar=null;panelKapat();render(false)}
  }},name.lab,target.label,channel.label,div('dk-grid',a.lab,z.lab),amount.lab,err,gonder);
  return div('dk',form,sub('Kampanya kaydı ileti göndermez, harcama yapmaz.'))
 })
}
async function planner(){
 kampanyalar??=await BV.get('/api/admin/campaigns');
 const {campaigns:liste,canEdit}=kampanyalar,sonuc=db.campaigns.length?campaignScreen(model(db,{}))[0]:null;
 const kuponlu=liste.filter(x=>x.offer&&x.status!=='archived'),plan1=liste.filter(x=>!x.offer),merkez=y=>'/crm/yonetici#/pazarlama'+y;
 const satir=x=>[div('',b(x.name),sub((x.offer&&x.rfmSegmentLabel||x.segmentLabel)+' · '+x.channelLabel+' · '+aralik(x.start,x.end))),txt(money(x.budgetKurus)+' · '+x.statusLabel)];
 return wrap(tabs('pazarlama'),head('Kampanyalar','Kayıt ve hazırlık alanı · gönderim yapılmaz',canEdit&&action('Yeni kampanya',()=>plan())),tile('Kuponlu kampanyalar','Onay, bütçe ve sonuçlar kampanya merkezinde',kuponlu.length?kuponlu.map(x=>el('a',{class:'dk-result',href:merkez('/kampanya/'+x.id)},...satir(x),icon('arrow'))):empty('Kuponlu kampanya yok.'),el('a',{class:'dk-btn primary',href:merkez('')},'Kampanya merkezini aç')),tile('İleti planları',canEdit?'Tıklayarak düzenle':'Kampanya eklemek ve değiştirmek pazarlama rolü ister',plan1.length?plan1.map(x=>canEdit&&!x.archivedAt?btn('dk-result',()=>plan(x),satir(x),icon('arrow')):div('dk-result',satir(x))):empty('Henüz kampanya kaydı yok.')),sonuc)
}
function analysisPage(tab){
 const v=model(db,{});
 const pills=div('dk-queue',...Object.entries({rfm:'Müşteri grupları',kohort:'Geri dönenler',pasif:'Geri kazanım'}).map(([k,t])=>link('#/analitik/'+k,t)));
 if(tab==='kohort')return wrap(tabs('analitik'),pills,retention(v));
 const g=groups(db.people.filter(x=>tab!=='pasif'||['cant_lose','at_risk','hibernating'].includes(x.segment)),x=>db.segments.find(y=>y.code===x.segment)?.label||'Henüz kiralamadı');
 return wrap(tabs('analitik'),pills,tile(tab==='pasif'?'Kimleri geri kazanabiliriz?':'Müşterilerimiz hangi gruplarda?','Son kiralama tarihi ve sıklığına göre gruplar. Harcama tutarı profilde gösterilir. Bu sınıflandırma kesin bir kayıp tahmini değildir.',bars(g,x=>show(v,x.name,'p',x.rows))))
}
function queue(v){
 const input=el('input',{placeholder:'Örn. Geciken iade için sahibi ara',maxlength:200,'aria-label':'Görev adı'}),tasks=div('dk-form');
 const draw=()=>tasks.replaceChildren(...isler.map(t=>t.ids.length?taskCard(t):btn('dk-result',()=>isDurumu(t),b(t.title),tag(t.done?'Tamamlandı':'Bekliyor',t.done?'ok':'amber'),icon('gorevler'))));
 draw();
 return wrap(head('Bugünkü işler',gun(db.today)),tile('Ortak görevler','Ekibin tamamı görür. Durumu değiştirmek için görevi seç.',[el('form',{class:'dk-search',onsubmit:async e=>{e.preventDefault();const m=input.value.trim();if(m.length<2)return;const y=await islem(()=>BV.post('/api/crm/work',{source:'all',title:m}),'Görev eklendi.');if(y){input.value='';isler=y.items;draw()}}},input,el('button',{class:'dk-btn primary'},'Ekle')),tasks]),...daily(v),pair(tile('Destek kuyruğu','Bir kayıt seçip sorumlu atayabilirsin.',list(v,'t',v.live)),tile('Onay bekleyen talepler','Eşya sahiplerinden yanıt bekleniyor.',list(v,'r',v.waiting))))
}

/* Kiralamalar bölümü: kayıtlar her açılışta ve yenilemede sunucudan gelir; arama, süzgeç ve sayfa sunucuda çalışır. */
/* Liste ekranlarının ortak süzgeci: tarih, kategori ve kanal kartlara, grafiklere ve listeye birlikte uygulanır. Bölüm başına saklanır. */
const listeSuz={};
const suzAl=m=>listeSuz[m]||(listeSuz[m]={start:'',end:'',category:'',channel:''});
function suzCubugu(m,etiket,kategoriler,kanal){
 const s=suzAl(m),uygula=o=>{Object.assign(s,o);for(const x of [kiraSec,musteriSec,destekSec,esyaSec])x.page=1;document.activeElement?.blur();render(false)};
 const kod=BVKart.donemKodu(s.start,s.end);
 const sec=(ad,deger,secenek,run)=>{const x=el('select',{'aria-label':ad},...secenek.map(([k,a])=>el('option',{value:k},a)));x.value=deger;x.onchange=()=>run(x.value);return E('label','suz-alan',txt(ad),x)};
 const tarih=(ad,k,ek)=>{const x=el('input',{type:'date',value:s[k],...ek});x.onchange=()=>{if(!x.validity.badInput)uygula({[k]:x.value})};return E('label','suz-alan',txt(ad),x)};
 return div('suz-cubuk',sec(etiket,kod,[...BVKart.DONEMLER,...(kod==='ozel'?[['ozel','Özel aralık']]:[])],k=>k!=='ozel'&&uygula(BVKart.donemAraligi(k))),tarih('İlk gün','start',{max:s.end||null}),tarih('Son gün','end',{min:s.start||null}),
  kategoriler&&sec('Kategori',s.category,[['','Tüm kategoriler'],...kategoriler.map(k=>[k,k])],k=>uygula({category:k})),
  kanal&&sec('Kanal',s.channel,[['','Tüm kanallar'],...Object.entries(AD.kanal)],k=>uygula({channel:k})),
  (s.start||s.end||s.category||s.channel)&&btn('dk-btn',()=>uygula({start:'',end:'',category:'',channel:''}),'Süzgeci temizle'))
}
const kiraSec={stage:'',q:'',page:1,source:'all'};
function kiraListesi(){
 const kutu=div('dk-results'),bar=div('dk-nav');
 const ara=el('input',{type:'search',placeholder:'Kiralama no, ürün, ad veya e-posta','aria-label':'Kiralamalarda ara',maxlength:100,value:kiraSec.q});
 const sec=el('select',{'aria-label':'Kiralama durumu'},el('option',{value:''},'Tüm durumlar'),...Object.entries(ASAMA).map(([k,a])=>el('option',{value:k},a)));sec.value=kiraSec.stage;
 const kap=el('select',{'aria-label':'Kayıt kapsamı'},el('option',{value:'all'},'Tüm kayıtlar'),el('option',{value:'web'},'Siteden gelenler'));kap.value=kiraSec.source;
 kap.onchange=()=>{kiraSec.source=kap.value;kiraSec.page=1;render(false)}; // kartlar da aynı kapsamı sayar
 let no=0,bekle;
 const satir=r=>{
  const bilgi=(ad,...x)=>div('dk-kira-alan',txt(ad,'dk-caption'),...x);
  return btn('dk-kira',()=>kiralamaAc({id:r.id,ref:r.reference}),kiraGorsel(r),
   div('dk-kira-urun',b(r.title),sub(r.reference)),
   bilgi('Kiralayan',b(kisiAdi(r.renter)||'—'),r.renter?.email&&sub(r.renter.email)),
   bilgi('Ürün sahibi',b(kisiAdi(r.owner)||'—')),
   bilgi('Kiralama tarihleri',b(aralik(r.start,r.end))),
   bilgi('Toplam ücret',b(money(r.totalKurus))),
   bilgi('Oluşturulma',b(an(r.createdAt))),
   div('dk-kira-durum',tag(r.stageLabel,asamaRengi(r.stage))))
 };
 async function getir(){
  const n=++no,p=new URLSearchParams({source:kiraSec.source,sort:'created',dir:'desc',page:kiraSec.page});if(kiraSec.stage)p.set('stage',kiraSec.stage);if(kiraSec.q)p.set('q',kiraSec.q);
  const s=suzAl('kiralamalar');for(const [k,x] of Object.entries(dolu({from:s.start,to:s.end,category:s.category,channel:s.channel})))p.set(k,x);
  try{
   const v=await BV.get('/api/crm/rentals?'+p);if(n!==no)return;
   if(v.page>v.pageCount){kiraSec.page=v.pageCount;return getir()}
   kutu.replaceChildren(...v.rentals.map(satir));if(!v.rentals.length)kutu.append(empty('Bu seçimde kiralama yok.'));
   const ilk=(v.page-1)*v.pageSize;
   bar.replaceChildren(sub(v.total?`${ilk+1}–${ilk+v.rentals.length} / ${sayi(v.total)} kiralama`:'0 kiralama'));
   if(v.page>1)bar.append(btn('dk-btn',()=>{kiraSec.page--;getir()},'Geri'));
   if(v.page<v.pageCount)bar.append(btn('dk-btn',()=>{kiraSec.page++;getir()},'İleri'));
  }catch(e){if(n===no)kutu.replaceChildren(empty(hataMetni(e)))}
 }
 ara.oninput=()=>{clearTimeout(bekle);bekle=setTimeout(()=>{kiraSec.q=ara.value.trim();kiraSec.page=1;getir()},250)};
 sec.onchange=()=>{kiraSec.stage=sec.value;kiraSec.page=1;getir()};
 return getir().then(()=>tile('Tüm kiralamalar','Siteden gelen talepler buraya kendiliğinden düşer. Ayrıntı ve durum değişikliği için bir satır seç.',div('dk',div('dk-search',icon('search'),ara),bar,kutu),div('dk-kira-suz',kap,sec)))
}

/* Destek bölümü: siteden gelen talepler ve iletişim formu mesajları sunucudan gelir (GET /api/crm/support/inbox). */
/* ---------- Müşteriler: siteye kaydolan herkes, sunucudaki müşteri kaydıyla ---------- */
const musteriTuru=k=>({renter:'Kiracı',owner:'Eşya Sahibi',both:'Her İkisi'})[k]||'Henüz belli değil';
const yontemAdi=m=>m.signupLabel||(m.source==='crm'?'CRM’de eklendi':'Bilinmiyor');
const trGun=t=>gun(new Date(t).toLocaleDateString('sv-SE',{timeZone:'Europe/Istanbul'})); // UTC an → Türkiye günü
const musteriSec={scope:'',kind:'',signup:'',account:'',q:'',page:1};
function musteriListesi(){
 const kutu=div('dk-results'),bar=div('dk-nav'),govde=div('dk');let no=0,bekle;
 const ara=el('input',{type:'search',placeholder:'Müşteri ID, ad veya e-posta','aria-label':'Müşterilerde ara',maxlength:100,value:musteriSec.q});
 const secici=(ad,alan,secenek)=>{const s=el('select',{'aria-label':ad},...secenek.map(([k,a])=>el('option',{value:k},a)));s.value=musteriSec[alan];s.onchange=()=>{musteriSec[alan]=s.value;bastan()};return s};
 const satir=m=>{
  const bilgi=(ad,...x)=>div('dk-kira-alan',txt(ad,'dk-caption'),...x);
  return btn('dk-kira dk-musteri',()=>customer(m.id),
   div('dk-kira-urun dk-yuzlu',yuz(m.name,m.avatar),div('',b(m.name),sub(m.code))),
   bilgi('E-posta',b(m.email||'Kayıtlı değil'),sub('Telefon: '+(m.phone||'yok'))),
   bilgi('Kayıt',b(trGun(m.createdAt)),sub('Yöntem: '+yontemAdi(m))),
   bilgi('Tür',b(musteriTuru(m.kind))),
   bilgi('Kiralama',b(sayi(m.rentalTotal)),sub('Harcama: '+money(m.netSpendKurus))),
   bilgi('Son işlem',b(m.lastActivityAt?trGun(m.lastActivityAt):'Henüz yok')),
   div('dk-kira-durum',tag(m.accountLabel,m.accountState==='active'?'ok':'amber'),m.accountNote&&sub(m.accountNote)))
 };
 async function getir(){
  const n=++no,p=new URLSearchParams({page:musteriSec.page});
  if(musteriSec.scope==='site')p.set('hasAccount','yes');else if(musteriSec.scope==='crm'){p.set('source','crm');p.set('hasAccount','no')}else if(musteriSec.scope==='ornek')p.set('source','synthetic');
  for(const k of ['kind','signup','account','q'])if(musteriSec[k])p.set(k,musteriSec[k]);
  const s=suzAl('musteriler');if(s.start)p.set('createdFrom',s.start);if(s.end)p.set('createdTo',s.end);
  try{
   const y=await BV.get('/api/crm/customers?'+p);if(n!==no)return;
   if(y.page>y.pageCount){musteriSec.page=y.pageCount;return getir()}
   kutu.replaceChildren(...y.customers.map(satir));if(!y.customers.length)kutu.append(empty('Bu seçimde müşteri yok.'));
   const ilk=(y.page-1)*y.pageSize;
   bar.replaceChildren(sub(y.total?`${ilk+1}–${ilk+y.customers.length} / ${sayi(y.total)} müşteri`+(y.archivedHidden?` · ${sayi(y.archivedHidden)} arşivde`:''):'0 müşteri'));
   if(y.page>1)bar.append(btn('dk-btn',()=>{musteriSec.page--;getir()},'Geri'));
   if(y.page<y.pageCount)bar.append(btn('dk-btn',()=>{musteriSec.page++;getir()},'İleri'));
  }catch(e){if(n===no)kutu.replaceChildren(empty(hataMetni(e)))}
  if(n===no&&!govde.contains(kutu))govde.replaceChildren(div('dk-search',icon('search'),ara),div('dk-kira-suz',tur,yontem,durumu),bar,kutu)
 }
 const bastan=()=>{musteriSec.page=1;getir()};
 const kap=secici('Kayıt kapsamı','scope',[['','Tüm kayıtlar'],['site','Siteye kaydolanlar'],['crm','CRM’de eklenenler'],['ornek','Örnek kayıtlar']]),
  tur=secici('Müşteri türü','kind',[['','Tüm türler'],['renter','Kiracı'],['owner','Eşya Sahibi'],['both','Her İkisi'],['unknown','Henüz belli değil']]),
  yontem=secici('Kayıt yöntemi','signup',[['','Tüm kayıt yöntemleri'],['google','Google'],['email','E-posta']]),
  durumu=secici('Hesap durumu','account',[['','Tüm hesaplar'],['active','Aktif'],['passive','Pasif']]);
 kap.onchange=()=>{musteriSec.scope=kap.value;musteriSec.page=1;render(false)}; // kartlar da aynı kapsamı sayar
 ara.oninput=()=>{clearTimeout(bekle);bekle=setTimeout(()=>{musteriSec.q=ara.value.trim();bastan()},250)};
 return getir().then(()=>tile('Müşteri kayıtları','Siteye kaydolanlar buraya kendiliğinden eklenir. Ayrıntı için bir satır seç.',govde,div('dk-kira-suz',kap)))
}
const destekSec={stage:'',q:'',page:1,scope:'all'};
const DESTEK_ASAMA={new:'Yeni',reviewing:'İnceleniyor',awaiting_reply:'Yanıt Bekliyor',waiting_user:'Kullanıcıdan Bilgi Bekleniyor',resolved:'Çözüldü',closed:'Kapatıldı'};
const destekRengi=s=>s==='resolved'||s==='closed'?'ok':s==='new'||s==='awaiting_reply'?'bad':'amber';
function destekListesi(v){
 const kutu=div('dk-results'),bar=div('dk-nav'),ozet=div('dk-kira-suz');
 const ara=el('input',{type:'search',placeholder:'Talep no, ad, e-posta veya konu','aria-label':'Destek taleplerinde ara',maxlength:100,value:destekSec.q});
 const sec=el('select',{'aria-label':'Talep durumu'},el('option',{value:''},'Tüm durumlar'),el('option',{value:'open'},'Açık olanlar'),...Object.entries(DESTEK_ASAMA).map(([k,a])=>el('option',{value:k},a)));sec.value=destekSec.stage;
 const kap=el('select',{'aria-label':'Kayıt kapsamı'},...[['all','Tüm kayıtlar'],['web','Siteden gelenler'],['talep','Hesaplı kullanıcılar'],['mesaj','İletişim formu'],['ornek','Örnek kayıtlar']].map(([k,a])=>el('option',{value:k},a)));kap.value=destekSec.scope;
 const govde=div('dk');
 let no=0,bekle;
 const satir=r=>{
  const bilgi=(ad,...x)=>div('dk-kira-alan',txt(ad,'dk-caption'),...x);
  return btn('dk-kira dk-talep',()=>r.kind==='ornek'?sentetikTalep(r.id):destekAc(r.kind,r.id,r.number),
   div('dk-kira-urun',b(r.subject),sub(r.number)),
   bilgi('Kullanıcı',b(r.name),r.email&&sub(r.email)),
   bilgi('Kategori',b(category(r.category))),
   bilgi('Oluşturulma',b(an(r.createdAt))),
   bilgi('Öncelik',b(AD.oncelik[r.priority])),
   div('dk-kira-durum',tag(r.stageLabel,destekRengi(r.stage))))
 };
 async function getir(){
  const n=++no,p=new URLSearchParams({page:destekSec.page});const s=suzAl('hizmet');if(s.start)p.set('from',s.start);if(s.end)p.set('to',s.end);if(destekSec.scope==='all')p.set('all','1');else if(destekSec.scope!=='web')p.set('kind',destekSec.scope);if(destekSec.stage)p.set('stage',destekSec.stage);if(destekSec.q)p.set('q',destekSec.q);
  try{
   const y=await BV.get('/api/crm/support/inbox?'+p);if(n!==no)return;
   if(y.page>y.pageCount){destekSec.page=y.pageCount;return getir()}
   kutu.replaceChildren(...y.items.map(satir));if(!y.items.length)kutu.append(empty('Bu seçimde destek kaydı yok.'));
   ozet.replaceChildren(...[['new','yeni'],['awaiting_reply','yanıt bekliyor']].filter(([k])=>y.counts[k]).map(([k,a])=>tag(y.counts[k]+' '+a,destekRengi(k))));
   const ilk=(y.page-1)*20;
   bar.replaceChildren(sub(y.total?`${ilk+1}–${ilk+y.items.length} / ${sayi(y.total)} kayıt`:'0 kayıt'));
   if(y.page>1)bar.append(btn('dk-btn',()=>{destekSec.page--;getir()},'Geri'));
   if(y.page<y.pageCount)bar.append(btn('dk-btn',()=>{destekSec.page++;getir()},'İleri'));
  }catch(e){if(n===no)kutu.replaceChildren(empty(e.status===404?'Destek kutusu için veritabanı güncellemesi gerekiyor: npm run db:migrate':hataMetni(e)))}
  if(n===no&&!govde.contains(kutu))govde.replaceChildren(div('dk-search',icon('search'),ara),ozet,bar,kutu)
 }
 const bastan=()=>{destekSec.page=1;getir()};
 ara.oninput=()=>{clearTimeout(bekle);bekle=setTimeout(()=>{destekSec.q=ara.value.trim();bastan()},250)};
 sec.onchange=()=>{destekSec.stage=sec.value;bastan()};
 kap.onchange=()=>{destekSec.scope=kap.value;destekSec.page=1;render(false)}; // kartlar da aynı kapsamı sayar
 return getir().then(()=>tile('Destek talepleri','Sitedeki destek ve iletişim formundan gelenler buraya kendiliğinden düşer. Yanıtlamak için bir satır seç.',govde,div('dk-kira-suz',kap,sec)))
}
const POSTA_DURUM={pending:'E-posta bildirimi sırada',sending:'E-posta gönderiliyor',sent:'E-posta bildirimi gönderildi',failed:'E-posta bildirimi gönderilemedi',dev_outbox:'E-posta yerel deneme kutusuna yazıldı'};
const POSTA_NEDEN={OPTED_OUT:'kullanıcı e-posta bildirimini kapatmış',UNVERIFIED:'kullanıcının e-postası doğrulanmamış',INACTIVE:'hesap etkin değil',RESERVED:'deneme adresi'};
const postaMetni=p=>!p?null:p.status==='skipped'?'E-posta gönderilmedi: '+(POSTA_NEDEN[p.reason]||'uygun adres yok'):POSTA_DURUM[p.status];
/** Destek kaydı: bilgiler, konuşma, yanıt, durum, öncelik, sorumlu. Açıkken yeni mesajlar kendiliğinden gelir. */
function destekAc(tur,id,no){
 const yol=`/api/crm/support/inbox/${tur}/${id}`,kap=div('dk',sub('Destek kaydı yükleniyor…'));
 const konusma=div('dk-konusma'),bas=div('dk'),ayar=div('dk-form dk-kira-form'),yanit=div('dk-form dk-kira-form');
 konusma.setAttribute('aria-live','polite');
 let son='',yanitAcik=null;
 const metin=el('textarea',{rows:4,maxlength:4000,placeholder:'Yanıtını yaz…'}),sonra=el('select',null,...['waiting_user','reviewing','resolved'].map(k=>el('option',{value:k},DESTEK_ASAMA[k]))),yHata=div('dk-error');
 yHata.setAttribute('role','alert');
 const yolla=btn('dk-btn primary',async()=>{
  const m=metin.value.trim();yHata.textContent='';if(!m){yHata.textContent='Göndermek için bir yanıt yaz.';metin.focus();return}
  yolla.disabled=true;const y=await islem(()=>BV.post(yol+'/replies',{body:m,stage:sonra.value}),'Yanıt kaydedildi.',yHata);yolla.disabled=false;
  if(y){metin.value='';ciz(y);await tazele()}
 },'Yanıtı gönder');
 const ciz=v=>{
  const k=v.item;son=JSON.stringify([k,v.messages]);
  const blok=infoBlock([['Talep numarası',k.number],['Kullanıcı adı',k.name],k.accountName&&k.accountName!==k.name&&['Hesaptaki ad',k.accountName],['E-posta',k.email],['Kategori',k.category],['Konu',k.subject],['Oluşturulma',an(k.createdAt)],['Öncelik',AD.oncelik[k.priority]],['Sorumlu',k.assignee?.name||'Atanmadı'],
   k.rental&&['Kiralama','#'+k.rental.id+(k.rental.unverified?' (gönderen yazdı, doğrulanmadı)':' · '+k.rental.title)],tur==='mesaj'&&['Geldiği yer','İletişim formu, hesapsız']].filter(Boolean));
  blok.classList.add('dk-duz');
  bas.replaceChildren(line(b(k.subject),tag(k.stageLabel,destekRengi(k.stage))),blok,k.rental&&!k.rental.unverified?btn('dk-link',()=>kiralamaAc({id:k.rental.id,ref:'#'+k.rental.id}),'Kiralamayı aç',icon('arrow')):'');
  konusma.replaceChildren(E('h3','','Konuşma'),...v.messages.map((m,i)=>div('dk-evidence dk-ileti'+(m.staff?' dk-ileti--ekip':''),sub(m.author+' · '+an(m.createdAt)+(i?'':' · Açıklama')),m.body&&E('p','dk-metin',m.body),
   m.image&&el('a',{href:m.image.src,target:'_blank',rel:'noopener'},el('img',{src:m.image.thumb,alt:'Eklenen fotoğraf',width:120,height:Math.round(120*m.image.height/m.image.width),loading:'lazy'})),m.staff&&postaMetni(m.email)&&sub(postaMetni(m.email)))));
  if(k.canReply!==yanitAcik){
   yanitAcik=k.canReply;
   yanit.replaceChildren(...(k.canReply?[E('h3','','Yanıtla'),E('label','','Yanıt',metin),E('label','','Yanıttan sonra durum',sonra),yHata,yolla,
    sub(tur==='talep'?'Kullanıcı yanıtı sitedeki Taleplerim alanında görür ve bildirim alır.':v.emailConnected?'Gönderenin hesabı yok; yanıt e-posta adresine gönderilir.':'E-posta gönderimi kapalı: yanıt kaydedilir ama gönderene ulaşmaz.')]:[sub('Kapatılmış kayda yanıt yazılamaz.')]))
  }
  if(k.stage==='closed'){ayar.replaceChildren();return}
  const durumu=el('select',null,el('option',{value:k.stage},k.stageLabel),...k.transitions.map(x=>el('option',{value:x.to},x.label))),oncelik=el('select',null,...Object.entries(AD.oncelik).map(([a,x])=>el('option',{value:a},x))),kim=el('select',null,el('option',{value:''},'Atanmadı'),...v.staff.map(x=>el('option',{value:x.id},x.name||'#'+x.id))),hata=div('dk-error');
  oncelik.value=k.priority;kim.value=k.assignee?.id??'';hata.setAttribute('role','alert');
  const kaydet=btn('dk-btn',async()=>{
   const g={};if(durumu.value!==k.stage)g.stage=durumu.value;if(oncelik.value!==k.priority)g.priority=oncelik.value;const kisi=kim.value?+kim.value:null;if(kisi!==(k.assignee?.id??null))g.assigneeId=kisi;
   hata.textContent='';if(!Object.keys(g).length){hata.textContent='Değişiklik yok.';return}
   kaydet.disabled=true;const y=await islem(()=>BV.patch(yol,g),'Değişiklik kaydedildi.',hata);kaydet.disabled=false;if(y){ciz(y);await tazele()}
  },'Değişikliği kaydet');
  ayar.replaceChildren(E('h3','','Durum, öncelik ve sorumlu'),E('label','','Durum',durumu),E('label','','Öncelik',oncelik),E('label','','Sorumlu',kim),hata,kaydet)
 };
 const oku=()=>BV.get(yol);
 oku().then(v=>{ciz(v);kap.replaceChildren(bas,konusma,yanit,ayar,...(tur==='talep'?[noteBox('t',id)]:[]))}).catch(e=>kap.replaceChildren(empty(hataMetni(e))));
 const acan=()=>kap;panel('Destek · '+no,acan);
 const saat=setInterval(async()=>{ // panel açıkken yeni mesaj; seçim yapılırken ekran değişmez
  if(!modal.open||!stack.some(x=>x.fn===acan)){clearInterval(saat);return}
  if(document.hidden||!son||ayar.contains(document.activeElement))return;
  try{const v=await oku();if(JSON.stringify([v.item,v.messages])!==son)ciz(v)}catch{}
 },10000)
}

/* ---------- İlan onayı: yeni ilanlar burada karar bekler (/api/admin/listings) ---------- */
const onaySec={status:'pending_review',q:'',page:1};
const onayRengi=s=>s==='published'?'ok':s==='pending_review'?'bad':'amber';
const onayKodu=l=>l.needsChanges?'changes_requested':l.status;
const resimYolu=s=>s[0]==='/'?s:'/'+s;
const menuSayaci=()=>BV.get('/api/admin/listings?status=pending_review').then(y=>menuSayisi(y.counts.pending_review||0)).catch(()=>{});
function menuSayisi(n){const r=$('.dk-menu-sayi');if(r){r.textContent=n?String(n):'';r.hidden=!n;r.setAttribute('aria-label',n?n+' ilan onay bekliyor':'')}}
function ilanOnayListesi(){
 const kutu=div('dk-results'),bar=div('dk-nav'),govde=div('dk');let no=0,bekle;
 const ara=el('input',{type:'search',placeholder:'İlan adı veya numarası','aria-label':'İlanlarda ara',maxlength:100,value:onaySec.q});
 const sec=el('select',{'aria-label':'İlan durumu'},...['pending_review','changes_requested','rejected','published','suspended','paused',''].map(k=>el('option',{value:k},k?ILAN_DURUM[k]:'Tüm ilanlar')));sec.value=onaySec.status;
 const satir=l=>{
  const bilgi=(ad,...x)=>div('dk-kira-alan',txt(ad,'dk-caption'),...x);
  return btn('dk-kira dk-ilan',()=>ilanIncele(l.id),
   l.cover?el('img',{class:'dk-urun',src:resimYolu(l.cover),alt:'',width:56,height:56,loading:'lazy'}):div('dk-urun'),
   div('dk-kira-urun',b(l.title||'Başlıksız'),sub('#'+l.id+' · '+l.category)),
   bilgi('Eşya sahibi',b(l.owner.name||'Adsız hesap')),bilgi('Günlük',b(money(l.dailyPriceKurus))),bilgi('Konum',b(l.area||'Yok')),bilgi('Oluşturulma',b(trGun(l.createdAt))),
   div('dk-kira-durum',tag(l.statusLabel,onayRengi(onayKodu(l)))))
 };
 async function getir(){
  const n=++no,p=new URLSearchParams({page:onaySec.page});if(onaySec.status)p.set('status',onaySec.status);if(onaySec.q)p.set('q',onaySec.q);
  try{
   const y=await BV.get('/api/admin/listings?'+p);if(n!==no)return;
   if(y.page>y.pageCount&&y.pageCount){onaySec.page=y.pageCount;return getir()}
   menuSayisi(y.counts.pending_review||0);
   for(const o of sec.options)if(o.value)o.textContent=ILAN_DURUM[o.value]+' ('+(y.counts[o.value]||0)+')';
   kutu.replaceChildren(...y.listings.map(satir));if(!y.listings.length)kutu.append(empty(onaySec.status==='pending_review'&&!onaySec.q?'Onay bekleyen ilan yok.':'Bu seçimde ilan yok.'));
   bar.replaceChildren(sub(sayi(y.total)+' ilan'));
   if(y.page>1)bar.append(btn('dk-btn',()=>{onaySec.page--;getir()},'Geri'));
   if(y.page<y.pageCount)bar.append(btn('dk-btn',()=>{onaySec.page++;getir()},'İleri'));
  }catch(e){if(n===no)kutu.replaceChildren(empty(hataMetni(e)))}
  if(n===no&&!govde.contains(kutu))govde.replaceChildren(div('dk-search',icon('search'),ara),bar,kutu)
 }
 const bastan=()=>{onaySec.page=1;getir()};
 ara.oninput=()=>{clearTimeout(bekle);bekle=setTimeout(()=>{onaySec.q=ara.value.trim();bastan()},250)};
 sec.onchange=()=>{onaySec.status=sec.value;bastan()};
 return getir().then(()=>tile('İlan onayı','Yeni ilanlar onaylanana kadar sitede görünmez. İncelemek için bir satır seç.',govde,div('dk-kira-suz',sec)))
}
const KARAR={approve:'Onayla ve yayınla',request_changes:'Düzeltme iste',reject:'Reddet',suspend:'Askıya al',reinstate:'Yeniden yayınla'};
function ilanIncele(id){
 const kap=div('dk',sub('İlan yükleniyor…'));
 const ciz=v=>{
  const l=v.listing,hata=div('dk-error'),not=el('textarea',{rows:3,maxlength:500,'aria-label':'Gerekçe',placeholder:'İlan sahibinin okuyacağı açıklama'});hata.setAttribute('role','alert');
  const ver=async(a,d)=>{
   const m=not.value.trim();hata.textContent='';
   if(a.reasonRequired&&m.length<10){hata.textContent='Bu karar için en az 10 karakterlik bir gerekçe yaz.';not.focus();return}
   d.disabled=true;const y=await islem(()=>BV.post('/api/admin/listings/'+id+'/decision',{action:a.action,...(m&&{reason:m})}),'Karar kaydedildi, ilan sahibine bildirildi.',hata);d.disabled=false;
   if(y){ciz(y);await tazele()}
  };
  const blok=infoBlock([['Kategori',l.category],['Günlük ücret',money(l.dailyPriceKurus)],['Depozito',l.depositKurus?money(l.depositKurus):'Yok'],l.itemValueKurus&&['Eşya değeri',money(l.itemValueKurus)],['Konum',l.area],['Süre',l.minDays+' ile '+l.maxDays+' gün'],
   ['Teslim',[l.pickup&&'Sahibinden alınır',l.delivery&&'Sahibi getirir'+(l.deliveryRadiusKm?' ('+l.deliveryRadiusKm+' km)':'')].filter(Boolean).join(', ')],[l.brand||l.model?'Marka ve model':'',[l.brand,l.model].filter(Boolean).join(' ')],
   ['Eşya sahibi',l.owner.name||'Adsız hesap'],['E-posta',l.owner.email],['Üyelik',trGun(l.owner.since)],['Yayındaki ilanı',sayi(l.owner.publishedListings)],['Oluşturulma',an(l.createdAt)],l.submittedAt&&['Gönderilme',an(l.submittedAt)],l.publishedAt&&['İlk yayın',an(l.publishedAt)]].filter(x=>x&&x[0]));
  blok.classList.add('dk-duz');
  kap.replaceChildren(...[
   line(b(l.title),tag(l.statusLabel,onayRengi(onayKodu(l)))),l.statusReason&&div('dk-evidence',sub(l.needsChanges?'İstenen düzeltme':'Gerekçe'),E('p','dk-metin',l.statusReason)),
   v.images.length?div('dk-foto',...v.images.map(g=>el('a',{href:resimYolu(g.full),target:'_blank',rel:'noopener'},el('img',{src:resimYolu(g.src),alt:g.alt||'İlan fotoğrafı',width:150,height:112,loading:'lazy'})))):sub('Fotoğraf yok.'),
   E('h3','','Açıklama'),E('p','dk-metin',l.description||'Açıklama yok.'),l.rules&&E('h3','','Kiralama koşulları'),l.rules&&E('p','dk-metin',l.rules),blok,
   l.status==='published'&&el('a',{href:'/ilan.html?id='+id,class:'dk-link',target:'_blank',rel:'noopener'},'İlanı sitede aç',icon('arrow')),
   v.ownListing?sub('Bu senin ilanın; kararı başka bir yetkili vermeli.'):v.actions.length?div('dk-form dk-kira-form',E('h3','','Karar'),E('label','','Gerekçe',not),sub(v.actions.some(a=>a.action==='approve')?'Düzeltme isteği ve rette zorunlu.':'Zorunlu; ilan sahibi okur.'),hata,div('dk-kira-suz',...v.actions.map(a=>{const d=btn('dk-btn'+(a.action==='approve'?' primary':''),()=>ver(a,d),KARAR[a.action]||a.label);return d}))):null,
   E('h3','','İlan geçmişi'),...v.history.map(h=>div('dk-evidence',line(b(h.toLabel),txt(an(h.createdAt),'dk-caption')),sub(h.staffName?'İşlemi yapan yönetici: '+h.staffName:h.actorKind==='owner'?'Eşya sahibi':'Otomatik kontrol'),h.reason&&E('p','dk-metin',h.reason))),
   v.reports.length&&E('h3','','Şikâyetler'),...v.reports.map(r=>div('dk-evidence',sub(an(r.createdAt)),E('p','dk-metin',[r.reason,r.details].filter(Boolean).join(': '))))].filter(Boolean))
 };
 BV.get('/api/admin/listings/'+id).then(ciz).catch(e=>kap.replaceChildren(empty(hataMetni(e))));
 panel('İlan · #'+id,()=>kap)
}

/* ---------- Ortak göstergeler (GET /api/crm/indicators, kart tanımları crm-kartlar.js) ---------- */
const GOSTERGE_BICIM={tl:k=>sayi(Math.round(k/100))+' ₺',yuzde:pct,sure:hr,ondalik:x=>num(x,1)};
const gostergeAl=(m,q={})=>BV.get('/api/crm/indicators?'+new URLSearchParams({source:'all',module:m,...q}));
const dolu=o=>Object.fromEntries(Object.entries(o).filter(([,x])=>x));
const gostergeSerit=(l,ad,git)=>{const k=E('div','kutu kpiler kpiler--gosterge',l.map(x=>el(git&&x[3]?'a':'div',{class:'kpi',href:git&&x[3]?git(x[3]):null},txt(x[0],'kpi__ad'),txt(x[1]===null?'Hesaplanamıyor':(GOSTERGE_BICIM[x[4]]||sayi)(x[1]),'kpi__deger'+(x[1]===null?' kpi__deger--yok':'')),txt(x[1]===null?'Ölçülecek kayıt yok':x[2]||'','kpi__alt'))));k.style.setProperty('--n',l.length>7?Math.ceil(l.length/2):l.length);k.setAttribute('role','group');k.setAttribute('aria-label',ad);return k};
const gostergeHata=e=>{if(e.status===401)throw e;return div('dk-box',empty('Göstergeler alınamadı. '+hataMetni(e)),btn('dk-btn',()=>render(false),'Yeniden dene'))};
async function genelGosterge(v){
 try{return gostergeSerit(BVKart.genel(await gostergeAl('overview',dolu({start:v.start,end:v.end,category:v.q.category,channel:v.q.channel}))),'Genel göstergeler',b=>b)}catch(e){return gostergeHata(e)}
}
const gostergeSiklik={};
function egilimKutusu(m,baslik,seriler,y,trend,bicim){
 const alan=div('dk'),renk=[palette[0],palette[1]],olcu=bicim==='tl'?'net':'n',yaz=bicim==='tl'?money:sayi;
 const sec=[['daily','Günlük'],['monthly','Aylık']].map(([k,a])=>btn('',()=>{gostergeSiklik[m]=k;ciz(k)},a));
 const ciz=k=>{
  sec.forEach((b,i)=>b.setAttribute('aria-pressed',String((i?'monthly':'daily')===k)));
  const labels=seriler.map(x=>x[1]),son=x=>k==='daily'?x:x.slice(0,7)+'-28';
  const sets=trend[k].map(x=>({a:k==='daily'?x.key:x.key+'-01',b:son(x.key),total:Math.max(...seriler.map(([a])=>x[a])),values:new Map(seriler.map(([a,ad])=>[ad,{n:x[a]}]))}));
  if(!sets.some(x=>x.total))return alan.replaceChildren(blank(BVKart.bosNotu(y,k)));
  const {svg,x:yatay,y:dikey,yarim}=renderRiver(sets,labels,renk,{metric:olcu,style:'line',grid:true,show:false},null),son_=sets.length-1;
  if(yarim&&seriler.length>1)labels.forEach((ad,i)=>svg.append(circ(yatay(son_),dikey(sets[son_].values.get(ad).n),4,'#fff',{stroke:renk[i],'stroke-width':2}))); // süren gün ayrı nokta: bugünkü yeni kayıt da görünür
  svg.setAttribute('aria-label',baslik);
  const say=a=>trend[k].reduce((t,x)=>t+x[a],0);
  alan.replaceChildren(svg,div('dk-queue',seriler.map(([a,ad],i)=>{const n=E('span','dk-inline',E('i','gosterge-renk'),txt(ad+' '),b(yaz(say(a))));n.firstChild.style.background=renk[i];return n}),sub(BVKart.eksenNotu(y,k))))
 };
 ciz(gostergeSiklik[m]||BVKart.ilkSiklik(y));
 return tile(baslik,null,alan,div('gosterge-sec',sec))
}
const cubukKutusu=(ad,l)=>tile(ad,null,l.length?bars(l.map(x=>({name:x.ad,n:x.n,color:palette[0]})),()=>{}):blank('Bu aralıkta kayıt yok.'));
const enCokKiralanan=l=>cubukKutusu('En çok kiralanan eşyalar',l.map(x=>({ad:x.title+' · '+x.category,n:x.rentals})));
/** Analitik ekranının eğilimleri; dönem, kategori ve kanal üstteki kartlarla aynıdır. */
async function analizGosterge(v){
 try{
  const y=await gostergeAl('analytics',dolu({start:v.start,end:v.end,category:v.q.category,channel:v.q.channel}));
  const kutular=[...BVKart.analizler(y).map(x=>egilimKutusu('analitik-'+x.k,x.ad,x.seriler,y,x.trend,x.bicim)),enCokKiralanan(y.data.topItems)];
  const l=y.data.listingPerformance;
  return div('dk',div('gosterge-ikili',kutular),tile('İlan performansı','Dönemde en çok talep alan ilanlar. Sitede ilan görüntülenmesi sayılmadığı için görüntülenme sıralaması yoktur.',
   l.length?div('dk-results',l.map(x=>div('dk-kira dk-perf',div('dk-kira-urun',b(x.title),sub(x.category)),...[['Talep',sayi(x.requests)],['Tamamlanan',sayi(x.completed)],['İptal, ret, süre aşımı',sayi(x.lost)],['Tamamlanma oranı',x.completionRate===null?'Henüz sonuç yok':pct(x.completionRate)]].map(([a,d])=>div('dk-kira-alan',txt(a,'dk-caption'),b(d)))))):blank('Bu aralıkta kayıt yok.')))
 }catch(e){return gostergeHata(e)}
}
/* ---------- Eşyalar: ilanın anlattığı fiziksel ürün; bir eşyanın birden çok ilanı olabilir (backend/lib/crm-esya.js) ---------- */
const esyaSec={state:'',listed:'',q:'',page:1};
const ESYA_DURUM={'':'Tüm durumlar',active:'Aktif (ilanı yayında)',available:'Kiralamaya uygun',rented:'Kiralanmış',maintenance:'Bakımda',passive:'Pasif'};
function esyaListesi(){
 const kutu=div('dk-results'),bar=div('dk-nav');let no=0,bekle;
 const ara=el('input',{type:'search',placeholder:'Eşya, sahip veya ilan no','aria-label':'Eşyalarda ara',maxlength:100,value:esyaSec.q});
 const secici=(ad,alan,secenek)=>{const s=el('select',{'aria-label':ad},...secenek.map(([k,a])=>el('option',{value:k},a)));s.value=esyaSec[alan];s.onchange=()=>{esyaSec[alan]=s.value;bastan()};return s};
 const ilan=l=>{const x=db.listings.find(y=>y.id===l.id);x?ilanAc(x):ilanIncele(l.id)};
 const ac=x=>x.listings.length===1?ilan(x.listings[0]):panel('Eşya · '+x.title,()=>div('dk',infoBlock([['Kategori',x.category],['Eşya sahibi',x.owner?.name||'—'],['Eşya durumu',x.stateLabel],['Geçerli kiralama',sayi(x.rentals)]]),E('h3','','Bu eşyanın ilanları'),x.listings.map(l=>btn('dk-result',()=>ilan(l),div('',b(l.reference),sub(l.statusLabel)),icon('arrow')))));
 const satir=x=>{
  const bilgi=(ad,...y)=>div('dk-kira-alan',txt(ad,'dk-caption'),...y);
  return btn('dk-kira dk-perf',()=>ac(x),div('dk-kira-urun',b(x.title),sub(x.category)),bilgi('Eşya sahibi',b(x.owner?.name||'—')),bilgi(x.listings.length>1?'İlanları ('+x.listings.length+')':'İlanı',b(x.listings.map(l=>l.reference).join(', ')),sub(unique(x.listings.map(l=>l.statusLabel)).join(', '))),bilgi('Geçerli kiralama',b(sayi(x.rentals))),bilgi('Eklenme',b(trGun(x.createdAt))),
   div('dk-kira-durum',tag(x.stateLabel,x.state==='available'?'ok':x.state==='passive'?'':'amber')))
 };
 async function getir(){
  const n=++no,s=suzAl('esyalar'),p=new URLSearchParams({source:'all',page:esyaSec.page,...dolu({q:esyaSec.q,state:esyaSec.state,listed:esyaSec.listed,from:s.start,to:s.end,category:s.category})});
  try{
   const y=await BV.get('/api/crm/items?'+p);if(n!==no)return;
   if(y.page>y.pageCount){esyaSec.page=y.pageCount;return getir()}
   kutu.replaceChildren(...y.items.map(satir));if(!y.items.length)kutu.append(empty('Bu seçimde eşya yok.'));
   const ilk=(y.page-1)*y.pageSize;
   bar.replaceChildren(sub(y.total?`${ilk+1}–${ilk+y.items.length} / ${sayi(y.total)} eşya, ${sayi(y.listingTotal)} ilan`:'0 eşya'));
   if(y.page>1)bar.append(btn('dk-btn',()=>{esyaSec.page--;getir()},'Geri'));
   if(y.page<y.pageCount)bar.append(btn('dk-btn',()=>{esyaSec.page++;getir()},'İleri'));
  }catch(e){if(n===no)kutu.replaceChildren(empty(hataMetni(e)))}
 }
 const bastan=()=>{esyaSec.page=1;getir()};
 ara.oninput=()=>{clearTimeout(bekle);bekle=setTimeout(()=>{esyaSec.q=ara.value.trim();bastan()},250)};
 return getir().then(()=>tile('Tüm eşyalar','Aynı sahibin aynı kategoride, aynı ad, marka ve modelle açtığı ilanlar tek eşya sayılır.',div('dk',div('dk-search',icon('search'),ara),bar,kutu),div('dk-kira-suz',secici('Eşya durumu','state',Object.entries(ESYA_DURUM)),secici('İlan sayısı','listed',[['','Bir ya da çok ilanlı'],['multi','Birden çok ilanı olanlar']]))))
}
async function modulGosterge(m,q={}){
 try{
  const y=await gostergeAl(m,dolu(q)),g=BVKart.dagilim(m,y.data);
  return [gostergeSerit(BVKart.kartlar(m,y),m==='items'?'Eşya göstergeleri':'Göstergeler'),div('gosterge-grafik',egilimKutusu(m,...BVKart.GRAFIK[m],y,y.data.trend),cubukKutusu(g.ad,g.satirlar)),
   m==='items'&&enCokKiralanan(y.data.top)].filter(Boolean)
 }catch(e){return [gostergeHata(e)]}
}
const esyaSekmesi=k=>{const n=el('nav',{class:'dk-switch','aria-label':'Eşya ve ilanlar'});for(const [s,url,a] of [['ilanlar','#/ilanlar','İlanlar'],['esyalar','#/ilanlar/esyalar','Eşyalar']])n.append(el('a',{href:url,'aria-current':s===k?'page':null},a));return n};
const ilanKategorileri=()=>unique(db.listings.map(l=>l.category)).sort((a,b)=>a.localeCompare(b,'tr'));
async function mainList(m,alt){
 const v=model(db,{});activeDesk=v;
 const donem=k=>{const s=suzAl(k);return {start:s.start,end:s.end}};
 if(m==='musteriler')return wrap(tabs(m),head('Müşteri listesi','Toplam '+sayi(db.people.length)+' kayıt · site üyeleri, CRM’de eklenenler ve örnek kayıtlar',action('Yeni müşteri',createCustomer)),suzCubugu('musteriler','Kayıt tarihi'),...await modulGosterge('customers',{...donem('musteriler'),...({site:{scope:'site'},crm:{scope:'crm'},ornek:{source:'synthetic'}})[musteriSec.scope]}),await musteriListesi());
 if(m==='kiralamalar'){
  return wrap(tabs(m),suzCubugu('kiralamalar','Talep tarihi',unique(db.rentals.flatMap(r=>r.items.map(i=>i[1]))).sort((a,b)=>a.localeCompare(b,'tr')),true),...await modulGosterge('rentals',{...suzAl('kiralamalar'),source:kiraSec.source}),await kiraListesi())
 }
 if(m==='hizmet')return wrap(tabs(m),suzCubugu('hizmet','Açılış tarihi'),...await modulGosterge('support',{...donem('hizmet'),source:({ornek:'synthetic',web:'web',talep:'web',mesaj:'web'})[destekSec.scope]}),await destekListesi(v));
 if(m==='gorevler')return queue(v);
 if(m==='ilanlar'&&alt==='esyalar')return wrap(esyaSekmesi('esyalar'),suzCubugu('esyalar','Eklenme tarihi',ilanKategorileri()),...await modulGosterge('items',suzAl('esyalar')),await esyaListesi());
 if(m==='ilanlar'){
  const s=suzAl('ilanlar'),l=db.listings.filter(x=>(!s.start||x.created>=s.start)&&(!s.end||x.created<=s.end)&&(!s.category||x.category===s.category));
  return wrap(esyaSekmesi('ilanlar'),suzCubugu('ilanlar','Eklenme tarihi',ilanKategorileri()),...await modulGosterge('listings',s),await ilanOnayListesi(),tile('Tüm ilanlar',sayi(l.length)+' ilan. İlanı seçerek sahibine ve kiralama geçmişine ulaş.',list(v,'l',l)))
 }
 if(m==='pazarlama')return planner();
 return analysisPage(location.hash.split('?')[0].split('/')[2])
}
let seq=0,last='';
/* Panoda yalnız genel bakış, analitik ve müşteri özeti durur. Taşınan bölümlerin eski adresi yeni panelde açılır. */
function yeniYer(k,alt,q){
 const s=q?'?'+q:'',O='/crm/operasyon#/',P='/crm/pazarlama#/';
 if(k==='genel'||k==='analitik'&&(!alt||alt==='pano')||k==='musteriler'&&(!q&&!alt||alt==='pano'))return null;
 if(k==='analitik')return P+({rfm:'segmentler/rfm',pasif:'segmentler/risk'}[alt]||'analitik/'+alt)+s;
 if(k==='pazarlama')return P+'pazarlama';
 return {firsatlar:O+'talep',gorevler:O+'gorevler/gunluk',hizmet:O+'hizmet',kiralamalar:P+'kiralamalar',ilanlar:P+'ilanlar'+(alt==='esyalar'?'/esyalar':''),musteriler:O+'musteriler'+(alt?'/'+alt:'')+s,takvim:O+'takvim'+s,asistan:O+'asistan'}[k]||(k==='finans'||k==='sistem'?'/crm/yonetici'+location.hash:null)
}
async function render(reset=true){
 const [route,params2]=location.hash.slice(2).split('?'),[m='genel',subpage]=route.split('/'),k=m||'genel';
 const n=++seq,root=$('#icerik');
 const yer=yeniYer(k,subpage,params2);if(yer){location.replace(yer);return}
 try{
 const home=!!titles[k]&&(subpage==='pano'||!subpage&&(k==='analitik'||k==='musteriler'));
 let result;
 if((k==='pazarlama'||k==='analitik')&&!D.oturum.can.analytics)return D.git('#/genel');
 if(k==='genel'||k==='firsatlar'){
   const opt=Object.fromEntries(new URLSearchParams(params2));
   if(!opt.start&&!opt.end)opt.start=donemBasi();
   activeDesk=model(db,opt);state={...opt,start:activeDesk.start,end:activeDesk.end};
   if(k==='genel')activeDesk.genel=await genelGosterge(activeDesk);
   result=cabinet(activeDesk,k==='firsatlar');
 }else{
  result=home?(await desk(k,Object.fromEntries(new URLSearchParams(params2)))).icerik:await mainList(k,subpage);
  if(home&&k==='analitik')result.append(await analizGosterge(activeDesk))
 }
 if(n!==seq)return;
 root.replaceChildren(result);
 $('[data-baslik]').textContent=(k==='genel'?'Genel bakış':k==='ilanlar'&&subpage==='esyalar'?'Eşyalar':titles[k])||({firsatlar:'Talep analizi',gorevler:'Günlük işler',ilanlar:'İlanlar'})[k];
 for(const a of document.querySelectorAll('[data-m]')){
  const name=a.dataset.m;
  a.href=name==='firsatlar'?adres('firsatlar',state):titles[name]?overviewUrl(name):'#/'+name;
  if(k===name)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')
 }
 if(reset&&last!==route)window.scrollTo(0,0);last=route;
 if(reset)closeMenu()
 }catch(e){root.replaceChildren(empty('Görünüm yüklenemedi.'),link('#/genel','Genel bakışa dön'));console.error(e)}
}
function closeMenu(){delete $('[data-yan]').dataset.acik;$('[data-perde]').hidden=true;BVTema.menuEsitle()}
function boot(){
 const menu=$('[data-menu]');
 // Menü, yönetici çalışma alanıyla aynıdır (backend/lib/crm-yetki.js). Panonun kendi bölümleri burada, ötekiler /crm/yonetici'de açılır.
 const alan=D.oturum.workspaces.find(a=>a.role==='admin'),pano='/crm/#/';
 const satir=m=>{const k=m.href.startsWith(pano)?m.href.slice(pano.length):null;return el('li',null,el('a',k?{'data-m':k,href:titles[k]?overviewUrl(k):'#/'+k}:{href:alan.path+m.href},icon(m.icon),txt(m.label),k==='ilanlar'?txt('','dk-menu-sayi'):''))};
 alan.menu.forEach(g=>{
  menu.append(...g.items.map((m,j)=>{const li=satir(m);if(!j)li.prepend(div('dk-nav-title',g.title));return li}))});
 $('[data-kimlik]').dataset.harf=D.oturum.user.name.replace(/\(.*?\)/g,'').trim().split(/\s+/).map(x=>x[0]).slice(0,2).join('').toLocaleUpperCase('tr');
 $('[data-kimlik]').replaceChildren(E('strong','',D.oturum.user.name),txt(D.oturum.user.roles.map(r=>AD.rol[r]).join(', ')),div('pano-alt',el('a',{href:'/index.html'},'Siteye git'),btn('',async()=>{await islem(()=>BV.post('/api/auth/logout'));location.href='/giris.html'},'Çıkış')));
 $('[data-menu-ac]').append(icon('menu'));$('[data-menu-ac]').onclick=()=>{if(BVTema.menuCevir())return;$('[data-yan]').dataset.acik='';$('[data-perde]').hidden=false;BVTema.menuEsitle()};BVTema.menuEsitle();
 $('[data-perde]').onclick=closeMenu;
 $('[data-panel-geri]').append(icon('geri'));$('[data-panel-geri]').onclick=()=>{stack.pop();repaint()};
 $('[data-panel-kapat]').append(icon('kapat'));$('[data-panel-kapat]').onclick=panelKapat;
 modal.onclick=e=>{if(e.target===modal)panelKapat()};modal.oncancel=()=>{stack.length=0};
 $('[data-find]').append(icon('search'),txt('Kayıt ara'),E('kbd','','Ctrl K'));$('[data-find]').onclick=launchSearch;
 $('#help').append(icon('info'),txt('Kullanım rehberi'));$('#help').onclick=hintsPanel;
 $('#pano-tools').append(buttonIcon('download','Rapor al',()=>{const route=location.hash.slice(2).split(/[/?]/)[0];reports(activeDesk,titles[route]?route:'genel')}));
 zil=BVBildirim.kur({kap:$('#pano-tools'),sinif:'ln-icon',ac:h=>ZIL_AC[h.kind](h),alt:{ad:'İş takibini aç',tik:quickTasks}});
 $('#pano-tools').append(BVTema.temaDugmesi('ln-icon'));$('[data-alanlar]').replaceWith(BVAlanSec.kur(D.oturum.panels,'admin'));
 document.addEventListener('click',e=>{const a=e.target.closest('a[href^="#/"]');if(a){panelKapat();closeMenu();if(location.hash===a.getAttribute('href'))render()}});
 document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&!modal.open){e.preventDefault();launchSearch()}if(e.key==='Escape')closeMenu()});
 window.addEventListener('hashchange',()=>{panelKapat();render()});return render()
}
/* ---------- Oturum ve yenileme ---------- */
function kapi(durum){
 const m={giris:['CRM için ekip hesabınla giriş yap.',el('a',{href:'/giris.html?donus='+encodeURIComponent('/crm/'),class:'dk-btn primary'},'Giriş yap')],yetki:['Bu hesap CRM’i açamaz. Ekip hesabıyla giriş yap.',el('a',{href:'/index.html',class:'dk-btn'},'Siteye dön')],hata:['CRM verileri alınamadı. Bağlantını kontrol et.',btn('dk-btn primary',()=>location.reload(),'Yeniden dene')]}[durum];
 akis?.kes();panelKapat();$('[data-duzen]').hidden=true;const k=$('[data-kapi]');k.hidden=false;k.replaceChildren(el('img',{src:'/assets/images/logo-header.webp',alt:'',width:56,height:56}),E('h1','','BendeVar CRM'),E('p','',m[0]),m[1])
}
/* Canlı güncelleme (crm-canli.js): bölüm değişen konuya bağlıysa yenilenir; değilse veri arkada alınır, ekran bozulmaz. */
let akis=null,degisen=new Set(),surer=false;
const bolum=()=>location.hash.slice(2).split(/[/?]/)[0]||'genel';
async function canliTazele(){
 const mesgul=modal.open||document.activeElement?.matches('input,textarea,select');
 if(!degisen.size||surer||!db||mesgul)return;
 surer=true;const konular=[...degisen,...eksik];degisen=new Set();eksik=[];
 const kok=$('#icerik'),once=BVCanli.oku(kok),yer=location.hash,ciz=BVCanli.ilgili(bolum(),konular);
 if(ciz)akis.durum('yenileniyor');
 try{
  if(konular.includes('listings'))menuSayaci();
  if(await yukle(konular)&&ciz){await render(false);if(yer===location.hash)BVCanli.vurgula(kok,once)}
  akis.guncellendi()
 }catch(e){if(e.status===401)kapi('giris');else{konular.forEach(k=>degisen.add(k));akis.durum('hata');setTimeout(canliTazele,8000)}}
 finally{surer=false}
 if(degisen.size&&!mesgul)setTimeout(canliTazele,400)
}
async function basla(){
 try{
  const o=await BV.get('/api/crm/session');
  if(!o.can.finance){location.replace((o.workspaces[0]?.path||'/index.html')+location.hash);return} // pano yalnız yöneticinindir; sunucu da sayfayı vermez
  D.oturum=o;
  [ekip]=await Promise.all([BV.get('/api/crm/service/staff').then(y=>y.staff),yukle()]);
  $('[data-kapi]').hidden=true;$('[data-duzen]').hidden=false;await boot();menuSayaci();
  akis=BVCanli.basla({kap:$('[data-canli]'),oturumYok:()=>kapi('giris'),degisti:k=>{zil.yenile();k.forEach(x=>degisen.add(x));canliTazele()}});akis.guncellendi();
  modal.addEventListener('close',()=>setTimeout(canliTazele,100));document.addEventListener('focusout',()=>setTimeout(canliTazele,300))
 }catch(e){kapi(e.status===401?'giris':e.status===403?'yetki':'hata');if(!e.status)console.error(e)}
}
basla();

})();