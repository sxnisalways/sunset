"use strict";
const TZ = "Asia/Bangkok", BKK = 7 * 3600000, DAYMS = 86400000;
/* Location can come from GPS ("gps") or Search/Pins ("pick"). Coords are rounded to 0.01 deg (~1 km) and kept in localStorage only. */
const HERE = { id:"here", mode:"gps", lat:null, lon:null, name:"", tide:false, dist:null, fixAt:0 };
let PLACE = HERE, LOCATION = HERE;
const SICHANG = { lat:13.16, lon:100.81 }, TIDE_MAX_KM = 60;   // tide table = Ko Si Chang station; shown only when within TIDE_MAX_KM
let GNAME = null, PINS = [];
const sameLoc = (a, b) => a && b && a.lat!=null && b.lat!=null && Math.abs(a.lat-b.lat)<0.005 && Math.abs(a.lon-b.lon)<0.005;
const esc = s => String(s==null?"":s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));

/* Verified Thai quick picks + search aliases for places GeoNames lacks in Thai */
const TH_PLACES = [
  { name:"บางแสน", sub:"ชลบุรี", lat:13.28, lon:100.92, q:"บางแสน bangsaen bang saen ชลบุรี chonburi", quick:true },
  { name:"กรุงเทพฯ", sub:"กรุงเทพมหานคร", lat:13.76, lon:100.50, q:"กรุงเทพ กรุงเทพมหานคร bangkok bkk", quick:true },
  { name:"พัทยา", sub:"ชลบุรี", lat:12.93, lon:100.88, q:"พัทยา pattaya ชลบุรี", quick:true },
  { name:"หัวหิน", sub:"ประจวบคีรีขันธ์", lat:12.57, lon:99.96, q:"หัวหิน hua hin ประจวบคีรีขันธ์", quick:true },
  { name:"เชียงใหม่", sub:"เชียงใหม่", lat:18.79, lon:98.98, q:"เชียงใหม่ chiang mai", quick:true },
  { name:"ภูเก็ต", sub:"ภูเก็ต", lat:7.89, lon:98.39, q:"ภูเก็ต phuket", quick:true },
  { name:"จันทบุรี", sub:"จันทบุรี", lat:12.61, lon:102.10, q:"จันทบุรี chanthaburi", quick:true },
  { name:"ขอนแก่น", sub:"ขอนแก่น", lat:16.43, lon:102.83, q:"ขอนแก่น khon kaen", quick:true },
  { name:"เกาะสีชัง", sub:"ชลบุรี", lat:13.16, lon:100.81, q:"เกาะสีชัง สีชัง ko si chang sichang ชลบุรี" },
  { name:"สัตหีบ", sub:"ชลบุรี", lat:12.67, lon:100.90, q:"สัตหีบ sattahip ชลบุรี" },
  { name:"เกาะสมุย", sub:"สุราษฎร์ธานี", lat:9.51, lon:100.01, q:"เกาะสมุย สมุย samui ko samui สุราษฎร์ธานี" },
  { name:"เกาะช้าง", sub:"ตราด", lat:12.06, lon:102.33, q:"เกาะช้าง ko chang koh chang ตราด" },
  { name:"เกาะเสม็ด", sub:"ระยอง", lat:12.56, lon:101.45, q:"เกาะเสม็ด เสม็ด samet ko samet ระยอง" },
  { name:"หาดใหญ่", sub:"สงขลา", lat:7.01, lon:100.47, q:"หาดใหญ่ hat yai สงขลา" },
  { name:"ระยอง", sub:"ระยอง", lat:12.68, lon:101.28, q:"ระยอง rayong" }
];

try{
  const pl = JSON.parse(localStorage.getItem("bco-place") || "null");
  if (pl && isFinite(pl.lat) && isFinite(pl.lon)) {
    HERE.lat = Math.round(pl.lat*100)/100; HERE.lon = Math.round(pl.lon*100)/100;
    HERE.mode = pl.mode==="pick" ? "pick" : "gps"; HERE.name = pl.name || "";
  } else {
    const g = JSON.parse(localStorage.getItem("bco-gps") || "null");
    if (g && isFinite(g.lat) && isFinite(g.lon)) { HERE.lat = g.lat; HERE.lon = g.lon; HERE.mode = "gps"; }
  }
}catch(e){}
try{
  const n = JSON.parse(localStorage.getItem("bco-gname") || "null");
  if (n && n.name) { GNAME = n; if (HERE.mode==="gps" && !HERE.name && sameLoc(n, HERE)) HERE.name = n.name; }
}catch(e){}
try{
  const ps = JSON.parse(localStorage.getItem("bco-pins") || "[]");
  if (Array.isArray(ps)) PINS = ps.filter(p => p && isFinite(p.lat) && isFinite(p.lon) && p.name).slice(0, 8);
}catch(e){}

const state = {
  sun:     { title:"พระอาทิตย์", color:"var(--sun)",  status:"live",    source:"คำนวณในเครื่อง (สูตร NOAA/Meeus)", kind:"คำนวณ" },
  tide:    { title:"น้ำขึ้นน้ำลง", color:"var(--teal)", status:"live",    source:"กรมอุทกศาสตร์ กองทัพเรือ สถานีเกาะสีชัง ตารางปี 2569 (รายจุด) และ 2570 (รายชั่วโมง)", kind:"พยากรณ์" },
  wx:      { title:"อากาศ", color:"var(--sky)", status:"net", net:"wx", source:"Open-Meteo Forecast API (สภาพอากาศ อุณหภูมิ ลม ความชื้น โอกาสฝน UV พยากรณ์ 7 วัน — แบบจำลอง)", kind:"พยากรณ์/แบบจำลอง" },
  pm:      { title:"ฝุ่น PM", color:"var(--ink-3)", status:"net", net:"aq", source:"Open-Meteo Air Quality API (CAMS global ~45 กม. แบบจำลอง ไม่ใช่เครื่องวัด)", kind:"พยากรณ์/แบบจำลอง" },
  sky:     { title:"ท้องฟ้าตอนตก", color:"var(--sky)", status:"net", net:"wx", source:"Open-Meteo Forecast API (เมฆรายชั้น แบบจำลอง ไม่ใช่ภาพถ่ายดาวเทียม)", kind:"พยากรณ์/แบบจำลอง" },
  moon:    { title:"ดวงจันทร์",  color:"var(--moon)", status:"live",    source:"คำนวณในเครื่อง (ตำแหน่งดวงจันทร์แบบ Schlyter)", kind:"คำนวณ" }
};
const STATUS_NOTE = {
  sun:  "ใช้งานแล้ว · เทียบกับ sunrisesunset.io และ sunrise-sunset.org (5 วันที่ธ.ค. 2569) ต่างไม่เกินประมาณ 1 นาที",
  tide: "ใช้งานแล้ว · ฝังในไฟล์ 2 ปี: 2569 รายจุด 1,163 จุด · 2570 รายชั่วโมง 8,760 ค่า (เวลาน้ำขึ้น/ลงปี 2570 คำนวณประมาณเอง ±~30 นาที) · ไม่ใช่ค่าที่บางแสน",
  moon: "ใช้งานแล้ว · วันข้างขึ้น/เต็ม/ข้างแรม/ดับ ตรงกับสัญลักษณ์ใน PDF กรมฯ 50/50 วันของปี 2569 · เวลาขึ้น-ตกเทียบ time.now (ธ.ค. 2569) ต่างไม่เกิน 2 นาที"
};
const el = id => document.getElementById(id);
const fmtDate = new Intl.DateTimeFormat("th-TH",{timeZone:TZ,weekday:"long",day:"numeric",month:"long",year:"numeric"});
const pad = n => String(n).padStart(2,"0");
/* Bangkok wall-clock helpers (no dependence on device time zone) */
const bkk = ms => { const d = new Date(ms + BKK); return { y:d.getUTCFullYear(), m:d.getUTCMonth()+1, d:d.getUTCDate(), min:d.getUTCHours()*60+d.getUTCMinutes(), sec:d.getUTCSeconds() }; };
const hhmm = ms => { const b = bkk(ms); return pad(Math.floor(b.min/60))+":"+pad(b.min%60); };
const key = b => b.y+"-"+pad(b.m)+"-"+pad(b.d);
const dayStart = b => Date.UTC(b.y,b.m-1,b.d) - BKK;
const durTxt = min => { min = Math.round(min); const h = Math.floor(min/60), m = min%60; return (h? h+" ชม. ":"") + m + " นาที"; };

/* ---------- tide ---------- */
const TIDE = JSON.parse(el("tide-data").textContent);
const YEARS_TXT = TIDE.years.map(y=>y+543).join(" และ ");
const tideEst = ms => !!TIDE.est[String(new Date(ms+BKK).getUTCFullYear())];
let EV = [];
Object.keys(TIDE.events).sort().forEach(k => {
  const [y,m,d] = k.split("-").map(Number);
  TIDE.events[k].forEach(([t,h]) => { const [H,M] = t.split(":").map(Number); EV.push({ t: Date.UTC(y,m-1,d,H,M)-BKK, h, k }); });
});
EV.sort((a,b)=>a.t-b.t);
EV.forEach((e,i)=>{ const p = EV[i-1], n = EV[i+1]; e.kind = null;
  if (p && n) { if (e.h>=p.h && e.h>=n.h && (e.h>p.h||e.h>n.h)) e.kind="H"; else if (e.h<=p.h && e.h<=n.h && (e.h<p.h||e.h<n.h)) e.kind="L"; } });
const EVALL = EV.slice();
if (!PLACE.tide) EV = [];
function evIndexAtOrBefore(ms){ let lo=0, hi=EV.length-1, r=-1; while(lo<=hi){ const m=(lo+hi)>>1; if(EV[m].t<=ms){r=m;lo=m+1}else hi=m-1; } return r; }
/* height between listed turning points: cosine ease (estimate; the listed points themselves are official) */
/* year with hourly table (2570): Catmull-Rom through the official hourly values; otherwise cosine between turning points */
const HR = TIDE.hourly ? (()=>{ const [y,m,d]=TIDE.hourly.start.split("-").map(Number); return { t0: Date.UTC(y,m-1,d)-BKK, v: TIDE.hourly.v }; })() : null;
function tideHourlyAt(ms){ if(!HR || !PLACE.tide) return null; const x=(ms-HR.t0)/3600000, n=HR.v.length; if(x<1||x>=n-2) return null;
  const i=Math.floor(x), f=x-i, p0=HR.v[i-1], p1=HR.v[i], p2=HR.v[i+1], p3=HR.v[i+2];
  return p1 + 0.5*f*(p2-p0 + f*(2*p0-5*p1+4*p2-p3 + f*(3*(p1-p2)+p3-p0))); }
function levelAt(ms){ const hv = tideHourlyAt(ms); if (hv!=null) return hv; const i = evIndexAtOrBefore(ms); if (i<0 || i>=EV.length-1) return null; const a=EV[i], b=EV[i+1];
  return a.h + (b.h-a.h)*(1-Math.cos(Math.PI*(ms-a.t)/(b.t-a.t)))/2; }
const tideCovers = ms => { const i = evIndexAtOrBefore(ms); return i>=0 && i<EV.length-1; };

/* ---------- sun ---------- */
const sunCache = {};
function sunFor(b){ const k = key(b); return sunCache[k] || (sunCache[k] = SunCalc2.times(b.y,b.m,b.d,LOCATION.lat,LOCATION.lon,7)); }
function addDays(b, n){ return bkk(dayStart(b) + n*DAYMS + 12*3600000); }

/* ---------- weather icons & WMO codes ---------- */
const WX_ICONS = {
  sun: `<svg class="wxicon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="var(--sun)" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4" fill="var(--sun)" fill-opacity=".22"/><path d="M12 2v2.5M12 19.5V22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M2 12h2.5M19.5 12H22M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/></svg>`,
  moon: `<svg class="wxicon" viewBox="0 0 24 24" aria-hidden="true" fill="var(--moon)" fill-opacity=".25" stroke="var(--moon)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14.5A7 7 0 0 1 9.5 5a7 7 0 1 0 9.5 9.5Z"/></svg>`,
  partSun: `<svg class="wxicon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="9.5" cy="9.5" r="3.2" stroke="var(--sun)" fill="var(--sun)" fill-opacity=".2"/><path d="M9.5 3.5v1.3M3.5 9.5h1.3M5.3 5.3l.9.9M13.7 5.3l-.9.9" stroke="var(--sun)"/><path d="M8 19h9a3.5 3.5 0 0 0 .4-6.98A4.8 4.8 0 0 0 8.2 13a3 3 0 0 0-.2 6Z" fill="var(--surface)" stroke="var(--ink-2)"/></svg>`,
  partMoon: `<svg class="wxicon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M11 6.2a4.3 4.3 0 0 1-4.8 4.8 4.3 4.3 0 1 0 4.8-4.8Z" stroke="var(--moon)" fill="var(--moon)" fill-opacity=".2"/><path d="M8 19h9a3.5 3.5 0 0 0 .4-6.98A4.8 4.8 0 0 0 8.2 13a3 3 0 0 0-.2 6Z" fill="var(--surface)" stroke="var(--ink-2)"/></svg>`,
  cloud: `<svg class="wxicon" viewBox="0 0 24 24" aria-hidden="true" fill="var(--ink-3)" fill-opacity=".18" stroke="var(--ink-2)" stroke-width="1.7" stroke-linejoin="round"><path d="M7.5 18.5h9.5a3.8 3.8 0 0 0 .4-7.58A5.2 5.2 0 0 0 7.4 12a3.3 3.3 0 0 0 .1 6.5Z"/></svg>`,
  fog: `<svg class="wxicon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="var(--ink-3)" stroke-width="1.8" stroke-linecap="round"><path d="M4 9h16M3 13h18M5 17h14"/></svg>`,
  rain: `<svg class="wxicon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 15h10a3.5 3.5 0 0 0 .3-6.98A4.8 4.8 0 0 0 8 9a3 3 0 0 0-1 6Z" fill="var(--sky)" fill-opacity=".16" stroke="var(--ink-2)"/><path d="M8.5 18l-1 3M12.5 18l-1 3M16.5 18l-1 3" stroke="var(--sky)"/></svg>`,
  storm: `<svg class="wxicon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 14.5h10a3.5 3.5 0 0 0 .3-6.98A4.8 4.8 0 0 0 8 8.5a3 3 0 0 0-1 6Z" fill="var(--ink-3)" fill-opacity=".22" stroke="var(--ink-2)"/><path d="M13 15l-2.5 4h2.8L11.5 22.5" stroke="var(--sun)" stroke-width="1.9"/></svg>`,
  snow: `<svg class="wxicon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="var(--sky)" stroke-width="1.7" stroke-linecap="round"><path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9"/></svg>`
};
function wxMeta(code, isNight){
  if (code == null || isNaN(code)) return null;
  const c = Number(code);
  if (c === 0) return { label: isNight ? "ฟ้าโปร่ง" : "แดดจ้า", short: isNight ? "ฟ้าโปร่ง" : "แดดจ้า", icon: isNight ? WX_ICONS.moon : WX_ICONS.sun };
  if (c === 1) return { label:"โปร่งเป็นส่วนใหญ่", short:"โปร่ง", icon: isNight ? WX_ICONS.partMoon : WX_ICONS.partSun };
  if (c === 2) return { label:"เมฆบางส่วน", short:"เมฆบาง", icon: isNight ? WX_ICONS.partMoon : WX_ICONS.partSun };
  if (c === 3) return { label:"มีเมฆมาก", short:"เมฆมาก", icon: WX_ICONS.cloud };
  if (c === 45 || c === 48) return { label:"มีหมอก", short:"หมอก", icon: WX_ICONS.fog };
  if (c >= 51 && c <= 57) return { label:"ฝนปรอย", short:"ฝนปรอย", icon: WX_ICONS.rain };
  if (c >= 61 && c <= 67) return { label: c>=65 ? "ฝนตกหนัก" : "ฝนตก", short: c>=65 ? "ฝนหนัก" : "ฝนตก", icon: WX_ICONS.rain };
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { label:"หิมะ", short:"หิมะ", icon: WX_ICONS.snow };
  if (c >= 80 && c <= 82) return { label: c===82 ? "ฝนฟ้าคะนอง/หนัก" : "ฝนซู่", short: c===82 ? "ฝนหนัก" : "ฝนซู่", icon: WX_ICONS.rain };
  if (c >= 95 && c <= 99) return { label:"พายุฝนฟ้าคะนอง", short:"พายุฝน", icon: WX_ICONS.storm };
  return null;
}
const DROP_SVG = `<svg class="wxicon" viewBox="0 0 16 16" style="width:.85em;height:.85em" aria-hidden="true" fill="currentColor"><path d="M8 2s4.5 5.2 4.5 8.2a4.5 4.5 0 1 1-9 0C3.5 7.2 8 2 8 2Z"/></svg>`;

/* ---------- render ---------- */
function nextEvents(now){
  const b = bkk(now), list = [];
  [0,1].forEach(n => { const s = sunFor(addDays(b,n));
    if (s.sunrise) list.push({ t:s.sunrise, label:"พระอาทิตย์ขึ้น", type:"sun" });
    if (s.sunset)  list.push({ t:s.sunset,  label:"พระอาทิตย์ตก",  type:"sun" }); });
  EV.forEach(e => { if (e.kind && e.t > now && e.t < now + 2*DAYMS) list.push({ t:e.t, label: e.kind==="H"?"น้ำขึ้นสูงสุด":"น้ำลงต่ำสุด", type:"tide", h:e.h, kind:e.kind }); });
  return list.filter(e=>e.t>now).sort((a,b)=>a.t-b.t);
}
const dShort = new Intl.DateTimeFormat("th-TH",{timeZone:TZ,day:"numeric",month:"short"});
const fmtWdayShort = new Intl.DateTimeFormat("th-TH",{timeZone:TZ,weekday:"short"});
function phaseName(e){ if (e<10||e>350) return "จันทร์ดับ"; if (e<80) return "เสี้ยวข้างขึ้น"; if (e<100) return "ครึ่งดวงข้างขึ้น"; if (e<170) return "ค่อนดวงข้างขึ้น";
  if (e<190) return "เต็มดวง"; if (e<260) return "ค่อนดวงข้างแรม"; if (e<280) return "ครึ่งดวงข้างแรม"; return "เสี้ยวข้างแรม"; }
function moonSvg(e){ const k = (1-Math.cos(e*Math.PI/180))/2, r = 13, rx = Math.abs(Math.cos(e*Math.PI/180))*r, wax = e<180;
  const lit = `M14 1 A${r} ${r} 0 0 1 14 27 A${rx.toFixed(2)} ${r} 0 0 ${k>0.5?1:0} 14 1Z`;
  return `<svg class="moonicon" viewBox="0 0 28 28" aria-hidden="true"><circle class="dk" cx="14" cy="14" r="${r}"/><path class="lt" d="${lit}" ${wax?"":'transform="translate(28 0) scale(-1 1)"'}/></svg>`; }
const moonCache = {};
function moonFor(b, now){ const k = key(b); if (!moonCache[k]) { const rs = Moon2.riseSet(b.y,b.m,b.d,LOCATION.lat,LOCATION.lon,7); moonCache[k] = { rise: rs.rises[0], set: rs.sets[0] }; }
  const hk = "n"+Math.floor(now/3600000); if (!moonCache[hk]) moonCache[hk] = Moon2.nextPhase(now);
  return { ...moonCache[k], ph: Moon2.phase(now), next: moonCache[hk] }; }

let pmOpen = false, skyAnimated = false;
const row = (k,v)=>`<dt>${k}</dt><dd class="num">${v}</dd>`;
const card = (id, big, small, rows, tag, na) => { const st = state[id];
  const act = id==="pm" && !na ? ` data-id="pm" role="button" tabindex="0" aria-expanded="${pmOpen}" aria-controls="pmMore"` : "";
  return `<article class="sum"${act} aria-label="${st.title}"><h2><i style="background:${st.color}"></i>${st.title}</h2>
    <p class="big${na?" na":""}">${big}</p><p class="small">${small||""}</p><dl>${rows}</dl><span class="tag">${tag}</span></article>`; };
let view = null;   // Bangkok midnight (ms) of the day being viewed; null = today
const VIEW_MIN = Date.UTC(2026,0,1)-BKK, VIEW_MAX = Date.UTC(2027,11,31)-BKK;
const fmtWday = new Intl.DateTimeFormat("th-TH",{timeZone:TZ,weekday:"long"});
const fmtShortY = new Intl.DateTimeFormat("th-TH",{timeZone:TZ,weekday:"short",day:"numeric",month:"short",year:"numeric"});
function viewState(now){ const today = dayStart(bkk(now)), viewing = view!=null && view!==today; return { today, viewing, vnow: viewing ? view+12*3600000 : now }; }

function dailyForKey(k){
  const dly = NET.wx.data && NET.wx.data.daily;
  if (!dly || !Array.isArray(dly.time)) return null;
  const i = dly.time.indexOf(k);
  if (i < 0) return null;
  const lo = dly.temperature_2m_min && dly.temperature_2m_min[i], hi = dly.temperature_2m_max && dly.temperature_2m_max[i];
  if (lo == null || hi == null) return null;
  return {
    lo, hi,
    code: dly.weather_code && dly.weather_code[i],
    rain: dly.precipitation_probability_max && dly.precipitation_probability_max[i],
    uv: dly.uv_index_max && dly.uv_index_max[i]
  };
}

function upcomingRain(now){
  const h = NET.wx.data && NET.wx.data.hourly;
  if (!h || !Array.isArray(h.time)) return null;
  const t0 = Math.floor(now/3600000)*3600000;
  let best = null, isRainingNow = false;
  for (let k = 0; k < 4; k++) {
    const t = t0 + k*3600000, b = bkk(t), hr = Math.floor(b.min/60), ts = `${key(b)}T${pad(hr)}:00`;
    const i = h.time.indexOf(ts);
    if (i < 0) continue;
    const prob = h.precipitation_probability && h.precipitation_probability[i];
    const code = h.weather_code && h.weather_code[i];
    if (k === 0 && code != null && code >= 51) isRainingNow = true;
    if (prob != null && (!best || prob > best.prob)) best = { prob, hr, k };
  }
  if (!best) return null;
  if (best.prob >= 50 || (isRainingNow && best.prob >= 40)) return { prob: best.prob, hr: best.hr, isNow: best.k === 0 };
  return null;
}

function renderData(now){
  if (HERE.lat==null) return;
  const { today, viewing, vnow } = viewState(now), mode = document.body.dataset.mode;
  const b = bkk(vnow), s = sunFor(b), nxt = nextEvents(now), n0 = nxt.find(e => mode==="sea" ? e.type==="tide" : e.type==="sun");
  el("next").hidden = !n0;
  if (n0) el("next").innerHTML = `<p class="k">ถัดไป</p><p class="v">${n0.label} <span class="num">${hhmm(n0.t)}</span></p><p class="s">อีก ${durTxt((n0.t-now)/60000)}${n0.h!=null?" · ≈"+n0.h.toFixed(2)+" ม.":""}</p>`;
  const nextSun = viewing ? (s.sunset ? { label:"พระอาทิตย์ตก", t:s.sunset } : null) : nxt.find(e=>e.type==="sun"), nh = nxt.find(e=>e.kind==="H"), nl = nxt.find(e=>e.kind==="L"), trend = nxt.find(e=>e.type==="tide");
  const cur = tideCovers(now) ? levelAt(now) : null, tideDay = !!TIDE.events[key(b)];
  const sunCard = card("sun", nextSun ? `${nextSun.label==="พระอาทิตย์ขึ้น"?"ขึ้น":"ตก"} <span class="num">${hhmm(nextSun.t)}</span>` : "—", "",
    row("ขึ้น", s.sunrise?hhmm(s.sunrise):"—")+row("ตก", s.sunset?hhmm(s.sunset):"—")+row("กลางวัน", s.dayLenMin?`${Math.floor(s.dayLenMin/60)} ชม. ${Math.round(s.dayLenMin%60)} น.`:"—"), "", !nextSun);
  const dEv = viewing ? EV.filter(e=>e.kind && e.t>=view && e.t<view+DAYMS) : [], dHi = dEv.filter(e=>e.kind==="H").sort((x,y)=>y.h-x.h)[0], dLo = dEv.filter(e=>e.kind==="L").sort((x,y)=>x.h-y.h)[0];
  const fmtE = e => e ? `${hhmm(e.t)} · ${e.h.toFixed(2)}` : "—";
  const sk = Math.round(km(HERE.lat,HERE.lon,SICHANG.lat,SICHANG.lon)), noTideCard = `<article class="sum wide" aria-label="น้ำขึ้นน้ำลง"><h2><i style="background:var(--teal)"></i>น้ำขึ้นน้ำลง</h2><p class="big na">ไม่มีตารางน้ำที่นี่</p><p class="small">สถานีเกาะสีชังห่างไป ${sk} กม.</p></article>`;
  const tideCard = !PLACE.tide ? noTideCard : viewing ? ( dEv.length ? card("tide", `<span class="num rng">${(dLo?dLo.h:dHi.h).toFixed(2)}–${(dHi?dHi.h:dLo.h).toFixed(2)}<small>ม.</small></span>`, "ช่วงน้ำของวัน", row("สูงสุด", fmtE(dHi))+row("ต่ำสุด", fmtE(dLo)), tideEst(vnow) ? "เกาะสีชัง · ประมาณ ±30 นาที" : "สถานีเกาะสีชัง", false)
      : card("tide", "ไม่มีข้อมูล", "", row("สูงสุด","—")+row("ต่ำสุด","—"), "ไม่มีตารางน้ำ (มีเฉพาะปี "+YEARS_TXT+")", true) ) : card("tide", cur!=null ? `≈<span class="num">${cur.toFixed(2)}</span> ม.` : "ไม่มีข้อมูล", cur!=null && trend ? (trend.kind==="H"?"กำลังขึ้น":"กำลังลง") : "",
    row("สูงถัดไป", cur!=null&&nh?`${hhmm(nh.t)} · ${nh.h.toFixed(2)}`:"—")+row("ต่ำถัดไป", cur!=null&&nl?`${hhmm(nl.t)} · ${nl.h.toFixed(2)}`:"—"),
    cur!=null ? (tideEst(now) ? "เกาะสีชัง · ประมาณ ±30 นาที" : "สถานีเกาะสีชัง") : (tideDay ? "อยู่นอกช่วงจุดอ้างอิงของตาราง" : "ไม่มีตารางน้ำ (มีเฉพาะปี "+YEARS_TXT+")"), cur==null);

  const gw = n => (NET.wx.data && !viewing) ? hourlyAt(NET.wx.data.hourly, n, now) : null;
  const t2 = gw("temperature_2m"), ft = gw("apparent_temperature"), ws = gw("wind_speed_10m"), wd = gw("wind_direction_10m"), rh = gw("relative_humidity_2m"), rn = gw("precipitation_probability");
  const wcode = (NET.wx.data && !viewing) ? hourlyCodeAt(NET.wx.data.hourly, now) : null;
  const sNow = sunFor(bkk(now));
  const isNight = (sNow.sunrise && now < sNow.sunrise) || (sNow.sunset && now > sNow.sunset);
  const wmeta = wxMeta(wcode, isNight);
  const COMP = ["เหนือ","ตะวันออกเฉียงเหนือ","ตะวันออก","ตะวันออกเฉียงใต้","ใต้","ตะวันตกเฉียงใต้","ตะวันตก","ตะวันตกเฉียงเหนือ"];
  const windV = ws==null ? "—" : `${wd==null?"":`<svg class="warr" style="transform:rotate(${Math.round(wd+180)}deg)" viewBox="0 0 10 10" role="img" aria-label="ลมจากทิศ${COMP[Math.round(wd/45)%8]}"><path d="M5 1v8M2 6l3 3 3-3"/></svg>`}${Math.round(ws)}<small> กม./ชม.</small>`;
  let wxCard;
  if (viewing) {
    const dv = dailyForKey(key(b));
    if (dv) {
      const dm = wxMeta(dv.code, false);
      wxCard = card("wx", `${dm?dm.icon:""}<span class="num rng">${Math.round(dv.lo)}–${Math.round(dv.hi)}°</span>`, dm?dm.label:"ช่วงอุณหภูมิ",
        row("ฝน", dv.rain==null?"—":Math.round(dv.rain)+"%") + row("UV สูงสุด", dv.uv==null?"—":(Math.round(dv.uv*10)/10)), "พยากรณ์รายวัน", false);
    } else {
      wxCard = card("wx", "ไม่มีข้อมูล", "", "", "พยากรณ์ได้ 7 วันข้างหน้า", true);
    }
  } else if (t2 == null) {
    wxCard = card("wx", NET.wx.status==="loading" ? "กำลังดึง…" : "ไม่มีข้อมูล", "", "", NET.wx.status==="error" ? "ดึงไม่ได้ · ดูข้อมูลและข้อจำกัด" : "", true);
  } else {
    const rhint = upcomingRain(now);
    const small = `${wmeta ? wmeta.label + (ft!=null ? " · " : "") : ""}${ft==null ? "" : "รู้สึก " + Math.round(ft) + "°"}`;
    const tag = (NET.wx.stale && NET.wx.fetchedAt ? `แคช ${hm(NET.wx.fetchedAt)}` : "");
    wxCard = card("wx", `${wmeta?wmeta.icon:""}<span class="num">${Math.round(t2)}°</span>`, small,
      row("ลม", windV)+row("ชื้น", rh==null?"—":Math.round(rh)+"%")+row("ฝน", rn==null?"—":Math.round(rn)+"%"), tag, false);
  }

  const m = moonFor(b, vnow), pctM = Math.round(m.ph.frac*100);
  const mn = m.next ? `${({0:"จันทร์ดับ",90:"ครึ่งดวง",180:"เต็มดวง",270:"ครึ่งดวง"})[m.next.deg]} ${dShort.format(m.next.t)}` : "—";
  const moonCard = card("moon", `${moonSvg(m.ph.elong)}<span class="num">${pctM}%</span>`, phaseName(m.ph.elong),
    row("ขึ้น", m.rise?hhmm(m.rise):"ไม่มีวันนี้")+row("ตก", m.set?hhmm(m.set):"ไม่มีวันนี้")+row("ถัดไป", mn), "", false);
  el("summary").innerHTML = sunCard + wxCard + pmCard(now, viewing) + moonCard + pmPanel(now);
  el("seaCards").innerHTML = tideCard + (PLACE.tide ? moonCard : "");
  renderAlert(now); applyAtmosphere(now, sNow, wcode); renderHeroWx(now, {viewing, mode, t2, ft, wmeta, rhint: viewing?null:upcomingRain(now), p: mode==="run"?pmNow(now):null});
  renderWeek(now);
  renderTimeline(viewing ? null : now, b, s);
  if (mode==="sea") renderChart(now, b);
  document.querySelector('[aria-labelledby="h-tide"]').hidden = !PLACE.tide; el("tideTblSec").hidden = !PLACE.tide;
  el("tideSub").textContent = `สถานีเกาะสีชัง · ห่าง ${sk} กม. · เมตรจากระดับน้ำลงต่ำสุด`;
  document.querySelector('[aria-labelledby="h-sky"]').hidden = viewing; if (!viewing) renderSky(now);
  renderRun(now); renderRunNow(now);
  el("h-tide").textContent = viewing ? "ระดับน้ำ · "+dShort.format(vnow) : "ระดับน้ำวันนี้";
  el("h-tl").textContent = viewing ? "ไทม์ไลน์ · "+dShort.format(vnow) : "ไทม์ไลน์วันนี้";
  updateDayBar(now);
  renderSources();
}

function renderWeek(now){
  const box = el("weekBody");
  if (!box) return;
  const dly = NET.wx.data && NET.wx.data.daily;
  if (!dly || !Array.isArray(dly.time) || !dly.time.length) {
    box.innerHTML = `<p class="muted" style="padding:10px 4px">${NET.wx.status==="loading" ? "กำลังดึงพยากรณ์ 7 วัน…" : "ไม่มีข้อมูล (ดูข้อมูลและข้อจำกัด)"}</p>`;
    return;
  }
  const los = dly.temperature_2m_min || [], his = dly.temperature_2m_max || [];
  const validT = [...los, ...his].filter(v => v != null && isFinite(v));
  const minT = validT.length ? Math.min(...validT) : 0, maxT = validT.length ? Math.max(...validT) : 1;
  const span = Math.max(1, maxT - minT);
  const { today, viewing } = viewState(now), activeMs = viewing ? view : today;
  box.innerHTML = dly.time.map((dtStr, i) => {
    const [y, m, d] = dtStr.split("-").map(Number);
    const ms = Date.UTC(y, m-1, d) - BKK;
    const dLabel = i===0 ? "วันนี้" : i===1 ? "พรุ่งนี้" : fmtWdayShort.format(ms + 12*3600000);
    const dSub = dShort.format(ms + 12*3600000);
    const code = dly.weather_code && dly.weather_code[i];
    const meta = wxMeta(code, false);
    const rain = dly.precipitation_probability_max && dly.precipitation_probability_max[i];
    const lo = los[i], hi = his[i];
    const barL = (lo!=null && hi!=null) ? ((lo - minT)/span*100).toFixed(1) : 0;
    const barW = (lo!=null && hi!=null) ? Math.max(10, (hi - lo)/span*100).toFixed(1) : 0;
    const inRange = ms >= VIEW_MIN && ms <= VIEW_MAX;
    const act = ms === activeMs;
    const inner = `<span class="wday">${dLabel}<small class="num">${dSub}</small></span>
      <span class="wcond">${meta?meta.icon:""}<span>${meta?(meta.short||meta.label):"—"}</span></span>
      <span class="wrain num${rain!=null && rain<30?" low":""}">${rain!=null?DROP_SVG+Math.round(rain)+"%":"—"}</span>
      <span class="wtemp num"><span class="wlo">${lo!=null?Math.round(lo)+"°":"—"}</span><span class="wbar" aria-hidden="true"><i style="left:${barL}%;width:${barW}%"></i></span><span class="whi">${hi!=null?Math.round(hi)+"°":"—"}</span></span>`;
    return inRange
      ? `<button type="button" class="wrow${act?" act":""}" data-day="${ms}" aria-pressed="${act}">${inner}</button>`
      : `<div class="wrow">${inner}</div>`;
  }).join("");
}

function pct(ms, b){ return ((ms - dayStart(b))/DAYMS*100).toFixed(2); }
function renderTimeline(now, b, s){
  const parts = [];
  if (s.sunrise && s.sunset) {
    parts.push(`<span class="band day" style="left:${pct(s.sunrise,b)}%;width:${((s.sunset-s.sunrise)/DAYMS*100).toFixed(2)}%"></span>`);
    if (s.goldenMorningEnd) parts.push(`<span class="band gold" style="left:${pct(s.sunrise,b)}%;width:${((s.goldenMorningEnd-s.sunrise)/DAYMS*100).toFixed(2)}%"></span>`);
    if (s.goldenEveningStart) parts.push(`<span class="band gold" style="left:${pct(s.goldenEveningStart,b)}%;width:${((s.sunset-s.goldenEveningStart)/DAYMS*100).toFixed(2)}%"></span>`);
  }
  if (now!=null) parts.push(`<span class="now" style="left:${pct(now,b)}%"></span>`);
  el("track").innerHTML = parts.join("");
  const sn = sunFor(addDays(b,1));
  el("tlnote").innerHTML = ["อ่อน = กลางวัน", "เข้ม = golden hour" + (s.goldenEveningStart ? ` ${hhmm(s.goldenEveningStart)}–${hhmm(s.sunset)}` : ""), ...(s.dusk18&&sn.dawn18 ? [`ฟ้ามืดสนิท ${hhmm(s.dusk18)}–${hhmm(sn.dawn18)}`] : [])].map(x => `<span class="nw">${x}</span>`).join(" · ");
}

/* chart */
const CH = { x0:56, x1:704, y0:26, y1:200, W:720 };
let chartCtx = null;
function renderChart(now, b){
  const svg = el("chart"), ds = dayStart(b), de = ds + DAYMS;
  const cw = Math.round(svg.parentElement.clientWidth - 16) || 720;
  CH.W = Math.min(Math.max(cw, 300), 720); CH.x0 = CH.W < 500 ? 34 : 56; CH.x1 = CH.W - 16;
  svg.setAttribute("viewBox", `0 0 ${CH.W} 260`);
  const narrow = CH.W < 500;
  if (!tideCovers(ds + 12*3600000)) { chartCtx = null;
    svg.setAttribute("aria-label","กราฟระดับน้ำ ไม่มีข้อมูลสำหรับวันนี้");
    svg.innerHTML = `<text class="msg" x="${CH.W/2}" y="110" text-anchor="middle">ไม่มีตารางน้ำสำหรับวันนี้</text><text x="${CH.W/2}" y="132" text-anchor="middle">มีเฉพาะปี ${YEARS_TXT}</text>`;
    el("tideTable").innerHTML = ""; return; }
  const pts = []; for (let t = ds; t <= de; t += 600000) { const h = levelAt(t); pts.push({t, h}); }
  const hs = pts.map(p=>p.h).filter(h=>h!=null);
  let lo = Math.floor(Math.min(...hs)*2)/2 - 0.0, hi = Math.ceil(Math.max(...hs)*2)/2; if (hi-lo < 1.5) hi = lo+1.5;
  lo = Math.max(0, lo);
  const X = t => CH.x0 + (t-ds)/DAYMS*(CH.x1-CH.x0), Y = h => CH.y1 - (h-lo)/(hi-lo)*(CH.y1-CH.y0);
  chartCtx = { ds, X, Y, lo, hi };
  let d = "", seg = false, area = "";
  pts.forEach(p => { if (p.h==null) { seg=false; return; } d += (seg?"L":"M")+X(p.t).toFixed(1)+" "+Y(p.h).toFixed(1); seg=true; });
  const first = pts.find(p=>p.h!=null), last = [...pts].reverse().find(p=>p.h!=null);
  area = d + `L${X(last.t).toFixed(1)} ${CH.y1}L${X(first.t).toFixed(1)} ${CH.y1}Z`;
  let grid = "", ylab = "";
  for (let v = lo; v <= hi+1e-9; v += 0.5) { const y = Y(v).toFixed(1);
    grid += `<line x1="${CH.x0}" y1="${y}" x2="${CH.x1}" y2="${y}"/>`;
    if (Number.isInteger(v)) ylab += `<text x="${CH.x0-8}" y="${(+y+4)}" text-anchor="end" class="num">${v.toFixed(1)}</text>`; }
  let xlab = ""; for (let h = 0; h <= 24; h += (narrow?6:4)) xlab += `<text x="${X(ds+h*3600000)}" y="${CH.y1+22}" text-anchor="middle" class="num">${pad(h)}:00</text>`;
  const evs = EV.filter(e=>e.t>=ds && e.t<=de && e.kind);
  const marks = evs.map(e => { const x = X(e.t), y = Y(e.h), up = e.kind==="H";
    const anchor = x>CH.x1-50?"end":x<CH.x0+50?"start":"middle";
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" class="pt"/><text x="${x.toFixed(1)}" y="${(y+(up?-10:20)).toFixed(1)}" text-anchor="${anchor}" class="num lab">${hhmm(e.t)}${narrow?"":" · "+e.h.toFixed(2)}</text>`; }).join("");
  const nowMs = now, curH = levelAt(nowMs);
  const nowEl = (nowMs>=ds && nowMs<de && curH!=null) ? `<line x1="${X(nowMs).toFixed(1)}" y1="${CH.y0}" x2="${X(nowMs).toFixed(1)}" y2="${CH.y1}" class="nowline"/><circle cx="${X(nowMs).toFixed(1)}" cy="${Y(curH).toFixed(1)}" r="5" class="nowdot"/>` : "";
  svg.setAttribute("aria-label", `กราฟระดับน้ำ 24 ชั่วโมง เกาะสีชัง วันที่ ${b.d}/${b.m}/${b.y+543} ต่ำสุด ${Math.min(...hs).toFixed(2)} สูงสุด ${Math.max(...hs).toFixed(2)} เมตร`);
  svg.innerHTML = `<defs><linearGradient id="tideGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="var(--teal)" stop-opacity=".30"/><stop offset="100%" stop-color="var(--teal)" stop-opacity="0"/></linearGradient></defs><g class="grid">${grid}</g><g>${ylab}</g><text x="${CH.x0}" y="${CH.y0-8}" text-anchor="start">เมตร</text><g>${xlab}</g>
    <path d="${area}" class="area"/><path d="${d}" class="line"/>${nowEl}<g>${marks}</g>
    <g id="hov" visibility="hidden"><line id="hovl" y1="${CH.y0}" y2="${CH.y1}" class="hovline"/><circle id="hovc" r="4" class="hovdot"/><text id="hovt" class="num hovtxt" text-anchor="middle" y="${CH.y0-6}"></text></g>
    <rect id="hit" x="${CH.x0}" y="${CH.y0-10}" width="${CH.x1-CH.x0}" height="${CH.y1-CH.y0+20}" fill="transparent"/>`;
  el("tideTable").innerHTML = EV.filter(e=>e.t>=ds && e.t<de).map(e=>`<tr><td class="num">${hhmm(e.t)}</td><td class="num">${e.h.toFixed(2)}</td><td>${e.kind==="H"?"สูงสุด":e.kind==="L"?"ต่ำสุด":"ไม่ระบุ"}</td></tr>`).join("");
}
function hover(ev){
  if (!chartCtx) return; const svg = el("chart"), r = svg.getBoundingClientRect();
  const vx = (ev.clientX - r.left)/r.width*CH.W; const t = chartCtx.ds + Math.min(Math.max((vx-CH.x0)/(CH.x1-CH.x0),0),1)*DAYMS;
  const h = levelAt(t); const g = el("hov"); if (!g) return;
  if (h==null) { g.setAttribute("visibility","hidden"); return; }
  const x = chartCtx.X(t).toFixed(1);
  el("hovl").setAttribute("x1",x); el("hovl").setAttribute("x2",x);
  el("hovc").setAttribute("cx",x); el("hovc").setAttribute("cy",chartCtx.Y(h).toFixed(1));
  const tx = el("hovt"); tx.setAttribute("x", Math.min(Math.max(+x,CH.x0+60),CH.x1-60)); tx.textContent = `${hhmm(t)} · ≈${h.toFixed(2)} ม.`;
  g.setAttribute("visibility","visible");
}
function renderSources(){
  el("srcBody").innerHTML = Object.entries(state).map(([k,s])=>
    `<tr><td data-l="ข้อมูล">${s.title}</td><td data-l="แหล่ง">${s.source}</td><td data-l="ประเภท">${s.kind}</td><td data-l="สถานะ">${s.status==="live" ? STATUS_NOTE[k] : s.status==="net" ? netStatus(s.net) : "ยังไม่เชื่อมต่อ<br>(Phase "+s.phase+")"}</td></tr>`).join("");
  el("updated").textContent = "เมฆ/ฝุ่น: "+fetchedTxt()+" · ตารางน้ำ: ไฟล์ของกรมฯ สร้างเมื่อ 10 ก.ค. 2568 (ฝังในหน้า) · พระอาทิตย์/ดวงจันทร์: คำนวณตอนเปิดหน้า";
}

/* ---------- sky / clouds / weather (Open-Meteo forecast, fetched in the browser) ---------- */
const urlWx = () => `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}&timezone=Asia%2FBangkok&forecast_days=7&hourly=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability,apparent_temperature,relative_humidity_2m,uv_index&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max`;
const urlAq = () => `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}&timezone=Asia%2FBangkok&forecast_days=2&hourly=pm2_5,pm10`;
const locKey = () => HERE.lat+","+HERE.lon;
const NET = { wx:{status:"loading"}, aq:{status:"loading"} };
const REFRESH = 30*60e3;
function errMsg(e){ if (e && e.name==="AbortError") return "หมดเวลา (10 วินาที)"; if (e instanceof TypeError) return "เชื่อมต่อไม่ได้ (ออฟไลน์ / ถูกบล็อก / CORS)"; return (e && e.message) || "ไม่ทราบสาเหตุ"; }

function saveNetCache(){
  if (HERE.lat == null) return;
  try{
    localStorage.setItem("bco-net-cache", JSON.stringify({
      loc: locKey(),
      wx: NET.wx.data ? { data: NET.wx.data, fetchedAt: NET.wx.fetchedAt } : null,
      aq: NET.aq.data ? { data: NET.aq.data, fetchedAt: NET.aq.fetchedAt } : null
    }));
  }catch(e){}
}
function loadNetCache(lk){
  try{
    const c = JSON.parse(localStorage.getItem("bco-net-cache") || "null");
    return c && c.loc === lk ? c : null;
  }catch(e){ return null; }
}

async function fetchJson(url, needKey){
  const ctl = new AbortController(), to = setTimeout(()=>ctl.abort(), 10000);
  let res; try{ res = await fetch(url, {signal:ctl.signal}); } finally { clearTimeout(to); }
  if (!res.ok) { let why=""; try{ why = (await res.json()).reason||""; }catch(e){} throw new Error("HTTP "+res.status+(why?" · "+why:"")); }
  const j = await res.json();
  if (!j || !j.hourly || !Array.isArray(j.hourly.time) || !Array.isArray(j.hourly[needKey])) throw new Error("รูปแบบข้อมูลไม่ตรงที่คาดไว้");
  return j; }
async function load(){
  if (HERE.lat==null) return;
  const myPlace = locKey();
  await Promise.all([[urlWx(),"cloud_cover_low","wx"],[urlAq(),"pm2_5","aq"]].map(async ([u,k,n]) => {
    if (!navigator.onLine && NET[n].data) { NET[n].stale = true; return; }
    try{
      const d = await fetchJson(u,k);
      if (myPlace === locKey()) NET[n] = { status:"ok", data: d, fetchedAt:Date.now(), stale: !navigator.onLine };
    } catch(e){
      if (myPlace === locKey()) {
        if (NET[n].data) NET[n] = { status:"ok", data: NET[n].data, fetchedAt: NET[n].fetchedAt, stale:true, err: errMsg(e) };
        else NET[n] = { status:"error", err: errMsg(e) };
      }
    }
  }));
  if (myPlace === locKey() && navigator.onLine) saveNetCache();
  renderData(Date.now());
}
const fx = (v,n) => v==null||isNaN(v) ? "—" : Number(v).toFixed(n);
const hm = ms => hhmm(ms);
const whyNone = () => NET.wx.status==="loading" ? "กำลังดึง" : NET.wx.err || (NET.wx.data ? "แหล่งตอบแต่ไม่มีค่าเมฆที่เวลาตก (null)" : "—");
function fetchedTxt(){ const n = NET.wx; return n.fetchedAt ? "ดึงเมื่อ "+hm(n.fetchedAt)+(n.stale?" (แคชออฟไลน์)":"") : n.status==="loading" ? "กำลังดึง" : "ยังไม่ได้ข้อมูล"; }
function km(a,b,c,d){ const R=6371, r=Math.PI/180, dl=(c-a)*r, dn=(d-b)*r, x=Math.sin(dl/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin(dn/2)**2; return 2*R*Math.asin(Math.sqrt(x)); }
function netStatus(k){ const n = NET[k], d = n.data;
  if (n.status==="loading") return "กำลังดึงข้อมูล…";
  if (n.status==="error") return `เชื่อมต่อไม่ได้: ${esc(n.err)}`;
  const grid = d && d.latitude!=null ? `<br>จุดกริดที่แหล่งตอบ ${fx(d.latitude,2)}°N ${fx(d.longitude,2)}°E (ห่างจุดอ้างอิง ${fx(km(LOCATION.lat,LOCATION.lon,d.latitude,d.longitude),1)} กม.)` : "";
  if (n.stale) return `ข้อมูลแคชเมื่อ ${n.fetchedAt?hm(n.fetchedAt):"—"} (ออฟไลน์${n.err?": "+esc(n.err):""})${grid}`;
  return `เชื่อมต่อแล้ว · ${n.fetchedAt?"ดึงเมื่อ "+hm(n.fetchedAt):""}${grid}`; }

/* value of an hourly series at time ms (linear between hours); null if outside data */
function hourlyAt(h, name, ms){ const b = bkk(ms), k = (hh)=>`${key(b)}T${pad(hh)}:00`, hr = Math.floor(b.min/60), f = (b.min%60)/60;
  const i = h.time.indexOf(k(hr)); if (i<0) return null; const arr = h[name]; if (!arr) return null; const a = arr[i], c = arr[i+1];
  if (a==null) return null; return (c==null||f===0) ? a : a*(1-f)+c*f; }
/* discrete lookup for categorical hourly fields such as weather_code */
function hourlyCodeAt(h, ms){ if (!h || !Array.isArray(h.weather_code)) return null;
  const b = bkk(ms), hr = Math.floor(b.min/60), i = h.time.indexOf(`${key(b)}T${pad(hr)}:00`);
  return i>=0 && h.weather_code[i]!=null ? h.weather_code[i] : null; }

/* Heuristic sunset-colour score 1..5 from cloud layers at sunset. Rules are the app's own (folk rules of thumb), NOT validated against photos. */
function skyScore(low, mid, high, rain){
  const x = Math.min(100, high + 0.7*mid);                       // cloud that can catch coloured light
  const catchPts = x<=10 ? 1 : x<=40 ? 1+4*(x-10)/30 : x<=70 ? 5 : 5-3*(x-70)/30;
  const lowPen = Math.min(3, Math.max(0,(low-20)/60*3));          // low cloud blocks the sun / horizon
  const rainPen = rain==null ? 0 : rain>60 ? 1 : rain>30 ? 0.5 : 0;
  return Math.round(Math.min(5, Math.max(1, catchPts - lowPen - rainPen))); }
const SKY_LABEL = {1:"ไม่น่าสนใจ",2:"เฉย ๆ",3:"พอใช้",4:"น่าลอง",5:"น่าไปมาก"};
const stars = sc => "★".repeat(sc) + "☆".repeat(5-sc);
function skyReason(low, mid, high){
  const p=[]; if (high>=20) p.push(`เมฆสูง ${Math.round(high)}% ช่วยรับแสงสี`); if (mid>=20) p.push(`เมฆกลาง ${Math.round(mid)}%`);
  if (high<10 && mid<10) p.push("แทบไม่มีเมฆสูง/กลาง ฟ้าจะเรียบ");
  if (low>=50) p.push(`เมฆต่ำ ${Math.round(low)}% อาจบังตะวัน`); else if (low<20) p.push("เมฆต่ำน้อย ไม่บังขอบฟ้า");
  return p.map(x => `<span class="nw">${x}</span>`).join(" · "); }
function skyFor(day, sunsetMs){ const d = NET.wx.data; if (!d || !sunsetMs) return null; const h = d.hourly;
  const low = hourlyAt(h,"cloud_cover_low",sunsetMs), mid = hourlyAt(h,"cloud_cover_mid",sunsetMs), high = hourlyAt(h,"cloud_cover_high",sunsetMs), tot = hourlyAt(h,"cloud_cover",sunsetMs), rain = hourlyAt(h,"precipitation_probability",sunsetMs);
  if (low==null||mid==null||high==null) return null;
  const sc = skyScore(low,mid,high,rain); return { day, t:sunsetMs, low, mid, high, tot, rain, sc }; }
function skyDays(now){ const b = bkk(now), s = sunFor(b); return [{ n:0, b, sunset:s.sunset, sky: skyFor(0, s.sunset) }]; }
function bar(label, v, cls){ return `<div class="lyr"><span>${label}</span><span class="bar" role="img" aria-label="${label} ${Math.round(v)}%"><i class="${cls}" style="width:${Math.max(0,Math.min(100,v)).toFixed(0)}%"></i></span><span class="num">${Math.round(v)}%</span></div>`; }
/* hourly cloud layers 16:00-19:00 today (model values as returned; nothing derived) */
function cloudHours(now, sunsetMs){ const d = NET.wx.data; if (!d) return ""; const h = d.hourly, k = key(bkk(now)), sh = sunsetMs ? Math.floor(bkk(sunsetMs).min/60) : -1, cols = [];
  for (let hr = 16; hr <= 19; hr++) { const i = h.time.indexOf(`${k}T${pad(hr)}:00`); if (i<0) continue;
    const hi = h.cloud_cover_high[i], mi = h.cloud_cover_mid[i], lo = h.cloud_cover_low[i]; if (hi==null||mi==null||lo==null) continue;
    const br = (v,c) => `<i class="${c}" style="height:${Math.max(3,Math.min(100,v)).toFixed(0)}%"></i>`;
    cols.push(`<div class="hc${hr===sh?" sn":""}" role="img" aria-label="${pad(hr)}:00 เมฆสูง ${Math.round(hi)}% กลาง ${Math.round(mi)}% ต่ำ ${Math.round(lo)}%"><div class="cb">${br(hi,"hi")}${br(mi,"mid")}${br(lo,"lo")}</div><span class="num">${pad(hr)}:00</span></div>`); }
  if (!cols.length) return "";
  return `<div class="hrs"><div class="hrstop"><span class="muted">เมฆรายชั่วโมง</span><span class="lg"><i class="hi"></i>สูง<i class="mid"></i>กลาง<i class="lo"></i>ต่ำ</span></div><div class="hcols">${cols.join("")}</div></div>`; }
function renderSky(now){
  const d = skyDays(now)[0], past = d.sunset && d.sunset < now, grow = !skyAnimated && d.sky ? " grow" : "";
  const head = `<h3>วันนี้ · ตก ${d.sunset?hhmm(d.sunset):"—"}${past?' <span class="muted">(ผ่านแล้ว)</span>':""}</h3>`;
  if (!d.sky) { el("skyBody").innerHTML = `<div class="skyday">${head}<p class="muted">${NET.wx.status==="loading"?"กำลังดึงข้อมูลเมฆ…":"ไม่มีข้อมูลเมฆ ("+whyNone()+")"}</p></div>`; return; }
  const k = d.sky; skyAnimated = true;
  el("skyBody").innerHTML = `<div class="skyday${past?" past":""}${grow}">${head}
      <p class="score"><span class="stars" aria-hidden="true">${stars(k.sc)}</span> <b>${SKY_LABEL[k.sc]}</b> <span class="muted num">(${k.sc}/5)</span></p>
      <p class="muted">${skyReason(k.low,k.mid,k.high)}${k.rain!=null&&k.rain>=30?` · โอกาสฝน ${Math.round(k.rain)}%`:""}</p>
      <div class="lyrs">${bar("เมฆสูง",k.high,"hi")}${bar("เมฆกลาง",k.mid,"mid")}${bar("เมฆต่ำ",k.low,"lo")}</div>${cloudHours(now, d.sunset)}</div>`;
}

/* running strip: next 24 h, model values as returned (nothing derived except the night shading from computed twilight) */
function renderRun(now){
  const wx = NET.wx.data && NET.wx.data.hourly, aq = null, box = el("runBody");
  if (!wx) { box.innerHTML = `<p class="muted">${NET.wx.status==="loading" ? "กำลังดึงข้อมูล…" : "ไม่มีข้อมูล (ดูข้อมูลและข้อจำกัด)"}</p>`; return; }
  const at = (h, name, i) => (h && Array.isArray(h[name]) && i>=0 && h[name][i]!=null) ? h[name][i] : null;
  const t0 = Math.floor(now/3600000)*3600000, cols = [];
  for (let k = 0; k < 24; k++) { const t = t0 + k*3600000, b = bkk(t), hr = Math.floor(b.min/60), ts = `${key(b)}T${pad(hr)}:00`, sn = sunFor(b), mid = t + 1800000;
    const iw = wx ? wx.time.indexOf(ts) : -1, ia = aq ? aq.time.indexOf(ts) : -1;
    cols.push({ hr, newDay: hr===0 && k>0, night: (sn.dawn6 && mid < sn.dawn6) || (sn.dusk6 && mid > sn.dusk6),
      pm: at(aq,"pm2_5",ia), ft: at(wx,"apparent_temperature",iw), rh: at(wx,"relative_humidity_2m",iw), uv: at(wx,"uv_index",iw), rain: at(wx,"precipitation_probability",iw) }); }
  const f0 = v => v==null ? "—" : Math.round(v), f1 = v => v==null ? "—" : (Math.round(v*10)/10).toString();
  const cell = (c, v, cls) => `<td class="${c.night?"nt ":""}${c.newDay?"nd ":""}${cls||""}">${v}</td>`;
  const trow = (label, fn, cls) => `<tr><th scope="row">${label}</th>${cols.map(c => cell(c, fn(c), cls && cls(c))).join("")}</tr>`;
  box.innerHTML = `<div class="runscroll" tabindex="0" role="region" aria-label="สภาพอากาศรายชั่วโมงสำหรับวิ่ง เลื่อนดูได้">
    <table class="runtbl"><thead><tr><th scope="col"><span class="sr">ชั่วโมง</span></th>${cols.map((c,i) => `<th scope="col" class="${c.night?"nt ":""}${c.newDay?"nd ":""}${i===0?"cur":""}">${pad(c.hr)}${c.newDay?"<small>พรุ่งนี้</small>":i===0?"<small>ตอนนี้</small>":""}</th>`).join("")}</tr></thead><tbody>
    ${trow("รู้สึก °C", c => f0(c.ft), c => c.ft==null?"":c.ft>=40?"hot":c.ft>=35?"warn":"")}
    ${trow("ชื้น %", c => f0(c.rh))}
    ${trow("UV", c => f1(c.uv), c => c.uv==null?"":c.uv>=8?"hot":c.uv>=6?"warn":"")}
    ${trow("ฝน %", c => f0(c.rain), c => c.rain!=null && c.rain>=50 ? "rain" : "")}
    </tbody></table></div>
    <p class="muted runnote"><span class="nw"><i class="sw nt"></i>ฟ้ามืด</span> <span class="nw"><i class="sw warn"></i>ร้อน ≥35° / UV ≥6</span> <span class="nw"><i class="sw hot"></i>ร้อนจัด ≥40° / UV ≥8</span> <span class="nw"><i class="sw rain"></i>ฝน ≥50%</span></p>`;
}

/* run mode: current values (model, interpolated to now) + light phases (computed) */
function renderRunNow(now){
  const wx = NET.wx.data && NET.wx.data.hourly, p = pmNow(now), s = sunFor(bkk(now));
  const g = n => wx ? hourlyAt(wx, n, now) : null;
  const ft = g("apparent_temperature"), rh = g("relative_humidity_2m"), uv = g("uv_index"), rain = g("precipitation_probability");
  const hd = (t,c) => `<h2><i style="background:${c}"></i>${t}</h2>`;
  const pmC = p ? `<article class="sum" aria-label="ฝุ่น PM2.5">${hd("ฝุ่น PM2.5","var(--ink-3)")}<p class="big"><span class="num">${Math.round(p.v25)}</span><span class="unit">µg/m³</span></p><p class="small"><i class="dot" style="background:${p.bd[2]}"></i>${p.bd[1]}</p><dl>${row("PM10", p.v10==null?"—":Math.round(p.v10))}</dl></article>`
    : `<article class="sum" aria-label="ฝุ่น PM2.5">${hd("ฝุ่น PM2.5","var(--ink-3)")}<p class="big na">${NET.aq.status==="loading"?"กำลังดึง…":"ไม่มีข้อมูล"}</p><p class="small"></p><dl></dl><span class="tag"></span></article>`;
  const wxC = `<article class="sum" aria-label="อากาศ">${hd("อากาศ","var(--sun)")}<p class="big${ft==null?" na":""}">${ft==null?(NET.wx.status==="loading"?"กำลังดึง…":"ไม่มีข้อมูล"):`<span class="num">${Math.round(ft)}°</span>`}</p><p class="small">${ft==null?"":"รู้สึกเหมือน"}</p><dl>${row("ชื้น", rh==null?"—":Math.round(rh)+"%")}${row("UV", uv==null?"—":(Math.round(uv*10)/10))}${row("ฝน", rain==null?"—":Math.round(rain)+"%")}</dl></article>`;
  const T = (a,b) => a!=null && b!=null && now>=a && now<b;
  const phase = T(s.dawn6,s.sunrise) ? "แสงแรกแล้ว" : T(s.sunrise,s.sunset) ? "กลางวัน" : T(s.sunset,s.dusk6) ? "แสงสุดท้าย" : "ฟ้ามืด";
  const t = v => v ? hhmm(v) : "—";
  const lightC = `<article class="sum wide" aria-label="แสง">${hd("แสง","var(--moon)")}<p class="big">${phase}</p><div class="lights"><div><small>แสงแรก</small><b class="num">${t(s.dawn6)}</b></div><div><small>ขึ้น</small><b class="num">${t(s.sunrise)}</b></div><div><small>ตก</small><b class="num">${t(s.sunset)}</b></div><div><small>แสงสุดท้าย</small><b class="num">${t(s.dusk6)}</b></div></div></article>`;
  el("runNow").innerHTML = pmC + wxC + lightC;
  el("runPm").innerHTML = pmChartHtml(now);
}

/* PM: Thai PCD bands for PM2.5 (24-h standard, in force 1 Jun 2023). Model value is hourly, so bands are a rough guide only. */
const PM_BANDS = [[15,"ดีมาก","#3b9ae1"],[25,"ดี","#3fb36b"],[37.5,"ปานกลาง","#e0b000"],[75,"เริ่มมีผลต่อสุขภาพ","#f08a24"],[Infinity,"มีผลต่อสุขภาพ","#e5484d"]];
function pmNow(now){ const n = NET.aq, h = n.data && n.data.hourly; if (!h) return null; const v25 = hourlyAt(h,"pm2_5",now); if (v25==null) return null;
  return { v25, v10: hourlyAt(h,"pm10",now), bd: PM_BANDS.find(x => v25 <= x[0]) }; }
function pmCard(now, viewing){ const n = NET.aq, p = pmNow(now);
  if (!p) return card("pm", n.status==="loading" ? "กำลังดึง…" : "ไม่มีข้อมูล", "", "", n.status==="error" ? "ดึงไม่ได้ · ดูข้อมูลและข้อจำกัด" : n.status==="ok" ? "ไม่มีค่าที่เวลานี้" : "", true);
  return card("pm", `<span class="num">${Math.round(p.v25)}</span><span class="unit">µg/m³</span>`, `PM2.5 · <i class="dot" style="background:${p.bd[2]}"></i>${p.bd[1]}`,
    row("PM10", p.v10==null?"—":Math.round(p.v10)), `${viewing?"ค่าตอนนี้ · ":""}แตะดูกราฟ <span class="chev${pmOpen?" up":""}" aria-hidden="true"></span>`, false); }
const PM_ALERT = 37.5;
function renderAlert(now){
  const { viewing } = viewState(now), mode = document.body.dataset.mode, items = [];
  if (!navigator.onLine || NET.wx.stale || NET.aq.stale) {
    const ts = Math.max(NET.wx.fetchedAt||0, NET.aq.fetchedAt||0);
    items.push(`<div class="alert" role="status" style="--c:var(--ink-3)"><b>โหมดออฟไลน์</b> · ${ts ? "แสดงข้อมูลล่าสุดเมื่อ "+hm(ts) : "ยังไม่มีแคชพยากรณ์"} (พระอาทิตย์/จันทร์/น้ำคำนวณในเครื่อง)</div>`);
  }
  const p = pmNow(now);
  if (p && p.v25 > PM_ALERT) items.push(`<div class="alert" role="status" style="--c:${p.bd[2]}"><b>ฝุ่น PM2.5 ${Math.round(p.v25)} µg/m³</b> · ${p.bd[1]}</div>`);
  if (!viewing && mode !== "sea") {
    const r = upcomingRain(now);
    if (r) items.push(`<div class="alert" role="status" style="--c:var(--sky)"><b>${r.isNow?"มีโอกาสฝนช่วงนี้":"อาจมีฝนใน 3 ชม."}</b> · โอกาสฝน ${Math.round(r.prob)}%${r.isNow?"":" ช่วง "+pad(r.hr)+":00"}</div>`);
  }
  if (mode === "run" && NET.wx.data && NET.wx.data.hourly) {
    const wx = NET.wx.data.hourly, ft = hourlyAt(wx, "apparent_temperature", now), uv = hourlyAt(wx, "uv_index", now);
    if (ft != null && ft >= 35) {
      items.push(ft >= 40
        ? `<div class="alert" role="status" style="--c:#e5484d"><b>ร้อนจัด รู้สึก ${Math.round(ft)}°C</b> · ระวังโรคลมแดด ลดความหนัก/พักบ่อย</div>`
        : `<div class="alert" role="status" style="--c:#f08a24"><b>อากาศร้อน รู้สึก ${Math.round(ft)}°C</b> · ดื่มน้ำให้เพียงพอ</div>`);
    }
    if (uv != null && uv >= 6) {
      const uv1 = Math.round(uv*10)/10;
      items.push(uv >= 8
        ? `<div class="alert" role="status" style="--c:#e5484d"><b>UV สูงมาก (${uv1})</b> · เลี่ยงแดดจ้า/ทากันแดด</div>`
        : `<div class="alert" role="status" style="--c:#f08a24"><b>UV สูง (${uv1})</b> · ใส่หมวก/ทากันแดด</div>`);
    }
  }
  el("alert").innerHTML = items.join("");
}

/* 48 hourly bars (today + tomorrow) from the model with dashed warning lines at the Thai PCD level edges; tap/hover a bar for its value */
let pmSeries = [];
function pmChartHtml(now){
  const h = NET.aq.data && NET.aq.data.hourly; pmSeries = [];
  if (!h) return `<p class="muted">ยังไม่มีข้อมูลรายชั่วโมง</p>`;
  const today = key(bkk(now));
  h.time.forEach((t,i) => { const v = h.pm2_5[i]; if (v!=null) pmSeries.push({ i, t, v, day: t.slice(0,10)===today ? "วันนี้" : "พรุ่งนี้" }); });
  if (!pmSeries.length) return `<p class="muted">ไม่มีค่ารายชั่วโมง</p>`;
  const W = 336, H = 100, bw = W/h.time.length, mx = Math.max(45, Math.max(...pmSeries.map(x=>x.v))*1.08), nowI = h.time.indexOf(`${today}T${pad(bkk(now).min/60|0)}:00`), yv = v => (H - v/mx*H).toFixed(1);
  const okBg = pmSeries.filter(x => x.v <= 25).map(x => `<rect class="pmok" x="${(x.i*bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}"/>`).join("");
  const bars = pmSeries.map(x => { const hh = Math.max(2, x.v/mx*H), bd = PM_BANDS.find(b => x.v <= b[0]);
    return `<rect x="${(x.i*bw+.5).toFixed(1)}" y="${(H-hh).toFixed(1)}" width="${(bw-1).toFixed(1)}" height="${hh.toFixed(1)}" rx="1.5" fill="${bd[2]}" opacity="${x.i===nowI?1:.72}"/>`
         + `<rect class="pmhit" data-i="${pmSeries.indexOf(x)}" x="${(x.i*bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}" fill="transparent"/>`; }).join("");
  const lines = PM_BANDS.slice(0,-1).map((b,k) => b[0] < mx ? `<line x1="0" x2="${W}" y1="${yv(b[0])}" y2="${yv(b[0])}" stroke="${PM_BANDS[k+1][2]}" class="pmg"/><text x="${W-1}" y="${(+yv(b[0])-2).toFixed(1)}" text-anchor="end" class="pmt">${b[0]}</text>` : "").join("");
  const ticks = [0,12,24,36].filter(i => i < h.time.length).map(i => `<text x="${(i*bw).toFixed(1)}" y="${H+14}" class="pmt">${h.time[i].slice(11,16)}</text>`).join("");
  const peak = pmSeries.reduce((a,b) => b.v > a.v ? b : a);
  return `<div class="pmbox"><p class="pmhead"><b>PM2.5 รายชั่วโมง</b> <span class="muted">วันนี้ · พรุ่งนี้ (µg/m³)</span></p>
    <svg viewBox="0 0 ${W} ${H+20}" class="pmsvg" role="img" aria-label="PM2.5 รายชั่วโมง วันนี้และพรุ่งนี้ สูงสุด ${Math.round(peak.v)} เวลา ${peak.t.slice(11,16)}">${okBg}${bars}${lines}${ticks}</svg>
    <p class="muted pmkey"><i class="sw ok"></i>≤ 25 · เส้นประ = ขอบแต่ละระดับ</p>
    <p class="pmread num" aria-live="polite">${pmReadTxt(peak, true)}</p></div>`; }
function pmPanel(now){ return `<div id="pmMore" class="pmmore${pmOpen?" open":""}"><div>${pmChartHtml(now)}</div></div>`; }
function pmReadTxt(x, isPeak){ const bd = PM_BANDS.find(b => x.v <= b[0]); return `<span class="nw">${isPeak?"สูงสุด · ":""}${x.day} ${x.t.slice(11,16)}</span> · <span class="nw">PM2.5 ${Math.round(x.v)}</span> · <span class="nw"><i class="dot" style="background:${bd[2]}"></i>${bd[1]}</span>`; }
function pmPick(ev){ const r = ev.target.closest && ev.target.closest(".pmhit"); if (!r) return; const x = pmSeries[+r.dataset.i], o = r.closest(".pmbox"); if (x && o) o.querySelector(".pmread").innerHTML = pmReadTxt(x, false); }
el("runPm").addEventListener("click", pmPick); el("runPm").addEventListener("pointermove", pmPick);
function togglePm(){ pmOpen = !pmOpen; const m = el("pmMore"), c = document.querySelector('.sum[data-id="pm"]');
  if (m) m.classList.toggle("open", pmOpen); if (c) { c.setAttribute("aria-expanded", pmOpen); const v = c.querySelector(".chev"); if (v) v.classList.toggle("up", pmOpen); } }
el("summary").addEventListener("click", ev => { if (ev.target.closest(".pmhit")) { pmPick(ev); return; } if (ev.target.closest('.sum[data-id="pm"]')) togglePm(); });
el("summary").addEventListener("pointermove", pmPick);
el("summary").addEventListener("keydown", ev => { if ((ev.key==="Enter"||ev.key===" ") && ev.target.matches && ev.target.matches('.sum[data-id="pm"]')) { ev.preventDefault(); togglePm(); } });
el("weekBody").addEventListener("click", ev => { const btn = ev.target.closest && ev.target.closest("button.wrow[data-day]"); if (btn) setView(+btn.dataset.day); });

/* hero tint follows the computed sun phase (decorative; from sunrise/sunset calculation only) */
function applyAtmosphere(now, s, wcode){ const T = (a,b) => a!=null && b!=null && now>=a && now<b; let sky = "night";
  if (T(s.dawn6, s.sunrise)) sky = "dawn";
  else if (T(s.sunrise, s.goldenMorningEnd) || T(s.goldenEveningStart, s.sunset)) sky = "golden";
  else if (T(s.goldenMorningEnd, s.goldenEveningStart)) sky = "clear-day";
  else if (T(s.sunset, s.dusk6)) sky = "dusk";
  if (wcode != null) { const c = Number(wcode);
    if (c >= 95) sky = "storm";
    else if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) sky = "rain";
    else if (sky !== "night" && (c === 3 || c === 45 || c === 48)) sky = "cloudy";
    else if (sky === "clear-day" && (c === 1 || c === 2)) sky = "partly-day"; }
  document.documentElement.dataset.sky = sky; }
function renderHeroWx(now, o){ const h = el("heroWx"); if (!h) return;
  if (o.viewing || o.t2 == null) { h.innerHTML = ""; h.hidden = true; return; }
  h.hidden = false;
  const sub = [o.wmeta ? o.wmeta.label : "", o.ft != null ? "รู้สึก " + Math.round(o.ft) + "°" : ""].filter(Boolean).join(" · ");
  const rain = o.rhint ? `<p class="hwx-sub">โอกาสฝน ${Math.round(o.rhint.prob)}%${o.rhint.isNow ? " ช่วงนี้" : " ช่วง " + pad(o.rhint.hr) + ":00"}</p>` : "";
  h.innerHTML = `<div class="hwx-top">${o.wmeta ? o.wmeta.icon : ""}<span class="hwx-temp num">${Math.round(o.t2)}<small>°C</small></span></div><p class="hwx-sub">${sub}</p>${rain}`; }

/* location: GPS + Place Search + Pinned Places */
const coordTxt = () => `${HERE.lat.toFixed(2)}°N ${HERE.lon.toFixed(2)}°E`;
function savePins(){ try{ localStorage.setItem("bco-pins", JSON.stringify(PINS)); }catch(e){} }
function setLocUi(){
  const has = HERE.lat != null;
  el("locName").textContent = has ? (HERE.name || coordTxt()) : "";
  el("locBtn").classList.toggle("on", has && HERE.mode === "gps");
  el("searchBtn").classList.toggle("on", has && HERE.mode === "pick");
  const pb = el("pinBtn");
  pb.hidden = !has;
  if (has) {
    const pinned = PINS.some(p => sameLoc(p, HERE));
    pb.setAttribute("aria-pressed", pinned ? "true" : "false");
    pb.textContent = pinned ? "★" : "☆";
    pb.setAttribute("aria-label", pinned ? "เลิกปักหมุดสถานที่นี้" : "ปักหมุดสถานที่นี้");
  }
  const strip = el("pins");
  strip.hidden = !PINS.length;
  strip.innerHTML = PINS.map((p, i) => `<button type="button" class="pinchip${has && sameLoc(p, HERE)?" on":""}" data-i="${i}" role="listitem">${esc(p.name)}</button>`).join("");
}

function selectPlace(p){
  const lat = Math.round(p.lat*100)/100, lon = Math.round(p.lon*100)/100;
  const mode = p.mode === "gps" ? "gps" : "pick";
  const moved = HERE.lat==null || !sameLoc(HERE, { lat, lon });
  HERE.mode = mode; HERE.lat = lat; HERE.lon = lon;
  if (mode === "gps") {
    HERE.fixAt = Date.now();
    HERE.name = p.name || (GNAME && sameLoc(GNAME, { lat, lon }) ? GNAME.name : "");
    try{ localStorage.setItem("bco-gps", JSON.stringify({ lat, lon })); }catch(e){}
  } else {
    HERE.name = p.name || coordTxt();
  }
  try{ localStorage.setItem("bco-place", JSON.stringify({ mode: HERE.mode, lat: HERE.lat, lon: HERE.lon, name: HERE.name })); }catch(e){}
  applyHere(moved);
}

function applyHere(moved){
  document.body.dataset.loc = "ok";
  if (moved) {
    [sunCache, moonCache].forEach(c => Object.keys(c).forEach(k => delete c[k]));
    const cached = loadNetCache(locKey());
    NET.wx = cached && cached.wx ? { status:"ok", data: cached.wx.data, fetchedAt: cached.wx.fetchedAt, stale: !navigator.onLine } : { status:"loading" };
    NET.aq = cached && cached.aq ? { status:"ok", data: cached.aq.data, fetchedAt: cached.aq.fetchedAt, stale: !navigator.onLine } : { status:"loading" };
    skyAnimated = false;
  }
  HERE.dist = km(HERE.lat, HERE.lon, SICHANG.lat, SICHANG.lon); HERE.tide = HERE.dist <= TIDE_MAX_KM; EV = HERE.tide ? EVALL : [];
  setLocUi(); renderData(Date.now());
  if (moved) load();
  if (HERE.mode === "gps" && !HERE.name) resolveName();
}

function locate(ok, fail){ if (!navigator.geolocation) { fail({ code:0 }); return; }
  navigator.geolocation.getCurrentPosition(pos => ok(pos.coords.latitude, pos.coords.longitude), fail, { timeout:10000, maximumAge:300000 }); }

async function resolveName(){
  const lat = HERE.lat, lon = HERE.lon; if (HERE.mode !== "gps" || HERE.name) return;
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
  try{ const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=th`, { signal: ctl.signal }); if (!r.ok) return;
    const j = await r.json(), clean = x => String(x||"").replace(/^จังหวัด/,"").trim(), a = clean(j.locality) || clean(j.city), pv = clean(j.principalSubdivision);
    const name = [a, pv].filter((x,i,arr) => x && arr.indexOf(x)===i).join(" · ");
    if (name && HERE.mode==="gps" && sameLoc(HERE, {lat,lon})) {
      HERE.name = name; GNAME = { lat, lon, name };
      try{
        localStorage.setItem("bco-gname", JSON.stringify(GNAME));
        localStorage.setItem("bco-place", JSON.stringify({ mode:"gps", lat, lon, name }));
      }catch(e){}
      setLocUi();
    }
  }catch(e){} finally { clearTimeout(to); }
}

function useLocation(manual){ const b = el("locBtn"); if (b.disabled) return; b.disabled = true; b.classList.add("busy");
  locate((lat, lon) => { b.disabled = false; b.classList.remove("busy"); selectPlace({ lat, lon, mode:"gps" }); if (manual) toast("อัปเดตตำแหน่งแล้ว"); },
    err => { b.disabled = false; b.classList.remove("busy"); if (manual || HERE.lat==null) toast(err.code===1 ? "ไม่ได้รับสิทธิ์ตำแหน่ง · เปิดในตั้งค่าเบราว์เซอร์" : err.code===0 ? "เครื่องนี้ไม่รองรับตำแหน่ง" : "หาตำแหน่งไม่ได้ ลองอีกครั้ง"); }); }
el("locBtn").addEventListener("click", () => useLocation(true));
function silentRelocate(){ if (HERE.mode!=="gps" || HERE.lat==null || !navigator.permissions || !navigator.permissions.query) return;
  navigator.permissions.query({ name:"geolocation" }).then(st => { if (st.state === "granted") useLocation(false); }).catch(() => {}); }

el("pinBtn").addEventListener("click", () => {
  if (HERE.lat == null) return;
  const idx = PINS.findIndex(p => sameLoc(p, HERE));
  if (idx >= 0) { PINS.splice(idx, 1); savePins(); setLocUi(); toast("เลิกปักหมุดแล้ว"); return; }
  const name = HERE.name || coordTxt();
  if (PINS.length >= 8) PINS.pop();
  PINS.unshift({ lat: HERE.lat, lon: HERE.lon, name });
  savePins(); setLocUi(); toast("ปักหมุด " + name + " แล้ว");
});
el("pins").addEventListener("click", ev => {
  const c = ev.target.closest && ev.target.closest(".pinchip[data-i]");
  if (!c) return;
  const p = PINS[+c.dataset.i];
  if (p) { selectPlace({ lat: p.lat, lon: p.lon, name: p.name, mode:"pick" }); toast("เปลี่ยนเป็น " + p.name); }
});

/* Place search dialog */
const dlg = el("locDlg"), locQ = el("locQ"), locRes = el("locRes"), locSt = el("locSt");
let searchT = null, searchCtl = null, dlgShown = [];
function closeDlg(){
  if (searchCtl) { searchCtl.abort(); searchCtl = null; }
  clearTimeout(searchT);
  if (dlg.close && dlg.open) dlg.close(); else dlg.removeAttribute("open");
}
function renderDlgDefault(){
  locSt.textContent = ""; dlgShown = [];
  let html = "";
  if (PINS.length) {
    html += `<p class="dlgsec">สถานที่ที่ปักหมุด</p>` + PINS.map((p, i) =>
      `<div class="dlgitem"><button type="button" class="dlgpick" data-pin="${i}"><b>${esc(p.name)}</b><small class="num">${p.lat.toFixed(2)}°N ${p.lon.toFixed(2)}°E</small></button><button type="button" class="dlgdel" data-del="${i}" aria-label="ลบ ${esc(p.name)}">×</button></div>`
    ).join("");
  }
  const quick = TH_PLACES.filter(p => p.quick);
  html += `<p class="dlgsec">เมืองแนะนำ</p><div class="quickgrid">` + quick.map((p, i) =>
    `<button type="button" class="qbtn" data-q="${i}">${esc(p.name)}</button>`
  ).join("") + `</div>`;
  locRes.innerHTML = html;
}
function renderSearchRows(list){
  dlgShown = list;
  locRes.innerHTML = list.map((p, i) =>
    `<div class="dlgitem"><button type="button" class="dlgpick" data-hit="${i}"><b>${esc(p.name)}</b><small>${esc(p.sub || (p.lat.toFixed(2)+"°N "+p.lon.toFixed(2)+"°E"))}</small></button></div>`
  ).join("");
}
function matchLocalPlaces(q){
  const ql = q.toLowerCase();
  return TH_PLACES.filter(p => p.name.toLowerCase().includes(ql) || p.sub.toLowerCase().includes(ql) || p.q.toLowerCase().includes(ql))
    .map(p => ({ name: p.name, sub: p.sub, lat: p.lat, lon: p.lon }));
}
async function runSearch(q){
  const local = matchLocalPlaces(q);
  if (local.length) renderSearchRows(local); else locRes.innerHTML = "";
  if (!navigator.onLine) {
    locSt.textContent = local.length ? "ออฟไลน์ · ค้นหาออนไลน์ไม่ได้ (แสดงจากรายชื่อในเครื่อง)" : "ออฟไลน์ · ค้นหาออนไลน์ไม่ได้";
    return;
  }
  if (searchCtl) searchCtl.abort();
  searchCtl = new AbortController();
  const ctl = searchCtl, to = setTimeout(() => ctl.abort(), 8000);
  locSt.textContent = "กำลังค้นหา…";
  try{
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=th&format=json`, { signal: ctl.signal });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const j = await r.json();
    if (locQ.value.trim() !== q) return;
    const raw = (j && Array.isArray(j.results)) ? j.results : [];
    raw.sort((a, b) => (b.country_code==="TH") - (a.country_code==="TH"));
    const merged = local.slice();
    raw.forEach(item => {
      const lat = Math.round(item.latitude*100)/100, lon = Math.round(item.longitude*100)/100;
      if (merged.some(m => km(m.lat, m.lon, lat, lon) < 5)) return;
      const admin = String(item.admin1 || "").replace(/^จังหวัด/, "").trim();
      const ctry = item.country_code && item.country_code !== "TH" ? (item.country || item.country_code) : "";
      const sub = [admin, ctry].filter((x, idx, arr) => x && x !== item.name && arr.indexOf(x) === idx).join(" · ");
      merged.push({ name: item.name, sub, lat, lon });
    });
    renderSearchRows(merged);
    locSt.textContent = merged.length ? "" : `ไม่พบสถานที่ที่ตรงกับ “${q}”`;
  } catch(e){
    if (e && e.name === "AbortError" && locQ.value.trim() !== q) return;
    locSt.textContent = local.length ? "ค้นหาออนไลน์ไม่ได้ · แสดงจากรายชื่อในเครื่อง" : "ค้นหาออนไลน์ไม่ได้ (" + errMsg(e) + ")";
  } finally {
    clearTimeout(to);
  }
}
el("searchBtn").addEventListener("click", () => {
  locQ.value = ""; renderDlgDefault();
  if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  locQ.focus();
});
el("locDlgClose").addEventListener("click", closeDlg);
dlg.addEventListener("click", ev => { if (ev.target === dlg) closeDlg(); });
dlg.addEventListener("cancel", () => { if (searchCtl) { searchCtl.abort(); searchCtl = null; } });
locQ.addEventListener("input", () => {
  clearTimeout(searchT);
  const q = locQ.value.trim();
  if (!q) { if (searchCtl) { searchCtl.abort(); searchCtl = null; } renderDlgDefault(); return; }
  const local = matchLocalPlaces(q);
  if (local.length) renderSearchRows(local); else locRes.innerHTML = "";
  searchT = setTimeout(() => runSearch(q), 300);
});
locRes.addEventListener("click", ev => {
  const del = ev.target.closest && ev.target.closest(".dlgdel[data-del]");
  if (del) {
    PINS.splice(+del.dataset.del, 1); savePins(); setLocUi();
    if (!locQ.value.trim()) renderDlgDefault();
    return;
  }
  const qbtn = ev.target.closest && ev.target.closest(".qbtn[data-q]");
  if (qbtn) {
    const p = TH_PLACES.filter(x => x.quick)[+qbtn.dataset.q];
    if (p) { selectPlace({ lat: p.lat, lon: p.lon, name: p.name, mode:"pick" }); closeDlg(); toast("เปลี่ยนเป็น " + p.name); }
    return;
  }
  const pb = ev.target.closest && ev.target.closest(".dlgpick[data-pin]");
  if (pb) {
    const p = PINS[+pb.dataset.pin];
    if (p) { selectPlace({ lat: p.lat, lon: p.lon, name: p.name, mode:"pick" }); closeDlg(); toast("เปลี่ยนเป็น " + p.name); }
    return;
  }
  const hb = ev.target.closest && ev.target.closest(".dlgpick[data-hit]");
  if (hb) {
    const p = dlgShown[+hb.dataset.hit];
    if (p) {
      const full = p.sub && !p.sub.includes("·") && p.sub !== p.name ? `${p.name} · ${p.sub}` : p.name;
      selectPlace({ lat: p.lat, lon: p.lon, name: full, mode:"pick" }); closeDlg(); toast("เปลี่ยนเป็น " + p.name);
    }
  }
});

/* mode: overview / running */
const MODES = ["gen","sea","run"], TABS = { gen:"tabGen", sea:"tabSea", run:"tabRun" };
function setMode(m, render){ if (!MODES.includes(m)) m = "gen"; document.body.dataset.mode = m; MODES.forEach(k => el(TABS[k]).setAttribute("aria-selected", k===m));
  try{ localStorage.setItem("bco-mode", m); }catch(e){} try{ history.replaceState(null, "", m==="gen" ? location.pathname + location.search : "#"+m); }catch(e){}
  if (render) { if (m==="run" && view !== null) view = null; renderData(Date.now()); window.scrollTo(0,0); } }
MODES.forEach(k => el(TABS[k]).addEventListener("click", () => setMode(k, true)));
(function(){ let m = "gen"; try{ m = localStorage.getItem("bco-mode") || "gen"; }catch(e){} const h = location.hash.slice(1); if (MODES.includes(h)) m = h; setMode(m, false); })();

/* day picker, share, refresh */
const ymd = b => `${b.y}-${pad(b.m)}-${pad(b.d)}`;
function updateDayBar(now){ const { today, viewing, vnow } = viewState(now), cur = viewing ? view : today;
  el("dTxt").innerHTML = `<b>${dShort.format(vnow)}${viewing ? " " + (bkk(vnow).y+543) : ""}</b><small>${viewing ? "" : "วันนี้ · "}${fmtWday.format(vnow)}</small>`;
  el("dIn").value = ymd(bkk(cur+12*3600000)); el("dToday").hidden = !viewing;
  el("dPrev").disabled = cur <= VIEW_MIN; el("dNext").disabled = cur >= VIEW_MAX; }
function setView(ms){ ms = Math.max(VIEW_MIN, Math.min(VIEW_MAX, ms)); view = ms === dayStart(bkk(Date.now())) ? null : ms; renderData(Date.now()); }
const curView = () => { const v = viewState(Date.now()); return v.viewing ? view : v.today; };
el("dPrev").addEventListener("click", () => setView(curView() - DAYMS));
el("dNext").addEventListener("click", () => setView(curView() + DAYMS));
el("dToday").addEventListener("click", () => { view = null; renderData(Date.now()); });
el("dIn").addEventListener("change", ev => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ev.target.value); if (m) setView(Date.UTC(+m[1], +m[2]-1, +m[3]) - BKK); });
el("dIn").addEventListener("click", ev => { try{ ev.target.showPicker && ev.target.showPicker(); }catch(e){} });
let toastT; function toast(msg){ const t = el("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), 2400); }
function summaryText(now){ const { viewing, vnow } = viewState(now), b = bkk(vnow), s = sunFor(b), L = [];
  L.push(`${HERE.name || coordTxt()} · ${fmtShortY.format(vnow)}`);
  if (!viewing && NET.wx.data && NET.wx.data.hourly) {
    const t2 = hourlyAt(NET.wx.data.hourly,"temperature_2m",now), wc = hourlyCodeAt(NET.wx.data.hourly,now), wm = wxMeta(wc,false);
    if (t2 != null) L.push(`อากาศ ${Math.round(t2)}°C${wm?" · "+wm.label:""}`);
  } else if (viewing) {
    const dv = dailyForKey(key(b)), wm = dv && wxMeta(dv.code, false);
    if (dv) L.push(`อากาศ ${Math.round(dv.lo)}–${Math.round(dv.hi)}°C${wm?" · "+wm.label:""}`);
  }
  if (s.sunrise && s.sunset) L.push(`พระอาทิตย์ ขึ้น ${hhmm(s.sunrise)} · ตก ${hhmm(s.sunset)}` + (s.goldenEveningStart ? ` · golden hour ${hhmm(s.goldenEveningStart)}` : ""));
  if (!viewing) { const k = skyFor(0, s.sunset); if (k) L.push(`ท้องฟ้าตอนตก ${stars(k.sc)} ${SKY_LABEL[k.sc]} (ประมาณการ)`);
    const p = pmNow(now); if (p) L.push(`PM2.5 ${Math.round(p.v25)} µg/m³ · ${p.bd[1]} (แบบจำลอง)`); }
  const ds = dayStart(b), ev = EV.filter(e => e.kind && e.t>=ds && e.t<ds+DAYMS);
  if (ev.length && PLACE.tide) L.push("น้ำ (เกาะสีชัง): " + ev.map(e => `${e.kind==="H"?"สูง":"ต่ำ"} ${hhmm(e.t)} ${e.h.toFixed(2)}`).join(" · ") + " ม." + (tideEst(vnow) ? " (ประมาณ)" : ""));
  const m = moonFor(b, vnow); L.push(`ดวงจันทร์ ${Math.round(m.ph.frac*100)}% ${phaseName(m.ph.elong)}`);
  return L.join("\n"); }
el("shareBtn").addEventListener("click", async () => { const t = summaryText(Date.now());
  try{ if (navigator.share) { await navigator.share({ text: t }); return; } }catch(e){ if (e && e.name==="AbortError") return; }
  try{ await navigator.clipboard.writeText(t); toast("คัดลอกสรุปแล้ว"); return; }catch(e){}
  try{ const ta = document.createElement("textarea"); ta.value = t; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select(); const ok = document.execCommand("copy"); ta.remove(); toast(ok ? "คัดลอกสรุปแล้ว" : "คัดลอกไม่ได้"); }catch(e){ toast("คัดลอกไม่ได้"); } });
el("refBtn").addEventListener("click", async () => { const bt = el("refBtn"); if (bt.disabled) return; bt.disabled = true; bt.classList.add("busy");
  await load(); bt.disabled = false; bt.classList.remove("busy");
  const ok = !NET.wx.stale && NET.wx.status==="ok" ? 1 : 0, aqOk = !NET.aq.stale && NET.aq.status==="ok" ? 1 : 0;
  const n = ok + aqOk;
  toast(n===2 ? "อัปเดตแล้ว " + hm(Date.now()) : n===1 ? "อัปเดตได้บางส่วน · ดูข้อมูลและข้อจำกัด" : "ดึงไม่ได้ · ดูข้อมูลและข้อจำกัด"); });

let lastMinute = -1;
function tick(){
  const now = Date.now(), b = bkk(now);
  el("date").textContent = fmtDate.format(now);
  el("clock").innerHTML = `${pad(Math.floor(b.min/60))}:${pad(b.min%60)}<small>${pad(b.sec)}</small>`;
  const mk = Math.floor(now/60000);
  if (mk !== lastMinute) { lastMinute = mk; renderData(now); }
}
if (HERE.lat != null) { applyHere(true); if (HERE.mode === "gps") silentRelocate(); } else { document.body.dataset.loc = "none"; setLocUi(); }
tick(); setInterval(tick, 1000);
setInterval(() => { if (!document.hidden) load(); }, REFRESH);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (HERE.mode==="gps" && Date.now()-HERE.fixAt > 10*60e3) silentRelocate();
  if (Date.now()-(NET.wx.fetchedAt||0) > 15*60e3 || Date.now()-(NET.aq.fetchedAt||0) > 15*60e3) load();
});
window.addEventListener("online", () => { if (HERE.lat != null) load(); });
window.addEventListener("offline", () => { renderData(Date.now()); });

let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => renderData(Date.now()), 150); });
el("chart").addEventListener("pointermove", hover);
el("chart").addEventListener("pointerdown", hover);
el("chart").addEventListener("pointerleave", () => { const g = el("hov"); if (g) g.setAttribute("visibility","hidden"); });

/* theme */
const root = document.documentElement;
function applyTheme(t){ if(t) root.setAttribute("data-theme",t); else root.removeAttribute("data-theme");
  const dk = t==="dark" || (!t && matchMedia("(prefers-color-scheme:dark)").matches); const mt = el("metaTheme"); if (mt) mt.setAttribute("content", dk ? "#08131f" : "#e9f1f8"); }
try{ applyTheme(localStorage.getItem("bco-theme")); }catch(e){}
el("themeBtn").addEventListener("click",()=>{
  const dark = root.getAttribute("data-theme")==="dark" || (!root.getAttribute("data-theme") && matchMedia("(prefers-color-scheme:dark)").matches);
  const next = dark ? "light" : "dark"; root.classList.add("tt"); applyTheme(next); setTimeout(()=>root.classList.remove("tt"),400);
  try{ localStorage.setItem("bco-theme", next); }catch(e){}
});

if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
setTimeout(() => document.body.classList.remove("intro"), 1800);
