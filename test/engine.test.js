const E = require('../src/engine.part.js');
let fail = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
const fmt = (t, tz='Australia/Brisbane') => new Date(t).toLocaleString('en-AU', { timeZone: tz, hour12: false });
// 1. Tide extremes from hourly synthetic M2+S2+K1 series vs analytic (fine sampled) truth
const M2 = 12.4206012, S2 = 12, K1 = 23.93447;
const H = t => 0.65*Math.cos(2*Math.PI*t/M2/3600000) + 0.18*Math.cos(2*Math.PI*t/S2/3600000 + 1) + 0.15*Math.cos(2*Math.PI*t/K1/3600000 + 2);
const t0 = Date.UTC(2026, 11, 1);
const hourly = [], hh = [], fine = [], fh = [];
for (let i = 0; i < 24*7; i++) { hourly.push(t0 + i*3600000); hh.push(H(t0 + i*3600000)); }
for (let i = 0; i < 24*7*60; i++) { fine.push(t0 + i*60000); fh.push(H(t0 + i*60000)); }
const a = E.tideEvents(hourly, hh), b = E.tideEvents(fine, fh).filter(e => e.t > hourly[1] && e.t < hourly[hourly.length-2]);
let maxErr = 0, maxHErr = 0;
a.forEach(e => { const m = b.reduce((x, y) => Math.abs(y.t - e.t) < Math.abs(x.t - e.t) ? y : x); maxErr = Math.max(maxErr, Math.abs(m.t - e.t)/60000); maxHErr = Math.max(maxHErr, Math.abs(m.h - e.h)); });
ok(a.length === b.length, `event count hourly ${a.length} = fine ${b.length}`);
ok(maxErr <= 6, `hourly turning-point timing error ${maxErr.toFixed(1)} min (<= 6)`);
ok(maxHErr <= 0.02, `height error ${(maxHErr*100).toFixed(1)} cm (<= 2)`);
// 2. Port transform: lag + rescale
const port = { msl: 1.32, spring: 1.8, lagH: 90, lagL: 90 };
const pe = E.portFromModel(a, port);
ok(Math.abs(pe[0].t - a[0].t - 90*60000) < 1, 'port lag +90 min applied');
const r = pe.slice(1).map((e,i)=>Math.abs(e.h-pe[i].h)).sort((x,y)=>x-y); 
ok(Math.abs(r[Math.floor(r.length*0.9)] - 1.8) < 0.05, 'port spring range scaled to 1.80 m');
const place = E.placeFromPort(pe, port, { hw: 13, lw: 16, ratio: 1.02 });
ok(place.filter(e=>e.type==='H').every(e => pe.some(p => p.type==='H' && Math.abs(e.t - p.t - 13*60000) < 1)), 'Cleveland Point HW +13 min applied');
// 3. tideAt stages
const s = E.tideAt(place, (place[1].t + place[2].t)/2, 1.85);
ok(s && /peak flow/.test(s.stage), 'mid-tide is peak flow: ' + (s && s.stage));
// 4. Sun times Brisbane 3 Dec 2026 (expected sunrise ~04:44, sunset ~18:32 AEST)
const day = Date.UTC(2026, 11, 2, 14); // 00:00 AEST 3 Dec
const sky = E.skyEvents(day, day + 86400000, -27.47, 153.03);
console.log('  sunrise', fmt(sky.sunrise[0]), 'sunset', fmt(sky.sunset[0]), 'moonrise', sky.moonrise.map(x=>fmt(x)), 'transit', sky.transit.map(x=>fmt(x)));
const sr = new Date(sky.sunrise[0]); const srMin = ((sr.getUTCHours()+10)%24)*60 + sr.getUTCMinutes();
const ss = new Date(sky.sunset[0]); const ssMin = ((ss.getUTCHours()+10)%24)*60 + ss.getUTCMinutes();
ok(Math.abs(srMin - (4*60+44)) <= 4, 'Brisbane sunrise 3 Dec ≈ 04:44');
ok(Math.abs(ssMin - (18*60+32)) <= 5, 'Brisbane sunset 3 Dec ≈ 18:32');
// 5. Moon phase: full moon 24 Dec 2026, new moon 9 Dec 2026
const full = E.moonIllum(Date.UTC(2026, 11, 24, 12)), nw = E.moonIllum(Date.UTC(2026, 11, 9, 12));
ok(full.fraction > 0.97, 'full moon 24 Dec 2026: ' + full.fraction.toFixed(3) + ' ' + E.phaseName(full.phase));
ok(nw.fraction < 0.03, 'new moon 9 Dec 2026: ' + nw.fraction.toFixed(3) + ' ' + E.phaseName(nw.phase));
// 6. Closures
const barra = { closures: [{ state: 'QLD', from: '11-01', to: '01-31', note: 'East coast closed season' }] };
ok(!!E.closureFor(barra, 'QLD', Date.UTC(2026, 11, 3, 2), 'Australia/Brisbane'), 'barra closed 3 Dec 2026 QLD');
ok(!E.closureFor(barra, 'QLD', Date.UTC(2027, 1, 2, 2), 'Australia/Brisbane'), 'barra open 2 Feb 2027 QLD');
ok(!!E.closureFor(barra, 'QLD', Date.UTC(2027, 0, 31, 2), 'Australia/Brisbane'), 'barra closed 31 Jan 2027');
// 7. Point in polygon
const sq = { type: 'Polygon', coordinates: [[[153,-27],[153.1,-27],[153.1,-27.1],[153,-27.1],[153,-27]]] };
ok(E.pointInGeom([153.05,-27.05], sq) && !E.pointInGeom([153.2,-27.05], sq), 'point-in-polygon');
// 8. Pressure
ok(E.pressureScore(1012, 1013, 1014).v === 1 && E.pressureScore(1020, 1018, 1012).v < 0.4, 'pressure: falling slowly best, post-front worst');
// 9. New tide preferences (v1.1)
const H0 = Date.UTC(2026, 11, 5, 0), ev2 = [{ t: H0, h: 0.4, type: 'L' }, { t: H0 + 6.2*3600000, h: 2.0, type: 'H' }, { t: H0 + 12.4*3600000, h: 0.4, type: 'L' }];
const at = hrs => E.tideAt(ev2, H0 + hrs*3600000, 1.8);
ok(E.tidePrefScore('high2', at(5)) === 1 && E.tidePrefScore('high2', at(7.5)) === 1, 'high2: within 2 h of high scores 1');
ok(E.tidePrefScore('high2', at(0.5)) < 0.4, 'high2: near low scores low (' + E.tidePrefScore('high2', at(0.5)).toFixed(2) + ')');
ok(E.tidePrefScore('inhalf', at(1.5)) > 0.75 && E.tidePrefScore('inhalf', at(10)) < 0.4, 'inhalf: bottom of incoming good, late run-out poor');
ok(E.tidePrefScore('beforechange', at(5.5)) > 0.9 && E.tidePrefScore('beforechange', at(3)) < 0.4, 'beforechange: lead-up to change > mid-tide');
ok(E.tidePrefScore('outlate', at(10.5)) === 1 && E.tidePrefScore('outlate', at(2)) < 0.3, 'outlate: late run-out 1, run-in low');
// 10. Topwater call
const tw = (c) => E.topwaterCall({ id: 'bream', topwater: true }, { type: 'estuary' }, c);
ok(tw({ light: 'Dawn', cloud: 20, ws: 8, sst: 25, tide: at(10), dirty: false }).level === 'good', 'topwater good: dawn, warm, calm, falling late over flats');
ok(tw({ light: 'Day', cloud: 10, ws: 28, sst: 17, tide: at(2), dirty: true }).level === 'poor', 'topwater poor: bright, windy, cold, dirty');
ok(E.topwaterCall({ id: 'flat', topwater: false }, { type: 'estuary' }, {}) === null, 'no topwater call for flathead');
ok(E.spTide({ tide: 'change', tideBy: { beach: 'high2' } }, { type: 'beach' }) === 'high2' && E.spTide({ tide: 'change', tideBy: { beach: 'high2' } }, { type: 'rock' }) === 'change', 'per-habitat tide preference');
process.exit(fail ? 1 : 0);
