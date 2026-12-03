/*ENGINE START*/
// ============================================================
// Tideline engine: pure functions, no DOM. Tested in node.
// ============================================================
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const RAD = Math.PI / 180;

// ---------- Sun & Moon (after V. Agafonkin's SunCalc, BSD) ----------
const J1970 = 2440588, J2000 = 2451545, OBL = RAD * 23.4397;
const toDays = t => t / DAY - 0.5 + J1970 - J2000;
const raOf = (l, b) => Math.atan2(Math.sin(l) * Math.cos(OBL) - Math.tan(b) * Math.sin(OBL), Math.cos(l));
const decOf = (l, b) => Math.asin(Math.sin(b) * Math.cos(OBL) + Math.cos(b) * Math.sin(OBL) * Math.sin(l));
const sidereal = (d, lw) => RAD * (280.16 + 360.9856235 * d) - lw;
const altOf = (H, phi, dec) => Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
const solarMeanAnomaly = d => RAD * (357.5291 + 0.98560028 * d);
function eclipticLon(M) {
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  return M + C + RAD * 102.9372 + Math.PI;
}
function sunCoords(d) { const L = eclipticLon(solarMeanAnomaly(d)); return { dec: decOf(L, 0), ra: raOf(L, 0) }; }
function sunAlt(t, lat, lon) {
  const d = toDays(t), c = sunCoords(d), H = sidereal(d, RAD * -lon) - c.ra;
  return altOf(H, RAD * lat, c.dec) / RAD;
}
function moonCoords(d) {
  const L = RAD * (218.316 + 13.176396 * d), M = RAD * (134.963 + 13.064993 * d), F = RAD * (93.272 + 13.22935 * d);
  const l = L + RAD * 6.289 * Math.sin(M), b = RAD * 5.128 * Math.sin(F), dist = 385001 - 20905 * Math.cos(M);
  return { ra: raOf(l, b), dec: decOf(l, b), dist };
}
function moonAlt(t, lat, lon) {
  const d = toDays(t), c = moonCoords(d), H = sidereal(d, RAD * -lon) - c.ra;
  let h = altOf(H, RAD * lat, c.dec);
  h = h + RAD * 0.017 / Math.tan(h + RAD * 10.26 / (h / RAD + 5.10)); // refraction
  return h / RAD;
}
// illuminated fraction 0..1, phase 0..1 (0 new, 0.5 full)
function moonIllum(t) {
  const d = toDays(t), s = sunCoords(d), m = moonCoords(d), sdist = 149598000;
  const phi = Math.acos(Math.sin(s.dec) * Math.sin(m.dec) + Math.cos(s.dec) * Math.cos(m.dec) * Math.cos(s.ra - m.ra));
  const inc = Math.atan2(sdist * Math.sin(phi), m.dist - sdist * Math.cos(phi));
  const angle = Math.atan2(Math.cos(s.dec) * Math.sin(s.ra - m.ra), Math.sin(s.dec) * Math.cos(m.dec) - Math.cos(s.dec) * Math.sin(m.dec) * Math.cos(s.ra - m.ra));
  return { fraction: (1 + Math.cos(inc)) / 2, phase: 0.5 + 0.5 * inc * (angle < 0 ? -1 : 1) / Math.PI };
}
function phaseName(p) {
  const n = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
  return n[Math.round(p * 8) % 8];
}
// Scan a window at 5-minute steps for crossings and extremes.
// Returns {sunrise, sunset, moonrise, moonset, transit (overhead), underfoot}
function skyEvents(t0, t1, lat, lon) {
  const step = 5 * MIN, out = { sunrise: [], sunset: [], moonrise: [], moonset: [], transit: [], underfoot: [] };
  let ps = sunAlt(t0, lat, lon), pm = moonAlt(t0, lat, lon), pm2 = moonAlt(t0 - step, lat, lon);
  for (let t = t0 + step; t <= t1; t += step) {
    const s = sunAlt(t, lat, lon), m = moonAlt(t, lat, lon);
    const SH = -0.833, MH = 0.133;
    if (ps < SH && s >= SH) out.sunrise.push(t - step * (s - SH) / (s - ps));
    if (ps >= SH && s < SH) out.sunset.push(t - step * (SH - s) / (ps - s));
    if (pm < MH && m >= MH) out.moonrise.push(t - step * (m - MH) / (m - pm));
    if (pm >= MH && m < MH) out.moonset.push(t - step * (MH - m) / (pm - m));
    if (pm > pm2 && pm >= m) out.transit.push(t - step + parabolicOffset(pm2, pm, m) * step);
    if (pm < pm2 && pm <= m) out.underfoot.push(t - step + parabolicOffset(pm2, pm, m) * step);
    pm2 = pm; pm = m; ps = s;
  }
  return out;
}
function parabolicOffset(a, b, c) { const den = a - 2 * b + c; return den === 0 ? 0 : 0.5 * (a - c) / den; }

// ---------- Tides ----------
// Turning points from an evenly sampled series (times ms, heights m).
function tideEvents(times, h) {
  const ev = [];
  for (let i = 1; i < h.length - 1; i++) {
    if (h[i] == null || h[i - 1] == null || h[i + 1] == null) continue;
    const hi = h[i] >= h[i - 1] && h[i] > h[i + 1], lo = h[i] <= h[i - 1] && h[i] < h[i + 1];
    if (!hi && !lo) continue;
    const dt = times[i + 1] - times[i], off = parabolicOffset(h[i - 1], h[i], h[i + 1]);
    const den = h[i - 1] - 2 * h[i] + h[i + 1];
    const peak = h[i] - (h[i - 1] - h[i + 1]) * off / 4;
    ev.push({ t: times[i] + off * dt, h: den === 0 ? h[i] : peak, type: hi ? 'H' : 'L' });
  }
  // remove tiny wiggles (< 8 cm between neighbours)
  for (let k = ev.length - 2; k >= 0; k--) {
    if (ev[k + 1] && Math.abs(ev[k + 1].h - ev[k].h) < 0.08) ev.splice(k, 2);
  }
  return ev.filter((e, i) => i === 0 || e.type !== ev[i - 1].type);
}
// Turn ocean model events into standard-port events: shift by lag, rescale.
function portFromModel(oceanEv, port) {
  if (!oceanEv.length) return [];
  const mean = oceanEv.reduce((s, e) => s + e.h, 0) / oceanEv.length;
  const ranges = [];
  for (let i = 1; i < oceanEv.length; i++) ranges.push(Math.abs(oceanEv[i].h - oceanEv[i - 1].h));
  ranges.sort((a, b) => a - b);
  const springModel = ranges[Math.floor(ranges.length * 0.9)] || 1;
  const k = port.spring / springModel;
  return oceanEv.map(e => ({ t: e.t + (e.type === 'H' ? port.lagH : port.lagL) * MIN, h: port.msl + (e.h - mean) * k, type: e.type }));
}
// Secondary place from standard port: time differences + ratio about MSL.
function placeFromPort(portEv, port, tp) {
  const msl = tp.msl != null ? tp.msl : port.msl;
  return portEv.map(e => ({ t: e.t + (e.type === 'H' ? tp.hw : tp.lw) * MIN, h: msl + (e.h - port.msl) * tp.ratio, type: e.type }))
    .sort((a, b) => a.t - b.t);
}
// State of the tide at time t.
function tideAt(ev, t, spring) {
  let i = 0; while (i < ev.length - 1 && ev[i + 1].t <= t) i++;
  const a = ev[i], b = ev[i + 1];
  if (!a || !b || t < a.t) return null;
  const frac = (t - a.t) / (b.t - a.t);
  const h = a.h + (b.h - a.h) * (1 - Math.cos(Math.PI * frac)) / 2;
  const rising = b.h > a.h, range = Math.abs(b.h - a.h);
  const strength = Math.min(1.2, range / (spring || 1.5));
  let stage;
  if (frac < 0.12) stage = rising ? 'Low slack' : 'High slack';
  else if (frac > 0.88) stage = rising ? 'Top of the tide' : 'Bottom of the tide';
  else stage = (rising ? 'Run-in' : 'Run-out') + (frac < 0.4 ? ' (early)' : frac > 0.65 ? ' (late)' : ' (peak flow)');
  return { h, frac, rising, range, strength, stage, flow: Math.sin(Math.PI * frac), prev: a, next: b, prevGap: t - a.t, nextGap: b.t - t };
}
// How well a tide state suits a preference.
function tidePrefScore(pref, s) {
  if (!s) return 0.5;
  const nearHigh = s.rising ? s.frac : 1 - s.frac, nearLow = 1 - nearHigh;
  const ch = Math.max(nearHigh, nearLow);
  switch (pref) {
    case 'in': return s.rising ? 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, s.frac * 1.15)) : 0.2;
    case 'out': return !s.rising ? 0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, s.frac * 1.15)) : 0.2;
    case 'high': return 0.2 + 0.8 * nearHigh * nearHigh;
    case 'low': return 0.2 + 0.8 * nearLow * nearLow;
    case 'change': return 0.25 + 0.75 * Math.pow(ch, 3);
    case 'flow': return 0.2 + 0.8 * s.flow;
    case 'high2': { // two hours either side of high water (beach tailor)
      const toH = s.prev.type === 'H' ? s.prevGap : s.next.type === 'H' ? s.nextGap : Infinity;
      return toH <= 2 * HOUR ? 1 : Math.max(0.2, 1 - (toH - 2 * HOUR) / (2.5 * HOUR)); }
    case 'inhalf': // whole incoming through the top of the high (surf whiting, dart)
      return s.rising ? 0.75 + 0.25 * s.frac : s.frac < 0.25 ? 0.85 : 0.3;
    case 'beforechange': // lead-up to the tide change (headland pelagics)
      return s.frac > 0.6 ? 0.7 + 0.3 * (s.frac - 0.6) / 0.4 : s.frac < 0.1 ? 0.8 : 0.35;
    case 'outlate': // drains emptying on the second half of the run-out (canal flathead)
      return !s.rising ? (s.frac >= 0.45 ? 1 : 0.55 + s.frac) : 0.25;
    default: return 0.6;
  }
}
function tideClass(s) { if (!s) return 'n/a'; if (s.frac < 0.15 || s.frac > 0.85) return (s.rising === (s.frac > 0.5)) ? 'high' : 'low'; return s.rising ? 'in' : 'out'; }

// ---------- Cached date formatters (constructing Intl objects is slow) ----------
const _dtf = {};
function dtf(tz, o) { const k = tz + JSON.stringify(o); return _dtf[k] || (_dtf[k] = new Intl.DateTimeFormat(o.locale || 'en-AU', { timeZone: tz, ...o, locale: undefined })); }
const _md = new Map();
// ---------- Rules ----------
function mmdd(t, tz) {
  const hk = tz + Math.floor(t / HOUR); let v = _md.get(hk);
  if (!v) { const p = dtf(tz, { month: '2-digit', day: '2-digit' }).formatToParts(new Date(t)); v = p.find(x => x.type === 'month').value + '-' + p.find(x => x.type === 'day').value; _md.set(hk, v); }
  return v;
}
function inRange(md, from, to) { return from <= to ? (md >= from && md <= to) : (md >= from || md <= to); }
function closureFor(sp, state, t, tz, water) {
  for (const c of (sp.closures || [])) {
    if (c.state !== state) continue;
    if (c.water && water && c.water !== water) continue;
    if (inRange(mmdd(t, tz), c.from, c.to)) return c;
  }
  return null;
}

// ---------- Factor scores ----------
function seasonScore(sp, t, tz) {
  const m = +mmdd(t, tz).slice(0, 2) - 1;
  return sp.season[m];
}
function tempScore(sp, sst) {
  if (sst == null || isNaN(sst)) return 0.6;
  const [lo, hi] = sp.temp;
  if (sst >= lo && sst <= hi) return 1;
  const d = sst < lo ? lo - sst : sst - hi;
  return Math.max(0.1, 1 - d / 3.5);
}
function lightScore(sp, t, sky, cloud) {
  const near = arr => arr.reduce((m, x) => Math.min(m, Math.abs(t - x)), Infinity);
  const dr = near(sky.sunrise), ds = near(sky.sunset);
  const d = Math.min(dr, ds);
  if (d <= 75 * MIN) return { v: sp.light.dd * (1 - 0.25 * d / (75 * MIN)) + 0.0, k: dr < ds ? 'Dawn' : 'Dusk' };
  const isDay = sky.sunAltNow > 0;
  if (isDay) return { v: Math.min(1, sp.light.day + (cloud > 70 ? 0.15 : 0)), k: 'Day' };
  return { v: sp.light.night, k: 'Night' };
}
function pressureScore(p, p3, p24) {
  if (p == null || p3 == null) return { v: 0.6, k: 'No data' };
  const d3 = p - p3, d24 = p24 == null ? 0 : p - p24;
  if (d24 > 5 || d3 > 1.5) return { v: 0.3, k: 'Rising fast (post-front)' };
  if (d3 < -1.2) return { v: 0.85, k: 'Falling fast (front coming)' };
  if (d3 < -0.3) return { v: 1, k: 'Falling slowly' };
  if (d3 > 0.5) return { v: 0.55, k: 'Rising' };
  if (p > 1024) return { v: 0.6, k: 'High and steady' };
  if (p < 1004) return { v: 0.6, k: 'Low and steady' };
  return { v: 0.75, k: 'Steady' };
}
function windScore(ws, type) {
  if (ws == null) return 0.7;
  const shelter = type === 'estuary' || type === 'dam' ? 8 : 0;
  const w = Math.max(0, ws - shelter);
  if (w < 12) return 1; if (w < 20) return 0.8; if (w < 28) return 0.55; if (w < 36) return 0.3; return 0.1;
}
function moonScore(t, sky, illum) {
  const near = arr => arr.reduce((m, x) => Math.min(m, Math.abs(t - x)), Infinity);
  const major = Math.min(near(sky.transit), near(sky.underfoot)), minor = Math.min(near(sky.moonrise), near(sky.moonset));
  let v = 0.35, k = 'Outside solunar periods';
  if (major <= 60 * MIN) { v = 1; k = 'Solunar major period'; }
  else if (minor <= 30 * MIN) { v = 0.75; k = 'Solunar minor period'; }
  const syz = Math.abs(illum.fraction - 0.5) * 2; // 1 at new/full
  v = Math.min(1, v + 0.15 * syz);
  return { v, k };
}
// Evidence weights. Tide/season/temp/light are well supported; moon is weak.
const WEIGHTS = { season: 0.22, tide: 0.24, temp: 0.14, light: 0.16, pressure: 0.10, wind: 0.08, moon: 0.06 };
const WEIGHT_NOTE = {
  season: 'Strong evidence: runs and spawning aggregations',
  tide: 'Strong evidence: current moves bait and positions fish',
  temp: 'Strong evidence: each species has a comfort range',
  light: 'Good evidence: low light lifts feeding in most species',
  pressure: 'Moderate evidence: falling pressure before fronts',
  wind: 'Fishability: wind and chop',
  moon: 'Weak evidence: solunar periods, kept light'
};

// Personal adjustment from the catch log (>=30 catches of a species).
function learnedTide(log, spId) {
  const c = log.filter(x => x.sp === spId && x.tc && x.tc !== 'n/a');
  if (c.length < 30) return null;
  const h = { in: 0, out: 0, high: 0, low: 0 };
  c.forEach(x => h[x.tc] = (h[x.tc] || 0) + 1);
  return { n: c.length, share: Object.fromEntries(Object.entries(h).map(([k, v]) => [k, v / c.length])) };
}

// Score one hour for one species at one spot.
// ctx: {sp, spot, t, tide (tideAt result), sky, illum, wx:{p,p3,p24,ws,cloud,rain48}, sst, learned}
function scoreHour(ctx) {
  const { sp, spot, t } = ctx, w = { ...WEIGHTS }, f = {};
  const isDam = spot.type === 'dam';
  f.season = { v: seasonScore(sp, t, spot.tz), k: 'Month' };
  f.temp = { v: tempScore(sp, ctx.sst), k: ctx.sst == null ? 'No water temp' : ctx.sst.toFixed(1) + '°C' + (isDam ? ' (air proxy)' : '') };
  f.light = lightScore(sp, t, ctx.sky, ctx.wx.cloud);
  f.pressure = pressureScore(ctx.wx.p, ctx.wx.p3, ctx.wx.p24);
  f.wind = { v: windScore(ctx.wx.ws, spot.type), k: ctx.wx.ws == null ? '–' : Math.round(ctx.wx.ws) + ' km/h' };
  f.moon = moonScore(t, ctx.sky, ctx.illum);
  if (isDam || !ctx.tide) { f.tide = { v: 0.65, k: isDam ? 'No tide (dam)' : 'No tide data' }; }
  else {
    const prefs = [spTide(sp, spot)]; if (spot.tide && spot.tide !== 'any') prefs.push(spot.tide);
    let v = prefs.reduce((s, p) => s + tidePrefScore(p, ctx.tide), 0) / prefs.length;
    v *= 0.78 + 0.22 * Math.min(1, ctx.tide.strength / 0.75);
    if (spot.type === 'offshore') v = 0.5 + 0.5 * v; // current matters less on wide reefs
    if (ctx.learned) { const sh = ctx.learned.share[tideClass(ctx.tide)] || 0; v = 0.6 * v + 0.4 * Math.min(1, sh * 2.5); }
    f.tide = { v, k: ctx.tide.stage };
  }
  // water clarity after rain
  const dirty = (ctx.wx.rain48 || 0) > 25 && (spot.type === 'estuary' || spot.type === 'dam');
  // Weighted geometric mean: one poor factor (wrong tide, cold water) pulls the hour down.
  let lg = 0, wsum = 0;
  for (const k in w) { if (!w[k] || !f[k]) continue; lg += w[k] * Math.log(Math.max(0.05, f[k].v)); wsum += w[k]; }
  let g = Math.exp(lg / wsum);
  if (dirty) g = Math.max(0.05, Math.min(1, g + (sp.dirty || 0) * 0.5));
  // Stretch so a typical hour sits near 40-55 and only stacked factors reach 80+.
  let score = Math.max(0, Math.min(1, (g - 0.38) / 0.58));
  return { score: Math.round(score * 100), f, w, dirty };
}

function spTide(sp, spot) { return (sp.tideBy && sp.tideBy[spot.type]) || sp.tide; }

// ---------- Topwater or sub-surface ----------
// Points: low light, cloud, warm water, light wind, shallow structure, bottom of the
// falling tide over flats (bait leaves the flats), lead-up to the change on headlands.
function topwaterCall(sp, spot, c) {
  if (!sp.topwater) return null;
  let pts = 0; const why = [];
  if (c.light === 'Dawn' || c.light === 'Dusk') { pts += 2; why.push('low light'); }
  else if (c.light === 'Night') { pts += sp.id === 'jack' || sp.id === 'bass' ? 2 : 0; if (pts) why.push('night'); }
  else if ((c.cloud || 0) > 70) { pts += 1; why.push('overcast'); }
  else { pts -= 1; why.push('bright sun'); }
  if (c.sst != null) { if (c.sst >= 22) { pts += 1; why.push('warm water'); } else if (c.sst < 18) { pts -= 2; why.push('cold water'); } }
  if (c.ws != null) { if (c.ws < 12) { pts += 1; why.push('light wind'); } else if (c.ws > 22) { pts -= 2; why.push('windy'); } }
  if (spot.type === 'estuary' || spot.type === 'bay') {
    if (spot.shallow !== false) { pts += 1; why.push('shallow water'); }
    if (c.tide && !c.tide.rising && c.tide.frac > 0.55) { pts += 1; why.push('bait leaving the flats'); }
  }
  if (spot.type === 'rock' && c.tide && c.tide.frac > 0.6) { pts += 1; why.push('lead-up to the change'); }
  if (c.dirty) { pts -= 1; why.push('dirty water'); }
  const level = pts >= 4 ? 'good' : pts >= 2 ? 'fair' : 'poor';
  return { level, pts, why, text: level === 'poor' ? 'Go sub-surface' : 'Topwater ' + level };
}
// Next daylight low tide (scouting beach gutters)
function scoutLow(ev, now, lat, lon) {
  return ev.find(e => e.type === 'L' && e.t > now && sunAlt(e.t, lat, lon) > 8) || null;
}

// ---------- Safety (rock & beach) ----------
function safety(spot, m, ws) {
  if (spot.type !== 'rock' && spot.type !== 'beach') return null;
  if (!m || m.hs == null) return { level: 'unknown', text: 'No swell data – check conditions on arrival' };
  const hs = m.hs, tp = m.tp || 8, power = hs * hs * tp;
  let level = 'ok', why = [];
  if (spot.type === 'rock') {
    if (hs >= 2 || power >= 30 || (ws || 0) >= 35) { level = 'no-go'; why.push('swell ' + hs.toFixed(1) + ' m @ ' + Math.round(tp) + ' s'); }
    else if (hs >= 1.3 || power >= 16 || (ws || 0) >= 25) { level = 'caution'; why.push('swell ' + hs.toFixed(1) + ' m @ ' + Math.round(tp) + ' s'); }
  } else {
    if (hs >= 2.8 || (ws || 0) >= 40) { level = 'no-go'; why.push('surf ' + hs.toFixed(1) + ' m'); }
    else if (hs >= 1.8 || (ws || 0) >= 30) { level = 'caution'; why.push('surf ' + hs.toFixed(1) + ' m'); }
  }
  if ((ws || 0) >= 25) why.push('wind ' + Math.round(ws) + ' km/h');
  const txt = level === 'no-go' ? 'No-go: ' + why.join(', ') : level === 'caution' ? 'Caution: ' + why.join(', ') : 'Swell ' + hs.toFixed(1) + ' m @ ' + Math.round(tp) + ' s – workable';
  return { level, text: txt };
}

// ---------- Bait & lure advice ----------
function advice(sp, ctx) {
  const lowLight = ctx.light === 'Dawn' || ctx.light === 'Dusk' || ctx.light === 'Night';
  const dirty = ctx.dirty, out = [];
  out.push({ k: 'Bait', v: sp.bait.join(', ') });
  if (sp.lure.length) {
    let col = 'natural colours (pearl, ghost, prawn)';
    if (dirty) col = 'dark or loud colours (black, motor-oil, gold, chartreuse) and add scent';
    else if (lowLight) col = 'dark silhouettes (black, purple) or glow; slower retrieve';
    else if (ctx.cloud > 70) col = 'brighter colours (pink, chartreuse) under cloud';
    out.push({ k: 'Lures', v: sp.lure.join(', ') });
    out.push({ k: 'Colour', v: col });
  }
  out.push({ k: 'Rig', v: sp.rig });
  if (sp.tip) out.push({ k: 'Tip', v: sp.tip });
  return out;
}

// ---------- Geometry ----------
function haversineKm(a, b) {
  const dLat = (b[0] - a[0]) * RAD, dLon = (b[1] - a[1]) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * RAD) * Math.cos(b[0] * RAD) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(s));
}
function pointInRing(pt, ring) { // pt [lon,lat]
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > pt[1]) !== (yj > pt[1])) && (pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function pointInGeom(pt, g) {
  if (!g) return false;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.some(p => pointInRing(pt, p[0]) && !p.slice(1).some(h => pointInRing(pt, h)));
}

// ---------- Find best windows from an hourly score series ----------
// Peak-centred windows: take the best hour, grow while within 8 points of it
// (max 5 h), mark used, repeat. Returns windows sorted by time.
function windows(series, minScore) {
  const used = new Array(series.length).fill(false), out = [];
  const order = series.map((s, i) => i).filter(i => series[i].score >= minScore).sort((a, b) => series[b].score - series[a].score);
  for (const i of order) {
    if (used[i]) continue;
    const pk = series[i], lim = Math.max(minScore, pk.score - 8);
    let a = i, b = i;
    while (b - a < 4) {
      const l = a - 1, r = b + 1;
      const okL = l >= 0 && !used[l] && series[l].score >= lim, okR = r < series.length && !used[r] && series[r].score >= lim;
      if (!okL && !okR) break;
      if (okR && (!okL || series[r].score >= series[l].score)) b = r; else a = l;
    }
    for (let k = a; k <= b; k++) used[k] = true;
    out.push({ t0: series[a].t, t1: series[b].t + HOUR, peak: pk });
  }
  return out.sort((x, y) => x.t0 - y.t0);
}

if (typeof module !== 'undefined') module.exports = { dtf, spTide, topwaterCall, scoutLow, MIN, HOUR, DAY, sunAlt, moonAlt, moonIllum, phaseName, skyEvents, tideEvents, portFromModel, placeFromPort, tideAt, tidePrefScore, tideClass, closureFor, seasonScore, tempScore, pressureScore, scoreHour, safety, advice, haversineKm, pointInGeom, windows, learnedTide, mmdd };
/*ENGINE END*/
