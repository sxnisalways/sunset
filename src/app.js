"use strict";
const TZ = "Asia/Bangkok", BKK = 7 * 3600000, DAYMS = 86400000;
/* the only place is "here" (GPS). Last fix kept in this device's localStorage, rounded to 0.01 deg (~1 km). */
const HERE = { id:"here", lat:null, lon:null, name:"", tide:false, dist:null, fixAt:0 };
let PLACE = HERE, LOCATION = HERE;
const SICHANG = { lat:13.16, lon:100.81 }, TIDE_MAX_KM = 60;   // tide table = Ko Si Chang station; shown only when within TIDE_MAX_KM
let GNAME = null;
try{ const g = JSON.parse(localStorage.getItem("bco-gps") || "null"); if (g && isFinite(g.lat) && isFinite(g.lon)) { HERE.lat = g.lat; HERE.lon = g.lon; } }catch(e){}
try{ const n = JSON.parse(localStorage.getItem("bco-gname") || "null"); if (n && n.name && n.lat===HERE.lat && n.lon===HERE.lon) { GNAME = n; HERE.name = n.name; } }catch(e){}
const state = {
  sun:     { title:"พระอาทิตย์", color:"var(--sun)",  status:"live",    source:"คำนวณในเครื่อง (สูตร NOAA/Meeus)", kind:"คำนวณ" },
  tide:    { title:"น้ำขึ้นน้ำลง", color:"var(--teal)", status:"live",    source:"กรมอุทกศาสตร์ กองทัพเรือ สถานีเกาะสีชัง ตารางปี 2569 (รายจุด) และ 2570 (รายชั่วโมง)", kind:"พยากรณ์" },
  wx:      { title:"อากาศ", color:"var(--sky)", status:"net", net:"wx", source:"Open-Meteo Forecast API (อุณหภูมิ ลม ความชื้น โอกาสฝน UV — แบบจำลอง)", kind:"พยากรณ์/แบบจำลอง" },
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
const PHASE_NAME = { 0:"จันทร์ดับ", 90:"ครึ่งดวงข้างขึ้น", 180:"เต็มดวง", 270:"ครึ่งดวงข้างแรม" };
function phaseName(e){ if (e<10||e>350) return "จันทร์ดับ"; if (e<80) return "เสี้ยวข้างขึ้น"; if (e<100) return "ครึ่งดวงข้างขึ้น"; if (e<170) return "ค่อนดวงข้างขึ้น";
  if (e<190) return "เต็มดวง"; if (e<260) return "ค่อนดวงข้างแรม"; if (e<280) return "ครึ่งดวงข้างแรม"; return "เสี้ยวข้างแรม"; }
function moonSvg(e){ const k = (1-Math.cos(e*Math.PI/180))/2, r = 13, rx = Math.abs(Math.cos(e*Math.PI/180))*r, wax = e<180;
  const lit = `M14 1 A${r} ${r} 0 0 1 14 27 A${rx.toFixed(2)} ${r} 0 0 ${k>0.5?1:0} 14 1Z`;
  return `<svg class="moonicon" viewBox="0 0 28 28" aria-hidden="true"><circle class="dk" cx="14" cy="14" r="${r}"/><path class="lt" d="${lit}" ${wax?"":'transform="translate(28 0) scale(-1 1)"'}/></svg>`; }
const moonCache = {};
function moonFor(b, now){ const k = key(b); if (!moonCache[k]) { const rs = Moon2.riseSet(b.y,b.m,b.d,LOCATION.lat,LOCATION.lon,7); moonCache[k] = { rise: rs.rises[0], set: rs.sets[0] }; }
  const hk = "n"+Math.floor(now/3600000); if (!moonCache[hk]) moonCache[hk] = Moon2.nextPhase(now);
  return { ...moonCache[k], ph: Moon2.phase(now), next: moonCache[hk] }; }

function nextEvents(now){
  const b = bkk(now), list = [];
  [0,1].forEach(n => { const s = sunFor(addDays(b,n));
    if (s.sunrise) list.push({ t:s.sunrise, label:"พระอาทิตย์ขึ้น", type:"sun" });
    if (s.sunset)  list.push({ t:s.sunset,  label:"พระอาทิตย์ตก",  type:"sun" }); });
  EV.forEach(e => { if (e.kind && e.t > now && e.t < now + 2*DAYMS) list.push({ t:e.t, label: e.kind==="H"?"น้ำขึ้นสูงสุด":"น้ำลงต่ำสุด", type:"tide", h:e.h, kind:e.kind }); });
  return list.filter(e=>e.t>now).sort((a,b)=>a.t-b.t);
}
let pmOpen = false, skyAnimated = false;
const row = (k,v)=>`<dt>${k}</dt><dd class="num">${v}</dd>`;
const card = (id, big, small, rows, tag, na) => { const st = state[id];
  const act = id==="pm" && !na ? ` data-id="pm" role="button" tabindex="0" aria-expanded="${pmOpen}" aria-controls="pmMore"` : "";
  return `<article class="sum"${act} aria-label="${st.title}"><h2><i style="background:${st.color}"></i>${st.title}</h2>
    <p class="big${na?" na":""}">${big}</p><p class="small">${small||""}</p><dl>${rows}</dl><span class="tag">${tag}</span></article>`; };
let view = null;   // Bangkok midnight (ms) of the day being viewed; null = today
const VIEW_MIN = Date.UTC(2026,0,1)-BKK, VIEW_MAX = Date.UTC(2027,11,31)-BKK;
const fmtWday = new Intl.DateTimeFormat("th-TH",{timeZone:TZ,weekday:"long"});
const fmtShort = new Intl.DateTimeFormat("th-TH",{timeZone:TZ,weekday:"short",day:"numeric",month:"short"});
const fmtShortY = new Intl.DateTimeFormat("th-TH",{timeZone:TZ,weekday:"short",day:"numeric",month:"short",year:"numeric"});
function viewState(now){ const today = dayStart(bkk(now)), viewing = view!=null && view!==today; return { today, viewing, vnow: viewing ? view+12*3600000 : now }; }
function renderData(now){
  if (HERE.lat==null) return;
  const { today, viewing, vnow } = viewState(now), mode = document.body.dataset.mode;
  const b = bkk(vnow), s = sunFor(b), nxt = nextEvents(now), n0 = nxt.find(e => mode==="sea" ? e.type==="tide" : e.type==="sun");
  el("next").hidden = !n0;
  if (n0) el("next").innerHTML = n0 ? `<p class="k">ถัดไป</p><p class="v">${n0.label} <span class="num">${hhmm(n0.t)}</span></p><p class="s">อีก ${durTxt((n0.t-now)/60000)}${n0.h!=null?" · ≈"+n0.h.toFixed(2)+" ม.":""}</p>` : "";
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
  const gw = n => (NET.wx.data && !viewing) ? hourlyAt(NET.wx.data.hourly, n, now) : null, t2 = gw("temperature_2m"), ft = gw("apparent_temperature"), ws = gw("wind_speed_10m"), wd = gw("wind_direction_10m"), rh = gw("relative_humidity_2m"), rn = gw("precipitation_probability");
  const COMP = ["เหนือ","ตะวันออกเฉียงเหนือ","ตะวันออก","ตะวันออกเฉียงใต้","ใต้","ตะวันตกเฉียงใต้","ตะวันตก","ตะวันตกเฉียงเหนือ"];
  const windV = ws==null ? "—" : `${wd==null?"":`<svg class="warr" style="transform:rotate(${Math.round(wd+180)}deg)" viewBox="0 0 10 10" role="img" aria-label="ลมจากทิศ${COMP[Math.round(wd/45)%8]}"><path d="M5 1v8M2 6l3 3 3-3"/></svg>`}${Math.round(ws)}<small> กม./ชม.</small>`;
  const wxCard = t2==null ? card("wx", viewing ? "—" : NET.wx.status==="loading" ? "กำลังดึง…" : "ไม่มีข้อมูล", "", "", viewing ? "ดูได้เฉพาะวันนี้" : NET.wx.status==="error" ? "ดึงไม่ได้ · ดูข้อมูลและข้อจำกัด" : "", true)
    : card("wx", `<span class="num">${Math.round(t2)}°</span>`, ft==null ? "" : `รู้สึก ${Math.round(ft)}°`, row("ลม", windV)+row("ชื้น", rh==null?"—":Math.round(rh)+"%")+row("ฝน", rn==null?"—":Math.round(rn)+"%"), "", false);
  const m = moonFor(b, vnow), pct = Math.round(m.ph.frac*100);
  const mn = m.next ? `${({0:"จันทร์ดับ",90:"ครึ่งดวง",180:"เต็มดวง",270:"ครึ่งดวง"})[m.next.deg]} ${dShort.format(m.next.t)}` : "—";
  const moonCard = card("moon", `${moonSvg(m.ph.elong)}<span class="num">${pct}%</span>`, phaseName(m.ph.elong),
    row("ขึ้น", m.rise?hhmm(m.rise):"ไม่มีวันนี้")+row("ตก", m.set?hhmm(m.set):"ไม่มีวันนี้")+row("ถัดไป", mn), "", false);
  el("summary").innerHTML = sunCard + wxCard + pmCard(now, viewing) + moonCard + pmPanel(now);
  el("seaCards").innerHTML = tideCard + (PLACE.tide ? moonCard : "");
  renderAlert(now); heroGlow(now, sunFor(bkk(now)));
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
  svg.innerHTML = `<g class="grid">${grid}</g><g>${ylab}</g><text x="${CH.x0}" y="${CH.y0-8}" text-anchor="start">เมตร</text><g>${xlab}</g>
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

/* ---------- sky / clouds (Open-Meteo forecast, fetched in the browser) ---------- */
const urlWx = () => `https://api.open-meteo.com/v1/forecast?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}&timezone=Asia%2FBangkok&forecast_days=3&hourly=temperature_2m,wind_speed_10m,wind_direction_10m,cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,precipitation_probability,apparent_temperature,relative_humidity_2m,uv_index`;
const urlAq = () => `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${LOCATION.lat}&longitude=${LOCATION.lon}&timezone=Asia%2FBangkok&forecast_days=2&hourly=pm2_5,pm10`;
const locKey = () => HERE.lat+","+HERE.lon;
const NET = { wx:{status:"loading"}, aq:{status:"loading"} };
const REFRESH = 30*60e3;
function errMsg(e){ if (e && e.name==="AbortError") return "หมดเวลา (10 วินาที)"; if (e instanceof TypeError) return "เชื่อมต่อไม่ได้ (ออฟไลน์ / ถูกบล็อก / CORS)"; return (e && e.message) || "ไม่ทราบสาเหตุ"; }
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
    try{ const d = await fetchJson(u,k); if (myPlace === locKey()) NET[n] = { status:"ok", data: d, fetchedAt:Date.now() }; }
    catch(e){ if (myPlace === locKey()) NET[n] = { status:"error", err:errMsg(e) }; } }));
  renderData(Date.now());
}
const fx = (v,n) => v==null||isNaN(v) ? "—" : Number(v).toFixed(n);
const hm = ms => hhmm(ms);
const whyNone = () => NET.wx.status==="loading" ? "กำลังดึง" : NET.wx.err || (NET.wx.data ? "แหล่งตอบแต่ไม่มีค่าเมฆที่เวลาตก (null)" : "—");
function fetchedTxt(){ const n = NET.wx; return n.fetchedAt ? "ดึงเมื่อ "+hm(n.fetchedAt) : n.status==="loading" ? "กำลังดึง" : "ยังไม่ได้ข้อมูล"; }
function km(a,b,c,d){ const R=6371, r=Math.PI/180, dl=(c-a)*r, dn=(d-b)*r, x=Math.sin(dl/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin(dn/2)**2; return 2*R*Math.asin(Math.sqrt(x)); }
function netStatus(k){ const n = NET[k], d = n.data;
  if (n.status==="loading") return "กำลังดึงข้อมูล…";
  if (n.status==="error") return `เชื่อมต่อไม่ได้: ${n.err}`;
  const grid = d.latitude!=null ? `<br>จุดกริดที่แหล่งตอบ ${fx(d.latitude,2)}°N ${fx(d.longitude,2)}°E (ห่างจุดอ้างอิง ${fx(km(LOCATION.lat,LOCATION.lon,d.latitude,d.longitude),1)} กม.)` : "";
  return `เชื่อมต่อแล้ว · ${n.fetchedAt?"ดึงเมื่อ "+hm(n.fetchedAt):""}${grid}`; }

/* value of an hourly series at time ms (linear between hours); null if outside data */
function hourlyAt(h, name, ms){ const b = bkk(ms), k = (hh)=>`${key(b)}T${pad(hh)}:00`, hr = Math.floor(b.min/60), f = (b.min%60)/60;
  const i = h.time.indexOf(k(hr)); if (i<0) return null; const arr = h[name]; if (!arr) return null; const a = arr[i], c = arr[i+1];
  if (a==null) return null; return (c==null||f===0) ? a : a*(1-f)+c*f; }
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
    const bar = (v,c) => `<i class="${c}" style="height:${Math.max(3,Math.min(100,v)).toFixed(0)}%"></i>`;
    cols.push(`<div class="hc${hr===sh?" sn":""}" role="img" aria-label="${pad(hr)}:00 เมฆสูง ${Math.round(hi)}% กลาง ${Math.round(mi)}% ต่ำ ${Math.round(lo)}%"><div class="cb">${bar(hi,"hi")}${bar(mi,"mid")}${bar(lo,"lo")}</div><span class="num">${pad(hr)}:00</span></div>`); }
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
  const t0 = Math.floor(now/3600000)*3600000, today = key(bkk(now)), cols = [];
  for (let k = 0; k < 24; k++) { const t = t0 + k*3600000, b = bkk(t), hr = Math.floor(b.min/60), ts = `${key(b)}T${pad(hr)}:00`, sn = sunFor(b), mid = t + 1800000;
    const iw = wx ? wx.time.indexOf(ts) : -1, ia = aq ? aq.time.indexOf(ts) : -1;
    cols.push({ hr, newDay: hr===0 && k>0, night: (sn.dawn6 && mid < sn.dawn6) || (sn.dusk6 && mid > sn.dusk6),
      pm: at(aq,"pm2_5",ia), ft: at(wx,"apparent_temperature",iw), rh: at(wx,"relative_humidity_2m",iw), uv: at(wx,"uv_index",iw), rain: at(wx,"precipitation_probability",iw) }); }
  const f0 = v => v==null ? "—" : Math.round(v), f1 = v => v==null ? "—" : (Math.round(v*10)/10).toString();
  const cell = (c, v, cls) => `<td class="${c.night?"nt ":""}${c.newDay?"nd ":""}${cls||""}">${v}</td>`;
  const row = (label, fn, cls) => `<tr><th scope="row">${label}</th>${cols.map(c => cell(c, fn(c), cls && cls(c))).join("")}</tr>`;
  box.innerHTML = `<div class="runscroll" tabindex="0" role="region" aria-label="สภาพอากาศรายชั่วโมงสำหรับวิ่ง เลื่อนดูได้">
    <table class="runtbl"><thead><tr><th scope="col"><span class="sr">ชั่วโมง</span></th>${cols.map((c,i) => `<th scope="col" class="${c.night?"nt ":""}${c.newDay?"nd ":""}${i===0?"cur":""}">${pad(c.hr)}${c.newDay?"<small>พรุ่งนี้</small>":i===0?"<small>ตอนนี้</small>":""}</th>`).join("")}</tr></thead><tbody>
    ${row("รู้สึก °C", c => f0(c.ft))}${row("ชื้น %", c => f0(c.rh))}${row("UV", c => f1(c.uv))}${row("ฝน %", c => f0(c.rain))}
    </tbody></table></div>
    <p class="muted runnote"><i class="sw nt"></i>ฟ้ามืด</p>`;
}
/* run mode: current values (model, interpolated to now) + light phases (computed) */
function renderRunNow(now){
  const wx = NET.wx.data && NET.wx.data.hourly, p = pmNow(now), s = sunFor(bkk(now));
  const g = n => wx ? hourlyAt(wx, n, now) : null, f0 = v => v==null ? "—" : Math.round(v);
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
function renderAlert(now){ const p = pmNow(now);
  el("alert").innerHTML = p && p.v25 > PM_ALERT ? `<div class="alert" role="status" style="--c:${p.bd[2]}"><b>ฝุ่น PM2.5 ${Math.round(p.v25)} µg/m³</b> · ${p.bd[1]}</div>` : ""; }
/* 48 hourly bars (today + tomorrow) from the model; tap/hover a bar for its value */
let pmSeries = [];
/* 48 hourly bars (today + tomorrow) from the model with dashed warning lines at the Thai PCD level edges; tap/hover a bar for its value */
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

/* hero tint follows the computed sun phase (decorative; from sunrise/sunset calculation only) */
function heroGlow(now, s){ const T = (a,b) => a!=null && b!=null && now>=a && now<b; let c = "rgba(96,110,220,.20)";           // night
  if (T(s.dawn6, s.sunrise)) c = "rgba(236,140,160,.26)";
  else if (T(s.sunrise, s.goldenMorningEnd)) c = "rgba(246,193,119,.30)";
  else if (T(s.goldenMorningEnd, s.goldenEveningStart)) c = "rgba(90,170,240,.20)";
  else if (T(s.goldenEveningStart, s.sunset)) c = "rgba(246,170,100,.32)";
  else if (T(s.sunset, s.dusk6)) c = "rgba(157,123,176,.28)";
  document.documentElement.style.setProperty("--glow", c); }
/* clock */
/* location: one button. First press asks the browser; after that the last fix is reused and refreshed silently while permission is granted. */
const coordTxt = () => `${HERE.lat.toFixed(2)}°N ${HERE.lon.toFixed(2)}°E`;
function setLocUi(){ el("locName").textContent = HERE.lat==null ? "" : (HERE.name || coordTxt()); }
function locate(ok, fail){ if (!navigator.geolocation) { fail({ code:0 }); return; }
  navigator.geolocation.getCurrentPosition(pos => { const lat = Math.round(pos.coords.latitude*100)/100, lon = Math.round(pos.coords.longitude*100)/100, moved = HERE.lat==null || Math.abs(HERE.lat-lat)>=0.01 || Math.abs(HERE.lon-lon)>=0.01;
    HERE.lat = lat; HERE.lon = lon; HERE.fixAt = Date.now(); try{ localStorage.setItem("bco-gps", JSON.stringify({lat,lon})); }catch(e){} ok(moved); }, fail, { timeout:10000, maximumAge:300000 }); }
function applyHere(moved){
  document.body.dataset.loc = "ok";
  if (moved) { HERE.name = GNAME && GNAME.lat===HERE.lat && GNAME.lon===HERE.lon ? GNAME.name : "";
    [sunCache, moonCache].forEach(c => Object.keys(c).forEach(k => delete c[k]));
    NET.wx = { status:"loading" }; NET.aq = { status:"loading" }; skyAnimated = false; }
  HERE.dist = km(HERE.lat, HERE.lon, SICHANG.lat, SICHANG.lon); HERE.tide = HERE.dist <= TIDE_MAX_KM; EV = HERE.tide ? EVALL : [];
  setLocUi(); renderData(Date.now()); if (moved) { load(); resolveName(); } }
async function resolveName(){
  const lat = HERE.lat, lon = HERE.lon; if (HERE.name) return;
  const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 8000);
  try{ const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=th`, { signal: ctl.signal }); if (!r.ok) return;
    const j = await r.json(), clean = x => String(x||"").replace(/^จังหวัด/,"").trim(), a = clean(j.locality) || clean(j.city), pv = clean(j.principalSubdivision);
    const name = [a, pv].filter((x,i,arr) => x && arr.indexOf(x)===i).join(" · ");
    if (name && HERE.lat===lat && HERE.lon===lon) { HERE.name = name; GNAME = { lat, lon, name }; try{ localStorage.setItem("bco-gname", JSON.stringify(GNAME)); }catch(e){} setLocUi(); }
  }catch(e){} finally { clearTimeout(to); } }
function useLocation(manual){ const b = el("locBtn"); if (b.disabled) return; b.disabled = true; b.classList.add("busy");
  locate(moved => { b.disabled = false; b.classList.remove("busy"); applyHere(moved); if (manual) toast("อัปเดตตำแหน่งแล้ว"); },
    err => { b.disabled = false; b.classList.remove("busy"); if (manual || HERE.lat==null) toast(err.code===1 ? "ไม่ได้รับสิทธิ์ตำแหน่ง · เปิดในตั้งค่าเบราว์เซอร์" : err.code===0 ? "เครื่องนี้ไม่รองรับตำแหน่ง" : "หาตำแหน่งไม่ได้ ลองอีกครั้ง"); }); }
el("locBtn").addEventListener("click", () => useLocation(true));
function silentRelocate(){ if (HERE.lat==null || !navigator.permissions || !navigator.permissions.query) return;
  navigator.permissions.query({ name:"geolocation" }).then(st => { if (st.state === "granted") useLocation(false); }).catch(() => {}); }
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
el("refBtn").addEventListener("click", async () => { const bt = el("refBtn"); if (bt.disabled) return; bt.disabled = true; bt.textContent = "กำลังดึง…";
  await load(); bt.disabled = false; bt.textContent = "รีเฟรช";
  const n = (NET.wx.status==="ok") + (NET.aq.status==="ok");
  toast(n===2 ? "อัปเดตแล้ว " + hm(Date.now()) : n===1 ? "อัปเดตได้บางส่วน · ดูข้อมูลและข้อจำกัด" : "ดึงไม่ได้ · ดูข้อมูลและข้อจำกัด"); });

let lastMinute = -1;
function tick(){
  const now = Date.now(), b = bkk(now);
  el("date").textContent = fmtDate.format(now);
  el("clock").innerHTML = `${pad(Math.floor(b.min/60))}:${pad(b.min%60)}<small>${pad(b.sec)}</small>`;
  const mk = Math.floor(now/60000);
  if (mk !== lastMinute) { lastMinute = mk; renderData(now); }
}
if (HERE.lat != null) { applyHere(true); silentRelocate(); } else document.body.dataset.loc = "none";
tick(); setInterval(tick, 1000);
setInterval(() => { if (!document.hidden) load(); }, REFRESH);
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now()-HERE.fixAt > 10*60e3) silentRelocate(); if (!document.hidden && Date.now()-(NET.wx.fetchedAt||0) > 15*60e3 || Date.now()-(NET.aq.fetchedAt||0) > 15*60e3) load(); });
let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => renderData(Date.now()), 150); });
el("chart").addEventListener("pointermove", hover);
el("chart").addEventListener("pointerdown", hover);
el("chart").addEventListener("pointerleave", () => { const g = el("hov"); if (g) g.setAttribute("visibility","hidden"); });

/* theme */
const root = document.documentElement;
function applyTheme(t){ if(t) root.setAttribute("data-theme",t); else root.removeAttribute("data-theme"); }
try{ applyTheme(localStorage.getItem("bco-theme")); }catch(e){}
el("themeBtn").addEventListener("click",()=>{
  const dark = root.getAttribute("data-theme")==="dark" || (!root.getAttribute("data-theme") && matchMedia("(prefers-color-scheme:dark)").matches);
  const next = dark ? "light" : "dark"; root.classList.add("tt"); applyTheme(next); setTimeout(()=>root.classList.remove("tt"),400);
  try{ localStorage.setItem("bco-theme", next); }catch(e){}
});

setTimeout(() => document.body.classList.remove("intro"), 1800);
