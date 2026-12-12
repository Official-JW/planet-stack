// Planet Stack QA3D: Mine A truck loop on Art's Mine GLB (582676b) + HT-04 truck prop (c0452bd) + Mine operator (9209246).
// The drill fills the truck under the chute; full trucks haul to Art's Refinery (4a70acf) and pay as the bed tips.
// Fixed camera, one-station swipes, tap-an-object upgrade cards, offline catch-up, Earth Coms (Eve) kit, ?dev=1 readout, ?speed=N (QA clock).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { createAccess, accessSeconds, accessDeboardSeconds, accessDeboardShow, HULL_URL, ACCESS_URL, AIRLOCK_URL } from './access1720_bind.mjs';
import { createLv10Tower, towerBoardSeconds, towerDeboardSeconds, setLadderVisible, TOWER_URL } from './lv10_tower.mjs';
import { createCrewVan } from './crew_van.mjs';   // crew van pickup / drop-off after deboarding (stand-in van; see the module)
import { createControlTower } from './control_tower.mjs';   // Control Tower at Launch Pad Lv20 (pad-local, east of the deck)
import { createBayUpgrades } from './bay_upgrades.mjs';   // Shipyard Bay upgrade path Lv1-50 (gc2/bay-upgrades; logic + look hooks, see the module)
const BAY = createBayUpgrades(() => S);   // no-op until BAY.install (after the cards); BAY.shift works from the start
// --- gc/ship-upgrade (begin) ---
import { createShipUpgrade, migrateShipUpgrade, shipUpgradeBusy, shipUpgradeStaffed, shipUpgradeShortfallText, shipUpgradeWorkSec, SHIP_UPGRADE_REQ, BAY_X, PATH_Z, WORK_SEC_DEFAULT } from './ship_upgrade.mjs';
// --- gc/ship-upgrade (end) ---
import { createPadMechazilla, PAD_MZ_URL, PAD_MZ_CAM, PAD_TOWER_LV, PAD_MZ_LV, PAD_TANKS_POS, padTowerSrc, mzBoardSeconds, mzDeboardSeconds } from './pad_mechazilla.mjs';   // gc/mzcrew: Lv10-19 ship tower, Lv20 r2t2 Mechazilla
import { createBooster } from './booster.mjs';   // gc/mechazilla: booster r2 + upright ST-10B cradle (economy/unlock stay on gc2/bay-upgrades)
import { createHallStack } from './hall_stack.mjs';   // door60 r3 staging + sections; Lv30 + ?hallstack=1 only; hall crane uses HB30_* nodes

window.__ps3d = window.__ps3d || {};   // QA hooks (filled in as modules load; see the end of the file)
// ===== balance: all tuning lives here (Director may retune) =====
const CFG = {
  // ===== Phase 1 economy (Locked design, Jacob 10/29; PLANS/ECONOMY_EXECUTION_PLAN.md). Single source for every economy number:
  // other lanes read CFG.econ.* and never edit this block. Step 2 / lanes wire these in; until then the old balance below still runs the game.
  // "~" values and anything marked PLACEHOLDER are inside the plan's ranges or from Engineering Manager 10/29, pending Director's Phase 2 pacing sim.
  econ: {
    startMoney: 25000,                  // Jacob 10/31 17:31 (via Director): start money $25,000 (was $10,000)
    truckLoadPay: 0,                    // Locked: truck loads pay nothing directly (ore feeds the Refinery)
    dropoff: { base: 20000, max: 60000 },    // superseded for live pay: full-hold value is perCrateValue × holdCap() (crate below). Kept so older notes still name the old $20k–$60k curve
    dropoffMin: 20000,                  // Director 10/31 19:52: a drop-off pays at least $20k (max(dropoffMin, crates × per-crate)). A full hold is above this at every purity
    crate: { base: 5000, step: 2500 },  // $5,000 + $2,500 for each Refinery purity level above the start (purLv 1 / 40%). Lv13 (100%) = $35,000/crate
    // S.shipLv 0..5 is Lv1..Lv6 (missing / old saves stay 0 = Lv1). cost is the price TO REACH that row.
    // flight is the round-trip multiplier (launch + away + land) frozen onto the trip (sh.fm) at liftoff.
    // $1.01M is 200000×1.5^4 = 1012500 (fmt shows $1.01M). residents: 2 flyers keep seats.
    ship: { residents: 2, lv: [
      { hold: 20, seats: 4, engines: 6, flight: 1, cost: 0 },
      { hold: 22, seats: 6, engines: 7, flight: 0.9, cost: 200000 },
      { hold: 24, seats: 8, engines: 8, flight: 0.8, cost: 300000 },
      { hold: 26, seats: 10, engines: 9, flight: 0.7, cost: 450000 },
      { hold: 28, seats: 12, engines: 10, flight: 0.6, cost: 675000 },
      { hold: 30, seats: 14, engines: 11, flight: 0.5, cost: 1012500 },
    ] },
    launchPay: 20000,                   // flat $20k once at lift-off, only for a full hold (holdCap()); empty or short pays $0. 50% while away, like drop-offs
    launchMinFrac: 1,                   // full hold: launch pay needs ceil(launchMinFrac × holdCap()) crates. Was 0.5 (half hold, 10 of 20)
    launchBelowMin: 'allow0',           // under a full hold: 'allow0' shows +$0 and the crates still needed; 'block' greys the launch. The sim still launches only when full
    firstLaunchFree: true,              // the first-crate Eve note still rings once (S.cg.fl). It does not pay launchPay for a short hold
    costBumpFromTier: 3, costBump: 1.20,   // gc-retune (Director 20:09; sim try 2 of 2: +15% gave 3-week Mars D18, +20% D19): every upgrade track costs x costBump from tier (level) costBumpFromTier up (Lv3→4 on); tiers 1-2 unchanged
    purity: { base: 0.40, max: 1.00, step: 0.05, first: 8000, cost0: 15000, costGrowth: 1.6 },   // Locked: starts ~40%. max/step PLACEHOLDER (Lv1 40% → Lv13 100%); cost: early $10k–15k, ×1.6/level
    fuel: { price: 0, refuelSec: 30 * 60, refuelMinSec: 5 * 60, levels: 10, refuelTable: [1800, 1475, 1210, 990, 810, 665, 545, 445, 365, 300], first: 8000, cost0: 12000, costGrowth: 1.6, tank: 100, makePerMin: 4, makePerLvl: 1, stockCap: 200, stockStart: 200, oldSaveStock: 200 },   // Locked: fuel free. Jacob 11/20: 10 levels, 30 → 5 min; GD table (refuelTable rules, spec refuel_levels.md; refuelMinSec informational). Was Lv1 30 → Lv5 10 min, −5 min/level; cost: early $10k–15k, ×1.6. Fuel stock (Director 10/29 16:40): tank 100 fuel (1% = 1), make 4/min, stock cap 200, new game / old saves full
    // P2-FUEL (Director LOCKED 10/31 8:29-8:31 AM PT; STATUS/engineering.md 246, QA/phase2_sim/summary_v4.md fuel table): LOX + LCH4 output per minute
    // = makePerMin + makePerLvl·(FuelLv−1) → 4/5/6/7/8 at Lv1-5; stock cap = stockCap·out/makePerMin (200·out/4) → 200/250/300/350/400. See fuelMake / fuelCap.
    // Phase 2 unlock prices (Director LOCKED 10/31 8:29 AM PT; QA/phase2_sim/summary_v4.md 'Price table' + prices_v4.csv). Constants only: no unlock code reads them yet.
    p2Prices: { pad: 25000, truck2: 150000, dock: 400000, habitat: 750000, shipyard: 1000000, ship2: 2500000,
                v2PerShip: 2000000, v3PerShip: 3000000, mars: 5500000 },   // V2 / V3 hull: per ship (ship 1 and ship 2 each pay it); all 11 buys total $19.3M
    chute: { cost0: 15000, costGrowth: 1.8 },        // Director 10/31 22:23 (via EM): chute starts at $15k (was $25k), ×1.8 per level
    drill: { first: 8000, cost0: 10000, costGrowth: 1.6 },        // Locked: early upgrades $10k–15k, ×1.6 per level (drill takes the low end, PLACEHOLDER)
    offline: { rate: 0.5, capSec: 4 * 3600 },        // Locked: offline earnings 50%, 4 h cap, same rules as live (dropoffValue)
    specialistTripCost: 0,              // Locked: specialist trip costs OFF for now
    oldSaveTopUp: true,                 // Director 10/29 ruling: true = an old save below startMoney is topped up to it once (tu flag); false = old saves keep their money
    offlineDropoff: true,               // Director 10/29 ruling: true = a landing while away pays at offline.rate (4 h cap), one Eve summary on return; false = held, paid in full when the player is back
    offlineFormula: false,              // false = the catch-up replay is the only source of offline drop-off money; true = also credit offlineEarn() (formula estimate; double-pays with the replay)
    payAt: 'earth',                     // Director 10/29 ruling: 'earth' = credited mid-trip (away phase half-way, ship at Earth); 'touchdown' = credited at the Moon touchdown
    eveDeliveredCall: true,             // Director open call: true = Eve rings 'Cargo delivered! +$X' (HUD dims); false = money pop-up + Updates line only
    deposits: false,                    // removed 11/07: the v1 click-rock is gone (meshes stripped, no spawns/taps/pay). Leftover save fields are ignored. This flag is not read.
  },
  startMoney: 500, startCrystals: 0, showCrystals: false,   // startMoney: replaced by CFG.econ.startMoney just below CFG (Step 2). Jacob 10/23: crystals are a paid currency (shop later); counter hidden, nothing grants them
  oreValue: 1,                          // $ per ore
  drillRate0: 6, drillRatePerLvl: 3,    // ore/min at Lv1, + per level
  drillScalePerLvl: 0.08, drillScaleStop: 6,
  // HT-04 truck loop (Director 10/23): park under the chute, fill, auto-depart when full, 12 s haul leg, tip at the Refinery, 12 s back
  fill0: 120, chuteMul: 0.80, fillFloor: 15, chuteMax: 11,   // fill s at Lv1; Chute Feed Rate ×0.80/level (Director 20:58 B8); 15 s floor (reached at Lv11 = max)
  load0: 12, loadPerLvl: 6,             // ore per load (12 at drill Lv1, +6 per drill level; × oreValue for the ore/min readout). Phase 1: loads pay $0 (CFG.econ.truckLoadPay)
  richFill: 0.25, richBonus: 8, richPayDelay: 1.0,            // deposit tap: +25% bed (tweened over the 1 s truck_load_rich), bonus pays ~1 s later
  roverMax: 2,                          // ca-truck2: HT-04 fleet cap (S.rovers 1..roverMax); Truck 2 costs CFG.econ.p2Prices.truck2 (dead roverBonus / roverCost removed, no readers)
  crew0: 4,                             // starting crew; the Mine operator (Operator_Deck) is one of them
  popMax: 100,                          // gc-crewpick: Moon base population cap (addPopulation); Habitat card shows N / 54 people
  depositMax: 2, depositEvery: 8,
  awayCardMin: 5, offlineAfterSec: 300,   // (offlineRate / offlineCapSec: set from CFG.econ.offline just below) Director 10/23: the 50% cut + away card only after 5 min away; shorter locks catch up at full rate
  saveEvery: 3,
  hallDoor: { clip: 'hall_door_open', openSec: 1.2 },   // Director 20:58: open once and stay open; longer clips (8c9cee7 3.6 s loop) use 0–openSec
  shipyardCrawlerStopX: 700,   // Director 21:17 (via EM): the crawler PARKS OUTSIDE HB-1 at world x ≈ 700 (Art v3: x 699.9 puts its front contacts at 714). Never drive in to
                               // HB1_Door_Front (world 708): the ~17 m opening is narrower than the 26.6 m tracks. Nothing drives a crawler to the Shipyard yet; any later crawler / ship-move code must stop here
  // He-3 cargo loop (Director 10/23 spec). ALL numbers below are PLACEHOLDERS pending Director sign-off (see the cargo note in the commit report)
  // Director 20:34: boxValue 36 (full hold $360), fuel → refuelSec() (CFG.econ.fuel, Refinery lane), away 600 s, launch/land 8 s, bay 12, pallet 8; partial launch from the Launch button
  dock: { cap: 40, loadS: 3.0, storeS: 3.0 },   // ca-dock (Director via EM 10/31): cap = Cargo Dock stock cap (boxes, saved as S.cg.dk; the only copy); loadS = s per box, Dock -> hold (Dock-first loading while the ship is on the pad); gc-dockfix: storeS = s per crate of the flatbed's Dock store stop (was a fixed 31.4 s per 2-crate trip)
    cargo: { sealSec: 4, perTrip: 2, refLoadSec: 12, padUnloadSec: 12, checkSec: 2, walkOutSec: 4.0, walkBackSec: 4.4, holdLoadSec: 10, rideSec: 2.8, rideDoorSec: 2.0, reopenSec: 1, craneLoadSec: 7, bayCap: 12, holdCap: 10, palletCap: 8,   // holdCap = art Hold_01..10 marker count only; live capacity is holdCap()  // craneLoadSec: one crate's crane / conveyor-lift job is at least this many seconds (gc-crane-slow). Longer jobs stay (bay→hold 15, refinery 12, pad unload 18). Shorter ones (Dock→hold, ride, Dock store-per-crate) stretch evenly — no added pauses.
           launchSec: 8, awaySec: 600, landSec: 8, boxValue: 36,
           firstTrip: 1, starterCrate: 1 },   // gc-dockfix item 6 (first run only): a new save's first flatbed trip leaves with firstTrip crate(s); a new save starts with starterCrate sealed crate(s) on the Refinery pallet
  // music (Director 20:35): Every Day Stuff sources CC0 tracks, Jacob picks; list file names found in qa3d/audio/music/ here. Empty = silent.
  music: { dir: 'audio/music/', tracks: ['outer_space_loop.mp3', 'space_flight.mp3', 'devonair.mp3', 'freame.mp3'],   // rotates; outer_space_loop = main track (Jacob 20:56)
           vol: 0.28, duckTo: 0.35, dwellSec: 150, xfadeSec: 4 },
  // Eve stays text-only (no TTS). Optional recorded line audio: { beatId: ['file_for_line_0.mp3', null, …] } under audio/eve/; plays only if listed here.
  eveVoice: { dir: 'audio/eve/', lines: {} },
};
CFG.startMoney = CFG.econ.startMoney;   // Jacob 10/31 17:31: $25,000
CFG.offlineRate = CFG.econ.offline.rate; CFG.offlineCapSec = CFG.econ.offline.capSec;   // same 0.5 / 4 h as before, now read from the econ block
// Full-hold Earth pay at purity p, at the ship's CURRENT capacity (holdCap()). Per-crate price is perCrateValue: $5k + $2.5k per purity level above the start.
function dropoffValue(purity) {
  return Math.round(perCrateValue(purity) * holdCap());
}
const CAM = { halfW: 7.5, elev: 18, lookY: 2.5 };   // fixed camera: ~15 m wide in portrait, 18° down

// ===== DEV build (Engineering Manager 10/29 22:28, Jacob via Director): tester-code start screen, per-code saves, Worker lock client.
// No cheats/skips here: every QA query flag (?dev, ?speed, ?fresh, ?dockfill, ?board, ...) is ignored; only ?rm=1 (reduced motion) passes through.
// Test-only flags (read from QD, never from Q): ?mock=1 in-page mock Worker (codes 00000..00010), ?mock=down unreachable, ?mock=drop heartbeats fail
// after the first success; with ?mock: ?hb=N heartbeat seconds, ?hbfail=N seconds of failed heartbeats before the reconnect screen (default 300).
const DEV_WORKER_URL = 'https://planet-stack-dev.official-jw.workers.dev';   // Code Assistant's Worker, e.g. 'https://ps-dev.<acct>.workers.dev' (no trailing slash). Empty + no ?mock = unreachable
const QD = new URLSearchParams(location.search);
const Q = new URLSearchParams(); if (QD.get('rm') === '1') Q.set('rm', '1');
// QA fast-forward (EM 10/31 15:24, Director/Jacob): ?qa=1&ts=N, dev/ only. qa and ts are the ONLY QA flags read here (from QD, like ?mock); every
// other QA flag stays stripped (Q above). ts = game-clock scale, 1–60 (decimals OK, out of range clamps, missing/invalid = 1). qa=1 also adds
// window.PS_QA (skipToTouchdown) and, when ts ≠ 1, a small 'QA xN' badge. Off (no flag, or not under /dev/): scale 1, no hook, no badge.
// EM 15:14: it activates ONLY after a valid tester code passes the gate (QA_GATE, set on the gate's success path; QA_ON is computed after the gate's await).
const QA_DEV = /(^|\/)dev\/(index\.html)?$/.test(location.pathname);   // only the dev/ page (live/, qa3d-next/ ship their own main.js and never read these)
const QA_REQ = QA_DEV && QD.get('qa') === '1';   // requested by the URL; nothing happens until the gate passes
let QA_GATE = false;                              // true only once the gate accepted a code (Worker list + lock held)
const qaScale = (v) => { const n = v === null || v === undefined || String(v).trim() === '' ? NaN : Number(v); return isFinite(n) ? Math.min(60, Math.max(1, n)) : 1; };
const DEV_LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);   // QA run 2 BUG-1: ?mock= is honoured only on a local test server (any port); anywhere else it is ignored and the real Worker check runs
const MOCK = DEV_LOCAL && ['1', 'down', 'drop'].includes(QD.get('mock')) ? QD.get('mock') : '';
let DEVHALT = false;   // set by devHalt(): game loop stopped, save() a no-op, heartbeat stopped (code in use elsewhere / taken by another tab)
const PSD = window.PS_DEV = Object.assign(window.PS_DEV || {}, { WORKER_URL: DEV_WORKER_URL, code: null, build: document.body.dataset.tag || 'DEV',
  v: ((document.querySelector('script[src*="dev/main.js"]') || {}).src || '').split('v=')[1] || '', mock: MOCK,
  settingsEl: document.getElementById('setPop'), canvas: null, renderNow: null });
const DEVMSG = { unreachable: "Can't reach the tester server. Try again in a minute.", in_use: 'This code is in use on another device.', tab: 'This code is already open in another tab.',
  bad_code: "That code isn't valid. Check it and try again.", format: 'Enter your 5-digit tester code.' };
const devDeviceId = (() => { const k = 'planetstack-dev-device'; let id = null; try { id = localStorage.getItem(k); } catch (e) {}
  if (!id) { id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)); try { localStorage.setItem(k, id); } catch (e) {} }
  return id; })();
// PS_DEV.deviceInfo (getter, fresh every read) for CA's bug form: { type, os, browser, browserVersion, screen:'WxH', viewport:'WxH', dpr, orientation, touch, userAgent }.
// iPadOS 13+ reports a Mac user agent: a 'Macintosh' UA with maxTouchPoints > 1 is an iPad.
function devDeviceInfo() {
  const ua = navigator.userAgent || '', tp = navigator.maxTouchPoints || 0, m = (re) => { const x = re.exec(ua); return x ? x[1] : ''; };
  const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && tp > 1), iphone = /iPhone|iPod/.test(ua), android = /Android/.test(ua);
  const iosV = m(/OS (\d+(?:_\d+)*) like Mac/).replace(/_/g, '.') || (ipad ? m(/Version\/(\d+(?:\.\d+)*)/) : '');
  const type = ipad ? 'iPad' : iphone ? 'iPhone' : android ? (/Mobile/.test(ua) ? 'Android phone' : 'Android tablet') : /Mobi/.test(ua) ? 'mobile' : 'desktop';
  const os = ipad ? ('iPadOS ' + iosV).trim() : iphone ? ('iOS ' + iosV).trim() : android ? ('Android ' + m(/Android (\d+(?:\.\d+)*)/)).trim()
    : /Windows NT/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'ChromeOS' : /Mac OS X/.test(ua) ? ('macOS ' + m(/Mac OS X (\d+(?:[._]\d+)*)/).replace(/_/g, '.')).trim() : /Linux/.test(ua) ? 'Linux' : 'unknown';
  const B = [['Edge', /(?:Edg|EdgiOS|EdgA)\/([\d.]+)/], ['Opera', /(?:OPR|OPiOS)\/([\d.]+)/], ['Samsung Internet', /SamsungBrowser\/([\d.]+)/], ['Firefox', /(?:FxiOS|Firefox)\/([\d.]+)/],
    ['Chrome', /(?:CriOS|Chrome|HeadlessChrome)\/([\d.]+)/], ['Safari', /Version\/([\d.]+).*Safari/]];
  let browser = 'unknown', browserVersion = ''; for (const [n, re] of B) { const v = m(re); if (v) { browser = n; browserVersion = v; break; } }
  if (browser === 'Chrome' && /HeadlessChrome/.test(ua)) browser = 'Chrome (headless)';
  const so = screen.orientation && screen.orientation.type, orientation = so ? so.split('-')[0] : (innerWidth > innerHeight ? 'landscape' : 'portrait');
  return { type, os, browser, browserVersion, screen: `${screen.width}x${screen.height}`, viewport: `${innerWidth}x${innerHeight}`, dpr: window.devicePixelRatio || 1,
    orientation, touch: tp > 0 || 'ontouchstart' in window, userAgent: ua };
}
Object.defineProperty(PSD, 'deviceInfo', { get: devDeviceInfo, enumerable: true, configurable: true });
// in-page mock Worker (same contract as CA's worker.js; no network request is ever made)
const MOCKW = { codes: Array.from({ length: 11 }, (_, i) => String(i).padStart(5, '0')), held: {}, beats: 0,
  handle(method, path, body) {
    if (MOCK === 'down') return { unreachable: true };
    if (method === 'GET' && path === '/codes') return { status: 200, json: { codes: this.codes.slice() } };
    if (method === 'POST' && path === '/lock') { const b = body || {};
      if (!this.codes.includes(b.code)) return { status: 400, json: { ok: false, reason: 'bad_code' } };
      const h = this.held[b.code];
      if (b.op === 'acquire') { if (h && h !== b.deviceId) return { status: 409, json: { ok: false, reason: 'in_use' } }; this.held[b.code] = b.deviceId; return { status: 200, json: { ok: true, ttl: 90 } }; }
      if (b.op === 'beat') { if (MOCK === 'drop' && !this.healed && ++this.beats > 1) return { unreachable: true };
        if (h !== b.deviceId) return { status: 404, json: { ok: false, reason: 'not_held' } }; return { status: 200, json: { ok: true, ttl: 90 } }; }
      if (b.op === 'release') { if (h !== b.deviceId) return { status: 404, json: { ok: false, reason: 'not_held' } }; delete this.held[b.code]; return { status: 200, json: { ok: true } }; }
    }
    return { status: 404, json: { ok: false, reason: 'not_found' } };
  } };
// one Worker call: { status, json } or { unreachable: true } (network error, 5 s timeout, no URL); 2xx/4xx bodies are passed through
async function devReq(method, path, body, opt = {}) {
  if (MOCK) { await new Promise(r => setTimeout(r, 60)); return MOCKW.handle(method, path, body); }
  const base = (window.PS_DEV.WORKER_URL || '').replace(/\/+$/, ''); if (!base) return { unreachable: true };
  const ac = typeof AbortController === 'function' ? new AbortController() : null, to = setTimeout(() => ac && ac.abort(), opt.timeout || 5000);
  try { const r = await fetch(base + path, { method, signal: ac ? ac.signal : undefined, cache: 'no-store', keepalive: !!opt.keepalive,
      ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'text/plain;charset=UTF-8' } } : {}) });   // text/plain: no CORS preflight
    let j = null; try { j = await r.json(); } catch (e) {}
    if (r.status >= 500) return { unreachable: true };
    return { status: r.status, json: j || {} };
  } catch (e) { return { unreachable: true }; } finally { clearTimeout(to); }
}
const devLockRes = (r) => r.unreachable ? { ok: false, reason: 'unreachable' } : r.json && r.json.ok ? { ok: true, ttl: r.json.ttl || 90 }
  : { ok: false, reason: (r.json && r.json.reason) || (r.status === 409 ? 'in_use' : r.status === 400 ? 'bad_code' : r.status === 404 ? 'not_held' : 'unreachable') };
async function devCodes() { const r = await devReq('GET', '/codes'); if (r.unreachable || r.status < 200 || r.status >= 300) return null;
  const j = r.json; const a = Array.isArray(j) ? j : j && Array.isArray(j.codes) ? j.codes : null; return a ? a.map(String) : null; }
// PS_DEV.lock (CA may replace this object; the game always calls window.PS_DEV.lock.* at call time)
PSD.lock = { code: null, held: false,
  async acquire(code) { const r = devLockRes(await devReq('POST', '/lock', { code, deviceId: devDeviceId, op: 'acquire' })); if (r.ok) { this.code = code; this.held = true; } return r; },
  async heartbeat() { if (!this.code) return { ok: false, reason: 'not_held' }; return devLockRes(await devReq('POST', '/lock', { code: this.code, deviceId: devDeviceId, op: 'beat' })); },
  // release (lock fix 10/31): idempotent (held=false first). Gate = tabMine(), not tabOwn(): a missing/unreadable localStorage tab lock (storage full or
  // blocked) no longer skips the release; only another tab's lock does. Sent with sendBeacon first (survives unload in every browser, incl. Firefox < 133,
  // which ignores fetch keepalive), then fetch keepalive if sendBeacon is missing or refuses (returns false). text/plain body: CORS-safelisted, so no
  // preflight; the Worker reads it with req.json() and checks Origin (both send it). -> 'beacon' | 'keepalive' | 'mock' | '' (not sent)
  release() { if (!this.code || !this.held || !tabMine()) return ''; this.held = false;   // only the tab that holds the tab lock (tabs share the deviceId)
    const body = { code: this.code, deviceId: devDeviceId, op: 'release' };
    if (MOCK) { MOCKW.handle('POST', '/lock', body); return 'mock'; }
    const base = (window.PS_DEV.WORKER_URL || '').replace(/\/+$/, ''); if (!base) return '';
    const s = JSON.stringify(body);
    try { if (navigator.sendBeacon && navigator.sendBeacon(base + '/lock', new Blob([s], { type: 'text/plain;charset=UTF-8' }))) return 'beacon'; } catch (e) {}
    try { fetch(base + '/lock', { method: 'POST', keepalive: true, cache: 'no-store', body: s, headers: { 'Content-Type': 'text/plain;charset=UTF-8' } }).catch(() => {}); return 'keepalive'; } catch (e) { return ''; } } };
// ===== DEV: one game tab per code per browser (QA run 2 BUG-2). Browser-local only (BroadcastChannel + a localStorage heartbeat lock as the fallback),
// never the Worker, so other devices are unaffected. Lock 'planetstack-dev-tab-<code>' = { id, n, t }: id = this tab's sessionStorage id (a reloaded tab
// finds its own lock and takes it at once, even if pagehide never ran), n = this page load's nonce, t = last beat. Beat every 2 s on a timer (no per-frame
// work), stale after 6 s (crashed / killed tab). A claim first asks live tabs on the channel ('ask' → 'here'), so a fresh lock from a living tab blocks and
// a dead one does not. Released on pagehide. A blocked tab never starts the game, never reads or writes the save and never calls the Worker lock.
const TAB_BEAT = 2000, TAB_STALE = 6000, TAB_ASK_MS = 300, tabKey = (c) => 'planetstack-dev-tab-' + c;
const tabRand = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const TAB = { id: '', n: tabRand(), code: '', held: false, since: 0, timer: 0, ask: null, watch: '', bc: null };
TAB.id = (() => { const k = 'planetstack-dev-tabid'; let v = ''; try { v = sessionStorage.getItem(k) || ''; } catch (e) {} if (!v) { v = tabRand(); try { sessionStorage.setItem(k, v); } catch (e) {} } return v; })();
const tabRead = (c) => { try { const v = JSON.parse(localStorage.getItem(tabKey(c)) || 'null'); return v && typeof v === 'object' && v.n ? v : null; } catch (e) { return null; } };
const tabWrite = () => { try { localStorage.setItem(tabKey(TAB.code), JSON.stringify({ id: TAB.id, n: TAB.n, t: Date.now() })); } catch (e) {} };
const tabOther = (L) => !!L && L.n !== TAB.n && L.id !== TAB.id && Date.now() - (+L.t || 0) < TAB_STALE;   // a live lock that isn't this tab's
const tabOwn = () => { if (!TAB.held) return false; const L = tabRead(TAB.code); return !!L && L.n === TAB.n; };   // this page holds the tab lock at this moment
const tabMine = () => { if (!TAB.held) return false; const L = tabRead(TAB.code); return !L || L.n === TAB.n; };   // held by this page and not taken by another tab (an unreadable / unwritten lock counts as ours)
const tabSend = (m) => { try { if (TAB.bc) TAB.bc.postMessage(m); } catch (e) {} };
try { TAB.bc = typeof BroadcastChannel === 'function' ? new BroadcastChannel('planetstack-dev-tabs') : null; } catch (e) { TAB.bc = null; }
if (TAB.bc) TAB.bc.onmessage = (e) => { const m = e.data || {}; if (!m || m.n === TAB.n) return;
  if (m.type === 'ask' && TAB.held && m.code === TAB.code) tabSend({ type: 'here', code: TAB.code, n: TAB.n, to: m.n });
  else if (m.type === 'here' && TAB.ask && m.to === TAB.n && m.code === TAB.ask.code) TAB.ask.busy = true;
  else if (m.type === 'claim' && TAB.held && m.code === TAB.code) { if (Date.now() - TAB.since < 1500 && TAB.n < m.n) return; tabLost(); }   // simultaneous claims: lower nonce keeps it; otherwise we were frozen and lost it
  else if (m.type === 'free' && TAB.watch && m.code === TAB.watch) tabFreed(); };
async function tabClaim(code) {           // -> true when this tab now holds the code's tab lock
  const L = tabRead(code);
  if (!TAB.bc && tabOther(L)) return false;
  if (TAB.bc) { TAB.ask = { code, busy: false }; tabSend({ type: 'ask', code, n: TAB.n }); await new Promise(r => setTimeout(r, TAB_ASK_MS)); const busy = TAB.ask.busy; TAB.ask = null;
    if (busy) { if (L && L.id === TAB.id) { TAB.id = tabRand(); try { sessionStorage.setItem('planetstack-dev-tabid', TAB.id); } catch (e) {} } return false; }   // a duplicated tab copied our sessionStorage id
    if (tabOther(L)) return false; }      // fresh lock, no answer (that tab is frozen right now): wait for it to go stale
  if (tabOther(tabRead(code))) return false;
  TAB.code = code; TAB.held = true; TAB.since = Date.now(); tabWrite(); tabSend({ type: 'claim', code, n: TAB.n });
  clearInterval(TAB.timer); TAB.timer = setInterval(tabBeat, TAB_BEAT); return true;
}
function tabBeat() { if (!TAB.held) return; const L = tabRead(TAB.code); if (L && L.n !== TAB.n && Date.now() - (+L.t || 0) < TAB_STALE) return tabLost(); tabWrite(); }   // someone else's live lock: we lost it while frozen
function tabRelease() { clearInterval(TAB.timer); TAB.timer = 0; if (!TAB.held) return; TAB.held = false; const L = tabRead(TAB.code);
  if (L && L.n === TAB.n) { try { localStorage.removeItem(tabKey(TAB.code)); } catch (e) {} } tabSend({ type: 'free', code: TAB.code, n: TAB.n }); }
function tabLost() { clearInterval(TAB.timer); TAB.timer = 0; TAB.held = false; devHalt(DEVMSG.tab, 'tab'); }   // the lock is the other tab's: leave it
// full-screen stop message (#devStop). reload: show RELOAD now; otherwise it appears once the other tab lets go (tabFreed)
function devStopShow(text, reload, sub) { const el = document.getElementById('devStop'); document.getElementById('devStopMsg').textContent = text;
  document.getElementById('devStopSub').textContent = sub || ''; document.getElementById('devStopBtn').hidden = !reload; el.hidden = false; el.classList.add('on');
  window.__ps3d.stopMsg = text; window.__ps3d.stopReload = !!reload; }
document.getElementById('devStopBtn').addEventListener('click', (e) => { e.stopPropagation(); location.reload(); });
for (const ev of ['pointerdown', 'click', 'touchstart', 'keydown']) document.getElementById('devStop').addEventListener(ev, (e) => e.stopPropagation());
function tabFreed() { if (!TAB.watch) return; TAB.watch = ''; clearInterval(TAB.wt); devStopShow(DEVMSG.tab, true, 'The other tab has closed. Reload to play here.'); }
function tabBlocked(code) {               // second tab: message only; RELOAD once the other tab closes ('free') or its lock goes stale (2 s check, no game running)
  TAB.watch = code; devStopShow(DEVMSG.tab, false, 'Close the other tab to play here.'); window.__ps3d.tabBlocked = code;
  clearInterval(TAB.wt); TAB.wt = setInterval(() => { if (!tabOther(tabRead(code))) tabFreed(); }, TAB_BEAT);
}
// stop the game for good on this page: loop stopped, no more saves (the save is left as it is), heartbeat stopped, the Worker lock is not released
// (it is the other tab's / device's now, and a tab shares this browser's deviceId), music paused. Reload starts over at the code screen.
function devHalt(text, why) { if (DEVHALT) return; DEVHALT = true; window.__ps3d.halted = why || 'stop';
  try { window.PS_DEV.lock.held = false; } catch (e) {}
  const hb = window.PS_DEV.hb; if (hb) { hb.stopped = true; clearTimeout(hb.t); }
  if (why !== 'tab') tabRelease();
  try { MUS.ctx && MUS.ctx.suspend(); } catch (e) {}
  const rc = document.getElementById('recon'); if (rc) { rc.classList.remove('on'); rc.hidden = true; }
  devStopShow(text, true, why === 'tab' ? 'This tab has stopped. Your game carries on in the other tab.' : 'This tab has stopped. Reload to try again.');
  if (why === 'in_use') { try { devRetakeStart(); } catch (e) {} }   // lock return fix 10/31: another device has the code; take it back here once it lets go (see devRetake)
}
addEventListener('pagehide', () => { try { window.PS_DEV.lock.release(); } catch (e) {} tabRelease(); });   // Worker lock first, while we still own the tab lock
document.addEventListener('visibilitychange', () => { if (!document.hidden) tabBeat(); });
// start screen: wait for a code the Worker accepts (GET /codes, then lock.acquire); nothing else in this file runs until then
const DEV_CODE = await new Promise((resolve) => {
  const g = document.getElementById('gate'), inp = document.getElementById('gateCode'), btn = document.getElementById('gateGo'), msg = document.getElementById('gateMsg');
  document.getElementById('gateBuild').textContent = PSD.build + (PSD.v ? ' · ' + PSD.v : '');
  inp.value = '';   // box starts blank (Jacob 10/30): no example number, no prefilled last code
  g.classList.add('on'); let busy = false;
  const say = (t) => { msg.textContent = t; msg.classList.toggle('on', !!t); window.__ps3d.gateMsg = t; };
  const go = async () => { if (busy) return; const code = inp.value.trim();
    if (!/^\d{5}$/.test(code)) return say(DEVMSG.format);
    busy = true; btn.disabled = true; say(''); btn.textContent = 'CHECKING…';
    try { if (!(await tabClaim(code))) { tabBlocked(code); return; }   // open in another tab of this browser: stop here (no Worker call, no save)
      const ok = await (async () => { const list = await devCodes();
      if (!list) return say(DEVMSG.unreachable);
      if (!list.includes(code)) return say(DEVMSG.bad_code);
      const r = await window.PS_DEV.lock.acquire(code);
      if (!r.ok) return say(DEVMSG[r.reason] || DEVMSG.unreachable);
      return true; })();
      if (!ok) { tabRelease(); return; }   // refused: let the code go for other tabs
      try { localStorage.setItem('planetstack-dev-last', code); } catch (e) {}
      PSD.code = code; QA_GATE = true; g.classList.remove('on'); g.hidden = true; resolve(code);   // QA_GATE: the only place QA fast-forward can be unlocked
    } finally { busy = false; btn.disabled = false; btn.textContent = 'START'; } };
  btn.addEventListener('click', go); inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 5); say(''); });
});
// ===== DEV: player name (EM 10/31 07:30). Asked once per tester code, right after the lock is held and before the game loads; stored as 'name' in the
// planetstack-dev-<code> save (old saves without one get the screen). Shown only as text (textContent, never innerHTML); Eve's greeting voice is a fixed
// clip with no name in it (name_greeting_0). Settings ▸ Name reopens the screen to change it. PS_DEV.playerName = '' until a name is set.
const NAME_MAX = 16;
const devCleanName = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim();
const QA_ON = QA_REQ && QA_GATE && PSD.code === DEV_CODE;   // QA fast-forward active: dev/ + ?qa=1 + a code that passed the gate
const QA_TS = QA_ON ? qaScale(QD.get('ts')) : 1;
const devSaveKey = 'planetstack-dev-' + DEV_CODE;
let devName = (() => { try { const sv = JSON.parse(localStorage.getItem(devSaveKey) || 'null'); return sv && typeof sv === 'object' && !Array.isArray(sv) ? devCleanName(sv.name) : ''; } catch (e) { return ''; } })();
Object.defineProperty(PSD, 'playerName', { get: () => devName, enumerable: true, configurable: true });
function devStoreName(n) {                // writes the name into the code's save at once (merging with whatever is there), so a reload skips the screen
  devName = n; if (DEVHALT) return; let sv = null; try { sv = JSON.parse(localStorage.getItem(devSaveKey) || 'null'); } catch (e) {}
  if (!sv || typeof sv !== 'object' || Array.isArray(sv)) sv = {}; sv.name = n; try { localStorage.setItem(devSaveKey, JSON.stringify(sv)); } catch (e) {}
}
function devAskName(cur = '') {           // resolves with the cleaned name (non-empty). cur = '' on first ask (blank box); the current name when changing it
  return new Promise((resolve) => {
    const g = document.getElementById('nameGate'), inp = document.getElementById('nameIn'), btn = document.getElementById('nameGo'), msg = document.getElementById('nameMsg');
    const say = (t) => { msg.textContent = t; msg.classList.toggle('on', !!t); window.__ps3d.nameMsg = t; };
    inp.value = cur; inp.maxLength = NAME_MAX; say(''); g.hidden = false; g.classList.add('on'); window.__ps3d.nameGate = true;
    setTimeout(() => { try { inp.focus(); } catch (e) {} }, 50);
    const go = () => { const n = devCleanName(inp.value); if (!n) { inp.value = ''; return say('Enter a name to continue.'); }
      btn.removeEventListener('click', go); inp.removeEventListener('keydown', key); inp.removeEventListener('input', typed);
      g.classList.remove('on'); g.hidden = true; window.__ps3d.nameGate = false; inp.blur(); resolve(n); };
    const key = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); go(); } };
    const typed = () => { if (inp.value.length > NAME_MAX) inp.value = inp.value.slice(0, NAME_MAX); say(''); };
    btn.addEventListener('click', go); inp.addEventListener('keydown', key); inp.addEventListener('input', typed);
  });
}
if (!devName) devStoreName(await devAskName(''));
const TRAIL_ON = Q.get('trail') !== 'off';   // tire-track trail on (default) / ?trail=off: old road strips (see TRAIL_GLB); top-level so every road builder sees it
// ---- Swappable art (pending Director review). The filename carries the commit hash, so it is also the cache-buster.
const MINE_GLB = '../qa3d-next/models/mine_revamp_c9a9394e.glb?v=c9a9394e';   // GD 19:30 via EM: dev only, Art's Mine revamp try 2 (art_next/mine_revamp, md5 c9a9394e) for ca-minerevamp; live stays a60eae4b; was '../qa3d-next/models/mine_cap_fix_v2_a60eae4b.glb?v=a60eae4b';   // ART-SWAP commit 3 (EM 9:00): Art's Mine cap fix v2 (art_next/mine_cap, md5 a60eae4b…; built from 864fab15: recessed status light in the chute-box top, only Base_Paint + Tier_03 primitives edited, 12 meshes / 14 draws / 0 textures, 16,594 → 16,740 tris, nodes/clips unchanged); was '../qa3d-next/models/mine_864fab15.glb?v=864fab15' — Art 5933388: ef45f6f1 with the painted tire tracks removed (the tire-track trail GLB draws them now), nodes/clips unchanged; was '../qa3d-next/models/mine_ef45f6f1.glb?v=ef45f6f1' (Art 449757b, Director 01:18: painted tire tracks, mid-gray ore/deposits (100,97,92), 14 draws; was cc084a9b)
//  // Art 12bdb4a (Director 23:10): Deposit_01/_02 split into their own fadeable nodes (look unchanged), own copy under qa3d-next/; was 'models/mine_2123a050.glb'
//  // Art a4f93eb (Director 21:17): ore patches + veins baked, 2-lane haul road, fewer Path_* legs; previous: 'models/mine_219e774.glb'
const REFINERY_GLB = '../qa3d-next/models/refinery_efdf3850.glb?v=efdf3850';   // Art refinery_wall_remove try 1 (Jacob 12:33 via Art Manager: "Yes, the Refinery can go in without the wall as is"): 22f13a9d minus RAD-1 radiator wing + loop pipe (204 Base_Paint tris), nodes/skin/clips/materials unchanged; was '../qa3d-next/models/refinery_22f13a9d.glb?v=22f13a9d' — Art 5933388: 93c44166 with the painted ruts removed (the tire-track trail GLB draws them now), nodes/clips unchanged; was '../qa3d-next/models/refinery_93c44166.glb?v=93c44166' (Art d6389a7, Director 00:51: 13 draws, conveyors merged into skinned Base_Paint, sizer_spin, dump_dust opacity_curve, white/cyan posts, painted ruts; was b45b4649)
//   // Art f4d4a2c (Director 21:17): dump bay, r 4.5 U-turn at x −3.5, 3.5 m reverse, dump_dust; previous: 'models/refinery_bb5eed2.glb'
const TURN_SPEED = 4.0;   // m/s through curves (Mine 4.5 m arcs on Path_Out_*/Path_Ret_*, Refinery U-turn Truck_Path_01..07); straights stay TV.v = 8.33
const TURN_R_MAX = 25;    // m: any stretch turning tighter than this radius counts as a curve
const TURN_ACC = 2.5;     // m/s²: max acceleration AND braking anywhere (pull-away, curves, stops, reverse moves) — Playtester B2/B3 20:58
const TURN_GAP = 22;      // m: a straight shorter than this between two bends holds TURN_SPEED through both (Director 20:58 B4)
const ROAD_LAST_SCALE = 1.0;   // haul road: 10 full 8 m tiles + a last tile scaled along X only. 1.0 = 11 full tiles ending at world x 274 (Art's trimmed Refinery road);
                               // 0.75 = ends at x 272, where Refinery 0358ffa's own road starts
const DEV = Q.get('dev') === '1';
const DOCKFILL = Q.has('dockfill') && /\/qa3d-next\//.test(location.pathname);   // QA (Director 11:41): ?dockfill starts the Dock full (CFG.dock.cap); qa3d-next only, never live/
const SAVEKEY = 'planetstack-dev-' + DEV_CODE;   // DEV: one fresh save per tester code (DEV/DOCKFILL are always false here: Q carries no QA flags)   // qa3d-next: own save so it never touches /qa3d/'s save on the same origin; ?dockfill uses its own save so QA's normal save is untouched
if (Q.has('fresh')) try { localStorage.removeItem(SAVEKEY); } catch (e) {}
const SPD = QA_TS, T0 = Date.now();   // the ONE game-clock scale (dev/: ?qa=1&ts=N, else 1; ?speed is stripped here): rawMs/nowMs and the frame's gdt run N× (truck loop, fill, refinery, cargo/ship trip, fuel, deposits, settle/catch-up, 3D anims)
const AWAY_SEC = 60 * SPD, AWAY_MS = AWAY_SEC * 1000;   // EM 15:18: a settle gap counts as 'away' after 60 s of REAL time (= 60·SPD s of game time), so a stall at high ts never runs offline rules; 1x: 60 s / 60000 ms as before
let WARP = 0;   // QA only (__ps3d.warpTo): jumps the game clock forward as live play (no offline rate)
let HOLD = null; // QA only (__ps3d.hold): freezes the game clock so slow test boxes can screenshot an exact pose
const rawMs = () => (SPD === 1 ? Date.now() : T0 + (Date.now() - T0) * SPD) + WARP;
const nowMs = () => (HOLD !== null ? HOLD : rawMs());
const S = { site: 1, money: CFG.startMoney, crystals: CFG.startCrystals, drill: 1, chute: 1, fuelLv: 1, fv: 2, purLv: 1, shipLv: 0, rovers: 1, dep: 0, loads: 0, eve: [], calls: [], log: [], missed: 0, tk: null, pend: [], trips: [], set: { music: true }, rt: nowMs(), ord: 3, ev: 1 };   // ev = economy save version (1 = Phase 1 econ, 10/29). shipLv 0 = base hull (old saves omit it)
let hadRt = false;
try { let sv = JSON.parse(localStorage.getItem(SAVEKEY) || '{}'); if (!sv || typeof sv !== 'object' || Array.isArray(sv)) sv = {}; hadRt = sv.rt > 0;
  migrateSave(sv, hadRt); Object.assign(S, sv); } catch (e) {}
S.rovers = Math.max(1, Math.min(CFG.roverMax, Math.floor(+S.rovers) || 1));   // ca-truck2: saved HT-04 count, default 1, clamped 1..roverMax
S.shipLv = shipLvNow();   // old saves have no shipLv: base hull (0). Clamped 0..ship.levels
// S.site is a station index, so a save keeps its named station across station-order changes (each step runs once):
//   11:12 and older saves (no 'chute'): the Refinery slot (index 2) shifts the later stations by one;
//   ord < 2 (18:44 and older order LS, Mine, Refinery, Pad, Dock, Habitat, Shipyard, Eng): Pad 3→4, Dock 4→3, Habitat 5→6, Shipyard 6→5 (Director 10/24 order)
//   ord < 3 (before the Life Support move 10/31): no index changes (Life Support stays index 0, only its x moves 0 → 910, see SX); a bad or
//   out-of-range site goes back to the Mine (the new-game default). The camera starts at SX[site], so an old save on Life Support opens at 910.
function saveNoBuys(sv) { return ['drill', 'chute', 'fuelLv', 'purLv', 'rovers'].every(k => !(sv[k] > 1)); }   // gc-tapfix: no upgrade ever bought (missing key = base level 1); a declaration: migrateSave runs above this line
function migrateSave(sv, hadRt) {
  if (hadRt && !('chute' in sv) && sv.site >= 2) sv.site++;
  if (!(sv.ord >= 2)) { const m = { 3: 4, 4: 3, 5: 6, 6: 5 }; if (hadRt && sv.site in m) sv.site = m[sv.site]; sv.ord = 2; }
  if (!(sv.ord >= 3)) { if ('site' in sv && !(Number.isInteger(sv.site) && sv.site >= 0 && sv.site < 8)) sv.site = 1; sv.ord = 3; }
  // ev < 1 (6df2e40 and older, pre Phase 1 econ): money, levels and every loop stamp are kept as saved (no wipe, no re-pay); a key holding a
  // non-number or non-finite value is dropped so the new-game default fills it instead of NaN spreading. A truck mid-trip just tips for $0 now.
  if (!(sv.ev >= 1)) {
    for (const k of ['money', 'crystals', 'drill', 'chute', 'rovers', 'dep', 'loads', 'missed', 'site', 'rt']) if (k in sv && !(typeof sv[k] === 'number' && isFinite(sv[k]))) delete sv[k];
    if (sv.money < 0) sv.money = 0; for (const k of ['drill', 'chute', 'rovers']) if (k in sv && sv[k] < 1) sv[k] = 1;
    if (hadRt) sv.tu = 0;               // tu = old-save top-up: 0 = due (old save), 1 = done; new games never get the key
    sv.ev = 1;
  }
  // CFG.econ.oldSaveTopUp (Director open call; gc-tapfix, Director 20:23): a save with NO upgrade bought (every track at its base level) is raised to
  // CFG.econ.startMoney ONCE, whatever its money version (tu); a save with any purchase keeps its money. One-shot flag tu25 (1 = checked, saved), so
  // saves already at tu 1 get the check too; money is never lowered. New games get tu25 = 1 at once (they start at startMoney). false = money kept.
  if (!sv.tu25 && CFG.econ.oldSaveTopUp) { if (hadRt && saveNoBuys(sv) && !(sv.money >= CFG.econ.startMoney)) sv.money = CFG.econ.startMoney; sv.tu25 = 1; if (sv.tu === 0) sv.tu = 1; }
  // --- gc/ship-upgrade (begin) ---
  migrateShipUpgrade(sv);   // 561a538-era saves: specialist counters start at 0; S.upg job stamps default off. Never crashes a missing key.
  // --- gc/ship-upgrade (end) ---
  // gc/refuel10 (spec refuel_levels.md): Fuel Refill 5 → 10 levels. One-shot fv flag: an old Lv1-5 save maps by time to 1/2/4/5/7 (nobody gets
  // slower); new games carry fv 2 from the default S, so they (and any reload after this ran) are never remapped. No money refunded or charged.
  if (!(sv.fv >= 2)) { if (typeof sv.fuelLv === 'number' && isFinite(sv.fuelLv)) sv.fuelLv = [1, 1, 2, 4, 5, 7][Math.max(1, Math.min(5, Math.floor(sv.fuelLv)))]; sv.fv = 2; }   // clamp(floor, 1, 5) inline: clamp is not defined yet at load
  return sv;
}
for (const k of ['eve', 'calls', 'log', 'pend', 'trips']) if (!Array.isArray(S[k])) S[k] = [];
if (!(S.chute >= 1)) S.chute = 1; if (!(S.loads >= 0)) S.loads = 0; if (!(S.missed >= 0)) S.missed = 0;
if (!(S.rt > 0)) S.rt = nowMs();
if (!S.set || typeof S.set !== 'object') S.set = { music: true };
// gc-batch8 Phase 2 buildings (Director 22:43 Habitat spec): S.bt[key] = 1 once bought (saved with S). Missing / bad = not built (every save starts unbuilt).
if (!S.bt || typeof S.bt !== 'object' || Array.isArray(S.bt)) S.bt = {}; for (const k of Object.keys(S.bt)) if (S.bt[k] !== 1) delete S.bt[k];
// gc-crewpick-v2: S.pop is the only population counter (starts at crew0, capped at popMax). Specialists are male, free, and give no bonus;
// they join through addPopulation. habFreeBeds() is defined with the crew roster (freeBeds calls it).
// shipFreePassengerSeats() is the one seat helper: shipSeats() minus tripFly(sh) (saved flyer count, else residentFlyers()).
function addPopulation(n) { const c = CFG.crew0, cap = CFG.popMax, cur = Number.isFinite(+S.pop) ? +S.pop : c; S.pop = Math.max(c, Math.min(cap, Math.floor(cur + (+n || 0)))); return S.pop; }
addPopulation(0);
const CREW_ROLES = [['eng', 'Engineer'], ['bot', 'Botanist'], ['weld', 'Welder'], ['mach', 'Machinist'], ['mech', 'Mechanic'], ['miner', 'Miner']], CREW_HARD = 64, HAB_BEDS = 54;
const crewOk = (a) => Array.isArray(a) ? a.filter(k => CREW_ROLES.some(r => r[0] === k)).slice(0, CREW_HARD) : [];
{ const o = S.crewRoles && typeof S.crewRoles === 'object' && !Array.isArray(S.crewRoles) ? S.crewRoles : {}; S.crewRoles = {}; for (const [k] of CREW_ROLES) S.crewRoles[k] = o[k] >= 0 ? Math.floor(o[k]) : 0; }
// --- gc/ship-upgrade (begin) ---
migrateShipUpgrade(S);
// --- gc/ship-upgrade (end) ---
const freeBeds = () => {
  if (S.bt.hab !== 1) return 0;   // no Habitat: zero picks
  if (typeof habFreeBeds === 'function') { const n = Math.floor(+habFreeBeds()); return n >= 0 ? n : 0; }
  const pop = Number.isFinite(+S.pop) ? +S.pop : CFG.crew0; return Math.max(0, HAB_BEDS - pop);   // conservative: 54 Habitat beds; the 2 flying residents stay in S.pop (they keep their beds)
};
const freeSeats = () => {
  if (typeof shipFreePassengerSeats === 'function') { const n = Math.floor(+shipFreePassengerSeats()); return n >= 0 ? n : 0; }
  return Math.max(0, 4 - 2);   // conservative: unpublished 4-seat cabin minus the 2 flying residents who take seats
};
// Ship hull (this lane). S.shipLv 0..5 = Lv1..Lv6 from CFG.econ.ship.lv. habFreeBeds is not defined here.
function shipTop() { return CFG.econ.ship.lv.length - 1; }
function shipLvNow() {
  const n = Math.floor(+S.shipLv);
  return Math.max(0, Math.min(shipTop(), Number.isFinite(n) ? n : 0));
}
function shipRow(i = shipLvNow()) { const t = CFG.econ.ship.lv; return t[Math.max(0, Math.min(t.length - 1, i | 0))]; }
function holdCap() { return shipRow().hold; }   // Lv1 20 → Lv6 30
function shipSeats() { return shipRow().seats; }   // Lv1 4 → Lv6 14. shipFreePassengerSeats / tripFly read this.
function shipEngines(i = shipLvNow()) { return shipRow(i).engines; }
function shipFlightAt(i = shipLvNow()) { return shipRow(i).flight; }
function seatCap() { return shipSeats(); }
function shipFreePassengerSeats() { return Math.max(0, shipSeats() - tripFly(S.cg && S.cg.sh)); }   // seats minus who is already aboard this trip (saved sh.fly, else residentFlyers())
function shipHoldMax() { return CFG.econ.ship.lv[shipTop()].hold; }
function shipUpgradeCost() {
  const lv = shipLvNow(); if (lv >= shipTop()) return 0;
  return CFG.econ.ship.lv[lv + 1].cost;
}
// Round-trip clock. An in-flight trip keeps the multiplier it lifted off with (sh.fm, saved on sh).
// Old in-flight saves have no fm: they were timed at 100%, so a reload must not shorten them.
function tripFlightMul(sh) {
  if (sh && sh.st && sh.st !== 'pad') return sh.fm > 0 ? sh.fm : 1;
  return shipFlightAt();
}
function shipDur(base, sh) { return base * tripFlightMul(sh || (S.cg && S.cg.sh)); }
function shipFlame(i = shipLvNow()) { return Math.pow(1.08, Math.max(0, i | 0)); }   // +8% flame length and brightness per level above Lv1
const maxPicks = () => S.bt.hab === 1 ? Math.max(0, Math.min(freeSeats(), freeBeds())) : 0;
// legacy saves: ore left in the old bin and unpaid deposit trips settle exactly once, then the new truck loop starts
if (S.bin > 0) S.money += Math.floor(S.bin) * CFG.oreValue; delete S.bin;
// Click-rock leftovers (trip.bonus, S.dep) are ignored: never paid.
S.trips = [];
// truck loop state (all timestamps, ms): c0 fill start, add pre-filled fraction, lr last rich drop, dep departure (0 = parked under the chute),
// paid base load paid for this trip, val base load value frozen at departure, q / qd rich loads queued while the truck is away
if (!S.tk || typeof S.tk !== 'object') S.tk = { c0: nowMs(), add: 0, lr: 0, dep: 0, paid: false, val: 0, q: 0, qd: [] };
if (!Array.isArray(S.tk.qd)) S.tk.qd = [];
if (S.tk) { S.tk.q = 0; S.tk.qd = []; }   // old click-rock queue ignored
if (!Array.isArray(S.pend)) S.pend = []; else S.pend.length = 0;   // old click-rock bonuses dropped, not paid
const save = () => { if (DEVHALT) return; const off = QA_ON ? qaOff() : 0; if (off) qaShift(-off);   // QA: stamps are written in wall-clock time (see qaOff)
  try { localStorage.setItem(SAVEKEY, JSON.stringify(S)); } catch (e) {} if (off) qaShift(off); };
// QA fast-forward saves: at ts=N (or after skipToTouchdown) the game clock runs ahead of the wall clock by qaOff() ms. save() shifts every loop stamp
// back by that much for the write only (the same set stampGuard shifts), so the save holds real wall-clock stamps: a reload without the flag sees
// no future stamps (stampGuard finds no gap) and credits only the real time since the save. Whole ms, so the shift back is exact. 0 = no shift.
function qaOff() { if (!S.tk || !S.cg || !S.cg.fb) return 0; const d = Math.round(nowMs() - Date.now()); return d > 0 ? d : 0; }
function qaShift(d) { shiftTk(d); S.rt += d; for (const a of [S.log, S.calls]) if (Array.isArray(a)) for (const e of a) if (e && e.at > 0) e.at += d; }

const STATIONS = ['Life Support', 'Mine', 'Refinery', 'Cargo Space Dock', 'Takeoff & Landing', 'Shipyard', 'Habitat', 'Engineering'];   // Director 10/24 order (x = i·160: 0, 160, 320, 480, 640, 800, 960, 1120)
const GAP = 160, N = STATIONS.length, MINE = 1, MX = MINE * GAP, REF = 2, RX = REF * GAP;   // stations 160 m apart, origin = i·160 on X
const DOCKI = 3, PADI = 4, SHIPI = 5, HABI = 6;   // Cargo Space Dock x 480, Launch Pad x 640, Shipyard x 800, Habitat x 960
// Life Support move (Director 10/31): per-station x. Indices stay as they are (saves, UPT targets, cards, STATION_GLB); only the x moves.
// Life Support 910 sits between Shipyard 800 and Habitat 960; the others stay at i·160. Swipe / snap / dots / keys follow x order (ORD), not index:
// Mine, Refinery, Dock, Pad, Shipyard, Life Support, Habitat, Engineering. RANK[i] = place of station i in that order.
const SX = STATIONS.map((n, i) => i === 0 ? 910 : i * GAP);
const ORD = SX.map((x, i) => i).sort((a, b) => SX[a] - SX[b]), RANK = []; ORD.forEach((s, r) => { RANK[s] = r; });
const stepSite = (i, dir) => ORD[Math.max(0, Math.min(N - 1, RANK[i] + dir))];   // neighbour in x order (clamped at the ends)
function nearSite(x) { let b = 0; for (let i = 1; i < N; i++) if (Math.abs(x - SX[i]) < Math.abs(x - SX[b])) b = i; return b; }   // station whose x is closest
const _seg = { i0: 0, i1: 0, u: 0 };
function camSeg(x) {               // the two x-order neighbours around x and the 0..1 blend between them (was f = x / GAP); no allocation
  let r = 0; while (r < N - 2 && x > SX[ORD[r + 1]]) r++;
  const a = SX[ORD[r]], b = SX[ORD[r + 1]]; _seg.i0 = ORD[r]; _seg.i1 = ORD[r + 1]; _seg.u = Math.max(0, Math.min(1, (x - a) / (b - a))); return _seg;
}
// ===== pad REST camera (Director 10/25): the ship nodes the rest view is fitted to. A new pad / ship file only needs these names checked
// (node /workspace/padcam_work/padfit.mjs <pad.glb> prints the fit). Every visible mesh under a matched node counts (skinned legs at their pose).
// hull: whole-ship nodes; legs: landing-leg nodes (exact names or the regex). Both must match, else the CAM_OVERRIDE / Cam_Target rest frame is used.
const SHIP_FIT = {
  hull: ['Ship_Placeholder', 'Ship_Hull', 'Ship'],                    // whole subtree: 1042e767 hull mesh; v4 (AA3 297994d8) unnamed hull mesh + Crew_Hatch (+ the skirt under Engine_Ring_Mount / Aft_Skirt_Seat)
  legs: ['Aft_Skirt_Module', 'Aft_Skirt', 'Landing_Legs', 'Gear'],    // the attached gear module (qa3d-next renames its root Aft_Skirt_Module; the GLB's own root is Aft_Skirt): ONE skinned mesh, legs down
  legRe: /^(Gear_(Leg|Knee|Foot)_\w+|Landing_Leg\w*|Leg_\w+|Foot_\w+|Footpad\w*)$/,   // joints count as "legs present"; Gear_Foot_k joints are also added as points (backstop for the skinned spread)
  footRe: /^Gear_Foot_\w+$/,
};
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;

// ===== economy helpers
const rate = () => CFG.drillRate0 + CFG.drillRatePerLvl * (S.drill - 1);           // ore/min
const drillCost = () => econCost(CFG.econ.drill, S.drill);   // Phase 1: CFG.econ.drill cost0 / costGrowth (was CFG.drillCost0 / drillCostGrowth)
const fillSec = (lv = S.chute) => Math.max(CFG.fillFloor, CFG.fill0 * CFG.chuteMul ** (lv - 1));   // Lv2 96 s, Lv5 49 s, Lv10 16.1 s, Lv11 15 s (floor)
const chuteCost = () => econCost(CFG.econ.chute, S.chute);
const chuteLocked = () => S.drill <= 1 && S.chute <= 1;   // gc-tapfix (Director 20:23): the Chute stays locked until the drill is bought (Eve's 'Tap the drill' comes first); prices unchanged. A save that already upgraded the chute stays unlocked   // Phase 1: CFG.econ.chute cost0 / costGrowth (was CFG.chuteCost0 / chuteCostGrowth)
// ===== Refinery upgrades (Phase 1 steps 4-5): one building, two outputs (He-3 crates + ship fuel). Every number comes from CFG.econ (Coder's block).
// cost(lv) = round(cost0 · costGrowth^(lv−1)) is the price of the next level when you are at lv (same rule as drill / chute)
function econCost(tr, lv) { if (lv <= 1 && tr.first != null) return tr.first; const E = CFG.econ; return Math.round(tr.cost0 * tr.costGrowth ** (lv - 1) * (lv >= (E.costBumpFromTier || Infinity) ? (E.costBump || 1) : 1)); }   // gc-ui2 (EM 15:52 item 11): 'first' = the Lv1→2 price only (every station's first upgrade ≤ $8,000); later levels unchanged
// Fuel: free (CFG.econ.fuel.price), refuel at the Launch Pad: refuelTable[lv - 1] (Jacob 11/20: Lv1 30:00 → Lv10 5:00, GD table), clamped;
// without a full table the old linear refuelSec → refuelMinSec fallback
function refuelSec(lv = S.fuelLv) { const F = CFG.econ.fuel, n = F.levels, l = clamp(Math.round(lv) || 1, 1, n);
  if (Array.isArray(F.refuelTable) && F.refuelTable.length >= n) return F.refuelTable[l - 1];
  return n > 1 ? F.refuelSec + (F.refuelMinSec - F.refuelSec) * (l - 1) / (n - 1) : F.refuelSec; }
// Booster refuel (Jacob via GD 11/22 7:24 PM PT; GD 11/23 12:04 AM: the refill after a booster flight, keyed on a saved flag; no booster mount-stay,
// load-then-stack unchanged) takes 2x the pump time at the current level. One multiplier on the existing pump (no second tank / pump). It lives on the fuel anchor
// (S.cg.fu.bm, saved), and boosterFuelSync re-anchors at the old rate the moment it switches on or off, so the gauge never jumps and a reload matches.
const BOOSTER_FUEL_MUL = 2;
function boosterFuelWant(c = S.cg) { return !!(c && c.bf === 2); }   // GD 11/23 12:04 AM: 2x keys ONLY on the saved booster-flight flag (S.cg.bf 2 = the post-landing refill of a stacked flight). Owning / parking a booster is 1x
function boosterFuelMul(c = S.cg) { return c && c.fu && c.fu.bm > 1 ? +c.fu.bm : 1; }
// Booster-flight flag S.cg.bf (saved with S.cg; absent / 0 = 1x): 1 = this flight is stacked (set at stacking, live, and at the stacked departure, so the
// away replay sets it too); 2 = that flight has landed and its post-landing refill runs at 2x (set at touchdown, cgComplete 'land'); cleared (deleted) the
// moment that refill finishes (the tank's fuelFinishAt), so the next refuel is 1x. Every rate change re-anchors at the old rate first: no gauge jump.
function boosterFuelSync(t = nowMs(), c = S.cg) { if (!c || !c.fu) return false; const sh = c.sh;
  if (sh && sh.st === 'stack' && c.bf !== 1) c.bf = 1;   // flag set when the ship stacks for a launch
  if (c.bf === 2 && sh && (sh.st === 'pad' || sh.st === 'deboard')) { const tf = fuelFinishAt(c); if (isFinite(tf) && tf <= t) {   // that refill finished → 1x from its finish time
    if (boosterFuelMul(c) > 1) { fuelAnchor(c, Math.max(tf, c.fu.t)); delete c.fu.bm; } delete c.bf; return true; } }
  const want = boosterFuelWant(c) ? BOOSTER_FUEL_MUL : 1; if (want === boosterFuelMul(c)) return false;
  fuelAnchor(c, t); if (want > 1) c.fu.bm = want; else delete c.fu.bm; return true; }
const refuelMs = () => refuelSec() * 1000 * boosterFuelMul();       // the cargo sim, gauge and canLaunch all read this (was CFG.cargo.fuelFillSec)
const fuelMaxLv = () => CFG.econ.fuel.levels;
const fuelCost = () => econCost(CFG.econ.fuel, S.fuelLv);          // fuel UPGRADE price (the fuel itself costs CFG.econ.fuel.price)
const fuelPrice = () => CFG.econ.fuel.price;
// P2-FUEL: Refinery LOX + LCH4 output (fuel/min) and stock cap scale with the Fuel level (a missing / bad level reads as Lv1, clamped to levels)
const fuelLvOk = (lv = S.fuelLv) => clamp(Math.floor(+lv) || 1, 1, CFG.econ.fuel.levels);
const fuelMake = (lv = S.fuelLv) => { const F = CFG.econ.fuel; return F.makePerMin + F.makePerLvl * (fuelLvOk(lv) - 1); };   // Lv1-10: 4 … 13 fuel/min
const fuelCap = (lv = S.fuelLv) => { const F = CFG.econ.fuel; return Math.round(F.stockCap * fuelMake(lv) / F.makePerMin); };   // Lv1-10: 200 … 650 (50 × make)
// ---- Refinery fuel stock (Director 10/29 16:40), closed-form (no ticks). S.cg.fu = { t, v, g }: stock v and ship tank g (fuel units) at anchor time t.
// The Refinery makes makePerMin into the stock all the time (capped at stockCap). On the pad the ship pumps at tank / refuelMs() (fuel level = pump speed)
// and draws from the stock; at 0 stock it fills at the make rate (WAITING FOR FUEL). Full tank: no draw (away, boarding, launch). Re-anchored at
// touchdown (g = 0) and before a fuel upgrade changes the pump rate, so reload, away catch-up, stampGuard and ?speed=N read the same exact segments.
const FS = { g: 0, v: 0, fin: 0, stall: false };                   // reused result (no per-frame allocations)
function fuelSolve(a, t, ms, r, C, K, o) {                         // a anchor, ms full-tank refuel ms, r make/ms, C tank, K stock cap → o { g, v, fin, stall }
  const v0 = clamp(+a.v || 0, 0, K), g0 = clamp(+a.g || 0, 0, C), t0 = a.t, dt = Math.max(0, t - t0); o.stall = false;
  if (g0 >= C) { o.fin = t0; o.g = C; o.v = Math.min(K, v0 + r * dt); return o; }
  const p = C / ms, dF = (C - g0) * ms / C;                         // pump rate, time to fill at the pump rate
  if (!(p > r) || v0 >= (p - r) * dF) { o.fin = t0 + dF;          // the stock lasts (or grows): fill at the pump rate
    if (t < o.fin) { o.g = g0 + p * dt; o.v = Math.min(K, v0 + (r - p) * dt); } else { o.g = C; o.v = Math.min(K, Math.min(K, v0 + (r - p) * dF) + r * (t - o.fin)); }
    return o; }
  const t1 = t0 + v0 / (p - r), g1 = g0 + p * (t1 - t0); o.fin = r > 0 ? t1 + (C - g1) / r : Infinity;   // stock hits 0 at t1, then the tank fills at r
  if (t < t1) { o.g = g0 + p * dt; o.v = Math.max(0, v0 - (p - r) * dt); } else if (t < o.fin) { o.g = g1 + r * (t - t1); o.v = 0; o.stall = true; } else { o.g = C; o.v = Math.min(K, r * (t - o.fin)); }
  return o;
}
function fuelFu(c) {                                                // old saves (before ca-econ-fuelstock) / bad value: stock oldSaveStock, tank from the old timer at c.t
  const a = c.fu; if (a && typeof a === 'object' && isFinite(a.t) && a.v >= 0 && a.g >= 0) return a;
  const F = CFG.econ.fuel, s = c.sh, ok = s && s.st === 'pad' && isFinite(s.f0);
  return c.fu = { t: c.t, v: Math.min(fuelCap(), F.oldSaveStock), g: ok ? F.tank * clamp((c.t - s.f0) / refuelMs(), 0, 1) : F.tank };
}
function fuelNow(t, c = S.cg) { const F = CFG.econ.fuel; return fuelSolve(fuelFu(c), t, refuelMs(), fuelMake() / 60000, F.tank, fuelCap(), FS); }   // P2-FUEL: rate + cap from the Fuel level
function fuelFinishAt(c = S.cg) { return fuelNow(fuelFu(c).t, c).fin; }   // tank full at (−: the anchor time when already full; Infinity: no production)
function fuelAnchor(c, t, g) { const o = fuelNow(t, c), a = c.fu; a.v = o.v; a.g = g == null ? o.g : g; a.t = t; }   // call BEFORE S.fuelLv changes (the old rate + cap run up to t)
function fuelStock(t = nowMs()) { return fuelNow(t).v; }
// Purity: purity(lv) = min(max, base + step·(lv−1)); max level = round((max − base) / step) + 1
const purityMaxLv = () => { const P = CFG.econ.purity; return Math.round((P.max - P.base) / P.step) + 1; };
const purityAt = (lv) => { const P = CFG.econ.purity; return Math.min(P.max, P.base + P.step * (lv - 1)); };
const refineryPurity = () => purityAt(clamp(S.purLv, 1, purityMaxLv()));   // drop-off lane: dropoffValue(refineryPurity())
const purityCost = () => econCost(CFG.econ.purity, S.purLv);
// ORE/MIN (Director 20:58): real throughput over the full cycle = ore per load / (fill + trip incl. reverse/dump/settle) — ≈4 at Lv1; drill and chute upgrades move it
const oreMin = (dl = S.drill, cl = S.chute) => (loadValue(dl) / CFG.oreValue) * 60 / tkPeriod(fillSec(cl));   // ca-truckrot: per-load period of the whole fleet (tkPeriod)
const loadValue = (lv = S.drill) => CFG.load0 + CFG.loadPerLvl * (lv - 1);   // Director 10/23: fixed per load, scales with drill level only
// ca-truck2 (GD 06:58): Truck 2 is a one-time $150k buy (CFG.econ.p2Prices.truck2), any time; unlock rule hook → truck2Unlocked().
// ca-truckrot (Jacob via GD 07:55, replaces the parked Truck 2 + load doubling): every owned HT-04 (S.tk, S.tk2) runs the Mine → Refinery loop with its
// own loads; one truck at the chute and one at the dump bin at a time, the other waits at a holding spot (TQ) — see the HT-04 haul loop section.
const truck2Unlocked = () => true;   // GD 06:58: buyable any time
const fleetN = () => clamp(S.rovers | 0, 1, CFG.roverMax);
const canPay = (c) => DEV || S.money >= c;
const pay = (c) => { if (!DEV) S.money -= c; };
const SUF = [[1e15, 'Qa'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M']];
function fmt(v) {                       // $999,999 then 3 significant digits: $8.32M, $83.2M, $832M, $8.32B, $8.32T (floored: never shows more than you have)
  v = Math.floor(v); const a = Math.abs(v);
  for (let i = 0; i < SUF.length; i++) { const d = SUF[i][0]; if (a < d) continue;
    const q = v / d, dp = q >= 100 ? 0 : q >= 10 ? 1 : 2, m = 10 ** dp; return '$' + (Math.floor(q * m + 1e-7) / m).toFixed(dp) + SUF[i][1]; }
  return '$' + v.toLocaleString('en-US');
}

// ===== renderer / scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));     // capped at 2 (Director OK'd)
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05060b);
const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 3000);

const hemi = new THREE.HemisphereLight(0x9fb4d8, 0x2a2a30, 0.55); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e2, 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 120 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
scene.add(sun); scene.add(sun.target);

// ground (1 draw)
const GROUND_MESHES = [];
const HB1_RAMP = { x0: 712, x1: 714, h: 0.18, z0: -31.95, z1: -0.05, mesh: null };   // gc-batch7: x 714 step ramp (world; HB-1 at x 800, slab edge 714.0, top 0.18)
// gc-art2 Mine terrain v3b hole (world XZ): the terrain GLB replaces the global ground inside the Mine patch (Mine-local x ±80, z −460..+94; its ground mesh
// ends at z 93.985, measured, not the +95 in the notes). The ground grid lines nearest these 4 edges are snapped onto them (UVs follow), so the hole is
// whole cells: no overlap strip (z-fight) and no gap. The apron under the ground gets the same hole. Both holes switch on only once the terrain is in.
const T_Z0 = -460, T_Z1 = 93.98, SY_Z1 = 230, PAD_Z1 = 93.0;   // A&A fix1: x [X−80, X+80), z [−460, +93.98]; Shipyard z max 230. Pad terrain front is z 93.0 (measured); using T_Z1 left a 1 m gap and a hard horizon line at the pulled-back Lv10+ pad camera.
const MINE_HOLE = { x0: GAP - 80, x1: GAP + 79.99, z0: T_Z0, z1: T_Z1 };   // the terrain's own edge verts (x −80.005 / +79.991, z −460.003 / +93.985) so ground and terrain meet with no gap
const REF_HOLE  = { x0: MINE_HOLE.x1, x1: RX + 80, z0: T_Z0, z1: T_Z1 };   // gc/terrain: fix1 uses the same 93.98 front edge as the Mine (was v3 93.0)
const DOCK_HOLE = { x0: REF_HOLE.x1,  x1: DOCKI * GAP + 80, z0: T_Z0, z1: T_Z1 };
const PAD_HOLE  = { x0: DOCK_HOLE.x1, x1: PADI * GAP + 80,  z0: T_Z0, z1: PAD_Z1 };   // pad-only front; other stations keep T_Z1
const SY_HOLE   = { x0: PAD_HOLE.x1,  x1: SHIPI * GAP + 80, z0: T_Z0, z1: SY_Z1 };
const HAB_HOLE  = { x0: SY_HOLE.x1,   x1: HABI * GAP + 80,  z0: T_Z0, z1: T_Z1 };
const HOLES = { mine: MINE_HOLE, ref: REF_HOLE, dock: DOCK_HOLE, pad: PAD_HOLE, shipyard: SY_HOLE, hab: HAB_HOLE };
const GROUND_HOLE = { on: false, set: null, M: null, macro: null, tm: null, rm: null, mats: {}, onSet: {} };
// tone match (seam fix): the v3b atlas is not the global M_ground (no 10 m albedo tile, no 76 m macro), so its edge reads as a lighter, smoother rectangle.
// In the last TERRAIN_EDGE_M metres inside the hole the terrain's base colour blends to exactly what M_ground draws at that world spot (same KTX2 albedo at
// world phase x/10, −z/10 = M_ground's uv·repeat, × macro(xz/76)·2), so both meshes have the same colour on the seam line. Ground fragments only, 2 extra taps.
const TERRAIN_EDGE_M = 15;
function terrainEdgeBlend() {
  const hooks = { mine: 'mineTerrain', ref: 'refTerrain', dock: 'dockTerrain', pad: 'padTerrain', shipyard: 'shipyardTerrain', hab: 'habTerrain' };
  for (const k of Object.keys(HOLES)) {
    const m = GROUND_HOLE.mats[k] || (k === 'mine' ? GROUND_HOLE.tm : k === 'ref' ? GROUND_HOLE.rm : null);
    edgeBlendOne(m, HOLES[k], 'M_TerrainGround_edge_' + k);
    const t = window.__ps3d[hooks[k]]; if (t && m && m.userData.edgeBlend) t.edgeBlend = TERRAIN_EDGE_M;
  }
}
function edgeBlendOne(m, MINE_HOLE, key) {
  const H = GROUND_HOLE; if (!m || !H.M || m.userData.edgeBlend) return; m.userData.edgeBlend = true;
  const f = (v) => v.toFixed(3);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.gAlb = { value: H.M.map }; sh.uniforms.gMac = { value: H.macro };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW;').replace('#include <project_vertex>', '#include <project_vertex>\nvTW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW;\nuniform sampler2D gAlb;\nuniform sampler2D gMac;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n{ float d = min(min(vTW.x - ' + f(MINE_HOLE.x0) + ', ' + f(MINE_HOLE.x1) + ' - vTW.x), min(vTW.z - (' + f(MINE_HOLE.z0) + '), ' + f(MINE_HOLE.z1) + ' - vTW.z));\n' +
        '  float w = d < 0.0 ? 1.0 : smoothstep(0.0, ' + f(TERRAIN_EDGE_M) + ', d);\n' +
        '  if (w < 1.0) { vec3 gc = texture2D(gAlb, vec2(vTW.x, -vTW.z) / 10.0).rgb * texture2D(gMac, vTW.xz / 76.0).r * 2.0; diffuseColor.rgb = mix(gc, diffuseColor.rgb, w); } }');
  };
  m.customProgramCacheKey = () => key; m.needsUpdate = true;
}
{
  const W = GAP * (N - 1) + 600, D = 1400;   // deep enough in +z for the farthest bounds-fit camera (Shipyard, k≈9)
  const g = new THREE.PlaneGeometry(W, D, 260, 110); g.rotateX(-Math.PI / 2);
  const GX0 = GAP * (N - 1) / 2, GZ0 = -100;   // = GX / GZ below (ground centre)
  { const ps = g.attributes.position, uv = g.attributes.uv, dx = W / 260, dz = D / 110, snapX = {}, snapZ = {};
    for (const R of Object.values(HOLES)) { snapX[Math.round((R.x0 - (GX0 - W / 2)) / dx)] = R.x0; snapX[Math.round((R.x1 - (GX0 - W / 2)) / dx)] = R.x1; }
    for (const z of [T_Z0, T_Z1]) snapZ[Math.round((z - (GZ0 - D / 2)) / dz)] = z;
    const syZ1Row = Math.round((SY_Z1 - (GZ0 - D / 2)) / dz);   // Shipyard front edge z 230, only inside the shipyard x span (do not warp other stations' front ground)
    const padZ1Row = Math.round((PAD_Z1 - (GZ0 - D / 2)) / dz);   // pad terrain front z 93.0, only inside the pad x span
    for (let i = 0; i < ps.count; i++) { const ix = i % 261, iy = Math.floor(i / 261);
      if (snapX[ix] !== undefined) ps.setX(i, snapX[ix] - GX0); if (snapZ[iy] !== undefined) ps.setZ(i, snapZ[iy] - GZ0);
      const wx = ps.getX(i) + GX0;
      if (iy === syZ1Row && wx > SY_HOLE.x0 + 0.005 && wx < SY_HOLE.x1 - 0.005) ps.setZ(i, SY_Z1 - GZ0);
      if (iy === padZ1Row && wx > PAD_HOLE.x0 + 0.005 && wx < PAD_HOLE.x1 - 0.005) ps.setZ(i, PAD_Z1 - GZ0);
      uv.setXY(i, (ps.getX(i) + W / 2) / W, 1 - (ps.getZ(i) + D / 2) / D); }
    const full = g.index.array.slice(), keepFor = (rs) => { const keep = [];   // index with the given holes cut (whole cells, centre inside)
      for (let t = 0; t < full.length; t += 6) { let cx = 0, cz = 0; for (let k = 0; k < 6; k++) { cx += ps.getX(full[t + k]); cz += ps.getZ(full[t + k]); } cx = cx / 6 + GX0; cz = cz / 6 + GZ0;
        if (!rs.some(R => cx > R.x0 && cx < R.x1 && cz > R.z0 && cz < R.z1)) for (let k = 0; k < 6; k++) keep.push(full[t + k]); }
      return new full.constructor(keep); };
    GROUND_HOLE.full = full; GROUND_HOLE.keepFor = keepFor; }
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  const rnd = (a) => { const s = Math.sin(a * 127.1) * 43758.5453; return s - Math.floor(s); };
  const craters = []; for (let i = 0; i < 260; i++) craters.push([(rnd(i + .3) - .5) * W, (rnd(i + 7.7) - .5) * D - 20, 1.5 + rnd(i + 3.1) * 6]);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    let v = 0.42 + 0.05 * Math.sin(x * .23 + z * .11) + 0.04 * Math.sin(x * .07 - z * .19) + (rnd(x * 3.1 + z * 7.3) - .5) * 0.05;
    for (const [cx, cz, r] of craters) { const d = Math.hypot(x - cx, z - cz) / r; if (d < 1.25) v += d < 1 ? -0.10 * (1 - d * d) : 0.07 * (1.25 - d) * 4 * (d - 1); }
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v * 1.03;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const GX = GAP * (N - 1) / 2, GZ = -100;
  const ground = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }));   // fallback look until (or if) the KTX2 tiles load
  ground.position.set(GX, 0, GZ); ground.receiveShadow = true; scene.add(ground);
  const FW = 8000, FD = 6000, FX = GX, FZ = -2400;
  const fg = new THREE.PlaneGeometry(FW, FD).rotateX(-Math.PI / 2);
  { const uv = fg.attributes.uv, ps = fg.attributes.position;   // apron UVs in the ground's own UV space (world-aligned): the 10 m tiles run on across the seam, no visible edge
    for (let i = 0; i < uv.count; i++) { const wx = FX + ps.getX(i), wz = FZ + ps.getZ(i); uv.setXY(i, (wx - (GX - W / 2)) / W, 1 - (wz - (GZ - D / 2)) / D); } }
  const far = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(.42, .42, .433) }));   // flat apron to the horizon so wide station frames never show the ground's edge (1 draw)
  far.position.set(FX, -0.06, FZ); scene.add(far);
  // gc-batch7 x 714 step (EM 06:31): HB-1 75901d07's slab starts at world x 714.0 (top y 0.18, z -31.95..-0.05, measured in the decoded GLB) on the y 0 ground,
  // so its front edge stood as a step on the apron. A 2 m ground-material ramp (x 712 -> 714, y 0 -> 0.18) blends the ground into the slab edge: flush at both ends.
  // UVs in the ground's own UV space (same 10 m tiles); the crawler trail v4 is lifted onto it in its own onLoad (HB1_RAMP).
  { const R = HB1_RAMP, P = [], U = [], C = [], tri = (...v) => { for (const [x, y, z] of v) { P.push(x, y, z); U.push((x - (GX - W / 2)) / W, 1 - (z - (GZ - D / 2)) / D); C.push(.42, .42, .433); } };
    const a0 = [R.x0, 0, R.z0], a1 = [R.x0, 0, R.z1], b0 = [R.x1, R.h, R.z0], b1 = [R.x1, R.h, R.z1], c0 = [R.x1, 0, R.z0], c1 = [R.x1, 0, R.z1];
    tri(a0, a1, b1); tri(a0, b1, b0); tri(a0, b0, c0); tri(a1, c1, b1);   // slope + the two 0.18 m side wedges
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); rg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); rg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); rg.computeVertexNormals();
    HB1_RAMP.mesh = new THREE.Mesh(rg, ground.material); HB1_RAMP.mesh.name = 'HB1_Slab_Ramp'; HB1_RAMP.mesh.receiveShadow = true; scene.add(HB1_RAMP.mesh); }
  const apronFor = (rs) => {   // punch the union of hole rects out of the apron (rectilinear cells, still 1 draw). Handles the Shipyard z 230 bump and any subset of patches.
    const X0 = FX - FW / 2, X1 = FX + FW / 2, Z0 = FZ - FD / 2, Z1 = FZ + FD / 2, P = [], U = [];
    const uniq = (a) => { const o = []; for (const v of a.slice().sort((p, q) => p - q)) if (!o.length || Math.abs(o[o.length - 1] - v) > 1e-4) o.push(v); return o; };
    const xs = uniq([X0, X1, ...rs.flatMap(r => [r.x0, r.x1])]), zs = uniq([Z0, Z1, ...rs.flatMap(r => [r.z0, r.z1])]);
    const inside = (x, z) => rs.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
    const quad = (a, b, c, d) => { for (const [x, z] of [[a, c], [a, d], [b, d], [a, c], [b, d], [b, c]]) { P.push(x - FX, 0, z - FZ); U.push((x - (GX - W / 2)) / W, 1 - (z - (GZ - D / 2)) / D); } };
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
      const a = xs[i], b = xs[i + 1], c = zs[j], d = zs[j + 1]; if (!inside((a + b) / 2, (c + d) / 2)) quad(a, b, c, d); }
    const hg = new THREE.BufferGeometry(); hg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); hg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); hg.computeVertexNormals(); return hg; };
  { const fullG = far.geometry, cache = {};
    GROUND_HOLE.set = (key, on = true) => { if (typeof key !== 'string') { on = key; key = 'mine'; }   // GROUND_HOLE.set(true) = the Mine hole (old call)
      GROUND_HOLE.onSet[key] = !!on; const keys = Object.keys(HOLES).filter(k => GROUND_HOLE.onSet[k]), id = keys.join('+'); GROUND_HOLE.on = keys.length > 0;
      if (!cache[id]) cache[id] = keys.length ? { idx: GROUND_HOLE.keepFor(keys.map(k => HOLES[k])), apron: apronFor(keys.map(k => HOLES[k])) } : { idx: GROUND_HOLE.full, apron: fullG };
      ground.geometry.setIndex(new THREE.BufferAttribute(cache[id].idx, 1)); far.geometry = cache[id].apron;
      window.__ps3d.groundHole = { on: GROUND_HOLE.on, holes: keys, rect: MINE_HOLE, rects: keys.map(k => HOLES[k]), groundTrisCut: (GROUND_HOLE.full.length - cache[id].idx.length) / 3, apronTris: far.geometry.attributes.position.count / 3 }; }; }
  // ===== shared M_ground (Art b422778): KTX2 detail albedo + normal (10 m repeat, standard UVs), macro multiplier in world XZ (76 m), one material for every station
  const TILE_M = 10, MACRO_M = 76, GB = 'models/ground/', GV = '?v=b422778';
  const ktx2 = new KTX2Loader().setTranscoderPath('vendor/addons/libs/basis/').detectSupport(renderer);
  Promise.all(['ground_basecolor_1024.ktx2', 'ground_normal_512.ktx2', 'ground_macro_256.ktx2'].map(f => ktx2.loadAsync(GB + f + GV))).then(([albedo, normal, macro]) => {
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    for (const t of [albedo, normal, macro]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true; }
    albedo.colorSpace = THREE.SRGBColorSpace; normal.colorSpace = macro.colorSpace = THREE.NoColorSpace;
    for (const t of [albedo, normal]) t.repeat.set(W / TILE_M, D / TILE_M);   // repeat = size / 10 (the apron's UVs share the ground's UV space)
    const M = new THREE.MeshStandardMaterial({ name: 'M_ground', map: albedo, normalMap: normal, roughness: 0.92, metalness: 0 });
    M.onBeforeCompile = (sh) => {
      sh.uniforms.macroMap = { value: macro };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvGroundXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;\nuniform sampler2D macroMap;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= texture2D(macroMap, vGroundXZ / ' + MACRO_M.toFixed(1) + ').r * 2.0;');
    };
    M.customProgramCacheKey = () => 'M_ground_macro';
    const old = [ground.material, far.material]; ground.material = M; far.material = M; if (HB1_RAMP.mesh) HB1_RAMP.mesh.material = M; old.forEach(m => m.dispose());
    GROUND_HOLE.M = M; GROUND_HOLE.macro = macro; terrainEdgeBlend();
    window.__ps3d.ground = { ktx2: true, aniso, mat: M.name, shared: ground.material === far.material, repeat: albedo.repeat.toArray() };
  }).catch((e) => { console.warn('KTX2 ground failed, keeping the vertex-colour ground', e); window.__ps3d.ground = { ktx2: false, err: String(e) }; });
  GROUND_MESHES.push(ground, far);
}
// stars (1 draw)
{
  const n = 900, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, e = .05 + Math.random() * 1.2, r = 1800; p[i * 3] = GAP * 3 + Math.cos(a) * r * Math.cos(e); p[i * 3 + 1] = Math.sin(e) * r; p[i * 3 + 2] = -Math.abs(Math.sin(a)) * r * Math.cos(e) - 60; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.2, sizeAttenuation: false })));
}
// gray placeholders for the other stations
let _ldr = null; function loader0() { if (!_ldr) { _ldr = new GLTFLoader(); _ldr.setMeshoptDecoder(MeshoptDecoder); } return _ldr; }   // EXT_meshopt_compression (PS04 and the other packed station/pad GLBs); MeshoptDecoder is vendored next to the other three/addons modules
const ph = new THREE.MeshStandardMaterial({ color: 0x8a8d94, roughness: .85, metalness: .05 });
const SIZES = []; SIZES[0] = [10, 8, 8]; SIZES[DOCKI] = [14, 7, 9]; SIZES[PADI] = [10, 1, 10]; SIZES[SHIPI] = [12, 9, 10]; SIZES[HABI] = [9, 12, 9]; SIZES[7] = [10, 10, 8];   // by station; Mine / Refinery: Art's GLBs (STATION_GLB)
const phBox = [];
STATIONS.forEach((name, i) => {
  if (!SIZES[i]) return; const [w, h, d] = SIZES[i];
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ph);
  m.position.set(SX[i], h / 2, 0); m.castShadow = m.receiveShadow = true; scene.add(m); phBox[i] = m;
});
// ===== passed station GLBs (Art): swap in for the gray box once loaded; tiers hidden; idle loops play; doors stay shut
const DOCK = { pipeLaunchPad: [37.70, 0.66, 7.30] };   // Dock-local glTF; read from the GLB on load (the Launch Pad pipe joins here)
const SY_HB_LV19_URL = '../dev/models/shipyard_hb01_lv19_b_fd5332aa.glb?v=fd5332aa';   // 0e223393 copy + east opening, rack/CV removed; md5 fd5332aa…; used wherever PS04 lv19 shows (bay < 20)
const SY_HB_LV20_URL = '../dev/models/shipyard_hb01_lv20_c_b3e5d7a3.glb?v=b3e5d7a3';   // bay _c, md5 b3e5d7a3…; pocketed slat doors, no rack/CV
const SY_HB_LV30_URL = '../dev/models/shipyard_hb01_lv30_door60_25bec08a.glb?v=25bec08a';   // door60 Lv30 hall (drop-in for da8cad5d): 59.6 m west door, split crane, md5 25bec08a…
const SY_HB_URL = SY_HB_LV19_URL;   // boot default: PS04 lv19 is on the hall below bay Lv20
const SY_PS_LV19_URL = '../dev/models/shipyard_ps04_lv19_f3466e48.glb?v=f3466e48';   // PS04 r4b, md5 f3466e48…; meshopt
const SY_PS_LV20_URL = '../dev/models/shipyard_ps04_lv20_lv30_c340036c.glb?v=c340036c';   // PS04 r4b for bay Lv20+, md5 c340036c…; meshopt
const SY_PS_LV19_MD5 = 'f3466e480764200d530bd71a1fb7ed99';
const SY_PS_LV20_MD5 = 'c340036cb8e6e7da0ec3919e2c54477e';
function syPsLv() { return (typeof BAY !== 'undefined' && BAY && typeof BAY.lvNow === 'function') ? (BAY.lvNow() | 0) : 1; }
function syPsUrl(lv = syPsLv()) { return (lv | 0) >= 20 ? SY_PS_LV20_URL : SY_PS_LV19_URL; }
function syHbUrl(lv = syPsLv()) { const n = lv | 0; return n >= 30 ? SY_HB_LV30_URL : (n >= 20 ? SY_HB_LV20_URL : SY_HB_LV19_URL); }
const STATION_GLB = [
  { i: 0, url: '../dev/models/life_support_ls6113fa89.glb?v=6113fa89', loops: ['Beacon_Lights_Blink', 'Fan_Scrubber_Spin'] },   // Art 10/31 (GD option 3, Jacob approved): repo LS b4edef9a + LS_Pipes O2/water/return run to the Habitat back wall, leg at z -17, NO tank-farm stub hiding; LS-local coords (LS_PipeExit local 13.5 = world 923.5 at x 910), 12 draws
  { i: 2, url: REFINERY_GLB,   // see REFINERY_GLB at the top
    loops: ['Beacon_Lights_Blink', 'conveyor_fuel_run', 'conveyor_he3_run', 'kiln_spin', 'sizer_spin'], onLoad: (o, mx, g) => refineryLoaded(o, mx, g) },
  { i: DOCKI, z: -8, url: '../qa3d-next/models/cargo_dock_c16d8565.glb?v=c16d8565', loops: ['Beacon_Lights_Blink'], onLoad: (o, mx, g) => {   // Art 8ca56d1 HANDOFF: Cargo Dock v4 (GC-1 overhead crane, 20 slots), root world (480, 0, −8); was dock_tankfarm 7959ae74
    const pl = o.getObjectByName('Pipe_LaunchPad'); if (pl) DOCK.pipeLaunchPad = pl.position.toArray(); window.__ps3d.dock = DOCK; dockLoaded(o, g); dockRoadCheck(o); } },
  { i: SHIPI, url: SY_HB_URL, loops: [], onLoad: (o, mx, g) => shipyardV3Loaded(o, mx, g) },   // Shipyard hall: lv19_b below bay Lv20 (PS04 lv19 in the east opening), lv20_c / lv30_c at those levels. Station origin, no offset. Front doors start closed; door B opens for a bay-B crawler job. No hallDoor open-on-load.
  { i: HABI, url: 'models/habitat_v2_airlock_framed_a6381a77.glb?v=a6381a77', loops: [], onLoad: (o) => habAirlock(o) },   // Habitat v2 framed airlock (Art FRAMED_DOOR_SPEC, md5 a6381a77…): 13 draws, 16,288 tris, Cam_Target frame_w 48; doors idle + closed, light at its GLB default (EM 19:28)
];
// Habitat airlock (EM 19:28): load-and-place only. Doors stay at their closed pivots (extras slide_axis x / slide_m 1.95 are unused, no door code) and
// hab_airlock_light keeps its GLB material. Art spec: no shadows from hab_airlock_inner (both primitives) or hab_airlock_light; HB_GlassDoor depthWrite
// is already false (GLTFLoader default for BLEND). __ps3d.habAirlock = QA read-out.
function habAirlock(o) {
  const info = { shadowOff: [], doors: {}, light: null, glassDoor: null };
  for (const nm of ['hab_airlock_inner', 'hab_airlock_light']) { const n = o.getObjectByName(nm); if (n) n.traverse(m => { if (m.isMesh) { m.castShadow = false; info.shadowOff.push(nm + ':' + (m.material && m.material.name)); } }); }
  for (const nm of ['hab_airlock_outer', 'hab_airlock_inner']) { const n = o.getObjectByName(nm); if (n) info.doors[nm] = n.position.toArray().map(v => +v.toFixed(3)); }
  const L = o.getObjectByName('hab_airlock_light'); if (L) L.traverse(m => { if (m.isMesh && !info.light) info.light = { mat: m.material.name, color: '#' + m.material.color.getHexString(), emissive: '#' + m.material.emissive.getHexString(), ei: m.material.emissiveIntensity }; });
  o.traverse(m => { if (m.isMesh && m.material && m.material.name === 'HB_GlassDoor' && !info.glassDoor) info.glassDoor = { depthWrite: m.material.depthWrite, transparent: m.material.transparent, opacity: +m.material.opacity.toFixed(3) }; });
  window.__ps3d.habAirlock = info;
}
// Shipyard hall door (Director 20:58): plays hall_door_open once and holds it open (LoopOnce + clampWhenFinished). 2d57b95's clip is 1.2 s;
// 8c9cee7's is a 3.6 s loop — only its first CFG.hallDoor.openSec (the open move) is used, so it works unchanged with either GLB.
// HB-1 75901d07: hall_door_open is a 3.6 s shape-blend clip on Hall_Door_Leaves (targets [open, highbay_door_open]; open 0→1 over 0–1.2 s, highbay
// held 0), so the same 0–openSec subclip opens it and holds it. The clip writes both weights, so the highbay_door_* clips must never play with it.
function hallDoor(mx, g, openSec) {   // openSec: optional per-GLB open time (HB-1 1.21), else CFG.hallDoor.openSec
  let c = g.animations.find(a => a.name === CFG.hallDoor.clip); if (!c) return;
  const end = openSec > 0 ? openSec : CFG.hallDoor.openSec; if (c.duration > end + 1e-3) c = THREE.AnimationUtils.subclip(c, c.name + '_open', 0, Math.round(end * 1000), 1000);
  const a = mx.clipAction(c); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.play(); window.__ps3d.hallDoor = { clip: c.name, dur: +c.duration.toFixed(3), action: a, morph: !!c.tracks.find(t => /morphTargetInfluences/.test(t.name)) };
}
// Shipyard v3 (gc/shipyard-v3): hall + print shop at the station origin, no offset. Front door stays closed.
// Van / crew markers are re-attached at the old 75901d07 local positions so drop-off and Crew_Path_01..05 stay put.
const SY_V3_MARKS = [
  ['Road_Entry', -50.6290016, 0.230000004, 21.1040001],
  ['Crew_Path_01', 13.5895624, 0.230000004, 44.8211288],
  ['Crew_Path_02', 11.1182909, 0.230000004, 28.5023422],
  ['Crew_Path_03', 5.0, 0.16, 26.5],           // retargeted: front apron, approaching the closed door (was inside the hall at z 10.8)
  ['Crew_Path_04', 0.4, 0.16, 24.8],
  ['Crew_Path_05', 0.0, 0.16, 23.0],           // stop ~1 m in front of the facade (z +22); last segment faces the door (−Z)
  ['Crew_Path_06', 2.3169117, 0.230000004, 1.62231922],
  ['Crew_Path_07', 16.4515171, 0.479999989, 1.16086054],
  ['Crew_Path_08', 28.8792992, 0.479999989, -12.9617548],
];
const SYV = { root: null, hall: null, shop: null, mx: null, smx: null, print: null, belt: null, retract: null, welders: null, stack: null, clips: null, hallUrl: null, shopUrl: null, lookHooked: false, doorBOpen: false, ready: false };
function syZeroMorphs(n) { if (!n) return; n.traverse(m => { if (m.morphTargetInfluences) m.morphTargetInfluences.fill(0); }); }
function syUnloadShop() {
  if (SYV.smx) {
    const i = stationMixers.indexOf(SYV.smx);
    if (i >= 0) stationMixers.splice(i, 1);
    try { SYV.smx.stopAllAction(); } catch (e) {}
  }
  if (SYV.shop && SYV.shop.parent) SYV.shop.parent.remove(SYV.shop);
  SYV.shop = null; SYV.smx = null; SYV.print = null; SYV.belt = null; SYV.shopUrl = null; SYV.ready = false;
}
function syLoadPrintShop(lv = syPsLv()) {
  const url = syPsUrl(lv);
  if (SYV.shopUrl === url && SYV.shop) return;
  const root = SYV.root; if (!root) return;
  syUnloadShop();
  const want = url;
  loader0().load(url, (g2) => {
    if (syPsUrl() !== want) return;
    if (!SYV.root) return;
    const shop = g2.scene; shop.position.set(0, 0, 0); shop.rotation.set(0, 0, 0); shop.scale.set(1, 1, 1);
    shop.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    SYV.root.add(shop); shop.updateMatrixWorld(true);
    const smx = new THREE.AnimationMixer(shop); stationMixers.push(smx);
    const print = g2.animations.find(a => a.name === 'Print_Loop');
    const belt = g2.animations.find(a => a.name === 'Belt_Loop');
    if (print) { const a = smx.clipAction(print); a.setLoop(THREE.LoopRepeat, Infinity); a.play(); SYV.print = a; }
    if (belt) { const a = smx.clipAction(belt); a.setLoop(THREE.LoopRepeat, Infinity); a.play(); SYV.belt = a; }
    SYV.shop = shop; SYV.smx = smx; SYV.shopUrl = want; SYV.ready = true;
    syLookInterior(shop);
    sySyncBuildStack();
    if (window.__ps3d.bldApply) { delete SYV.root.userData.bldDim; window.__ps3d.bldApply(SHIPI); }
    fitSite(SHIPI);
  }, undefined, (e) => { console.warn('Shipyard print shop GLB failed', url, e); if (SYV.shopUrl == null) SYV.ready = 'shop-failed'; });
}
function syHookBayLook() {
  if (SYV.lookHooked) return;
  if (!(BAY && typeof BAY.onLook === 'function')) return;
  BAY.onLook('*', (_tier, lv) => { syLoadHall(lv); syLoadPrintShop(lv); syncHallStack(lv); });
  SYV.lookHooked = true;
}
function syHallStacks() {
  const o = SYV.hall, names = [];
  if (!o) return { A: [], B: [] };
  const A = ['HB01_BuildStack', 'HB20_BuildStackA', 'HB30_BuildStackA'].map(n => o.getObjectByName(n)).filter(Boolean);
  const B = ['HB20_BuildStackB', 'HB30_BuildStackB'].map(n => o.getObjectByName(n)).filter(Boolean);
  return { A, B };
}
function sySyncBuildStack() {   // hide the stand rings on the bay the ST-10B is delivering to
  const busy = !!(typeof shipUpgradeBusy === 'function' && (shipUpgradeBusy(S) || (SU && SU.T && SU.T.carrying)));
  const bayB = !!(busy && S.upg && S.upg.bayB);
  const st = syHallStacks();
  const hallStack = !!(typeof HS !== 'undefined' && HS && HS.driving && HS.driving());
  for (const n of st.A) n.visible = !((busy && !bayB) || hallStack);   // hide BuildStackA for a hall-stack drive-out too
  for (const n of st.B) n.visible = !(busy && bayB);
  SYV.stack = (st.A[0] || st.B[0] || null);
}
function syBindHallClips(mx, gltf) {
  SYV.clips = {};
  if (!mx || !gltf || !gltf.animations) return;
  for (const c of gltf.animations) {
    const a = mx.clipAction(c);
    a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.enabled = true; a.paused = true;
    SYV.clips[c.name] = a;
  }
  SYV.retract = SYV.clips.Decks_Retract || SYV.clips.DecksA_Retract || null;
}
function syPlayClip(name, atEnd) {
  const a = SYV.clips && SYV.clips[name]; if (!a) return false;
  const sib = name.endsWith('_Open') ? name.slice(0, -5) + '_Close'
    : name.endsWith('_Close') ? name.slice(0, -6) + '_Open'
    : name.endsWith('_Retract') ? name.slice(0, -8) + '_Extend'
    : name.endsWith('_Extend') ? name.slice(0, -7) + '_Retract' : '';
  const other = sib && SYV.clips[sib];
  if (other && other !== a) { other.stop(); other.enabled = false; other.paused = true; }
  a.reset(); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.enabled = true; a.paused = false; a.play();
  if (atEnd) { a.time = a.getClip().duration; a.paused = true; if (SYV.mx) SYV.mx.update(0); }
  return true;
}
function sySetDoorB(open, snap) {   // play DoorFrontB_Open/_Close (3.0 s, same clip names on lv20_c / lv30_c). snap=true jumps to the parked pose for QA.
  open = !!open;
  const name = open ? 'DoorFrontB_Open' : 'DoorFrontB_Close';
  const decks = open ? 'DecksB_Retract' : 'DecksB_Extend';
  const ok = syPlayClip(name, snap);
  syPlayClip(decks, snap);
  if (!ok && SYV.hall) {   // morph fallback if a clip is missing
    SYV.hall.traverse(m => {
      const d = m.morphTargetDictionary, inf = m.morphTargetInfluences;
      if (d && inf && 'FrontBOpen' in d) inf[d.FrontBOpen] = open ? 1 : 0;
    });
  }
  SYV.doorBOpen = open;
  return ok;
}
function syTickDoors() {   // un-gated: a bay-B job opens the east front door so the crawler goes through the opening, not the wall
  const want = !!(typeof shipUpgradeBusy === 'function' && shipUpgradeBusy(S) && S.upg && S.upg.bayB);
  if (want === !!SYV.doorBOpen) return;
  sySetDoorB(want, false);
}
function syUnloadHall() {
  if (SYV.mx) {
    const i = stationMixers.indexOf(SYV.mx);
    if (i >= 0) stationMixers.splice(i, 1);
    try { SYV.mx.stopAllAction(); } catch (e) {}
  }
  if (SYV.hall && SYV.hall.parent) SYV.hall.parent.remove(SYV.hall);
  SYV.hall = null; SYV.mx = null; SYV.clips = null; SYV.retract = null;
  SYV.welders = null; SYV.stack = null; SYV.hallUrl = null; SYV.doorBOpen = false;
}
function syBindHall(o, mx, gltf, url) {
  syZeroMorphs(o);
  syBindHallClips(mx, gltf);
  SYV.hall = o; SYV.mx = mx; SYV.hallUrl = url; SYV.doorBOpen = false;
  SYV.welders = o.getObjectByName('HB01_Welders') || o.getObjectByName('HB20_WeldersA') || o.getObjectByName('HB30_WeldersA') || null;
  if (SYV.welders) SYV.welders.visible = true;
  const st = syHallStacks(); for (const n of [...st.A, ...st.B]) n.visible = true;
  SYV.stack = st.A[0] || st.B[0] || null;
  syLookInterior(o);
  if (SYV.root) SYV.root.userData.camOv = camOvFor(url);
  sySyncBuildStack();
}
function syLoadHall(lv = syPsLv()) {
  const url = syHbUrl(lv);
  if (SYV.hallUrl === url && SYV.hall) return;
  const root = SYV.root; if (!root) return;
  const want = url;
  loader0().load(url, (g) => {
    if (syHbUrl() !== want) return;
    if (!SYV.root) return;
    syUnloadHall();
    const o = g.scene; o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
    o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    SYV.root.add(o); o.updateMatrixWorld(true);
    const mx = new THREE.AnimationMixer(o); stationMixers.push(mx);
    syBindHall(o, mx, g, want);
    if (typeof syncHallStack === 'function') syncHallStack(lv);
    if (window.__ps3d.bldApply) { delete SYV.root.userData.bldDim; window.__ps3d.bldApply(SHIPI); }
    fitSite(SHIPI);
  }, undefined, (e) => { console.warn('Shipyard hall GLB failed', url, e); });
}
function syLookInterior(root) {   // glass + interior read-through at game zoom, no extra draws, never touches hull / Ship_Placeholder
  if (!root) return;
  const INTERIOR = /^HB\d+_(Decks|Welders|BuildStack)/;
  const underInterior = (m) => { for (let n = m; n; n = n.parent) if (INTERIOR.test(n.name || '')) return true; return false; };
  root.traverse(m => {
    if (!m.isMesh || !m.material) return;
    const list = [].concat(m.material);
    for (let i = 0; i < list.length; i++) {
      let mt = list[i]; if (!mt) continue;
      const name = mt.name || '';
      if (name === 'SY_Glass') {
        if (!mt.userData.syGlass) { mt = mt.clone(); mt.userData.syGlass = true; list[i] = mt; }
        mt.color.set(0xe8f2f8); mt.opacity = 0.16; mt.transparent = true; mt.depthWrite = false;
        mt.roughness = 0.06; mt.metalness = 0.04; mt.needsUpdate = true;
      } else if (underInterior(m) && name === 'SY_Paint') {
        if (!mt.userData.syInterior) { mt = mt.clone(); mt.userData.syInterior = true; list[i] = mt; }
        mt.emissive.set(0x9a988c); mt.emissiveIntensity = 0.7; mt.needsUpdate = true;
      }
    }
    m.material = list.length === 1 ? list[0] : list;
  });
  const hallRoot = SYV.root || root;
  if (hallRoot && !hallRoot.userData.syLight && (root.getObjectByName('HB01_Static') || root.getObjectByName('HB20_Static') || root.getObjectByName('HB30_Static'))) {
    const lit = new THREE.PointLight(0xf3f1ea, 1200, 80, 2);
    lit.name = 'SY_InteriorLight'; lit.position.set(0, 22, -6); lit.castShadow = false; lit.intensity = 1200;
    hallRoot.add(lit); hallRoot.userData.syLight = lit;
  }
}
function shipyardV3Loaded(o, mx, gltf) {
  const root = new THREE.Group(); root.name = 'Shipyard_V3';
  root.position.copy(o.position); o.position.set(0, 0, 0); o.updateMatrix();
  if (o.parent) { o.parent.add(root); root.add(o); } else { root.add(o); scene.add(root); }
  stationObjs[SHIPI] = root;
  root.userData.camTarget = null;
  root.userData.camOv = camOvFor(SY_HB_URL);
  o.name = o.name || 'Shipyard_HB01';
  for (const [n, x, y, z] of SY_V3_MARKS) { const e = new THREE.Object3D(); e.name = n; e.position.set(x, y, z); root.add(e); }
  // Invisible (colorWrite off) apron for crew-van ground rays. Sized to the front apron + van stop only (local z 16..62):
  // a 170×150 plane centred at z −8 had its back edge at z −83, which drew a straight horizontal line across the ground
  // left and right of the hall (~screen y 306 at 1280×800). Taps do not include this name.
  { const fl = new THREE.Mesh(new THREE.PlaneGeometry(140, 46), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    fl.rotation.x = -Math.PI / 2; fl.position.set(-8, 0.13, 39); fl.name = 'shipyard_base'; fl.receiveShadow = false; root.add(fl); }
  SYV.root = root;
  syBindHall(o, mx, gltf, SY_HB_URL);
  function playDecksRetract() {   // EXPORT: hide welders before Decks_Retract. Not auto-played for a bay-A park.
    if (SYV.welders) SYV.welders.visible = false;
    return syPlayClip('Decks_Retract') || syPlayClip('DecksA_Retract');
  }
  window.__ps3d.debugAddRing = () => false;   // PS04 has no jib; Jib_Swing / the old ring-add hook are gone
  window.__ps3d.shipyardV3 = SYV;
  window.__ps3d.sySetDoorB = sySetDoorB;
  window.__ps3d.syHbUrl = syHbUrl;
  SYV.playDecksRetract = playDecksRetract;
  SYV.setDoorB = sySetDoorB;
  syHookBayLook();
  syLoadHall();
  syLoadPrintShop();
}

const SITECAM = STATIONS.map(() => ({ k: 1, dx: 0, dz: 0, ly: CAM.lookY }));   // per-station framing; the Mine keeps k=1, dx=dz=0 until its GLB (with Cam_Target) is in
const stationMixers = [], stationObjs = {};
const _ct = new THREE.Vector3();
// ===== per-station camera overrides (Director 21:25): ONE table, keyed by the exact GLB's md5 (first 8 hex, = the ?v= in its URL), so Art can bake
// the numbers into Cam_Target later and the entry then simply stops matching. ct = Cam_Target replacement in station-local glTF metres (only the
// given axes; the rest stay Art's), frame_w = replacement width. Any other GLB (or a new export of these) is untouched.
const MRCAM = { x: 2, y: 6, w: 23, h: 20 };   // ca-minerevamp: the c9a9394e Mine framing below (station-local m; w 23 keeps the truck at Path_Load in frame on phones)
const FW_REF = 37.5;   // Refinery W: Art 3c5e6f8 final (Director 21:42 asked for ≥ 5 px; Art: ≥ 10 px spare at both sizes with Cam_Target z 13.55)
const CAM_OVERRIDE = {
  'a6381a77': { glb: 'habitat_v2_airlock_framed (Art FRAMED_DOOR_SPEC; Cam_Target + frame_w 48 unchanged)', frame_h: 66, frame_band: true },   // desktop fix 10/31 (EM): the 40 m tower overflowed the height at 1280x800 with the width-only fit; frame_h = height floor (fitSite), phones unchanged
  // ca-minerevamp (GD/EM 12:50): Mine revamp try 2 c9a9394e (art_next/mine_revamp/mine_revamp_c9a9394e.glb, md5 c9a9394e3635f99f59423a4630ae6ae7; NOT swapped in) framed ~1.7x closer
  // than a60eae4b (W 39.9 -> 23) so the belt ore + dust read; frame_h = desktop height floor only (phones keep the width fit). Swipe snap / easing untouched (SITECAM per site).
  // a60eae4b and every other key are unchanged: this entry only matches a MINE_GLB url carrying ?v=c9a9394e.
  'c9a9394e': { glb: 'mine revamp try 2 c9a9394e (Silo window az 128 y 0.8-4.6; A&A: Chute/Chute_Glow, OrePath_Bin_00..10 + Chute_Exit, OrePath_Silo_00..06, Silo_BinFill, Dust; Cam_Target (0.62, 6, 17.72) W 37.6)', ct: { x: MRCAM.x, y: MRCAM.y }, frame_w: MRCAM.w, frame_h: MRCAM.h },
  'a60eae4b': { glb: 'mine cap fix v2 (864fab15 + recessed chute-box status light; re-keyed from 864fab15, nodes/Cam_Target unchanged)', ct: { y: 5.6 }, frame_w: 39.9 },
  '864fab15': { glb: 'mine 5933388 (ef45f6f1 minus painted tracks; re-keyed from ef45f6f1, Cam_Target unchanged)', ct: { y: 5.6 }, frame_w: 39.9 },
  'ef45f6f1': { glb: 'mine 449757b (re-keyed from cc084a9b, Cam_Target unchanged)', ct: { y: 5.6 }, frame_w: 39.9 },
  'cc084a9b': { glb: 'mine 12bdb4a (re-keyed from 2123a050, same framing)', ct: { y: 5.6 }, frame_w: 39.9 },                            // Art 5d16bad: Cam_Target y 6.0 → 5.6 (x, z unchanged), W 37.6 → 39.9; ~9 px spare top+bottom at 375×667 (drill rig / Dep_01)
  'c16d8565': { glb: 'cargo_dock_overhead_v4 (Art 8ca56d1 handoff)', ct: { x: 4.6 } },   // Art 01:29: centre x 489.5 → 484.6 (Dock + 4.6 m); y / z / frame_w 48 stay the GLB's Cam_Target
  '7959ae74': { glb: 'dock_tankfarm fd286b9', ct: { y: 1.5 }, frame_w: 66 },   // 03:4x (Director): Cam_Target y 2.5 → 1.5 and frame_w 64 → 66 so the footing clears 5 px at 375 with footings counted
  'e8427ec4': { glb: 'life_support adfaac9', ct: { y: -3.58 }, frame_w: 47.6 },                  // Art 5d16bad (was y -3.1 / W 46, Director 21:25): ~9 px spare top+bottom at 375×667 incl. the paint apron
  '6113fa89': { glb: 'life_support_game_pipes_alt_z17 (repo LS b4edef9a + LS_Pipes, Art 10/31)', ct: { y: -3.58 }, frame_w: 47.6 },   // same LS framing as e8427ec4 (GLB Cam_Target is (0, -4.63, -12.5) W 38.5; override keeps the approved Director framing)
  '4020a073': { glb: 'shipyard 2d57b95', ct: { x: 7.7, y: 6.2, z: 9.5 }, frame_w: 150, temporary: true },   // Director 21:25: TEMPORARY, testing only
  '75901d07': { glb: 'shipyard_game_v3_hb1 (gc-fix78: look-at was (-7, 23.5, 84.55) frame_w 134 — 84 m of empty apron in front of the hall, so the card-open view was a tiny yard on a huge moon)', ct: { x: -6, y: 18, z: 12 }, frame_w: 80, frame_h: 150 },   // phones: width fit like Dock/Habitat so the hall+highbay+crane fill the band above the sheet; desktop frame_h 150 still clears the 50 m crane at 1280x800 / 1440x900
  '0e223393': { glb: 'shipyard_hb01_v3r2 + shipyard_ps04 (EXPORT.md Cam_Target (9.5, 23.5, 107.0) frame_w 87.5; no Cam_Target node in the GLB). frame_h 180 is a desktop-only height floor (unchanged). phone: shift look-at x 9.5→19 and frame_w 87.5→120 so the hall is fully in frame and hall+print shop are centered on 390×844 (width-only 87.5 cut the halls left wall at local x −36).', ct: { x: 9.5, y: 23.5, z: 107.0 }, frame_w: 87.5, frame_h: 180, phone: { ct: { x: 19 }, frame_w: 120 } },
  'fd5332aa': { glb: 'shipyard_hb01_lv19_b + PS04 lv19 (same Cam_Target / frame_w as 0e223393)', ct: { x: 9.5, y: 23.5, z: 107.0 }, frame_w: 87.5, frame_h: 180, phone: { ct: { x: 19 }, frame_w: 120 } },
  'b3e5d7a3': { glb: 'shipyard_hb01_lv20_c + PS04 lv20_lv30 (same Cam_Target / frame_w as 0e223393)', ct: { x: 9.5, y: 23.5, z: 107.0 }, frame_w: 87.5, frame_h: 180, phone: { ct: { x: 19 }, frame_w: 120 } },
  'da8cad5d': { glb: 'shipyard_hb01_lv30_c + PS04 lv20_lv30 (same Cam_Target / frame_w as 0e223393)', ct: { x: 9.5, y: 23.5, z: 107.0 }, frame_w: 87.5, frame_h: 180, phone: { ct: { x: 19 }, frame_w: 120 } },
  '25bec08a': { glb: 'shipyard_hb01_lv30_door60 + PS04 lv20_lv30 (same Cam_Target / frame_w as da8cad5d / 0e223393)', ct: { x: 9.5, y: 23.5, z: 107.0 }, frame_w: 87.5, frame_h: 180, phone: { ct: { x: 19 }, frame_w: 120 } },
  '1042e767': { glb: 'launch_pad_game_lv1ship AA2 b8dc5b1 (cockpit window CW-1 + Engine_Ring_Mount; same Cam_Target/frame_w as db78a6f7)', ct: { x: 0, y: 4, z: -0.7 }, frame_w: 78.25,   // rest: FALLBACK only (Director 10/25 rest = padRestApply ship fit)
    load: { ct: { x: -5.2, y: 4.2, z: -0.4 }, frame_w: 35 } },   // Director 10:57 pad load camera: HAND FALLBACK, used only if padLoadFit fails. Fit of this GLB: ct (-5.2, 4.75, -0.5) W 34.0; these clear the 3% margin at 393×852 and 375×812
  // FINAL_PAD_SLOT (AA3 final v4 pad, crane at pad-local 3.5, 0, 8.32): ONE line here, keyed by its md5 8. Rest = the runtime ship fit (padRestApply); ct/frame_w only
  // repeat the GLB's Cam_Target as the fallback. load = hand fallback from padfit.mjs (used only if padLoadFit fails). /workspace/padcam_work/final_drop.sh writes it.
  '119efbb7': { glb: 'V1 mid cargo door pad (door2 noladder 9f9ef5f9 + sliding mid-hull CARGO door at sill 16.82, Hold_Deck_Mid, Crate_Drop_Hold_Mid; same markers and Cam_Target; md5 119efbb75a64e6c6643e2c701c8d2fb5)', ct: { x: 0, y: 4, z: -0.7 }, frame_w: 78.25, load: { ct: { x: -2.8, y: 4.7, z: 0.1 }, frame_w: 36 } },   // ca-v1-middoor: re-keyed copy of c404636f (fallbacks only)
  'c404636f': { glb: 'V1 cargo door v2 pad (5fcd4d67 + slat panel / tray / lift lugs; same markers and Cam_Target; md5 c404636fad25064e99c78d7991618460)', ct: { x: 0, y: 4, z: -0.7 }, frame_w: 78.25, load: { ct: { x: -2.8, y: 4.7, z: 0.1 }, frame_w: 36 } },   // gc-art2: re-keyed copy of 5fcd4d67 (fallbacks only)
  '5fcd4d67': { glb: 'AA3 final v4 pad (crane 3.5, 0, 8.32; Aft_Skirt_Seat; md5 5fcd4d67c1bb3094d136dd8003bf9e7d)', ct: { x: 0, y: 4, z: -0.7 }, frame_w: 78.25, load: { ct: { x: -2.8, y: 4.7, z: 0.1 }, frame_w: 36 } },   // rest: FALLBACK only (runtime ship fit); load: hand fallback = padfit load fit (final_drop.sh)
  'db78a6f7': { glb: 'launch_pad hatchfloor plate pad (same Cam_Target/frame_w as 82131aba)', ct: { x: 0, y: 4, z: -0.7 }, frame_w: 78.25 },
  '82131aba': { glb: 'launch_pad 6b5c76e (flush hatch + ship tone; same Cam_Target/frame_w)', ct: { x: 0, y: 4, z: -0.7 }, frame_w: 78.25 },
  '0a5806f4': { glb: 'launch_pad 97763ba (detailed starter ship, thick cyan rings; same Cam_Target/frame_w)', ct: { x: 0, y: 4, z: -0.7 }, frame_w: 78.25 },
  '816f18f3': { glb: 'launch_pad 62a5dcb', ct: { x: 0, y: 4, z: -0.7 }, frame_w: 78.25 },   // re-keyed from a82251e2 (4017f16): Art 62a5dcb GLB carries the same Cam_Target/frame_w in its extras;        // Art final (Director: U-turn may sit off-screen): Cam_Target world (PX = 640, 4, −0.7) = pad-local (0, 4, −0.7), W 78.25; was z 9.5 / W 82 (Director 21:50)
  // Director 10/25: Refinery bridge must be fully visible at 393/375 portrait. Cam_Target world (320.75, 2.08, 13.55), W 38.25; angle/FOV/height unchanged.
  // Node projection: building + whole bridge/conveyor inside the band with 3% margin at 393x852 and 375x812 (spare ~13 px L/R). Was x -1.1 (318.9): bridge's right edge ~5 px past the margin.
  'efdf3850': { glb: 'refinery wall_remove (22f13a9d minus RAD-1 wall; nodes/Cam_Target unchanged) + bridge 5d862767 v5.3', ct: { x: 0.75, y: 2.08, z: 13.55 }, frame_w: 38.25 },
  '22f13a9d': { glb: 'refinery 5933388 (93c44166 minus painted ruts; re-keyed from 93c44166, Cam_Target unchanged) + bridge 5d862767 v5.3', ct: { x: 0.75, y: 2.08, z: 13.55 }, frame_w: 38.25 },
  '93c44166': { glb: 'refinery d6389a7 + bridge 5d862767 v5.3 (Art 141b354 official Refinery box)', ct: { x: 0.75, y: 2.08, z: 13.55 }, frame_w: 38.25 },
  'b45b4649': { glb: 'refinery f4d4a2c', ct: { x: -6.9, y: 2.08, z: 13.55 }, frame_w: FW_REF },   // Art 3c5e6f8 final: Cam_Target world (313.1, 2.08, 13.55), W 37.5
};
const camOvFor = (url) => { const m = /[?&]v=([0-9a-f]{8})/.exec(url || ''); return m && CAM_OVERRIDE[m[1]] ? Object.assign({ md5: m[1] }, CAM_OVERRIDE[m[1]]) : null; };
function camTargetOf(o) { let t = null; o.traverse(n => { if (!t && n.name === 'Cam_Target' && n.userData && n.userData.frame_w > 0) t = n; }); return t; }
// ===== Refinery (index 2): Art's Refinery GLB 0358ffa (md5 41ac6c5a…), origin = Truck_Dump, Cam_Target (-5.9, 8.5, 3.36) frame_w 30.8.
// The shared HT-04 drives its Truck_Path_01..07 → reverse 4 m → Truck_Dump → Truck_Exit markers (Refinery-local). Values below are the
// README fallback so the truck timeline exists before the GLB is in; the GLB's own markers replace them on load.
const RMK = {};               // Refinery markers, Refinery-local { x, z }
(function refineryMarkerFallback() {
  RMK.Truck_Path_01 = { x: -46, z: 9 }; RMK.Truck_Path_02 = { x: -14, z: 9 };
  for (let k = 0; k <= 4; k++) { const p = -Math.PI / 2 + Math.PI * k / 4; RMK['Truck_Path_0' + (3 + k)] = { x: -3.5 + 4.5 * Math.cos(p), z: 4.5 - 4.5 * Math.sin(p) }; }   // U-turn r 4.5 about (−3.5, 4.5) (f4d4a2c)
  RMK.Truck_Dump = { x: 0, z: 0 }; RMK.Truck_Exit = { x: -46, z: 0 };
})();
const refActs = {}, refDust = { node: null, curve: null, mats: [], a: 0 };
function curveAt(cv, t) { if (t <= cv[0][0]) return cv[0][1]; for (let i = 1; i < cv.length; i++) if (t <= cv[i][0]) { const [t0, a0] = cv[i - 1], [t1, a1] = cv[i]; return t1 > t0 ? a0 + (a1 - a0) * (t - t0) / (t1 - t0) : a1; } return cv[cv.length - 1][1]; }
function updRefDust() {               // after the mixers: visible only while dump_dust plays; opacity from the extras curve (else the material's own alpha)
  const n = refDust.node, a = refActs.dump_dust; if (!n) return;
  const on = !!(a && a.isRunning()); n.visible = on; if (!on) { refDust.a = 0; return; }
  const k = refDust.curve ? clamp(curveAt(refDust.curve, a.time), 0, 1) : 1; refDust.a = k; for (const e of refDust.mats) e.m.opacity = e.a0 * k;
}
function refineryLoaded(o, mx, gltf) {
  o.traverse(n => { if (n !== o && /^(Truck|HT04|HT-04)($|_Mesh|_Root)/i.test(n.name)) n.visible = false; });   // hide any baked truck (none in 4a70acf)
  let moved = false;
  o.traverse(n => { if (RMK[n.name]) { const p = RMK[n.name]; if (Math.hypot(p.x - n.position.x, p.z - n.position.z) > .01) moved = true; RMK[n.name] = { x: n.position.x, z: n.position.z }; } });
  for (const c of gltf.animations) if (c.name === 'intake_shake' || c.name === 'dump_dust') { const a = refActs[c.name] = mx.clipAction(c); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = false; }   // dump_dust: once per tip (rest scale 0.001 = hidden)
  // Director 21:17: Art's path-marker debug spheres must never show. Any small, roughly round mesh sitting on a Truck_* marker (or a red one near the road) is hidden + reported
  const mkW = Object.entries(RMK).map(([n, p]) => [n, p.x, p.z]), sus = []; const bb = new THREE.Box3(), c3 = new THREE.Vector3(), sz = new THREE.Vector3();
  o.updateMatrixWorld(true);
  o.traverse(n => { if (!n.isMesh || /^Tier_|Base_/.test(n.name) || /^Tier_|Base_/.test(n.parent && n.parent.name || '')) return; bb.setFromObject(n); bb.getCenter(c3); bb.getSize(sz);
    const lx = c3.x - o.position.x, lz = c3.z, mx3 = Math.max(sz.x, sz.y, sz.z), mn3 = Math.min(sz.x, sz.y, sz.z), round = mx3 < 2.5 && mn3 > .5 * mx3;
    const near = mkW.find(([nm, x, z]) => Math.hypot(lx - x, lz - z) < 1.2);
    const red = [].concat(n.material).some(m => m && m.color && m.color.r > .5 && m.color.g < .3 && m.color.b < .3);
    if (round && (near || red)) { n.visible = false; sus.push({ name: n.name || '(unnamed)', parent: n.parent && n.parent.name, at: [+lx.toFixed(2), +c3.y.toFixed(2), +lz.toFixed(2)], size: +mx3.toFixed(2), near: near && near[0], red }); } });
  // Art 9db5b33: Dump_Dust (8 puffs, clip dump_dust 1.5 s once per tip, rest scale 0.001) — hidden while idle; extras.opacity_curve [[t, a], …] honoured if present
  refDust.node = o.getObjectByName('Dump_Dust'); refDust.curve = null; refDust.mats = [];
  if (refDust.node) { const cv = refDust.node.userData && refDust.node.userData.opacity_curve;
    if (Array.isArray(cv) && cv.length >= 2 && cv.every(k => Array.isArray(k) && isFinite(k[0]) && isFinite(k[1]))) refDust.curve = cv.map(k => [+k[0], +k[1]]).sort((a, b) => a[0] - b[0]);
    refDust.node.traverse(m => { if (!m.isMesh) return; m.material = m.material.clone(); m.material.transparent = true; refDust.mats.push({ m: m.material, a0: m.material.opacity }); });
    refDust.node.visible = false; }
  Object.assign(window.__ps3d, { refDust, refActs, refMixer: mx, refSizer: mx.existingAction && (gltf.animations.find(c => c.name === 'sizer_spin') ? mx.existingAction(gltf.animations.find(c => c.name === 'sizer_spin')) : null) });
  window.__ps3d.refMarkerSpheres = sus; if (sus.length) console.warn('Refinery: hid marker-like spheres (ask Art to re-export without them)', JSON.stringify(sus));
  if (moved) buildRoute();             // the GLB's own markers replace the README fallback (before anything has settled: B1)
  window.__ps3d.refinery = o; routeReady('ref');
}
function fitSite(i) {
  const o = stationObjs[i]; if (!o || !camera.userData.dist) return;
  const ct = o.userData.camTarget, ov0 = o.userData.camOv, ovFull = ov0 && ov0.frame_w > 0 && ov0.ct && ov0.ct.x != null && ov0.ct.y != null && ov0.ct.z != null;
  if (ct || ovFull) {   // (a full CAM_OVERRIDE entry also frames a GLB that has no usable Cam_Target, e.g. Shipyard 2d57b95)   // Art's station camera: aim at Cam_Target (incl. its y), frame_w metres span the screen width at its depth; 38° vFOV, 18° down; edges may crop
    o.updateMatrixWorld(true); if (ct) ct.getWorldPosition(_ct); else _ct.copy(o.position);
    const ov = ov0, phone = !!(ov && ov.phone && camera.aspect < 1);
    const ctOv = phone && ov.phone.ct ? Object.assign({}, ov.ct || {}, ov.phone.ct) : (ov && ov.ct);
    const fw = (phone && ov.phone.frame_w) || (ov && ov.frame_w) || (ct && ct.userData.frame_w);
    if (ctOv) { if (ctOv.x != null) _ct.x = o.position.x + ctOv.x; if (ctOv.y != null) _ct.y = o.position.y + ctOv.y; if (ctOv.z != null) _ct.z = o.position.z + ctOv.z; }
    let d = (fw / 2) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
    const fh = (!phone && ov && ov.frame_h > 0) ? ov.frame_h : 0;   // optional height floor (only entries that set frame_h, e.g. the Habitat a6381a77): frame_h metres also fit the screen height at the target depth; wide screens back off, phones keep the width fit (or a phone:{} override)
    if (fh) { let hk = 1;   // gc-batch7 HABITAT label (Director 22:43): frame_band entries fit frame_h between the HUD and 12 px above the station label on landscape (was the full height: the airlock base sat under the HABITAT label at 1280/1440); phones unchanged
      if (ov.frame_band && camera.aspect >= 1) { const half = Math.min(H / 2 - Math.max(hudEl.getBoundingClientRect().bottom, 0) - 12, nameEl.getBoundingClientRect().top - 12 - H / 2); if (half > 60) hk = (H / 2) / half; }
      d = Math.max(d, hk * (fh / 2) / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))); }
    SITECAM[i] = { k: d / camera.userData.dist, dx: _ct.x - SX[i], dz: _ct.z, ly: _ct.y, ct: true, d, fw, ov: ov ? ov.md5 : null };
    if (i === PADI) padRestApply();   // pad: the ship fit replaces this (kept as the fallback)
    return;
  }
  // no Cam_Target yet: fit the visible bounds whole inside the band between the HUD and the bar
  const bx = new THREE.Box3(); o.traverse(m => { if (!m.isMesh) return; for (let q = m; q; q = q.parent) if (!q.visible) return; bx.expandByObject(m); });
  const cx = (bx.min.x + bx.max.x) / 2, cz = (bx.min.z + bx.max.z) / 2, cy = (bx.min.y + bx.max.y) / 2;
  const c = [], mc = camera.clone(), bd = band(), top = bd.top, bot = bd.bot; mc.clearViewOffset();
  for (const x of [bx.min.x, bx.max.x]) for (const y of [bx.min.y, bx.max.y]) for (const z of [bx.min.z, bx.max.z]) c.push([x, y, z]);
  const e = THREE.MathUtils.degToRad(CAM.elev);
  for (let k = 1; k < 24; k += .02) for (const ly of [CAM.lookY, (CAM.lookY + cy) / 2, cy]) {
    const d = camera.userData.dist * k; mc.position.set(cx, ly + d * Math.sin(e), cz + d * Math.cos(e)); mc.lookAt(cx, ly, cz); mc.updateMatrixWorld();
    const ps = c.map(p => toScreen(p[0], p[1], p[2], mc));
    if (ps.every(p => p.x >= 12 && p.x <= W - 12 && p.y >= top && p.y <= bot)) { SITECAM[i] = { k, dx: cx - SX[i], dz: cz, ly, ct: false }; return; }
  }
  console.warn('fitSite: no fit for', STATIONS[i]); SITECAM[i] = { k: 24, dx: cx - SX[i], dz: cz, ly: cy, ct: false };
}
for (const G of STATION_GLB) loader0().load(G.url, (gltf) => {
  const o = gltf.scene; o.position.set(SX[G.i], 0, G.z || 0);
  o.traverse(n => {
    if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; if (n.isSkinnedMesh) n.frustumCulled = false; }   // Refinery 93c44166: Base_Paint is skinned
    if (/^Tier_\d+/.test(n.name) || (n.userData && n.userData.hidden_by_default)) n.visible = false;
  });
  scene.add(o); o.updateMatrixWorld(true); stationObjs[G.i] = o; o.userData.camTarget = camTargetOf(o); o.userData.camOv = camOvFor(G.url);
  if (phBox[G.i]) { scene.remove(phBox[G.i]); phBox[G.i].geometry.dispose(); phBox[G.i] = null; }
  const mx = new THREE.AnimationMixer(o); stationMixers.push(mx);
  for (const c of gltf.animations) if (G.loops.includes(c.name)) { const a = mx.clipAction(c); if ((G.pingPong || []).includes(c.name)) a.setLoop(THREE.LoopPingPong, Infinity); a.play(); }
  if (G.onLoad) G.onLoad(o, mx, gltf);
  if (window.__ps3d.bldApply) window.__ps3d.bldApply(G.i);   // gc-batch8: a not-built station loads dimmed (models loaded earlier: dimmed when that code runs)
  fitSite(G.i);
  (window.__ps3d.stationsLoaded = window.__ps3d.stationsLoaded || []).push(STATIONS[G.i]);
}, undefined, (e) => { console.warn('station GLB failed, keeping gray box', G.url, e); if (G.i === 2) routeReady('ref'); });
// ===== CV-3 Refinery box bridge v5.3 (Art e661ba1, md5 5d862767…, 4 draws; open-front lowerator, drop-in for v5.2 bc081489). Load-and-place only:
// its root Refinery_Bridge is already at Refinery-local (12.28, 0, 12.25), so the scene sits at the Refinery origin (RX, 0, 0) with no offset (the
// Refinery is station REF = 2 in the 10/24 order too). Spans flatbed lane E (z 13) at deck underside y 7.25. ?bridge=off skips it.
// Bridge cargo (Director final rulings 10/25, Code Assistant): DISPLAY only. The economy is the old one (cgMake: seal sealSec, c.ref ready times,
// palletCap 8 counted from credited crates in c.ref, the dump waits only when that is full), identical to ?bridgecargo=off. The bridge shows trips:
// a trip departs when ≥ 1 sealed crate is not yet shown (c.brS = their seal times) and the carriage is free (gap after the last departure, Art
// carriage_cycle min_box_start_gap_s 14.64 → one box on the carriage); its one box stands in for every crate sealed since the previous departure and
// rides box_path for ride s (box_convey hidden_after_s 36.937) to Pickup_Point. On arrival the pallet display adds all of its crates at once (c.brQ
// [depart, firstId, endId, n]; crate id = c.made − c.ref.length + i), so the stack never shows a crate before its box. ca-bridgehold (Jacob 06:30): the Refinery crane
// now lifts a crate only once its box is on the end pad (brWhen) and hooks it there (rcP 2); was: it lifted on the old timing, from the turntable. Speed factor BRC.k (1.0).
// The 3 Box_1..3 bones are the pool (trip n → bone n % 3); no box on the belt → rollers stop, bones hidden. ?bridgecargo=off = the old scenery loop.
const BRC = { on: Q.get('bridge') !== 'off' && Q.get('bridgecargo') !== 'off', k: 1.0, gap: 14.64, ride: 36.937, belt: [9.059, 32.8], lift: [18.313, 30.667] };
const _brP = new THREE.Vector3(), _brQ = new THREE.Quaternion(), _brS = new THREE.Vector3();
const BR = { m: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()], vis: [false, false, false], bones: null, ip: null, car: null, cip: null, roll: null, pick: null, hold: new THREE.Matrix4(), hP: null, hQ: null, hS: null, hOk: false, u: [-1, -1, -1], info: { on: BRC.on, n: 0, bound: false, speed: BRC.k } };
function brInit(c) { if (c.brS) return; c.brS = []; c.brQ = []; c.brD = null; c.brK = c.made; c.brAr = c.made; c.brN = 0; delete c.brE; delete c.rcR; }   // older saves: their pallet is all shown
function brAdv(c, t) {               // departures up to t (all crates sealed ≤ t are made by then; allocates only when a trip departs)
  brInit(c); const G = BRC.gap * 1000 / BRC.k;
  while (c.brS.length) { const D = c.brD == null ? c.brS[0] : Math.max(c.brS[0], c.brD + G); if (D > t) break;
    let n = 0; while (n < c.brS.length && c.brS[n] <= D) n++; c.brS.splice(0, n); c.brQ.push([D, c.brK, c.brK + n, c.brN++]); c.brK += n; c.brD = D; }
}
function brArr(c, t) { let e = c.brAr; const T = BRC.ride * 1000 / BRC.k; for (let i = 0; i < c.brQ.length; i++) if (c.brQ[i][0] + T <= t) e = c.brQ[i][2]; return e; }   // crates [0, e) shown
// ca-bridgehold (Jacob 06:30): the box that reached the end pad (Pickup_Point, after its turn) stays drawn there, at box_path's last shown pose (BR.hold),
// until the Refinery crane hooks it (was: box_path hides it at hidden_after_s and the pallet count went up instead). Pure from the save: the latest
// arrived trip came in after the last crane lift (c.rcT) and an arrived crate is still unlifted. The pad box stands for one of the arrived crates.
function brPad(c, t) { if (!c.brQ || !c.brQ.length) return false; const T = BRC.ride * 1000 / BRC.k; let A = 0, e = 0;
  for (let i = 0; i < c.brQ.length; i++) if (c.brQ[i][0] + T <= t) { A = c.brQ[i][0] + T; e = c.brQ[i][2]; } return A > 0 && A > (c.rcT || 0) && e > c.made - c.ref.length; }
function brWhen(c, t) {             // ca-bridgehold: when the next crate to lift (id c.made − c.ref.length) has its box on the end pad (0 = already there).
  brAdv(c, t); const id = c.made - c.ref.length, T = BRC.ride * 1000 / BRC.k; if (id < c.brAr) return 0;   // a pending crate gets the earliest possible trip;
  for (let i = 0; i < c.brQ.length; i++) if (id >= c.brQ[i][1] && id < c.brQ[i][2]) return c.brQ[i][0] + T;   // cgNext re-asks at that time
  const D = c.brD == null ? (c.brS.length ? c.brS[0] : t) : Math.max(c.brS.length ? c.brS[0] : t, c.brD + BRC.gap * 1000 / BRC.k); return Math.max(D, t + 1) + T; }
function brShown(c, t) { return Math.max(0, Math.min(c.ref.length, brArr(c, t) - (c.made - c.ref.length))); }   // crates the pallet display shows (≤ credited)
function brSlots(c, t, u) {          // box_path time per pool bone (-1 = none), from the departed trips; returns the boxes on the bridge
  u[0] = u[1] = u[2] = -1; let n = 0; if (!c.brQ) return 0;
  for (let i = 0; i < c.brQ.length; i++) { const a = (t - c.brQ[i][0]) / 1000 * BRC.k; if (a < 0 || a >= BRC.ride) continue; u[c.brQ[i][3] % 3] = a; n++; }
  return n;
}
function brFrame(c, t) {             // per frame, no allocation: pose the pooled bridge boxes + lift carriage from the trips; rollers run only with a box on them
  if (!BR.bones) return; let belt = false, cu = 0; brAdv(c, t); BR.info.n = brSlots(c, t, BR.u);
  for (let k = 0; k < 3; k++) { const b = BR.bones[k], a = BR.u[k];
    BR.vis[k] = false; if (b.scale.x !== 0) b.scale.setScalar(0); if (a < 0) continue;   // ca-cratefix (Jacob 10/31): the bridge GLB's own baked box (the OLD unlabelled crate) stays hidden; the labelled crate is drawn at the bone
    _brP.fromArray(BR.ip[0].evaluate(a)); _brQ.fromArray(BR.ip[1].evaluate(a)); if (BR.ip[2]) _brS.fromArray(BR.ip[2].evaluate(a)); else _brS.setScalar(1);
    if (_brS.x > .01) { BR.m[k].compose(_brP, _brQ, _brS).premultiply(b.parent.matrixWorld); BR.vis[k] = true; }   // cargo instanced crate (cg3.boxParts, the same He-3 mesh as turntable/flatbed/crane/ship) at the bone pose; drawn in updCargo
    if (a >= BRC.belt[0] && a < BRC.belt[1]) belt = true; if (a >= BRC.lift[0] && a < BRC.lift[1]) cu = a; }
  if (BR.hOk) BR.hold.compose(BR.hP, BR.hQ, BR.hS).premultiply(BR.bones[0].parent.matrixWorld);   // ca-bridgehold: the end-pad pose
  if (BR.cip) BR.car.position.fromArray(BR.cip.evaluate(cu)); if (BR.roll) BR.roll.paused = !belt;
}
function brBind(o, g, bmx) {         // true = bridge cargo bound; false = the GLB lacks box_path / Box_1..3 (the old scenery loop plays instead)
  const bp = THREE.AnimationClip.findByName(g.animations, 'box_path'), rs = THREE.AnimationClip.findByName(g.animations, 'roller_spin');
  const tr = (n, p) => bp && bp.tracks.find(k => k.name === n + '.' + p), bones = ['Box_1', 'Box_2', 'Box_3'].map(n => o.getObjectByName(n));
  if (!bp || !bones.every(Boolean) || !tr('Box_1', 'position') || !tr('Box_1', 'quaternion')) { console.warn('bridge cargo: box_path / Box_1..3 missing, scenery loop'); return false; }
  const ex = ((o.getObjectByName('Refinery_Bridge') || {}).userData || {}), cc = ex.carriage_cycle || {}, bc = (ex.clips || {}).box_convey || {};
  if ((cc.min_box_start_gap_s && Math.abs(cc.min_box_start_gap_s - BRC.gap) > .01) || (bc.hidden_after_s && Math.abs(bc.hidden_after_s - BRC.ride) > .01)) console.warn('bridge cargo: GLB timings differ from BRC', cc.min_box_start_gap_s, bc.hidden_after_s);
  BR.ip = ['position', 'quaternion', 'scale'].map(p => { const k = tr('Box_1', p); return k ? k.createInterpolant() : null; });
  const ct = tr('Lift_Carriage', 'position'); BR.car = o.getObjectByName('Lift_Carriage'); BR.cip = ct && BR.car ? ct.createInterpolant() : null;
  if (rs) { BR.roll = bmx.clipAction(rs).setLoop(THREE.LoopRepeat); BR.roll.play(); BR.roll.paused = true; }
  const pp = o.getObjectByName('Pickup_Point'); if (pp) BR.pick = pp.getWorldPosition(new THREE.Vector3());
  { let a = BRC.ride - 1e-3; const sv = new THREE.Vector3(1, 1, 1); for (let i = 0; i < 400 && a > 0; i++, a -= .05) { if (BR.ip[2]) sv.fromArray(BR.ip[2].evaluate(a)); if (sv.x > .01) break; }   // ca-bridgehold: last pose box_path still shows
    BR.hP = new THREE.Vector3().fromArray(BR.ip[0].evaluate(a)); BR.hQ = new THREE.Quaternion().fromArray(BR.ip[1].evaluate(a)); BR.hS = sv.clone(); BR.hOk = sv.x > .01; BR.info.holdAt = +a.toFixed(3); }
  for (const b of bones) b.scale.setScalar(0); BR.bones = bones; BR.info.bound = true; return true;
}
const BRIDGE_GLB = '../qa3d-next/models/refinery_bridge_5d862767.glb?v=5d862767';
if (Q.get('bridge') !== 'off') loader0().load(BRIDGE_GLB, (g) => {
  const o = g.scene; o.name = 'Refinery_Bridge_Art'; o.position.set(RX, 0, 0);
  const bmx = new THREE.AnimationMixer(o); stationMixers.push(bmx); o.updateMatrixWorld(true);
  if (!(BRC.on && brBind(o, g, bmx))) for (const c of ['roller_spin', 'box_convey']) { const k = THREE.AnimationClip.findByName(g.animations, c); if (k) bmx.clipAction(k).setLoop(THREE.LoopRepeat).play(); }   // ?bridgecargo=off: scenery loop
  o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (m.isSkinnedMesh) m.frustumCulled = false; } });
  scene.add(o); o.updateMatrixWorld(true); window.__ps3d.bridge = { on: true, url: BRIDGE_GLB, obj: o, cargo: BR.info, slots: (t = nowMs()) => (brSlots(S.cg, t, BR.u), BR.u.slice()) };
}, undefined, (e) => console.warn('refinery bridge GLB failed (Refinery shows without it)', BRIDGE_GLB, e));

// ===== B1 (Playtester 20:58): the truck timeline is final only once BOTH marker sets are in (Mine Path_Out_*/Path_Ret_*, Refinery Truck_*), or
// their GLB failed (then the README fallback stands). Until then nothing settles: no offline catch-up, no dumps, no cargo sim on the temp route.
const RT = { mine: false, ref: false, ready: false, card: false, at: 0 };
function routeReady(which) {
  if (which) RT[which] = true; if (RT.ready || !RT.mine || !RT.ref) return;
  RT.ready = true; RT.at = Math.round(performance.now()); window.__ps3d.routeReadyAt = RT.at;
  if (hadRt) catchUp(true); else { const t = nowMs(); settleTo(t, null); S.rt = t; }   // credit time away since the last save, on the final route
  hud(); upUI(); v3hClearanceMaybe();
}
// ===== Mine station GLB (Art 582676b, md5 68e07c01…): rig + conveyor + chute, haul-loop markers, deposits, tiers, Cam_Target. No truck inside.
let mixer = null, mine = null, rig = null, rigLoaded = false, coverGone = false;
const acts = {}, MK = {};                  // MK: markers by name, Mine-local { x, y, z, e: extras }
// README fallback (582676b) so the truck timeline exists before the GLB is in (offline catch-up on load); the GLB's own markers replace it
const MK0 = { Path_Load: [4.7, 4.5], Path_Load_Approach: [9, 4.5], Path_01: [5, 4.5], Path_02: [8, 4.5], Path_03: [11.18, 5.06], Path_04: [13.25, 7.51], Road_Entry: [13.5, 9],
  Path_05: [13.16, 10.72], Path_06: [10.95, 13.05], Path_07: [7.75, 13.5], Path_08: [4.75, 13.5], Path_09: [1.75, 13.5], Path_10: [-1.25, 13.5], Path_11: [-4.25, 13.5],
  Path_12: [-7.35, 12.74], Path_13: [-8.97, 10], Path_14: [-8.08, 6.95], Path_15: [-5.25, 5.51], Rich_Pop: [3.1, 4.5, 4.88], Operator_Deck: [14, 1.2], Dep_01: [8.65, 8.65], Dep_02: [-1.2, 10.4] };
for (const n in MK0) MK[n] = { x: MK0[n][0], y: MK0[n][2] || 0, z: MK0[n][1], e: {}, fb: true };
const glowMats = [];
let digOn = null;
function setDigging(on) { if (on === digOn) return; digOn = on; for (const n of ['dig', 'conveyor_run']) { const a = acts[n]; if (a) a.paused = !on; } }   // rig + belt run only while the truck fills under the chute
function rigScale() { return 1; }          // the GLB station keeps true scale; growth shows as tier parts
// ===== tier parts: Art's Tier_NN nodes (extras tier N) shown by drill level, ease-out-back pop-in when bought
const tiers = [];                                   // { lv, g, t } t<0: settled
function buildTiers() {
  mine.traverse(n => { const lv = n.userData && n.userData.tier; if (/^Tier_\d+/.test(n.name) && lv > 0) { n.visible = false; n.userData.tier = lv; tiers.push({ lv, g: n, t: -1 }); } });
  tiers.sort((a, b) => a.lv - b.lv);
}
function applyTiers(popLv) {                         // restore everything owned; only a tier bought just now pops in
  for (const T of tiers) { const own = S.drill >= T.lv; T.g.visible = own;
    if (own && T.lv === popLv) { T.t = 0; T.g.scale.setScalar(.01); T.wait = focusTier(MINE, T.g); } else if (T.t < 0) T.g.scale.setScalar(1); }
  window.__ps3d.tiers = tiers.filter(T => T.g.visible).map(T => T.lv);
}
function updTiers(dt) {
  for (const T of tiers) { if (T.t < 0) continue; if (T.wait > 0) { T.wait -= dt; continue; } T.t += dt; const u = T.t / .4;
    if (u >= 1) { T.t = -1; T.g.scale.setScalar(1); continue; }
    const c = 2.2; T.g.scale.setScalar(Math.max(.01, 1 + (c + 1) * (u - 1) ** 3 + c * (u - 1) ** 2)); }   // ease-out-back pop
}
function applyRigLevel() {
  if (!mine) return;
  glowMats.forEach(m => m.emissiveIntensity = m.userData.ei0 * (1 + 0.12 * Math.min(S.drill - 1, 8)));
}
// ===== ca-minerevamp (EM 12:17 PST, GD OK; A&A flow EM 12:27): hooks for A&A's revamped Mine GLB (art_next/mine_revamp; NOT swapped in, MINE_GLB unchanged).
// Every node is optional: a GLB without it (the live a60eae4b Mine today) keeps today's behaviour exactly.
//  1 Chute_Glow (child of Chute): the Chute's upgrade glow. Hidden at load, shown from Chute Lv 2 (S.chute > 1) and while the Chute's tap / afford pulse runs;
//    it is the Chute's glow target (UPT 'chute' hl). A material with extras glow_color_linear (8cff8d8f SHM_ChuteGlow) is lit via emissive instead (node stays visible).
//    Never brightened (out of applyRigLevel's glowMats; shared materials cloned, mrOwnGlow). Missing: hl stays Conveyor + Silo, nothing shown or hidden.
//  2 Main line: drill -> OrePath_Bin_00..NN (main belt, ends at the bin on top of the chute) -> Chute_Exit (last point; the truck's chute_pour takes over).
//    Silo branch: OrePath_Silo_00..NN into the Silo, starting at the Bin node nearest Silo_00 (the junction). Ore chunks (1 instanced mesh, pooled) ride
//    low index -> high. Truck under the chute: chunks ride the main line to Chute_Exit and the buffer MR.st (0..1, visual only, never the economy) drains.
//    No truck: chunks before the junction leave the main line into the Silo (chunks past it freeze on the main belt) and the buffer fills; the drill digs while a truck fills OR the buffer has room
//    (a Mine hold fills it, then the drill stops). Stopped belt: chunks freeze in place (EM 12:22). Main line without a Silo branch: chunks ride it, the
//    drill keeps today's timing. No main line: setDigging(truck filling) exactly as today, no chunks.
//  3 Silo_BinFill (origin on the bin floor): scale Y = MR.st. No gauges (A&A 12:27). EM 7:03: own bright ore material + a little emissive, no shadow on it,
//    so the level reads through the try 2 Silo window; out of applyRigLevel's glowMats (mrFillMat). Missing node: nothing changes.
//  4 'Dust' empty at the bit tip (inside Drill_Pocket): 16 pooled instanced puffs (1 draw, no per-frame allocations) while the rig digs.
const MR_GAP = .9, MR_V = 1.4, MR_ORE = 48, MR_DUST = 16, MR_DIG = 1, MR_DRAIN = 1.5;
const MR = { on: false, buf: false, glow: null, fill: null, fy: 1, dustAt: null, main: null, br: null, jI: -1, dJ: 0, gap: MR_GAP, st: .5, sp: 0,
  cd: new Float32Array(MR_ORE), cb: new Int8Array(MR_ORE).fill(-1), ore: null, dust: null, dp: [], dk: 0, di: 0, fillNow: false, oreLaid: false, gm: [], gOn: null };   // cb: -1 free, 0 main line, 1 Silo branch
const _mrv = new THREE.Vector3(), _mrm = new THREE.Matrix4(), _mrq = new THREE.Quaternion(), _mrs = new THREE.Vector3(1, 1, 1), _mre = new THREE.Euler();
function mrSeq(pre) { const a = []; mine.traverse(o => { if (o.name.startsWith(pre) && /^\d+$/.test(o.name.slice(pre.length))) a.push(o.name); });
  return a.sort((x, y) => +x.slice(pre.length) - +y.slice(pre.length)); }
function mrPath(names) {               // world points + cumulative lengths; null under 2 points
  const P = []; for (const n of names) { const o = mine.getObjectByName(n); if (o) P.push(o.getWorldPosition(new THREE.Vector3())); }
  if (P.length < 2) return null; const L = [0]; for (let i = 1; i < P.length; i++) L.push(L[i - 1] + P[i].distanceTo(P[i - 1]));
  const len = L[L.length - 1]; return len > .05 ? { P, L, len } : null;
}
function mrAt(T, d, out) { let i = 0; while (i < T.L.length - 2 && T.L[i + 1] < d) i++; const a = T.L[i], b = T.L[i + 1]; return out.lerpVectors(T.P[i], T.P[i + 1], b > a ? (d - a) / (b - a) : 0); }
function buildMineRev() {
  MR.glow = mine.getObjectByName('Chute_Glow') || null; MR.gm.length = 0; MR.gOn = null;
  if (MR.glow) MR.glow.traverse(o => { if (!o.isMesh || !o.material) return; for (const m of [].concat(o.material)) { const c = m.userData && m.userData.glow_color_linear;
    if (m.emissive && Array.isArray(c) && c.length >= 3) MR.gm.push({ m, c: new THREE.Color().setRGB(+c[0], +c[1], +c[2]) }); } });   // A&A 8cff8d8f: emissive 0 by default, code lights it
  if (MR.glow && !MR.gm.length) MR.glow.visible = S.chute > 1;   // no glow colour in the material: show / hide the node (the 12:17 rule)
  MR.fill = mine.getObjectByName('Silo_BinFill') || null; if (MR.fill) MR.fy = MR.fill.scale.y;
  MR.dustAt = mine.getObjectByName('Dust') || null;
  const bin = mrSeq('OrePath_Bin_'); MR.main = bin.length ? mrPath(bin.concat(['Chute_Exit'])) : null;
  MR.br = MR.main ? mrPath(mrSeq('OrePath_Silo_')) : null; MR.jI = -1; MR.dJ = 0;
  if (MR.br) { let bd = Infinity; const nb = Math.min(bin.length, MR.main.P.length - (mine.getObjectByName('Chute_Exit') ? 1 : 0));   // junction: the Bin node nearest Silo_00
    for (let i = 0; i < nb; i++) { const d = MR.main.P[i].distanceTo(MR.br.P[0]); if (d < bd) { bd = d; MR.jI = i; } } MR.dJ = MR.main.L[MR.jI]; }
  MR.on = !!MR.main; MR.buf = !!MR.br; MR.oreLaid = false; MR.sp = 0; MR.cb.fill(-1);
  if (MR.on) { const route = MR.buf ? Math.max(MR.main.len, MR.dJ + MR.br.len) : MR.main.len; MR.gap = Math.max(MR_GAP, route / (MR_ORE - 2));
    for (let k = 0, d = 0; k < MR_ORE && d < (MR.buf ? MR.dJ + MR.br.len : MR.main.len); k++, d += MR.gap) {   // belt starts loaded, as with no truck (ore heading for the Silo)
      if (MR.buf && d >= MR.dJ) { MR.cb[k] = 1; MR.cd[k] = d - MR.dJ; } else { MR.cb[k] = 0; MR.cd[k] = d; } } }
  if (MR.on && !MR.ore) { MR.ore = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(.13, 0), new THREE.MeshStandardMaterial({ color: 0x8a8f99, roughness: .85, emissive: 0x0a3a48 }), MR_ORE);
    MR.ore.frustumCulled = false; MR.ore.name = 'MR_Ore'; for (let i = 0; i < MR_ORE; i++) MR.ore.setMatrixAt(i, ZERO); scene.add(MR.ore); }
  if (MR.dustAt && !MR.dust) { MR.dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.33, 0), new THREE.MeshLambertMaterial({ color: 0xd4d0c8, transparent: true, opacity: .5, depthWrite: false }), MR_DUST);
    MR.dust.frustumCulled = false; MR.dust.name = 'MR_Dust'; for (let i = 0; i < MR_DUST; i++) { MR.dust.setMatrixAt(i, ZERO); MR.dp.push({ t: -1, x: 0, y: 0, z: 0, vx: 0, vz: 0 }); } scene.add(MR.dust); }
  Object.defineProperty(window.__ps3d, 'mineRev', { configurable: true, get: () => ({ on: MR.on, buf: MR.buf, glow: !!MR.glow, glowOn: !!(MR.glow && MR.glow.visible), fill: !!MR.fill,
    dust: !!MR.dustAt, main: MR.main && +MR.main.len.toFixed(2), junction: MR.jI, silo: MR.br && +MR.br.len.toFixed(2), st: +MR.st.toFixed(3),
    ore: [0, 1].map(b => MR.cb.reduce((n, c) => n + (c === b), 0)) }) });
}
const MR_FILLC = 0xd8cbb2, MR_FILLE = 0x4a3e2a;   // EM 7:03 try 2: Silo_BinFill ore colour (lighter than the 100,97,92 deposits) + small warm emissive
function mrFillMat(root, cin) {       // Silo_BinFill subtree gets ONE new material of its own (never shared, never in glowMats: its meshes join cin); returns its meshes
  const f = root.getObjectByName('Silo_BinFill'), ms = []; if (!f) return ms; const m = new THREE.MeshStandardMaterial({ color: MR_FILLC, roughness: .8, emissive: MR_FILLE, emissiveIntensity: 1 });
  f.traverse(o => { cin.add(o); if (o.isMesh) { o.material = m; ms.push(o); } }); return ms;
}
function mrOwnGlow(root) {            // Chute_Glow + descendants (Set; empty without the node). A material they share with any mesh outside is cloned (one clone
  const cg = root.getObjectByName('Chute_Glow'), cin = new Set(); if (!cg) return cin;   // per material), so the glow never shares / mutates other emissive parts
  cg.traverse(o => cin.add(o)); const out = new Set(), cl = new Map();
  root.traverse(o => { if (o.isMesh && o.material && !cin.has(o)) for (const m of [].concat(o.material)) out.add(m); });
  const own = (m) => { if (!out.has(m)) return m; if (!cl.has(m)) cl.set(m, m.clone()); return cl.get(m); };
  cg.traverse(o => { if (o.isMesh && o.material) o.material = Array.isArray(o.material) ? o.material.map(own) : own(o.material); });
  return cin;
}
function mrChuteHL() { if (!MR.glow) return null; if (!MR.gm.length) MR.glow.visible = true; return [MR.glow]; }   // emissive mode: the pulse lerps its own (dark or lit) emissive   // shown before hlStart / glowStart read it; updMineRev settles it next frame
function updMineRev(dt) {
  if (!mine) return; dt = Math.min(Math.max(dt, 0), .1);
  const fillNow = MR.fillNow, run = MR.buf ? fillNow || MR.st < 1 : fillNow;   // run = the drill + belt (same rule as setDigging in updTruck)
  if (MR.buf) MR.st = clamp(MR.st + ((run ? MR_DIG : 0) - (fillNow ? MR_DRAIN : 0)) * dt / fillSec(), 0, 1);
  if (MR.glow) { const v = S.chute > 1 || !!GLOW.on.chute || (HL.t >= 0 && HL.id === 'chute');
    if (!MR.gm.length) { if (MR.glow.visible !== v) MR.glow.visible = v; }
    else if (MR.gOn !== v) { MR.gOn = v; for (const g of MR.gm) { if (v) g.m.emissive.copy(g.c); else g.m.emissive.setRGB(0, 0, 0); g.m.emissiveIntensity = 1; } } }   // the node stays visible (graphite band when off)
  if (MR.fill) { MR.fill.visible = MR.st > .005; MR.fill.scale.y = MR.fy * Math.max(MR.st, .005); }
  if (MR.ore && (run || !MR.oreLaid)) { MR.oreLaid = true; const ds = run ? MR_V * dt : 0, M = MR.main, B = MR.br;   // stopped belt: nothing moves or is rewritten (frozen)
    if (run) { MR.sp += dt; if (MR.sp >= MR.gap / MR_V) { MR.sp -= MR.gap / MR_V; const k = MR.cb.indexOf(-1); if (k >= 0) { MR.cb[k] = 0; MR.cd[k] = MR.sp * MR_V; } } }   // new chunk at OrePath_Bin_00
    for (let k = 0; k < MR_ORE; k++) { let b = MR.cb[k]; if (b < 0) { MR.ore.setMatrixAt(k, ZERO); continue; }
      const d0 = MR.cd[k]; let d = d0 + ds;
      if (b === 0 && B && !fillNow) { if (d0 >= MR.dJ) d = d0; else if (d >= MR.dJ) { b = MR.cb[k] = 1; d -= MR.dJ; } }   // no truck (EM 12:31): past the junction = frozen on the main belt till a truck is under the chute; before it = off into the Silo branch
      if (d >= (b ? B.len : M.len)) { MR.cb[k] = -1; MR.ore.setMatrixAt(k, ZERO); continue; }       // reached Chute_Exit / the Silo
      MR.cd[k] = d; mrAt(b ? B : M, d, _mrv); _mrq.setFromEuler(_mre.set(d * 3.1, d * 1.7, 0)); MR.ore.setMatrixAt(k, _mrm.compose(_mrv, _mrq, _mrs)); }
    MR.ore.instanceMatrix.needsUpdate = true; }
  if (MR.dust) { MR.dk -= dt; let any = false;
    if (digOn === true && MR.dk <= 0) { MR.dk = .12; const p = MR.dp[MR.di = (MR.di + 1) % MR_DUST]; MR.dustAt.getWorldPosition(_mrv);
      p.t = 0; p.x = _mrv.x; p.y = _mrv.y; p.z = _mrv.z; p.vx = (Math.random() - .5) * .8; p.vz = (Math.random() - .5) * .8; }
    for (let i = 0; i < MR_DUST; i++) { const p = MR.dp[i]; if (p.t < 0) continue; p.t += dt; const u = p.t / 1.1; any = true;
      if (u >= 1) { p.t = -1; MR.dust.setMatrixAt(i, ZERO); continue; }
      _mrv.set(p.x + p.vx * u, p.y + .7 * u, p.z + p.vz * u); _mrs.setScalar((.4 + 1.4 * u) * (1 - u * u)); MR.dust.setMatrixAt(i, _mrm.compose(_mrv, _mrq.identity(), _mrs)); }
    _mrs.setScalar(1); if (any) MR.dust.instanceMatrix.needsUpdate = true; }
}
// the cover never fades onto empty ground: it stays until the Mine (and the truck, or its failure) is in the scene
let coverTimer = 0;
function armCoverTimer() { clearTimeout(coverTimer); coverTimer = setTimeout(() => { coverTimer = 0; if (!rigLoaded) { console.warn('Mine GLB still loading after 15 s'); $('coverTx').textContent = 'Still loading…'; } }, 15000); }
armCoverTimer();
function hideCover() {
  const c = $('cover'); if (!c || c.classList.contains('off')) return; clearTimeout(coverTimer); c.classList.add('off');
  setTimeout(() => { c.remove(); coverGone = true; }, 420);
}
function maybeReady() {
  if (!rigLoaded || !truckDone || !drillDone) return;
  renderer.compile(scene, camera);
  requestAnimationFrame(() => requestAnimationFrame(hideCover));   // fade only once the Mine has been drawn
}
const loader = loader0();
// ===== gc/terrain r6 (A&A r6, Jacob-approved 11/14; mountains included). Mine + five station terrains.
// Packed shipping GLBs from art_next/terrain_all_1600/r6/glb/*_terrain_r6.glb (name_packed after gltfpack -c -kn -km -noq).
// Place each root at (X, 0, 0), no rotation/scale. Dock is authored in world Z, so its root is (480, 0, 0), not the dock building root (480, 0, −8).
// Ground receives shadows but does not cast; rocks cast + receive. loader0() already calls setMeshoptDecoder.
const MINE_TERRAIN_GLB = '../qa3d-next/models/mine_terrain_r6_419fbf6c.glb?v=419fbf6c';
const TERRAIN_FIX1 = {
  ref:      { url: '../qa3d-next/models/refinery_terrain_r6_e1d7cde5.glb?v=e1d7cde5', name: 'Refinery_Terrain', x: RX,          hook: 'refTerrain',      key: 'ref',      offQ: 'refterrain' },
  dock:     { url: '../qa3d-next/models/dock_terrain_r6_87042b28.glb?v=87042b28',       name: 'Dock_Terrain',     x: DOCKI * GAP, hook: 'dockTerrain',     key: 'dock' },
  pad:      { url: '../qa3d-next/models/pad_terrain_r6_fddeeb90.glb?v=fddeeb90',        name: 'Pad_Terrain',      x: PADI * GAP,  hook: 'padTerrain',      key: 'pad' },
  shipyard: { url: '../qa3d-next/models/shipyard_terrain_r6_58ba3485.glb?v=58ba3485',   name: 'Shipyard_Terrain', x: SHIPI * GAP, hook: 'shipyardTerrain', key: 'shipyard' },
  hab:      { url: '../qa3d-next/models/habitat_terrain_r6_3896ecc9.glb?v=3896ecc9',    name: 'Habitat_Terrain',  x: HABI * GAP,  hook: 'habTerrain',      key: 'hab' },
};
// Flatten the r6 Shipyard terrain under the v3 hall + print shop so slabs don't float or bury.
// Blend 8 m out to the surrounding relief. Leave the tile seams at world x 720 and 880 untouched.
function flattenShipyardTerrain(root, ox) {
  const zones = [   // station-local metres (EXPORT footprints + a little pad)
    { x0: -76, x1: 38, z0: -36, z1: 32 },    // hall, front road, west side apron
    { x0: 43, x1: 82, z0: -78, z1: -4 },     // print shop, CV0B belt, jib footing
  ];
  const BLEND = 24, SEAM = 0.05, Y0 = 0;
  function inside(lx, lz) {
    let d = -1e9;
    for (const r of zones) d = Math.max(d, Math.min(lx - r.x0, r.x1 - lx, lz - r.z0, r.z1 - lz));
    return d;
  }
  const smooth = (t) => t * t * (3 - 2 * t);
  let n = 0, moved = 0, maxAbs = 0;
  root.updateMatrixWorld(true);
  root.traverse(m => {
    if (!m.isMesh || !m.geometry || !m.geometry.getAttribute('position')) return;
    const ground = m.name === 'Terrain_Ground' || (m.parent && m.parent.name === 'Terrain_Ground') || /Terrain_Ground/i.test(m.name || '');
    if (!ground) return;
    const geo = m.geometry, pos = geo.getAttribute('position');
    const loc = new THREE.Vector3();
    const inv = new THREE.Matrix4().copy(m.matrixWorld).invert();
    for (let i = 0; i < pos.count; i++) {
      loc.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
      const wx = loc.x, wz = loc.z, wy = loc.y;
      if (Math.abs(wx - (ox - 80)) < SEAM || Math.abs(wx - (ox + 80)) < SEAM) continue;   // 720 / 880 seam columns
      const d = inside(wx - ox, wz);
      if (d <= -BLEND) continue;
      const w = d >= 0 ? 1 : smooth(1 - (-d / BLEND));
      const ny = wy + (Y0 - wy) * w;
      if (Math.abs(ny - wy) < 1e-5) continue;
      loc.set(wx, ny, wz).applyMatrix4(inv);
      pos.setXYZ(i, loc.x, loc.y, loc.z);
      n++; moved += Math.abs(ny - wy); maxAbs = Math.max(maxAbs, Math.abs(ny - wy));
    }
    pos.needsUpdate = true;
    if (geo.computeBoundingBox) geo.computeBoundingBox();
    if (geo.computeBoundingSphere) geo.computeBoundingSphere();
    if (geo.boundsTree) delete geo.boundsTree;
  });
  window.__ps3d.shipyardFlatten = { verts: n, mean: n ? +(moved / n).toFixed(4) : 0, maxAbs: +maxAbs.toFixed(4) };
}
function bindTerrainRoot(o, spec) {
  o.name = spec.name; o.position.set(spec.x, 0, 0); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1);
  let tris = 0, draws = 0, mat = null;
  o.traverse(m => { if (!m.isMesh) return; const ground = m.name === 'Terrain_Ground' || (m.parent && m.parent.name === 'Terrain_Ground');
    m.receiveShadow = true; m.castShadow = !ground; draws++;
    const n = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; tris += n * (m.isInstancedMesh ? m.count : 1);
    if (ground) mat = m.material; });
  if (mat) { GROUND_HOLE.mats[spec.key] = mat; if (spec.key === 'mine') GROUND_HOLE.tm = mat; if (spec.key === 'ref') GROUND_HOLE.rm = mat; }
  scene.add(o); GROUND_HOLE.set(spec.key, true);
  if (spec.key === 'shipyard') flattenShipyardTerrain(o, spec.x);
  window.__ps3d[spec.hook] = { url: spec.url, tris, draws, obj: o, x: spec.x };
  terrainEdgeBlend(); return { tris, draws };
}
function loadMineTerrain() { if (Q.get('terrain') === 'off') return;
  loader.load(MINE_TERRAIN_GLB, (g) => { bindTerrainRoot(g.scene, { url: MINE_TERRAIN_GLB, name: 'Mine_Terrain', x: MX, hook: 'mineTerrain', key: 'mine' }); },
    undefined, (e) => { console.warn('Mine terrain failed to load (flat ground stays, no hole)', e); window.__ps3d.mineTerrain = { err: String(e) }; });
}
function loadFix1Terrain(spec) { if (Q.get('terrain') === 'off' || (spec.offQ && Q.get(spec.offQ) === 'off')) return;
  loader.load(spec.url, (g) => { bindTerrainRoot(g.scene, spec); },
    undefined, (e) => { console.warn(spec.name + ' failed to load (flat ground stays, no hole)', e); window.__ps3d[spec.hook] = { err: String(e) }; });
}
function loadRefTerrain() { loadFix1Terrain(TERRAIN_FIX1.ref); }
function loadFix1Terrains() { for (const k of Object.keys(TERRAIN_FIX1)) loadFix1Terrain(TERRAIN_FIX1[k]); }
// v1 click-for-money rock: Deposit_NN meshes (SHM_DepositRock + SHM_DepositGlow) are removed on load. Dep_01/_02 stay as empty pins.
function stripClickRock(root) {
  const drop = [];
  root.traverse(o => {
    if (/^Deposit_\d+$/.test(o.name)) { drop.push(o); return; }
    if (!o.isMesh || !o.material) return;
    if ([].concat(o.material).some(m => m && /DepositRock|DepositGlow/.test(m.name || ''))) drop.push(o);
  });
  for (const o of drop) if (o.parent) o.parent.remove(o);
}
// ===== v3h drill (art/mine-drill-v3h). Replaces the served Mine derrick, conveyor, hopper and silo.
// Served mine_revamp_c9a9394e.glb stays the site (markers, ground skirt). The v3h GLB is placed on the same
// transform as the Mine (Drill_Root at the Mine origin). Named hides are exact node names — never startsWith
// 'Conveyor', which would also hide the new Conveyor_Gallery. Tier_03/05/08/12/20 are the old hopper, silo
// and derrick cap (SUPPRESS_v3h.md); they are not drill-level rewards anymore.
// Merged Base_Paint / Base_GlowCyan faces are dropped by world centroid against the eight glTF AABBs in
// qa/art/drill_v3h/suppress/suppress_v3h.json. Centroids are in the Mine asset's glTF frame (mesh.matrixWorld
// with the station offset undone). Raw triangle indices are not used: gltfpack -noq reorders them.
const DRILL_V3H_GLB = '../qa3d-next/models/mine_drill_v3h_c2c_a611a50d.glb?v=a611a50d';
const V3H_MINE_MD5 = 'c9a9394e3635f99f59423a4630ae6ae7';
const V3H_AABBS = [
  { name: 'PLANT', min: [-5.40, -0.30, -10.20], max: [14.20, 9.90, 12.20] },
  { name: 'TEAL', min: [-5.80, 0.20, -6.60], max: [1.80, 2.40, 1.50] },
  { name: 'DERRICK_BOX', min: [-11.20, 0.05, -6.40], max: [-4.50, 18.5, -1.40] },
  { name: 'DERRICK_TALL', min: [-11.20, 3.80, -6.40], max: [-3.70, 18.5, -1.40] },
  { name: 'PAD_BOX', min: [-9.70, -0.06, -5.40], max: [-5.30, 0.85, -1.90] },
  { name: 'PAD_A', min: [-14.70, -0.35, -6.90], max: [-5.10, 1.20, 4.40] },
  { name: 'PAD_B', min: [-13.40, -0.35, -1.52], max: [-5.10, 1.50, 4.40] },
  { name: 'SCRAP', min: [-12.40, 1.00, -6.80], max: [-5.20, 6.40, 1.10] },
];
const V3H_HIDE = ['Rig', 'Drill_Pocket', 'Dust', 'Conveyor', 'Chute', 'Chute_Glow', 'Chute_Exit', 'Silo', 'Silo_BinFill', 'Deposit_01', 'Deposit_02', 'Rich_Pop', 'Tier_03', 'Tier_05', 'Tier_08', 'Tier_12', 'Tier_20'];
for (let i = 0; i <= 10; i++) V3H_HIDE.push('OrePath_Bin_' + String(i).padStart(2, '0'));
for (let i = 0; i <= 6; i++) V3H_HIDE.push('OrePath_Silo_' + String(i).padStart(2, '0'));
const V3H_LED = 0xffb060;
const V3H = { mounted: false, root: null, ledMat: null, leds: [], halo: null, ore: [], oreT: 0, clearance: null, suppress: null, truckBox: null, beds: null, landBed: null, a0: null, a1: null, spout: null, mouth: null, side: null, supports: null };
let drillGltf = null, drillDone = false, drillFailed = false;
const _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _vc = new THREE.Vector3(), _vp = new THREE.Vector3(), _vq = new THREE.Quaternion(), _vs = new THREE.Vector3(1, 1, 1), _vm = new THREE.Matrix4(), _ve = new THREE.Euler(), _vy = new THREE.Vector3(0, 1, 0);
function v3hHash(i) { let s = (i + 1) * 374761393; s = Math.imul(s ^ (s >>> 13), 1274126177); return ((s ^ (s >>> 16)) >>> 0) / 4294967296; }
function v3hMineGuarded() {
  return typeof MINE_GLB === 'string' && MINE_GLB.indexOf('mine_revamp_c9a9394e.glb') !== -1 && MINE_GLB.indexOf(V3H_MINE_MD5.slice(0, 8)) !== -1;
}
function v3hInBox(x, y, z, b) { return x >= b.min[0] && x <= b.max[0] && y >= b.min[1] && y <= b.max[1] && z >= b.min[2] && z <= b.max[2]; }
function v3hBaseMeshes(root, prefix) {
  const out = [];
  root.traverse(o => { if (o.isMesh && o.parent && (o.parent.name === prefix || o.parent.name.startsWith(prefix))) out.push(o); });
  return out;
}
// Drop decoded triangles whose Mine-local (glTF) centroid sits in any suppress AABB. Returns remaining tris.
function v3hFilterMesh(mesh, mineRoot) {
  const geo = mesh.geometry, pos = geo.getAttribute('position'), idx = geo.getIndex();
  if (!pos || !idx) return { before: 0, keep: 0 };
  const before = idx.count / 3;
  const toLocal = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(mineRoot.matrixWorld).invert(), mesh.matrixWorld);
  const kept = [];
  for (let t = 0; t < idx.count; t += 3) {
    const i0 = idx.getX(t), i1 = idx.getX(t + 1), i2 = idx.getX(t + 2);
    _va.fromBufferAttribute(pos, i0).applyMatrix4(toLocal);
    _vb.fromBufferAttribute(pos, i1).applyMatrix4(toLocal);
    _vc.fromBufferAttribute(pos, i2).applyMatrix4(toLocal);
    const cx = (_va.x + _vb.x + _vc.x) / 3, cy = (_va.y + _vb.y + _vc.y) / 3, cz = (_va.z + _vb.z + _vc.z) / 3;
    let drop = false;
    for (let i = 0; i < V3H_AABBS.length; i++) if (v3hInBox(cx, cy, cz, V3H_AABBS[i])) { drop = true; break; }
    if (!drop) kept.push(i0, i1, i2);
  }
  geo.setIndex(kept);
  if (geo.index) geo.index.needsUpdate = true;
  if (geo.groups && geo.groups.length === 1) geo.groups[0].count = kept.length; else geo.clearGroups();
  if (kept.length) { geo.computeBoundingBox(); geo.computeBoundingSphere(); } else mesh.visible = false;
  return { before, keep: kept.length / 3 };
}
function v3hSuppressMerged(mineRoot) {
  const report = { ran: false, md5: V3H_MINE_MD5, paint: null, glow: null, ok: false, why: '' };
  if (!v3hMineGuarded()) { report.why = 'url is not mine_revamp_c9a9394e'; console.error('[v3h] suppress skipped', report); return report; }
  mineRoot.updateMatrixWorld(true);
  const paintMs = v3hBaseMeshes(mineRoot, 'Base_Paint'), glowMs = v3hBaseMeshes(mineRoot, 'Base_GlowCyan');
  const sum = (ms) => ms.reduce((n, m) => n + ((m.geometry.index ? m.geometry.index.count : 0) / 3), 0);
  const paintN = sum(paintMs), glowN = sum(glowMs);
  if (paintN !== 8305 || glowN !== 1874) {
    report.why = 'decoded counts ' + paintN + '/' + glowN + ' are not 8305/1874';
    console.error('[v3h] suppress skipped (source hash/counts)', report);
    console.assert(false, '[v3h] suppress source guard', report);
    return report;
  }
  report.ran = true;
  report.paint = paintMs.map(m => v3hFilterMesh(m, mineRoot));
  report.glow = glowMs.map(m => v3hFilterMesh(m, mineRoot));
  const paintKeep = report.paint.reduce((n, r) => n + r.keep, 0), glowKeep = report.glow.reduce((n, r) => n + r.keep, 0);
  const paintDrop = 8305 - paintKeep, glowDrop = 1874 - glowKeep;
  report.paintKeep = paintKeep; report.glowKeep = glowKeep; report.paintDrop = paintDrop; report.glowDrop = glowDrop;
  report.ok = paintDrop === 7990 && paintKeep === 315 && glowDrop === 1874 && glowKeep === 0;
  if (glowKeep === 0) { const g = mineRoot.getObjectByName('Base_GlowCyan'); if (g) g.visible = false; }
  console[report.ok ? 'info' : 'error']('[v3h] merged-face suppress', { md5: V3H_MINE_MD5, paintDrop, paintKeep, glowDrop, glowKeep, ok: report.ok });
  console.assert(report.ok, '[v3h] suppress counts, expected paint drop 7990 keep 315, glow drop 1874 keep 0', report);
  return report;
}
function v3hHideNamed(root) {
  // DEV 18:48 cleanup: Tier_*/old Rig/Conveyor/Silo/Chute/OrePath leftovers leave the scene for good (not merely visible=false).
  const names = new Set(V3H_HIDE), gone = [];
  const nodes = [];
  root.traverse(o => { if (o.name && names.has(o.name)) nodes.push(o); });
  for (const o of nodes) { if (!o.parent) continue; gone.push(o.name); o.parent.remove(o); }
  for (let i = tiers.length - 1; i >= 0; i--) if (names.has(tiers[i].g.name)) tiers.splice(i, 1);
  return gone;
}
function v3hRetireMineRev() {
  MR.buf = false; MR.on = false; MR.glow = null; MR.fill = null; MR.dustAt = null;
  if (MR.ore) { scene.remove(MR.ore); MR.ore.geometry.dispose(); MR.ore = null; }
  if (MR.dust) { scene.remove(MR.dust); MR.dust.geometry.dispose(); MR.dust = null; }
}
function v3hTag(mesh) {
  for (let p = mesh; p; p = p.parent) {
    if (p.name === 'Conveyor_Gallery') return 'chute';
    if (p.name === 'Operator' || p.name === 'Operator_Mesh') return 'op';
    if (p.name === 'Cab_Glass' || /^Cab_Glass_/.test(p.name)) return 'glass';
    if (/^LED_/.test(p.name)) return 'led';
    if (/^Ore_Variant/.test(p.name)) return 'ore';
  }
  return 'drill';
}
function v3hExtract(mesh, start, count, root) {
  const g = mesh.geometry, idx = g.index, pa = g.attributes.position, na = g.attributes.normal;
  const map = new Map(), pos = [], nrm = [], indices = [];
  for (let i = start; i < start + count; i++) {
    const vi = idx.getX(i); let ni = map.get(vi);
    if (ni == null) {
      ni = map.size; map.set(vi, ni);
      pos.push(pa.getX(vi), pa.getY(vi), pa.getZ(vi));
      if (na) nrm.push(na.getX(vi), na.getY(vi), na.getZ(vi));
    }
    indices.push(ni);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (nrm.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  geo.setIndex(indices);
  geo.applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld));
  return geo;
}
function v3hPrepLook(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    const mats = [].concat(o.material);
    const glass = mats.some(m => m && m.name === 'M_CabGlass');
    const led = mats.some(m => m && m.name === 'M_MastLED');
    const contact = mats.some(m => m && m.name === 'M_ContactShadow');
    o.castShadow = !(glass || led || contact);
    o.receiveShadow = !contact && !led;
    for (const m of mats) {
      if (!m) continue;
      if (m.name === 'M_CabGlass') {
        m.transparent = true; m.opacity = 0.34; m.roughness = 0.06; m.metalness = 0.04; m.color.set(0xd7eef6);
        m.depthWrite = false; m.side = THREE.DoubleSide; m.envMapIntensity = 0.4;
      } else if (m.name === 'M_MastLED') {
        m.color.set(0x2a160e); m.emissive.setHex(0x000000); m.emissiveIntensity = 0; m.toneMapped = false;
        V3H.ledMat = m;
      } else if (m.name === 'SHM_Paint.002') { m.emissive.setHex(0xffb080); m.emissiveIntensity = 0.28; }
      else if (m.name === 'M_ContactShadow') { m.depthWrite = false; }
    }
    if (glass) o.renderOrder = 3;
  });
}
function v3hPack(mesh, mat, root, into) {
  const g = mesh.geometry; if (!g || !g.index || !g.attributes.position) return;
  const groups = g.groups && g.groups.length ? g.groups : [{ start: 0, count: g.index.count, materialIndex: 0 }];
  const mats = [].concat(mesh.material);
  const xform = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld);
  const pa = g.attributes.position, na = g.attributes.normal, idx = g.index;
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const gr of groups) {
    const gm = mats[gr.materialIndex] || mats[0]; if (!gm || gm !== mat && gm.name !== mat.name) continue;
    for (let i = gr.start; i < gr.start + gr.count; i++) {
      const vi = idx.getX(i);
      v.fromBufferAttribute(pa, vi).applyMatrix4(xform); into.pos.push(v.x, v.y, v.z);
      if (na) { n.fromBufferAttribute(na, vi).transformDirection(xform); into.nrm.push(n.x, n.y, n.z); }
      else into.nrm.push(0, 1, 0);
      into.col.push(gm.color.r, gm.color.g, gm.color.b);
      const em = gm.emissive || _va; into.em.push(em.r || 0, em.g || 0, em.b || 0);
      into.sh.push(gm.roughness != null ? gm.roughness : 1, gm.metalness != null ? gm.metalness : 0, gm.emissiveIntensity != null ? gm.emissiveIntensity : 1);
    }
  }
}
function v3hShadeMat(transparent) {
  // Paint pack: albedo/emissive/rough/metal live in vertex attrs. Emissive MUST stay black on the
  // material itself — a white carrier used to blow the whole drill to flat white whenever the
  // custom overwrite missed (glow/hl clones, shader cache, SwiftShader), because MeshStandard
  // initializes totalEmissiveRadiance from the emissive uniform before emissivemap_fragment.
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, color: 0xffffff, emissive: 0x000000, emissiveIntensity: 1, transparent: !!transparent, opacity: transparent ? 0.42 : 1, depthWrite: !transparent });
  mat.userData.v3hShade = 1;
  mat.customProgramCacheKey = () => 'v3h-shade2';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\nattribute vec3 emColor;\nattribute vec3 shade;\nvarying vec3 vEm;\nvarying vec3 vShade;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvEm = emColor;\nvShade = shade;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <color_pars_fragment>', '#include <color_pars_fragment>\nvarying vec3 vEm;\nvarying vec3 vShade;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = vShade.r;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = vShade.g;')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vEm * vShade.b;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vEm * vShade.b;');
  };
  return mat;
}
function v3hMeshFrom(into, mat, name, tap, cast) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(into.pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(into.nrm, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(into.col, 3));
  if (geo.attributes.color) geo.attributes.color.colorSpace = THREE.LinearSRGBColorSpace;
  geo.setAttribute('emColor', new THREE.Float32BufferAttribute(into.em, 3));
  geo.setAttribute('shade', new THREE.Float32BufferAttribute(into.sh, 3));
  geo.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name; mesh.userData.v3hTap = tap; mesh.castShadow = !!cast; mesh.receiveShadow = true;
  return mesh;
}
function v3hMergeStatic(root) {
  const keepName = new Set(['M_CabGlass', 'M_MastLED', 'M_OreRock', 'M_OreGlint', 'SHM_Paint.002', 'SHM_GlowCyan.001', 'M_ContactShadow', 'M_OcTruss']);
  // DEV 18:48 cleanup: M_OcChute2 / M_OcHood2 are the old dark funnel (own meshes after decode, and/or groups on Conveyor_Gallery). Drop them entirely — never pack into V3H_Static. M_OcChute (feed lip) stays.
  const chuteName = new Set(['M_OcChute2', 'M_OcHood2']);
  const chuteDrop = {};
  const buckets = new Map();
  const meshes = [];
  root.traverse(o => { if (o.isMesh) meshes.push(o); });
  const blank = () => ({ pos: [], nrm: [], col: [], em: [], sh: [], meshes: [] });
  const big = blank();
  for (const mesh of meshes) {
    const tag = v3hTag(mesh);
    if (tag === 'ore' || tag === 'op' || !mesh.geometry) continue;
    const only = [].concat(mesh.material).filter(Boolean);
    if (only.length && only.every(m => chuteName.has(m.name))) {
      const n = (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3;
      chuteDrop[only[0].name] = (chuteDrop[only[0].name] || 0) + n;
      if (mesh.parent) mesh.parent.remove(mesh);
      continue;
    }
    for (const mat of only) {
      if (chuteName.has(mat.name)) {
        const g = mesh.geometry, groups = g.groups && g.groups.length ? g.groups : [{ start: 0, count: g.index ? g.index.count : 0, materialIndex: 0 }];
        const mats = only;
        let n = 0;
        for (const gr of groups) { const gm = mats[gr.materialIndex] || mats[0]; if (gm && gm.name === mat.name) n += gr.count / 3; }
        chuteDrop[mat.name] = (chuteDrop[mat.name] || 0) + n;
        continue;
      }
      if (keepName.has(mat.name)) {
        const key = mat.name;
        let b = buckets.get(key); if (!b) { b = blank(); b.mat = mat; buckets.set(key, b); }
        v3hPack(mesh, mat, root, b); if (!b.meshes.includes(mesh)) b.meshes.push(mesh);
      } else {
        v3hPack(mesh, mat, root, big); if (!big.meshes.includes(mesh)) big.meshes.push(mesh);
      }
    }
  }
  const consumed = new Set();
  if (big.pos.length) {
    root.add(v3hMeshFrom(big, v3hShadeMat(false), 'V3H_Static', 'drill', true));
    for (const m of big.meshes) consumed.add(m);
  }
  for (const [name, b] of buckets) {
    if (!b.pos.length) continue;
    const glass = name === 'M_CabGlass', led = name === 'M_MastLED', contact = name === 'M_ContactShadow';
    let mat = b.mat;
    if (glass) { mat = b.mat.clone(); mat.transparent = true; mat.opacity = 0.34; mat.roughness = 0.06; mat.metalness = 0.04; mat.color.set(0xd7eef6); mat.depthWrite = false; mat.side = THREE.DoubleSide; }
    const mesh = v3hMeshFrom(b, glass || led || contact ? mat : v3hShadeMat(contact), 'V3H_' + name, glass ? 'drill' : (led ? '' : 'drill'), false);
    if (glass) { mesh.material = mat; mesh.renderOrder = 3; mesh.castShadow = false; }
    if (led) { mesh.castShadow = false; mesh.receiveShadow = false; V3H.ledMat = mat; }
    if (name === 'M_OcTruss') V3H.truss = mesh;
    if (contact) { mesh.castShadow = false; mesh.material = b.mat; mesh.material.depthWrite = false; mesh.userData.v3hTap = ''; }
    // glass/led/contact were packed with their own materials' vertex colors too; use the original material for those so transparency stays
    if (glass || led || contact) {
      mesh.geometry.deleteAttribute('color'); mesh.geometry.deleteAttribute('emColor'); mesh.geometry.deleteAttribute('shade');
      mesh.material = mat;
    }
    root.add(mesh);
    for (const m of b.meshes) consumed.add(m);
  }
  for (const m of consumed) if (m.parent) m.parent.remove(m);
  if (Object.keys(chuteDrop).length) console.info('[v3h] chute stripped', chuteDrop);
  root.traverse(o => { if (o.isMesh && (o.name === 'Operator_Mesh' || (o.parent && o.parent.name === 'Operator_Mesh'))) { o.castShadow = false; } });
}
function v3hChunkGeo(node, root) {
  let mesh = null; node.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) return null;
  // The variant position buffer is interleaved (xyz + a pad). Cloning it and running applyMatrix4
  // collapses every vertex to the origin, so copy with getX/getY/getZ first.
  const srcP = mesh.geometry.attributes.position, srcN = mesh.geometry.attributes.normal;
  const pos = new Float32Array(srcP.count * 3), nrm = new Float32Array(srcP.count * 3);
  for (let i = 0; i < srcP.count; i++) {
    pos[i * 3] = srcP.getX(i); pos[i * 3 + 1] = srcP.getY(i); pos[i * 3 + 2] = srcP.getZ(i);
    if (srcN) { nrm[i * 3] = srcN.getX(i); nrm[i * 3 + 1] = srcN.getY(i); nrm[i * 3 + 2] = srcN.getZ(i); }
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (srcN) g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  if (mesh.geometry.index) g.setIndex(Array.from(mesh.geometry.index.array));
  g.applyMatrix4(new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(mesh.matrixWorld));
  if (g.index) { const flat = g.toNonIndexed(); g.dispose(); g = flat; }
  g.computeBoundingBox();
  const c = g.boundingBox.getCenter(new THREE.Vector3());
  g.translate(-c.x, -c.y, -c.z);
  v3hFaceNormals(g);
  g.computeBoundingSphere();
  return { geo: g, mat: mesh.material };
}
function v3hHaloTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 1, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,196,120,0.95)'); grd.addColorStop(0.28, 'rgba(255,176,96,0.55)'); grd.addColorStop(1, 'rgba(255,140,40,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function v3hHeapPoints() {
  // Truck_Bed bone is the rear of the bed. +X toward the cab, +Y up, +Z lateral.
  // Funnel_Spout sits about (2.8, 1.5) in that frame; the floor is near y=0.30 and the side rails top out near y=1.7.
  const cx = 2.45, cz = 0.08, floor = 0.36, peak = 1.42, hx = 2.15, hz = 0.86;
  const pts = [];
  let n = 0;
  for (let x = cx - hx; x <= cx + 0.32; x += 0.15) {
    for (let z = cz - hz; z <= cz + hz; z += 0.15) {
      const rx = (x - cx) / hx, rz = (z - cz) / hz, r = Math.hypot(rx, rz);
      if (r > 1) continue;
      const h = peak * Math.max(0.08, 1 - r * r);
      const jx = (v3hHash(n + 1) - 0.5) * 0.05, jz = (v3hHash(n + 2) - 0.5) * 0.05;
      for (let y = 0; y < h - 0.02; y += 0.125) {
        const ny = y / peak;
        const p = new THREE.Vector3(x + jx, floor + y + (v3hHash(n + 4) - 0.5) * 0.03, z + jz);
        // Footprint grows ahead of height, so 25% is a mound under the spout and 75% already covers the floor.
        p.reveal = Math.max(r * 0.68, ny);
        pts.push(p);
        n++;
      }
    }
  }
  pts.sort((a, b) => a.reveal - b.reveal || a.y - b.y);
  return pts;
}
function v3hBuildOre(root) {
  const heap = v3hHeapPoints();
  const mix = ['S', 'M', 'S', 'L', 'S', 'M', 'S', 'S', 'M', 'S', 'L', 'S', 'M', 'S', 'G', 'S'];
  const assign = { S: [], M: [], L: [], G: [] };
  heap.forEach((p, i) => assign[mix[i % mix.length]].push(p));
  const spec = [
    { id: 'S', node: 'Ore_Variant_S', belt: 6, pour: 0, bed: assign.S.length, lift: 0.02 },
    { id: 'M', node: 'Ore_Variant_M', belt: 6, pour: 0, bed: assign.M.length, lift: 0.05 },
    { id: 'L', node: 'Ore_Variant_L', belt: 4, pour: 7, bed: assign.L.length, lift: 0.08 },
    { id: 'G', node: 'Ore_Variant_Glint', belt: 1, pour: 0, bed: assign.G.length, lift: 0.03 },
  ];
  let qi = 0;
  const quat = () => { const q = new THREE.Quaternion().setFromEuler(_ve.set(v3hHash(qi) * 6.28, v3hHash(qi + 50) * 6.28, v3hHash(qi + 80) * 6.28)); qi++; return q.clone(); };
  for (const s of spec) {
    const src = root.getObjectByName(s.node); if (!src) continue;
    const built = v3hChunkGeo(src, root); if (!built) continue;
    src.visible = false;
    const mat = built.mat.clone(); mat.side = THREE.FrontSide; mat.flatShading = true;
    // Moon-sand gray, matched to the ground. Roughness, metalness and the chunk mesh stay as they are.
    mat.color.setHex(s.id === 'G' ? 0x9c9890 : 0x8a8780);
    const count = s.belt + s.pour + s.bed * 2;
    const im = new THREE.InstancedMesh(built.geo, mat, count);
    im.name = 'V3H_Ore_' + s.id; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = false;
    const slots = [];
    for (let i = 0; i < s.belt; i++) slots.push({ kind: 'belt', u0: i / s.belt, q: quat(), j: v3hHash(qi + i) * 2 - 1, sc: 0.94 + v3hHash(qi + 17 + i) * 0.1 });
    // L is 21 cm in the GLB, about 6 px at the default Mine camera. The falling stream is that
    // variant at 2.15x, spaced so the rocks stay separate. The bed heap stays at 1.
    for (let i = 0; i < s.pour; i++) slots.push({ kind: 'pour', u0: (i + 0.5) / s.pour, q: quat(), j: ((i % 3) - 1) * 0.16, k: (v3hHash(qi + 90 + i) - 0.5) * 0.08, sc: 2.15 * (0.94 + v3hHash(qi + 19 + i) * 0.1) });
    for (let t = 0; t < 2; t++) for (let i = 0; i < s.bed; i++) slots.push({ kind: 'bed', truck: t, off: assign[s.id][i], lift: s.lift, q: quat() });
    for (let i = 0; i < count; i++) im.setMatrixAt(i, ZERO);
    scene.add(im);
    V3H.ore.push({ im, slots, belt: s.belt, pour: s.pour, bed: s.bed });
  }
}
function v3hBuildLamps(root) {
  const names = ['LED_Mid_A', 'LED_Mid_B', 'LED_Crown'];
  V3H.leds = names.map(n => { const o = root.getObjectByName(n); const c = new THREE.Vector3(); if (o) new THREE.Box3().setFromObject(o).getCenter(c); return { name: n, p: c, s: n === 'LED_Crown' ? 1.35 : 1.15 }; });
  const halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: v3hHaloTex(), color: V3H_LED, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 3);
  halo.name = 'V3H_LampHalo'; halo.frustumCulled = false; halo.renderOrder = 4;
  for (let i = 0; i < 3; i++) halo.setMatrixAt(i, ZERO);
  scene.add(halo); V3H.halo = halo;
}
function v3hBindBeds() {
  if (V3H.beds || !truckRoot || !V3H.a0) return;
  const bed = truckRoot.getObjectByName('Truck_Bed'); if (!bed || !truck) return;
  truck.updateMatrixWorld(true);
  const bedInTruck = new THREE.Matrix4().multiplyMatrices(new THREE.Matrix4().copy(truck.matrixWorld).invert(), bed.matrixWorld);
  const yaw = R.yMine || 0;
  const park = new THREE.Vector3(MX + MK.Path_Load.x, 0, MK.Path_Load.z);
  const target = V3H.bedWorld.clone().sub(park).applyQuaternion(new THREE.Quaternion().setFromAxisAngle(_vy, -yaw));
  V3H.landTruck = target.clone();
  const invBed = bedInTruck.clone().invert();
  V3H.landBed = target.clone().applyMatrix4(invBed);
  V3H.bedInv = invBed;
  V3H.beds = [bed];
  const b2 = truck2Root && truck2Root.getObjectByName('Truck_Bed');
  V3H.beds.push(b2 || null);
}
function v3hMount(gltf) {
  V3H.mounted = true;
  V3H.suppress = v3hSuppressMerged(mine);
  const gone = v3hHideNamed(mine);
  v3hRetireMineRev();
  const root = gltf.scene; root.name = 'Drill_v3h'; root.position.set(MX, 0, 0);
  scene.add(root); root.updateMatrixWorld(true); V3H.root = root;
  v3hPrepLook(root);
  V3H.a0 = root.getObjectByName('Belt_Start').getWorldPosition(new THREE.Vector3());
  V3H.a1 = root.getObjectByName('Belt_End').getWorldPosition(new THREE.Vector3());
  V3H.spout = root.getObjectByName('Funnel_Spout').getWorldPosition(new THREE.Vector3());
  V3H.bedWorld = root.getObjectByName('Ore_Bed_Target').getWorldPosition(new THREE.Vector3());
  V3H.mouth = new THREE.Vector3().lerpVectors(V3H.a1, V3H.spout, 0.2);
  V3H.mouth.y = V3H.spout.y + 1.05;
  V3H.side = new THREE.Vector3(-(V3H.a1.z - V3H.a0.z), 0, V3H.a1.x - V3H.a0.x).normalize();
  v3hBuildLamps(root);
  v3hBuildOre(root);
  V3H.supports = v3hCollectSupports(root);   // before merge removes the gallery meshes
  v3hMergeStatic(root);
  rig = root.getObjectByName('Drill_Rig') || rig;
  v3hBindBeds();
  const info = { glb: DRILL_V3H_GLB, md5: 'a611a50d9a254d9a6e97f423d38d6289', hide: gone, suppress: V3H.suppress, supports: V3H.supports.length, oreDraws: V3H.ore.length };
  window.__ps3d.v3h = info;
  v3hCaptureTruck(); v3hClearanceMaybe();
  console.info('[v3h] mounted', info);
}
function loadDrillV3h() {
  loader.load(DRILL_V3H_GLB, (gltf) => { drillGltf = gltf; v3hTryMount(); }, undefined, (e) => {
    console.error('[v3h] drill GLB failed', e); drillFailed = true; drillDone = true; maybeReady();
  });
}
function v3hTryMount() {
  if (V3H.mounted || drillFailed || !mine || !drillGltf) return;
  try { v3hMount(drillGltf); } catch (e) { console.error('[v3h] mount failed', e); }
  drillDone = true; maybeReady();
}
function v3hDrillTap() {
  if (!V3H.root) return nodesOf(mine, ['Rig']);
  const ms = []; V3H.root.traverse(o => { if (o.isMesh && o.userData.v3hTap === 'drill' && o.visible) ms.push(o); });
  const rigN = V3H.root.getObjectByName('Drill_Rig'); if (rigN) ms.push(rigN);
  return ms.length ? ms : nodesOf(mine, ['Rig']);
}
function v3hChuteTap() {
  if (!V3H.root) return nodesOf(mine, ['Conveyor', 'Silo']);
  const ms = []; V3H.root.traverse(o => { if (o.isMesh && o.userData.v3hTap === 'chute' && o.visible) ms.push(o); });
  const g = V3H.root.getObjectByName('Conveyor_Gallery'); if (g) ms.push(g);
  return ms.length ? ms : nodesOf(mine, ['Conveyor', 'Silo']);
}
function v3hDeinterleave(attr) {
  if (!attr || !attr.isInterleavedBufferAttribute) return attr;
  const arr = new Float32Array(attr.count * attr.itemSize);
  for (let i = 0; i < attr.count; i++) for (let k = 0; k < attr.itemSize; k++) arr[i * attr.itemSize + k] = attr.getComponent(i, k);
  return new THREE.BufferAttribute(arr, attr.itemSize);
}
function v3hLumpAt(mesh, i, morph, v) {
  let x = mesh.geometry.attributes.position.getX(i), y = mesh.geometry.attributes.position.getY(i), z = mesh.geometry.attributes.position.getZ(i);
  if (y < -100) return null;
  if (morph) { x -= morph.getX(i); y -= morph.getY(i); z -= morph.getZ(i); }
  v.set(x, y, z);
  mesh.applyBoneTransform(i, v); v.applyMatrix4(mesh.matrixWorld);
  return v;
}
function v3hFlattenSpout() {
  // The smooth gray lump is SHM_Paint at the back of the bed. A wide box also catches the bed walls, so only the cluster under the spout is eligible, and only once that cluster is a few hundred verts (the parked pose).
  // Cleanup: allow one sink whenever the truck is near the chute (fill or just-loaded park); skip once V3H.spoutFlat is set.
  if (!truck || V3H.spoutFlat) return;
  if (Math.abs(truck.position.x - (MX + 11)) > 1.5) return;
  const meshes = [];
  truck.traverse(o => {
    if (!o.isMesh || !o.material || o.material.name !== 'SHM_Paint' || !o.geometry || o.geometry.attributes.position.count < 1000) return;
    const pos = o.geometry.attributes.position;
    let sunk = 0;
    for (let i = 0; i < pos.count && sunk < 8; i += 29) if (pos.getY(i) < -100) sunk++;
    if (o.geometry.userData.v3hLump && sunk) return;
    delete o.geometry.userData.v3hLump;
    meshes.push(o);
  });
  const v = new THREE.Vector3();
  const tx = truck.position.x, tz = truck.position.z;
  // The smooth cluster sits mid-bed under the spout (about 1.5 m behind the truck origin). Corner posts are farther out in z.
  const inLump = (p) => p.y > 3.15 && p.y < 5.8 && p.x < tx - 0.7 && p.x > tx - 2.6 && p.z > tz - 0.9 && p.z < tz + 0.9;
  for (const mesh of meshes) {
    if (typeof mesh.applyBoneTransform !== 'function') continue;
    mesh.updateWorldMatrix(true, false); if (mesh.skeleton) mesh.skeleton.update();
    let p = mesh.geometry.attributes.position;
    let morph = mesh.geometry.morphAttributes.position && mesh.geometry.morphAttributes.position[0];
    if (p.isInterleavedBufferAttribute) {
      p = v3hDeinterleave(p); mesh.geometry.setAttribute('position', p);
      if (morph) { morph = v3hDeinterleave(morph); mesh.geometry.morphAttributes.position[0] = morph; }
    }
    const ids = [];
    for (let i = 0; i < p.count; i++) { const w = v3hLumpAt(mesh, i, morph, v); if (w && inLump(w)) ids.push(i); }
    if (ids.length < 40 || ids.length > 900) continue;
    for (const i of ids) p.setY(i, p.getY(i) - 8000);
    p.needsUpdate = true;
    if (p.data) p.data.needsUpdate = true;
    mesh.geometry.userData.v3hLump = ids.length;
    V3H.spoutFlat = ids.length;
    console.info('[v3h] spout lump verts', ids.length);
  }
}
function v3hFlatHeap() {
  if (!V3H.mounted) return;
  // Rest pose is a smooth rounded heap. fill at -1 pulls that heap out; the chunks are the load.
  for (const list of [fillMeshes, fillMeshes2]) for (const [m, j] of list) if (m.morphTargetInfluences) m.morphTargetInfluences[j] = -1;
  v3hFlattenSpout();
}
function v3hLampOn(drilling) {
  if (window.__ps3d && window.__ps3d.lampForce != null) return !!window.__ps3d.lampForce;
  return !!(drilling && (performance.now() % 1000) < 500);
}
function updDrillV3h(dt) {
  if (!V3H.mounted) return;
  const drilling = digOn === true;
  const on = v3hLampOn(drilling);
  if (V3H.ledMat) { V3H.ledMat.emissive.setHex(on ? V3H_LED : 0x000000); V3H.ledMat.emissiveIntensity = on ? 3.6 : 0; }
  if (V3H.halo) {
    if (on) camera.getWorldDirection(_vp);
    for (let i = 0; i < V3H.leds.length; i++) {
      if (!on) { V3H.halo.setMatrixAt(i, ZERO); continue; }
      const L = V3H.leds[i];
      _va.copy(L.p).addScaledVector(_vp, -0.18);
      _vq.copy(camera.quaternion); _vs.setScalar(L.s);
      V3H.halo.setMatrixAt(i, _vm.compose(_va, _vq, _vs));
    }
    V3H.halo.instanceMatrix.needsUpdate = true;
  }
  if (drilling) V3H.oreT += dt;
  v3hBindBeds();
  v3hUpdOre(drilling);
}
const _bedOff = new THREE.Vector3(2.42, 0.5, 0.08);
const _bedTmp = new THREE.Vector3();
const _pp = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
function v3hFallAt(u, land, out) {
  // Off the belt lip (Belt_End) and down into the pile. The chute is gone, so the stream does not hang in the air above it.
  _pp[0].copy(V3H.a1); _pp[0].y -= 0.08;
  _pp[1].copy(V3H.a1); _pp[1].x += 0.4; _pp[1].y -= 1.15;
  _pp[2].copy(land); _pp[2].y += 0.12;
  const lens = [0, _pp[1].distanceTo(_pp[0]), 0];
  lens[2] = lens[1] + _pp[2].distanceTo(_pp[1]);
  let d = Math.max(0, Math.min(1, u)) * lens[2];
  if (d <= lens[1]) return out.lerpVectors(_pp[0], _pp[1], lens[1] > 1e-4 ? d / lens[1] : 0);
  return out.lerpVectors(_pp[1], _pp[2], (lens[2] - lens[1]) > 1e-4 ? (d - lens[1]) / (lens[2] - lens[1]) : 1);
}
function v3hPourAt(u, land, out) {
  _pp[0].copy(V3H.a1); _pp[1].copy(V3H.mouth); _pp[2].copy(V3H.spout); _pp[3].copy(land);
  const lens = [0, 0, 0, 0];
  for (let i = 1; i < 4; i++) lens[i] = lens[i - 1] + _pp[i].distanceTo(_pp[i - 1]);
  let d = Math.max(0, Math.min(1, u)) * lens[3];
  for (let i = 0; i < 3; i++) {
    const seg = lens[i + 1] - lens[i];
    if (d <= seg || i === 2) return out.lerpVectors(_pp[i], _pp[i + 1], seg > 1e-5 ? Math.min(1, d / seg) : 0);
    d -= seg;
  }
  return out.copy(land);
}
function v3hMineReturn(from, ap) {
  // The served return is a r=4.5 U-turn centred at local (12.5, 4.5) through Path_Ret_03 (8, 4.5).
  // That bulge puts the HT-04 box through the gallery truss near local (4.8, 4.2). The replacement stays
  // east of local x=13, then finishes at Path_Load_Approach heading +X so the 1.5 m reverse onto Path_Load is unchanged.
  const turn = [[18, 0], [17.6, 1.4], [17.0, 3.0], [16.4, 4.6], [15.8, 6.2], [14.8, 7.6], [13.4, 8.6], [12.2, 9.0], [11.6, 9.0], [12.5, 9]];
  const pts = [...line(from, [MX + 18, 0], 2)];
  for (let i = 1; i < turn.length; i++) pts.push([MX + turn[i][0], turn[i][1]]);
  pts[pts.length - 1] = ap;
  return pts;
}
function v3hOnBed(ti, local, out) {
  const bed = V3H.beds && V3H.beds[ti], tr = (RIG[ti] && RIG[ti].truck) || truck;
  if (!bed || !tr) return out.copy(V3H.spout || _vp);
  bed.updateWorldMatrix(true, false); bed.getWorldPosition(out);
  _vq.setFromAxisAngle(_vy, tr.rotation.y); _vb.copy(local).applyQuaternion(_vq); return out.add(_vb);
}
function v3hUpdOre(drilling) {
  if (!V3H.ore.length) return;
  const beltDur = 3.2, pourDur = 0.85;
  const tc = Math.max(0, RIG.indexOf(TC));   // gc2 ore-chute: pour into the truck under the chute (TC), as each rig's chute_pour did before v3h; was hard-wired to Truck 1
  const fill0 = (RIG[tc] && RIG[tc].ts && RIG[tc].ts.fill) || 0;
  _bedOff.set(2.45, 0.42 + 1.2 * Math.min(1, Math.max(0, fill0)), 0.08);
  const land = V3H.beds && V3H.beds[tc] ? v3hOnBed(tc, _bedOff, _vc) : V3H.spout;
  for (const pack of V3H.ore) {
    const slots = pack.slots;
    let b0 = 0, b1 = 0;
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i];
      let draw = false;
      if (s.kind === 'belt' && drilling) {
        const u = (s.u0 + V3H.oreT / beltDur) % 1;
        _vp.lerpVectors(V3H.a0, V3H.a1, u).addScaledVector(V3H.side, s.j * 0.09); _vp.y += 0.045;
        _vq.copy(s.q); _vs.setScalar(s.sc || 1); draw = true;
      } else if (s.kind === 'pour' && drilling) {
        const u = (s.u0 + V3H.oreT / pourDur) % 1;
        v3hFallAt(u, land, _vp); _vp.x += s.j; _vp.z += s.k;
        _vq.copy(s.q); _vs.setScalar(s.sc || 1); draw = true;
      } else if (s.kind === 'bed') {
        const ti = s.truck, G = RIG[ti];
        const alive = G && G.truck && G.ts && G.ts.ph !== 'off' && (ti === 0 || (truck2Root && truck2Root.visible));
        const nShow = alive ? Math.round(Math.max(0, Math.min(1, G.ts.fill || 0)) * pack.bed) : 0;
        const ord = ti === 0 ? b0++ : b1++;
        if (alive && ord < nShow && V3H.beds && V3H.beds[ti]) {
          _bedTmp.copy(s.off); _bedTmp.y += s.lift || 0; v3hOnBed(ti, _bedTmp, _vp);
          _vq.copy(s.q); _vs.setScalar(s.sc || 1); draw = true;
        }
      }
      pack.im.setMatrixAt(i, draw ? _vm.compose(_vp, _vq, _vs) : ZERO);
    }
    pack.im.instanceMatrix.needsUpdate = true;
  }
}
function v3hCollectSupports(root) {
  const other = [], truss = [], tris = other;
  const gal = root.getObjectByName('Conveyor_Gallery'); if (!gal) return tris;
  gal.updateWorldMatrix(true, true);
  gal.traverse(mesh => {
    if (!mesh.isMesh || !mesh.geometry || !mesh.geometry.index) return;
    const mat = mesh.material && mesh.material.name;
    if (mat !== 'M_OcFoot' && mat !== 'M_OcTruss' && mat !== 'M_DrSteel') return;
    const pos = mesh.geometry.attributes.position, idx = mesh.geometry.index, m = mesh.matrixWorld;
    for (let i = 0; i < idx.count; i += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i)).applyMatrix4(m);
      const b = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i + 1)).applyMatrix4(m);
      const c = new THREE.Vector3().fromBufferAttribute(pos, idx.getX(i + 2)).applyMatrix4(m);
      const minY = Math.min(a.y, b.y, c.y);
      if (mat !== 'M_OcFoot' && minY > 3.05) continue;
      (mat === 'M_OcTruss' ? truss : other).push({ a, b, c, mat, minY });
    }
  });
  V3H.otherSupports = other;
  return other.concat(truss);
}
function v3hCaptureTruck() {
  if (!truck || V3H.truckBox) return;
  truck.updateMatrixWorld(true);
  const wb = new THREE.Box3().setFromObject(truck);
  const inv = new THREE.Matrix4().copy(truck.matrixWorld).invert();
  const lb = new THREE.Box3();
  for (let i = 0; i < 8; i++) lb.expandByPoint(_va.set(i & 1 ? wb.max.x : wb.min.x, i & 2 ? wb.max.y : wb.min.y, i & 4 ? wb.max.z : wb.min.z).applyMatrix4(inv));
  V3H.truckBox = { min: lb.min.clone(), max: lb.max.clone() };
}
function v3hDistPointBox(p, mn, mx) {
  const dx = Math.max(mn.x - p.x, 0, p.x - mx.x), dy = Math.max(mn.y - p.y, 0, p.y - mx.y), dz = Math.max(mn.z - p.z, 0, p.z - mx.z);
  return Math.hypot(dx, dy, dz);
}
function v3hDistSegSeg(p1, q1, p2, q2) {
  const d1x = q1.x - p1.x, d1y = q1.y - p1.y, d1z = q1.z - p1.z, d2x = q2.x - p2.x, d2y = q2.y - p2.y, d2z = q2.z - p2.z;
  const rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz;
  let s, t; const EPS = 1e-8;
  if (a <= EPS && e <= EPS) return Math.hypot(rx, ry, rz);
  if (a <= EPS) { s = 0; t = Math.max(0, Math.min(1, f / e)); }
  else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EPS) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
    else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z, denom = a * e - b * b;
      s = denom > EPS ? Math.max(0, Math.min(1, (b * f - c * e) / denom)) : 0;
      t = (b * s + f) / e;
      if (t < 0) { t = 0; s = Math.max(0, Math.min(1, -c / a)); }
      else if (t > 1) { t = 1; s = Math.max(0, Math.min(1, (b - c) / a)); }
    }
  }
  return Math.hypot(rx + d1x * s - d2x * t, ry + d1y * s - d2y * t, rz + d1z * s - d2z * t);
}
function v3hDistPointTri(p, a, b, c) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z, acx = c.x - a.x, acy = c.y - a.y, acz = c.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z, d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return Math.hypot(apx, apy, apz);
  const bpx = p.x - b.x, bpy = p.y - b.y, bpz = p.z - b.z, d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return Math.hypot(bpx, bpy, bpz);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return Math.hypot(a.x + abx * v - p.x, a.y + aby * v - p.y, a.z + abz * v - p.z); }
  const cpx = p.x - c.x, cpy = p.y - c.y, cpz = p.z - c.z, d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return Math.hypot(cpx, cpy, cpz);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return Math.hypot(a.x + acx * w - p.x, a.y + acy * w - p.y, a.z + acz * w - p.z); }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return Math.hypot(b.x + (c.x - b.x) * w - p.x, b.y + (c.y - b.y) * w - p.y, b.z + (c.z - b.z) * w - p.z); }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return Math.hypot(a.x + abx * v + acx * w - p.x, a.y + aby * v + acy * w - p.y, a.z + abz * v + acz * w - p.z);
}
const V3H_EDGES = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
const _c0 = new THREE.Vector3(), _c1 = new THREE.Vector3(), _ba = new THREE.Vector3(), _bb = new THREE.Vector3(), _tC = new THREE.Vector3();
function v3hCorner(i, mn, mx, out) { return out.set(i & 1 ? mx.x : mn.x, i & 2 ? mx.y : mn.y, i & 4 ? mx.z : mn.z); }
function v3hSegCross2(ax, ay, bx, by, cx, cy, dx, dy) {
  const d1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), d2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const d3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx), d4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}
function v3hSegRect(x0, y0, x1, y1, minx, maxx, miny, maxy) {
  if ((x0 >= minx && x0 <= maxx && y0 >= miny && y0 <= maxy) || (x1 >= minx && x1 <= maxx && y1 >= miny && y1 <= maxy)) return true;
  return v3hSegCross2(x0, y0, x1, y1, minx, miny, maxx, miny) || v3hSegCross2(x0, y0, x1, y1, maxx, miny, maxx, maxy) || v3hSegCross2(x0, y0, x1, y1, maxx, maxy, minx, maxy) || v3hSegCross2(x0, y0, x1, y1, minx, maxy, minx, miny);
}
function v3hDistSegBox(a, b, mn, mx) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  let t0 = 0, t1 = 1, hit = true;
  const clip = (p, d, lo, hi) => {
    if (Math.abs(d) < 1e-12) { if (p < lo || p > hi) hit = false; return; }
    let u0 = (lo - p) / d, u1 = (hi - p) / d; if (u0 > u1) { const s = u0; u0 = u1; u1 = s; }
    if (u0 > t0) t0 = u0; if (u1 < t1) t1 = u1; if (t0 > t1) hit = false;
  };
  clip(a.x, dx, mn.x, mx.x); clip(a.y, dy, mn.y, mx.y); clip(a.z, dz, mn.z, mx.z);
  if (hit) return 0;
  let best = Math.min(v3hDistPointBox(a, mn, mx), v3hDistPointBox(b, mn, mx));
  const faces = [['x', 'y', 'z'], ['y', 'x', 'z'], ['z', 'x', 'y']];
  for (const [n, u, v] of faces) {
    const d = n === 'x' ? dx : n === 'y' ? dy : dz;
    if (Math.abs(d) > 1e-6) continue;
    const pv = a[n];
    for (const face of [mn[n], mx[n]]) {
      const dist = Math.abs(pv - face);
      if (dist >= best) continue;
      if (v3hSegRect(a[u], a[v], b[u], b[v], mn[u], mx[u], mn[v], mx[v])) best = dist;
    }
  }
  for (const e of V3H_EDGES) {
    v3hCorner(e[0], mn, mx, _c0); v3hCorner(e[1], mn, mx, _c1);
    const d = v3hDistSegSeg(a, b, _c0, _c1); if (d < best) best = d;
  }
  return best;
}
function v3hDistTriBox(a, b, c, mn, mx) {
  let d = Math.min(v3hDistSegBox(a, b, mn, mx), v3hDistSegBox(b, c, mn, mx), v3hDistSegBox(c, a, mn, mx));
  if (d === 0) return 0;
  for (let i = 0; i < 8; i++) { const cd = v3hDistPointTri(v3hCorner(i, mn, mx, _c0), a, b, c); if (cd < d) d = cd; if (d === 0) return 0; }
  return d;
}
function v3hMeasureClearance() {
  const box = V3H.truckBox, tris = V3H.supports;
  if (!box || !tris || !tris.length || !R.pOut) return { error: 'not ready' };
  const samples = [];
  const pose = {};
  const add = (x, z, yaw) => { if (x > MX - 28 && x < MX + 48) samples.push({ x, z, yaw }); };
  for (const P of [R.pOut, R.pBack]) {
    if (!P) continue;
    for (let s = 0; s <= P.L; s += 0.5) { pathAt(P, s, pose); add(pose.x, pose.z, pose.yaw); }
  }
  const ap = mw('Path_Load_Approach'), ld = mw('Path_Load');
  for (let u = 0; u <= 1.001; u += 0.1) add(ap[0] + (ld[0] - ap[0]) * Math.min(1, u), ap[1] + (ld[1] - ap[1]) * Math.min(1, u), R.yMine || 0);
  let min = Infinity, hit = null, tested = 0, zeros = 0, posMin = Infinity;
  const inv = new THREE.Matrix4(), e = new THREE.Euler();
  for (const smp of samples) {
    e.set(0, smp.yaw, 0); _vm.makeRotationFromEuler(e); _vm.setPosition(smp.x, 0, smp.z); inv.copy(_vm).invert();
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      const cx = (t.a.x + t.b.x + t.c.x) / 3, cz = (t.a.z + t.b.z + t.c.z) / 3;
      if ((cx - smp.x) ** 2 + (cz - smp.z) ** 2 > 64) continue;
      tested++;
      _ba.copy(t.a).applyMatrix4(inv); _bb.copy(t.b).applyMatrix4(inv); _tC.copy(t.c).applyMatrix4(inv);
      const d = v3hDistTriBox(_ba, _bb, _tC, box.min, box.max);
      if (d <= 0.001) zeros++; else if (d < posMin) posMin = d;
      if (d < min) { min = d; hit = { d: +d.toFixed(3), mat: t.mat, truck: { x: +smp.x.toFixed(2), z: +smp.z.toFixed(2), yaw: +smp.yaw.toFixed(3) }, at: [+cx.toFixed(2), +((t.a.y + t.b.y + t.c.y) / 3).toFixed(2), +cz.toFixed(2)] }; }
    }
  }
  const out = { min: +min.toFixed(3), intersect: min <= 0.001, zeros, posMin: posMin < Infinity ? +posMin.toFixed(3) : null, samples: samples.length, tested, supports: tris.length, hit, truckBox: { min: box.min.toArray().map(n => +n.toFixed(2)), max: box.max.toArray().map(n => +n.toFixed(2)) } };
  console[out.intersect ? 'error' : 'info']('[v3h] clearance ' + JSON.stringify(out));
  return out;
}
function v3hPathSamples() {
  const samples = [], pose = {};
  const add = (x, z, yaw) => { if (x > MX - 28 && x < MX + 48) samples.push({ x, z, yaw }); };
  if (R.pOut) for (let s = 0; s <= R.pOut.L; s += 0.5) { pathAt(R.pOut, s, pose); add(pose.x, pose.z, pose.yaw); }
  if (R.pBack) for (let s = 0; s <= R.pBack.L; s += 0.5) { pathAt(R.pBack, s, pose); add(pose.x, pose.z, pose.yaw); }
  const ap = mw('Path_Load_Approach'), ld = mw('Path_Load');
  for (let u = 0; u <= 1.001; u += 0.1) add(ap[0] + (ld[0] - ap[0]) * Math.min(1, u), ap[1] + (ld[1] - ap[1]) * Math.min(1, u), R.yMine || 0);
  return samples;
}
function v3hPoseList() {
  const e = new THREE.Euler();
  return v3hPathSamples().map(smp => {
    const M = new THREE.Matrix4();
    e.set(0, smp.yaw, 0); M.makeRotationFromEuler(e); M.setPosition(smp.x, 0, smp.z);
    return { M, inv: M.clone().invert(), x: smp.x, z: smp.z };
  });
}
function v3hPointMin(p, poses, box, q) {
  let min = Infinity;
  for (let i = 0; i < poses.length; i++) {
    const pose = poses[i], dx = p.x - pose.x, dz = p.z - pose.z;
    if (dx * dx + dz * dz > 81) continue;
    q.copy(p).applyMatrix4(pose.inv);
    const d = v3hDistPointBox(q, box.min, box.max);
    if (d < min) min = d;
  }
  return min;
}
function v3hTriMin(a, b, c, poses, box) {
  let min = Infinity;
  const cx = (a.x + b.x + c.x) / 3, cz = (a.z + b.z + c.z) / 3;
  for (let i = 0; i < poses.length; i++) {
    const pose = poses[i], dx = cx - pose.x, dz = cz - pose.z;
    if (dx * dx + dz * dz > 64) continue;
    _ba.copy(a).applyMatrix4(pose.inv); _bb.copy(b).applyMatrix4(pose.inv); _tC.copy(c).applyMatrix4(pose.inv);
    const d = v3hDistTriBox(_ba, _bb, _tC, box.min, box.max);
    if (d < min) min = d;
    if (min <= 0) return 0;
  }
  return min;
}
function v3hFaceNormals(geo) {
  const pos = geo.attributes.position, nrm = geo.attributes.normal;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.crossVectors(b.sub(a), c.sub(a)).normalize();
    if (nrm) { nrm.setXYZ(i, n.x, n.y, n.z); nrm.setXYZ(i + 1, n.x, n.y, n.z); nrm.setXYZ(i + 2, n.x, n.y, n.z); }
  }
  if (nrm) nrm.needsUpdate = true;
}
function v3hSepWorld(q, pose, box, out) {
  const mn = box.min, mx = box.max;
  const cx = Math.max(mn.x, Math.min(mx.x, q.x)), cy = Math.max(mn.y, Math.min(mx.y, q.y)), cz = Math.max(mn.z, Math.min(mx.z, q.z));
  out.set(q.x - cx, q.y - cy, q.z - cz);
  if (out.lengthSq() < 1e-8) {
    const faces = [[q.x - mn.x, -1, 0, 0], [mx.x - q.x, 1, 0, 0], [q.y - mn.y, 0, -1, 0], [mx.y - q.y, 0, 1, 0], [q.z - mn.z, 0, 0, -1], [mx.z - q.z, 0, 0, 1]];
    faces.sort((a, b) => a[0] - b[0]); out.set(faces[0][1], faces[0][2], faces[0][3]);
  } else out.normalize();
  return out.transformDirection(pose.M);
}
function v3hNearest(p, poses, box, q, dir) {
  let min = Infinity, best = null;
  for (let i = 0; i < poses.length; i++) {
    const pose = poses[i], dx = p.x - pose.x, dz = p.z - pose.z;
    if (dx * dx + dz * dz > 81) continue;
    q.copy(p).applyMatrix4(pose.inv);
    const d = v3hDistPointBox(q, box.min, box.max);
    if (d < min) { min = d; best = pose; }
  }
  if (!best) return min;
  q.copy(p).applyMatrix4(best.inv); v3hSepWorld(q, best, box, dir);
  return min;
}
function v3hTrimTruss(gap) {
  const mesh = V3H.truss, box = V3H.truckBox; if (!mesh || !box || !R.pOut) return { moved: 0, dropped: 0 };
  const geo = mesh.geometry, names = ['position', 'normal', 'color', 'emColor', 'shade'];
  if (!V3H.trussBase) {
    V3H.trussBase = {};
    for (const n of names) if (geo.attributes[n]) V3H.trussBase[n] = Float32Array.from(geo.attributes[n].array);
  }
  mesh.updateWorldMatrix(true, false);
  const baseP = V3H.trussBase.position, poses = v3hPoseList(), world = new Array(baseP.length / 3);
  for (let i = 0; i < world.length; i++) world[i] = new THREE.Vector3(baseP[i * 3], baseP[i * 3 + 1], baseP[i * 3 + 2]).applyMatrix4(mesh.matrixWorld);
  const keep = []; let dropped = 0;
  for (let t = 0; t < world.length; t += 3) {
    if (v3hTriMin(world[t], world[t + 1], world[t + 2], poses, box) < gap) { dropped++; continue; }
    keep.push(t);
  }
  if (!dropped) return { moved: 0, dropped: 0, maxMove: 0 };
  for (const n of names) {
    const src = V3H.trussBase[n]; if (!src || !geo.attributes[n]) continue;
    const item = geo.attributes[n].itemSize, dst = new Float32Array(keep.length * 3 * item);
    let w = 0;
    for (const t of keep) for (let k = 0; k < 3; k++) { const s = (t + k) * item; for (let c = 0; c < item; c++) dst[w++] = src[s + c]; }
    geo.setAttribute(n, new THREE.Float32BufferAttribute(dst, item));
  }
  geo.computeBoundingSphere();
  const note = 'Only M_OcTruss. Trimmed ' + dropped + ' triangles that came within ' + gap.toFixed(2) + ' m of the swept HT-04. The rest of the member is untouched.';
  return { moved: dropped, dropped, maxMove: 0, note };
}
function v3hPushTruss(gap) {
  return v3hTrimTruss(gap);
}
function v3hTrussTrisFromMesh() {
  const mesh = V3H.truss; if (!mesh) return [];
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position, m = mesh.matrixWorld, tris = [];
  for (let i = 0; i < pos.count; i += 3) {
    const a = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m);
    const b = new THREE.Vector3().fromBufferAttribute(pos, i + 1).applyMatrix4(m);
    const c = new THREE.Vector3().fromBufferAttribute(pos, i + 2).applyMatrix4(m);
    tris.push({ a, b, c, mat: 'M_OcTruss', minY: Math.min(a.y, b.y, c.y) });
  }
  return tris;
}
function v3hClearanceMaybe() {
  if (!V3H.mounted || !truck || !R.pOut || !RT.ready || V3H.clearance) return;
  v3hCaptureTruck();
  try {
    let edit = v3hPushTruss(0.52);
    if (edit.moved) {
      V3H.supports = (V3H.otherSupports || []).concat(v3hTrussTrisFromMesh());
      const pre = v3hMeasureClearance();
      if (pre.min < 0.5) { const again = v3hPushTruss(0.62); if (again.dropped || again.maxMove) edit = again; }
    }
    V3H.supports = (V3H.otherSupports || []).concat(v3hTrussTrisFromMesh());
    const r = v3hMeasureClearance();
    r.trussEdit = edit;
    r.waypoints = 'return leaves z=0 at local (18, 0) instead of Path_Ret_02 (12.5, 0), delta (+5.5, 0). Path_Ret_03 (8, 4.5) is no longer on the route. Curve stays east of local x=11.6 and ends at Path_Load_Approach (12.5, 9). Path_Load is unmoved.';
    V3H.clearance = r;
  } catch (e) { console.error('[v3h] clearance failed', e); V3H.clearance = { error: String(e) }; }
  if (window.__ps3d.v3h) window.__ps3d.v3h.clearance = V3H.clearance;
}

function loadRig() { loader.load(MINE_GLB, (gltf) => {
  clearTimeout(coverTimer); coverTimer = 0;            // loaded: the 15 s 'still loading' warning can never fire late
  mine = gltf.scene; mine.position.set(MX, 0, 0);
  const moved = [];
  const cgIn = mrOwnGlow(mine);       // ca-minerevamp (EM 12:31): Chute_Glow's subtree, own materials; never brightened by applyRigLevel
  const mrFill = mrFillMat(mine, cgIn);   // ca-minerevamp (EM 7:03): Silo_BinFill's own ore material (kept out of glowMats) and no shadow on it
  mine.traverse(o => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = !mrFill.includes(o); if (o.isSkinnedMesh) o.frustumCulled = false;
      const m = o.material; if (m && m.emissive && m.emissive.getHex() && !glowMats.includes(m) && !cgIn.has(o)) { m.userData.ei0 = m.emissiveIntensity; glowMats.push(m); } }
    if ((o.userData && o.userData.kind) || /^Path_(Out|Ret)_/.test(o.name)) { const old = MK[o.name], p = { x: o.position.x, y: o.position.y, z: o.position.z, e: o.userData };
      if (old && /^Path_|^Road_/.test(o.name) && Math.hypot(old.x - p.x, old.z - p.z) > .01) moved.push(o.name); MK[o.name] = p; }
  });
  scene.add(mine); mine.updateMatrixWorld(true);
  rig = mine.getObjectByName('Rig');
  stationObjs[MINE] = mine; mine.userData.camTarget = camTargetOf(mine); mine.userData.camOv = camOvFor(MINE_GLB);
  buildTiers(); applyTiers(0); buildMineRev();   // ca-minerevamp: optional revamp nodes (none in a60eae4b)
  mixer = new THREE.AnimationMixer(mine);
  for (const c of gltf.animations) acts[c.name] = mixer.clipAction(c);
  for (const n of ['dig', 'conveyor_run']) if (acts[n]) acts[n].play();
  digOn = null;
  if (Object.keys(MK).some(n => /^Path_(Out|Ret)_/.test(n))) moved.push('Path_Out_*/Path_Ret_*');   // Art's out/return route markers: marker-driven route
  if (moved.length) { buildRoute(); window.__ps3d.routeMoved = moved; }   // marker-driven route, built before anything settles (B1)
  routeReady('mine');
  applyRigLevel(); fitSite(MINE); stripClickRock(mine);
  if (op) { const d = MK.Operator_Deck; op.position.set(MX + d.x, 0, d.z); }
  rigLoaded = true; v3hTryMount(); maybeReady();
  Object.assign(window.__ps3d, { mine, rig, MK, clips: gltf.animations.map(a => a.name + ':' + a.duration.toFixed(2)) });
}, undefined, (e) => {
  console.error('Mine GLB load failed', e); clearTimeout(coverTimer); coverTimer = 0; routeReady('mine');   // fallback route stands
  $('coverTx').textContent = "Couldn't load the Mine"; $('coverSp').hidden = true; $('coverRetry').hidden = false;
}); }
$('coverRetry').addEventListener('click', () => {
  $('coverRetry').hidden = true; $('coverSp').hidden = false; $('coverTx').textContent = 'Loading Moonbase…'; armCoverTimer(); loadRig();
});

// ===== HT-04 haul truck prop (Art c0452bd, md5 16eccb4d…): root 'Truck' at the ground centre, +X forward at yaw 0; world-space object
let truck = null, truckRoot = null, truckDone = false, tMixer = null, fillArcNode = null, truck2Root = null, t2Mixer = null;
const tActs = {}, wheels = [], fillMeshes = [], tActs2 = {}, wheels2 = [], fillMeshes2 = [];   // ca-truckrot: Truck 2's own clip actions / wheel bones / fill morphs
function loadTruck() { loader.load('../qa3d-next/models/ht04_76e02e8b.glb?v=76e02e8b', (gltf) => {
  truckRoot = gltf.scene; truck = truckRoot.getObjectByName('Truck') || truckRoot;
  truckRoot.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
    if (o.morphTargetDictionary && 'fill' in o.morphTargetDictionary) fillMeshes.push([o, o.morphTargetDictionary.fill]); } });
  truckRoot.traverse(o => { if (o.isMesh) { const ms = Array.isArray(o.material) ? o.material : [o.material]; if (ms.some(m => m && m.name === 'SHM_Glass_Clear')) o.castShadow = false; } });
  for (const n of ['FL', 'FR', 'ML', 'MR', 'RL', 'RR']) { const b = truckRoot.getObjectByName('HT04_Wheel_' + n); if (b) wheels.push({ b, q0: b.quaternion.clone() }); }   // rest (0, .7071, 0, .7071)
  fillArcNode = truckRoot.getObjectByName('Fill_Arc');
  TV.wheelR = (truck.userData && truck.userData.wheel_radius) || 0.853;
  scene.add(truckRoot);
  tMixer = new THREE.AnimationMixer(truckRoot);
  for (const c of gltf.animations) tActs[c.name] = tMixer.clipAction(c);
  if (tActs.truck_load_rich) { tActs.truck_load_rich.setLoop(THREE.LoopOnce, 1); tActs.truck_load_rich.clampWhenFinished = false; }
  if (tActs.truck_dump) { tActs.truck_dump.setLoop(THREE.LoopOnce, 1); tActs.truck_dump.clampWhenFinished = true; }
  truck2Root = truckRoot.clone(true);   // ca-truckrot: Truck 2 = the same HT-04 (Object3D.clone shares geometry + materials), its own bones, mixer and fill morph
  truck2Root.traverse(o => { if (o.isMesh && o.morphTargetInfluences) o.morphTargetInfluences.fill(0); });
  { const src = [], dst = []; truckRoot.traverse(o => src.push(o)); truck2Root.traverse(o => dst.push(o)); const mp = new Map(src.map((o, i) => [o, dst[i]]));
    for (const d of dst) if (d.isSkinnedMesh) { const sk = d.skeleton; d.bind(new THREE.Skeleton(sk.bones.map(b => mp.get(b) || b), sk.boneInverses), d.bindMatrix); } }   // the HT-04 is skinned: own bones (clone(true) would ride the driving truck's)
  truck2Root.name = 'Truck2'; truck2Root.visible = S.rovers >= 2; scene.add(truck2Root); RIG[1].truck = truck2Root.getObjectByName('Truck') || truck2Root;
  truck2Root.traverse(o => { if (o.isMesh && o.morphTargetDictionary && 'fill' in o.morphTargetDictionary) fillMeshes2.push([o, o.morphTargetDictionary.fill]); });
  for (const n of ['FL', 'FR', 'ML', 'MR', 'RL', 'RR']) { const b = truck2Root.getObjectByName('HT04_Wheel_' + n); if (b) wheels2.push({ b, q0: b.quaternion.clone() }); }
  RIG[1].arc = truck2Root.getObjectByName('Fill_Arc'); RIG[0].truck = truck; RIG[0].arc = fillArcNode;
  t2Mixer = new THREE.AnimationMixer(truck2Root);   // the same clips at the same speeds as Truck 1 (shared AnimationClip objects)
  for (const c of gltf.animations) tActs2[c.name] = t2Mixer.clipAction(c);
  if (tActs2.truck_load_rich) { tActs2.truck_load_rich.setLoop(THREE.LoopOnce, 1); tActs2.truck_load_rich.clampWhenFinished = false; }
  if (tActs2.truck_dump) { tActs2.truck_dump.setLoop(THREE.LoopOnce, 1); tActs2.truck_dump.clampWhenFinished = true; }
  // DEV 18:48 cleanup: sink the smooth SHM_Paint bed lump once the HT-04 is in the scene (fill-phase retry in v3hFlatHeap stays as a guard).
  try { v3hFlattenSpout(); } catch (e) { console.warn('[v3h] lump sink at load', e); }
  truckDone = true; v3hCaptureTruck(); v3hClearanceMaybe(); maybeReady();
  Object.assign(window.__ps3d, { truck2Root, truck2Unlocked, fleetN, buyTruck2: () => buyTruck2() });
  Object.assign(window.__ps3d, { truck, truckRoot, wheels, truckClips: gltf.animations.map(a => a.name + ':' + a.duration.toFixed(2)) });
  metBind();                         // META-RACE fix (EM 10/31): bind here too: when the meteorite GLB lands first, its own metBind() finds no truck yet
}, undefined, (e) => { console.error('HT-04 truck GLB load failed', e); truckDone = true; maybeReady(); }); }

// ===== ART-SWAP (EM 10/31): Art's meteorite fragment on the ore load (art_next/meteorite, md5 c603f0ce…: 1 mesh, SHM_MeteoriteIron, 2,200 tris = +1 draw while shown).
// clearance.json is in the truck-local glTF frame: seat x −2.55 z +0.30 yaw 0, bottom = heap surface − 0.06 sink, top capped at y 4.20.
// Heap surface (Art's checks: fill 0 → 2.441, 1 → 3.791, linear in the morph influence) → bottom = min(2.441 + 1.35·inf − 0.06, 4.20 − h).
// Child of Truck_Bed (rides the drive rattle and the dump tilt); its seat goes through Truck_Load's live scale so it sinks with the heap
// as truck_dump pours it out, and it hides once the load is empty (inf 0) or poured (Truck_Load scale.y < .25). ?meteor=off leaves it out.
const MET = { on: Q.get('meteor') !== 'off', seat: [-2.55, 0.30], sink: 0.06, top: 4.20, surf0: 2.441, surfK: 1.35, g: null, o: null, h: 0, y0: 0, bed: null, load: null, b0: null, l0: null, inf: 0, bottom: 0, topY: 0 };
let metBound = false;               // binds exactly once, whichever GLB (truck or meteorite) lands second calls it with both ready
function metBind() {
  if (metBound || MET.o || !MET.on || !MET.g || !truckRoot) return;
  const bed = truckRoot.getObjectByName('Truck_Bed'), load = truckRoot.getObjectByName('Truck_Load');
  if (!bed || !load) { console.warn('meteorite: Truck_Bed / Truck_Load bones missing (left out)'); return; }
  if (MET.g.parent && MET.g.parent.parent === bed) { metBound = true; return; }   // already seated under Truck_Bed: never double-add
  metBound = true;
  const o = MET.g; o.name = 'Meteorite_Fragment_Art'; o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  o.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(o); MET.h = bb.max.y - bb.min.y; MET.y0 = bb.min.y;
  const vs = []; o.traverse(m => { if (m.isMesh) { const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i++) vs.push(new THREE.Vector3().fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld)); } });
  MET.vs = vs;                       // rock vertices in Meteorite_Seat space: the cap check below uses the real hull, not a box
  const r = new THREE.Group(); r.name = 'Meteorite_Seat'; r.add(o); r.visible = false; bed.add(r);
  Object.assign(MET, { o: r, bed, load, b0: bed.position.clone(), l0: load.position.clone() });   // rest pose (Truck_Chassis is identity, Truck_Bed rest rotation 0)
  window.__ps3d.MET = MET;
}
function loadMeteor() { if (MET.on) loader.load('../qa3d-next/models/meteorite_fragment_c603f0ce.glb?v=c603f0ce', (g) => { MET.g = g.scene; metBind(); },
  undefined, (e) => console.warn('meteorite GLB failed (load stays plain)', e)); }
function updMet() {                  // after tMixer.update: Truck_Load's scale is this frame's
  if (!MET.o) return; const L = MET.load, ls = L.scale.y, vis = MET.inf > 0 && ls > .25; MET.o.visible = vis; if (!vis) return;
  MET.bottom = Math.min(MET.surf0 + MET.surfK * MET.inf - MET.sink, MET.top - MET.h); MET.topY = MET.bottom + MET.h;
  const ox = MET.seat[0] - MET.b0.x - MET.l0.x, oy = MET.bottom - MET.y0 - MET.b0.y - MET.l0.y, oz = MET.seat[1] - MET.b0.z - MET.l0.z;   // seat relative to the rest Truck_Load origin
  MET.o.position.set(L.position.x + L.scale.x * ox, L.position.y + ls * oy, L.position.z + L.scale.z * oz);
  // FIX (EM 9:45): hold top ≤ 4.20 in the truck-local frame in EVERY pose, incl. the truck_dump bed tilt before the pour: measure the rock's
  // truck-local top through this frame's bed transform and, if it is over, slide the rock straight down (truck-local −Y) by the excess.
  // The excess grows smoothly with the tilt (no pop), and only sinks it a little deeper into the heap (≤ ~6 cm; bed floor is > 1 m below).
  truck.updateMatrixWorld(true); _mk.copy(truck.matrixWorld).invert().multiply(MET.bed.matrixWorld);
  let top = -1e9; for (const v of MET.vs) { _mv.copy(v).add(MET.o.position).applyMatrix4(_mk); if (_mv.y > top) top = _mv.y; }
  const ex = top - MET.top; MET.clampDy = 0;
  if (ex > 0) { _mk.invert(); _mv.set(0, 0, 0).applyMatrix4(_mk); _mw.set(0, -ex, 0).applyMatrix4(_mk).sub(_mv); MET.o.position.add(_mw); MET.clampDy = ex; top = MET.top; }
  MET.liveTop = top;
}
const _mk = new THREE.Matrix4(), _mv = new THREE.Vector3(), _mw = new THREE.Vector3();

// ===== Mine operator prop (Art 9209246, md5 2cfa57a6…): at Operator_Deck, facing +Z, sibling of the Mine at scale 1.
// Chain (no snaps): op_sit_type ×2–4 → op_stand_walk_to_rail (once, clamp) → op_watch_rail (while the truck is on the road, 1–3 loops) → op_walk_back_sit → …
// Head look-at on Op_Head after mixer.update, only in op_watch_rail (0.3 s fade). Purely visual: never part of any tap test.
let op = null, opMx = null, opHead = null;
const opActs = {}, OP = { cur: '', n: 0, need: 2, w: 0, look: new THREE.Quaternion(), seen: [] };
function opGo(name, fade = 0.2) {
  const a = opActs[name]; if (!a) return; const prev = opActs[OP.cur];
  a.reset(); a.setEffectiveTimeScale(1); a.setEffectiveWeight(1); a.play();
  if (prev && prev !== a) prev.crossFadeTo(a, fade, false);
  OP.cur = name; OP.n = 0;
  OP.need = name === 'op_sit_type' ? 2 + Math.floor(Math.random() * 3) : name === 'op_watch_rail' ? 1 + Math.floor(Math.random() * 3) : 1;
  OP.seen.push(name); if (OP.seen.length > 16) OP.seen.shift();
}
function loadOperator() { /* Director Phase 1: a C-rig miner (Crew_3) replaces the seated Op_* mine_operator from game start. */ }
const _hp = new THREE.Vector3(), _hq = new THREE.Quaternion(), _he = new THREE.Euler();
function updOperator(dt) {
  if (!opMx) return;
  if (minerAway()) return;   // pre-Habitat: the Miner is aboard, so the operator pose stays where it was until touchdown
  if (OP.cur === 'op_sit_type' && OP.n >= OP.need) opGo('op_stand_walk_to_rail');
  else if (OP.cur === 'op_watch_rail' && OP.n >= OP.need && !truckOnRoad()) opGo('op_walk_back_sit');
  opMx.update(dt);
  const want = OP.cur === 'op_watch_rail' ? 1 : 0; OP.w = clamp(OP.w + clamp(want - OP.w, -dt / .3, dt / .3), 0, 1);
  if (!opHead || !truck) return;
  if (OP.w <= 0) { OP.look.copy(opHead.quaternion); return; }
  _hp.set(TS.x, 2.2, TS.z); opHead.parent.worldToLocal(_hp).sub(opHead.position);
  const yaw = clamp(Math.atan2(_hp.x, _hp.z), -1.2, 1.2), pitch = clamp(-Math.atan2(_hp.y, Math.hypot(_hp.x, _hp.z)), -.35, .25);
  _hq.setFromEuler(_he.set(pitch, yaw, 0, 'YXZ'));
  OP.look.slerp(_hq, 1 - Math.pow(0.9, dt * 60));              // ~0.1 per frame at 60 fps
  opHead.quaternion.slerp(OP.look, OP.w);
  OP.yaw = yaw; OP.pitch = pitch;
}
// Crew roster (Director 10:55): 4 people. board = the crew_boarding GLB climber they play (same clip either way; no second boarding clip).
// Director 11:36 role swap: the Cargo Manager = Crew_2 (climbs second, starts beside the Receiver's spot), the Mechanic = Crew_1 (climbs first).
// Before Habitat, residentFlyers() is 4: all four board and the Mine + trucks pause while the ship is off the pad.
// After Habitat, residentFlyers() is 2: Mechanic + Cargo Manager board; the Miner and the Mine Driver stay, so the Mine and trucks keep running.
// roles.json's Captain / Co-Captain flags are not used here (they have no climber on this clip).
// Roles follow CREW[].board only (crewCount, crossfade pairing); nothing role → mesh is saved (S.bc / S.cg hold no crew index).
// A trip snapshots sh.fly (and sh.left, pre-Habitat) so building Habitat mid-flight does not change who is already aboard.
const CREW = [{ role: 'Miner', station: MINE, prop: 'mine_operator', flies: 1, board: 'Crew_3' }, { role: 'Mine Driver', station: MINE, prop: 'ht04', flies: 1, board: 'Crew_4' },
  { role: 'Cargo Manager', station: 'pad', prop: 'receiver', flies: 1, board: 'Crew_2' }, { role: 'Mechanic', station: 'pad', flies: 1, board: 'Crew_1' }].slice(0, CFG.crew0);
const CREW_BOARD = Object.fromEntries(CREW.filter(c => c.board).map(c => [c.role, c.board]));   // role → GLB climber ('Cargo Manager' → 'Crew_2')
// One resident-flight count. S.pop already includes these people (they keep their beds). Not a second population counter.
function residentFlyers() { return S.bt && S.bt.hab === 1 ? 2 : CFG.crew0; }
function tripFly(sh) {   // flyers on this trip: the snapshot, else the current count. An in-progress old save snapshots once.
  if (!sh) return residentFlyers();
  if (!(sh.fly > 0)) { if (sh.st && sh.st !== 'pad') sh.fly = residentFlyers(); else return residentFlyers(); }
  return sh.fly >= CFG.crew0 ? CFG.crew0 : 2;
}
function flyCrew(sh) {   // who plays the existing climbers this trip. Pre-Habitat: all four. Post-Habitat: the pad pair (Crew_1, Crew_2).
  const all = CREW.filter(c => c.board), n = sh && sh.fly > 0 ? (sh.fly >= CFG.crew0 ? CFG.crew0 : 2) : residentFlyers();
  if (n >= all.length) return all;
  const stay = all.filter(c => c.station !== MINE); return stay.length ? stay : all.slice(0, n);
}
function habFreeBeds() {   // 0 until Habitat is built. Beds = 54 - S.pop. Flyers stay in S.pop, so leaving does not free a bed. Picks are not subtracted here.
  if (!S.bt || S.bt.hab !== 1) return 0;
  const pop = Number.isFinite(+S.pop) ? +S.pop : CFG.crew0; return Math.max(0, HAB_BEDS - pop);
}
function minerAway() { return minerOffAt(nowMs()); }   // pre-Habitat: paused from full-hold pickup until the Mine pair walk home. Post-Habitat / no S.wk: original aboard test inside minerOffAt.
// ===== FollowCam: a generic eased, damped follow camera (Director 10:25: one module; today the ladder, a later Lv1 elevator car points the same camera
// at the car). It follows a target (pure: cfg.sample(t, v) = target world position at time t; or live: cfg.target = an Object3D or () => Vector3), frames
// it at the HUD-free band centre with plain lookAt + the station elevation, sizes the shot by the min-px rule (fw = W·subjectH / (minPx·margin): the
// subject stays ≥ minPx tall at any phone width), then once the target passes handY eases (cfg.hand s) to the final framing node (cfg.final + finalFw,
// the art's extras frame_w). Weight eases in from t0 (cfg.in), out after release + hold (cfg.out); cancel() eases out over cfg.cancel s (wall clock).
// Pure mode precomputes the track (cfg.dt) and damps it with a Gaussian (σ cfg.sig), and measures the handY crossing on the raw track, so the camera is a
// pure function of t: reload / lock land on the same shot. Live mode damps per frame (critically damped, ~σ) and keeps no saved state.
function makeFollowCam(cfg) {
  const c = Object.assign({ dt: 1 / 30, sig: .5, t0: 0, t1: 60, handY: Infinity, handAfter: -Infinity, handT: Infinity, final: null, finalFw: 16,
    minPx: 20, subjectH: 1.8, margin: 1.3, in: 2, hand: 2, release: 60, hold: .8, out: 2, cancel: .6 }, cfg);
  const fc = { cfg: c, trk: null, hand: c.handT, handSrc: 'fallback', fin: new THREE.Vector3(), live: null, rel: null }, v = new THREE.Vector3(), tv = new THREE.Vector3();
  fc.build = () => {
    if (c.final) { c.final.updateMatrixWorld(true); c.final.getWorldPosition(fc.fin); }
    if (!c.sample) return fc;
    const dt = c.dt, n = Math.ceil(c.t1 / dt) + 1, X = new Float32Array(n), Y = new Float32Array(n), Z = new Float32Array(n);
    for (let i = 0; i < n; i++) { c.sample(Math.min(i * dt, c.t1), v); X[i] = v.x; Y[i] = v.y; Z[i] = v.z;
      if (fc.handSrc !== 'measured' && i && i * dt >= c.handAfter && v.y >= c.handY) { fc.hand = (i - 1 + (c.handY - Y[i - 1]) / Math.max(1e-6, v.y - Y[i - 1])) * dt; fc.handSrc = 'measured'; } }
    const r = Math.ceil(3 * c.sig / dt), gw = []; for (let q = -r; q <= r; q++) gw.push(Math.exp(-0.5 * (q * dt / c.sig) ** 2));
    const sm = (A) => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { let s = 0, ws = 0; for (let q = -r; q <= r; q++) { const k = i + q; if (k < 0 || k >= n) continue; s += A[k] * gw[q + r]; ws += gw[q + r]; } o[i] = s / ws; } return o; };
    fc.trk = { dt, n, X: sm(X), Y: sm(Y), Z: sm(Z), rawY: Y }; return fc; };
  fc.targetAt = (t, o) => {                          // damped target position
    if (fc.trk) { const T = fc.trk, f = clamp(t / T.dt, 0, T.n - 1), i = Math.floor(f), j = Math.min(T.n - 1, i + 1), u = f - i; return o.set(lerp(T.X[i], T.X[j], u), lerp(T.Y[i], T.Y[j], u), lerp(T.Z[i], T.Z[j], u)); }
    const g = c.target; if (g && g.isObject3D) g.getWorldPosition(tv); else if (g) tv.copy(g()); else return o.copy(fc.fin);
    const L = fc.live; if (!L || t < L.t || t - L.t > 1) { fc.live = { t, p: tv.clone(), vel: new THREE.Vector3() }; if (tv.y >= c.handY && t >= c.handAfter && fc.hand === Infinity) fc.hand = t; return o.copy(tv); }
    const h = t - L.t, w = 2 / c.sig, x = w * h, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x);      // critically damped spring (Game Programming Gems 4)
    v.subVectors(L.p, tv); const tmp = L.vel.clone().addScaledVector(v, w).multiplyScalar(h);
    L.vel.sub(tmp.clone().multiplyScalar(w)).multiplyScalar(e); L.p.copy(tv).add(v.add(tmp).multiplyScalar(e)); L.t = t;
    if (fc.handSrc !== 'measured' && t >= c.handAfter && tv.y >= c.handY) { fc.hand = t; fc.handSrc = 'live'; }
    return o.copy(L.p); };
  fc.fw = () => W * c.subjectH / (c.minPx * c.margin);                                                        // the min-px rule
  const fwK = (fw) => (fw / 2) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) / camera.userData.dist;   // fitSite's distance, as a k
  fc.at = (t, o) => {                                // look point + k at t (before the blend with the station camera)
    const kF = fwK(fc.fw()), kT = fwK(c.finalFw), e = THREE.MathUtils.degToRad(CAM.elev), bd = band();
    const pxm = (H / 2) / (camera.userData.dist * kF * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))), off = (H / 2 - (bd.top + bd.bot) / 2) / pxm;   // target at the band centre
    fc.targetAt(t, v); const fx = v.x, fy = v.y - Math.cos(e) * off, fz = v.z + Math.sin(e) * off;
    const h = c.final ? fss((t - fc.hand) / c.hand) : 0; o.ph = t < c.t0 ? 'pre' : h <= 0 ? 'follow' : h < 1 ? 'handoff' : 'final';
    o.lx = lerp(fx, fc.fin.x, h); o.ly = lerp(fy, fc.fin.y, h); o.lz = lerp(fz, fc.fin.z, h); o.k = kF * Math.pow(kT / kF, h); return o; };
  fc.w = (t) => fss((t - c.t0) / c.in) * (1 - fss((t - c.release - c.hold) / c.out));
  fc.end = () => c.release + c.hold + c.out;
  fc.cancel = (w0) => { fc.rel = w0 > 0 ? { t0: performance.now(), w0 } : null; };
  fc.cancelW = () => { if (!fc.rel) return 0; const u = (performance.now() - fc.rel.t0) / 1000 / c.cancel; if (u >= 1) { fc.rel = null; return 0; } return fc.rel.w0 * (1 - fss(u)); };
  return fc;
}

// ===== crew boarding v4 (Art 8d2c18d: crew_boarding.glb md5 b989de5a…, 4 skinned crew C1_…C4_, 4 draws, 10,772 tris). Pad-local glTF: the root sits at
// the Launch Pad root (PX, 0, 0). Clips play back to back from CrewBoarding extras.clips: crew_call 0–3 → crew_walk_to_pad 3–22.3 → crew_climb 22.3–58.5 s
// (3.4 s stagger); Crew_k hides after extras.inside_hatch_s. Boarding time tb = now − launch start, read from S.cg.sh only (boardOf), so a reload, a
// lock or ?speed=N lands on the exact pose (pure function of state + now, like the Receiver). The cargo sim is untouched (sale at launch + 8 s, away,
// landing): only the ship's VISUAL lift-off waits until the crew are aboard and the camera is home (BD.lift). ?board=off = no crew, old lift-off.
// Climbers on screen = flyCrew() (pre-Habitat all 4; post-Habitat Crew_1 Mechanic + Crew_2 Cargo Manager). The other climbers stay in the clip and are hidden. No new boarding clip.
// BD.crew / BD.inside are in climb order (Crew_1 first), whatever the role order in CREW; the GLB's own extras.role labels are not read.
// Camera (Director 05:01 stage 1) = the ladder adapter for FollowCam: target = the lead climber's pelvis (C1_Hips) sampled from the clips, from the
// walk-in; hand-off at the trigger's threshold_y_m (14 m) to Board_Focus_Top + its frame_w; release when the last climber is inside. Gate: only if the
// player is on the Launch Pad when the boarding starts; any tap / swipe / dot eases back to the station camera for the rest of that boarding (S.bc, saved).
const CREW_GLB = '../qa3d-next/models/crew_boarding_137a3b11.glb?v=137a3b11';
const BD = { on: Q.get('board') !== 'off', root: null, mx: null, acts: {}, clips: [], end: 58.5, crew: [], n: 0, inside: [], lead: null, fc: null,
  trig: 35.092, trigSrc: 'extras', walkIn: 3, lift: 58.5, pre: 2, cur: '' };   // trig / lift in board time (tb); clips + inside in crew time (tb − pre)
const BCAM = { minPx: 20, subjectH: 1.8, margin: 1.3, sig: .5, in: 2.0, hand: 2.0, hold: .8, out: 2.0, cancel: .6, fadeIn: 1.0, rxFade: 1.0 };   // ladder adapter config (fadeIn = rxFade: Receiver → climbers crossfade, Director 11:3x)
function fadeObj(o, a) {              // whole-object opacity (own material copies, made once); a ≤ 0 → hidden, 1 → opaque (no transparency cost)
  if (!o) return; o.visible = a > .003; if (o.userData._fa === a) return; o.userData._fa = a; const tr = a < .999;
  o.traverse(m => { if (!m.isMesh) return; if (!m.userData._fm) { m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone(); m.userData._fm = 1; }
    for (const x of [].concat(m.material)) { if (x.transparent !== tr) { x.transparent = tr; x.needsUpdate = true; } x.opacity = tr ? a : 1; } });
}
// The Cargo Manager's pad figure (Receiver): on the pad only while the ship is; stays through the camera's ease-in (BCAM.in) and fades out over the
// next rxFade s while the climbers fade in (BCAM.fadeIn = rxFade, same smoothstep: alphas sum to 1 every frame, no empty frame, never two opaque),
// hidden through launch / away / landing, fades back in at his usual spot from touchdown.
function rxAlpha(c = S.cg, t = nowMs()) { const s = c.sh; if (!boardSec(s)) return 1;
  return s.st === 'pad' ? (c.launches ? fss((t - s.t0) / (BCAM.rxFade * 1000)) : 1) : s.st === 'board' ? 1 - fss((t - s.t0 - BCAM.in * 1000) / (BCAM.rxFade * 1000)) : 0; }
// Old pad Receiver hidden (EM/Director 11/01 00:34): CA 6a80's break room Cargo Handler (cargo_handler_breakroom_v3d, 2010584) replaces him.
// Backed up behind this flag, not deleted: ?oldrecv=1 shows him again for comparison. Only his draw is gated: the Receiver GLB still loads and
// rxPose / astroPhase / the cargo sim (S.cg.as, crate hand-off timing) run unchanged, so no gameplay change; he has no tap target or card.
const OLD_RECV = QD.get('oldrecv') === '1';
// gc-brkfade (Director 01:28): with the Receiver hidden, the break room handler (BRK.h, the Cargo Manager) takes his crossfade: the same rxAlpha()
// through fadeObj (fades out as his climber fades in at boarding, hidden while away, fades back in from touchdown), wherever he is on his loop
// (no new clip or walk). ?oldrecv=1: the handler is not faded (as before).
function crewOnPad() {   // pre-hab persistent C-rigs do not fade-swap onto a second climber. Post-hab: the Cargo Manager still uses rxAlpha() as before.
  if (op) fadeObj(op, minerAway() ? rxAlpha() : 1); if (cg3 && cg3.astro) fadeObj(cg3.astro, OLD_RECV ? rxAlpha() : 0);
  if (!OLD_RECV && BRK.ok && BRK.h) fadeObj(BRK.h.scene, (WK.ready && wkPreHab()) ? 1 : rxAlpha()); }
function crewCount(t = nowMs()) {     // people drawn per role (tests): Miner = Mine operator, Cargo Manager = Receiver + his climber (CREW_BOARD: Crew_2), Mechanic = his climber (Crew_1)
  // (Cargo Manager is 2 only inside the boarding crossfade: cmA = his summed opacity, cmFull = his fully opaque figures)
  const vis = (o) => { if (!o) return false; for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
  const cl = (n) => { const x = BD.root && BD.root.getObjectByName(n); return x && vis(x) && BD.root.userData._fa > .003 ? 1 : 0; };
  // EM 00:49: the break room handler (Crew_2, 2010584) IS the Cargo Manager while the old Receiver is hidden (OLD_RECV off): he counts 1 whenever drawn.
  // ?oldrecv=1 counts exactly as before (Receiver + climber), no handler term. gc-brkfade: handler and climber are ONE person, so inside the boarding
  // crossfade he counts 1 (not 2); cmA / cmFull take the handler's opacity in place of the Receiver's (cmA = 1, cmFull ≤ 1 through the fade).
  const brH = !OLD_RECV && BRK.ok && BRK.h && vis(BRK.h.root) ? 1 : 0;
  const vmin = vis(WK.people.miner && WK.people.miner.obj) || vis(op), vdrv = vis(WK.people.driver && WK.people.driver.obj), vmech = vis(WK.people.mech && WK.people.mech.obj);
  return { Miner: vmin ? 1 : 0, 'Mine Driver': vdrv ? 1 : 0, 'Cargo Manager': OLD_RECV ? (vis(cg3.astro) ? 1 : 0) + cl(CREW_BOARD['Cargo Manager']) : (vis(cg3.astro) || brH || cl(CREW_BOARD['Cargo Manager']) ? 1 : 0), brH, Mechanic: vmech || cl(CREW_BOARD.Mechanic) ? 1 : 0,
    extraClimbers: BD.root ? ['Crew_3', 'Crew_4'].filter(n => BD.root.getObjectByName(n)).length : 0, rxA: +rxAlpha().toFixed(3), ship: S.cg.sh.st,
    ...(() => { const a = [vis(cg3.astro) ? (cg3.astro.userData._fa ?? 1) : brH ? (BRK.h.scene.userData._fa ?? 1) : 0, cl(CREW_BOARD['Cargo Manager']) ? BD.root.userData._fa : 0]; return { cmA: +(a[0] + a[1]).toFixed(4), cmFull: a.filter(x => x >= .999).length }; })() }; }
const BC = { w: 0, tb: -1, lx: 0, ly: 0, lz: 0, k: 1, ph: 'off' };
const CAMLOOK = { lx: 0, ly: 0, lz: 0, k: 1 };

// ===== Pinch / wheel zoom (Jacob 2:48): persistent user scale on station framing. Not reset by site/board/cards.
const ZOOM = { z: 1, ox: 0, oz: 0, min: 0.42, max: 1.0, pinching: false };
function zoomClamp(z) {
  // Never clip into/under ground: camera height ≥ 2.8 m at current lookY / station k.
  const ly = CAMLOOK.ly || 0, elev = THREE.MathUtils.degToRad(CAM.elev || 18);
  const dist = camera.userData.dist || 20;
  const kBase = Math.max(0.25, (CAMLOOK.k || 1) / Math.max(1e-6, ZOOM.z || 1));
  const minH = 2.8;
  const minZByGround = (minH - ly) / Math.max(1e-3, dist * kBase * Math.sin(elev));
  const minZ = Math.max(ZOOM.min, Math.min(ZOOM.max, minZByGround));
  return clamp(z, minZ, ZOOM.max);
}
function zoomApply(factor, sx, sy) {
  const before = ZOOM.z;
  const z1 = zoomClamp(before * factor);
  if (Math.abs(z1 - before) < 1e-5) return;
  // Keep the ground point under (sx,sy) stable by shifting look XZ.
  const ly = CAMLOOK.ly || 0;
  const e = THREE.MathUtils.degToRad(CAM.elev || 18);
  const vt = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const ndcX = (sx / W) * 2 - 1, ndcY = -(sy / H) * 2 + 1;
  const hitAt = (zMul) => {
    const kk = Math.max(0.05, (CAMLOOK.k / Math.max(1e-6, before)) * zMul);
    const d = (camera.userData.dist || 20) * kk;
    const lx = CAMLOOK.lx, lz = CAMLOOK.lz;
    const eye = { x: lx, y: ly + d * Math.sin(e), z: lz + d * Math.cos(e) };
    // Camera looks at (lx,ly,lz); build a rough ray through NDC (same elev framing).
    const forward = { x: lx - eye.x, y: ly - eye.y, z: lz - eye.z };
    const fl = Math.hypot(forward.x, forward.y, forward.z) || 1;
    forward.x /= fl; forward.y /= fl; forward.z /= fl;
    const rx = forward.z, rz = -forward.x; // right ≈ horizontal cross with up
    const rl = Math.hypot(rx, rz) || 1;
    const right = { x: rx / rl, y: 0, z: rz / rl };
    const up = {
      x: right.y * forward.z - right.z * forward.y,
      y: right.z * forward.x - right.x * forward.z,
      z: right.x * forward.y - right.y * forward.x,
    };
    const dir = {
      x: forward.x + right.x * ndcX * vt * camera.aspect + up.x * ndcY * vt,
      y: forward.y + right.y * ndcX * vt * camera.aspect + up.y * ndcY * vt,
      z: forward.z + right.z * ndcX * vt * camera.aspect + up.z * ndcY * vt,
    };
    const dl = Math.hypot(dir.x, dir.y, dir.z) || 1;
    dir.x /= dl; dir.y /= dl; dir.z /= dl;
    if (Math.abs(dir.y) < 1e-5) return null;
    const tHit = (ly - eye.y) / dir.y; if (tHit < 0) return null;
    return { x: eye.x + dir.x * tHit, z: eye.z + dir.z * tHit };
  };
  const p0 = hitAt(before);
  ZOOM.z = z1;
  const p1 = hitAt(z1);
  if (p0 && p1) { ZOOM.ox += p0.x - p1.x; ZOOM.oz += p0.z - p1.z; }
}
// Sim boarding phase (Director 10:55): Launch tap / auto-launch → sh.st 'board' (sh.t0 = its start, shifted by cgShift like every sh timestamp); at
// sh.t0 + BOARD_SEC the existing launch starts (burn, sale at +launchSec, away, land). BOARD_SEC is a constant of the art timing (not of the GLB load),
// so the sim, offline catch-up and reload never depend on the art: lead-in (camera ease-in) + last flying climber inside + hold + ease-out.
const BOARD_INSIDE = { Crew_1: 47.79, Crew_2: 51.19, Crew_3: 54.59, Crew_4: 57.99 };   // crew_boarding.glb extras.inside_hatch_s (checked on load)
const BOARD_FLY = CREW.filter(c => c.board);   // every climber in the clip; flyCrew() chooses who is visible this trip
const ACC = createAccess(THREE);
const TW = createLv10Tower(THREE);
const CT = createControlTower(THREE, {   // airlock walk-in: the male crew rig (Crew_2, as the crew van) + the in-game crew_walk_to_pad
  crewTemplate: () => WK.stash && WK.stash.getObjectByName('Crew_2'), walkClip: () => BD.acts.crew_walk_to_pad && BD.acts.crew_walk_to_pad.getClip() });
// --- gc/ship-upgrade (begin) ---
const SU = createShipUpgrade(THREE);
const MZ = createPadMechazilla(THREE);   // gc/mechazilla
const BST = createBooster(THREE);        // gc/mechazilla
const HS = createHallStack(THREE);       // door60 r3 hall-stack (off unless ?hallstack=1|play and bay Lv30)
function shipBayFull() {   // gc/mechazilla: block a new ship upgrade when BAY spots are taken (2/2 at Lv20). If BAY isn't loaded, don't block.
  if (typeof BAY === 'undefined' || !BAY) return false;
  if (!(S.bay && typeof S.bay === 'object')) return false;
  try {
    if (typeof BAY.upgradeBlockReason === 'function') return !!BAY.upgradeBlockReason();
    if (typeof BAY.slotsUsed !== 'function' || typeof BAY.info !== 'function') return false;
    const inf = BAY.info();
    return !!(inf && inf.slots > 0 && inf.slotsUsed >= inf.slots);
  } catch (e) { return false; }
}
function shipUpgradeLocked() {
  if (shipUpgradeBusy(S) || SU.T.carrying) return true;
  if (!(S.cg && S.cg.sh && S.cg.sh.st === 'pad')) return true;
  if (shipBayFull()) return true;
  return !shipUpgradeStaffed(S, shipLvNow() + 1);
}
function shipUpgradeLockReason() {
  if (shipUpgradeBusy(S) || SU.T.carrying) return 'The ship is at the Shipyard';
  if (!(S.cg && S.cg.sh && S.cg.sh.st === 'pad')) return 'Dock the ship to upgrade it';
  if (shipBayFull()) {
    const r = (typeof BAY !== 'undefined' && BAY && typeof BAY.upgradeBlockReason === 'function') ? BAY.upgradeBlockReason() : '';
    return r || 'Bay full';
  }
  return shipUpgradeShortfallText(S, shipLvNow() + 1) || 'Locked';
}
function shipUpgradeLaunchReason() { return 'Ship is at the Shipyard'; }
// ring economy (spec ring_economy.md, locked 11/21): each ship upgrade spends 1 rack ring (both ships share S.shipLv). Card copy only, never the HUD.
function shipUpgradeRingWait() { return !!(shipUpgradeBusy(S) && S.upg.rn > 0 && !S.upg.ring && SU.T.ready && (() => { const e = suEnv(); return (nowMs() - S.upg.t0) / 1000 >= SU.schedule(e.padX, e.bayX, S.upg.workSec > 0 ? +S.upg.workSec : WORK_SEC_DEFAULT).tWork0; })()); }
function shipUpgradeRingNote() { return (S.bay && S.bay.rings > 0) ? 'Needs 1 ring' : 'Need 1 more ring'; }
function shipUpgradeLockSub() { const r = shipUpgradeLockReason(); return shipUpgradeRingWait() ? r + '\nWaiting for rings' : r; }
function suEnv() {
  const y0 = cg3.shipY0 != null ? cg3.shipY0 : 0;
  const home = SU.T.shipHome;
  const onSeat = !!(cg3.ship && SU.T.seat && cg3.ship.parent === SU.T.seat);
  const restParent = onSeat ? (SU.T.dockParent || cg3.padArt || null) : (cg3.ship && cg3.ship.parent);
  const rest = home
    ? { x: home.x, y: home.y, z: home.z, parent: home.parent && home.parent !== SU.T.seat ? home.parent : restParent }
    : (cg3.ship ? { x: cg3.ship.position.x, y: y0, z: cg3.ship.position.z, parent: restParent } : { x: 0, y: y0, z: PATH_Z });
  const padWorld = cg3.ship && !SU.T.carrying && cg3.ship.parent ? (() => { const v = new THREE.Vector3(); cg3.ship.getWorldPosition(v); return v; })() : null;
  let padX = padWorld ? padWorld.x : (PX + ((CPH.pad && CPH.pad.ship && CPH.pad.ship[0]) || 0));
  const padZ = padWorld ? padWorld.z : ((CPH.pad && CPH.pad.ship && CPH.pad.ship[1]) != null ? CPH.pad.ship[1] : PATH_Z);
  // Lv10+ the ship sits on the tower mount (east face world x 653, y 9.6). The ST body
  // overhangs 12.58 m west of its root, and the crawler apron (top y 0.29) runs x 661–697.
  // Root x 674 keeps the whole body on that apron and clear of the mount. Lv1–9 stays on
  // the ship (pad deck y 0.25 under Ship_Center, trail y 0 everywhere else).
  const tower = !!(typeof padTowerWanted === 'function' && padTowerWanted() && MZ && MZ.T && MZ.T.ready && MZ.T.root && MZ.T.root.visible);
  if (tower && padX < PX + 34) padX = PX + 34;
  const laneY = tower ? 0.29 : 0;
  const padDeckY = tower ? null : 0.25;
  const mountY = tower ? mzShipMountY() : null;
  return { ship: cg3.ship, shipY0: y0, padX, padZ, bayX: (typeof CFG.shipyardCrawlerStopX === 'number' ? CFG.shipyardCrawlerStopX : BAY_X), laneY, padDeckY, tower, mountY, rest };
}
function tickShipUpgrade(t = nowMs()) {
  t = yardClock(t);
  const env = suEnv();
  sySyncBuildStack();
  if (!SU.T.ready) return null;
  if (HS && HS.driving()) return { ph: 'hallstack' };   // hall-stack driver owns the ST pose
  if (!shipUpgradeBusy(S)) { SU.idle(env); return { ph: 'idle' }; }
  const work = S.upg.workSec > 0 ? +S.upg.workSec : WORK_SEC_DEFAULT;
  const sch = SU.schedule(env.padX, env.bayX, work);
  let u = Math.max(0, (t - S.upg.t0) / 1000);
  if (S.upg.rn > 0 && !S.upg.ring && u >= sch.tWork0) {   // ring economy: the work phase stacks 1 rack ring; with an empty rack the ship waits in the bay
    const r = BAY.pullRing(S.upg.t0 + sch.tWork0 * 1000, t);
    if (r == null) u = sch.tWork0;   // 'Waiting for rings': held at the work start, the waiting time never burns the stack / work time
    else { S.upg.ring = 1; S.upg.t0 = Math.max(S.upg.t0, r - sch.tWork0 * 1000); u = Math.max(0, (t - S.upg.t0) / 1000); save(); UPK.k = ''; upUI(); }
  }
  if (u >= sch.tWork0 && !S.upg.applied && !(S.upg.rn > 0 && !S.upg.ring)) {
    S.upg.applied = 1;
    const from = S.upg.fromLv | 0;
    if (shipLvNow() === from) S.shipLv = from + 1;
    save(); UPK.k = ''; upUI(); hud();
    popAtBuy(`Hold ${holdCap()} · ${shipSeats()} seats`);
    logU('upgrade', `Ship Lv ${S.shipLv + 1}: hold ${holdCap()}, seats ${shipSeats()}, ${shipEngines()} engines`);
  }
  if (u >= sch.tEnd && !(S.upg.rn > 0 && !S.upg.ring)) {
    SU.idle(env);
    S.upg = { t0: 0 };
    save(); UPK.k = ''; upUI(); hud();
    return { ph: 'idle', done: 1, u, sch };
  }
  const pose = SU.poseAt(u, sch, env);
  return Object.assign({ sch }, pose || {});
}
function syncHallStack(lv) {
  const bayLv = lv != null ? lv : (typeof BAY !== 'undefined' && BAY && BAY.lvNow ? BAY.lvNow() : 1);
  const hall = (typeof SYV !== 'undefined' && SYV && SYV.hall) || null;
  HS.sync({ QD, loader, scene, bayLv, SU, BST, hall, playClip: (typeof syPlayClip === 'function') ? syPlayClip : null });
  window.__ps3d.hallStack = HS.info();
}
function loadShipUpgrade() {
  const bayX = (typeof CFG.shipyardCrawlerStopX === 'number' ? CFG.shipyardCrawlerStopX : BAY_X);
  SU.load(loader, scene, bayX, PATH_Z, (info) => {
    window.__ps3d.st10b = info;
    tickShipUpgrade(nowMs());
    loadBooster();   // gc/mechazilla: cradle parents to ST-10B drive origin
    syncHallStack();
  });
}
// PAD_TOWER_LV (10): ship-sized elevator/arm tower. PAD_MZ_LV (20): chopsticks, catch, stack, r2t2 crane-in-GLB, tall camera. Control Tower stays at 20. Below PAD_TOWER_LV the pad is unchanged (1720 ladder).
function padTowerWanted() { return QD.get('mz') === '1' || padLvNow() >= PAD_TOWER_LV; }   // load / show the ship or MZ tower and board via elevator+arm
function padMzWanted() { return QD.get('mz') === '1' || padLvNow() >= PAD_MZ_LV; }   // chopsticks / catch / stack / r2t2-only bits
function padTowerSrcNow() { return padTowerSrc(padLvNow(), { forceMz: QD.get('mz') === '1' }); }
function padUsesLegacyTower(lv = padLvNow()) { return padUsesTower(lv) && !padTowerWanted(); }   // pre-ship-tower A&A crew tower only below PAD_TOWER_LV (never at 10+ once the ship tower is in)
function boosterWanted() {   // 'st10b' | 'pad' | null. Economy/unlock: S.bay.own.booster (gc2/bay-upgrades). QA: ?booster=1|st10b|pad
  const q = QD.get('booster');
  if (q === 'pad') return 'pad';
  if (q === '1' || q === 'st10b') return 'st10b';
  if (S.bay && S.bay.own && S.bay.own.booster) return 'st10b';
  return null;
}
function padMzLegacyCtx() {   // live roots for the visibility-only hide in pad_mechazilla.mjs
  const st = S.cg && S.cg.sh && S.cg.sh.st;
  return {
    padArt: cg3.padArt || null,
    towerRoot: (TW.T && TW.T.root) || null,
    receptacle: (TW.T && TW.T.receptacle) || null,
    accRoot: (ACC.A && ACC.A.root) || null,
    ship: cg3.ship || null,
    shipState: st || null,
  };
}
function applyCrewLadderVisible() {   // visibility only; never edit hull / Ship_Placeholder materials
  const show = !padUsesTower();
  if (ACC.A && ACC.A.root) setLadderVisible(ACC.A.root, show);
  const isPadLadder = (o) => {
    const n = o.name || '';
    if (!n || /Landing_Leg/i.test(n)) return false;
    return /^LadderStage_/.test(n) || n === 'Ladder_FootPlate' || n === 'Ladder_Sleeve' || n === 'Ladder_Foot' || n === 'PackRoot' || n === 'Rails' || (/^Ladder/i.test(n));
  };
  const isShipLadder = (o) => {
    const n = o.name || '';
    if (!n || /Landing_Leg/i.test(n) || n === 'Landing_Legs') return false;
    return /^LadderStage_/.test(n) || n === 'Ladder_FootPlate' || n === 'Ladder_Sleeve' || n === 'Ladder_Foot' || /^Ladder/i.test(n);
  };
  const setIn = (root, pred, on) => { if (!root) return; root.traverse((o) => { if (pred(o) && (o.isMesh || o.isInstancedMesh || o.isGroup)) o.visible = on; }); };
  if (show) {
    setIn(ACC.A && ACC.A.root, isPadLadder, true);
    setIn(cg3.padArt, isPadLadder, true);
    setIn(cg3.ship, isShipLadder, true);
    return;
  }
  const foot = cg3.padArt && cg3.padArt.getObjectByName('Ladder_Foot');
  if (foot) foot.visible = false;
  setIn(ACC.A && ACC.A.root, isPadLadder, false);
  setIn(cg3.padArt, isPadLadder, false);
  setIn(cg3.ship, isShipLadder, false);
}
const _mzFramePts = [];
const _mzFrameBox = new THREE.Box3();
function mzFramePts() {   // visible tower + ship + booster mesh boxes; skip kilometre-wide ground
  _mzFramePts.length = 0;
  const push = (o) => {
    if (!o) return;
    o.updateWorldMatrix(true, true);
    o.traverse((m) => {
      if (!m.isMesh || !m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) return;
      for (let n = m; n; n = n.parent) if (n.visible === false) return;
      const pos = m.geometry.attributes.position, mw = m.matrixWorld, v = _mzCamTmp.v;
      // Skip kilometre-wide ground / terrain patches (keep the pad slab and tower).
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      const wx = Math.abs(bb.max.x - bb.min.x) * (m.scale ? Math.abs(m.scale.x) : 1);
      const wz = Math.abs(bb.max.z - bb.min.z) * (m.scale ? Math.abs(m.scale.z) : 1);
      if (wx > 400 || wz > 400) return;
      // Real surface verts, not AABB corners (those sit in empty space in front of a tall tower and drag the look-at into the ground).
      const stride = Math.max(1, Math.floor(pos.count / 48));
      for (let i = 0; i < pos.count; i += stride) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mw);
        if (v.y < -0.5) continue;
        _mzFramePts.push(v.x, v.y, v.z);
      }
    });
  };
  const skipDeck = MZ && MZ.T && MZ.T.src && MZ.T.src.kind === 'lv10';
  const deckName = (n) => n && (n.name === 'Mount' || n.name === 'Mount_Turntable' || n.name === 'MZ_Crawler_Apron');
  const pushTower = (o) => {
    if (!o) return;
    o.updateWorldMatrix(true, true);
    o.traverse((m) => {
      if (!m.isMesh || !m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) return;
      for (let n = m; n; n = n.parent) {
        if (n.visible === false) return;
        if (skipDeck && deckName(n)) return;   // Lv10: frame the tower + ship, not the pad deck / crawler apron
      }
      const pos = m.geometry.attributes.position, mw = m.matrixWorld, v = _mzCamTmp.v;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox;
      const wx = Math.abs(bb.max.x - bb.min.x) * (m.scale ? Math.abs(m.scale.x) : 1);
      const wz = Math.abs(bb.max.z - bb.min.z) * (m.scale ? Math.abs(m.scale.z) : 1);
      if (wx > 400 || wz > 400) return;
      const stride = Math.max(1, Math.floor(pos.count / 48));
      for (let i = 0; i < pos.count; i += stride) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mw);
        if (v.y < -0.5) continue;
        _mzFramePts.push(v.x, v.y, v.z);
      }
    });
  };
  if (MZ && MZ.T && MZ.T.ready && MZ.T.root) {
    if (skipDeck) pushTower(MZ.T.root);
    else push(MZ.T.root);
  }
  if (cg3 && cg3.ship) push(cg3.ship);
  if (BST && BST.T && BST.T.booster && BST.T.booster.visible) push(BST.T.booster);
  return _mzFramePts;
}
const _mzCamTmp = { mc: null, v: new THREE.Vector3() };
function applyPadMzCam() {   // same 18° look direction as PAD_MZ_CAM.ct; distance from the real tower+stacked-ship box so they fill 70–75% of the HUD–label band, centred, across aspects
  const C = SITECAM[PADI]; if (!C || !camera.userData.dist) return;
  if (!padTowerWanted()) return;
  const ov = PAD_MZ_CAM;
  const e = THREE.MathUtils.degToRad(CAM.elev);
  const vt = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  let lx = SX[PADI] + ov.ct.x, ly = ov.ct.y, lz = ov.ct.z;
  const bd = (typeof band === 'function') ? band() : null;
  const bandTop = (bd && (bd.bot - bd.top) > 60) ? bd.top : 0;
  const bandBot = (bd && (bd.bot - bd.top) > 60) ? bd.bot : H;
  const bandH = Math.max(1, bandBot - bandTop);
  const bandMid = (bandTop + bandBot) / 2;
  const target = (ov.fill > 0 && ov.fill < 1) ? ov.fill : 0.725;
  const applyFallback = () => {
    const fw = ov.frame_w || 210;
    let d = (fw / 2) / (vt * camera.aspect);
    const fh = ov.frame_h > 0 ? ov.frame_h : 0;
    if (fh) {
      const hk = (bd && (bd.bot - bd.top) > 60) ? (H / 2) / ((bd.bot - bd.top) / 2) : 1;
      d = Math.max(d, hk * (fh / 2) / vt);
    }
    const kind = (MZ.T && MZ.T.src && MZ.T.src.kind) || padTowerSrcNow().kind;
    const restSrc = kind === 'lv10' ? 'lv10' : 'mz';
    SITECAM[PADI] = { k: d / camera.userData.dist, dx: ov.ct.x, dz: ov.ct.z, ly: ov.ct.y, ct: true, d, fw, fh, ov: restSrc === 'lv10' ? 'pad-lv10' : 'mz-r2t2', rest: restSrc, mz: kind === 'r2t2', tower: true };
    window.__ps3d.padRest = { src: restSrc, kind, ct: [ov.ct.x, ov.ct.y, ov.ct.z], frame_w: fw, frame_h: fh || undefined };
  };
  const pts = mzFramePts();
  if (pts.length < 24) { applyFallback(); return; }
  if (!_mzCamTmp.mc) _mzCamTmp.mc = camera.clone();
  const mc = _mzCamTmp.mc, pv = _mzCamTmp.v;
  mc.fov = camera.fov; mc.aspect = camera.aspect; mc.near = camera.near; mc.far = camera.far;
  mc.updateProjectionMatrix();
  const project = (d, lx, ly, lz) => {
    mc.position.set(lx, ly + d * Math.sin(e), lz + d * Math.cos(e));
    mc.lookAt(lx, ly, lz);
    mc.updateMatrixWorld();
    let yMin = Infinity, yMax = -Infinity, xMin = Infinity, xMax = -Infinity, n = 0;
    for (let i = 0; i < pts.length; i += 3) {
      pv.set(pts[i], pts[i + 1], pts[i + 2]).project(mc);
      if (pv.z < -1 || pv.z > 1) continue;
      const x = (pv.x + 1) / 2 * W, y = (1 - pv.y) / 2 * H;
      if (y < yMin) yMin = y; if (y > yMax) yMax = y;
      if (x < xMin) xMin = x; if (x > xMax) xMax = x;
      n++;
    }
    const span = n ? (yMax - yMin) : 0;
    return { n, yMin, yMax, xMin, xMax, span, fill: span / bandH, midY: (yMin + yMax) / 2, midX: (xMin + xMax) / 2 };
  };
  const fitD = (lx, ly, lz) => {
    let lo = 80, hi = 1200, d = 400;
    for (let i = 0; i < 22; i++) {
      d = (lo + hi) / 2;
      const pr = project(d, lx, ly, lz);
      if (!pr.n) { hi = d; continue; }
      if (pr.fill > target) lo = d; else hi = d;   // fill too big → d too small → search farther
    }
    d = (lo + hi) / 2;
    for (let i = 0; i < 18; i++) {   // 375×667 must still fit whole in the band
      const pr = project(d, lx, ly, lz);
      if (pr.n && pr.yMin >= bandTop + 2 && pr.yMax <= bandBot - 2) break;
      d *= 1.05;
      if (d > 1600) break;
    }
    return d;
  };
  let d = fitD(lx, ly, lz);
  for (let i = 0; i < 6; i++) {   // centre in the band; keep the 18° / −Z look direction, slide the look-at, then re-fit distance
    const pr = project(d, lx, ly, lz);
    if (!pr.n) break;
    const mPerPxY = (2 * d * vt) / H;
    const mPerPxX = (2 * d * vt * camera.aspect) / W;
    ly -= (pr.midY - bandMid) * mPerPxY;
    lx += (pr.midX - (W / 2)) * mPerPxX;
    d = fitD(lx, ly, lz);
  }
  const pr = project(d, lx, ly, lz);
  const fw = 2 * d * vt * camera.aspect, fh = 2 * d * vt;
  const kind = (MZ.T && MZ.T.src && MZ.T.src.kind) || padTowerSrcNow().kind;
  const restSrc = kind === 'lv10' ? 'lv10' : 'mz';
  SITECAM[PADI] = { k: d / camera.userData.dist, dx: lx - SX[PADI], dz: lz, ly, ct: true, d, fw, fh, ov: restSrc === 'lv10' ? 'pad-lv10' : 'mz-r2t2', rest: restSrc, mz: kind === 'r2t2', tower: true, fill: pr.fill };
  window.__ps3d.padRest = {
    src: restSrc, kind, lv: padLvNow(),
    ct: [+(lx - SX[PADI]).toFixed(3), +ly.toFixed(3), +lz.toFixed(3)],
    frame_w: +fw.toFixed(2), frame_h: +fh.toFixed(2),
    fill: +pr.fill.toFixed(4),
    band: [+bandTop.toFixed(1), +bandBot.toFixed(1)],
    proj: { top: +pr.yMin.toFixed(1), bot: +pr.yMax.toFixed(1) },
  };
}
function mzBoardingOn() { return padTowerWanted() && MZ && MZ.T && MZ.T.ready && MZ.T.root && MZ.T.root.visible; }
function mzStackOn() {   // ship stacked on the booster (catch set-down, or booster already on the turntable). Lv10-19 has no stack clip / chopsticks.
  if (!padMzWanted()) return false;
  if (MZ && MZ.T && MZ.T.data && MZ.T.data.hasStackBoard === false) return false;
  const tt = MZ && MZ.T && MZ.T.nodes && MZ.T.nodes.Mount_Turntable;
  return !!(BST && BST.T && BST.T.booster && tt && BST.T.booster.parent === tt);
}
// Lv20+ with an owned booster: load on the mount, then chopsticks stack, then crew board at stacked height, then launch.
function mzWantStackLaunch() {
  return !!(typeof padMzWanted === 'function' && padMzWanted()
    && S && S.bay && S.bay.own && S.bay.own.booster
    && MZ && MZ.T && MZ.T.ready
    && MZ.T.acts && MZ.T.acts.Catch_Lift_Swing_SetDown
    && BST && BST.T && BST.T.ready && BST.T.booster);
}
function mzStackSec() {
  const d = MZ && MZ.T && MZ.T.data && MZ.T.data.catchSec;
  if (d > 0) return d;
  const c = MZ && MZ.consts && MZ.consts.MZ_CATCH_SEC;
  return c > 0 ? c : 43;
}
function mzKeepBoosterOnPad() {
  const sh = S.cg && S.cg.sh;
  if (!sh) return false;
  if (sh.st === 'stack') return mzWantStackLaunch();
  return !!(sh.stk && (sh.st === 'board' || sh.st === 'launch'));
}
function mzCargoBlocked() {            // never start (or keep) a pad load while stacked / stacking
  const sh = S.cg && S.cg.sh;
  if (!sh) return false;
  if (sh.st === 'stack') return true;
  return !!(typeof mzStackOn === 'function' && mzStackOn());
}
function mzUpdateStack(tb) {           // existing chopsticks art, no new crane: lift the hull mount → booster Ship_Seat over catchSec
  if (!MZ || !MZ.T || !MZ.T.ready || !cg3 || !cg3.ship) return null;
  const ship = cg3.ship;
  const dur = mzStackSec();
  const u = Math.max(0, Math.min(1, (+tb || 0) / Math.max(1e-6, dur)));
  const k = u * u * (3 - 2 * u);
  const y0 = mzShipMountY();
  const y1 = (mzStackOn() ? mzShipSeatY() : 64.422);
  if (!cg3._mzStackPose) {
    if (MZ.followShip) MZ.followShip(ship);
    cg3._mzStackPose = { x: ship.position.x, z: ship.position.z, qx: ship.quaternion.x, qy: ship.quaternion.y, qz: ship.quaternion.z, qw: ship.quaternion.w };
  }
  // Chopsticks stay at board rest (bind / retracted) for the whole slide. Do not pose the
  // catch lift — that clip reaches toward the ship. Snap to stacked board rest at the end.
  if (u >= 0.99) { if (MZ.poseBoard) MZ.poseBoard(0, true); }
  else if (MZ.poseBoard) MZ.poseBoard(0, false);
  const y = y0 + (y1 - y0) * k;
  const P = cg3._mzStackPose;
  ship.position.set(P.x, y, P.z);
  ship.quaternion.set(P.qx, P.qy, P.qz, P.qw);
  const tt = MZ.T.nodes && MZ.T.nodes.Mount_Turntable;
  if (tt && BST && BST.placeOnTurntable && y >= Math.min(y1 - 0.5, y0 + 40)) BST.placeOnTurntable(tt);
  if (u >= 0.99 && mzStackOn()) mzPlaceStackedShip();
  else ship.updateMatrixWorld(true);
  return { u, y: +ship.position.y.toFixed(3), stacked: mzStackOn() };
}
function applyPadMz() {   // show the ship tower at PAD_TOWER_LV+ or the r2t2 Mechazilla at PAD_MZ_LV+ / ?mz=1.
  const on = padTowerWanted();
  const src = padTowerSrcNow();
  const hook = () => {
    if (MZ.T.ready) MZ.setPadLv(padLvNow());
    MZ.applyLegacyHide(padMzLegacyCtx(), on);
    if (on) {
      if (cg3.ship && MZ.T.ready && MZ.followShip(cg3.ship)) {
        const y = +cg3.ship.position.y.toFixed(4);
        if (y > 5) cg3.mzMountY = y;   // ignore a pre-track cache of shipY0 (0)
      }
      applyPadMzCam();
      mzSyncPadCargo();
    } else {
      if (cg3) cg3.mzMountY = null;
      if (typeof padRestApply === 'function') { try { padRestApply(); } catch (e) {} }
      mzSyncPadCargo();
    }
    window.__ps3d.padMz = Object.assign(MZ.T.ready ? MZ.info() : { ready: false, visible: false }, { legacyHide: MZ.legacyInfo(), wanted: on, src });
  };
  if (on && cg3.padArt) {
    if (MZ.T.loading) {   // an in-flight fetch will swap itself if _wantSrc changes
      MZ.T._wantSrc = src;
      hook();
    } else {
      const have = MZ.T.ready && MZ.T.src && MZ.T.src.url;
      if (have && have !== src.url) MZ.unloadTower();
      if (!MZ.T.ready && !MZ.T.failed && !MZ.T.loading) {
        hook();
        MZ.load(loader, cg3.padArt, (info) => {
          MZ.setActive(true);
          MZ.setPadLv(padLvNow());
          const skirt = cg3.ship && (cg3.ship.getObjectByName('Aft_Skirt_Module') || cg3.ship.getObjectByName('Aft_Skirt') || cg3.ship.getObjectByName('Aft_Skirt_Seat'));
          if (skirt) MZ.bindLegs(skirt);
          if (cg3.hatchMx && cg3.hatchClips) MZ.bindHatch(cg3.hatchMx, cg3.hatchClips);
          hook();
        }, undefined, src);
      } else if (MZ.T.ready) { MZ.setActive(on); hook(); }
      else hook();
    }
  } else if (MZ.T.ready) { MZ.setActive(on); hook(); }
  else hook();
}
function loadBooster() {
  if (!SU.T || !SU.T.root) return;
  if (!BST.T.ready && !BST.T.failed && !BST.T.loading) {
    BST.load(loader, scene, SU.T.root, (info) => { window.__ps3d.booster = info; syncBooster(); });
    return;
  }
  syncBooster();
}
function syncBooster() {
  if (HS && HS.driving()) return;   // sequence drives cradle / collar / sections; don't reseat the r2 booster
  if (!BST.T.ready) return;
  if (typeof mzKeepBoosterOnPad === 'function' && mzKeepBoosterOnPad()) {
    const tt = MZ && MZ.T && MZ.T.nodes && MZ.T.nodes.Mount_Turntable;
    if (tt && BST.placeOnTurntable) BST.placeOnTurntable(tt);
    window.__ps3d.booster = Object.assign(BST.info(), { want: 'pad', mode: BST.T.mode });
    return;
  }
  const want = boosterWanted();
  const goal = want || 'hidden';
  // gc/cradle6: a live pad -> ST-10B return plays the r6 collar seat-in (BST.tick); load / reload seats closed.
  if (BST.T.mode !== goal) BST.sync({ show: !!want, mode: want || 'st10b', st10b: SU.T && SU.T.root, pad: cg3.padArt, animate: BST.T.mode === 'pad' });
  window.__ps3d.booster = Object.assign(BST.info(), { want, mode: BST.T.mode });
  if (!window.__ps3d.boosterCollar) window.__ps3d.boosterCollar = { info: () => BST.info().collar, seatInAt: BST.seatInAt, pose: BST.poseCollar, consts: BST.consts };   // QA
}
// --- gc/ship-upgrade (end) ---
// Launch Pad level: Lv1–Lv9 keep the 1720 ladder; from PAD_TOWER_LV (10) the ship-tower elevator and arm replace that boarding path;
// Lv20 adds the Control Tower (east of the pad). Default 1. ?padlv=N (dev QA, read from QD like ts) or S.padLv (clamped 1..20). Bought on the Launch Pad upgrade card (padUp, buyPad).
function padLvNow() {
  const q = QD.get('padlv');  // QA flag: read from QD (Q is stripped except rm)
  if (q != null && q !== '' && isFinite(+q) && +q >= 1) return Math.max(1, Math.min(PAD_UP.max, Math.floor(+q)));
  const n = Math.floor(+S.padLv);
  return n >= 1 ? Math.min(PAD_UP.max, n) : 1;
}
function padUsesTower(lv = padLvNow()) { return (lv | 0) >= 10; }
function padUsesControlTower(lv = padLvNow()) { return (lv | 0) >= 20; }
// Launch Pad upgrade card (Jacob 11/10 8:57, GD): Lv1 → Lv10, the launch tower replaces the ladder at Lv10. Same price curve as the other level
// cards (econCost: cost0 × costGrowth^(lv−1)) through the official Lv9→Lv10 price. Lv11–Lv20: each next price is the previous × PAD_PRICE_GROWTH_AFTER_10 (1.25), starting from that Lv9→Lv10 price. Levels 11–19 have no new perks; the Control Tower appears at Lv20.
const PAD_LAUNCH_TOWER_LV = 10;        // keep the Lv10 teaser and perk exactly as they are
const PAD_PRICE_GROWTH_AFTER_10 = 1.25;
const PAD_UP = { cost0: CFG.econ.p2Prices.pad, costGrowth: 1.6, max: 20 };
function padCost() {
  const lv = padLvNow();
  if (lv < PAD_LAUNCH_TOWER_LV) return econCost(PAD_UP, lv);
  // From current lv (10..19) to lv+1: start at the official Lv9→Lv10 price, then ×1.25 per step, rounding each level.
  let c = econCost(PAD_UP, PAD_LAUNCH_TOWER_LV - 1);
  for (let i = 0; i < lv - (PAD_LAUNCH_TOWER_LV - 1); i++) c = Math.round(c * PAD_PRICE_GROWTH_AFTER_10);
  return c;
}
const padUpLocked = () => !(S.cg && S.cg.sh && S.cg.sh.st === 'pad' && !S.cg.sh.req && !(S.wk && S.wk.go > 0));   // ship on the pad, no launch queued, no crew walking out: a trip never swaps ladder ↔ tower mid-sequence
function setPadLv(lv) {
  S.padLv = Math.max(1, Math.min(PAD_UP.max, lv | 0));
  if (WK) WK.mzApproach = null;
  applyPadTower();
  applyControlTower();
  applyPadMz();
}
function applyPadTower() {
  const on = padUsesLegacyTower();   // do not load or activate the A&A crew tower once MZ boarding is wanted
  if (on && cg3.padArt && !TW.T.ready && !TW.T.failed) TW.load(loader, cg3.padArt, cg3.ship, (info) => {
    setLadderVisible(ACC.A.root, false);
    window.__ps3d.lv10tower = Object.assign(TW.info(), { url: TOWER_URL, padLv: padLvNow() });
  });
  TW.setActive(on && TW.T.ready);
  if (ACC.A.root) setLadderVisible(ACC.A.root, !padUsesTower());   // ladder still hides at Lv10+; independent of the A&A tower
  if (TW.T.receptacle) TW.T.receptacle.visible = !!(on && TW.T.ready);
}
function applyControlTower() {
  const on = padUsesControlTower();
  if (on && cg3.padArt && !CT.T.ready && !CT.T.failed) CT.load(loader, cg3.padArt, (info) => {
    CT.setActive(padUsesControlTower());
    window.__ps3d.controlTower = Object.assign(CT.info(), { padLv: padLvNow() });
  });
  CT.setActive(on && CT.T.ready);
  if (CT.T.ready) window.__ps3d.controlTower = Object.assign(CT.info(), { padLv: padLvNow() });
}
function boardSec(sh) {   // lead-in + last flying climber inside + hold + ease-out. Pre-Habitat this is the old 4-crew BOARD_SEC.
  sh = sh || (S.cg && S.cg.sh) || null;
  // Freeze duration on the trip so leaving the pad / retargeting never shortens boarding into an instant launch.
  if (sh && sh.bsec > 0) return sh.bsec;
  const fly = flyCrew(sh); if (!BD.on || !fly.length) return 0;
  // Ship / MZ tower: TowerCrewBoard_Mount / _Stack clip length (measured; lv10 Mount is 68.5 s).
  if (padTowerWanted()) return mzBoardSeconds(fly.length, mzStackOn());
  if (padUsesLegacyTower()) return towerBoardSeconds(fly.length);
  // 1720 ladder: deploy, one climber at a time, stow, then launch. Nominal until the mesh rungs are read.
  if (ACC.A.ready || !ACC.A.failed) return accessSeconds(fly.length, ACC.A.rungs || null);
  let m = 0; for (const c of fly) { const ins = BOARD_INSIDE[c.board] || 0; if (ins > m) m = ins; }
  return BCAM.in + m + BCAM.hold + BCAM.out;
}
function boardOf(c = S.cg) { const s = c && c.sh; return s && s.st === 'board' ? { B: s.t0, id: c.launches + 1 } : null; }   // the boarding in progress
function deboardOf(c = S.cg) { const s = c && c.sh; return s && s.st === 'deboard' ? { B: s.t0, id: (c.launches || 0) } : null; }
function deboardSec(sh) {
  const fly = flyCrew(sh || (S.cg && S.cg.sh) || null);
  const n = Math.max(1, fly.length || tripFly(sh || (S.cg && S.cg.sh)) || CFG.crew0);
  if (padTowerWanted()) return mzDeboardSeconds(n, mzStackOn());
  if (padUsesLegacyTower()) return towerDeboardSeconds(n);
  if (!ACC.A.failed) return accessDeboardSeconds(n, ACC.A.rungs || null);
  return accessDeboardSeconds(n, null);
}

function crewPose(tb) {                // pure: tb seconds since the launch
  const C = BD.clips; let k = 0; while (k < C.length - 1 && tb >= C[k + 1].t0) k++;
  const c = C[k], a = BD.acts[c.name];
  if (BD.cur !== c.name) { BD.mx.stopAllAction(); a.play(); a.setEffectiveWeight(1); BD.cur = c.name; }
  a.time = clamp(tb - c.t0, 0, c.dur - 1e-4); BD.mx.update(0);
  const on = {}; for (const c of flyCrew(S.cg && S.cg.sh)) on[c.board] = 1;   // same clip; climbers who stay at the base are not drawn
  for (let i = 0; i < BD.n; i++) { const o = BD.crew[i]; o.visible = !!on[o.name] && tb < BD.inside[i]; }
}
// Lead-in: the crew timeline starts BD.pre (= the camera's ease-in, BCAM.in) after the launch, so the follow framing is reached before the first crew
// frame is drawn (every climber ≥ minPx from their first visible frame); clip timing relative to each other is unchanged.
const crewCamAt = (tb, o = BC) => BD.fc.at(tb - BD.pre, o), crewCamW = (tb) => BD.fc.w(tb - BD.pre), crewPoseB = (tb) => crewPose(tb - BD.pre);
const viewingPad = () => S.site === PADI && Math.abs(camX - PX) < 3 && !drag;
const ACC_KEY = { Miner: 'miner', 'Mine Driver': 'driver', Mechanic: 'mech', 'Cargo Manager': 'cm' };
const ACC_PFX = { miner: 'C3', driver: 'C4', mech: 'C1', cm: 'C2' };
function accessCrew2(p) {
  // Cargo Manager = breakroom handler GLB: Scene → Crew_2@(13.7,0.2,6.3) → C2_Root → C2_Hips.
  // Posing Scene left Crew_2's baked pad offset, so C2 floated ~14 m off the ladder (Jacob 2:44).
  return (p && p.obj && p.obj.getObjectByName && p.obj.getObjectByName('Crew_2')) || (p && p.root) || null;
}
function accessPrepHandler(p) {
  if (!p || !p.handler) return;
  const c2 = accessCrew2(p); if (!c2) return;
  // Stash once, then force-clear every frame: Handler_* clips rewrite Crew_2.position.
  if (c2.userData._accC2Pos == null) {
    c2.userData._accC2Pos = c2.position.clone();
    c2.userData._accC2Rot = c2.rotation.clone();
  }
  c2.position.set(0, 0, 0);
  c2.rotation.set(0, 0, 0);
}
function accessRestoreHandler(p) {
  if (!p || !p.handler) return;
  const c2 = accessCrew2(p); if (!c2 || c2.userData._accC2Pos == null) return;
  c2.position.copy(c2.userData._accC2Pos);
  if (c2.userData._accC2Rot) c2.rotation.copy(c2.userData._accC2Rot);
  delete c2.userData._accC2Pos; delete c2.userData._accC2Rot;
}
function accessPeople() {
  const out = [];
  for (const c of flyCrew(S.cg && S.cg.sh)) {
    const k = ACC_KEY[c.role], p = WK.people[k]; if (!p || !p.obj) continue;
    const pfx = ACC_PFX[k];
    accessPrepHandler(p);
    if (!p._accRest) {
      p._accRest = {};
      for (const name of ['Hips', 'Spine', 'Chest', 'Neck', 'Head']) {
        const b = p.obj.getObjectByName(pfx + '_' + name);
        if (b) p._accRest[name] = b.quaternion.clone();
      }
    }
    out.push({ obj: p.obj, pfx, rest: p._accRest, stand: p._accStand || null, mx: p.mx, acts: p.acts, handler: !!p.handler, key: p.key, root: p.root });
  }
  return out;
}
function accessAssertFeet(opts) {
  // Dev/QA only (?qa=1). Steps the full boarding timeline; must report zero violations.
  if (!ACC.A.ready || typeof ACC.assertBoardFeet !== 'function') return { ok: false, err: 'access not ready' };
  const hull = cg3.ship && cg3.ship.getObjectByName('Ship_Placeholder'); if (!hull) return { ok: false, err: 'no hull' };
  const people = accessPeople();
  for (const p of people) {
    if (p.obj.parent !== hull) { p.obj.updateWorldMatrix(true, false); hull.attach(p.obj); p.obj.position.y = 0; }
  }
  const r = ACC.assertBoardFeet(people, opts || {});
  window.__ps3d.accessFeetAssert = r;
  if (r.violations && r.violations.length) {
    for (const v of r.violations.slice(0, 40)) console.warn('accessFeet', v.id, 'tb=' + v.tb, v.mode, 'feetY=' + v.feetY, 'err=' + v.err, v.pos);
  } else {
    console.info('accessFeet OK maxErr=' + r.maxFeetErr + 'm samples=' + r.samples);
  }
  return r;
}
function accessUpdate(tb) {
  if (!ACC.A.ready) return;
  const hull = cg3.ship && cg3.ship.getObjectByName('Ship_Placeholder'); if (!hull) return;
  const people = accessPeople();
  for (const p of people) {
    if (p.obj.parent !== hull) {
      p.obj.updateWorldMatrix(true, false);
      hull.attach(p.obj);
      // Feet on pad/terrain in ship-local (ship origin at pad y=0). Drop any truck/breakroom height.
      p.obj.position.y = 0;
      p.stand = p.obj.position.clone();
      p.stand.y = 0;
      p.obj.userData._accStand = p.stand.clone();
    } else {
      p.stand = p.obj.userData._accStand || p.obj.position.clone();
      if (p.stand) p.stand.y = 0;
    }
  }
  const info = ACC.tick(tb, people);
  if (info) window.__ps3d.access1720 = { tb: +tb.toFixed(2), clip: +info.clip.toFixed(3), door: +info.door.toFixed(2), entry: +(info.entry || 0).toFixed(2), n: people.length, rungs: ACC.A.rungs.length, launch: +info.show.launch.toFixed(2) };
  for (const p of people) {
    if (p.mode === 'walk' && p.acts) {
      p.obj.userData._accHeld = 0;
      wkPlay(p, 'walk', Math.max(0, tb) * 0.85, true);
    } else if (p.acts) {
      for (const n in p.acts) p.acts[n].setEffectiveWeight(0);
      p.obj.userData._accHeld = 1;
    }
    // Re-clear Crew_2 bake after mixer/clip writes (Handler_* tracks).
    accessPrepHandler(WK.people[p.key] || p);
  }
  routeAccessPeople(people);
  // Boarding camera removed: sequence plays in-world; player camera stays put (bb0f753 swipe/station).
  BC.w = 0; BC.ph = 'off'; BC.tb = tb;
}
function accessUpdateDeboard(tb) {
  if (!ACC.A.ready || typeof ACC.tickDeboard !== 'function') return;
  const hull = cg3.ship && cg3.ship.getObjectByName('Ship_Placeholder'); if (!hull) return;
  const people = accessPeople();
  const homes = (typeof wkHomes === 'function') ? wkHomes() : null;
  const homeKey = { miner: 'miner', driver: 'driver', mech: 'mech', cm: 'cm' };
  hull.updateWorldMatrix(true, false);
  const shipW = new THREE.Vector3(); hull.getWorldPosition(shipW);
  for (const p of people) {
    // Stand = WK home translated into ship-local XZ (ship yaw≈0 on pad). Cap distance so walk-home stays on the pad.
    if (!p.obj.userData._accStand && homes && homeKey[p.key] && homes[homeKey[p.key]]) {
      const h = homes[homeKey[p.key]];
      const local = new THREE.Vector3(h[0] - shipW.x, 0, h[1] - shipW.z);
      // Keep walk-home on/near the pad apron (boarding reverse), not across the whole base in ship-local.
      const lim = 28;
      if (local.length() > lim) local.setLength(lim);
      p.obj.userData._accStand = local;
    }
    if (p.obj.parent !== hull) {
      p.obj.updateWorldMatrix(true, false);
      hull.attach(p.obj);
      if (!p.obj.userData._accStand) {
        p.obj.position.y = 0;
        p.stand = p.obj.position.clone(); p.stand.y = 0;
        p.obj.userData._accStand = p.stand.clone();
      } else {
        p.stand = p.obj.userData._accStand.clone(); p.stand.y = 0;
      }
    } else {
      p.stand = p.obj.userData._accStand || p.obj.position.clone();
      if (p.stand) p.stand.y = 0;
    }
  }
  const info = ACC.tickDeboard(tb, people);
  if (info) window.__ps3d.access1720 = { tb: +tb.toFixed(2), clip: +info.clip.toFixed(3), door: +info.door.toFixed(2), entry: +(info.entry || 0).toFixed(2), n: people.length, rungs: ACC.A.rungs.length, launch: +(info.show.done || info.show.launch).toFixed(2), deboard: true };
  for (const p of people) {
    if (p.mode === 'walk' && p.acts) {
      p.obj.userData._accHeld = 0;
      wkPlay(p, 'walk', Math.max(0, tb) * 0.85, true);
    } else if (p.acts) {
      for (const n in p.acts) p.acts[n].setEffectiveWeight(0);
      p.obj.userData._accHeld = 1;
    }
    accessPrepHandler(WK.people[p.key] || p);
  }
  routeAccessPeople(people);
  BC.w = 0; BC.ph = 'off'; BC.tb = tb;
}
function accessLoad(rig) {
  const hull = rig.getObjectByName('Ship_Placeholder'); if (!hull) return;
  let hullG = null, accG = null, airG = null, bad = false;
  const fail = (e) => { bad = true; ACC.A.failed = true; console.warn('crew access 1720 failed (served hull stays)', e); };
  const done = () => {
    if (bad || !hullG || !accG || !airG) return;
    try {
      const old = [];
      // Keep served AA3 hull visible. Only hide old hatch/chamber parts the bay/ladder replaces.
      for (const n of ['Crew_Hatch', 'Crew_Hatch_Status', 'Crew_Hatch_Status_Glow', 'Access_Chamber', 'Access_Corridor']) { const o = hull.getObjectByName(n); if (o) old.push(o); }
      const info = ACC.bind(hullG, accG, airG, hull, old);
      const meshes = []; hullG.scene.traverse((m) => { if (m.isMesh) meshes.push(m); });
      try { const cw = cockpitWindowPrep(rig, meshes); if (cw && cw.n) { cg3.cockpit = cw; window.__ps3d.cockpit = cw; } } catch (e) { console.warn('cockpit retarget', e); }
      window.__ps3d.access1720 = info;
      if (padUsesTower()) applyPadTower();
      applyControlTower();
      applyPadMz();
    } catch (e) { fail(e); }
  };
  loader.load(HULL_URL, (g) => { hullG = g; done(); }, undefined, fail);
  loader.load(ACCESS_URL, (g) => { accG = g; done(); }, undefined, fail);
  loader.load(AIRLOCK_URL, (g) => { airG = g; done(); }, undefined, fail);
}
function towerPeople() { return accessPeople(); }
function towerUpdate(tb) {
  const people = towerPeople();
  const info = TW.tickBoard(tb, people);
  for (const p of people) {
    if (p.mode === 'walk' && p.acts) { p.obj.userData._accHeld = 0; wkPlay(p, 'walk', Math.max(0, tb) * 0.85, true); }
    else if (p.acts) { for (const n in p.acts) p.acts[n].setEffectiveWeight(0); p.obj.userData._accHeld = 1; }
    accessPrepHandler(WK.people[p.key] || p);
    if (p.mode === 'hide' && p.obj) p.obj.visible = false;
    if (p.mode === 'walk') crewNudge('tw-' + p.key, p.obj);
  }
  if (info) window.__ps3d.lv10tower = Object.assign(TW.info(), { tb: +tb.toFixed(2), launch: +info.launch.toFixed(2), padLv: padLvNow() });
  BC.w = 0; BC.ph = 'off'; BC.tb = tb;
}
function towerUpdateDeboard(tb) {
  const people = towerPeople();
  const info = TW.tickDeboard(tb, people);
  for (const p of people) {
    if (p.mode === 'walk' && p.acts) { p.obj.userData._accHeld = 0; wkPlay(p, 'walk', Math.max(0, tb) * 0.85, true); }
    else if (p.acts) { for (const n in p.acts) p.acts[n].setEffectiveWeight(0); p.obj.userData._accHeld = 1; }
    accessPrepHandler(WK.people[p.key] || p);
    if (p.mode === 'hide' && p.obj) p.obj.visible = false;
    if (p.mode === 'walk') crewNudge('tw-' + p.key, p.obj);
  }
  if (info) window.__ps3d.lv10tower = Object.assign(TW.info(), { tb: +tb.toFixed(2), done: +info.done.toFixed(2), deboard: true, padLv: padLvNow() });
  BC.w = 0; BC.ph = 'off'; BC.tb = tb;
}
function mzShipMountY() {
  // A&A Ship_Track rest is y 9.6 in pad space. Cache the seated local Y after the first
  // rest followShip so a mid-catch track does not become the launch / land base.
  if (cg3 && cg3.mzMountY != null) return cg3.mzMountY;
  return 9.6;
}
function mzShipSeatY() {
  const booster = BST && BST.T && BST.T.booster;
  const seat = booster && booster.getObjectByName('Ship_Seat');
  if (!seat || !cg3 || !cg3.ship) return 64.422;
  seat.updateWorldMatrix(true, false);
  const w = seat.getWorldPosition(new THREE.Vector3());
  if (cg3.ship.parent) { cg3.ship.parent.updateWorldMatrix(true, false); cg3.ship.parent.worldToLocal(w); }
  return w.y;
}
function mzPlaceStackedShip() {
  // Board / deboard clips yaw Ship_Track but do not key its position. Stopping the catch
  // clip restores the pad-rest track (y 9.6), so followShip would drop the ship while the
  // stack arm is at hatch y 93. Sit the ship on the booster's Ship_Seat (y 64.42) so the
  // hatch meets the arm; keep the clip yaw from followShip. Catch itself still drives the
  // track, and mount board/deboard is unchanged (mzStackOn is false).
  if (!mzStackOn() || !cg3 || !cg3.ship) return false;
  const booster = BST && BST.T && BST.T.booster;
  const seat = booster && booster.getObjectByName('Ship_Seat');
  if (!seat) return false;
  const ship = cg3.ship;
  seat.updateWorldMatrix(true, false);
  seat.getWorldPosition(ship.position);
  if (ship.parent) { ship.parent.updateWorldMatrix(true, false); ship.parent.worldToLocal(ship.position); }
  ship.updateMatrixWorld(true);
  return true;
}
function mzUpdateBoard(tb) {
  const people = accessPeople();
  const info = MZ.tickBoard(tb, people, { stack: mzStackOn() });
  if (cg3.ship) MZ.followShip(cg3.ship);
  if (mzStackOn()) mzPlaceStackedShip();
  for (const p of people) {
    if (p.mode === 'walk' && p.acts) { p.obj.userData._accHeld = 0; wkPlay(p, 'walk', Math.max(0, tb) * 0.85, true); }
    else if (p.acts) { for (const n in p.acts) p.acts[n].setEffectiveWeight(0); p.obj.userData._accHeld = 1; }
    accessPrepHandler(WK.people[p.key] || p);
    if (p.mode === 'hide' && p.obj) p.obj.visible = false;
    if (p.mode === 'walk') crewNudge('mz-' + p.key, p.obj);
  }
  if (info) window.__ps3d.padMzBoard = Object.assign({ tb: +tb.toFixed(2) }, info);
  BC.w = 0; BC.ph = 'off'; BC.tb = tb;
  return info;
}
function mzUpdateDeboard(tb) {
  const people = accessPeople();
  const info = MZ.tickDeboard(tb, people, { stack: mzStackOn() });
  if (cg3.ship) MZ.followShip(cg3.ship);
  if (mzStackOn()) mzPlaceStackedShip();
  for (const p of people) {
    if (p.mode === 'walk' && p.acts) { p.obj.userData._accHeld = 0; wkPlay(p, 'walk', Math.max(0, tb) * 0.85, true); }
    else if (p.acts) { for (const n in p.acts) p.acts[n].setEffectiveWeight(0); p.obj.userData._accHeld = 1; }
    accessPrepHandler(WK.people[p.key] || p);
    if (p.mode === 'hide' && p.obj) p.obj.visible = false;
    if (p.mode === 'walk') crewNudge('mz-' + p.key, p.obj);
  }
  if (info) window.__ps3d.padMzBoard = Object.assign({ tb: +tb.toFixed(2) }, info);
  BC.w = 0; BC.ph = 'off'; BC.tb = tb;
  return info;
}
function mzReleasePeople() {
  if (!MZ || !MZ.T || !MZ.T.root) return;
  MZ.releasePeople(accessPeople(), scene);
  for (const p of accessPeople()) {
    if (!p.obj) continue;
    p.obj.userData._accStand = null; p.obj.userData._accHeld = 0;
    const wk = WK.people[p.key]; accessRestoreHandler(wk || p);
    if (p.handler && BRK.ok && BRK.grp && BRK.h && p.obj) { BRK.grp.add(p.obj); p.obj.position.set(0, 0, 0); p.obj.rotation.set(0, 0, 0); }
  }
}
function mzPoseCatch(t, opts) {
  if (!MZ.T.ready) return null;
  const ok = MZ.poseCatch(t);
  if (cg3.ship) MZ.followShip(cg3.ship);
  const tt = MZ.T.nodes.Mount_Turntable;
  if (opts && opts.stack && BST && BST.T && BST.T.ready && tt) BST.placeOnTurntable(tt);
  return { ok, t, info: MZ.info(), ship: cg3.ship && [+cg3.ship.position.x.toFixed(2), +cg3.ship.position.y.toFixed(2), +cg3.ship.position.z.toFixed(2)] };
}
function towerPoseAt(tb) {   // QA: pose L10 ladder-tower boarding, or the ship/MZ elevator boarding from PAD_TOWER_LV.
  if (padTowerWanted()) return mzBoardingOn() ? mzUpdateBoard(tb) : null;
  if (!TW.T.ready || !padUsesLegacyTower()) return null;
  const people = accessPeople();
  const info = TW.tickBoard(tb, people);
  for (const p of people) {
    if (p.mode === 'walk' && p.acts) { p.obj.userData._accHeld = 0; wkPlay(p, 'walk', Math.max(0, tb) * 0.85, true); }
    else if (p.acts) { for (const n in p.acts) p.acts[n].setEffectiveWeight(0); p.obj.userData._accHeld = 1; }
    accessPrepHandler(WK.people[p.key] || p);
    if (p.mode === 'hide' && p.obj) p.obj.visible = false;
    if (p.mode === 'walk') crewNudge('tw-' + p.key, p.obj);
  }
  return info;
}
function towerReleasePeople() {
  if (!TW.T.root) return;
  for (const p of accessPeople()) if (p.obj && p.obj.parent === TW.T.root) {
    scene.attach(p.obj); p.obj.userData._accStand = null; p.obj.userData._accHeld = 0;
    const wk = WK.people[p.key]; accessRestoreHandler(wk || p);
    if (p.handler && BRK.ok && BRK.grp && BRK.h && p.obj) { BRK.grp.add(p.obj); p.obj.position.set(0, 0, 0); p.obj.rotation.set(0, 0, 0); }
  }
}
// Issue 23 (Jacob, iPhone): the persistent crew (WK C-rigs + the break room handler) are drawn whenever they are not riding the legacy
// crew_boarding rig (BD.root). Two leftovers from that rig made them invisible: (1) fadeObj(BD.root, a) also fades any C-rig attached to it, so a
// boarding that starts before the 1720 ladder GLBs are ready (a reload mid-boarding on a phone, camera off the pad) left their materials at
// opacity 0, transparent: no body, full shadow (the shadow pass ignores opacity), for the rest of the session; (2) BD.fc samples the clip to
// its end, where crew_climb scales every C*_Root to ~0 (1e-4, inside the hatch), so the Miner / Driver / Mechanic were bound at scale 0 and stayed
// invisible at their workplaces until a ladder climb set them back to 1. Each frame, a rig outside BD.root gets its root scale and its own
// fade value (handler: crewOnPad's _fa; C-rigs: 1) back. visible flags (wkHideFlyers, ladder / tower 'hide') are not touched.
function crewShowFix() {
  if (!WK.ready) return;
  for (const k in WK.people) { const p = WK.people[k], o = p && p.obj; if (!o || o.parent === BD.root) continue;
    if (!p.handler) { const r = p._root || (p._root = o.getObjectByName(p.pfx + '_Root')); if (r && Math.min(r.scale.x, r.scale.y, r.scale.z) < .01) r.scale.set(1, 1, 1); }
    const want = o.userData._fa ?? 1, tr = want < .999; let bad = false;
    o.traverse(m => { if (!m.isMesh || !m.userData._fm) return; for (const x of [].concat(m.material)) if (x.transparent !== tr || Math.abs(x.opacity - (tr ? want : 1)) > 1e-3) bad = true; });
    if (bad) o.traverse(m => { if (!m.isMesh || !m.userData._fm) return; for (const x of [].concat(m.material)) { if (x.transparent !== tr) { x.transparent = tr; x.needsUpdate = true; } x.opacity = tr ? want : 1; } });
  }
}
function updCrew() {
  crewShowFix();
  walkCollect();   // racks + last frame's crates, before this frame's walks
  const bNow = boardOf(), dNow = deboardOf();
  if (mzBoardingOn() && bNow) {
    mzUpdateBoard((nowMs() - bNow.B) / 1000);
    return;
  }
  if (mzBoardingOn() && dNow) {
    mzUpdateDeboard((nowMs() - dNow.B) / 1000);
    if (WK.ready && S.wk && S.wk.down > 0) {
      const u = (nowMs() - S.wk.down) / 1000;
      if (u >= wkDescSec()) { wkDetachBoard(); wkPoseWalk(nowMs(), 'back'); }
    }
    return;
  }
  if (padTowerWanted() && !bNow && !dNow) mzReleasePeople();
  if (padTowerWanted() && (bNow || dNow) && !mzBoardingOn()) return;   // tower wanted but not ready yet: do not fall back to the A&A tower or ladder
  if (padUsesLegacyTower() && TW.T.ready) {
    towerReleasePeople();
    const st = S.cg && S.cg.sh && S.cg.sh.st;
    if (TW.T.resetT0) {
      const u = (nowMs() - TW.T.resetT0) / 1000;
      if (TW.tickReset(u)) TW.T.resetT0 = 0;
    } else {
      TW.tickIdle(st);
    }
  }
  if (ACC.A.ready && bNow && !padUsesTower()) {
    accessUpdate((nowMs() - bNow.B) / 1000);
    crewOnPad();
    BC.w = 0; BC.ph = 'off'; // no boarding follow / airlock cam
    return;
  }
  if (ACC.A.ready && dNow && !padUsesTower()) {
    accessUpdateDeboard((nowMs() - dNow.B) / 1000);
    // Miner/driver truck reverse (existing wkTaxiSchedule 'back') after climb-down; ACC already walked mech/cm home.
    if (WK.ready && S.wk && S.wk.down > 0) {
      const u = (nowMs() - S.wk.down) / 1000;
      if (u >= wkDescSec()) { wkDetachBoard(); wkPoseWalk(nowMs(), 'back'); }
    }
    crewOnPad();
    BC.w = 0; BC.ph = 'off';
    return;
  }
  if (ACC.A.ready) {
    const hull = cg3.ship && cg3.ship.getObjectByName('Ship_Placeholder');
    if (hull) for (const p of accessPeople()) if (p.obj.parent === hull) {
      scene.attach(p.obj); p.obj.userData._accStand = null; p.obj.userData._accHeld = 0;
      // Put Cargo Manager Scene back under the breakroom group and restore Crew_2 bake.
      const wk = WK.people[p.key]; accessRestoreHandler(wk || p);
      if (p.handler && BRK.ok && BRK.grp && BRK.h && p.obj) { BRK.grp.add(p.obj); p.obj.position.set(0, 0, 0); p.obj.rotation.set(0, 0, 0); }
    }
  }
  wkUpd(nowMs());
  if (!BD.root) { crewOnPad(); return; }
  const b = boardOf(), tb = b ? (nowMs() - b.B) / 1000 : -1, act = !!b && tb >= 0 && tb < BD.lift;
  // Legacy crew_boarding GLB path: still pose climbers, but never take the follow camera (Jacob 2:20).
  if (act && BD.fc) { const rel = boardSec(S.cg.sh) - BCAM.in - BCAM.hold - BCAM.out; if (rel > 0) BD.fc.cfg.release = rel; }
  const cv = act && tb >= BD.pre && tb - BD.pre < BD.end && Math.abs(camX - PX) < GAP * .75;
  const descending = !!(S.wk && S.wk.down > 0 && (nowMs() - S.wk.down) / 1000 < wkDescSec());
  const persist = WK.ready && wkPreHab(); fadeObj(BD.root, descending ? 1 : cv ? (persist ? 1 : fss((tb - BD.pre) / BCAM.fadeIn)) : 0);
  if (cv) { crewPose(tb - BD.pre); for (let i = 0; i < BD.n; i++) if (BD.crew[i] && BD.crew[i].visible) crewNav('bd' + i, BD.crew[i]); }
  crewOnPad();
  if (!act) BD.fc.rel = null;
  BC.w = 0; BC.ph = 'off'; BC.tb = tb;
}
function crewCancel(by) {             // Boarding cam removed — tap/swipe/dot only change station; boarding keeps running.
  window.__ps3d.crewCanceled = { by, tb: +BC.tb.toFixed(2), w: 0 };
}
function loadCrew() { if (!BD.on) return; loader.load(CREW_GLB, (g) => {
  const o = g.scene, root = o.getObjectByName('CrewBoarding'), ex = (root && root.userData) || {}; o.name = 'CrewBoarding_Art'; o.position.set(PX, 0, 0);
  o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; } });
  const cl = ex.clips || { crew_call: [0, 3], crew_walk_to_pad: [3, 22.3], crew_climb: [22.3, 58.5] };
  BD.mx = new THREE.AnimationMixer(o);
  for (const c of g.animations) if (cl[c.name]) { BD.acts[c.name] = BD.mx.clipAction(c); BD.clips.push({ name: c.name, t0: +cl[c.name][0], dur: c.duration }); }
  if (BD.clips.length !== 3) throw new Error('crew boarding clips missing');
  BD.clips.sort((a, b) => a.t0 - b.t0); BD.end = BD.clips[2].t0 + BD.clips[2].dur; BD.walkIn = BD.clips[1].t0;
  const all = []; for (let k = 1; o.getObjectByName('Crew_' + k); k++) all.push(o.getObjectByName('Crew_' + k));
  BD.crew = BOARD_FLY.map(c => o.getObjectByName(c.board)).filter(Boolean).sort((a, b) => all.indexOf(a) - all.indexOf(b)); BD.n = BD.crew.length;   // climb order
  for (const x of all) if (!BD.crew.includes(x)) x.parent.remove(x);   // not flying: out of the scene (no draws)
  const ins = ex.inside_hatch_s || {}; BD.inside = BD.crew.map((c, i) => +ins[c.name] || BD.end);
  BD.lead = o.getObjectByName('C1_Hips');
  const ft = o.getObjectByName('Board_Focus_Top'), tr = (ft && ft.userData.trigger) || {};
  if (!ft || !BD.lead) throw new Error('Board_Focus_Top / C1_Hips missing');
  o.updateMatrixWorld(true);
  const flyNames = {}; for (const c of flyCrew()) flyNames[c.board] = 1; let rel = 0;
  for (let i = 0; i < BD.n; i++) if (flyNames[BD.crew[i].name] && BD.inside[i] > rel) rel = BD.inside[i];
  BD.fc = makeFollowCam({ ...BCAM, sample: (t, v) => { crewPose(t); o.updateMatrixWorld(true); return BD.lead.getWorldPosition(v); },
    t0: -BCAM.in, t1: BD.end, handY: +tr.threshold_y_m || 14, handAfter: BD.clips[2].t0, handT: +tr.fallback_absolute_s || 35.092,
    final: ft, finalFw: +ft.userData.frame_w || 16.1, release: rel || BD.inside[BD.n - 1] }).build();
  BD.pre = BCAM.in; BD.trig = BD.pre + BD.fc.hand; BD.trigSrc = BD.fc.handSrc; BD.lift = BD.pre + BD.fc.end();   // board time: crew inside, camera home = the sim's lift-off
  if (Math.abs(BD.lift - boardSec()) > .01) console.warn('crew boarding: GLB inside_hatch_s gives lift-off ' + BD.lift + ' s, sim boardSec ' + boardSec());
  BD.cur = ''; o.visible = false; scene.add(o); BD.root = o; WK.boardReady = true; wkTryBind();
  window.__ps3d.crewBoarding = { n: BD.n, end: BD.end, trig: +BD.trig.toFixed(3), trigSrc: BD.trigSrc, topFw: BD.fc.cfg.finalFw, followFw: +BD.fc.fw().toFixed(2), lift: +BD.lift.toFixed(2), pre: BD.pre, end: BD.pre + BD.end, inside: BD.inside.map(x => +(x + BD.pre).toFixed(3)), names: BD.crew.map(c => c.name), roles: BD.crew.map(c => (CREW.find(r => r.board === c.name) || {}).role) };
}, undefined, (e) => console.warn('crew boarding GLB failed (ship launches without crew)', e)); }

// ===== Crew walk Phase 1 (Director 11/07, truck-ride 11/07): pre-Habitat only, C-rig bodies, full-hold pickup.
// Persistent Miner (Crew_3), Driver (Crew_4), Mechanic (Crew_1) replace workplace-only / missing meshes from game start.
// Cargo Manager stays the C2 handler. Same object workplace → ride/walk → board → return. No Crew_N swap.
// Mine pair ride the emptied HT-04 along the existing road at TV.v; mechanic + Cargo Manager keep their short walks.
// Pickup when the hold is full (Director). Launch waits if the last rider/walker is still out. Descent = crew_climb reversed.
const WK = { ready: false, boardReady: false, brReady: false, attached: false, stride: 1.4, v: 2.8, step: 1.9, ladder: null,
  people: {}, stash: null, src: null, roadZ: 9 };
function wkPreHab(sh) { if (S.wk && S.wk.go > 0) return true; sh = sh || (S.cg && S.cg.sh); return residentFlyers() >= CFG.crew0 || !!(sh && sh.fly >= CFG.crew0); }
function wkShortLaunchAllowed() {   // cgLaunch / launchReady still require a full hold; firstLaunchPass is Eve-only; launchBelowMin 'allow0' does not launch short
  return false; }
function wkPoly(pts) { const p = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = p[p.length - 1]; if (Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1]) > 1e-4) p.push(pts[i]); }
  let L = 0; const seg = [0]; for (let i = 1; i < p.length; i++) { L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); seg.push(L); } return { pts: p, L, seg }; }
function wkAt(poly, s) { const p = poly.pts; if (s <= 0) { const a = p[0], b = p[1] || a; return [a[0], a[1], Math.atan2(b[0] - a[0], b[1] - a[1])]; }
  if (s >= poly.L) { const a = p[p.length - 2] || p[0], b = p[p.length - 1]; return [b[0], b[1], Math.atan2(b[0] - a[0], b[1] - a[1])]; }
  let lo = 0, hi = poly.seg.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (poly.seg[m] <= s) lo = m; else hi = m; }
  const a = p[lo], b = p[hi], u = (s - poly.seg[lo]) / (poly.seg[hi] - poly.seg[lo] || 1); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, Math.atan2(b[0] - a[0], b[1] - a[1])]; }
function wkMzApproach() {   // walk-up / walk-off at the tower elevator doors (Crew_Mark_1 at rest), not the old A&A tower
  const data = MZ && MZ.towerData;
  if (data && data.approachXZ) return data.approachXZ;
  const mark = MZ && MZ.T && MZ.T.nodes && MZ.T.nodes.Crew_Mark_1;
  if (mark) {
    mark.updateWorldMatrix(true, false);
    const v = mark.getWorldPosition(new THREE.Vector3());
    if (v.y < 2) { WK.mzApproach = [v.x, v.z]; return WK.mzApproach; }   // only cache at ground; mid-clip the mark rides the arm
  }
  if (WK.mzApproach) return WK.mzApproach;
  return [PX, 0];   // GLB not ready and no measured mark yet; never a chopstick-model coordinate
}
function wkLadder() { if (padTowerWanted()) return wkMzApproach(); if (padUsesTower()) return [PX + 8.24, -8.6]; if (!WK.ladder) WK.ladder = [PX + 3.854, -10.775]; return WK.ladder; }
function wkRoad(from, to) { const z = (typeof ROAD !== 'undefined' && ROAD.zIn != null) ? ROAD.zIn : WK.roadZ;
  const pts = Math.abs(from[1] - z) < 0.08 ? [from, [to[0], z], to] : [from, [from[0], z], [to[0], z], to];
  return wkPoly(wkRoute(pts)); }
function wkHomes() { const d = (MK && MK.Operator_Deck) || { x: -4.5, z: 6.5 }, l = (MK && MK.Path_Load) || { x: 11, z: 9 };
  return { miner: [MX + d.x, d.z], driver: [MX + l.x - 3.5, l.z + 2.2], mech: [PX - 8, 8.2], cm: [PX + 13.08, 6.3] }; }
function wkClip(clip, pfx) { const n = clip.clone(); n.name = clip.name + '_' + pfx; for (const tr of n.tracks) tr.name = tr.name.split('C2_').join(pfx + '_'); return n; }
function wkDescSec() {
  // PR17 access deboard: truck reverse starts after last climber reaches the pad (not the old crew_climb GLB).
  if (ACC.A.ready && !ACC.A.failed && typeof accessDeboardShow === 'function') {
    try {
      const n = Math.max(1, (flyCrew(S.cg && S.cg.sh) || []).length || CFG.crew0);
      const show = accessDeboardShow(n, ACC.A.rungs || null);
      if (show && show.lastPad > 0) return show.lastPad;
    } catch (e) {}
  }
  const a = BD.acts && BD.acts.crew_climb; return a ? a.getClip().duration : 36.2;
}
function wkPersonSec(key) { const h = wkHomes(), L = wkLadder(), w = S.wk, start = key === 'cm' && w && (w.cx || w.cz) ? [w.cx, w.cz] : h[key], poly = wkRoad(start, L);
  return poly.L / WK.v + (key === 'driver' ? WK.step : 0); }
function wkUpDur() { const c = WK.src && WK.src.up; return c && c.duration > 0.2 ? c.duration : 1.2; }
function wkPickPt() { const h = wkHomes(), z = (typeof ROAD !== 'undefined' && ROAD.zIn != null) ? ROAD.zIn : WK.roadZ; return [h.miner[0], z]; }
function wkPadStop() { const L = wkLadder(), z = (typeof CPH !== 'undefined' && CPH.lanes && CPH.lanes.out != null) ? CPH.lanes.out : 13; return [L[0], z]; }
function wkLoadPt() { if (typeof mw === 'function' && MK && (MK.Path_Load || MK.Path_Load_Approach)) { try { return mw('Path_Load'); } catch (e) {} } return [MX + 4.7, 4.5]; }
function wkTruckOrigin() { if (S.wk && S.wk.go > 0 && typeof poseAt === 'function' && S.tk) { const o = { x: 0, z: 0, yaw: 0, v: 0, fill: 0, shown: 0, ph: '' }; try { poseAt(S.wk.go, o, S.tk); if (isFinite(o.x) && isFinite(o.z)) return [o.x, o.z]; } catch (e) {} } return wkLoadPt(); }
function wkDrivePts(from, to) { const zIn = (typeof ROAD !== 'undefined' && ROAD.zIn != null) ? ROAD.zIn : WK.roadZ, zOut = (typeof CPH !== 'undefined' && CPH.lanes) ? CPH.lanes.out : 13, rx = RX;
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.2) return [from, to];
  if (Math.abs(to[0] - from[0]) < 80) return [from, [from[0], zIn], [to[0], zIn], to];
  if (to[0] > from[0]) return [from, [from[0], zIn], [rx, zIn], [rx, zOut], [to[0], zOut], to];
  return [from, [from[0], zOut], [rx, zOut], [rx, zIn], [to[0], zIn], to]; }
function wkDrive(from, to) { const pts = wkDrivePts(from, to), poly = wkPoly(pts), v = (typeof TV !== 'undefined' && TV.v) ? TV.v : 8.33;
  return { poly, T: poly.L / v, v }; }
function wkDriveAt(drv, t) { if (!drv || !drv.poly) return { x: 0, z: 0, yaw: 0, v: 0 };
  const a = drv.poly.pts[0], b = drv.poly.pts[drv.poly.pts.length - 1];
  if (drv.T <= 0 || t <= 0) return { x: a[0], z: a[1], yaw: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), v: 0 };
  if (t >= drv.T) return { x: b[0], z: b[1], yaw: Math.atan2(-(b[1] - a[1]), b[0] - a[0]), v: 0 };
  const s = Math.min(drv.poly.L, t * drv.v), q = wkAt(drv.poly, s);
  const p0 = wkAt(drv.poly, Math.max(0, s - 0.4)), p1 = wkAt(drv.poly, Math.min(drv.poly.L, s + 0.4));
  return { x: q[0], z: q[1], yaw: Math.atan2(-(p1[1] - p0[1]), p1[0] - p0[0]), v: drv.v }; }
function wkTaxiSchedule(dir) { dir = dir === 'back' ? 'back' : 'out';
  const pick = wkPickPt(), pad = wkPadStop(), ladder = wkLadder(), load = wkLoadPt(), step = WK.step, up = wkUpDur(), h = wkHomes();
  if (dir === 'out') {
    const app = wkDrive(wkTruckOrigin(), pick), ride = wkDrive(pick, pad), walkL = wkRoad(pad, ladder).L / WK.v;
    const tApp = app.T, tDown = step, tUp = up, tRide = ride.T, tOff = step, tWalk = walkL;
    return { dir, app, ride, pick, pad, ladder, load, tApp, tDown, tUp, tRide, tOff, tWalk, tHome: 0, minerW: 0, drvW: 0, home: null,
      total: tApp + tDown + tUp + tRide + tOff + tWalk }; }
  const walkL = wkRoad(ladder, pad).L / WK.v, ride = wkDrive(pad, pick), home = wkDrive(pick, load);
  const minerW = wkRoad(pick, h.miner).L / WK.v, drvW = wkRoad(pick, h.driver).L / WK.v, tUp = up, tRide = ride.T, tOff = step;
  return { dir, app: null, ride, home, pick, pad, ladder, load, tApp: 0, tDown: 0, tUp, tRide, tOff, tWalk: walkL, tHome: home.T, minerW, drvW,
    total: walkL + tUp + tRide + tOff + Math.max(minerW, drvW, home.T) }; }
function wkGatherSec() { if (!wkPreHab()) return 0; return Math.max(wkTaxiSchedule('out').total, wkPersonSec('mech'), wkPersonSec('cm')); }
function wkReturnSec() { if (!wkPreHab()) return 0; return Math.max(wkTaxiSchedule('back').total, wkPersonSec('mech'), wkPersonSec('cm')); }
function wkArrived(t) { if (!wkPreHab() || !S.wk || !(S.wk.go > 0)) return true; return t >= S.wk.go + wkGatherSec() * 1000; }
function wkHomeAt() { if (!S.wk || !(S.wk.down > 0)) return 0; return S.wk.down + (wkDescSec() + wkReturnSec()) * 1000; }
function minerOffAt(t) { if (typeof rnrOffAt === 'function' && rnrOffAt(t)) return true;
  if (S.wk && S.wk.go > 0) { if (S.wk.down > 0) return t >= S.wk.go && t < wkHomeAt(); return t >= S.wk.go; }
  const s = S.cg && S.cg.sh; return !!(s && s.st !== 'pad' && tripFly(s) >= CFG.crew0); }
function wkCmBusy(t) { if (!S.wk || !(S.wk.go > 0)) return false; return S.wk.down > 0 ? t < wkHomeAt() : true; }
function wkShouldPickup(c) { if (!wkPreHab(c && c.sh)) return false; if (holdN(c) >= holdCap()) return true; return !!(c.sh && c.sh.req && wkShortLaunchAllowed()); }
function wkEnsurePickup(c, t, acc) { if (!S.wk) S.wk = { go: 0, down: 0, cx: 0, cz: 0, hs: 0 }; if (S.wk.go > 0) return;
  S.wk.go = t; S.wk.down = 0; S.wk.hs = 0; const h = wkHomes();
  if (!acc && BRK.ok && BRK.h && BRK.h.root) { BRK.h.root.updateMatrixWorld(true); const v = new THREE.Vector3(); BRK.h.root.getWorldPosition(v); S.wk.cx = v.x; S.wk.cz = v.z; }
  else { S.wk.cx = h.cm[0]; S.wk.cz = h.cm[1]; } }
function wkApplyHomeShift(t) {   // once, at home: slide Mine stamps across the frozen gap [go, home) before any truck event can credit it. S.wk.hs makes a second settleTo a no-op.
  if (!S.wk || !(S.wk.go > 0) || S.wk.hs) return false;
  if (!(S.wk.down > 0) || t < wkHomeAt()) return false;
  const go = S.wk.go, home = wkHomeAt(), d = home - go; if (!(d > 0)) return false;
  S.wk.hs = 1; shiftTrucks(d); return true; }
function wkTryHome(t) { if (!S.wk || !(S.wk.down > 0) || t < wkHomeAt()) return;
  wkApplyHomeShift(t); S.wk.go = 0; S.wk.down = 0; S.wk.cx = 0; S.wk.cz = 0; S.wk.hs = 0; if (WK.ready) wkParkIdle(); }
function wkPlay(p, name, time, loop) { if (!p || !p.acts) return;
  const pick = p.handler ? (name === 'walk' ? 'Handler_Walk_Loop' : name === 'idle' ? 'Handler_Door_Wait' : name === 'step' ? 'Handler_Step_Down' : name === 'up' ? 'Handler_Step_Up' : name) : name;
  for (const n in p.acts) p.acts[n].setEffectiveWeight(0);
  const a = p.acts[pick]; if (!a) return; const dur = a.getClip().duration; a.setEffectiveWeight(1); a.paused = true;
  a.time = loop ? ((time % dur) + dur) % dur : clamp(time, 0, dur - 1e-4); p.mx.update(0); }
function wkPlace(obj, x, z, yaw) { if (!obj) return; obj.position.x = x; obj.position.y = 0; obj.position.z = z; if (yaw != null) obj.rotation.set(0, yaw, 0); }
function wkParkIdle() { if (!WK.ready) return; const h = wkHomes();
  for (const key of ['miner', 'driver', 'mech']) { const p = WK.people[key]; if (!p || !p.obj) continue; if (p.obj.parent !== scene) scene.add(p.obj);
    p.obj.visible = true; wkPlace(p.obj, h[key][0], h[key][1], key === 'mech' ? Math.PI / 2 : 0); wkPlay(p, 'idle', 0, true); } WK.attached = false; }
function wkStopMixers() { for (const key of ['miner', 'driver', 'mech']) { const p = WK.people[key]; if (p && p.acts) for (const n in p.acts) p.acts[n].setEffectiveWeight(0); }
  if (BRK.ok && BRK.h && BRK.h.acts) for (const n in BRK.h.acts) BRK.h.acts[n].setEffectiveWeight(0); }
function wkAttachBoard() { if (!WK.ready || !BD.root || WK.attached) return;
  for (const key of ['miner', 'driver', 'mech']) { const p = WK.people[key]; if (!p || !p.obj) continue; BD.root.add(p.obj); p.obj.position.set(0, 0, 0); p.obj.rotation.set(0, 0, 0); p.obj.scale.set(1, 1, 1); p.obj.visible = true; }
  if (BRK.ok && BRK.h) { const hs = BRK.h.scene; hs.visible = true; BD.root.add(hs); hs.position.set(0, 0, 0); hs.rotation.set(0, 0, 0); hs.scale.set(1, 1, 1); if (BRK.h.root) { BRK.h.root.position.set(0, 0, 0); BRK.h.root.rotation.set(0, 0, 0); } }
  wkStopMixers(); WK.attached = true; }
function wkDetachBoard() { if (!WK.ready || !WK.attached) return;
  for (const key of ['miner', 'driver', 'mech']) { const p = WK.people[key]; if (p && p.obj) scene.add(p.obj); }
  if (BRK.ok && BRK.h && BRK.grp) { BRK.h.scene.visible = true; BRK.grp.add(BRK.h.scene); } WK.attached = false; }
function wkHideFlyers() { const fly = {}; for (const c of flyCrew(S.cg && S.cg.sh)) fly[c.role] = 1;
  const map = { miner: 'Miner', driver: 'Mine Driver', mech: 'Mechanic', cm: 'Cargo Manager' };
  for (const key of ['miner', 'driver', 'mech']) { const p = WK.people[key]; if (p && p.obj && fly[map[key]]) p.obj.visible = false; }
  if (BRK.ok && BRK.h && fly['Cargo Manager']) BRK.h.scene.visible = false; }
function wkPoseOne(key, t, dir) { const p = WK.people[key]; if (!p) return; const h = wkHomes(), dest = wkLadder();
  const start = key === 'cm' && S.wk && (S.wk.cx || S.wk.cz) ? [S.wk.cx, S.wk.cz] : h[key];
  const out = wkRoad(start, dest), back = wkPoly(out.pts.slice().reverse()), poly = dir === 'back' ? back : out;
  const go = dir === 'back' ? S.wk.down + wkDescSec() * 1000 : S.wk.go; let tau = (t - go) / 1000; if (tau < 0) tau = 0;
  const step = (key === 'driver' && dir === 'out') ? WK.step : 0, up = (key === 'driver' && dir === 'back') ? WK.step : 0;
  let s, yaw, x, z, clip = 'walk', ct;
  if (dir === 'out' && step && tau < step) { s = 0; clip = 'step'; ct = tau; const a = poly.pts[0], b = poly.pts[1] || a; x = a[0]; z = a[1]; yaw = Math.atan2(b[0] - a[0], b[1] - a[1]); }
  else {
    const walkT = dir === 'out' ? tau - step : tau; s = Math.min(Math.max(0, walkT) * WK.v, poly.L);
    if (dir === 'back' && up && poly.L - s <= up * WK.v) { clip = 'up'; ct = up - (poly.L - s) / WK.v; }
    else if (s >= poly.L - 1e-6) { clip = 'idle'; ct = 0; }
    else { ct = s / WK.stride; clip = 'walk'; }
    const q = wkAt(poly, s); x = q[0]; z = q[1]; yaw = q[2]; }
  const obj = p.handler ? p.root : p.obj; if (!obj) return;
  if (p.handler) { obj.position.set(x - PX, 0, z); obj.rotation.set(0, yaw, 0); if (p.obj) p.obj.visible = true; }
  else { if (obj.parent !== scene) scene.add(obj); obj.visible = true; wkPlace(obj, x, z, yaw); }
  wkPlay(p, clip, ct, clip === 'walk' || clip === 'idle');
  walkApplyObj('wk-' + key, obj, false); }
function wkPoseWalk(t, dir) { wkPoseOne('mech', t, dir); wkPoseOne('cm', t, dir); wkPoseMine(t, dir); }
function wkSide(x, z, yaw, sign) { const r = 1.85; return [x + Math.sin(yaw) * r * sign, z + Math.cos(yaw) * r * sign]; }
function wkTaxiTruckAt(t) { if (!S.wk || !(S.wk.go > 0)) return null;
  const sh = S.cg && S.cg.sh, pad = wkPadStop(), stay = { x: pad[0], z: pad[1], yaw: Math.PI / 2, v: 0, ph: 'hold' };
  if (S.wk.down > 0) { const u = (t - S.wk.down) / 1000; if (u < wkDescSec()) return stay; return wkTruckFromSch(wkTaxiSchedule('back'), u - wkDescSec()); }
  if (sh && sh.st !== 'pad' && wkArrived(t)) return stay;
  return wkTruckFromSch(wkTaxiSchedule('out'), (t - S.wk.go) / 1000); }
function wkTruckFromSch(sch, tau) { if (tau < 0) tau = 0;
  if (sch.dir === 'out') {
    if (tau < sch.tApp) { const p = wkDriveAt(sch.app, tau); p.ph = p.v > 0.15 ? 'out' : 'hold'; return p; }
    const board = sch.tApp + sch.tDown + sch.tUp;
    if (tau < board) { const p = wkDriveAt(sch.app, sch.app.T); p.v = 0; p.ph = 'hold'; return p; }
    if (tau < board + sch.tRide) { const p = wkDriveAt(sch.ride, tau - board); p.ph = p.v > 0.15 ? 'out' : 'hold'; return p; }
    const p = wkDriveAt(sch.ride, sch.ride.T); p.v = 0; p.ph = 'hold'; return p; }
  if (tau < sch.tWalk + sch.tUp) { const p = wkDriveAt(sch.ride, 0); p.v = 0; p.ph = 'hold'; return p; }
  if (tau < sch.tWalk + sch.tUp + sch.tRide) { const p = wkDriveAt(sch.ride, tau - sch.tWalk - sch.tUp); p.ph = p.v > 0.15 ? 'back' : 'hold'; return p; }
  const after = sch.tWalk + sch.tUp + sch.tRide + sch.tOff;
  if (tau < after) { const p = wkDriveAt(sch.ride, sch.ride.T); p.v = 0; p.ph = 'hold'; return p; }
  const p = wkDriveAt(sch.home, tau - after); p.ph = p.v > 0.15 ? 'back' : 'hold'; return p; }
function wkTaxiOverride(t, o) { const p = wkTaxiTruckAt(t); if (!p) return false;
  o.x = p.x; o.z = p.z; o.yaw = p.yaw; o.v = p.v; o.ph = p.ph; o.fill = 0; o.shown = 0; o.el = 0; return true; }
function wkBed() { return (typeof truckRoot !== 'undefined' && truckRoot) ? truckRoot.getObjectByName('Truck_Bed') : null; }
function wkSeatOnBed(p, slot) { const bed = wkBed(); if (!p || !p.obj) return;
  const seats = { miner: [-1.7, 1.05, 0.55], driver: [-1.7, 1.05, -0.55] }, s = seats[slot] || seats.miner;
  if (bed) { bed.add(p.obj); p.obj.visible = true; p.obj.position.set(s[0], s[1], s[2]); p.obj.rotation.set(0, Math.PI / 2, 0); p.obj.scale.set(1, 1, 1); }
  wkPlay(p, 'idle', 0, true); }
function wkWalkTo(key, from, to, tau, extra) { const p = WK.people[key]; if (!p) return; extra = extra || {};
  const poly = wkRoad(from, to), s = Math.min(Math.max(0, tau) * WK.v, poly.L), q = wkAt(poly, s);
  let clip = 'walk', ct = s / WK.stride; if (s >= poly.L - 1e-6) { clip = extra.endClip || 'idle'; ct = extra.endCt || 0; }
  else if (extra.startClip && tau < (extra.startDur || 0)) { clip = extra.startClip; ct = tau; }
  const obj = p.handler ? p.root : p.obj; if (!obj) return;
  if (p.handler) { obj.position.set(q[0] - PX, 0, q[1]); obj.rotation.set(0, q[2], 0); if (p.obj) p.obj.visible = true; }
  else { if (obj.parent !== scene) scene.add(obj); obj.visible = true; wkPlace(obj, q[0], q[1], q[2]); }
  wkPlay(p, clip, ct, clip === 'walk' || clip === 'idle'); walkApplyObj('wk-' + key, obj, false); }
function wkStand(key, x, z, yaw, clip, ct) { const p = WK.people[key]; if (!p || !p.obj) return;
  if (p.obj.parent !== scene) scene.add(p.obj); p.obj.visible = true; wkPlace(p.obj, x, z, yaw); wkPlay(p, clip || 'idle', ct || 0, (clip || 'idle') === 'idle' || clip === 'walk'); }
function wkPoseMine(t, dir) { const sch = wkTaxiSchedule(dir), t0 = dir === 'back' ? S.wk.down + wkDescSec() * 1000 : S.wk.go;
  let tau = (t - t0) / 1000; if (tau < 0) tau = 0; const truck = wkTruckFromSch(sch, tau), side = wkSide(truck.x, truck.z, truck.yaw, 1);
  const h = wkHomes(), miner = WK.people.miner, driver = WK.people.driver;
  if (dir === 'out') {
    const a0 = 0, a1 = sch.tApp, d1 = a1 + sch.tDown, u1 = d1 + sch.tUp, r1 = u1 + sch.tRide, o1 = r1 + sch.tOff;
    if (tau < a1) { wkStand('miner', h.miner[0], h.miner[1], 0, 'idle', 0); wkStand('driver', side[0], side[1], truck.yaw + Math.PI / 2, 'idle', 0); return; }
    if (tau < d1) { wkWalkTo('miner', h.miner, side, tau - a1); wkStand('driver', side[0], side[1], truck.yaw + Math.PI / 2, 'step', tau - a1); return; }
    if (tau < u1) { wkStand('miner', side[0], side[1], truck.yaw + Math.PI / 2, 'up', tau - d1); wkStand('driver', side[0], side[1], truck.yaw + Math.PI / 2, 'up', tau - d1); return; }
    if (tau < r1) { wkSeatOnBed(miner, 'miner'); wkSeatOnBed(driver, 'driver'); return; }
    if (tau < o1) { wkStand('miner', side[0], side[1], truck.yaw + Math.PI / 2, 'step', tau - r1); wkStand('driver', side[0], side[1], truck.yaw + Math.PI / 2, 'step', tau - r1); return; }
    wkWalkTo('miner', sch.pad, sch.ladder, tau - o1); wkWalkTo('driver', sch.pad, sch.ladder, tau - o1); return; }
  const w1 = sch.tWalk, u1 = w1 + sch.tUp, r1 = u1 + sch.tRide, o1 = r1 + sch.tOff;
  if (tau < w1) { wkWalkTo('miner', sch.ladder, sch.pad, tau); wkWalkTo('driver', sch.ladder, sch.pad, tau); return; }
  if (tau < u1) { wkStand('miner', side[0], side[1], truck.yaw + Math.PI / 2, 'up', tau - w1); wkStand('driver', side[0], side[1], truck.yaw + Math.PI / 2, 'up', tau - w1); return; }
  if (tau < r1) { wkSeatOnBed(miner, 'miner'); wkSeatOnBed(driver, 'driver'); return; }
  if (tau < o1) { wkStand('miner', side[0], side[1], truck.yaw + Math.PI / 2, 'step', tau - r1); wkStand('driver', side[0], side[1], truck.yaw + Math.PI / 2, 'step', tau - r1); return; }
  wkWalkTo('miner', sch.pick, h.miner, tau - o1); wkWalkTo('driver', sch.pick, h.driver, tau - o1); }

function wkPoseDescent(t) { if (!BD.acts || !BD.acts.crew_climb) return false; const u = (t - S.wk.down) / 1000, dur = wkDescSec(); if (u < 0 || u >= dur) return false;
  wkAttachBoard(); const a = BD.acts.crew_climb; if (BD.cur !== 'crew_climb_rev') { BD.mx.stopAllAction(); a.play(); a.setEffectiveWeight(1); BD.cur = 'crew_climb_rev'; }
  a.paused = true; a.timeScale = 1; a.time = clamp(dur - u, 0, dur - 1e-4); BD.mx.update(0);
  const on = {}; for (const c of flyCrew(S.cg && S.cg.sh)) on[c.board] = 1;
  for (let i = 0; i < BD.n; i++) { const o = BD.crew[i]; if (o) o.visible = !!on[o.name]; } return true; }
function wkUpd(t) { walkCollect(); wkTryHome(t); if (!WK.ready) return;
  if (boardOf()) { wkAttachBoard(); return; }
  if (deboardOf() && ACC.A.ready) return; // ACC owns deboard bodies; truck reverse handled in updCrew
  if (S.wk && S.wk.down > 0) { const u = (t - S.wk.down) / 1000; if (u < wkDescSec()) { if (!(ACC.A.ready && !ACC.A.failed && (deboardOf() || (S.cg && S.cg.sh && S.cg.sh.st === 'deboard')))) wkPoseDescent(t); return; } wkDetachBoard(); wkPoseWalk(t, 'back'); return; }
  if (S.wk && S.wk.go > 0) { const s = S.cg && S.cg.sh; if (s && s.st !== 'pad') { wkHideFlyers(); return; } wkDetachBoard(); wkPoseWalk(t, 'out'); return; }
  if (typeof rnrHideMineCrew === 'function' && rnrHideMineCrew(t)) return;
  if (WK.attached) wkDetachBoard(); wkParkIdle(); }
function wkTryBind() { if (WK.ready || !WK.boardReady || !WK.brReady || !BD.root || !BRK.ok || !BRK.h) return;
  const o = BD.root, c1 = o.getObjectByName('Crew_1'), c2 = o.getObjectByName('Crew_2'), c3 = o.getObjectByName('Crew_3'), c4 = o.getObjectByName('Crew_4');
  if (!c1 || !c3 || !c4 || !BRK.h.acts.Handler_Walk_Loop) return;
  WK.src = { walk: BRK.h.acts.Handler_Walk_Loop.getClip(), idle: BRK.h.acts.Handler_Door_Wait.getClip(), step: BRK.h.acts.Handler_Step_Down.getClip(),
    up: BRK.h.acts.Handler_Step_Up && BRK.h.acts.Handler_Step_Up.getClip() };
  WK.stash = new THREE.Group(); WK.stash.name = 'WK_Stash'; WK.stash.visible = false; scene.add(WK.stash); if (c2) WK.stash.add(c2);
  const mk = (obj, pfx, key) => { scene.add(obj); obj.visible = true; obj.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } });
    const mx = new THREE.AnimationMixer(obj), acts = {}; const add = (k, clip) => { if (!clip) return; const a = mx.clipAction(wkClip(clip, pfx)); a.play(); a.paused = true; a.setEffectiveWeight(0); acts[k] = a; };
    add('walk', WK.src.walk); add('idle', WK.src.idle); add('step', WK.src.step); add('up', WK.src.up); WK.people[key] = { obj, pfx, mx, acts, key }; };
  mk(c3, 'C3', 'miner'); mk(c4, 'C4', 'driver'); mk(c1, 'C1', 'mech');
  WK.people.cm = { obj: BRK.h.scene, root: BRK.h.root, mx: BRK.h.mx, acts: BRK.h.acts, key: 'cm', handler: true };
  WK.ready = true; wkParkIdle();
  Object.assign(window.__ps3d, { wk: WK, wkGatherSec, wkReturnSec, wkHomes, wkArrived, minerOffAt, wkUpd, wkShouldPickup, wkPersonSec, wkDescSec, wkRoad, wkAt, wkPreHab, wkShortLaunchAllowed, wkTaxiSchedule, wkTaxiTruckAt, wkPickPt, wkPadStop, brStep, walkReset: () => { WALK.st = {}; } }); }


// ===== camera framing (fixed camera, ~14 m wide in portrait)
let camX = SX[S.site], target = camX, W = 1, H = 1;
function camDist(aspect) {
  const vt = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // short screens (iPhone SE): back off just enough that the full-size rig (Lv6+ incl. tier parts) tops out ≥104 px,
  // clear of the HUD / Eve band. Calibrated on 393×852 where it has no effect (rig top 108 px there). Elevation stays 18°.
  const fitTop = 12.14 * (H / 2) / Math.max(60, H / 2 - 104);
  return Math.max(CAM.halfW / (vt * aspect), 7.2 / vt, fitTop / vt, 16);
}
function resize() {
  W = innerWidth; H = innerHeight; renderer.setSize(W, H, false);
  camera.aspect = W / H; camera.userData.dist = camDist(camera.aspect); camera.updateProjectionMatrix(); if (typeof fitSite === 'function') for (const k in stationObjs) fitSite(+k);
}
addEventListener('resize', resize); resize();
function poseCam(cam, x) {
  const g = camSeg(x), i0 = g.i0, i1 = g.i1, u = g.u, sm = u * u * (3 - 2 * u);   // x-order neighbours (Life Support 910 sits between Shipyard and Habitat)
  const A = padCamAt(i0), B = padCamAt(i1), k = A.k + (B.k - A.k) * sm, dx = A.dx + (B.dx - A.dx) * sm, dz = A.dz + (B.dz - A.dz) * sm, ly = A.ly + (B.ly - A.ly) * sm;   // pad: rest ↔ load blend (padCamAt)
  let lx = x + dx, lyy = ly, lz = dz, kk = k;
  if (cam === camera && FOC.w > 0) { const w = FOC.w; lx += (FOC.lx - lx) * w; lyy += (FOC.ly - lyy) * w; lz += (FOC.lz - lz) * w; kk += (FOC.k - kk) * w; }   // tier focus blend
  if (cam === camera && UC.w > 0) { const w = UC.w; lx += (UC.lx - lx) * w; lyy += (UC.ly - lyy) * w; lz += (UC.lz - lz) * w; kk += (UC.k - kk) * w; }   // gc-ui2: upgrade-card camera (tapped object above the card)
  // Boarding / airlock auto-cam removed (Jacob pinch-zoom): never blend BC — it was the 'weird zoom'.
  if (cam === camera) { BC.w = 0; BC.ph = 'off'; }
  // Persistent user pinch/wheel zoom (not reset by station switch / boarding / cards).
  // Do NOT re-assign ZOOM.z here — zoomClamp belongs on the gesture path only; mutating z
  // every frame from CAMLOOK.k / ly drift was the residual zoom bump through boarding.
  if (cam === camera) {
    kk *= ZOOM.z;
    lx += ZOOM.ox; lz += ZOOM.oz;
  }
  if (cam === camera) { CAMLOOK.lx = lx; CAMLOOK.ly = lyy; CAMLOOK.lz = lz; CAMLOOK.k = kk; }
  poseLook(cam, lx, lyy, lz, kk);
}
function poseLook(cam, lx, ly, lz, k) {
  const d = camera.userData.dist * k, e = THREE.MathUtils.degToRad(CAM.elev);
  cam.position.set(lx, ly + d * Math.sin(e), lz + d * Math.cos(e)); cam.lookAt(lx, ly, lz); cam.updateMatrixWorld();
}
// ===== tier focus (generic, any station; never saved): a revealed tier part whose world bounds fall outside the station frame
// gets a camera visit: ease the look point (and distance only if the part needs it) to the node 0.6 s, hold 1.5 s while it pops
// in, ease home 0.6 s. A 2nd off-frame tier revealed mid-visit is queued: after the current hold, ease straight to it (0.6 s),
// hold 1.5 s, then go home once. Swipe / dot tap cancels the visit and the queue (0.2 s release; the new station's normal frame
// takes over). Sheet open/close doesn't interrupt. If a visit outlives its expected end + 0.5 s it eases home anyway.
const FOC = { i: -1, ph: 'idle', w: 0, seg0: 0, end: 0, from: null, to: null, cur: { lx: 0, ly: 0, lz: 0, k: 1 }, q: [], rel: null, lx: 0, ly: 0, lz: 0, k: 1 };
const FOCT = { in: .6, hold: 1.5, out: .6, cancel: .2, safety: .6, grace: .5 };   // seconds, wall clock (not frame dt): slow frames can't stretch a visit
const _fb = new THREE.Box3(), _fcs = [];
for (let q = 0; q < 8; q++) _fcs.push(new THREE.Vector3());
const fss = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
function boxInFrame(cam, b, i) {
  const bd = band(), m = SITECAM[i].ct ? 0 : 12;     // Cam_Target stations: frame_w spans the full width; bounds-fit stations: the fit's 12 px margin
  let q = 0; for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) _fcs[q++].set(x, y, z);
  for (const c of _fcs) { const p = toScreen(c.x, c.y, c.z, cam, _scr); if (p.z > 1 || p.x < m || p.x > W - m || p.y < bd.top || p.y > bd.bot) return false; }
  return true;
}
// fit a world box whole inside the band between the HUD and the bar (12 px side margin), straight down -Z at the fixed 18° tilt / 38° vFOV, no azimuth:
// start at the station's own distance (never closer), re-centre the look point on the box's screen extent, back off 3% a step until it fits
const _fp = { x: 0, y: 0, z: 0 };
function boxScreen(cam, b) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, behind = false;
  for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) { const p = toScreen(x, y, z, cam, _fp); if (p.z > 1) behind = true; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  return { x0, x1, y0, y1, behind }; }
function fitBox(mc, b, k0, bb, kMax) {     // bb (optional): { top, bot, m } screen band. kMax (optional): stop pulling back here and still centre the box in that band
  const bd = bb || band(), M = bb ? bb.m : 12, e = THREE.MathUtils.degToRad(CAM.elev), ue = [0, Math.cos(e), -Math.sin(e)], vt = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const t = { lx: (b.min.x + b.max.x) / 2, ly: Math.max(0, (b.min.y + b.max.y) / 2), lz: (b.min.z + b.max.z) / 2, k: k0 };
  const cap = kMax > k0 ? kMax : 0;
  const recenter = () => { for (let it = 0; it < 4; it++) {
    poseLook(mc, t.lx, t.ly, t.lz, t.k); const s = boxScreen(mc, b); if (s.behind) return;
    const pxm = (H / 2) / (camera.userData.dist * t.k * vt), dx = (bd.l != null ? (bd.l + bd.r) / 2 : W / 2) - (s.x0 + s.x1) / 2, dy = (bd.top + bd.bot) / 2 - (s.y0 + s.y1) / 2;
    t.lx -= dx / pxm; t.ly += ue[1] * dy / pxm; t.lz += ue[2] * dy / pxm;
  } };
  for (let n = 0; n < 200; n++) {
    recenter();
    poseLook(mc, t.lx, t.ly, t.lz, t.k); const s = boxScreen(mc, b);
    if (!s.behind && s.x0 >= (bd.l != null ? bd.l : M) && s.x1 <= (bd.r != null ? bd.r : W - M) && s.y0 >= bd.top && s.y1 <= bd.bot) { t.fit = true; return t; }
    if (cap && t.k * 1.03 > cap) { t.k = cap; recenter(); t.fit = true; t.capped = true; return t; }   // card-open cap: keep the building centred in the band above the sheet instead of zooming out until the whole box fits
    t.k *= 1.03;
  }
  t.fit = false; return t;
}
function focusHome(i) { const C = SITECAM[i]; return { lx: SX[i] + C.dx, ly: C.ly, lz: C.dz, k: C.k }; }
function focusTier(i, node) {
  if (!node || !camera.userData.dist || S.site !== i || drag) return 0;
  const vis = node.visible, sc = node.scale.x; node.visible = true; node.scale.setScalar(1); node.updateMatrixWorld(true);
  _fb.setFromObject(node); node.visible = vis; node.scale.setScalar(sc); node.updateMatrixWorld(true);
  if (_fb.isEmpty()) return 0;
  const C = SITECAM[i], hm = focusHome(i), mc = camera.clone(); mc.clearViewOffset();
  poseLook(mc, hm.lx, hm.ly, hm.lz, hm.k);
  const inside = boxInFrame(mc, _fb, i);
  const info = window.__ps3d.lastFocus = { i, node: node.name, inside, box: [_fb.min.toArray().map(v => +v.toFixed(1)), _fb.max.toArray().map(v => +v.toFixed(1))] };
  if (inside) return 0;                              // already in frame: no camera move
  const tg = fitBox(mc, _fb, C.k); tg.name = node.name;   // frame the part's whole world bounds in the HUD–bar band (pull back as far as it needs)
  Object.assign(info, { look: [+tg.lx.toFixed(1), +tg.ly.toFixed(1), +tg.lz.toFixed(1)], k: +tg.k.toFixed(3), k0: +C.k.toFixed(3), fit: tg.fit });
  const now = performance.now(), T = FOCT; let delay;
  if (FOC.i === i && (FOC.ph === 'in' || FOC.ph === 'move' || FOC.ph === 'hold')) {        // mid-visit: queue it
    FOC.q.push(tg); const holdEnd = FOC.seg0 + (T.in + T.hold) * 1000;
    delay = (holdEnd - now) / 1000 + (FOC.q.length - 1) * (T.in + T.hold) + T.in; info.queued = FOC.q.length;
  } else {
    if (FOC.i === i && FOC.w > 0 && !FOC.rel) {   // easing home: move on from where the camera is now, no jump
      FOC.from = { lx: FOC.lx, ly: FOC.ly, lz: FOC.lz, k: FOC.k }; FOC.ph = 'move'; FOC.w = 1;
    } else { FOC.from = null; FOC.ph = 'in'; FOC.w = 0; }
    Object.assign(FOC, { i, to: tg, seg0: now, q: [], rel: null }); delay = T.in;
  }
  FOC.end = FOC.seg0 + (T.in + T.hold + FOC.q.length * (T.in + T.hold) + T.out) * 1000;   // expected end of the whole visit
  info.delay = +delay.toFixed(2); return Math.max(0, delay);  // the caller delays the pop-in until the camera has arrived
}
function releaseFocus(by, dur) { if (FOC.i < 0 || FOC.rel) return; FOC.q.length = 0; FOC.rel = { t0: performance.now(), w0: FOC.w, dur, by }; FOC.ph = by === 'safety' ? 'safety' : 'cancel'; }
function cancelFocus(by) { if (FOC.i < 0 || FOC.rel) return; window.__ps3d.focusCanceled = { by, ph: FOC.ph, w: +FOC.w.toFixed(3), q: FOC.q.length }; releaseFocus(by, FOCT.cancel); }
function updFocus() {
  if (FOC.i < 0) return;
  if (S.site !== FOC.i) cancelFocus('site');
  const now = performance.now(), T = FOCT;
  if (!FOC.rel && now > FOC.end + T.grace * 1000) { window.__ps3d.focusSafety = (window.__ps3d.focusSafety || 0) + 1; releaseFocus('safety', T.safety); }
  if (FOC.rel) { const u = (now - FOC.rel.t0) / 1000 / FOC.rel.dur; FOC.w = FOC.rel.w0 * (1 - fss(u)); if (u >= 1) { FOC.w = 0; FOC.i = -1; FOC.ph = 'idle'; FOC.rel = null; return; } }
  else {
    let t = (now - FOC.seg0) / 1000;
    if (t >= T.in + T.hold && FOC.q.length) {      // hold done, next queued tier: ease straight there
      FOC.from = { lx: FOC.to.lx, ly: FOC.to.ly, lz: FOC.to.lz, k: FOC.to.k }; FOC.to = FOC.q.shift(); FOC.seg0 += (T.in + T.hold) * 1000; FOC.ph = 'move'; t = (now - FOC.seg0) / 1000;
    }
    if (t < T.in) { if (FOC.from) { FOC.w = 1; FOC.ph = 'move'; } else { FOC.w = fss(t / T.in); FOC.ph = 'in'; } }
    else if (t < T.in + T.hold) { FOC.w = 1; FOC.ph = 'hold'; }
    else { FOC.w = 1 - fss((t - T.in - T.hold) / T.out); FOC.ph = 'out'; if (t >= T.in + T.hold + T.out) { FOC.w = 0; FOC.i = -1; FOC.ph = 'idle'; return; } }
    // the blend target: the current stop, or a straight ease from the previous stop during a move
    const to = FOC.to, f = FOC.from, u = f && t < T.in ? fss(t / T.in) : 1;
    FOC.lx = f && u < 1 ? f.lx + (to.lx - f.lx) * u : to.lx; FOC.ly = f && u < 1 ? f.ly + (to.ly - f.ly) * u : to.ly;
    FOC.lz = f && u < 1 ? f.lz + (to.lz - f.lz) * u : to.lz; FOC.k = f && u < 1 ? f.k + (to.k - f.k) * u : to.k;
    if (t >= T.in && f) FOC.from = null;
  }
}
// ===== pad load camera (Director 10:57, code-only): while PC-1 lifts a bay box into the hold (c.pc.k 'hold', ship on the pad) and until Hold_Door / Cargo_Door
// has shut again, the pad's frame eases (PADCAM.easeSec, smoothstep, wall clock) from its RESTING frame (CAM_OVERRIDE / Cam_Target, unchanged) to a LOAD frame,
// then eases back. Only the pad's own SITECAM entry blends, so a swipe away mid-load just carries the blend off with the station (no snap).
// LOAD frame = padLoadFit(): the world points of the crane's jib sweep on this lift (rest → every Bay_Slot → Hold_Door → rest, at the jib tip and counter-jib,
// from the crane's GLB rest bounds), the mast, every Bay_Slot box, Hold_Door + Hold_01..NN boxes, and Cargo_Door shut + swung open into its shelf;
// fitted straight down -Z at the fixed 18° / 38° vFOV inside the HUD–bar band with a PADCAM.margin (3%) margin of the width L/R and of the band T/B.
// Read from the pad GLB at load time, so AA1's moved crane / AA3's pad file re-fit by themselves. The override's load {ct, frame_w} is only a fallback.
const PADCAM = { easeSec: .8, margin: .03, boxH: 1.5, boxR: 1.2, arcN: 12 };
const LD = { p: 0, w: 0, want: false, src: '', fit: null };
const _ldc = { k: 1, dx: 0, dz: 0, ly: 0 };
function padCamAt(i) {
  const C = SITECAM[i]; if (i !== PADI || LD.w <= 0 || !C.load) return C;
  const L = C.load, w = LD.w; _ldc.k = C.k * Math.pow(L.k / C.k, w); _ldc.dx = C.dx + (L.dx - C.dx) * w; _ldc.dz = C.dz + (L.dz - C.dz) * w; _ldc.ly = C.ly + (L.ly - C.ly) * w; return _ldc;   // k in log space (as the crew camera)
}
function padLoadPts() {
  const PC = cg3.PC, R = cg3.pcRest, sh = cg3.ship; if (!cg3.padArt || !PC || !PC.base || !R || !sh || !cg3.holdDoor) return null;
  sh.updateMatrixWorld(true); const pts = [], V = (x, y, z) => pts.push(new THREE.Vector3(x, y, z)), b = PC.base, hd = cg3.holdDoor.clone().applyMatrix4(sh.matrixWorld);
  const box = (p) => { for (const dx of [-PADCAM.boxR, PADCAM.boxR]) for (const dz of [-PADCAM.boxR, PADCAM.boxR]) { V(p.x + dx, p.y, p.z + dz); V(p.x + dx, p.y + PADCAM.boxH, p.z + dz); } };
  const bays = cg3.baySlots || [PC.drop], aH = polar(PC, hd).a, aR = polar(PC, PC.drop).a, arcs = [];
  for (const bs of bays) { const aB = polar(PC, bs).a; arcs.push([aR, aB], [aB, aH]); box(bs); } arcs.push([aH, aR]);
  for (const [a0, a1] of arcs) for (let q = 0; q <= PADCAM.arcN; q++) { const a = lerpA(a0, a1, q / PADCAM.arcN), cx = Math.cos(a), cz = -Math.sin(a);
    V(b.x + R.tip * cx, R.top, b.z + R.tip * cz); V(b.x - R.cj * cx, R.top, b.z - R.cj * cz); }   // jib tip / counter-jib at the crane's top
  for (const dx of [-R.hw, R.hw]) for (const dz of [-R.hw, R.hw]) { V(b.x + dx, 0, b.z + dz); V(b.x + dx, R.top, b.z + dz); }   // mast + footing
  box(hd); const nArt = Math.min(cg3.holds.length, CG.holdCap); for (let i = 0; i < nArt; i++) box(cg3.holds[i].clone().applyMatrix4(sh.matrixWorld));   // load-camera fit stays on art Hold_01..10 (extra decks share that footprint)
  if (cg3.doorBox && cg3.doorBoxOpen) { const o = sh.getWorldPosition(new THREE.Vector3());   // door v2: shut box + open box (panel parked up, tray out on the sill)
    for (const D of [cg3.doorBox, cg3.doorBoxOpen]) for (const x of [D.min.x, D.max.x]) for (const y of [D.min.y, D.max.y]) for (const z of [D.min.z, D.max.z]) V(o.x + x, o.y + y, o.z + z); }
  else if (cg3.doorBox) { const D = cg3.doorBox, o = sh.getWorldPosition(new THREE.Vector3()), hgt = D.max.y - D.min.y, c = D.getCenter(new THREE.Vector3()), n = Math.hypot(c.x, c.z) || 1, ox = c.x / n * hgt, oz = c.z / n * hgt;
    for (const x of [D.min.x, D.max.x]) for (const z of [D.min.z, D.max.z]) { for (const y of [D.min.y, D.max.y]) V(o.x + x, o.y + y, o.z + z); V(o.x + x + ox, o.y + D.min.y, o.z + z + oz); } }   // shut + swung out flat (shelf)
  return pts;
}
function padLoadFit(pts, k0 = .05) {   // fitBox's method on a point set, from close in outwards (3% a step), with a fractional margin; k0 = start (rest fit: just outside the subject)
  const mc = camera.clone(); mc.clearViewOffset(); const bd = band(), mx = PADCAM.margin * W, my = PADCAM.margin * (bd.bot - bd.top), e = THREE.MathUtils.degToRad(CAM.elev), vt = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const bb = new THREE.Box3().setFromPoints(pts), t = { lx: (bb.min.x + bb.max.x) / 2, ly: Math.max(0, (bb.min.y + bb.max.y) / 2), lz: (bb.min.z + bb.max.z) / 2, k: k0 }, p = { x: 0, y: 0, z: 0 };
  const ext = () => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, bh = false; for (const v of pts) { toScreen(v.x, v.y, v.z, mc, p); if (p.z > 1) bh = true; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } return { x0, x1, y0, y1, bh }; };
  for (let n = 0; n < 240; n++, t.k *= 1.03) {
    for (let it = 0; it < 4; it++) { poseLook(mc, t.lx, t.ly, t.lz, t.k); const s = ext(); if (s.bh) break;
      const pxm = (H / 2) / (camera.userData.dist * t.k * vt); t.lx -= (W / 2 - (s.x0 + s.x1) / 2) / pxm; const dy = ((bd.top + bd.bot) / 2 - (s.y0 + s.y1) / 2) / pxm; t.ly += Math.cos(e) * dy; t.lz -= Math.sin(e) * dy; }
    poseLook(mc, t.lx, t.ly, t.lz, t.k); const s = ext();
    if (!s.bh && s.x0 >= mx && s.x1 <= W - mx && s.y0 >= bd.top + my && s.y1 <= bd.bot - my) return Object.assign(t, { fit: true, spare: { l: s.x0, r: W - s.x1, t: s.y0 - bd.top, b: bd.bot - s.y1 }, band: [bd.top, bd.bot], n: pts.length });
  }
  return null;
}
// ===== pad REST frame (Director 10/25): tighter on the ship so the landing legs read at 393×852 / 375×812. padRestPts() = the ship's SHIP_FIT meshes
// (hull + legs, gear posed legs-down) at the ship's pad rest height, thinned to support points (0.5 m y slices × 16 directions); padLoadFit() fits
// them inside the HUD–bar band with the same PADCAM.margin. Re-run on every fitSite(PADI) (pad load, aft skirt load, resize); fallback = CAM_OVERRIDE / Cam_Target.
function padRestPts() {
  const o = cg3.padArt, sh = cg3.ship; if (!o || !sh) return null;
  const pick = (names, re) => { const r = []; o.traverse(n => { if (names.includes(n.name) || (re && re.test(n.name))) r.push(n); }); return r; };
  const hullN = pick(SHIP_FIT.hull), legN = pick(SHIP_FIT.legs, SHIP_FIT.legRe); if (!hullN.length || !legN.length) return null;
  const G = cg3.gear, repose = !!(G && G.ph !== 'pad'); if (repose) G.update('land', 0, 0);   // legs down (the pad pose); updGear re-poses next frame
  try {
    sh.updateMatrixWorld(true); const dy = (cg3.shipY0 != null ? cg3.shipY0 : sh.position.y) - sh.position.y, ax = sh.getWorldPosition(new THREE.Vector3());
    const shown = (m) => { for (let q = m; q && q !== o && q !== sh; q = q.parent) if (!q.visible) return false; return true; };
    const meshes = new Set(), used = { hull: [], legs: [] };
    // LadderRung treads are parented under Ship_Placeholder so they telescope with the
    // stages. They are not part of the ship silhouette: counting their box verts (6 × 24)
    // pulls the L1 pad rest camera in. Skip them; the climb still draws them.
    const add = (n, key) => { let k = 0; n.traverse(m => { if (m.name === 'LadderRung') return; if (m.isMesh && m.geometry && m.geometry.attributes.position && shown(m)) { meshes.add(m); k++; } }); if (k || n.isBone) used[key].push(n.name); };
    hullN.forEach(n => add(n, 'hull')); legN.forEach(n => add(n, 'legs'));
    const ND = 16, SL = .5, best = new Map(), v = new THREE.Vector3(), dirs = [...Array(ND)].map((_, j) => [Math.cos(2 * Math.PI * j / ND), Math.sin(2 * Math.PI * j / ND)]);
    let n = 0;
    for (const m of meshes) { const p = m.geometry.attributes.position, sk = m.isSkinnedMesh && m.skeleton;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (sk) m.applyBoneTransform(i, v); v.applyMatrix4(m.matrixWorld); v.y += dy; n++;
        const sl = Math.floor(v.y / SL), rx = v.x - ax.x, rz = v.z - ax.z;
        for (let j = 0; j < ND; j++) { const key = sl * ND + j, d = rx * dirs[j][0] + rz * dirs[j][1], b = best.get(key); if (!b || d > b.d) best.set(key, { d, x: v.x, y: v.y, z: v.z }); } } }
    if (!n) return null;
    const pts = []; for (const b of best.values()) pts.push(new THREE.Vector3(b.x, b.y, b.z));
    o.traverse(f => { if (SHIP_FIT.footRe.test(f.name)) { f.getWorldPosition(v); v.y += dy; pts.push(v.clone()); } });   // foot joints (no mesh): the leg spread even if skinning were off
    pts.nodes = used; pts.verts = n; return pts;
  } finally { if (repose) G.ph = ''; }
}
const padRestK0 = (pts) => { const s = new THREE.Box3().setFromPoints(pts).getBoundingSphere(new THREE.Sphere()); return 1.2 * s.radius / camera.userData.dist; };   // camera starts outside the ship (from closer in the centring runs away)
function padRestApply() {              // after fitSite(PADI) set the override frame: replace it with the ship fit when the ship nodes are there
  if (padTowerWanted()) { applyPadMzCam(); return; }
  const C = SITECAM[PADI]; if (!C || !cg3.padArt) return;
  let pts = null, t = null; try { pts = padRestPts(); t = pts && padLoadFit(pts, padRestK0(pts)); } catch (e) { console.warn('pad rest camera: fit failed', e); }
  if (!t) { C.rest = 'override'; window.__ps3d.padRest = { src: 'override', why: pts ? 'no fit' : 'ship nodes missing' }; return; }
  const fw = 2 * camera.userData.dist * t.k * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  SITECAM[PADI] = { k: t.k, dx: t.lx - PADI * GAP, dz: t.lz, ly: t.ly, ct: true, d: camera.userData.dist * t.k, fw, ov: C.ov, rest: 'fit', spare: t.spare, band: t.band, n: t.n };
  window.__ps3d.padRest = { src: 'fit', ct: [+(t.lx - PADI * GAP).toFixed(2), +t.ly.toFixed(2), +t.lz.toFixed(2)], frame_w: +fw.toFixed(2), k: +t.k.toFixed(4),
    spare: Object.fromEntries(Object.entries(t.spare).map(([k, x]) => [k, +x.toFixed(1)])), band: t.band, n: t.n, verts: pts.verts, nodes: pts.nodes, fallback: { ct: C.ov ? 'override ' + C.ov : 'Cam_Target', frame_w: +(C.fw || 0).toFixed(2) } };
}
// the from-close-in start (k0 .05) can run away on some crane layouts (offline, AA3 v4 with the crane moved to 3.5, 8.32: 393×852 ct y −42, W 351):
// a fit whose look point leaves the point box (+ half its size) is thrown out, retried once from just outside (padRestK0), else the hand numbers
function padLoadSane(pts, t) { const b = new THREE.Box3().setFromPoints(pts), s = b.getSize(new THREE.Vector3()); b.expandByVector(s.multiplyScalar(.5)); return b.containsPoint(new THREE.Vector3(t.lx, t.ly, t.lz)); }
function padLoadTarget() {             // lazily, once per fitSite (pad load / resize): SITECAM[PADI].load in fitSite's shape
  const C = SITECAM[PADI], o = stationObjs[PADI]; if (!C || C.load !== undefined || !o || !camera.userData.dist) return C && C.load;
  let pts = null, t = null; try { pts = padLoadPts(); t = pts && padLoadFit(pts); if (t && !padLoadSane(pts, t)) t = padLoadFit(pts, padRestK0(pts)); if (t && !padLoadSane(pts, t)) t = null; } catch (e) { console.warn('pad load camera: fit failed', e); }
  if (t) { C.load = { k: t.k, dx: t.lx - PADI * GAP, dz: t.lz, ly: t.ly, src: 'fit', spare: t.spare, band: t.band, n: t.n }; }
  else { const ov = o.userData.camOv && o.userData.camOv.load; if (ov && ov.frame_w > 0 && ov.ct) { const d = (ov.frame_w / 2) / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
      C.load = { k: d / camera.userData.dist, dx: o.position.x + ov.ct.x - PADI * GAP, dz: o.position.z + ov.ct.z, ly: o.position.y + ov.ct.y, src: 'hand' }; } else C.load = null;
    if (cg3.padArt) console.warn('pad load camera: no fit (' + (pts ? pts.length + ' pts' : 'pad / crane not bound') + '), ' + (C.load ? 'hand numbers' : 'rest view only')); }
  if (C.load) C.load.fw = 2 * camera.userData.dist * C.load.k * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  return C.load;
}
function updPadCam(dt) {               // dt = wall-clock frame dt (not game speed)
  const c = S.cg, D = cg3.door; LD.want = S.site === PADI && !!cg3.padArt && !!c && !!c.pc && ((pcHold(c.pc.k) && c.sh && c.sh.st === 'pad') || !!(D && D.k > 1e-3));   // lift → box on the shelf → Hold_NN → door shut
  if (LD.want && SITECAM[PADI].load === undefined && cg3.pcRest) padLoadTarget();
  if (!SITECAM[PADI].load) { LD.p = LD.w = 0; return; }
  LD.p = clamp(LD.p + (LD.want ? dt : -dt) / PADCAM.easeSec, 0, 1); LD.w = fss(LD.p); LD.src = SITECAM[PADI].load.src;
}
let shK = 1;
function placeCamera() {
  const shot = window.__ps3d && window.__ps3d.shotCam;
  if (shot) { camera.position.set(shot.px, shot.py, shot.pz); camera.lookAt(shot.tx, shot.ty, shot.tz); camera.updateMatrixWorld(); return; }
  poseCam(camera, camX);
  const g = camSeg(camX), A = SITECAM[g.i0], B = SITECAM[g.i1], u = g.u, k = A.k + (B.k - A.k) * u, dx = A.dx + (B.dx - A.dx) * u, dz = A.dz + (B.dz - A.dz) * u;
  if (Math.abs(k - shK) > .01) { shK = k; Object.assign(sun.shadow.camera, { left: -22 * k, right: 22 * k, top: 22 * k, bottom: -22 * k, far: 120 * k }); sun.shadow.camera.updateProjectionMatrix(); }
  sun.position.set(camX + dx - 30 * k, 22 * k, dz + 18 * k); sun.target.position.set(camX + dx, 0, dz); }
const _v = new THREE.Vector3();
function toScreen(x, y, z, cam = camera, o = {}) { _v.set(x, y, z).project(cam); o.x = (_v.x + 1) / 2 * W; o.y = (1 - _v.y) / 2 * H; o.z = _v.z; return o; }
const _scr = { x: 0, y: 0, z: 0 }, _pt = { x: 0, y: 0, l: '' };   // reused by per-frame overlays (no per-frame allocations)
const mPerPx = () => (2 * camera.userData.dist * SITECAM[S.site].k * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) / W;   // finger tracks the ground 1:1 at the current station's framing

// ===== UI: tag, name, dots
$('tag').textContent = document.body.dataset.tag + (DEV ? ' · DEV' : '');
const nameEl = $('name'), dotsEl = $('dots');
ORD.forEach((i) => { const b = document.createElement('button'); b.setAttribute('aria-label', STATIONS[i]); dotsEl.appendChild(b); });   // dots in x order
function ui() { nameEl.textContent = STATIONS[S.site]; [...dotsEl.children].forEach((b, i) => b.classList.toggle('on', i === RANK[S.site])); if (window.__ps3d.nbUI) window.__ps3d.nbUI(); }   // gc-batch8: set once the building code below has run
function goSite(k) { k = clamp(k, 0, N - 1); if (k !== S.site) { S.site = k; save(); closeUp('site'); } target = SX[k]; ui(); }
dotsEl.addEventListener('pointerdown', (e) => {   // 44 px tap band: nearest dot wins
  e.stopPropagation(); cancelFocus('dot'); crewCancel('dot'); const r = dotsEl.getBoundingClientRect(); goSite(ORD[clamp(Math.round((e.clientX - r.left) / r.width * N - .5), 0, N - 1)]);
});
ui();

// ===== swipe: always exactly one station from S.site; tiny drags spring back; taps go to deposits, then to upgrade cards
let drag = null;
const TAP_PX = 10, TAP_MS = 800;   // pinch-zoom: ≤10 px stay = tap; further = swipe. 2+ fingers / pinch never taps.
canvas.addEventListener('pointerdown', (e) => {
  crewCancel('tap');                                              // any tap or swipe ends the boarding camera
  if (ecIsOpen()) { ecHangUp(); return; }                       // a tap on the scene first closes the Earth Coms panel
  if (drag) return; const t = e.timeStamp || performance.now();     // event time, so a busy frame can't distort the flick speed
  if (e.isPrimary === false) return;
  if (_ptrs.size > 1 || ZOOM.pinching || _pinch) return;         // multi-touch / pinch: never a card tap or station swipe start
  const pk = upSettled() ? (pickUp(e.clientX, e.clientY, performance.now()) || false) : null;   // gc-tapfix: + touch time (mover grace)   // gc-ui3 (EM 17:40 item 1): the card comes from what is under the finger at touchSTART (false = settled, nothing there; null = camera sliding)
  window.__ps3d.downPick = pk ? pk.t.id : pk;
  drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, t0: t, cx: camX, base: S.site, s: [[t, e.clientX]], moved: 0, pk };
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
});
canvas.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.id) return; const t = e.timeStamp || performance.now();
  const dx = e.clientX - drag.x0; drag.moved = Math.max(drag.moved, Math.hypot(dx, e.clientY - drag.y0));
  if (drag.moved > TAP_PX && FOC.i >= 0) cancelFocus('swipe');              // a swipe cancels a tier focus and takes over
  if (drag.moved > TAP_PX) closeUp('swipe');                                // UI-1: a swipe closes the open upgrade card (and, being a swipe, never opens one)
  const rb = RANK[drag.base], lo = rb > 0 ? SX[ORD[rb - 1]] : SX[ORD[0]] - GAP * .3, hi = rb < N - 1 ? SX[ORD[rb + 1]] : SX[ORD[N - 1]] + GAP * .3;   // x-order neighbours; 0.3·GAP overscroll at the ends
  camX = clamp(drag.cx - dx * mPerPx(), lo, hi);
  drag.s.push([t, e.clientX]); while (drag.s.length > 2 && t - drag.s[1][0] > 250) drag.s.shift();
});
function releaseVelocity(d, t, x) {        // average px/ms over the last 80 ms (position held between samples)
  const w0 = t - 80; let base = null;
  for (const s of d.s) if (s[0] <= w0) base = s;
  if (!base) return (x - d.x0) / Math.max(t - d.t0, 16);
  return (x - base[1]) / 80;
}
function endDrag(e) {
  if (!drag || (e && e.pointerId !== drag.id)) return;
  const t = (e && e.timeStamp) || performance.now(), x = e ? e.clientX : drag.s[drag.s.length - 1][1];
  const d = drag; drag = null; try { canvas.releasePointerCapture(d.id); } catch (_) {}
  const cancel = !e || e.type !== 'pointerup';                    // pointercancel / lost capture: coordinates can't be trusted → spring back
  const dx = cancel ? 0 : x - d.x0, v = cancel ? 0 : releaseVelocity(d, t, x);
  let dir = 0;                                                     // velocity only picks the direction; the step is always exactly 1
  if (Math.abs(dx) > 0.15 * W) dir = dx < 0 ? 1 : -1;
  else if (Math.abs(v) > 0.35 && Math.abs(dx) >= 30) dir = v < 0 ? 1 : -1;   // a flick needs speed AND ≥30 px travel
  window.__ps3d.lastSwipe = { dx, v: +v.toFixed(3), dir, from: d.base };
  if (!dir && d.moved <= TAP_PX && t - d.t0 <= TAP_MS && !cancel && !ZOOM.pinching && _ptrs.size <= 1) { camX = d.cx; greetDismiss('world'); tap(d.x0, d.y0, d.pk); }   // ca-greetpass: a world tap takes the Welcome greeting down AND goes on to what was tapped   // camX: undo the ≤ 12 px drag pan, so the pick sees the scene the finger went down on   // gc-ui2 (EM 15:52 item 1): lifted within 800 ms AND moved ≤ 12 px; picks at the touch-START point
  goSite(stepSite(d.base, dir));   // one step in x order
}
canvas.addEventListener('pointerup', endDrag); canvas.addEventListener('pointercancel', endDrag); canvas.addEventListener('lostpointercapture', endDrag);

// ===== Pinch / trackpad / wheel zoom (does not steal one-finger station swipe)
const _ptrs = new Map(); // pointerId → {x,y}
let _pinch = null; // {d0, z0, mx, my}
function _pinchMid() {
  const a = [..._ptrs.values()]; if (a.length < 2) return null;
  return { x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2, d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) };
}
function zoomPtrsReset() {   // every gesture starts fresh: drop leftover fingers from a missed end/cancel
  _ptrs.clear();
  _pinch = null;
  ZOOM.pinching = false;
}
function _ptrDown(e) {
  if (e.isPrimary && _ptrs.size) zoomPtrsReset();   // a new primary contact is a new gesture
  _ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
  if (_ptrs.size >= 2) {
    const m = _pinchMid();
    if (m && m.d > 8) { _pinch = { d0: m.d, z0: ZOOM.z, mx: m.x, my: m.y }; ZOOM.pinching = true; if (drag) { try { canvas.releasePointerCapture(drag.id); } catch (_) {} drag = null; } }
  }
}
function _ptrMove(e) {
  if (!_ptrs.has(e.pointerId)) return;
  _ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (_pinch && _ptrs.size >= 2) {
    const m = _pinchMid(); if (!m || m.d < 4) return;
    const target = zoomClamp(_pinch.z0 * (_pinch.d0 / Math.max(1e-3, m.d)));   // spread = zoom in, pinch = zoom out (approved)
    const factor = target / Math.max(1e-6, ZOOM.z);
    zoomApply(factor, m.x, m.y);
    e.preventDefault();
  }
}
function _ptrUp(e) {
  if (e && e.pointerId != null) _ptrs.delete(e.pointerId);
  if (_ptrs.size < 2) { _pinch = null; ZOOM.pinching = false; }
  if (_ptrs.size === 0) zoomPtrsReset();
}
function _ptrLost(e) {
  if (e && e.buttons) return;   // still down: we only released capture (swipe → pinch handoff)
  _ptrUp(e);
}
function _touchEnd(e) {
  if (!e.touches || e.touches.length === 0) { zoomPtrsReset(); return; }
  if (e.changedTouches) for (const t of e.changedTouches) { _ptrs.delete(t.identifier); if (t.identifier != null) _ptrs.delete(t.identifier); }
  if (_ptrs.size < 2) { _pinch = null; ZOOM.pinching = false; }
}
canvas.addEventListener('pointerdown', _ptrDown, true);
canvas.addEventListener('pointermove', _ptrMove, true);
canvas.addEventListener('pointerup', _ptrUp, true);
canvas.addEventListener('pointercancel', _ptrUp, true);
canvas.addEventListener('lostpointercapture', _ptrLost, true);
// Window-level end/cancel/move: a finger lifting or sliding off the canvas must not leave a stale entry (iPhone: "fingers always on the screen").
window.addEventListener('pointerup', _ptrUp, true);
window.addEventListener('pointercancel', _ptrUp, true);
window.addEventListener('pointermove', _ptrMove, true);
window.addEventListener('lostpointercapture', _ptrLost, true);
for (const ev of ['touchend', 'touchcancel']) window.addEventListener(ev, _touchEnd, { capture: true, passive: true });
window.addEventListener('blur', zoomPtrsReset);
document.addEventListener('visibilitychange', () => { if (document.hidden) zoomPtrsReset(); });
function _gesture(e) {
  const onGame = e.target === canvas || (canvas && canvas.contains(e.target));
  if (onGame) e.preventDefault();
  if (e.type === 'gestureend') zoomPtrsReset();
}
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) window.addEventListener(ev, _gesture, { capture: true, passive: false });
canvas.addEventListener('wheel', (e) => {
  // Trackpad pinch = ctrl+wheel on macOS; plain wheel also zooms the game cam.
  e.preventDefault();
  const factor = Math.exp((e.deltaY || 0) * 0.0015);
  zoomApply(factor, e.clientX, e.clientY);
}, { passive: false });

// ===== HUD
if (CFG.showCrystals) $('cry').closest('.cell').hidden = false;
const MONEY_ICON_URL = '../qa3d/ui/icon_coin_64.png?v=r3c';     // 1x gold Starship coin (Jacob 11/16 coin 2). Swap these consts or the files; do not hard-code a second money icon.
const MONEY_ICON_URL_2X = '../qa3d/ui/icon_coin_128.png?v=r3c'; // 2x / retina
{ const ico = document.querySelector('#hud i.hi.cr');
  if (ico) {
    const set = 'image-set(url("' + MONEY_ICON_URL + '") 1x, url("' + MONEY_ICON_URL_2X + '") 2x)';
    ico.style.backgroundColor = 'transparent';
    ico.style.backgroundImage = set;
    ico.style.backgroundSize = 'contain';
    ico.style.backgroundRepeat = 'no-repeat';
    ico.style.backgroundPosition = 'center';
    ico.style.webkitMask = 'none';
    ico.style.mask = 'none';
  }
}
const moneyEl = $('money'), rateEl = $('rate'), cryEl = $('cry'), binEl = $('bin'), binFill = binEl.firstElementChild;
let lastMoneyTxt = '', lastMoneyV = 0, lastBin = -1, lastShipTxt = '';
moneyEl.addEventListener('animationend', (e) => { if (e.animationName === 'tick') moneyEl.classList.remove('tick'); });
function shipTripPct(s, t, half) {   // 0–100 on the outbound (half=0) or return (half=1) leg, from saved trip stamps
  const dur = shipDur(CG.awaySec, s) * 1000; if (!(dur > 0)) return 0;
  const u = clamp((t - s.t0) / dur, 0, 1);
  return Math.round(clamp((half ? u - 0.5 : u) / 0.5, 0, 1) * 100);
}
function shipHudLine(c, t) {           // compact live status for the top HUD (fits 375 px)
  if (typeof shipUpgradeBusy === 'function' && shipUpgradeBusy(S)) return 'At bay';
  const s = c && c.sh; if (!s) return 'Ship: At pad';
  if (s.st === 'pad') {
    if (c.rd || (c.pc && pcHold(c.pc.k))) return 'Loading';
    // Stacked with room in the hold: stay on 'Loading' (no crane) until the next mount turn.
    if (mzCargoBlocked() && holdN(c) < holdCap()) return 'Loading';
    return 'Ship: At pad';
  }
  if (s.st === 'stack') return 'Stacking';
  if (s.st === 'board' && s.stk) return 'Boarding';   // Lv20+ booster path only; mount board stays 'Launching'
  if (s.st === 'board' || s.st === 'launch') return 'Launching';
  if (s.st === 'away') return (t < s.t0 + shipDur(CG.awaySec, s) * 500) ? ('To Earth ' + shipTripPct(s, t, 0) + '%') : ('Returning ' + shipTripPct(s, t, 1) + '%');
  if (s.st === 'land') return 'Landing';
  if (s.st === 'deboard') return 'Ship: At pad';
  return 'Ship: At pad';
}
const SHIP2_SUF = ' · 2 docked';
function shipHudText(t = nowMs()) {
  const a = shipHudLine(S.cg, t);
  const ship2 = !!(S.bay && S.bay.own && S.bay.own.ship2);
  if (ship2 && a !== 'At bay') return a + SHIP2_SUF;   // second hull is at the bay; the line is the active / nearest trip
  return a;
}
let lastShipFull = '', lastShipFitW = -1, lastShipFitted = '';
function shipHudFit(full) {            // drop ' · 2 docked' only when the mid cell can't fit the full line; measure on text/viewport change, not every frame
  const vw = rateEl.clientWidth || window.innerWidth;
  if (full === lastShipFull && vw === lastShipFitW && lastShipFitted !== '') return lastShipFitted;
  lastShipFull = full; lastShipFitW = vw;
  if (!full.endsWith(SHIP2_SUF)) { lastShipFitted = full; return full; }
  rateEl.textContent = full; rateEl.classList.toggle('long', full.length > 18);
  const w = rateEl.clientWidth;
  if (!(w > 0)) { lastShipFitted = full; return full; }
  lastShipFitted = (rateEl.scrollWidth > w + 1) ? full.slice(0, -SHIP2_SUF.length) : full;
  return lastShipFitted;
}
function shipHudRefit() { lastShipFitW = -1; lastShipTxt = ''; if (typeof hud === 'function') hud(); }
window.addEventListener('resize', shipHudRefit);
window.addEventListener('orientationchange', shipHudRefit);
function shipLaunchFrac(s, t) {        // boarding + climb, 0–1, from the frozen board clock and launchSec
  const b = (s.bsec > 0 ? s.bsec : (s.st === 'board' ? boardSec(s) : 0));
  const L = shipDur(CG.launchSec, s);
  const total = (b + L) * 1000; if (!(total > 0)) return 0;
  const elapsed = s.st === 'board' ? (t - s.t0) : (b * 1000 + (t - s.t0));
  return clamp(elapsed / total, 0, 1);
}
function shipBayWorkFrac(t = nowMs()) {   // read-only: existing S.upg + SU.schedule; do not start or edit the job
  t = yardClock(t);
  if (!(S.upg && S.upg.t0 > 0)) return 0;
  const work = S.upg.workSec > 0 ? +S.upg.workSec : WORK_SEC_DEFAULT;
  const env = (typeof suEnv === 'function') ? suEnv() : null;
  const padX = env && env.padX, bayX = env && env.bayX;
  const sch = (SU && SU.schedule && padX != null && bayX != null) ? SU.schedule(padX, bayX, work) : null;
  const end = sch && sch.tEnd > 0 ? sch.tEnd : work;
  if (!(end > 0)) return 0;
  if (shipUpgradeRingWait() && sch) t = Math.min(t, S.upg.t0 + sch.tWork0 * 1000);   // ring economy: the bar holds while the job waits for a ring
  return clamp((t - S.upg.t0) / (end * 1000), 0, 1);
}
function shipHudFrac(t = nowMs()) {    // mid-HUD bar, same ship / line as shipHudText, 0–1
  if (typeof shipUpgradeBusy === 'function' && shipUpgradeBusy(S)) return shipBayWorkFrac(t);
  const c = S.cg, s = c && c.sh; if (!s) return 0;
  if (s.st === 'stack') { const d = mzStackSec() * 1000; return d > 0 ? clamp((t - s.t0) / d, 0, 1) : 0; }
  if (s.st === 'pad' || s.st === 'deboard') { const cap = holdCap(); return cap > 0 ? clamp((s.hold || 0) / cap, 0, 1) : 0; }
  if (s.st === 'board' || s.st === 'launch') return shipLaunchFrac(s, t);
  if (s.st === 'away') {
    const half = (t < s.t0 + shipDur(CG.awaySec, s) * 500) ? 0 : 1;
    return shipTripPct(s, t, half) / 100;   // exactly the N% in the status text
  }
  if (s.st === 'land') { const dur = shipDur(CG.landSec, s) * 1000; return dur > 0 ? clamp((t - s.t0) / dur, 0, 1) : 0; }
  return 0;
}
function hud() {
  const mt = DEV ? '∞' : fmt(S.money); if (mt !== lastMoneyTxt) { moneyEl.textContent = mt; lastMoneyTxt = mt; moneyEl.classList.toggle('long', mt.length > 10);
    if (S.money > lastMoneyV && !moneyEl.classList.contains('bump')) moneyEl.classList.add('tick'); }   // soft tick on any increase (transform/opacity only, no forced reflow)
  lastMoneyV = S.money;
  const st = shipHudFit(shipHudText()); if (st !== lastShipTxt) { rateEl.textContent = st; lastShipTxt = st; rateEl.classList.toggle('long', st.length > 18); }
  if (CFG.showCrystals) cryEl.textContent = S.crystals;   // paid currency (real money only); hidden until the shop lands
  const bf = shipHudFrac(); if (Math.abs(bf - lastBin) > .002) { lastBin = bf; binFill.style.transform = 'scaleX(' + bf.toFixed(3) + ')'; }   // ship-status bar; transform only, skip no-op writes
  if (binEl.classList.contains('full')) binEl.classList.remove('full');   // no truck-bed .full glow on this cell
}
// money pops: chunks and '+$X' fly to the HUD money counter (the HUD dims while an Earth Coms toast rings; the counter stays the target)
const hudEl = $('hud');
const cashTarget = () => moneyEl;
function bumpMoney() { const el = cashTarget(); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
function pop(text, x, y, cls = '') {
  const el = document.createElement('div'); el.className = 'pop ' + cls; el.textContent = text;
  el.style.left = x + 'px'; el.style.top = y + 'px'; document.body.appendChild(el); el.addEventListener('animationend', () => el.remove(), { once: true }); setTimeout(() => el.remove(), 4000);   // remove when the fade has really finished (a hitch can't cut it short); 4 s fallback if animations never run
}
function moneyXY() { const r = cashTarget().getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
function popXY() { const m = moneyXY(); return { x: m.x, y: m.y + 30 }; }   // under the HUD money
function smallPop(v) {                 // off-screen payouts: a small '+$' next to the HUD money counter
  const r = moneyEl.parentNode.getBoundingClientRect(); pop('+' + fmt(v), Math.min(W - 30, r.right - 18), r.bottom + 10, 'small'); bumpMoney();
  window.__ps3d.lastSmallPop = { v, at: nowMs() };
}

// ===== ore chunks: 2 instanced meshes (He-3 cyan glow, platinum silver), fly from the hopper to the money counter
const CH_MAX = 32, CHK = 3;          // CHK: chunk start scale (readable at the Mine's 37 m frame), 1 at the counter
const chGeo = new THREE.BoxGeometry(.34, .34, .34);
const chMesh = [
  new THREE.InstancedMesh(chGeo, new THREE.MeshStandardMaterial({ color: 0x46e6ff, emissive: 0x20c8ff, emissiveIntensity: 1.6, roughness: .4 }), CH_MAX),
  new THREE.InstancedMesh(chGeo, new THREE.MeshStandardMaterial({ color: 0xdfe4ec, metalness: .9, roughness: .28, emissive: 0x30343a }), CH_MAX),
];
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
chMesh.forEach(m => { m.frustumCulled = false; for (let i = 0; i < CH_MAX; i++) m.setMatrixAt(i, ZERO); scene.add(m); });
const chunks = []; const freeIdx = [[...Array(CH_MAX).keys()], [...Array(CH_MAX).keys()]];
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _t = new THREE.Vector3();
function counterWorld(out) {         // money counter's screen point, 12 m in front of the camera
  const m = moneyXY(); out.set(m.x / W * 2 - 1, -(m.y / H) * 2 + 1, 0.5).unproject(camera);
  return out.sub(camera.position).normalize().multiplyScalar(12).add(camera.position);
}
function flyChunks(n, from, value, cls, noPop) {   // noPop: the caller already showed '+$X' in the world
  window.__ps3d.lastFly = { target: cashTarget().id, ...moneyXY() };
  n = Math.min(n, 12); let first = true;
  for (let i = 0; i < n; i++) {
    const kind = i % 3 === 2 ? 1 : 0; const idx = freeIdx[kind].pop(); if (idx === undefined) continue;
    chunks.push({ kind, idx, t: -i * 0.07, dur: 0.75 + Math.random() * .15, p0: from.clone().add(new THREE.Vector3((Math.random() - .5) * .8 * CHK, Math.random() * .4 * CHK, (Math.random() - .5) * .6 * CHK)),
      up: 2.5 + Math.random() * 2, spin: Math.random() * 6, done: first ? () => { if (noPop) return bumpMoney(); const m = popXY(); pop('+' + fmt(value), m.x, m.y, cls); bumpMoney(); } : null });
    first = false;
  }
  if (!n || first) { if (noPop) return bumpMoney(); const m = popXY(); pop('+' + fmt(value), m.x, m.y, cls); bumpMoney(); }
}
function updChunks(dt) {
  if (!chunks.length) return; counterWorld(_t);
  for (let i = chunks.length - 1; i >= 0; i--) {
    const c = chunks[i]; c.t += dt; const u = clamp(c.t / c.dur, 0, 1), k = ease(u);
    if (c.t < 0) { chMesh[c.kind].setMatrixAt(c.idx, ZERO); continue; }
    _p.copy(c.p0).lerp(_t, k); _p.y += Math.sin(u * Math.PI) * c.up * (1 - u * .5);
    _s.setScalar((1 - .55 * u) * (CHK - (CHK - 1) * u)); _q.setFromEuler(_e.set(c.spin * u, c.spin * .7 * u, 0));
    chMesh[c.kind].setMatrixAt(c.idx, _m.compose(_p, _q, _s));
    if (u >= 1) { chMesh[c.kind].setMatrixAt(c.idx, ZERO); freeIdx[c.kind].push(c.idx); const ls = toScreen(_p.x, _p.y, _p.z); window.__ps3d.lastLand = { x: Math.round(ls.x), y: Math.round(ls.y), target: cashTarget().id }; if (c.done) c.done(); chunks.splice(i, 1); }
  }
  chMesh.forEach(m => m.instanceMatrix.needsUpdate = true);
}


const SA = { el: null };   // safe-area insets as the CSS sees them (env(safe-area-inset-*)), read off a hidden probe
function safeArea() { if (!SA.el) { SA.el = document.createElement('div'); SA.el.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px) 0'; document.body.appendChild(SA.el); }
  const cs = getComputedStyle(SA.el); return { t: parseFloat(cs.paddingTop) || 0, b: parseFloat(cs.paddingBottom) || 0 }; }
function band() {                     // Playtester 20:58: the safe-area insets are part of the band (59/34 px on a 393×852 iPhone → y 165–534)
  const sa = safeArea(), top = Math.max(hudEl.getBoundingClientRect().bottom, 120, sa.t) + 24;   // station title moved to the bottom (above the dots); top of the band = under the HUD/Eve band (unchanged 144 px)
  const sheetTop = innerHeight - 250 - sa.b;   // UI-2: the drag-up sheet is gone; its fixed 250 px + safe-area bottom strip still bounds the band so every station framing stays as it was
  return { top, bot: Math.min(sheetTop, dotsEl.getBoundingClientRect().top, nameEl.getBoundingClientRect().top, innerHeight - sa.b) - 34, l: 34, r: W - 34, sat: sa.t, sab: sa.b };
}
// ===== HT-04 haul loop (no scoop). The truck's state is purely its position along the whole loop, computed from saved timestamps (S.tk),
// so it is right on any station, after a reload and after time away; every load pays exactly once.
//   fill under the chute (Path_Load) → auto-depart when full → Path_Out_01..04 (exact next_leg arcs) → temp haul road (z 9)
//   → Refinery Truck_Path_01..07 (U-turn) → reverse 4 m → Truck_Dump → truck_dump 3 s (base load pays as the tip starts)
//   → Truck_Exit → temp road (z 0) → Path_Ret_01..08 (exact arcs) → Path_Load_Approach → reverse 4.3 m under the chute
//   The lanes cross at Path_Ret_04 (Mine x 19.5, z 9). One truck today; with more trucks the loaded (outbound) truck must get priority there.
const ROAD = { tile: 8, x0: MX + 26, n: 11, zIn: 9, zOut: 0, last: ROAD_LAST_SCALE };   // tiles at world x = 160 + 26 + 8i (i 0..10); tile 10 scaled ROAD_LAST_SCALE along X
const roadTileM = (i, z = 0) => new THREE.Matrix4().makeTranslation(ROAD.x0 + ROAD.tile * i, 0, z).multiply(new THREE.Matrix4().makeScale(i === ROAD.n - 1 ? ROAD.last : 1, 1, 1));
const TV = { v: 8.33, ease: 3, brake: 4, revRef: 1.5, dump: 3.0, settle: 0.4, revMine: 2.0, wheelR: 0.853 };   // revRef/revMine are recomputed in buildRoute from the reverse distance at ≤ TURN_ACC
const revSec = (d) => Math.max(1, Math.sqrt(6 * d / TURN_ACC));   // smoothstep move of d metres: peak accel 6d/T² = TURN_ACC
const R = { pOut: null, pBack: null, kOut: null, kBack: null, legOut: 0, legBack: 0, tl: null, mode: '' };
const mw = (n) => [MX + MK[n].x, MK[n].z], rw = (n) => [RX + RMK[n].x, RMK[n].z];
function line(a, b, step = 4) { const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)), o = []; for (let i = 1; i <= n; i++) o.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); return o; }
function dedupe(pts) { const o = []; for (const p of pts) { const q = o[o.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > .3) o.push(p); } return o; }
const PATH_STEP = .025;             // B2/B3 (21:2x): 2.5 cm samples — at 0.2 m the polyline corners in the r 4.5 turns read as ±0.3 m/s² speed ripple in pose-sampled accel
function samplePath(pts) {          // centripetal Catmull-Rom through the markers, resampled every ~PATH_STEP m by arc length
  pts = dedupe(pts);
  const c = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal'); c.arcLengthDivisions = Math.max(20000, Math.ceil(c.getLength() / PATH_STEP * 4));
  const n = Math.ceil(c.getLength() / PATH_STEP) + 1, sp = c.getSpacedPoints(n - 1), X = new Float64Array(n), Z = new Float64Array(n), C = new Float64Array(n);
  for (let i = 0; i < n; i++) { X[i] = sp[i].x; Z[i] = sp[i].z; if (i) C[i] = C[i - 1] + Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]); }
  return { n, X, Z, C, L: C[n - 1] };
}
function sOf(P, p) { let b = 0, bd = Infinity; for (let i = 0; i < P.n; i++) { const d = (P.X[i] - p[0]) ** 2 + (P.Z[i] - p[1]) ** 2; if (d < bd) { bd = d; b = i; } } return P.C[b]; }
function pathAt(P, s, o) { s = clamp(s, 0, P.L); let lo = 0, hi = P.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P.C[m] <= s) lo = m; else hi = m; }
  const u = (s - P.C[lo]) / Math.max(1e-9, P.C[hi] - P.C[lo]); o.x = P.X[lo] + (P.X[hi] - P.X[lo]) * u; o.z = P.Z[lo] + (P.Z[hi] - P.Z[lo]) * u;
  if (!P.H) { P.H = new Float64Array(P.n); const hw = Math.round(.6 / PATH_STEP); for (let i = 0; i < P.n; i++) { const a = Math.max(0, i - hw), b = Math.min(P.n - 1, i + hw); P.H[i] = Math.atan2(-(P.Z[b] - P.Z[a]), P.X[b] - P.X[a]); } }
  o.yaw = lerpA(P.H[lo], P.H[hi], clamp(u, 0, 1)); return o; }   // B5: tangent per sample, blended between samples (no per-sample heading steps)
// Speed profile (Director 10/23 evening): 8.33 m/s on straights, TURN_SPEED through curves, eased between them.
// Built per sample of the path P: limit(s) = min( curve limit, start ease (0→v over da, as before), stop ease (v→0 over the last dd, as before) ),
// where the curve limit is TURN_SPEED wherever the heading turns tighter than TURN_R_MAX, smoothed by forward/backward passes at TURN_ACC m/s².
// Each sample-to-sample step has constant acceleration, so position and speed are exact closed forms of time (no jumps, timeline = pure function of t).
function kin(P, da, dd, v) {
  // Playtester B2/B3 + Director B4 (20:58): starts and ends at 0, |accel| ≤ TURN_ACC everywhere (da/dd only shorten it further); bends closer
  // than TURN_GAP m (straight between them) hold TURN_SPEED through the gap instead of a short speed-up.
  const n = P.n, C = P.C, L = P.L, V = new Float64Array(n), T = new Float64Array(n), cl = new Float64Array(n).fill(v), w = Math.round(1 / PATH_STEP);
  const hd = (i) => { const a = Math.max(0, i - w), b = Math.min(n - 1, i + w); return Math.atan2(P.Z[b] - P.Z[a], P.X[b] - P.X[a]); };
  let last = -1, bends = 0;
  for (let i = 0; i < n; i++) {                 // curvature from heading change over ±1 m
    const a = Math.max(0, i - w), b = Math.min(n - 1, i + w); if (b - a < 2) continue;
    let dh = hd(b) - hd(a); dh = Math.atan2(Math.sin(dh), Math.cos(dh)); const ds = C[b] - C[a];
    if (ds > 1e-6 && Math.abs(dh) / ds > 1 / TURN_R_MAX) {
      cl[i] = Math.min(v, TURN_SPEED);
      if (last >= 0 && i - last > 1) { if (C[i] - C[last] < TURN_GAP) for (let j = last + 1; j < i; j++) cl[j] = Math.min(v, TURN_SPEED); else bends++; }
      if (last < 0) bends++; last = i;
    }
  }
  const aS = Math.min(TURN_ACC, v * v / (2 * da)), aB = Math.min(TURN_ACC, v * v / (2 * dd));
  cl[0] = 0; for (let i = 1; i < n; i++) cl[i] = Math.min(cl[i], Math.sqrt(cl[i - 1] ** 2 + 2 * aS * (C[i] - C[i - 1])));          // forward: from rest, ≤ aS
  cl[n - 1] = 0; for (let i = n - 2; i >= 0; i--) cl[i] = Math.min(cl[i], Math.sqrt(cl[i + 1] ** 2 + 2 * aB * (C[i + 1] - C[i])));   // backward: to rest, ≤ aB
  for (let i = 0; i < n; i++) V[i] = cl[i];
  for (let i = 1; i < n; i++) { const vs = V[i - 1] + V[i]; T[i] = T[i - 1] + (vs > 1e-9 ? 2 * (C[i] - C[i - 1]) / vs : 0); }
  let vmin = v, amax = 0, dmax = 0; for (let i = 1; i < n; i++) { const ds = C[i] - C[i - 1]; if (ds < 1e-9) continue; const ac = (V[i] ** 2 - V[i - 1] ** 2) / (2 * ds); amax = Math.max(amax, ac); dmax = Math.max(dmax, -ac); }
  for (let i = 1; i < n - 1; i++) if (V[i] > 1e-3 && C[i] > 6 && C[i] < L - 6) vmin = Math.min(vmin, V[i]);
  return { L, n, C, V, T: T[n - 1], Ts: T, v, da, dd, vmin, amax, dmax, bends };
}
function kinAt(k, t, o) {
  if (t <= 0) { o[0] = k.C[0]; o[1] = 0; return o; }   // ca-truckrot: C[0] (0 on a whole-path profile)
  if (t >= k.T) { o[0] = k.L; o[1] = 0; return o; }
  let lo = 0, hi = k.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k.Ts[m] <= t) lo = m; else hi = m; }
  const dt = k.Ts[hi] - k.Ts[lo], v0 = k.V[lo], v1 = k.V[hi], a = dt > 1e-12 ? (v1 - v0) / dt : 0, u = t - k.Ts[lo];
  o[0] = Math.min(k.C[hi], k.C[lo] + v0 * u + .5 * a * u * u); o[1] = v0 + a * u; return o;
}
function kinT(k, s) {               // time at which the profile reaches arc length s
  if (s <= k.C[0]) return 0; if (s >= k.L) return k.T;
  let lo = 0, hi = k.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k.C[m] <= s) lo = m; else hi = m; }
  const v0 = k.V[lo], v1 = k.V[hi], ds = k.C[hi] - k.C[lo], d = s - k.C[lo]; if (ds < 1e-12) return k.Ts[lo];
  const vs = Math.sqrt(Math.max(0, v0 * v0 + (v1 * v1 - v0 * v0) * d / ds)); return k.Ts[lo] + (v0 + vs > 1e-9 ? 2 * d / (v0 + vs) : 0);
}
// Dense centre line from a marker to the next one, following its extras.next_leg exactly (straight, or arc about centre_glTF with sweep_deg).
// Arc direction comes from the marker's heading (extras.yaw_deg about +Y: 0 = +X, -90 = +Z), so it does not depend on the left/right convention.
function legPts(n, nx, step = 0.25) {
  const m = MK[n], a = [MX + m.x, m.z], b = nx; let L = m.e && m.e.next_leg; try { if (typeof L === 'string') L = JSON.parse(L); } catch (e) { L = null; }
  if (!L || L.type !== 'arc' || !L.centre_glTF) return line(a, b, step);
  const cx = MX + L.centre_glTF[0], cz = L.centre_glTF[2], r = Math.hypot(a[0] - cx, a[1] - cz), a0 = Math.atan2(a[1] - cz, a[0] - cx);
  const yw = ((m.e.yaw_deg != null ? m.e.yaw_deg : 0) * Math.PI) / 180, hx = Math.cos(yw), hz = -Math.sin(yw);
  const sg = (-Math.sin(a0) * hx + Math.cos(a0) * hz) >= 0 ? 1 : -1, sw = ((L.sweep_deg || 90) * Math.PI) / 180, k = Math.max(2, Math.ceil(r * sw / step)), o = [];
  for (let i = 1; i <= k; i++) { const t = a0 + sg * sw * i / k; o.push([cx + r * Math.cos(t), cz + r * Math.sin(t)]); }
  o[o.length - 1] = b; return o;
}
function chainPts(names, end) { const o = [mw(names[0])]; for (let i = 0; i < names.length; i++) { const nx = i + 1 < names.length ? mw(names[i + 1]) : end; if (nx) o.push(...legPts(names[i], nx)); } return o; }
const sortedMk = (re) => Object.keys(MK).filter(n => re.test(n) && !MK[n].fb).sort((a, b) => { const x = a.match(/(\d+)$/), y = b.match(/(\d+)$/); return x && y ? +x[1] - +y[1] : a < b ? -1 : 1; });
// Route. Marker-driven when the Mine GLB has Path_Out_* / Path_Ret_* (sorted by suffix): out on the inbound lane (z +9), return on the z 0 lane.
// Otherwise the INTERIM route: z +9 lane both ways across the gap (lane change on the Refinery's own road apron, no S-curve in the gap),
// back into the Mine's loop (Path_05..15) at the same flat speed → Path_Load_Approach → 2 s reverse under the chute.
function buildRoute() {
  const TP1 = rw('Truck_Path_01'), tp = (n) => rw('Truck_Path_0' + n), dp = rw('Truck_Dump'), ex = rw('Truck_Exit'), AP = mw('Path_Load_Approach');
  const outN = sortedMk(/^Path_Out_/), retN = sortedMk(/^Path_Ret_/);
  const uturn = [tp(3), tp(4), tp(5), tp(6), tp(7)];
  let out, back, legA, legB, legC, legD;           // haul leg out: legA → legB; back: legC → legD
  if (outN.length >= 2 && retN.length >= 2) {
    R.mode = 'markers';
    const O = outN.map(mw), Rt = retN.map(mw);
    legA = O[O.length - 1]; legD = Rt[0]; legB = TP1; legC = ex;
    out = [...chainPts(['Path_Load', ...outN.filter(n => n !== outN[outN.length - 1])], legA), ...line(legA, TP1, 2), ...line(TP1, tp(2), 2), ...uturn];   // Path_Load's next_leg is the 4.3 m straight
    back = [dp, ...line(dp, ex, 2), ...line(ex, legD, 2), ...v3hMineReturn(legD, AP)];   // v3h: east of the old west U-turn so the box clears the gallery truss
  } else {
    R.mode = 'interim';
    const RE = mw('Road_Entry'), RJ = [MX + 17, ROAD.zIn], lc = [];
    for (let i = 0; i <= 8; i++) { const u = i / 8; lc.push([RX - 20 - 18 * u, ROAD.zIn * u * u * (3 - 2 * u)]); }   // lane change z 0 → z 9 on the Refinery road (x −20 … −38 local)
    legA = RE; legB = TP1; legC = [RX - 46, ROAD.zIn]; legD = RJ;
    out = [mw('Path_Load'), mw('Path_01'), mw('Path_02'), mw('Path_03'), mw('Path_04'), RE, ...line(RE, TP1, 8), ...line(TP1, tp(2), 8), ...uturn];
    back = [dp, ...line(dp, lc[0], 6), ...lc.slice(1), ...line(lc[8], RJ, 8),
      ...['05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15'].map(k => mw('Path_' + k)), [MX - 2, 4.6], [MX + 2, 4.5], [MX + 5.5, 4.5], AP];
  }
  R.pOut = samplePath(out); R.pBack = samplePath(back);
  { const a = rw('Truck_Path_07'), b = rw('Truck_Dump'), c = mw('Path_Load_Approach'), d = mw('Path_Load');
    TV.revRef = +revSec(Math.hypot(b[0] - a[0], b[1] - a[1])).toFixed(3); TV.revMine = +revSec(Math.hypot(d[0] - c[0], d[1] - c[1])).toFixed(3);
    R.yRev = Math.atan2(-(a[1] - b[1]), a[0] - b[0]); R.yMine = Math.atan2(-(c[1] - d[1]), c[0] - d[0]);   // reversing: the nose points back along the move
    const _ye = {}; R.yOutEnd = R.pOut.n > 4 ? pathAt(R.pOut, R.pOut.L, _ye).yaw : R.yRev;   // = the path's own end tangent (pathAt), so the reverse starts with no yaw step
    R.yBackEnd = R.pBack.n > 4 ? pathAt(R.pBack, R.pBack.L, _ye).yaw : R.yMine; }
  const sA = sOf(R.pOut, legA), sB = sOf(R.pOut, legB), sU = sOf(R.pOut, tp(3));
  R.legOut = sB - sA; const v = TV.v;                                   // 8.33 m/s on straights, TURN_SPEED through curves (Director 10/23)
  R.kOut = kin(R.pOut, TV.ease, TV.brake, v);                          // eased only where the truck stops: away from the chute, into the stop before the intake reverse
  const sC = sOf(R.pBack, legC), sD = sOf(R.pBack, legD);
  R.legBack = sD - sC; R.kBack = kin(R.pBack, TV.ease, TV.brake, v);  // eased away from the dump, 8.33 m/s straights / TURN_SPEED curves, eased stop at Path_Load_Approach
  const t1 = R.kOut.T, t2 = t1 + TV.revRef, t3 = t2 + TV.dump, t4 = t3 + TV.settle, t5 = t4 + R.kBack.T, t6 = t5 + TV.revMine;
  R.tl = { t1, t2, tDump: t2, t3, t4, t5, t6, trip: t6 };
  tqBuild();
  const f = (x) => +x.toFixed(2), tC = kinT(R.kBack, sC), tD = kinT(R.kBack, sD);
  window.__ps3d.route = { mode: R.mode, legOut: f(R.legOut), legBack: f(R.legBack), v: f(v), vTurn: TURN_SPEED, vMinOut: f(R.kOut.vmin), vMinBack: f(R.kBack.vmin), amax: f(Math.max(R.kOut.amax, R.kBack.amax)), dmax: f(Math.max(R.kOut.dmax, R.kBack.dmax)), revRef: TV.revRef, revMine: TV.revMine, Lout: f(R.pOut.L), Lback: f(R.pBack.L), tl: Object.fromEntries(Object.entries(R.tl).map(([k, x]) => [k, f(x)])),
    phases: { mineOut: f(kinT(R.kOut, sA)), legOut: f(kinT(R.kOut, sB) - kinT(R.kOut, sA)), refIn: f(t1 - kinT(R.kOut, sB)), revRef: TV.revRef, dump: TV.dump, settle: TV.settle,
      refOut: f(tC), legBack: f(tD - tC), mineReturn: f(R.kBack.T - tD), mineReturnM: f(R.pBack.L - sD), revMine: TV.revMine, trip: f(t6) } };
  buildTempRoad();
}
let roadMesh = null;
// Art's 8 m haul-road strip (shared/road 6f06c39, md5 661e3582…, pending Director review): 11 unscaled tiles at Mine-local x 26 + 8i, both lanes (z +9 / z 0).
// Swap back to the flat temp tiles with ?road=temp (or set ROAD_GLB to null).
const ROAD_GLB = Q.get('road') === 'temp' ? null : '../qa3d-next/models/haul_road_seg_b3c636f9.glb?v=b3c636f9';
// Art's tire-track trails (A&A 6916868, renamed in 01ff411; md5 205f8acb…; 1 mesh / 1 material / 1 draw): every truck route in one world-space mesh (Mine loop, flatbed
// loop incl. the Refinery + pad U-turns; the Dock legs lie on the z 13 lane), built on handoff/truck_path_points.json (md5 28e1525c). It REPLACES the haul-road strips:
// with the trail on, HaulRoad / HaulRoad_Tiles and CargoRoad (haul_road_seg_b3c636f9) are not built and the pad GLB's Road_UTurn is hidden (A&A wiring notes).
// Placed as authored: scene root, no transform (the +0.02 m lift over the ground is in the vertices), material as authored (BLEND) + polygonOffset −2/−2, renderOrder 1.
// ?trail=off: no trail, the old roads come back.
const TRAIL_GLB = '../qa3d-next/models/all_truck_trails_205f8acb.glb?v=205f8acb';
if (TRAIL_ON) loader.load(TRAIL_GLB, (g) => { try { const o = g.scene; o.name = 'Truck_Trails_Art'; let n = 0;
    o.traverse(m => { if (!m.isMesh) return; n++; for (const mt of [].concat(m.material)) { mt.polygonOffset = true; mt.polygonOffsetFactor = -2; mt.polygonOffsetUnits = -2; }
      m.renderOrder = 1; m.castShadow = false; m.receiveShadow = true; });   // receives shadows like the road strips it replaces
    scene.add(o); window.__ps3d.trail = { url: TRAIL_GLB, meshes: n }; } catch (e) { console.warn('truck trails bind failed', e); } },
  undefined, (e) => console.warn('truck trails failed to load', e));
// Art crawler trail to HB-1 (EM 21:59; Art Assistant v4 = GD option A try 2, md5 4d9ef3db…; 1 mesh / 1 primitive / 1 draw, 1040 tris): node Trail_Ext_HB1, world space at scene root,
// straight z -13 from x 662 (fade-in 662-666) to the HB-1 apron (end x 720.2, fade 717.2-720.2), riser at x 714, gauge 23 m. No branch off the truck trail: v3 c4195f84 (fork (641, 13) -> x 692) dropped, backup /workspace/trail_drop_backup_1031. Same material handling as the trail.
const TRAIL_HB1_GLB = 'models/trail_ext_hb1_v4_4d9ef3db.glb?v=4d9ef3db';
if (TRAIL_ON) loader.load(TRAIL_HB1_GLB, (g) => { try { const o = g.scene; o.name = 'Trail_Ext_HB1_Art'; let n = 0;
    o.traverse(m => { if (!m.isMesh) return; n++; for (const mt of [].concat(m.material)) { mt.polygonOffset = true; mt.polygonOffsetFactor = -2; mt.polygonOffsetUnits = -2; }
      m.renderOrder = 1; m.castShadow = false; m.receiveShadow = true; });
    { o.updateMatrixWorld(true); const R = HB1_RAMP, v = new THREE.Vector3(); let lifted = 0;   // gc-batch7: rows in x 712..714 ride the HB1_RAMP slope (+0.02, as on the ground); the riser row at 714 is unchanged
      o.traverse(m => { if (!m.isMesh) return; const ps = m.geometry.attributes.position, inv = m.matrixWorld.clone().invert();
        for (let i = 0; i < ps.count; i++) { v.fromBufferAttribute(ps, i).applyMatrix4(m.matrixWorld); if (v.x < R.x0 || v.x >= R.x1 - 1e-3) continue;
          const y = 0.02 + R.h * (v.x - R.x0) / (R.x1 - R.x0); if (y <= v.y) continue; v.y = y; v.applyMatrix4(inv); ps.setXYZ(i, v.x, v.y, v.z); lifted++; }
        ps.needsUpdate = true; m.geometry.computeBoundingSphere(); });
      window.__ps3d.hb1Ramp = { x0: R.x0, x1: R.x1, h: R.h, trailLifted: lifted }; }
    scene.add(o); window.__ps3d.trailExt = { url: TRAIL_HB1_GLB, meshes: n }; } catch (e) { console.warn('trail extension bind failed', e); } },
  undefined, (e) => console.warn('trail extension failed to load', e));
let roadSeg = null;
if (ROAD_GLB && !TRAIL_ON) loader.load(ROAD_GLB, (g) => { g.scene.updateMatrixWorld(true); g.scene.traverse(o => { if (!roadSeg && o.isMesh) roadSeg = { geo: o.geometry, mat: o.material, m: o.matrixWorld.clone() }; }); buildTempRoad(); },
  undefined, (e) => console.warn('haul road strip failed, keeping the temp road', e));
function buildTempRoad() {            // haul road across the gap: Art's strip when loaded, else TEMP flat tiles (same layout; z 0 lane only once the Mine has a return lane)
  if (TRAIL_ON) { if (window.__ps3d) window.__ps3d.road = 'trail'; return; }   // the tire-track trail replaces the strip (and the cargo road)
  if (roadMesh) { scene.remove(roadMesh); roadMesh.traverse(o => o.geometry && o.geometry !== (roadSeg && roadSeg.geo) && o.geometry.dispose()); }
  if (roadSeg) {
    roadMesh = new THREE.Group(); roadMesh.name = 'HaulRoad';
    const im = new THREE.InstancedMesh(roadSeg.geo, roadSeg.mat, ROAD.n); im.name = 'HaulRoad_Tiles';
    for (let i = 0; i < ROAD.n; i++) im.setMatrixAt(i, roadTileM(i).multiply(roadSeg.m));
    im.receiveShadow = true; im.frustumCulled = false; roadMesh.add(im); scene.add(roadMesh); window.__ps3d && (window.__ps3d.road = 'strip'); if (typeof buildCargoRoad === 'function') buildCargoRoad(); return;
  }
  if (window.__ps3d) window.__ps3d.road = 'temp';
  roadMesh = new THREE.Group(); roadMesh.name = 'TempRoad';
  const mat = new THREE.MeshStandardMaterial({ color: 0x55575c, roughness: .95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const lanes = []; for (let i = 0; i < ROAD.n; i++) { const x = ROAD.x0 + ROAD.tile * i; lanes.push([i, ROAD.zIn]); if (R.mode === 'markers') lanes.push([i, ROAD.zOut]); }
  const tile = new THREE.PlaneGeometry(ROAD.tile, 4.6).rotateX(-Math.PI / 2).translate(ROAD.tile / 2, .03, 0);
  const im = new THREE.InstancedMesh(tile, mat, lanes.length); lanes.forEach((l, i) => im.setMatrixAt(i, roadTileM(l[0], l[1]))); im.receiveShadow = true; roadMesh.add(im);
  scene.add(roadMesh); if (typeof buildCargoRoad === 'function') buildCargoRoad();
}
// ===== ca-truckrot (Jacob via GD 07:55): every owned HT-04 runs this loop with its own load; Truck 1 = S.tk, Truck 2 = S.tk2 (same fields).
// One truck at the chute and one at the dump bin at a time (zones S.tz.c / S.tz.b: {by: truck index or -1, rel: release time, 0 = not known yet}).
// A truck that finds its zone taken stops at a holding spot on its own lane (TQ.sHR on the out lane before the Refinery U-turn, TQ.sHM on the return
// lane before the Mine U-turn, both behind the zone and facing it) and pulls in once the zone is released (chute: the leaver is TQ.relC m out; bin:
// TQ.relB m back). The stop / pull-away pieces are cut out of the same speed profiles (kSub), so speeds, eases and clips are the approved ones.
// Per truck: dep (left the chute), sr / sm (Refinery / Mine hold: 0 not decided yet, 1 drove through, 2 waiting at the hold, 3 resumed at hr / hm),
// tp (tip start at the bin; paid = tipped). Decisions happen at the point where the stop would start braking (TQ.tDecR / tDecM), where the
// through and stop profiles part, so the motion never snaps. Every event is settled in time order in settleTo, live and for the away catch-up.
const TQ = { ok: false, relC: 16, relB: 16, sHR: 0, sHM: 0, kStopR: null, kResR: null, kStopM: null, kResM: null, tDecR: 0, tDecM: 0, tEntR: 0, tEntM: 0, tRelC: 0, tRelB: 0, holdR: null, holdM: null };
function kSub(k, i0, i1, stop) {      // samples i0..i1 of profile k ending at rest (stop) or starting from rest (pull-away), at the profile's own brake / ease rate
  const n = i1 - i0 + 1, C = k.C.subarray(i0, i1 + 1), V = new Float64Array(n), Ts = new Float64Array(n), a = Math.min(TURN_ACC, k.v * k.v / (2 * (stop ? k.dd : k.da)));
  for (let j = 0; j < n; j++) V[j] = Math.min(k.V[i0 + j], Math.sqrt(2 * a * Math.max(0, stop ? C[n - 1] - C[j] : C[j] - C[0])));
  for (let j = 1; j < n; j++) { const vs = V[j - 1] + V[j]; Ts[j] = Ts[j - 1] + (vs > 1e-9 ? 2 * (C[j] - C[j - 1]) / vs : 0); }
  return { L: C[n - 1], n, C, V, T: Ts[n - 1], Ts, v: k.v, da: k.da, dd: k.dd };
}
function kIdx(k, s) { let lo = 0, hi = k.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k.C[m] <= s) lo = m; else hi = m; } return lo; }
function tqBuild() {
  // holding spots (world, centre of the truck): Refinery = out lane z 9 at x RX − 22 (298), 8 m before the U-turn starts, facing the bin; Mine = return
  // lane z 0 at x MX + 20 (180), 8 m before the U-turn up to the chute, facing it (in the 393 Mine frame; footprint clear of the chute truck). Both on the road the trucks already drive, off the other lane.
  const iR = kIdx(R.kOut, sOf(R.pOut, [RX - 22, ROAD.zIn])), iM = kIdx(R.kBack, sOf(R.pBack, [MX + 20, ROAD.zOut]));
  TQ.sHR = R.kOut.C[iR]; TQ.sHM = R.kBack.C[iM];
  TQ.kStopR = kSub(R.kOut, 0, iR, true); TQ.kResR = kSub(R.kOut, iR, R.kOut.n - 1, false);
  TQ.kStopM = kSub(R.kBack, 0, iM, true); TQ.kResM = kSub(R.kBack, iM, R.kBack.n - 1, false);
  const dec = (k, ks) => { for (let j = 0; j < ks.n; j++) if (ks.V[j] < k.V[j] - 1e-9) return k.Ts[Math.max(0, j - 1)]; return k.Ts[ks.n - 1]; };
  TQ.tDecR = dec(R.kOut, TQ.kStopR); TQ.tDecM = dec(R.kBack, TQ.kStopM); TQ.tEntR = R.kOut.Ts[iR]; TQ.tEntM = R.kBack.Ts[iM];
  TQ.tRelC = kinT(R.kOut, TQ.relC); TQ.tRelB = kinT(R.kBack, TQ.relB);
  const o = {}; pathAt(R.pOut, TQ.sHR, o); TQ.holdR = [+o.x.toFixed(2), +o.z.toFixed(2), +(o.yaw * 180 / Math.PI).toFixed(1)]; pathAt(R.pBack, TQ.sHM, o); TQ.holdM = [+o.x.toFixed(2), +o.z.toFixed(2), +(o.yaw * 180 / Math.PI).toFixed(1)];
  TQ.ok = true; Object.assign(window.__ps3d, { TQ, rigTs: [TS, TS2], tkOf });   // QA reads
  window.__ps3d.tq = { holdR: TQ.holdR, holdM: TQ.holdM, tDecR: +TQ.tDecR.toFixed(2), tDecM: +TQ.tDecM.toFixed(2), tEntR: +TQ.tEntR.toFixed(2), tEntM: +TQ.tEntM.toFixed(2),
    tRelC: +TQ.tRelC.toFixed(2), tRelB: +TQ.tRelB.toFixed(2), stopR: +TQ.kStopR.T.toFixed(2), resR: +TQ.kResR.T.toFixed(2), stopM: +TQ.kStopM.T.toFixed(2), resM: +TQ.kResM.T.toFixed(2), period: +tkPeriod(fillSec()).toFixed(2) };
}
const tkPeriod = (f) => { const trip = R.tl ? R.tl.trip : 60; if (fleetN() < 2 || !TQ.ok) return f + trip;   // seconds per load: one truck = fill + trip; two = half the
  return Math.max((f + trip) / fleetN(), f + TQ.tRelC + TQ.kResM.T + TV.revMine, TV.dump + TV.settle + TQ.tRelB + TQ.kResR.T + TV.revRef); };   // loop, or the chute / bin turnover if that is longer
const tkOf = (i) => i ? S.tk2 : S.tk;
const tkNew = () => ({ c0: 0, add: 0, lr: 0, dep: 0, paid: false, val: 0, sr: 0, hr: 0, tp: 0, sm: 0, hm: 0 });
const tkB0 = (k) => k.tp + (TV.dump + TV.settle) * 1000;                     // back leg starts (tip + dump + settle)
const tkBin = (k) => (k.sr === 3 ? k.hr + TQ.kResR.T * 1000 : k.dep + R.kOut.T * 1000) + TV.revRef * 1000;   // reversed onto the bin
const tkArr = (k) => (k.sm === 3 ? k.hm + TQ.kResM.T * 1000 : tkB0(k) + R.kBack.T * 1000) + TV.revMine * 1000;   // back under the chute
const zRel = (z, i) => z.by < 0 || z.by === i ? 0 : z.rel > 0 ? z.rel : Infinity;   // when zone z is free for truck i (0 = now)
function tkFix(k) {                   // a save from before ca-truckrot: its one truck drove the fixed loop (always through), so the stages follow from dep / paid
  if (!k || typeof k !== 'object') return null;
  if (k.sp > 0) return k;                 // Truck 2 not on the road yet (tk2Spawn)
  for (const f of ['c0', 'add', 'lr', 'dep', 'val', 'hr', 'tp', 'hm', 'gw', 'gs']) if (!(+k[f] >= 0) || !isFinite(+k[f])) k[f] = 0;
  if (k.n > 1) k.val /= k.n; delete k.n;   // ca-truck2 builds froze 2 trucks' worth into one load
  k.paid = !!k.paid && k.dep > 0;
  if (!(k.sr >= 0 && k.sr <= 3) || (k.sr === 3 && !k.hr)) k.sr = k.dep ? 1 : 0;
  if (k.paid && !k.tp) k.tp = k.dep + R.tl.tDump * 1000;
  if (!(k.sm >= 0 && k.sm <= 3) || (k.sm === 3 && !k.hm)) k.sm = k.paid ? 1 : 0;
  if (!k.dep) { k.sr = 0; k.sm = 0; k.paid = false; k.tp = 0; k.hr = 0; k.hm = 0; } if (!k.paid) { k.sm = 0; k.tp = 0; k.hm = 0; }
  return k;
}
function tk2Spawn(t, now) {           // a new Truck 2 rolls in on the return lane and stops at the Mine holding spot at t (empty), then joins the turns.
  // If Truck 1 still has to drive past that spot (at the bin or on the way back), Truck 2 shows up only once Truck 1 is 12 m past it (k.sp = pending).
  const k1 = S.tk;
  if (!now && k1.dep && k1.sm !== 2 && k1.sm !== 3) { const B0 = k1.paid ? tkB0(k1) : tkBin(k1) + (TV.dump + TV.settle) * 1000, ts = B0 + kinT(R.kBack, TQ.sHM + 12) * 1000;
    if (ts > t) { S.tk2 = Object.assign(tkNew(), { sp: ts }); return; } }
  const B0 = t - TQ.kStopM.T * 1000, tp = B0 - (TV.dump + TV.settle) * 1000, dep = tp - (R.kOut.T + TV.revRef) * 1000;
  S.tk2 = Object.assign(tkNew(), { c0: dep, dep, paid: true, sr: 1, tp, sm: 2 });
}
function tqInit() {                   // once the route is final: migrate old saves, add Truck 2 if owned, rebuild bad zones
  if (TQ.init) return; TQ.init = true;
  tkFix(S.tk); if (S.tk2) S.tk2 = tkFix(S.tk2);
  if (fleetN() >= 2 && !S.tk2) tk2Spawn(S.rt > 0 ? S.rt : nowMs());
  const zOk = (z) => z && typeof z === 'object' && (z.by === -1 || z.by === 0 || z.by === 1) && z.rel >= 0;
  if (!S.tz || typeof S.tz !== 'object' || !zOk(S.tz.c) || !zOk(S.tz.b) || (fleetN() < 2 && (S.tz.c.by === 1 || S.tz.b.by === 1))) {
    const k = S.tk;
    S.tz = { c: k.dep && !(k.sm === 1 || k.sm === 3) ? { by: 0, rel: k.dep + TQ.tRelC * 1000 } : { by: 0, rel: 0 },
             b: k.dep && (k.sr === 1 || k.sr === 3) ? (k.paid ? { by: 0, rel: tkB0(k) + TQ.tRelB * 1000 } : { by: 0, rel: 0 }) : { by: -1, rel: 0 } };
  }
}
// ===== gc/rnr (Jacob 11/23 21:10, specialists 22:01): once the ship has left (liftoff = launch/away/land,
// not board/stack) and every ground cargo store is full, the Habitat crew van picks up the Mine workers
// (miner + driver, plus any picked miners) and the Shipyard specialists (eng / weld / mach / mech on the
// Moon once the yard is built) and takes them home to rest. The Mine clock freezes at S.rnr.go (no catch-up
// while they rest, same stamp-shift as mineresume); Shipyard work that needs the specialists (S.upg and
// S.bay.jobs) freezes the same way until they are dropped back at the yard (S.rnr.ys). When the ship is
// back on the pad and space opens (a store drops below cap, or the ship can take crates), the van drives
// them back; production resumes from the frozen stamps (Mine at the Mine drop / S.rnr.hs, Shipyard at the
// yard drop). If Auto Load is off and storage is still full after landing, they stay home until there is
// room. Habitat must be built; a 4-crew flight already uses S.wk, so R&R does not start then. Cargo stores:
// Refinery pallet, pad bay, and the Dock (only if it is built).
function rnrNew() { return { go: 0, outT: 0, back: 0, hs: 0, ys: 0 }; }
function rnrFix(o) {
  if (!o || typeof o !== 'object') return rnrNew();
  return { go: +o.go || 0, outT: +o.outT || 0, back: +o.back || 0, hs: o.hs ? 1 : 0, ys: o.ys ? 1 : 0 };
}
function cargoStoresFull(c = S.cg) {
  if (!c) return false;
  if ((c.ref && c.ref.length || 0) < CG.palletCap) return false;
  if ((c.bay || 0) < CG.bayCap) return false;
  if (S.bt && S.bt.dock === 1 && (c.dk || 0) < CFG.dock.cap) return false;
  return true;
}
function shipLeft(s) { s = s || (S.cg && S.cg.sh); return !!(s && (s.st === 'launch' || s.st === 'away' || s.st === 'land')); }
function shipBack(s) { s = s || (S.cg && S.cg.sh); return !!(s && s.st === 'pad'); }
const RNR_YARD_ROLES = ['eng', 'weld', 'mach', 'mech'];
function rnrYardRoles() {
  const o = S.crewRoles || {}, out = [];
  for (const k of RNR_YARD_ROLES) { const n = Math.floor(o[k] || 0); for (let i = 0; i < n; i++) out.push(k); }
  return out;
}
function rnrHasYard() { return !!(S.bt && S.bt.yard === 1 && rnrYardRoles().length); }
function rnrRoles() {
  const extra = (S.crewRoles && S.crewRoles.miner > 0) ? Math.floor(S.crewRoles.miner) : 0;
  const miners = Array.from({ length: Math.max(2, 2 + extra) }, () => 'miner');
  const yard = rnrHasYard() ? rnrYardRoles() : [];
  return miners.concat(yard).slice(0, 8);   // van seats (MAXP); every specialist still goes on logical rest
}
function rnrVanReady() {
  const cv = window.__ps3d && window.__ps3d.crewVan, Lo = cv && cv.layout;
  if (!(cv && cv.rnrSchedule && Lo && Lo.mineH)) return false;
  if (rnrHasYard() && typeof Lo.sS !== 'number') return false;
  return true;
}
function rnrSch(mode) { const cv = window.__ps3d && window.__ps3d.crewVan; if (!cv || !cv.rnrSchedule) return { ready: false, tEnd: 180, tPick: 90, tDrop: 150, tPickMine: 90, tPickYard: 0, tDropMine: 150, tDropYard: 0 }; return cv.rnrSchedule(mode, rnrRoles()); }
function rnrSec(mode) { const sch = rnrSch(mode); return sch && sch.tEnd > 0 ? sch.tEnd : 180; }
function rnrPickSec() { const sch = rnrSch('rnr_out'); const t = sch && (sch.tPickMine > 0 ? sch.tPickMine : sch.tPick); return t > 0 ? t : 90; }
function rnrYardPickSec() { const sch = rnrSch('rnr_out'); return sch && sch.tPickYard > 0 ? sch.tPickYard : 0; }
function rnrDropSec() { const sch = rnrSch('rnr_back'); const t = sch && (sch.tDropMine > 0 ? sch.tDropMine : sch.tDrop); return t > 0 ? t : 150; }
function rnrYardDropSec() { const sch = rnrSch('rnr_back'); return sch && sch.tDropYard > 0 ? sch.tDropYard : 0; }
function rnrLandEnd(t) { const cv = window.__ps3d && window.__ps3d.crewVan; if (!cv || !cv.landEnd) return 0; try { return cv.landEnd(t) || 0; } catch (e) { return 0; } }
function rnrVanFreeAt(t) { const end = rnrLandEnd(t); return !(end > 0 && t < end); }
function rnrSpaceFree(t) {
  const c = S.cg; if (!c) return false;
  if (!cargoStoresFull(c)) return true;
  try { if (typeof shipTakes === 'function' && shipTakes(c, t)) return true; } catch (e) {}
  return false;
}
function rnrShouldGo(t) {
  if (!(S.bt && S.bt.hab === 1)) return false;
  if (S.wk && S.wk.go > 0) return false;
  if (S.rnr && S.rnr.go > 0) return false;
  const c = S.cg; return !!(c && shipLeft(c.sh) && cargoStoresFull(c));
}
function rnrShouldBack(t) {
  if (!S.rnr || !(S.rnr.go > 0) || S.rnr.back > 0) return false;
  return !!(shipBack() && rnrSpaceFree(t));
}
function rnrHomeAt() {
  if (!S.rnr || !(S.rnr.outT > 0)) return 0;
  return S.rnr.outT + rnrSec('rnr_out') * 1000;
}
function rnrWorkAt() {
  if (!S.rnr || !(S.rnr.back > 0)) return 0;
  return S.rnr.back + rnrDropSec() * 1000;
}
function rnrYardAt() {
  if (!S.rnr || !(S.rnr.back > 0) || !rnrHasYard()) return 0;
  const sec = rnrYardDropSec(); return sec > 0 ? S.rnr.back + sec * 1000 : 0;
}
function rnrEndAt() {
  if (!S.rnr || !(S.rnr.back > 0)) return 0;
  return S.rnr.back + rnrSec('rnr_back') * 1000;
}
function rnrOffAt(t) {   // Mine is frozen from go until the workers are dropped back (hs). Visual minerAway uses this too.
  if (!S.rnr || !(S.rnr.go > 0)) return false;
  if (S.rnr.hs) return false;
  return t >= S.rnr.go;
}
function rnrHideMineCrew(t) {
  if (!WK.ready || !S.rnr || !(S.rnr.go > 0) || !(S.rnr.outT > 0)) return false;
  const pick = S.rnr.outT + rnrPickSec() * 1000;
  if (t < pick) return false;
  if (S.rnr.back > 0 && t >= rnrWorkAt()) return false;
  if (WK.attached) wkDetachBoard();
  for (const key of ['miner', 'driver']) { const p = WK.people[key]; if (p && p.obj) p.obj.visible = false; }
  return true;
}
function shiftYard(d) {   // slide Shipyard job stamps the same way shiftTrucks slides the Mine loop (no catch-up)
  if (!d) return;
  if (S.upg && S.upg.t0 > 0) S.upg.t0 += d;
  if (typeof BAY !== 'undefined' && BAY && typeof BAY.shift === 'function') BAY.shift(d);
}
function rnrYardOffAt(t) {   // Shipyard work is frozen from go until the specialists are dropped back (ys)
  if (!S.rnr || !(S.rnr.go > 0) || S.rnr.ys || !rnrHasYard()) return false;
  return t >= S.rnr.go;
}
function rnrApplyShift(t) {
  if (!S.rnr || !(S.rnr.go > 0)) return false;
  let did = false;
  if (!S.rnr.ys) {
    if (!rnrHasYard()) { S.rnr.ys = 1; did = true; }
    else {
      const at = rnrYardAt();
      if (at > 0 && t >= at) { const d = at - S.rnr.go; if (d > 0) shiftYard(d); S.rnr.ys = 1; did = true; }
    }
  }
  if (!S.rnr.hs) {
    const at = rnrWorkAt(); if (at > 0 && t >= at) { const d = at - S.rnr.go; if (d > 0) shiftTrucks(d); S.rnr.hs = 1; did = true; }
  }
  return did;
}
function rnrTick(t) {
  if (!S.rnr || typeof S.rnr !== 'object') S.rnr = rnrNew();
  if (rnrShouldGo(t)) { S.rnr.go = t; S.rnr.outT = 0; S.rnr.back = 0; S.rnr.hs = 0; S.rnr.ys = rnrHasYard() ? 0 : 1; }
  if (S.rnr.go > 0 && !S.rnr.outT && rnrVanReady() && rnrVanFreeAt(Math.max(t, S.rnr.go))) {
    const end = rnrLandEnd(S.rnr.go); S.rnr.outT = end > S.rnr.go ? end : S.rnr.go;
  }
  if (rnrShouldBack(t) && rnrVanReady()) {
    const home = rnrHomeAt();
    if (home > 0 && t >= home && rnrVanFreeAt(t)) S.rnr.back = t;
  }
  rnrApplyShift(t);
  if (S.rnr.hs && S.rnr.ys && S.rnr.back > 0 && t >= rnrEndAt()) S.rnr = rnrNew();
}
function truckClock(t) {   // pre-Habitat: freeze at full-hold pickup (S.wk.go) until the home shift runs. Stay frozen when t >= wkHomeAt() but S.wk.hs is still 0, so settleTo cannot credit (go, home] and then slide the stamps (that replay parked logicalFill at 0). Old in-air saves without S.wk still use sh.left. gc/rnr: also freeze at S.rnr.go until the home shift (hs) after the van drops the workers back at the Mine.
  if (S.wk && S.wk.go > 0 && !S.wk.hs) { const go = S.wk.go; return t < go ? t : go; }
  if (S.rnr && S.rnr.go > 0 && !S.rnr.hs) { const go = S.rnr.go; return t < go ? t : go; }
  if (minerOffAt(t)) {
    const go = S.wk && S.wk.go > 0 ? S.wk.go : 0; if (go > 0) return t < go ? t : go;
    const s = S.cg && S.cg.sh; if (s && s.st !== 'pad' && tripFly(s) >= CFG.crew0) {
      if (!(s.left > 0)) s.left = S.rt > 0 ? S.rt : t; return t < s.left ? t : s.left; }
  }
  return t;
}
function yardClock(t) {   // gc/rnr: freeze Shipyard job clocks at S.rnr.go until the yard drop shift (ys)
  if (S.rnr && S.rnr.go > 0 && !S.rnr.ys && rnrHasYard()) { const go = S.rnr.go; return t < go ? t : go; }
  return t;
}
const fillAt = (t, k = chuteTk()) => { if (!k || k.dep) return 1; const tc = truckClock(t); return clamp((tc - k.c0) / (fillSec() * 1000) + k.add, 0, 1); };
const tFull = (k = S.tk) => Math.max(k.c0 + (1 - Math.min(1, k.add)) * fillSec() * 1000, k.lr ? k.lr + CFG.richPayDelay * 1000 : 0);   // never drive while truck_load_rich runs
function chuteTk() { const n = fleetN(); for (let i = 0; i < n; i++) { const k = tkOf(i); if (k && !k.dep) return k; } return null; }   // the truck under the chute (or none)
const TS = { ph: 'fill', x: MX + 4.7, z: 4.5, yaw: 0, v: 0, fill: 0, shown: 0, el: 0, dt: 0 }, TS2 = Object.assign({}, TS);
const _ka = [0, 0], YAW_BLEND = 3;
function drv(o, P, k, e, ph, y0) { kinAt(k, e, _ka); pathAt(P, _ka[0], o); o.v = _ka[1]; o.ph = ph; if (y0 != null && _ka[0] < YAW_BLEND) o.yaw = lerpA(y0, o.yaw, fss(_ka[0] / YAW_BLEND)); return o; }
function poseAt(t, o = TS, k = S.tk) {
  t = truckClock(t); const ms = 1000; o.dt = 0;
  if (k.sp) { o.ph = 'off'; o.x = TQ.holdM[0]; o.z = TQ.holdM[1]; o.v = 0; o.fill = 0; o.shown = 0; return o; }   // not on the road yet
  if (!k.dep || t < k.dep) { const p = mw('Path_Load'); o.ph = 'fill'; o.x = p[0]; o.z = p[1]; o.yaw = R.yMine != null ? R.yMine : 0; o.v = 0; o.fill = fillAt(t, k); o.el = 0; return o; }
  o.el = (t - k.dep) / ms; o.fill = 1;
  // B5 (20:58): heading is continuous through every phase change — the reverse moves blend from the path's end tangent into the reverse
  // heading, and pull-aways blend from the parked heading into the path tangent over the first YAW_BLEND m (no snaps)
  let t0;
  if (k.sr === 2 || k.sr === 3) {
    const e = (t - k.dep) / ms; if (e < TQ.kStopR.T) return drv(o, R.pOut, TQ.kStopR, e, 'out', R.yMine);
    if (k.sr === 2 || t < k.hr) { drv(o, R.pOut, TQ.kStopR, TQ.kStopR.T, 'hold'); o.v = 0; return o; }   // waiting for the dump bin
    const e2 = (t - k.hr) / ms; if (e2 < TQ.kResR.T) return drv(o, R.pOut, TQ.kResR, e2, 'out');
    t0 = k.hr + TQ.kResR.T * ms;
  } else { const e = (t - k.dep) / ms; if (e < R.kOut.T) return drv(o, R.pOut, R.kOut, e, 'out', R.yMine); t0 = k.dep + R.kOut.T * ms; }
  let e = (t - t0) / ms;
  if (e < TV.revRef) { const u = fss(e / TV.revRef), a = rw('Truck_Path_07'), b = rw('Truck_Dump'); o.x = a[0] + (b[0] - a[0]) * u; o.z = a[1] + (b[1] - a[1]) * u; o.yaw = lerpA(R.yOutEnd, R.yRev, u); o.v = -1; o.ph = 'rev'; return o; }
  const b = rw('Truck_Dump');
  if (!k.paid || t < k.tp) { o.x = b[0]; o.z = b[1]; o.yaw = R.yRev; o.v = 0; o.ph = 'wait'; return o; }   // on the bin, not tipped yet (settles this frame)
  e = (t - k.tp) / ms;
  if (e < TV.dump + TV.settle) { o.x = b[0]; o.z = b[1]; o.yaw = R.yRev; o.v = 0; o.dt = e; o.ph = e < TV.dump ? 'dump' : 'settle'; if (e >= TV.dump) o.fill = 0; return o; }
  o.fill = 0; const B0 = tkB0(k);
  if (k.sm === 2 || k.sm === 3) {
    const e1 = (t - B0) / ms; if (e1 < TQ.kStopM.T) return drv(o, R.pBack, TQ.kStopM, e1, 'back', R.yRev);
    if (k.sm === 2 || t < k.hm) { drv(o, R.pBack, TQ.kStopM, TQ.kStopM.T, 'hold'); o.v = 0; return o; }   // waiting for the chute
    const e2 = (t - k.hm) / ms; if (e2 < TQ.kResM.T) return drv(o, R.pBack, TQ.kResM, e2, 'back');
    t0 = k.hm + TQ.kResM.T * ms;
  } else { const e1 = (t - B0) / ms; if (e1 < R.kBack.T) return drv(o, R.pBack, R.kBack, e1, 'back', R.yRev); t0 = B0 + R.kBack.T * ms; }
  e = (t - t0) / ms; const a = mw('Path_Load_Approach'), c = mw('Path_Load');
  if (e < TV.revMine) { const u = fss(e / TV.revMine); o.x = a[0] + (c[0] - a[0]) * u; o.z = a[1] + (c[1] - a[1]) * u; o.yaw = lerpA(R.yBackEnd, R.yMine, u); o.v = -1; o.ph = 'revMine'; return o; }
  o.x = c[0]; o.z = c[1]; o.yaw = R.yMine; o.v = 0; o.ph = 'fill'; return o;   // under the chute (arrive settles this frame)
}
const truckOnRoad = () => (TS.ph === 'out' || TS.ph === 'back') && TS.x > MX + 13.5 && TS.x < RX - 46;
// ---- settling: everything due up to time T happens exactly once (acc = away accumulator → offline 50%, no pops)
function payPend(T) {   // old click-rock bonuses in S.pend are ignored: drop any that are due, never pay
  if (!Array.isArray(S.pend)) { S.pend = []; return; }
  for (let i = S.pend.length - 1; i >= 0; i--) { const p = S.pend[i]; if (p && p.at > T) continue; S.pend.splice(i, 1); }
}
function payBase(v, acc, n = 1) {            // Phase 1 econ (10/29): a truck load pays CFG.econ.truckLoadPay (Locked $0), not v; the ore feeds the Refinery
  const p = Math.max(0, +CFG.econ.truckLoadPay || 0) * n, amt = acc && !acc.full ? p * CFG.offlineRate : p; if (amt > 0) S.money += amt; S.loads += n;   // ca-truck2: n = loads this dump counts for
  logU('truck', amt > 0 ? `Truck dropped a load at the Refinery, +${fmt(amt)}` : 'Truck dropped a load at the Refinery');
  window.__ps3d.dumps = (window.__ps3d.dumps || []).concat({ at: nowMs(), amt, off: !!acc }).slice(-20);
  if (acc) { acc.base += amt; acc.n++; return; }
  if (S.site === REF && Math.abs(camX - RX) < 3 && !document.hidden) { const b = rw('Truck_Dump'), w = new THREE.Vector3(b[0] + 3, 3.5, b[1]), sp = toScreen(w.x, w.y, w.z);
    if (amt > 0) { pop('+' + fmt(amt), sp.x, sp.y - 24, 'bonus big'); flyChunks(8, w, amt, '', true); } }   // full pop on the Refinery screen
  else if (amt > 0) smallPop(amt);
  if (refActs.intake_shake) refActs.intake_shake.reset().play();
  if (refActs.dump_dust) refActs.dump_dust.reset().play();   // Art f4d4a2c: once at the start of each tip
}
function arrive(t, acc, k = S.tk) {   // back under the chute: the next fill starts. Click-rock rich loads are not queued or paid.
  if (S.tk) { S.tk.q = 0; S.tk.qd = []; }
  Object.assign(k, { c0: t, add: 0, lr: 0, dep: 0, paid: false, val: 0, sr: 0, hr: 0, tp: 0, sm: 0, hm: 0 });
}
// ca-truckrot item 4 (Jacob 10/24; GD 08:49): no load is ever lost. The only thing that adds to the Dock stock (c.dk) is the flatbed storing pallet
// crates there (cargo sim, f.st 'dock'); a load has no path into the Dock except through the pallet. So whenever the pallet is full (CG.palletCap)
// the truck at the bin waits without tipping and the truck under the chute fills up and stays (the other waits at its holding spot). With a built Dock
// that has room (or a ship taking boxes) the flatbed keeps clearing the pallet into the Dock through that existing path, so the wait is short and the
// load then tips into a box; mining stays stopped only while the pallet cannot clear (Dock full, or no Dock and no ship taking). Checked on the cargo
// sim settled to that instant, at the event and then on a fixed 3 s game-clock grid (k.gw = next check), so live play and the away catch-up stop and
// resume at the same instants. (Was: a full-pallet dump just made no box, cgMake; that branch now only guards against a bad save.)
const GATE_MS = 3000;
const gateOn = () => { const c = S.cg; return !!c && c.ref.length >= CG.palletCap; };
const gateNext = (t) => (Math.floor(t / GATE_MS) + 1) * GATE_MS;
const TN = { t: 0, e: 0 };
function tkNext(i, k) {               // truck i's next event → TN { t, e }
  const ms = 1000; TN.t = Infinity; TN.e = 0;
  if (k.sp) { TN.t = k.sp; TN.e = 8; return; }                                                 // Truck 2 rolls in (tk2Spawn)
  if (!k.dep) { TN.t = Math.max(tFull(k), k.gw || 0); TN.e = 1; return; }                                            // full → leave the chute
  if (k.sr === 0) { TN.t = k.dep + TQ.tDecR * ms; TN.e = 2; return; }                         // Refinery hold: drive through or stop
  if (k.sr === 2) { const r = zRel(S.tz.b, i); TN.t = r === Infinity ? r : Math.max(r, k.dep + TQ.kStopR.T * ms); TN.e = 3; return; }   // pull away from the hold
  if (!k.paid) { TN.t = Math.max(tkBin(k), k.gw || 0); TN.e = 4; return; }                                           // tip
  const B0 = tkB0(k);
  if (k.sm === 0) { TN.t = B0 + TQ.tDecM * ms; TN.e = 5; return; }                             // Mine hold: drive through or stop
  if (k.sm === 2) { const r = zRel(S.tz.c, i); TN.t = r === Infinity ? r : Math.max(r, B0 + TQ.kStopM.T * ms); TN.e = 6; return; }
  TN.t = tkArr(k); TN.e = 7;                                                                    // back under the chute
}
function tkStep(i, k, t, e, T, acc) {
  const Z = S.tz, ms = 1000;
  if ((e === 1 || e === 4) && (cgSettle(t, acc), gateOn())) { k.gw = gateNext(t); if (!k.gs) { k.gs = t; cgEv('truck_gate_wait', t, { at: e === 1 ? 'chute' : 'bin', truck: i + 1 }); } return; }   // item 4: wait for room
  if (k.gs) { cgEv('truck_gate_go', t, { truck: i + 1, waited: Math.round((t - k.gs) / 1000) }); k.gs = 0; } k.gw = 0;
  if (e === 1) { k.dep = t; k.paid = false; k.val = loadValue(); k.sr = 0; k.sm = 0; k.hr = 0; k.tp = 0; k.hm = 0; if (Z.c.by === i || Z.c.by < 0) Z.c = { by: i, rel: t + TQ.tRelC * ms }; return; }
  if (e === 2) { if (zRel(Z.b, i) <= k.dep + TQ.tEntR * ms) { k.sr = 1; Z.b = { by: i, rel: 0 }; } else k.sr = 2; return; }
  if (e === 3) { k.sr = 3; k.hr = t; Z.b = { by: i, rel: 0 }; return; }
  if (e === 4) { k.paid = true; k.tp = t; payBase(k.val, acc); cgSettle(t, acc); cgMake(t); if (Z.b.by === i) Z.b.rel = tkB0(k) + TQ.tRelB * ms; return; }
  if (e === 5) { if (zRel(Z.c, i) <= tkB0(k) + TQ.tEntM * ms) { k.sm = 1; Z.c = { by: i, rel: 0 }; } else k.sm = 2; return; }
  if (e === 6) { k.sm = 3; k.hm = t; Z.c = { by: i, rel: 0 }; return; }
  if (e === 8) { tk2Spawn(t, true); return; }
  arrive(t, acc, k); payPend(Math.min(T, t), acc);   // bonuses due by this event; the settle horizon is paid in settleTo (a pre-Habitat flight must not pay the frozen gap early)
}
function shiftTrucks(d) {   // slide the Mine loop (stampGuard passes a negative d). Cargo stamps stay put (cgShift is not called).
  if (!d) return;
  for (const k of [S.tk, S.tk2]) if (k) { k.c0 += d; for (const f of ['lr', 'dep', 'hr', 'tp', 'hm', 'sp', 'gw', 'gs']) if (k[f]) k[f] += d; }
  if (S.tz) for (const z of [S.tz.c, S.tz.b]) if (z && z.rel) z.rel += d;
  for (const p of S.pend) if (p && p.at) p.at += d;
}
function tkAnchor() { return (S.tk ? S.tk.c0 : 0) + ':' + (S.tk2 ? S.tk2.c0 : 0); }
function settleTo(T, acc) {
  const tl = R.tl; if (!tl || !RT.ready) return;          // B1: nothing settles on the temporary route
  tqInit();
  wkApplyHomeShift(T);   // before any Mine truck event: the frozen gap is [go, home), and a second call sees S.wk.hs
  rnrTick(T); rnrApplyShift(T);   // gc/rnr: start / return the rest trip; shift Mine stamps at the Mine drop before any truck event
  const n = fleetN(), pause = () => residentFlyers() >= CFG.crew0 || (S.cg && S.cg.sh && S.cg.sh.left > 0) || !!(S.rnr && S.rnr.go > 0 && !S.rnr.hs);
  if (!pause()) {   // Habitat built and nobody is frozen: the original order (every truck event, then the cargo sim)
    payPend(T, acc);
    for (let g = 0; g < 60000; g++) {
      let bi = -1, bt = Infinity, be = 0;
      for (let i = 0; i < n; i++) { tkNext(i, tkOf(i)); if (TN.t < bt) { bt = TN.t; bi = i; be = TN.e; } }
      if (bi < 0 || bt > T) break;
      tkStep(bi, tkOf(bi), bt, be, T, acc);
    }
    cgMakeDue(T); cgSettle(T, acc); return;
  }
  // Pre-Habitat (or a 4-crew trip already in the air): trucks must not run while the Mine crew are off the pad.
  // Cargo is settled up to the truck event so a launch freezes the clock before that event. A touchdown slides the truck stamps.
  for (let pass = 0; pass < 64; pass++) {
    let shifted = false;
    for (let g = 0; g < 60000; g++) {
      const cap = truckClock(T);
      let bi = -1, bt = Infinity, be = 0;
      for (let i = 0; i < n; i++) { tkNext(i, tkOf(i)); if (TN.t < bt) { bt = TN.t; bi = i; be = TN.e; } }
      if (!(bi >= 0 && bt <= cap)) break;
      if (S.cg && S.cg.t < bt) {
        const a0 = tkAnchor(); cgSettle(bt - 1, acc);
        if (tkAnchor() !== a0) { shifted = true; break; }
        if (truckClock(T) < bt) break;
      }
      tkStep(bi, tkOf(bi), bt, be, T, acc);
    }
    const ct = S.cg.t; cgSettle(T, acc);
    const held = S.cg.sh && S.cg.sh.st !== 'pad' && S.cg.sh.left > 0 && tripFly(S.cg.sh) >= CFG.crew0;
    if (held) break;
    if (!shifted && S.cg.t === ct) break;
  }
  payPend(truckClock(T), acc); cgMakeDue(T);
}
function shiftTk(d) { shiftTrucks(d); cgShift(d);
  // --- gc/ship-upgrade (begin) ---
  if (S.upg && S.upg.t0 > 0) S.upg.t0 += d;
  // --- gc/ship-upgrade (end) ---
  BAY.shift(d);   // gc2/bay-upgrades: Shipyard bay build job stamps (S.bay.jobs)
}
// ---- per-frame pose, wheels, clips, fill morph, arc gauge
const _X = new THREE.Vector3(1, 0, 0), _wq = new THREE.Quaternion(), _fa = new THREE.Vector3();
const WH = { a: 0, d: 0, x: null, z: 0 }, WH2 = { a: 0, d: 0, x: null, z: 0 };
const RIG = [{ ts: TS, wh: WH, acts: tActs, wheels, fills: fillMeshes, truck: null, arc: null }, { ts: TS2, wh: WH2, acts: tActs2, wheels: wheels2, fills: fillMeshes2, truck: null, arc: null }];
let TC = RIG[0];                       // the rig under the chute (else Truck 1): drives the drill, the fill arc and the HUD bed bar
const farc = $('farc'), farcV = $('farcV'), farcT = $('farcT'); let farcK = '';
function setAct(a, on) { if (!a) return; if (on) { if (!a.isRunning()) { a.reset(); a.play(); } } else if (a.isRunning() || a.enabled && a.getEffectiveWeight() > 0 && a.time > 0) a.stop(); }
function updTruck() {
  if (!R.tl || !TQ.ok) return; const t = nowMs(), n = fleetN(); TC = RIG[0];
  for (let i = 0; i < n; i++) { const G = RIG[i], o = G.ts; poseAt(t, o, tkOf(i)); if (!i && !(window.__ps3d && window.__ps3d.holdFill)) wkTaxiOverride(t, o); if (o.ph === 'fill') TC = G;
    const shown = o.fill;
    o.shown = clamp(shown, 0, 1); if (!i && S.wk && S.wk.go > 0 && !(window.__ps3d && window.__ps3d.holdFill)) { o.fill = 0; o.shown = 0; } }
  const crewOff = minerAway(); MR.fillNow = !crewOff && TC.ts.ph === 'fill' && TC.ts.fill < 1; setDigging(!crewOff && (MR.buf ? MR.fillNow || MR.st < 1 : MR.fillNow));   // pre-Habitat: the drill stops while the Miner is aboard. ca-minerevamp: Silo buffer only with OrePath_Bin_* + OrePath_Silo_* nodes
  if (TS.ph !== TS.last) { (window.__ps3d.phases = window.__ps3d.phases || []).push({ ph: TS.ph, at: t }); if (window.__ps3d.phases.length > 40) window.__ps3d.phases.shift(); TS.last = TS.ph; }
  if (n > 1 && TS2.ph !== TS2.last) { (window.__ps3d.phases2 = window.__ps3d.phases2 || []).push({ ph: TS2.ph, at: t }); if (window.__ps3d.phases2.length > 40) window.__ps3d.phases2.shift(); TS2.last = TS2.ph; }
  const v2 = n > 1 && TS2.ph !== 'off'; if (truck2Root && truck2Root.visible !== v2) truck2Root.visible = v2;
  for (let i = 0; i < n; i++) { const G = RIG[i], o = G.ts, W = G.wh, A = G.acts; if (!G.truck || o.ph === 'off') continue;
    G.truck.position.set(o.x, 0, o.z); G.truck.rotation.set(0, o.yaw, 0);
    if (W.x !== null) { const dx = o.x - W.x, dz = o.z - W.z; if (Math.hypot(dx, dz) < 20) { const ds = dx * Math.cos(o.yaw) - dz * Math.sin(o.yaw); W.a += ds / TV.wheelR; W.d += ds; } }   // roll by the real distance (no skating)
    W.x = o.x; W.z = o.z;
    for (const w of G.wheels) w.b.quaternion.copy(w.q0).multiply(_wq.setFromAxisAngle(_X, W.a));   // rest × rotX(angle), + = forward
    const moving = o.ph === 'out' || o.ph === 'back' || o.ph === 'rev' || o.ph === 'revMine';
    setAct(A.truck_drive, moving);                         // bed rattle only while moving (never with truck_dump)
    setAct(A.chute_pour, o.ph === 'fill' && o.fill < 1);  // only parked at Path_Load
    const dA = A.truck_dump;
    if (dA) { if (o.ph === 'dump') { dA.enabled = true; if (!dA.isScheduled()) dA.play(); dA.paused = true; dA.setEffectiveWeight(1); dA.time = Math.min(o.dt, dA.getClip().duration - 1e-3); } else if (dA.isScheduled()) dA.stop(); }
    const pct = o.ph === 'fill' ? o.shown : o.fill, inf = pct > 0 ? .5 + .5 * pct ** .8 : 0;
    for (const [m, j] of G.fills) m.morphTargetInfluences[j] = inf;
    if (!i) MET.inf = inf; }
}
function updFillArc() {                // slim cyan fill-% arc at Fill_Arc while a truck is under the chute (hidden once it leaves)
  const G = TC, o = G.ts, root = G === RIG[0] ? truckRoot : truck2Root;
  let on = !!(G.arc && root && o.ph === 'fill' && S.site === MINE && Math.abs(camX - MX) < 3 && !document.hidden);
  if (on) { root.updateMatrixWorld(); G.arc.getWorldPosition(_fa); const p = toScreen(_fa.x, _fa.y, _fa.z, camera, _scr); on = p.z < 1;
    if (on) { farc.style.left = p.x.toFixed(1) + 'px'; farc.style.top = p.y.toFixed(1) + 'px'; const pc = Math.floor(o.shown * 100), k = pc + '';
      if (k !== farcK) { farcK = k; farcV.setAttribute('stroke-dasharray', (62.83 * o.shown).toFixed(2) + ' 999'); farcT.textContent = pc + '%'; } } }
  if (farc._on !== on) { farc._on = on; farc.style.display = on ? 'block' : 'none'; }
}
setInterval(() => { if (document.hidden || !RT.ready) return; const t = nowMs(); if (t - S.rt < AWAY_MS && t >= S.rt - 1000) { settleTo(t, null); S.rt = t; } }, 200);   // payouts keep wall-clock time even when frames stall
// ===== CARGO LOOP (Director spec 10/23, Jacob's request). GRAY-BOX PLACEHOLDERS until Art's GLBs land; every joint/marker is read by name
// through CARGO_ALIAS, so the GLBs drop in with the same code path.
//   Refinery dump → 1 sealed He-3 box at the Refinery crane's Pick_Point (after sealSec) → Refinery crane loads 2 onto flatbed FB-05 (Bed_Slot_01/02)
//   → FB-05 drives the Refinery↔Launch Pad road: lane z 13 east (loaded), U-turn past the pad, lane z 22 west (empty), U-turn back into the
//     loading spot. Lane choice: both cargo lanes are on the camera side (+z) of the Refinery, z 13 / 22, world x 295–641 (Refinery 320 → past the Cargo Space Dock at 480 → Launch Pad 640); the Mine↔Refinery haul road and
//     HT-04's Refinery U-turn stay at z ≤ 9 (truck body ≤ z 10.3, FB-05 body ≥ z 11.7), so the two loops never cross or share a lane.
//   → at the pad the astronaut walks out to Receive_Point (walk_out), guides each lift (guide), checks each box in (check_in), walks back (walk_back)
//   → pad crane sets each box in the cargo bay → while a ship is on the pad the pad crane moves bay boxes into Hold_01..10
//   → the ship launches when the hold is full AND the fuel is full; the boxes sell at the top of the climb; the ship is away, lands, refuels.
// State is S.cg (timestamps only). A small event simulation inside settleTo advances it, so every step happens exactly once whether the game is
// open, locked, frozen or closed (catchUp: 50% sale value after 5 min away, nothing past the 4 h cap). Poses are pure functions of S.cg + now.
const CG = CFG.cargo;
const BOXN = 96;   // crate instances: hold 30 + dock slots 20 + bay 12 + pallet 8 + cranes / ride
const CARGO_ALIAS = {        // one table for every name the code looks up (first match wins)
  flatbed: ['FB05', 'FB-05', 'Flatbed', 'Truck'], wheelRadius: 'wheel_radius', wheel: /^(FB05_)?Wheel/,   // root +X forward at yaw 0
  bedSlot1: ['Bed_Slot_01', 'Bed_Socket'], bedSlot2: ['Bed_Slot_02'], bedSlot2Offset: [-1.7, 0, 0],      // only Bed_Socket? slot 2 = socket + offset (root-local m)
  slew: ['Slew'], trolley: ['Trolley'], hoist: ['Hoist'], hook: ['Hook'], pick: ['Pick_Point'], drop: ['Drop_Point'],   // cranes: no baked clips, code drives the joints
  boxHook: ['Hook_Point'], boxBase: ['Base'],
  hold: (i) => ['Hold_' + String(i).padStart(2, '0')],
  receive: ['Receiver_Spot', 'Receive_Point', 'Hand_Point'],   // Receiver_Spot = Art Assistant 2's Launch Pad marker (when it exists)
  palletSlot: (i) => ['Pallet_Slot_' + String(i).padStart(2, '0')], drop2: ['Drop_Point_02'], wheelNames: ['FL', 'FR', 'ML', 'MR', 'RL', 'RR'].map(k => 'FB05_Wheel_' + k),
  signClips: ['sign_for_delivery', 'astro_sign_delivery', 'sign', 'check_in'], walkClips: ['walk', 'astro_walk'], idleClips: ['idle', 'astro_idle'],
};
// Placeholder layout, station-local metres (x from the station origin i·160, z world). Swap a GLB in and its markers replace these.
const CPH = {
  lanes: { out: 13, back: 22 }, road: { x0: RX - 24, n: 0, tile: 8 },                        // strip tiles from world x 296 to the pad (n = roadN(): 43 tiles to x 640), lanes z 13 / 22
  // Refinery side sits inside Art's Cam_Target frame (x ≈ 300–330): FB-05 loads at x 318; the crane + sealed-box pallet stand in the median between the lanes
  // Art affea57 RC-1: crane root world (318, 0, 17.5), Truck_Park (318, 0, 13) heading +X, Pallet_Slot_01..08 (Pick_Point = 01), Drop_Point/_02 over FB-05's bed slots
  // Art 014d751 RC-1 (Director-cleared 21:10, default): root world (311, 0, 17.5), jib mirrored, pallet WEST of the mast (x 302.25–307.65) so the mast
  // never hides a box landing on FB-05; the flatbed's west U-turn moves to x 295 (r 4.5, around the whole median island: pallet + concrete pad + pedestal)
  ref: { load: [-2, 13], uturn: [-25, 17.5], crane: [-9, 17.5], mast: 10, jib: 10.3, rmin: 2.6, rest: [-1.2, 0] },   // rest = yaw offset from the pick direction
  // Jacob rule (via Art, 21:20): the flatbed never runs over or into the Launch Pad. The whole pad footprint (slab, ship, fuel tank, bay, crane foot)
  // stays off the road band (world z 10.2–24.8) with ≥ 1 m clear ground (z ≤ 9.2); the bay sits at that roadside edge (z 3.6–9.2) so the pad crane
  // (foot z 5, reach 15) still picks off FB-05 on the z 13 lane. These are placeholder numbers only: padFromMarkers() reads Truck_Stop / Bay_Slot_01..12 /
  // Receiver_Spot / Receiver_Home / Ship_Center / Turn_Start from whatever stands at the pad (placeholder empties now, Art's new pad GLB later).
  // Art 4017f16 Launch Pad (Director-cleared 21:50, md5 a82251e2…) numbers, so the flatbed route is final before the GLB is in (offline catch-up is
  // deterministic): Truck_Stop (−3.5, 13), Turn_Start x 1 (U-turn r 4.5 about (1, 17.5) = its Road_UTurn), Ship_Center (0, −13), PC-1 at (0.6, 7),
  // Receiver_Spot (−7.85, 8.2) / Receiver_Home (−11.19, 7.94). The gray placeholder (GLB failed) stands on the same numbers.
  pad: { unload: [-3.5, 13], uturn: [1, 17.5], crane: [0.6, 7], mast: 19, jib: 14.2, bay: [-7.5, 4.25], ship: [0, -13], padTop: 1,
         home: [-11.194, 7.939], receive: [-7.85, 8.2], fuel: [4.4, -8] },
  padRoad: { z0: 10.2, z1: 24.8, clear: 1 },
  // Art 8ca56d1 Cargo Dock v4: Truck_Stop_Dock Dock-local (2.4, 21) → world (482.4, 13) heading +X on the loaded lane; dwell store 31.4 s / load 42.0 s
  // (0.4 s settle, clip A 0.4–22.4, clip B 22.4–44.4; pick 6.0 s, set 17.2 s in each 22 s clip); 20 slots (Slot_01..20)
  dock: { stop: [2.4, 13], storeSec: 31.4, loadSec: 42.0, settle: .4, clipSec: 22, pick: 6, set: 17.2, slots: 20 },   // ca-dock: the stock cap is CFG.dock.cap (no copy here); slots = Art's 20 Slot_NN (what the Dock can show)
  turnR: 4.5, hookHi: 6.4,   // carry height: box bottom 4.9 clears the FB-05 cab (3.8) and a full pallet (3.15)
};
// ca-dock: Dock-first loading. While the ship is on the pad (refuelling or fuelled, no Launch tap pending) and the Dock holds boxes, PC-1 moves one Dock box into Hold_NN
// every DOCK_LOAD_S game seconds (shared clock nowMs, so QA fast-forward scales it); bay (mining) boxes go into the hold only once the Dock is empty.
// Placeholder path: this base has no Dock→pad conveyor / V1 lift, so the Dock box is picked at the next free bay slot and carried through the cargo door tray.
const DOCK_LOAD_S = CFG.dock.loadS;   // ca-dock: named alias of CFG.dock.loadS (retune in CFG)
const CRANE_TIME_MULT = 1.5;   // gc-crane15: Dock GC-1 and pad PC-1 step times (slew, hoist, lower, hook, tray). Matching dock-stop / pad-lift waits use the scaled helpers below. The Refinery crane (CG.refLoadSec) does not.
const craneLoadSec = () => CFG.cargo.craneLoadSec;   // gc-crane-slow: target seconds for one crate's crane / conveyor-lift job
const craneJobSec = (base) => Math.max(craneLoadSec(), +base || 0);   // stretch short jobs up to craneLoadSec; already-longer jobs unchanged
const pcSec = (k) => craneJobSec((k === 'unload' ? CG.padUnloadSec : k === 'dock' ? DOCK_LOAD_S : CG.holdLoadSec) * CRANE_TIME_MULT);   // PC-1 lift time by kind (Dock→hold was 4.5 s, now ≥ craneLoadSec; bay→hold 15 s and unload 18 s stay)
const rideSecNow = () => CG.rideSec * (pcSec('dock') / (DOCK_LOAD_S * CRANE_TIME_MULT));   // conveyor + lift: same even stretch as the Dock→hold crane job (2.8 s × 7/4.5)
const rideDoorSecNow = () => CG.rideDoorSec * (rideSecNow() / CG.rideSec);   // keep the slide/lift split (2.0 / 2.8) while the ride lengthens
const refLoadSecNow = () => craneJobSec(CG.refLoadSec);   // flatbed / Refinery crane (12 s already longer than 7)
const pcEnd = (pc) => pc.t0 + pcSec(pc.k) * 1000 + (pc.w || 0);   // GD 01:33: + the wait (pc.w ms) hovering over the tray until the door has fully reopened
const pcWait = (c, k, t) => Math.max(0, (c.dOpen || 0) - (t + .7 * pcSec(k) * 1000));   // the hook starts down onto the tray at u .7: not before the door is open (c.dOpen)
const pcU = (pc, now) => { const T = pcSec(pc.k) * 1000, e = now - pc.t0, w = pc.w || 0; return e < .7 * T ? e / T : e < .7 * T + w ? .7 : (e - w) / T; };   // crane job progress, holding at .7 (over the tray) while it waits
const pcHold = (k) => k === 'hold' || k === 'dock';                    // a lift into the ship's hold (door open, load camera)
// ca-cargoride (EM 00:10): a crate the crane sets on the Hold_Door shelf rides in through the open cargo door (CG.rideSec: slide in, then a code-only lift to Hold_NN);
// c.rd {t0, n, src} is saved with the cargo state, so a reload mid-ride resumes it and the sim counts it once, at the ride's end (s.hold++ here only)
const holdN = (c) => c.sh.hold + (c.rd ? 1 : 0);                        // boxes in the hold + the one riding in (slot / capacity)
function rideEnd(c, t) { c.sh.hold++; cgEv('hold_loaded', t, { hold: c.sh.hold, src: c.rd.src }); c.rd = 0; }
const dockClipEnd = () => CPH.dock.settle + 2 * CPH.dock.clipSec;   // Art's store / load clip pair at 1x (44.4 s)
const dockAnimSec = (a) => a && a.s > 0 ? a.s : dockClipEnd() * CRANE_TIME_MULT;      // gc-dockfix: a store plays the clip pair inside the stop (dka.s, saved); old saves' dka (no s) keep 1x. Load clips (no s) run at CRANE_TIME_MULT.
const dockBusyEnd = (c) => c.dka ? c.dka.t0 + dockAnimSec(c.dka) * 1000 : 0;   // the Dock crane's store / load clips end here
const dockBusy = (c, t) => c.fb.st === 'dock' || t < dockBusyEnd(c);   // one Dock crane: no Dock-first lift while it is storing (stock count + slot clips stay exact)
const PX = PADI * GAP;   // 640 (PADI is declared with GAP / DOCKI / SHIPI / HABI)
const roadN = () => Math.max(1, Math.floor((PX + CPH.pad.uturn[0] - CPH.road.x0) / CPH.road.tile));   // strip tiles up to the pad's Turn_Start (PX 480: 23 / 21, as before)
// Refinery crane GLBs. CRANE_ART is the default (Art 014d751, md5 d98f602c…); CRANE_ART_AFFEA57 (md5 d1e577ce…, root x 318, pallet east) is kept as the
// fallback const: ?crane=affea57 swaps it back (its layout numbers included). A GLB's own markers replace these placeholder numbers on load.
// Art 93590a0 (Director-cleared 21:42, md5 755815ec…): same layout as 014d751 + the concrete pallet pad baked into Crane_Mesh (6.15×3.36×0.12 m, x 301.85–308.0,
// z 15.82–19.18); pallet markers +0.12 m. bakedPad: no code pad. 014d751 (d98f602c) stays as ?crane=d98f602c, affea57 as ?crane=affea57.
const CRANE_ART = { url: 'models/crane_refinery_755815ec.glb?v=755815ec', crane: [-9, 17.5], sx: -1, uturn: [-25, 17.5], drop: [5.85, -4.5], drop2: [3.35, -4.5], park: [7, -4.5], bakedPad: true };
const CRANE_ART_D98F602C = Object.assign({}, CRANE_ART, { url: 'models/crane_refinery_d98f602c.glb?v=d98f602c', bakedPad: false });
const CRANE_ART_AFFEA57 = { url: 'models/crane_refinery_d1e577ce.glb?v=d1e577ce', crane: [-2, 17.5], sx: 1, uturn: [-8, 17.5], drop: [-1.15, -4.5], drop2: [-3.65, -4.5], park: [0, -4.5] };
const CRANE = Q.get('crane') === 'affea57' ? CRANE_ART_AFFEA57 : Q.get('crane') === 'd98f602c' ? CRANE_ART_D98F602C : CRANE_ART;
CPH.ref.crane = CRANE.crane; CPH.ref.uturn = CRANE.uturn; if (CRANE.sx > 0) CPH.road.x0 = RX - 8; CPH.road.n = roadN();
const RC_SLOTS = [[4.8, .15, -.725], [7.3, .15, -.725], [4.8, .15, .725], [7.3, .15, .725], [4.8, 1.65, -.725], [7.3, 1.65, -.725], [4.8, 1.65, .725], [7.3, 1.65, .725]].map(([x, y, z]) => [x * CRANE.sx, y, z]);   // crane-local
// Concrete pad under the pallet (Director 21:10: plain, ≤ 0.15 m). Art will likely add it to the crane GLB; until a mesh named like 'Pallet_Pad' /
// 'Concrete' is in the GLB this gray 0.12 m placeholder stands under the pallet (+0.5 m in x; z held inside the 3.4 m median, clear of both lanes).
const PALLET_PAD = { placeholder: !CRANE.bakedPad && Q.get('pad') !== 'off', h: 0.12, margin: 0.5, zMin: 15.8, zMax: 19.2, re: /pallet_?pad|concrete|^pad$/i };
const findA = (root, names) => { for (const n of names) { const o = root.getObjectByName(n); if (o) return o; } return null; };
const CG_LOG = [];
function cgEv(e, t, x) { CG_LOG.push(Object.assign({ e, at: t }, x || {})); if (CG_LOG.length > 200) CG_LOG.shift(); }
// ref = boxes on the Refinery pallet (sealing or sealed: their ready times), full = dumps that made no box because the pallet was full,
// sh.req = Launch button tap time (partial launch; 0 = none)
function cgInit(t) { const n0 = Math.max(0, CG.starterCrate | 0); return { v: 1, t, ref: Array.from({ length: n0 }, () => t + CG.sealSec * 1000), made: n0, full: 0, sold: 0, launches: 0, fl: 0, ft: 0, earned: 0, rc: 0, fb: { st: 'load', t0: t, bed: 0 }, pc: { k: '', t0: 0 }, as: { st: 'home', t0: t }, bay: 0, dk: 0,
  sh: { st: 'pad', t0: t, hold: 0, f0: t - refuelMs(), req: 0 }, fu: { t, v: CFG.econ.fuel.stockStart, g: CFG.econ.fuel.tank } }; }   // Director 10:46: a new game starts with the ship fully fuelled
for (const k of ['fuelLv', 'purLv']) S[k] = Math.max(1, Math.floor(+S[k]) || 1);
S.fuelLv = fuelLvOk();                 // P2-FUEL: a missing / bad FuelLv is Lv1, never above the max level   // Refinery levels: saves from before ca-econ-refinery (6df2e40) start at Lv1
if (!S.cg || S.cg.v !== 1) S.cg = cgInit(S.rt);   // saves from before the cargo loop: it starts empty at the last save time (no back-pay for old dumps)
if (S.cg.autoLoad === undefined) S.cg.autoLoad = true; if (S.cg.autoLaunch === undefined) S.cg.autoLaunch = false;   // Jacob 11/1: ship switches (Qwen)
if (!S.wk || typeof S.wk !== 'object') S.wk = { go: 0, down: 0, cx: 0, cz: 0, hs: 0 };
else { S.wk.go = +S.wk.go || 0; S.wk.down = +S.wk.down || 0; S.wk.cx = +S.wk.cx || 0; S.wk.cz = +S.wk.cz || 0; S.wk.hs = S.wk.hs ? 1 : 0; }
S.rnr = rnrFix(S.rnr);
fuelFu(S.cg); S.cg.fu.v = clamp(+S.cg.fu.v || 0, 0, fuelCap());   // P2-FUEL: an old save's stock is clamped to this level's cap (200/250/300/350/400). fuel stock: saves from before ca-econ-fuelstock start with a full stock (oldSaveStock) and keep their tank level
if (!S.cg.pay || typeof S.cg.pay !== 'object' || !(S.cg.pay.at > 0)) S.cg.pay = null;   // econ: last shown drop-off {at, amt, shown}; old saves / new games / bad value → none (pendPay default just below)
if (!(S.cg.fl >= 0)) S.cg.fl = S.cg.launches > 0 ? 1 : 0;   // gc-dockfix item 7: first-launch pass used (1) / open (0); a save that already launched has used it
if (!(S.cg.ft >= 0)) S.cg.ft = 1;   // gc-dockfix item 6: saves from before this keep 2-crate trips (only a new save's first trip is short)
if (S.cg.sh.crew != null) S.cg.sh.crew = crewOk(S.cg.sh.crew);   // gc-crewpick: a bad saved pick → none
if (S.cg.sh.st === 'pad') { S.cg.sh.fly = 0; S.cg.sh.left = 0; }   // gc-hab54: a finished trip keeps no flyer snapshot. An in-progress old save leaves fly unset; tripFly snapshots it once.
else if (S.cg.sh.fly > 0) { S.cg.sh.fly = S.cg.sh.fly >= CFG.crew0 ? CFG.crew0 : 2; if (!(S.cg.sh.left > 0)) S.cg.sh.left = 0; } else S.cg.sh.left = 0;
if (S.cg.sh.man) S.cg.sh.man = 0;   // 10/29: a full ship left waiting for a tap by an older away replay launches on its own again
if (!(S.cg.full >= 0)) S.cg.full = 0; if (!(S.cg.sh.req >= 0)) S.cg.sh.req = 0; if (!(S.cg.dk >= 0)) S.cg.dk = 0;   // a6a00d3 saves
if (S.cg.asum && !(typeof S.cg.asum === 'object' && S.cg.asum.n > 0 && S.cg.asum.amt >= 0)) S.cg.asum = null;   // econ 10/29: Eve's away summary {at, n, amt, shown}; bad value → none
if (!(typeof S.cg.pendPay === 'number' && isFinite(S.cg.pendPay) && S.cg.pendPay >= 0)) S.cg.pendPay = 0;   // Phase 1 econ: a drop-off held while away (offlineDropoff off); old saves / new games / bad value → 0, saved with S.cg
if (DOCKFILL) { S.cg.dk = CFG.dock.cap; cgEv('qa_dockfill', S.cg.t, { stored: S.cg.dk }); }   // ?dockfill: Dock full on every load (cap/cap, amber label)
stampGuard();                         // future-stamped save: bring every stamp back to now (see stampGuard)

// ---- flatbed route (same speed profile as HT-04: 8.33 m/s straights, TURN_SPEED in the 4.5 m U-turns, same 3 m pull-away / 4 m brake)
const FB = { pOut: null, pBack: null, kOut: null, kBack: null, S: null, U: null };
function arcPts(cx, cz, r, a0, a1, step = .25) { const k = Math.max(2, Math.ceil(Math.abs(a1 - a0) * r / step)), o = []; for (let i = 1; i <= k; i++) { const a = a0 + (a1 - a0) * i / k; o.push([cx + r * Math.cos(a), cz + r * Math.sin(a)]); } return o; }
function buildCargoRoute() {
  const L = CPH.lanes, r = CPH.turnR, Sx = RX + CPH.ref.load[0], Ux = PX + CPH.pad.unload[0], ex = PX + CPH.pad.uturn[0], wx = RX + CPH.ref.uturn[0];
  FB.S = [Sx, L.out]; FB.U = [Ux, L.out];
  FB.pOut = samplePath([FB.S, ...line(FB.S, FB.U, 2)]);
  FB.pBack = samplePath([FB.U, ...line(FB.U, [ex, L.out], 2), ...arcPts(ex, (L.out + L.back) / 2, r, -Math.PI / 2, Math.PI / 2),
    ...line([ex, L.back], [wx, L.back], 2), ...arcPts(wx, (L.out + L.back) / 2, r, Math.PI / 2, 1.5 * Math.PI), ...line([wx, L.out], FB.S, 1)]);
  FB.kOut = kin(FB.pOut, TV.ease, TV.brake, TV.v); FB.kBack = kin(FB.pBack, TV.ease, TV.brake, TV.v);
  FB.D = [DOCKI * GAP + CPH.dock.stop[0], L.out];   // Dock stop legs: Refinery 318 → Dock 482.4 (164.4 m) → Pad stop 636.5 (154.1 m)
  FB.pD1 = samplePath([FB.S, ...line(FB.S, FB.D, 2)]); FB.pD2 = samplePath([FB.D, ...line(FB.D, FB.U, 2)]);
  FB.kD1 = kin(FB.pD1, TV.ease, TV.brake, TV.v); FB.kD2 = kin(FB.pD2, TV.ease, TV.brake, TV.v);
}

// ---- event simulation (exactly once). Activities start at an event time; their end is the next event. Box counts move at the start of a
// lift (off the stack / bed / bay) and land at its end (bed / bay / hold), so one crane never double-counts a box.
function cgMake(tDump) {           // called at the dump time, after the cargo sim has been settled up to it (so the pallet count is exact)
  const c = S.cg; if (c.ref.length >= CG.palletCap) { c.full++; cgEv('dump_pallet_full', tDump, { full: c.full }); return; }   // pallet full: this load makes no box (Phase 1: truck loads pay $0)
  const r = tDump + CG.sealSec * 1000;
  if (BRC.on) { brAdv(c, tDump); const T = BRC.ride * 1000 / BRC.k; while (c.brQ.length && c.brQ[0][0] + T <= tDump) c.brAr = c.brQ.shift()[2]; c.brS.push(r); }   // display only: queue the crate for a trip
  c.ref.push(r); c.made++; cgEv('box_made', tDump);
}
function cgDecide(c, t, acc) {      // acc = away catch-up. EM/Director 10/29: a full, fuelled ship launches on its own while away too (was Director 23:00: waited for a Launch tap, sh.man), inside the 4 h cap
  wkTryHome(t);
  for (let g = 0; g < 50; g++) {
    crSync(c, t); let ch = false; const f = c.fb, s = c.sh;   // gc-crane2: the attendant's walk follows the cargo state (before any lift decision)
    if (!c.rc && f.st === 'load' && f.bed < tripN(c) && c.ref.length && c.ref[0] <= t && (!BRC.on || brWhen(c, t) <= t)) { if (BRC.on) { brAdv(c, t); c.rcP = c.made - c.ref.length >= brArr(c, t) ? 1 : brPad(c, t) ? 2 : 0; } c.rcT = t; c.ref.shift(); c.rc = t; ch = true; cgEv('ref_crane_lift', t, { slot: f.bed + 1 }); }
    // Cargo Dock (Director 01:32, restored EM 17:48): ship can't take boxes (shipTakes: refuelling, away, hold full, Launch tap pending) → a loaded flatbed stores at
    // the Dock if stored ≤ cap − 2 (Dock full: drives through and waits at the pad); ship takes boxes → a loaded flatbed drives through to the bay
    if (!c.rc && f.st === 'load' && f.bed >= tripN(c)) { const dB = !!S.bt && S.bt.dock === 1, st = dB && !shipTakes(c, t) && c.dk <= CFG.dock.cap - f.bed ? 'store' : '';   // gc-dockbld (Jacob 11/01): stores only at a built Dock (was: an unbuilt Dock filled invisibly, so a bought Dock could already be full)   // ca-dock (Director 01:32, restored EM 17:48): the Dock fills whenever the ship can't take boxes (refuelling on the pad included); full Dock: drives through to the bay
      if (st || ((!dB || shipTakes(c, t)) && c.bay + f.bed <= CG.bayCap)) {   // gc-dockbld: bay can't take the bed → wait here (was: drove on to the pad while the ship was away and sat there), so a Dock bought / freed later gets it at once
 c.fb = { st: 'out', t0: t, bed: f.bed, dk: st }; c.ft = 1; ch = true; cgEv('fb_depart', t, { bed: f.bed, dock: st }); } }
    // ca-dock: no more empty-flatbed Dock 'load' trips (Dock boxes go straight to the hold, Dock-first, below); a save mid-trip still finishes it
    if (!c.pc.k && crAt(c, t)) { const fbW = c.fb.st === 'unload' && c.fb.bed > 0 && c.bay >= CG.bayCap;   // gc-dockbld: flatbed waiting at the pad on a full bay → bay box first, so it can unload and go back
      if (c.fb.st === 'unload' && c.as.st === 'ready' && c.fb.bed > 0 && c.bay < CG.bayCap) { c.fb.bed--; c.pc = { k: 'unload', t0: t }; ch = true; cgEv('pad_crane_unload', t, { slot: c.fb.bed + 1 }); }
      else if (s.st === 'pad' && !s.req && !mzCargoBlocked() && c.dk > 0 && !fbW && holdN(c) < holdCap() && !dockBusy(c, t) && (c.autoLoad || c.ml > 0)) { if (!c.autoLoad) c.ml--; c.dk--; c.pc = { k: 'dock', t0: t, w: pcWait(c, 'dock', t) }; ch = true; cgEv('dock_lift', t, { slot: holdN(c) + 1, dock: c.dk }); }   // ca-dock: Dock first
      else if (s.st === 'pad' && !s.req && !mzCargoBlocked() && (c.dk === 0 || fbW) && c.bay > 0 && holdN(c) < holdCap() && (c.autoLoad || c.ml > 0)) { if (!c.autoLoad) c.ml--; c.bay--; c.pc = { k: 'hold', t0: t, w: pcWait(c, 'hold', t) }; ch = true; cgEv('pad_crane_hold', t, { slot: holdN(c) + 1 }); }
    }
    if (c.fb.st === 'unload' && c.fb.bed === 0 && c.pc.k !== 'unload' && c.as.st === 'ready') { c.fb = { st: 'back', t0: t, bed: 0 }; c.as = { st: 'walk_back', t0: t }; ch = true; cgEv('fb_return', t); }
    if (wkShouldPickup(c)) wkEnsurePickup(c, t, acc);
    if (s.st === 'pad' && !pcHold(c.pc.k) && !c.rd && t >= fuelFinishAt(c) && s.hold >= holdCap() && ((c.autoLaunch && !s.man) || (s.req && t >= s.req))) {   // Jacob 11/1: full hold only; Auto Launch or the Launch tap
      if (wkPreHab(s) && !wkArrived(t)) { wkEnsurePickup(c, t, acc); }
      else if (mzWantStackLaunch() && mzStackOn()) {
        const flyN = (S.wk && S.wk.go > 0 && !(S.wk.down > 0)) ? CFG.crew0 : residentFlyers(), bsec = boardSec({ fly: flyN });   // already stacked: board at stack height, do not load
        c.sh = Object.assign({}, s, { st: bsec ? 'board' : 'launch', t0: t, req: 0, man: 0, rh: s.req ? (s.rh || s.hold) : 0, fly: flyN, left: flyN >= CFG.crew0 ? t : 0, fm: shipFlightAt(), bsec: bsec || 0, stk: 1 }); ch = true; cgEv(bsec ? 'board' : 'launch', t, { hold: s.hold, partial: false, locked: s.req ? (s.rh || s.hold) : 0, fly: flyN, fm: shipFlightAt(), bsec, stk: 1 }); }
      else if (mzWantStackLaunch()) {
        const flyN = (S.wk && S.wk.go > 0 && !(S.wk.down > 0)) ? CFG.crew0 : residentFlyers(), bsec = mzBoardSeconds(flyN, true);
        c.sh = Object.assign({}, s, { st: 'stack', t0: t, req: 0, man: 0, rh: s.req ? (s.rh || s.hold) : 0, fly: flyN, left: flyN >= CFG.crew0 ? t : 0, fm: shipFlightAt(), bsec: bsec || 0, stk: 1 }); ch = true; cgEv('stack', t, { hold: s.hold, fly: flyN, fm: shipFlightAt(), bsec, stackSec: mzStackSec() }); }
      else {
      const flyN = (S.wk && S.wk.go > 0 && !(S.wk.down > 0)) ? CFG.crew0 : residentFlyers(), bsec = boardSec({ fly: flyN });   // snapshot who leaves; a Habitat bought later does not pull them back
      c.sh = Object.assign({}, s, { st: bsec ? 'board' : 'launch', t0: t, req: 0, man: 0, rh: s.req ? (s.rh || s.hold) : 0, fly: flyN, left: flyN >= CFG.crew0 ? t : 0, fm: shipFlightAt(), bsec: bsec || 0 }); ch = true; cgEv(bsec ? 'board' : 'launch', t, { hold: s.hold, partial: false, locked: s.req ? (s.rh || s.hold) : 0, fly: flyN, fm: shipFlightAt(), bsec }); } }   // fm + bsec frozen for this trip
    else if (s.st === 'pad' && s.req && t >= s.req && s.hold < holdCap() && !c.rd) { s.req = 0; s.rh = 0; ch = true; }
    if (!ch) break;
  }
}
const shipReady = (c, t) => c.sh.st === 'pad' && t >= fuelFinishAt(c) && !shipUpgradeBusy(S);   // on the pad and fuelled (else away / refuelling)  // gc/ship-upgrade: not while the ship is at the Shipyard
// ca-dock (EM 17:48): the ship 'takes boxes' only when it is on the pad, fuelled, no Launch tap pending and its hold has room. It can't take boxes while
// refuelling, away (board / launch / away / land), with a full hold, or with a Launch tap pending: then a loaded flatbed stores at the Dock (cap CFG.dock.cap).
// Each box is counted once: +1 Dock when its store clip ends, −1 Dock when PC-1 lifts it (Dock-first, also during the refuel); one Dock crane (dockBusy), no loop.
const shipTakes = (c, t) => shipReady(c, t) && !c.sh.req && holdN(c) < holdCap() && c.autoLoad && !mzCargoBlocked();   // ca-cargoride: the crate riding in counts
const dockSec = (f) => f.dk === 'load' ? CPH.dock.loadSec * CRANE_TIME_MULT : Math.max(1, f.bed || CG.perTrip) * craneJobSec(CFG.dock.storeS * CRANE_TIME_MULT);   // gc-dockfix item 1: store stop = per crate (base 3 s × 1.5, floored at craneLoadSec). Load-trip 42 s × 1.5 stays (already long).
const tripN = (c) => c.ft ? CG.perTrip : (CG.firstTrip || CG.perTrip);   // gc-dockfix item 6: a new save's first flatbed trip leaves with CG.firstTrip crate(s); every later trip CG.perTrip
function cgNext(c) {
  let n = Infinity; const T = (x) => { if (x < n) n = x; }, s = c.sh;
  if (c.rc) T(c.rc + refLoadSecNow() * 1000); else if (c.fb.st === 'load' && c.fb.bed < tripN(c) && c.ref.length) { const r = BRC.on ? Math.max(c.ref[0], brWhen(c, c.t)) : c.ref[0]; if (r > c.t) T(r); }   // ca-bridgehold: the crane waits for the box on the pad
  if (c.fb.st === 'out') T(c.fb.t0 + (c.fb.dk ? FB.kD1.T : FB.kOut.T) * 1000); else if (c.fb.st === 'back') T(c.fb.t0 + FB.kBack.T * 1000);
  else if (c.fb.st === 'dock') T(c.fb.t0 + dockSec(c.fb) * 1000); else if (c.fb.st === 'out2') T(c.fb.t0 + FB.kD2.T * 1000);
  if (!c.pc.k && c.dk > 0 && s.st === 'pad' && dockBusyEnd(c) > c.t) T(dockBusyEnd(c));   // ca-dock: Dock crane free again → the next Dock-first lift
  if (c.as.st === 'walk_out' || c.as.st === 'walk_back') T(c.as.t0 + (c.as.st === 'walk_out' ? CG.walkOutSec : CG.walkBackSec) * 1000);
  if (c.pc.k) T(pcEnd(c.pc));
  if (s.st === 'stack') T(s.t0 + mzStackSec() * 1000); else if (s.st === 'board') T(s.t0 + boardSec(s) * 1000); else if (s.st === 'launch') T(s.t0 + shipDur(CG.launchSec, s) * 1000); else if (s.st === 'away') T(payEarth() && s.cargo > 0 ? s.t0 + shipDur(CG.awaySec, s) * 500 : s.t0 + shipDur(CG.awaySec, s) * 1000); else if (s.st === 'land') T(s.t0 + shipDur(CG.landSec, s) * 1000); else if (s.st === 'deboard') T(s.t0 + (s.dsec != null ? s.dsec : deboardSec(s)) * 1000);
  else { if (s.hold >= holdCap() && !pcHold(c.pc.k) && fuelFinishAt(c) > c.t) T(fuelFinishAt(c)); if (s.req > c.t) T(s.req);
    if (S.wk && S.wk.go > 0 && !S.wk.down) { const arr = S.wk.go + wkGatherSec() * 1000; if (arr > c.t) T(arr); }
    if (S.wk && S.wk.down > 0) { const home = wkHomeAt(); if (home > c.t) T(home); } }
  if (c.rd) T(c.rd.t0 + rideSecNow() * 1000);   // ca-cargoride: the crate's ride from the door shelf into Hold_NN ends
  crNext(c, T);   // gc-crane2: he reaches his post / walks back in / reaches the chair
  return n;
}
function cgComplete(c, t, acc) {
  if (c.rc && c.rc + refLoadSecNow() * 1000 <= t) { c.rc = 0; c.fb.bed++; cgEv('bed_loaded', t, { bed: c.fb.bed }); }
  const f = c.fb;
  if (f.st === 'out' && f.dk && f.t0 + FB.kD1.T * 1000 <= t) { c.fb = { st: 'dock', t0: t, bed: f.bed, dk: f.dk, n: c.dk }; c.dka = { k: f.dk, t0: t, n: c.dk, s: f.dk === 'store' ? dockSec(f) : 0 }; cgEv('fb_at_dock', t, { dock: f.dk, stored: c.dk }); }
  else if (f.st === 'dock' && f.t0 + dockSec(f) * 1000 <= t) { const ld = f.dk === 'load', k = ld ? Math.min(CG.perTrip, c.dk) : f.bed; c.dk += ld ? -k : k; c.fb = { st: 'out2', t0: t, bed: ld ? k : 0 }; cgEv('fb_dock_done', t, { dock: f.dk, stored: c.dk }); }   // ca-dock: an old save's 'load' trip takes what is left (min 2, Dock)
  else if ((f.st === 'out' && !f.dk && f.t0 + FB.kOut.T * 1000 <= t) || (f.st === 'out2' && f.t0 + FB.kD2.T * 1000 <= t)) {
    if (!f.bed) { c.fb = { st: 'back', t0: t, bed: 0 }; cgEv('fb_at_pad_empty', t); }   // stored its boxes at the Dock: straight back
    else { c.fb = { st: 'unload', t0: t, bed: f.bed }; c.as = { st: 'walk_out', t0: t }; cgEv('fb_at_pad', t, { bed: f.bed }); } }
  else if (c.fb.st === 'back' && c.fb.t0 + FB.kBack.T * 1000 <= t) { c.fb = { st: 'load', t0: t, bed: 0 }; cgEv('fb_at_refinery', t); }
  if (c.as.st === 'walk_out' && c.as.t0 + CG.walkOutSec * 1000 <= t) { c.as = { st: 'ready', t0: t }; cgEv('astro_ready', t); }
  else if (c.as.st === 'walk_back' && c.as.t0 + CG.walkBackSec * 1000 <= t) { c.as = { st: 'home', t0: t }; cgEv('astro_home', t); }
  if (c.rd && c.rd.t0 + rideSecNow() * 1000 <= t) rideEnd(c, c.rd.t0 + rideSecNow() * 1000);
  if (c.pc.k && pcEnd(c.pc) <= t) {
    if (c.pc.k === 'unload') { c.bay++; cgEv('checked_in_bay', t, { bay: c.bay }); } else { if (c.rd) rideEnd(c, c.rd.t0 + CG.rideSec * 1000); c.rd = { t0: t, n: c.sh.hold, src: c.pc.k === 'dock' ? 'dock' : 'bay' }; cgEv('hold_ride', t, { slot: c.sh.hold + 1, src: c.rd.src }); }   // ca-cargoride: set on the open tray → level ride in through the door (c.rd, saved) → counted at the end
    c.pc = { k: '', t0: 0 };
  }
  const s = c.sh;
  if (s.st === 'stack' && s.t0 + mzStackSec() * 1000 <= t) {
    const tl = s.t0 + mzStackSec() * 1000, bsec = s.bsec > 0 ? s.bsec : mzBoardSeconds(s.fly || 0, true);
    if (cg3) cg3._mzStackPose = null;
    if (bsec) { c.sh = Object.assign({}, s, { st: 'board', t0: tl, bsec, stk: 1 }); cgEv('board', tl, { hold: s.hold, partial: false, locked: s.rh || s.hold || 0, fly: s.fly, fm: s.fm, bsec, stk: 1 }); }
    else { c.sh = Object.assign({}, s, { st: 'launch', t0: tl, bsec: 0, stk: 1 }); cgEv('launch', tl, { hold: s.hold, partial: s.hold < holdCap(), board: 0, stk: 1 }); cgLaunchPay(c, s.rh || s.hold, tl, acc); c.fl = 1; }
  }
  else if (s.st === 'board' && s.t0 + boardSec(s) * 1000 <= t) { const tl = s.t0 + boardSec(s) * 1000; const bsec = boardSec(s); c.sh = Object.assign({}, s, { st: 'launch', t0: tl, bsec }); cgEv('launch', tl, { hold: s.hold, partial: s.hold < holdCap(), board: bsec }); cgLaunchPay(c, s.rh || s.hold, tl, acc); c.fl = 1; }   // gc-dockfix item 3: pay on the count locked at the tap (s.rh); item 7: first-launch pass used here (once)   // crew inside: lift-off; launch pay in this same state change (once). fly + left stay on sh.
  else if (s.st === 'launch' && s.t0 + shipDur(CG.launchSec, s) * 1000 <= t) {        // top of the climb: the hold rides to Earth (cargo + purity frozen here), paid on landing (Phase 1 Step 2)
    c.launches++; cgEv('departed', t, { boxes: s.hold }); if (s.stk) c.bf = 1; else delete c.bf;   // gc/refuel10: a stacked flight is a booster flight (flag also set live at 'stack'); an unstacked one never is
    c.sh = { st: 'away', t0: t, hold: 0, f0: s.f0, req: 0, cargo: s.hold, n: s.hold, pur: cargoPurity(), fly: s.fly || 0, left: s.left || 0, fm: s.fm > 0 ? s.fm : 1 };   // gc-batch7: n = crates aboard at departure (display only; survives the Earth drop). fly / left / fm ride with the trip
  } else if (s.st === 'away' && payEarth() && s.cargo > 0 && s.t0 + shipDur(CG.awaySec, s) * 500 <= t) {   // payAt 'earth': at Earth half-way through the trip; cargo → 0 so touchdown pays nothing
    c.sh = Object.assign({}, s, { cargo: 0 }); cgEv('at_earth', t); cgDeliver(c, s.cargo, s.pur, t, acc);
  } else if (s.st === 'away' && s.t0 + shipDur(CG.awaySec, s) * 1000 <= t) { c.sh = { st: 'land', t0: t, hold: 0, f0: s.f0, req: 0, cargo: s.cargo || 0, n: s.n, pur: s.pur, crew: crewOk(s.crew), fly: s.fly || 0, left: s.left || 0, fm: s.fm > 0 ? s.fm : 1 }; cgEv('landing', t); }   // gc-crewpick: the pick rides home. fm keeps the landing clock
  else if (s.st === 'land' && s.t0 + shipDur(CG.landSec, s) * 1000 <= t) {           // touchdown → deboard (ship/MZ arm/elevator from PAD_TOWER_LV, else bay/ladder/climb-down/walk), then pad. Drop-off credited once here.
    const left = s.left > 0 && (s.fly >= CFG.crew0) ? s.left : 0, origGo = S.wk && S.wk.go > 0 && s.fly >= CFG.crew0 ? S.wk.go : 0;
    const flyN = s.fly || 0;
    const needDeboard = (padTowerWanted() || !ACC.A.failed) && (flyN > 0 || crewOk(s.crew).length > 0);
    if (left > 0) payPend(left, acc); else if (origGo > 0) payPend(origGo, acc);
    fuelAnchor(c, t, 0); if (c.bf === 1) c.bf = 2; else delete c.bf; boosterFuelSync(t, c); cgEv('landed', t); crewLand(c, t, s.crew);   // gc/refuel10: the refill after a booster flight runs at 2x from touchdown
    if (s.cargo > 0) cgDeliver(c, s.cargo, s.pur, t, acc);
    if (needDeboard) {
      const dsec = deboardSec({ fly: flyN || CFG.crew0, crew: s.crew });
      c.sh = { st: 'deboard', t0: t, hold: 0, f0: t, req: 0, fly: flyN, left: left || 0, crew: crewOk(s.crew), dsec, fm: s.fm > 0 ? s.fm : 1 };
      if (origGo > 0) { if (!S.wk) S.wk = { go: origGo, down: 0, cx: 0, cz: 0 }; S.wk.down = t; }
      else if (left > 0) shiftTrucks(t - left);
      cgEv('deboard', t, { dsec, fly: flyN });
    } else {
      c.sh = { st: 'pad', t0: t, hold: 0, f0: t, req: 0 };
      if (padUsesLegacyTower() && TW.T.ready && TW.T.retracted) TW.T.resetT0 = t;
      if (origGo > 0) { if (!S.wk) S.wk = { go: origGo, down: 0, cx: 0, cz: 0 }; S.wk.down = t; }
      else if (left > 0) shiftTrucks(t - left);
    }
  } else if (s.st === 'deboard' && s.t0 + (s.dsec != null ? s.dsec : deboardSec(s)) * 1000 <= t) {
    const td = s.t0 + (s.dsec != null ? s.dsec : deboardSec(s)) * 1000;
    c.sh = { st: 'pad', t0: td, hold: 0, f0: s.f0 || td, req: 0 }; // cargo loading may start now
    cgEv('deboard_done', td, { dsec: s.dsec });
    cvLanded(td, s);   // crew van: hook only (visual; no sim change)
  }
}
const payEarth = () => CFG.econ.payAt === 'earth';
// one drop-off credit (either payAt): 50% while away (offlineDropoff on, Director 10/29: counted for Eve's one return summary), held for the next live settle (off), full live.
// Live payouts are recorded in c.pay {at, amt, shown} and saved at once, so a reload can never replay a drop-off that already paid and showed.
function cgDeliver(c, boxes, pur, t, acc) {
  const v = dropoffPay(boxes, pur), away = acc && !acc.full;
  if (away && !CFG.econ.offlineDropoff) { c.pendPay = (c.pendPay || 0) + v; c.sold += boxes; cgEv('landed_held', t, { boxes, v, pur }); return; }   // held: paid in full on the next live settle
  const amt = away ? v * CFG.offlineRate : v; S.money += amt; c.sold += boxes; c.earned += amt;
  cgEv('sold', t, { boxes, amt, pur }); logU('truck', `Cargo delivered! +${fmt(amt)}`);
  if (away) { acc.cargo = (acc.cargo || 0) + amt; acc.dn = (acc.dn || 0) + 1; }   // away (≥ offlineAfterSec): no pop / Eve per drop-off, counted for the one return summary
  else if (acc) { acc.cargo = (acc.cargo || 0) + amt; acc.ln = (acc.ln || 0) + 1; cgQueuePay(c, t, amt); }   // Director 10/29: a reload / absence under offlineAfterSec is live: full pay (above) + the live pop + Eve call, shown once the cover is gone
  else cgShowPay(c, t, amt);
}
// launch pay (Director 10/31 19:52): flat CFG.econ.launchPay at the board -> launch state change, only with >= 1 crate aboard. Same away / held /
// offlineDropoff rules as cgDeliver; it is credited inside the one state change, so a reload or a catch-up replay can never pay it twice.
function cgLaunchPay(c, boxes, t, acc) {
  const v = launchPayFor(boxes), away = acc && !acc.full; if (!(v > 0)) return;
  if (away && !CFG.econ.offlineDropoff) { c.pendPay = (c.pendPay || 0) + v; cgEv('launch_pay_held', t, { boxes, v }); return; }   // held: paid in full on the next live settle (with any held drop-off)
  const amt = away ? v * CFG.offlineRate : v; S.money += amt; c.earned += amt;
  cgEv('launch_pay', t, { boxes, amt }); logU('truck', `Launch +${fmt(amt)}`);
  if (acc) { acc.launch = (acc.launch || 0) + amt; acc.lpn = (acc.lpn || 0) + 1; if (!away) save(); }   // away: counted in the return card / Eve summary; short gap: full pay, no pop (the cover is up)
  else { cargoPop(amt); save(); }
}
function cgQueuePay(c, t, amt) {     // short-gap drop-off: already credited; c.pay {shown: false} is saved with it, so the live pop + Eve show exactly once (eveLivePay), even across another reload
  const a = c.pay && c.pay.shown === false ? c.pay.amt : 0; c.pay = { at: t, amt: a + amt, shown: false }; save();
}
function cgShowPay(c, t, amt) {        // pop-up + Eve exactly once per payout, then save immediately (the 3 s autosave could otherwise miss it)
  if (c.pay && c.pay.at === t && c.pay.shown) return;
  c.pay = { at: t, amt, shown: true }; cargoPop(amt); eveDelivered(amt); save();
}
function crewLand(c, t, crew) {   // gc-crewpick: touchdown (live or away catch-up): picked crew join via addPopulation, clamped at free beds / popMax
  const a = crewOk(crew); if (!a.length) return; const p0 = S.pop, p1 = addPopulation(Math.min(a.length, freeBeds())), n = p1 - p0;
  for (const k of a.slice(0, n)) S.crewRoles[k]++; cgEv('crew_landed', t, { picked: a.length, added: n, pop: p1 });
  if (n > 0) logU('upgrade', `${n} new crew joined the base (population ${p1})`); window.__ps3d.crewLanded = { picked: a.length, added: n, pop: p1, at: t };
}
function cgSettle(T, acc) {
  const c = S.cg; if (!FB.kOut) return;
  if (!acc && c.pendPay > 0) { const amt = c.pendPay; c.pendPay = 0; S.money += amt; c.earned += amt; cgEv('sold', c.t, { amt, held: true }); logU('truck', `Cargo delivered! +${fmt(amt)}`); cgShowPay(c, c.t, amt); }   // landing that happened while away (offlineDropoff off): paid now, once
  for (let g = 0; g < 200000; g++) {
    cgDecide(c, c.t, acc);
    const nx = cgNext(c); if (!(nx <= T)) break;
    c.t = Math.max(c.t, nx); cgComplete(c, c.t, acc);
  }
}
function cgShift(d) { const c = S.cg; c.t += d; c.ref = c.ref.map(x => x + d); if (c.rc) c.rc += d; c.fb.t0 += d; if (c.dka) c.dka.t0 += d; if (c.pc.k) c.pc.t0 += d; if (c.rd) c.rd.t0 += d; if (c.dOpen) c.dOpen += d; if (c.rcT) c.rcT += d; c.as.t0 += d; c.sh.t0 += d; c.sh.f0 += d; if (c.sh.req) c.sh.req += d; if (c.sh.left) c.sh.left += d; if (c.fu) c.fu.t += d; if (c.brS) { for (let i = 0; i < c.brS.length; i++) c.brS[i] += d; for (const q of c.brQ) q[0] += d; if (c.brD != null) c.brD += d; } if (c.cr) { c.cr.t0 += d; if (c.cr.o) c.cr.o += d; } if (S.wk) { if (S.wk.go) S.wk.go += d; if (S.wk.down) S.wk.down += d; } if (S.rnr) { if (S.rnr.go) S.rnr.go += d; if (S.rnr.outT) S.rnr.outT += d; if (S.rnr.back) S.rnr.back += d; } }
// Save-stamp guard (10/24): a save written on a clock ahead of this one (?speed=N / warpTo QA runs, a device clock set back) holds its stamps in the
// future, and the loops would freeze until the clock caught up. gap = newest already-happened stamp − now (S.rt, S.tk c0/lr/dep, S.cg t/rc/fb/pc/as/sh
// t0, f0, req, S.log / S.calls at). Over 1 s, every stamp moves back by gap (shiftTk: S.tk + S.pend + S.cg; S.rt; log / calls), so the state and every
// relative gap are kept and nothing is credited. 0 / unset stamps stay 0. Box-ready times (c.ref) and S.pend pay times are ahead of their event by
// design (sealSec, richPayDelay), so they move with the rest but do not set the gap.
function stampGap(now) {
  const k = S.tk || {}, c = S.cg; let m = S.rt > 0 ? S.rt : 0;
  const v = [k.c0, k.lr, k.dep, k.hr, k.tp, k.hm]; if (S.tk2) v.push(S.tk2.c0, S.tk2.lr, S.tk2.dep, S.tk2.hr, S.tk2.tp, S.tk2.hm); if (c) v.push(c.t, c.rc, c.fb && c.fb.t0, c.dka && c.dka.t0, c.pc && c.pc.k ? c.pc.t0 : 0, c.rd ? c.rd.t0 : 0, c.as && c.as.t0, c.sh && c.sh.t0, c.sh && c.sh.f0, c.sh && c.sh.req, c.sh && c.sh.left, c.fu && c.fu.t); if (S.wk) v.push(S.wk.go, S.wk.down); if (S.rnr) v.push(S.rnr.go, S.rnr.outT, S.rnr.back); if (S.upg && S.upg.t0) v.push(S.upg.t0);  // gc/ship-upgrade: job start is a live stamp
  for (const a of [S.log, S.calls]) if (Array.isArray(a)) for (const e of a) if (e) v.push(e.at);
  for (const x of v) if (x > m) m = x;
  return m - now;
}
function stampGuard(now = nowMs()) {
  const g = stampGap(now); if (!(g > 1000)) return 0;
  shiftTk(-g); S.rt -= g; for (const a of [S.log, S.calls]) if (Array.isArray(a)) for (const e of a) if (e && e.at > 0) e.at -= g;
  cgEv('stamp_guard', now, { gap: Math.round(g) }); (window.__ps3d = window.__ps3d || {}).stampGuard = { at: now, gap: Math.round(g) };
  return g;
}
const fuelAt = (t) => { const s = S.cg.sh; return (s.st === 'pad' || s.st === 'deboard') ? fuelNow(t).g / CFG.econ.fuel.tank : s.st === 'launch' ? 1 : 0; };   // tank 0–1: fills from touchdown at the pump rate (refuelSec(S.fuelLv)), from the Refinery stock (fuelSolve)
const fuelGauge = (t) => { const s = S.cg.sh; return s.st === 'pad' ? fuelAt(t) : (s.st === 'board' || s.st === 'stack') ? 1 : s.st === 'launch' ? clamp(1 - (t - s.t0) / (shipDur(CG.launchSec, s) * 1000), 0, 1) : 0; };   // HUD fuel gauge: fuelAt on the pad (f0 = touchdown), drains over the (level-scaled) climb, empty while away/landing
function crewEnRoute(t = nowMs()) { return !!(typeof wkPreHab === 'function' && wkPreHab() && typeof wkArrived === 'function' && !wkArrived(t)); }   // pre-Habitat: miner/driver taxi + walks; Launch must wait (Director 11/07)
const launchReady = (t = nowMs()) => { const s = S.cg.sh; return s.st === 'pad' && !s.req && s.hold >= holdCap() && fuelAt(t) >= 1 && !crewEnRoute(t); };   // full hold, fuelled, and the boarding crew are at the pad
const launchBlocked = (h = S.cg.sh.hold) => CFG.econ.launchBelowMin === 'block' && !(launchPayFor(h) > 0);   // 'block' = no launch under a full hold. A short first flight is not an exception
const canLaunch = (t = nowMs()) => launchReady(t) && !launchBlocked() && !shipUpgradeBusy(S);   // every launch entry point (HUD chip, ship card, cgLaunch) goes through this  // gc/ship-upgrade: blocked while the transporter has the ship
function cgLaunch() {                 // Launch button: stored as a timestamp in S.cg (sh.req); the sim launches at it (after a lift into the hold finishes)
  const t = nowMs(); if (RT.ready && t >= S.rt - 1000 && t - S.rt < AWAY_MS) { settleTo(t, null); S.rt = t; }
  if (!canLaunch(t)) return false;
  S.cg.sh.req = Math.max(t, S.cg.t); S.cg.sh.rh = holdN(S.cg) + (pcHold(S.cg.pc.k) ? 1 : 0); cgEv('launch_tap', t, { hold: S.cg.sh.hold, ride: S.cg.rd ? 1 : 0, lift: pcHold(S.cg.pc.k) ? 1 : 0 }); settleTo(t, null); save();   // ca-cargoride: a crate mid-ride is locked in with the rest   // gc-batch7: so is the crate on the crane (pcHold); new lifts wait on !sh.req   // gc-dockfix item 3: hold count locked at the tap (threshold + launch pay)
  if (pointBeat === 'launch') pointerDone = true; return true;
}
function loadOne() { const t = nowMs(); if (RT.ready && t >= S.rt - 1000 && t - S.rt < AWAY_MS) { settleTo(t, null); S.rt = t; } S.cg.ml = Math.min((S.cg.ml || 0) + 1, holdCap()); save(); }
function setShipTgl(k) { const t = nowMs(); if (RT.ready && t >= S.rt - 1000 && t - S.rt < AWAY_MS) { settleTo(t, null); S.rt = t; } S.cg[k] = !S.cg[k]; if (RT.ready && t >= S.rt - 1000 && t - S.rt < AWAY_MS) { settleTo(t, null); S.rt = t; } save(); UPK.k = ''; upUI(); }   // settle before the switch so it applies from now, then again so Auto Launch can lift off the same tap when the ship is already ready
function astroPhase(c, t) {
  const a = c.as; if (a.st !== 'ready') return a.st;
  if (c.pc.k === 'unload') { const T = pcSec('unload'); const u = (t - c.pc.t0) / (T * 1000); return u >= 1 - CG.checkSec / T ? 'check_in' : 'guide'; }
  return 'guide';
}
// Earth drop-off: perCrateValue × boxes. dropoffValue(purity) is one full hold at the current ship capacity.
function cargoPurity() { return refineryPurity(); }   // the one purity source (Refinery lane: S.purLv → purityAt); frozen into the cargo at launch
function perCrateValue(pur = cargoPurity()) {   // $5,000 + $2,500 × purity levels above the start. Max purity (Lv13) stays on the top step
  const C = CFG.econ.crate, P = CFG.econ.purity, steps = Math.round(((+pur || P.base) - P.base) / P.step);
  return C.base + C.step * Math.max(0, Math.min(purityMaxLv() - 1, steps));
}
function cargoValue(boxes, pur = cargoPurity()) { return Math.max(0, boxes || 0) * perCrateValue(pur); }   // crates on board × per-crate value, no cap at the hold size
function dropoffPay(boxes, pur = cargoPurity()) { return boxes > 0 ? Math.max(CFG.econ.dropoffMin || 0, cargoValue(boxes, pur)) : 0; }   // Director 10/31 19:52: drop-off pays max($20k, crates × per-crate)
const holdCapNow = () => holdCap();   // live hold (ship upgrades). CG.holdCap stays the art marker count
const launchMinBoxes = () => Math.max(1, Math.ceil((CFG.econ.launchMinFrac || 0) * holdCapNow() - 1e-9));   // full hold while launchMinFrac is 1
const firstLaunchPass = (c = S.cg) => !!CFG.econ.firstLaunchFree && !c.fl && !(c.launches > 0);   // gates the first-crate Eve note only; pay uses launchPayFor
const launchPayFor = (boxes) => boxes >= launchMinBoxes() ? (CFG.econ.launchPay || 0) : 0;   // flat launch pay only at a full hold. A short load pays $0, including the first flight
function cargoPop(amt) {
  if (S.site === PADI && Math.abs(camX - PX) < 3 && !document.hidden && cg3.ship) { const sp = toScreen(cg3.ship.position.x, cg3.ship.position.y + 6, cg3.ship.position.z); pop('+' + fmt(amt), sp.x, sp.y, 'bonus big'); bumpMoney(); }
  else smallPop(amt);
}

// ---- gray-box placeholders (named exactly like the art will be)
const cgMat = new THREE.MeshStandardMaterial({ color: 0x9a9ea6, roughness: .8, metalness: .1 });
const fbMat = new THREE.MeshStandardMaterial({ color: 0x6c7f95, roughness: .7, metalness: .15 });   // FB-05 placeholder: blue-gray so it reads against the gray props
const cgDark = new THREE.MeshStandardMaterial({ color: 0x3a3d44, roughness: .9 });
const boxMat = new THREE.MeshStandardMaterial({ color: 0xc9d3dc, roughness: .55, metalness: .2, emissive: 0x0c4458, emissiveIntensity: .6 });
const geoAt = (g, x, y, z) => g.translate(x, y, z);
const merged = (gs) => mergeGeometries(gs.map(g => g.index ? g.toNonIndexed() : g));
const shadowy = (m) => { m.castShadow = m.receiveShadow = true; return m; };
const cg3 = {};
function phBoxProp() {     // He-3 cargo box: origin = Base (bottom centre), Hook_Point on top
  const g = new THREE.Group(); g.name = 'CargoBox_He3';
  const b = new THREE.Object3D(); b.name = 'Base'; const h = new THREE.Object3D(); h.name = 'Hook_Point'; h.position.y = 1.5; g.add(b, h); return g;
}
function phFlatbed() {
  const g = new THREE.Group(); g.name = 'FB05'; g.userData.wheel_radius = 0.5;
  const body = shadowy(new THREE.Mesh(merged([geoAt(new THREE.BoxGeometry(7.4, .45, 2.3), 0, .75, 0), geoAt(new THREE.BoxGeometry(1.9, 1.8, 2.4), 2.65, 1.85, 0),
    geoAt(new THREE.BoxGeometry(5.3, .2, 2.6), -1.0, 1.08, 0)]), fbMat)); body.name = 'FB05_Body'; g.add(body);
  const wg = new THREE.CylinderGeometry(.5, .5, .42, 14).rotateX(Math.PI / 2), wm = new THREE.InstancedMesh(wg, cgDark, 6); wm.name = 'Wheel_All'; wm.castShadow = true; g.add(wm);
  g.userData.wheelPos = [[2.6, .5, 1.2], [2.6, .5, -1.2], [-.7, .5, 1.2], [-.7, .5, -1.2], [-2.5, .5, 1.2], [-2.5, .5, -1.2]];
  const s1 = new THREE.Object3D(); s1.name = 'Bed_Slot_01'; s1.position.set(-1.15, 1.18, 0); const s2 = new THREE.Object3D(); s2.name = 'Bed_Slot_02'; s2.position.set(-3.65, 1.18, 0); g.add(s1, s2);
  return g;
}
function phCrane(name, mastH, jib, markers) {   // root at the mast foot; Slew (yaw) at the mast top → Trolley (+X along the jib) → Hoist (−Y, hook height) → Hook
  const g = new THREE.Group(); g.name = name;
  g.add(shadowy(new THREE.Mesh(merged([geoAt(new THREE.BoxGeometry(.6, mastH, .6), 0, mastH / 2, 0), geoAt(new THREE.BoxGeometry(2, .3, 2), 0, .15, 0)]), cgMat)));
  const slew = new THREE.Object3D(); slew.name = 'Slew'; slew.position.y = mastH; g.add(slew);
  slew.add(shadowy(new THREE.Mesh(merged([geoAt(new THREE.BoxGeometry(jib + 2.5, .4, .45), (jib - 2.5) / 2, .2, 0), geoAt(new THREE.BoxGeometry(1.2, .9, .9), -2.2, -.2, 0)]), cgMat)));
  const tr = new THREE.Object3D(); tr.name = 'Trolley'; tr.position.x = jib * .5; slew.add(tr);
  const cable = new THREE.Mesh(geoAt(new THREE.BoxGeometry(.06, 1, .06), 0, -.5, 0), cgDark); cable.name = 'Cable'; tr.add(cable); tr.userData.cable = cable;
  tr.add(new THREE.Mesh(geoAt(new THREE.BoxGeometry(.6, .3, .55), 0, -.1, 0), cgDark));
  const ho = new THREE.Object3D(); ho.name = 'Hoist'; ho.position.y = -3; tr.add(ho);
  const hk = new THREE.Mesh(geoAt(new THREE.BoxGeometry(.5, .35, .5), 0, .18, 0), cgDark); hk.name = 'Hook'; ho.add(hk);
  for (const [n, p] of Object.entries(markers)) { const m = new THREE.Object3D(); m.name = n; if (p.length === 3) m.position.set(p[0], p[1], p[2]); else m.position.set(p[0], 0, p[1]); g.add(m); }
  return g;
}
function phShip() {
  const g = new THREE.Group(); g.name = 'Ship_Placeholder';
  const parts = [geoAt(new THREE.CylinderGeometry(2, 2, 7, 20), 0, 4.1, 0), geoAt(new THREE.ConeGeometry(2, 2.4, 20), 0, 8.8, 0), geoAt(new THREE.BoxGeometry(3.4, .3, 7.8), -3.9, .3, 0)];
  for (const [x, z] of [[1.7, 1.7], [-1.7, 1.7], [1.7, -1.7], [-1.7, -1.7]]) parts.push(geoAt(new THREE.BoxGeometry(.35, 1.2, .35), x, .6, z));
  g.add(shadowy(new THREE.Mesh(merged(parts), cgMat)));
  for (let i = 0; i < 10; i++) { const m = new THREE.Object3D(), w = i % 6; m.name = 'Hold_' + String(i + 1).padStart(2, '0');   // He-3 boxes (2.3 × 1.5 × 1.3) long axis along z: 2 × 3 × 2 layers
    m.position.set(w % 2 ? -4.65 : -3.2, .45 + Math.floor(i / 6) * 1.5, (Math.floor(w / 2) - 1) * 2.5); m.rotation.y = Math.PI / 2; g.add(m); }
  return g;
}
function buildCargoProps() {
  // Refinery crane + box pallet
  const rp = CPH.ref, rcm = { Pick_Point: RC_SLOTS[0], Drop_Point: [CRANE.drop[0], 1.18, CRANE.drop[1]], Drop_Point_02: [CRANE.drop2[0], 1.18, CRANE.drop2[1]], Truck_Park: [CRANE.park[0], 0, CRANE.park[1]] }; RC_SLOTS.forEach((p, i) => rcm['Pallet_Slot_0' + (i + 1)] = p);
  const rc = phCrane('Crane_Refinery', rp.mast, rp.jib, rcm);
  rc.position.set(RX + rp.crane[0], 0, rp.crane[1]); scene.add(rc);
  const pal = shadowy(new THREE.Mesh(geoAt(new THREE.BoxGeometry(5.4, .15, 3.2), 0, .075, 0), cgDark)); pal.position.set(RX + rp.crane[0] + 6.05 * CRANE.sx, 0, rp.crane[1]); pal.name = 'Pallet_PLACEHOLDER'; scene.add(pal);
  // Launch Pad group (gray slab from the station placeholders + bay + crane + ship + astronaut + fuel gauge); bounds-fit framing
  const pp = CPH.pad, pg = new THREE.Group(); pg.name = 'LaunchPad_Placeholder'; pg.position.set(PX, 0, 0); scene.add(pg);
  if (phBox[PADI]) { scene.remove(phBox[PADI]); phBox[PADI].position.set(0, .5, 0); pg.add(phBox[PADI]); }
  const bay = shadowy(new THREE.Mesh(merged([geoAt(new THREE.BoxGeometry(7.6, .25, 6.2), 0, .125, 0), geoAt(new THREE.BoxGeometry(7.6, 1.2, .25), 0, .6, -3.1),
    geoAt(new THREE.BoxGeometry(.25, 1.2, 6.2), -3.8, .6, 0)]), cgMat)); bay.name = 'Cargo_Bay'; bay.position.set(pp.bay[0], 0, pp.bay[1]); pg.add(bay);
  const pc = phCrane('Crane_Pad', pp.mast, pp.jib, { Pick_Point: [pp.unload[0] - pp.crane[0], pp.unload[1] - pp.crane[1]], Drop_Point: [pp.bay[0] - pp.crane[0], pp.bay[1] - pp.crane[1]] });
  pc.position.set(pp.crane[0], 0, pp.crane[1]); pg.add(pc);
  const ship = phShip(); ship.position.set(PX + pp.ship[0], pp.padTop, pp.ship[1]); scene.add(ship);
  // marker empties named like Art's Launch Pad GLB (verify json, 92bb381 — not wired: being redone), so its drop-in takes the same path
  const emp = (n, x, y, z) => { const m = new THREE.Object3D(); m.name = n; m.position.set(x, y, z); pg.add(m); return m; };
  emp('Receiver_Spot', pp.receive[0], 0, pp.receive[1]); emp('Receiver_Home', pp.home[0], 0, pp.home[1]);
  emp('Truck_Stop', pp.unload[0], 0, pp.unload[1]); emp('Turn_Start', pp.uturn[0], 0, CPH.lanes.out); emp('Ship_Center', pp.ship[0], pp.padTop, pp.ship[1]);
  for (let i = 0; i < 12; i++) emp('Bay_Slot_' + String(i + 1).padStart(2, '0'), -10.1 + (i % 3) * 2.6, .3, 6.65 - Math.floor(i / 3) * 1.6);   // = Art 4017f16 CB-1 grid
  const astro = new THREE.Group(); astro.name = 'Astronaut_Placeholder';
  astro.add(shadowy(new THREE.Mesh(merged([geoAt(new THREE.CapsuleGeometry(.36, 1.0, 4, 10), 0, .86, 0), geoAt(new THREE.BoxGeometry(.4, .22, .3), .22, 1.42, 0)]),
    new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: .6 })))); scene.add(astro);
  const fuelBack = new THREE.Mesh(geoAt(new THREE.BoxGeometry(.6, 6, .5), 0, 3, 0), cgDark); fuelBack.position.set(pp.fuel[0], 0, pp.fuel[1]); pg.add(fuelBack);
  const fuelFill = new THREE.Mesh(geoAt(new THREE.BoxGeometry(.45, 1, .56), 0, .5, 0), new THREE.MeshStandardMaterial({ color: 0xffb340, emissive: 0xff7a00, emissiveIntensity: .9 }));
  fuelFill.name = 'Fuel_Gauge_PLACEHOLDER'; fuelFill.position.set(pp.fuel[0], .05, pp.fuel[1]); pg.add(fuelFill);
  const frame = new THREE.Mesh(geoAt(new THREE.BoxGeometry(24, 11, 19), -6, 5.5, 4.6), new THREE.MeshBasicMaterial({ visible: false })); frame.name = 'PadFrame'; pg.add(frame);   // framing incl. the ship on the pad and FB-05 at the unload spot
  // flatbed + boxes
  const fb = phFlatbed(); scene.add(fb);
  const boxes = new THREE.InstancedMesh(new THREE.BoxGeometry(2.3, 1.5, 1.3).translate(0, .75, 0), boxMat, BOXN); boxes.name = 'CargoBoxes'; boxes.castShadow = true; boxes.count = 0; scene.add(boxes);
  Object.assign(cg3, { rc, pc, pg, ship, astro, fuelFill, fb, pal, boxParts: [{ im: boxes, L: null }], bay });
  padFromMarkers(pg); cgBind(); stationObjs[PADI] = pg; fitSite(PADI); padRoadCheck();
}
// Launch Pad markers → layout + flatbed route (the placeholder's empties now; Art's pad GLB later, same names). World x is PX-relative, z is world.
const PAD_ALIAS = { stop: ['Truck_Stop', 'Truck_Park'], turn: ['Turn_Start'], ship: ['Ship_Center'], recv: ['Receiver_Spot', 'Receive_Point'], home: ['Receiver_Home', 'Astro_Home'],
  bay: (i) => ['Bay_Slot_' + String(i).padStart(2, '0')] };
function padFromMarkers(root) {
  root.updateMatrixWorld(true); const wp = (names) => { const o = findA(root, names); return o ? o.getWorldPosition(new THREE.Vector3()) : null; }, pp = CPH.pad, got = [];
  const st = wp(PAD_ALIAS.stop); if (st) { pp.unload = [st.x - PX, st.z]; got.push('Truck_Stop'); }
  const tu = wp(PAD_ALIAS.turn); if (tu) { pp.uturn = [tu.x - PX, pp.uturn[1]]; got.push('Turn_Start'); }
  const sc = wp(PAD_ALIAS.ship); if (sc) { pp.ship = [sc.x - PX, sc.z]; got.push('Ship_Center'); }
  const sl = []; for (let i = 1; i <= 12; i++) { const p = wp(PAD_ALIAS.bay(i)); if (p) sl.push(p); }
  cg3.baySlots = sl.length === 12 ? sl : null; if (cg3.baySlots) got.push('Bay_Slot_01..12');
  buildCargoRoute(); (window.__ps3d = window.__ps3d || {}).padMarkers = got; return got;
}
// Jacob rule: nothing of the pad stands in the road band (+ 1 m). Every ground-level mesh of the pad group, the ship and the pad slab (station PADI) is checked;
// the crane's slewing jib / trolley / hook are overhead (they must swing over FB-05) and are skipped. Result in __ps3d.padRoad; violations are console errors.
// Director 10/25 (crane base at pad-local 3.5, 0, 8.32; AA1 b21ef9de): ONLY the pad crane PC-1 (meshes under the node named 'Crane') is exempt from the 1 m buffer,
// and only by its measured footing overlap (footing z max 9.82 = 0.62 m into the buffer; + 1 cm). It is tested on its low vertices (y ≤ 2.5, skinned rest pose), not its
// bounding box (the one skinned mesh spans the overhead jib). The road band itself (z 10.2–24.8) stays closed to it; everything else keeps the full 1 m buffer.
const PAD_ROAD_EXC = { node: 'Crane', overlap: 0.62, tol: 0.01 };
function padRoadCheck() {
  const B = CPH.padRoad, z0 = B.z0 - B.clear, z1 = B.z1 + B.clear, bb = new THREE.Box3(), hits = [], roots = [cg3.pg, cg3.padArt ? null : cg3.ship, phBox[PADI]].filter(Boolean);
  const skip = (n) => { for (let q = n; q; q = q.parent) if (q.name === 'Slew' || q.name === 'Road_UTurn' || !q.visible) return true; return false; };   // overhead jib / the road's own U-turn / hidden tiers
  const exc = (n) => { for (let q = n; q; q = q.parent) if (q.name === PAD_ROAD_EXC.node) return true; return false; }, ze0 = z0 + PAD_ROAD_EXC.overlap + PAD_ROAD_EXC.tol, lv = new THREE.Vector3();
  const lowBox = (n) => { const pa = n.geometry.attributes.position; bb.makeEmpty(); for (let i = 0; i < pa.count; i++) { lv.fromBufferAttribute(pa, i); if (n.isSkinnedMesh) n.applyBoneTransform(i, lv); lv.applyMatrix4(n.matrixWorld); if (lv.y <= 2.5) bb.expandByPoint(lv); } return bb; };
  for (const r of roots) { r.updateMatrixWorld(true); r.traverse(n => { if (!n.isMesh || n.material.visible === false || skip(n)) return;
    if (cg3.padArt && exc(n)) { lowBox(n); if (!bb.isEmpty() && bb.max.z > ze0 && bb.min.z < z1) hits.push({ name: PAD_ROAD_EXC.node + '/' + (n.name || '?'), z: [+bb.min.z.toFixed(2), +bb.max.z.toFixed(2)], x: [+bb.min.x.toFixed(1), +bb.max.x.toFixed(1)], exc: true }); return; }
    bb.setFromObject(n); if (bb.min.y > 2.5) return; if (bb.max.z > z0 && bb.min.z < z1) hits.push({ name: n.name || (n.parent && n.parent.name) || '?', z: [+bb.min.z.toFixed(2), +bb.max.z.toFixed(2)], x: [+bb.min.x.toFixed(1), +bb.max.x.toFixed(1)] }); }); }
  let zMax = -Infinity, craneZ = null; for (const r of roots) r.traverse(n => { if (!n.isMesh || n.material.visible === false || skip(n)) return;
    if (cg3.padArt && exc(n)) { lowBox(n); if (!bb.isEmpty()) { zMax = Math.max(zMax, bb.max.z); craneZ = Math.max(craneZ ?? -Infinity, bb.max.z); } return; }
    bb.setFromObject(n); if (bb.min.y <= 2.5) zMax = Math.max(zMax, bb.max.z); });
  const res = { ok: !hits.length, hits, padZMax: +zMax.toFixed(2), band: [B.z0, B.z1], clear: B.clear, craneFootZMax: craneZ == null ? null : +craneZ.toFixed(2), craneAllowZ: +ze0.toFixed(2) };
  window.__ps3d.padRoad = res; if (hits.length) console.error('Launch Pad intrudes on the flatbed road band', JSON.stringify(hits)); return res;
}
// 10/24 order: the Cargo Space Dock (x 480) now stands between the Refinery and the pad, on the flatbed road. Its GLB was laid for the old order, so its
// ground-level meshes in the road band (+ 1 m) are reported in __ps3d.dockRoad (warning: Art re-lays the Dock truck stop / apron in a separate change).
const _dv = new THREE.Vector3();
function dockRoadCheck(o) {
  const B = CPH.padRoad, z0 = B.z0 - B.clear, z1 = B.z1 + B.clear, bb = new THREE.Box3(), hits = [];
  const hid = (n) => { for (let q = n; q; q = q.parent) if (!q.visible) return true; return false; };
  o.updateMatrixWorld(true); o.traverse(n => { if (!n.isMesh || n.material.visible === false || hid(n)) return; bb.setFromObject(n); if (bb.min.y > 2.5) return;
    if (!(bb.max.z > z0 && bb.min.z < z1)) return;
    // Dock v4: the merged Base_* meshes span hall → runway cantilever, so the box test alone over-reports; count the vertices that are low (y ≤ 2.5) AND in the band
    const pa = n.geometry.attributes.position; let lo = 0; for (let i = 0; i < pa.count; i++) { _dv.fromBufferAttribute(pa, i).applyMatrix4(n.matrixWorld); if (_dv.y <= 2.5 && _dv.z > z0 && _dv.z < z1) lo++; }
    if (lo) hits.push({ name: ((n.parent && n.parent.name) || '?') + '/' + n.name, z: [+bb.min.z.toFixed(2), +bb.max.z.toFixed(2)], x: [+bb.min.x.toFixed(1), +bb.max.x.toFixed(1)], lowVerts: lo }); });
  const res = { ok: !hits.length, hits, band: [B.z0, B.z1], clear: B.clear, x: DOCKI * GAP };
  window.__ps3d.dockRoad = res; if (hits.length) console.warn('Cargo Space Dock (x 480) stands in the flatbed road band', JSON.stringify(hits)); return res;
}
// read every joint / marker through the alias table (the placeholders above are named like the art, so this is the same path a GLB takes)
const BOXP = { hookY: 1.5 };
function holdExtend(holds, yaws, maxN) {   // bind-time only. Art markers stay as raised; further slots copy the lowest deck and sit one pitch above the highest
  if (!holds.length || holds.length >= maxN) return;
  let yMin = Infinity, yMax = -Infinity;
  for (const h of holds) { if (h.y < yMin) yMin = h.y; if (h.y > yMax) yMax = h.y; }
  const foot = []; for (let i = 0; i < holds.length; i++) if (holds[i].y <= yMin + 0.35) foot.push(i);
  if (!foot.length) foot.push(0);
  const dy = yMax - yMin > 0.4 ? (yMax - yMin) : 1.5;
  for (let layer = 1; holds.length < maxN; layer++) {
    for (const src of foot) { if (holds.length >= maxN) break; const p = holds[src].clone(); p.y = yMax + layer * dy; holds.push(p); yaws.push(yaws[src] || 0); }
  }
}

// Lv10+ cargo: drive the visible r2t2 pad crane (attached beside the tower at
// (3.5, 0, 8.32); same crane at Lv20 mount and stacked). Live PC-1 is hidden
// by applyLegacyHide and is too short (sheave 22.966). The r2t2 mast was
// raised 9.948 m (sheave 32.914, hmax 31.564) so the same cranePose solve
// reaches a ship seated on the Mount (y 9.6). Heights are bound to the seated
// ship Y (mount, or booster Ship_Seat when stacked) — never Y 0. Lv1-9 keeps
// the live PC-1 bind in cgBind and never enters this path.
function mzTowerCrane() {
  return (typeof padTowerWanted === 'function' && padTowerWanted() && MZ && MZ.T && MZ.T.ready && MZ.T.nodes && MZ.T.nodes.Crane) ? MZ.T.nodes.Crane : null;
}
function mzCargoSeatY() {
  if (typeof mzStackOn === 'function' && mzStackOn()) return mzShipSeatY();
  return mzShipMountY();
}
function mzBindPcTo(root) {
  const A = CARGO_ALIAS;
  root.updateMatrixWorld(true);
  const sl = findA(root, A.slew), tr = findA(root, A.trolley), ho = findA(root, A.hoist), hk = findA(root, A.hook);
  if (!sl || !tr || !ho || !hk) return null;
  const wp = (o) => o ? o.getWorldPosition(new THREE.Vector3()) : null, base = root.getWorldPosition(new THREE.Vector3());
  let u = null; root.traverse(n => { if (!u && n.userData && n.userData.sheave_y > 0) u = n.userData; });
  const glb = u ? { sheave: u.sheave_y, drop: u.hook_drop_m, rest: u.hook_rest_local_y, rmin: u.trolley_min_m, rmax: u.trolley_max_m, hmin: u.hoist_min_m || .6, hmax: u.hoist_max_m || 8.3 } : null;
  if (glb) for (const o of [sl, tr, ho, hk]) if (o) o.userData.q0 = o.userData.q0 || o.quaternion.clone();
  const C = { root, sl, tr, ho, hk, cable: tr && tr.userData.cable, base, top: wp(sl).y, jib: glb ? glb.rmax : CPH.pad.jib, rmin: glb ? glb.rmin : 1.2, glb, slots: null, pick: null, drop: null };
  if (cg3.padArt) {
    const w = (n) => { const o = cg3.pg.getObjectByName(n); return o ? o.getWorldPosition(new THREE.Vector3()) : null; };
    C.pick = w('Pick_Point'); C.drop = w('Drop_Point');
  }
  C.hiUnload = CPH.pad.hiUnload; C.hiHold = CPH.pad.hiHold;
  return C;
}
function mzRefreshHiHold(C) {
  if (!C || !cg3.ship || typeof RDT === 'undefined' || !RDT.tray || !RDT.seat) return;
  cg3.ship.updateMatrixWorld(true);
  C.hiHold = RDT.seat.clone().applyMatrix4(cg3.ship.matrixWorld).y + BOXP.hookY;
}
function mzBindHoseEnds(on) {
  // Bind LOX/CH4 hookup ends to seated ship Y. Approved art hides the pad hoses
  // at the tower (HIDE_PAD_NODES); keep them hidden and still move the ends.
  if (!cg3 || !cg3.padArt) return;
  const hookup = cg3.padArt.getObjectByName('Fuel_Hookup');
  const hoses = ['Hose_LOX', 'Hose_LCH4'].map((n) => cg3.padArt.getObjectByName(n)).filter(Boolean);
  const seatY = on ? mzCargoSeatY() : 0;
  const bump = (arr, y0) => { if (Array.isArray(arr) && arr.length > 1) arr[1] = y0 + seatY; };
  if (hookup) {
    if (hookup.userData._mzY0 == null) {
      hookup.userData._mzY0 = hookup.position.y;
      hookup.userData._mzEx0 = {
        LOX: hookup.userData.LOX && hookup.userData.LOX.slice(),
        LCH4: hookup.userData.LCH4 && hookup.userData.LCH4.slice(),
        LOX_QD_parked: hookup.userData.LOX_QD_parked && hookup.userData.LOX_QD_parked.slice(),
        LCH4_QD_parked: hookup.userData.LCH4_QD_parked && hookup.userData.LCH4_QD_parked.slice(),
      };
    }
    hookup.position.y = hookup.userData._mzY0 + seatY;
    const ex0 = hookup.userData._mzEx0 || {};
    if (hookup.userData.LOX && ex0.LOX) bump(hookup.userData.LOX, ex0.LOX[1]);
    if (hookup.userData.LCH4 && ex0.LCH4) bump(hookup.userData.LCH4, ex0.LCH4[1]);
    // parked stand QDs stay on the apron (y 1.62); only the ship-side hookup follows the hull
  }
  for (const h of hoses) {
    if (h.userData._mzY0 == null) h.userData._mzY0 = h.position.y;
    h.userData.mzHoseEndY = (hookup ? hookup.position.y : 4.45 + seatY);
  }
}
function mzSyncPadCargo() {
  if (!cg3 || !cg3.padArt) return;
  const crane = mzTowerCrane();
  if (crane) {
    if (!cg3.PC || cg3.PC.root !== crane) {
      const C = mzBindPcTo(crane);
      if (C) { cg3.PC = C; cg3._mzPcOn = true; }
    }
    mzRefreshHiHold(cg3.PC);
    mzBindHoseEnds(true);
  } else if (cg3._mzPcOn) {
    // Restore the live PC-1 only after a tower bind. Lv1-9 never enters this path
    // (no rebind, no hose writes) so crate positions stay identical to 759e1c3/c5ebfee.
    if (cg3.pc) {
      const C = mzBindPcTo(cg3.pc);
      if (C) {
        if (typeof RDT !== 'undefined' && RDT.tray && RDT.seat && cg3.ship) {
          const hy = RDT.seat.clone().applyMatrix4(cg3.ship.matrixWorld).y + BOXP.hookY;
          if (C.hiHold > hy) C.hiHold = hy;
        }
        cg3.PC = C;
      }
    }
    mzBindHoseEnds(false);
    cg3._mzPcOn = false;
  }
}

function cgBind() {
  const A = CARGO_ALIAS, bp = cg3.boxRoot || phBoxProp(), hp = findA(bp, A.boxHook), bb = findA(bp, A.boxBase); BOXP.hookY = hp && bb ? hp.position.y - bb.position.y : 1.5;
  const crane = (root, mast, jib) => { root.updateMatrixWorld(true); const sl = findA(root, A.slew), tr = findA(root, A.trolley), ho = findA(root, A.hoist), hk = findA(root, A.hook), pk = findA(root, A.pick), dp = findA(root, A.drop);
    const wp = (o) => o ? o.getWorldPosition(new THREE.Vector3()) : null, base = root.getWorldPosition(new THREE.Vector3());
    let u = null; root.traverse(n => { if (!u && n.userData && n.userData.sheave_y > 0) u = n.userData; });
    const glb = u ? { sheave: u.sheave_y, drop: u.hook_drop_m, rest: u.hook_rest_local_y, rmin: u.trolley_min_m, rmax: u.trolley_max_m, hmin: u.hoist_min_m || .6, hmax: u.hoist_max_m || 8.3 } : null;
    const slots = []; for (let i = 1; i <= 8; i++) { const o = findA(root, A.palletSlot(i)); if (o) slots.push(wp(o)); }
    if (glb) for (const o of [sl, tr, ho, hk]) if (o) o.userData.q0 = o.userData.q0 || o.quaternion.clone();
    return { root, sl, tr, ho, hk, cable: tr && tr.userData.cable, base, top: wp(sl).y, jib: glb ? glb.rmax : jib, rmin: glb ? glb.rmin : (root === cg3.rc ? CPH.ref.rmin : 1.2), glb, slots: slots.length === 8 ? slots : null, pick: wp(pk), drop: wp(dp) }; };
  cg3.RC = crane(cg3.rc, CPH.ref.mast, CPH.ref.jib); cg3.PC = crane(cg3.pc, CPH.pad.mast, CPH.pad.jib);
  if (cg3.padArt) { const w = (n) => { const o = cg3.pg.getObjectByName(n); return o ? o.getWorldPosition(new THREE.Vector3()) : null; };   // PC-1's targets are pad markers
    cg3.PC.pick = w('Pick_Point'); cg3.PC.drop = w('Drop_Point'); cg3.PC.hiUnload = CPH.pad.hiUnload; cg3.PC.hiHold = CPH.pad.hiHold;
    if (RDT.tray && RDT.seat) { const hy = RDT.seat.clone().applyMatrix4(cg3.ship.matrixWorld).y + BOXP.hookY; if (cg3.PC.hiHold > hy) cg3.PC.hiHold = hy; } }   // mid-door: GLB hold_high (hook 19.83) clips the parked panel (y 19.14); swing in at tray height instead
  const fb = cg3.fb, s1 = findA(fb, A.bedSlot1), s2 = findA(fb, A.bedSlot2);
  fb.position.set(0, 0, 0); fb.rotation.set(0, 0, 0); fb.updateMatrixWorld(true); const loc = (o) => o.getWorldPosition(new THREE.Vector3());   // slots in the flatbed root's space
  cg3.slots = [s1 ? loc(s1) : new THREE.Vector3(0, 1.2, 0), s2 ? loc(s2) : (s1 ? loc(s1).add(new THREE.Vector3(...A.bedSlot2Offset)) : new THREE.Vector3(-1.7, 1.2, 0))];
  const fr = findA(fb, A.flatbed) || fb; cg3.wheelR = fr.userData[A.wheelRadius] || fb.userData[A.wheelRadius] || 0.5; cg3.wheels = null; cg3.wheelNodes = null;
  fb.traverse(o => { if (o.isInstancedMesh && A.wheel.test(o.name)) cg3.wheels = o; });
  const wn = A.wheelNames.map(n => fb.getObjectByName(n)).filter(Boolean); if (wn.length) cg3.wheelNodes = wn.map(b => ({ b, q0: b.quaternion.clone() }));   // FB-05: spin about local +X
  cg3.holds = []; cg3.holdYaw = []; for (let i = 1; i <= CG.holdCap; i++) { const h = findA(cg3.ship, A.hold(i)); cg3.holds.push(h ? h.position.clone() : new THREE.Vector3(-3.5, .45, 0)); cg3.holdYaw.push(h ? h.rotation.y : 0); }
  if (RDT.tray && RDT.seat && cg3.holds.length) {   // animation only: slot Y for the mid-door ride. Does not start/stop lifts, money, or crate counts.
    let lo = Infinity, hi = -Infinity;
    for (const h of cg3.holds) { if (h.y < lo) lo = h.y; if (h.y > hi) hi = h.y; }
    const dy = RDT.seat.y - lo;
    if (dy > 1) {
      // Mid-door pad: art Hold_01..10 still sit on the old low decks (12.75 / 14.7).
      // Raise them so the post-slide ride does not drop 4 m, but park the first storage
      // deck one pitch ABOVE the tray / Crate_Drop_Hold_Mid conveyor floor. That floor is
      // a waypoint; leaving crates on it left them stuck in the door-shaft lift with no
      // upward travel (the "lift" phase was a same-height slide).
      const pitch = hi - lo > 0.4 ? hi - lo : 1.5;
      for (const h of cg3.holds) h.y += dy + pitch;
    }
  }
  holdExtend(cg3.holds, cg3.holdYaw, shipHoldMax());   // slots past the art markers: same deck footprint, stacked above the raised Hold_NN
  cg3.pg.updateMatrixWorld(true); const rv = findA(cg3.pg, A.receive), hm = findA(cg3.pg, PAD_ALIAS.home);
  cg3.receive = rv.getWorldPosition(new THREE.Vector3()); cg3.home = hm.getWorldPosition(new THREE.Vector3());
}
// ---- per-frame poses (pure functions of S.cg and now)
const _Y = new THREE.Vector3(0, 1, 0), _cq2 = new THREE.Quaternion(), _cq = new THREE.Quaternion(), _cs = new THREE.Vector3(1, 1, 1), _cp = new THREE.Vector3(), _cm = new THREE.Matrix4(), _cv = new THREE.Vector3();
const FBS = { x: 0, z: 0, yaw: 0, v: 0, ph: 'load', wa: 0, wx: null, wz: 0 };
const lerp = (a, b, k) => a + (b - a) * k;
const lerpA = (a, b, k) => { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * k; };
function polar(C, p) { const dx = p.x - C.base.x, dz = p.z - C.base.z; return { a: Math.atan2(-dz, dx), r: clamp(Math.hypot(dx, dz), C.rmin || 1.2, C.jib) }; }
// crane cycle u 0..1: reach the pick (0–.15), lower (.15–.3), lift (.3–.45), slew + trolley to the drop (.45–.7), lower (.7–.85), let go, raise and go home (.85–1)
function cranePose(C, u, P, D, rest, hi = CPH.hookHi, hi0 = hi) {   // hi = carry hook height of this job, hi0 = rest hook height (PC-1: 4.4 rest/truck→bay, 15.7 bay→hold)
  let a, r, y, carry = false, k;
  const seg = (u0, u1) => fss((u - u0) / (u1 - u0));
  if (u < 0 || u >= 1 || !P) { a = rest.a; r = rest.r; y = hi0; }
  else { const p = polar(C, P), d = polar(C, D), py = P.y + BOXP.hookY, dy = D.y + BOXP.hookY;
    if (u < .15) { k = seg(0, .15); a = lerpA(rest.a, p.a, k); r = lerp(rest.r, p.r, k); y = lerp(hi0, hi, k); }
    else if (u < .3) { a = p.a; r = p.r; y = lerp(hi, py, seg(.15, .3)); }
    else if (u < .45) { a = p.a; r = p.r; y = lerp(py, hi, seg(.3, .45)); carry = true; }
    else if (u < .7) { k = seg(.45, .7); a = lerpA(p.a, d.a, k); r = lerp(p.r, d.r, k); y = hi; carry = true; }
    else if (u < .85) { a = d.a; r = d.r; y = lerp(hi, dy, seg(.7, .85)); carry = true; }
    else { k = seg(.85, 1); a = lerpA(d.a, rest.a, k); r = lerp(d.r, rest.r, k); y = lerp(dy, hi0, Math.min(1, k * 2)); } }
  if (C.glb) { const g = C.glb, L = clamp(g.sheave - y - g.drop, g.hmin, g.hmax);   // Art RC-1 solve (README): Slew θ, Trolley r, Hoist scale L, Hook y = rest + 1 − L, hook rotator keeps box yaw 0
    C.sl.quaternion.copy(C.sl.userData.q0).multiply(_cq2.setFromAxisAngle(_Y, a)); C.tr.position.x = r; C.ho.scale.y = L; C.hk.position.y = g.rest + 1 - L;
    C.hk.quaternion.copy(C.hk.userData.q0).multiply(_cq2.setFromAxisAngle(_Y, -a)); y = g.sheave - L - g.drop; }
  else { C.sl.rotation.y = a; C.tr.position.x = r; const drop = C.top - y; C.ho.position.y = -drop; if (C.cable) C.cable.scale.y = Math.max(.01, drop); }
  C.hookW = C.hookW || new THREE.Vector3(); C.hookW.set(C.base.x + r * Math.cos(a), y, C.base.z - r * Math.sin(a)); C.u = u;
  return carry;
}
let nBox = 0;
const _cm2 = new THREE.Matrix4();
function boxAtM(M) { if (nBox >= BOXN) return; for (const b of cg3.boxParts) b.im.setMatrixAt(nBox, b.L ? _cm2.multiplyMatrices(M, b.L) : M); nBox++; }   // ca-cratefix: a crate at a full world matrix (bridge bones)
function boxAt(p, yaw = 0) { if (nBox >= BOXN) return; _cq.setFromAxisAngle(_Y, yaw); _cm.compose(p, _cq, _cs);   // every part of the box (Art: SHM_Paint + SHM_GlowCyan) shares the instance index
  for (const b of cg3.boxParts) b.im.setMatrixAt(nBox, b.L ? _cm2.multiplyMatrices(_cm, b.L) : _cm); nBox++; }
const carryYaw = (u, y0, y1) => u < .45 ? y0 : u < .7 ? lerpA(y0, y1, fss((u - .45) / .25)) : y1;
const stackPos = (i, o = new THREE.Vector3()) => cg3.RC.slots ? o.copy(cg3.RC.slots[Math.min(i, 7)]) : o.set(cg3.RC.base.x + RC_SLOTS[i & 7][0], RC_SLOTS[i & 7][1], cg3.RC.base.z + RC_SLOTS[i & 7][2]);   // fill 01→08, pick 08→01
const bayPos = (i, o = new THREE.Vector3()) => { if (cg3.baySlots) return o.copy(cg3.baySlots[i % 12]).setY(cg3.baySlots[i % 12].y + Math.floor(i / 12) * 1.5); const b = cg3.PC.drop, w = i % 6; return o.set(b.x + (w % 2 ? 1.25 : -1.25), .25 + Math.floor(i / 6) * 1.5, b.z + (Math.floor(w / 2) - 1) * 1.45); };   // 2 × 3 × 2 = bayCap 12
function slotW(i, o = new THREE.Vector3()) { return o.copy(cg3.slots[i]).applyMatrix4(cg3.fb.matrixWorld); }
// gc-fix78 (#7): walkers go around crate footprints (bay racks, conveyor pallet, dock slots, hold, a crate on a hook
// at walker height). The rack grid is an obstacle even when the bay is empty — the posts are still there.
// Inflated AABBs + a small Dijkstra over box corners; a clear segment is kept so the walk stays natural.
// Cheap: only nearby crates, only when a segment hits.
const WALK = { r: 0.42, n: 0, pool: [], st: {} };
const _wC = Array.from({ length: 8 }, () => new THREE.Vector3()), _wP = new THREE.Vector3(), _wQ = new THREE.Vector3();
function walkIm() {                // largest crate part (SHM_Paint over the glow piece)
  const parts = cg3.boxParts; if (!parts || !parts.length) return null;
  let best = null, vol = -1;
  for (const p of parts) { if (!p.im || !p.im.geometry) continue; const g = p.im.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox, v = (b.max.x - b.min.x) * (b.max.y - b.min.y) * (b.max.z - b.min.z); if (v > vol) { vol = v; best = p.im; } }
  return best; }
function walkCollect() {           // world AABBs: static racks, plus posed crates that are not already inside a rack
  WALK.n = 0; let racks = []; try { racks = wkStaticBoxes(); } catch (e) { racks = []; }
  const covered = (x, z) => racks.some(b => x > b.rx0 && x < b.rx1 && z > b.rz0 && z < b.rz1);
  const im = walkIm();
  if (im && im.count) { const g = im.geometry; if (!g.boundingBox) g.computeBoundingBox(); const lb = g.boundingBox, r = WALK.r;
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k2 = 0; k2 < 2; k2++) _wC[i * 4 + j * 2 + k2].set(i ? lb.max.x : lb.min.x, j ? lb.max.y : lb.min.y, k2 ? lb.max.z : lb.min.z);
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, _cm);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let c = 0; c < 8; c++) { _wP.copy(_wC[c]).applyMatrix4(_cm); x0 = Math.min(x0, _wP.x); x1 = Math.max(x1, _wP.x); y0 = Math.min(y0, _wP.y); y1 = Math.max(y1, _wP.y); z0 = Math.min(z0, _wP.z); z1 = Math.max(z1, _wP.z); }
      if (covered((x0 + x1) / 2, (z0 + z1) / 2)) continue;
      const b = WALK.pool[WALK.n] || (WALK.pool[WALK.n] = {});
      b.rx0 = x0; b.rx1 = x1; b.rz0 = z0; b.rz1 = z1; b.y0 = y0; b.y1 = y1; b.k = 'crate';
      b.x0 = x0 - r; b.x1 = x1 + r; b.z0 = z0 - r; b.z1 = z1 + r; WALK.n++; } }
  for (const b of racks) { const o = WALK.pool[WALK.n] || (WALK.pool[WALK.n] = {}); Object.assign(o, b); WALK.n++; } }
function wkFoot() {          // crate AABB in the crate's own space (origin = Base). Art HE-3 is about 2.4 × 1.5 × 1.32; measured once the mesh loads.
  if (WK.foot) return WK.foot;
  const parts = cg3.boxParts; let best = null, vol = -1;
  if (parts) for (const p of parts) { if (!p.im || !p.im.geometry || !p.L) continue; const g = p.im.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const lb = g.boundingBox, v = (lb.max.x - lb.min.x) * (lb.max.y - lb.min.y) * (lb.max.z - lb.min.z); if (v > vol) { vol = v; best = p; } }
  if (!best) return { x0: -1.2, x1: 1.2, y0: 0, y1: 1.5, z0: -0.66, z1: 0.66 };
  const lb = best.im.geometry.boundingBox, L = best.L, c = new THREE.Vector3();
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
    c.set(i ? lb.max.x : lb.min.x, j ? lb.max.y : lb.min.y, k ? lb.max.z : lb.min.z).applyMatrix4(L);
    x0 = Math.min(x0, c.x); x1 = Math.max(x1, c.x); y0 = Math.min(y0, c.y); y1 = Math.max(y1, c.y); z0 = Math.min(z0, c.z); z1 = Math.max(z1, c.z); }
  return (WK.foot = { x0, x1, y0, y1, z0, z1 }); }
function wkPushBox(out, x0, x1, y0, y1, z0, z1, k) { const r = WALK.r + 1.05;   // crate body + rack posts + the suit, so a foot does not meet the frame
  out.push({ rx0: x0, rx1: x1, rz0: z0, rz1: z1, y0, y1, x0: x0 - r, x1: x1 + r, z0: z0 - r, z1: z1 + r, k }); }
function wkHull(slots, k) { const f = wkFoot(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9, n = 0;
  for (const s of slots) { if (!s) continue; n++;
    x0 = Math.min(x0, s.x + f.x0); x1 = Math.max(x1, s.x + f.x1); y0 = Math.min(y0, (s.y || 0) + f.y0); y1 = Math.max(y1, (s.y || 0) + f.y1);
    z0 = Math.min(z0, s.z + f.z0); z1 = Math.max(z1, s.z + f.z1); }
  const out = []; if (n) wkPushBox(out, x0, x1, y0, y1, z0, z1, k); return out; }
function wkColumns(slots, k) { const cols = [];   // dock racks stand in two x columns; the aisle between them stays open
  for (const s of slots) { if (!s) continue; let c = null; for (const o of cols) if (Math.abs(o.x - s.x) < 2) { c = o; break; }
    if (!c) cols.push(c = { x: s.x, s: [] }); c.s.push(s); }
  const out = []; for (const c of cols) out.push(...wkHull(c.s, k)); return out; }
function wkStaticBoxes() {       // max-fill footprints: one CB-1 bay block, dock columns, refinery pallet. Live crates are added by walkCollect.
  const out = [];
  if (cg3.baySlots && cg3.baySlots.length) out.push(...wkHull(cg3.baySlots, 'bay'));
  if (typeof DK !== 'undefined' && DK.slots && DK.slots.length) out.push(...wkColumns(DK.slots, 'dock'));
  if (cg3.RC && cg3.RC.slots && cg3.RC.slots.length) out.push(...wkHull(cg3.RC.slots, 'pallet'));
  return out; }
function wkRoute(pts) {          // waypoint detour around the static racks. A clear polyline is returned unchanged.
  if (!pts || pts.length < 2) return pts;
  let boxes; try { boxes = wkStaticBoxes(); } catch (e) { return pts; }
  if (!boxes.length) return pts;
  const path = [walkSnap(pts[0][0], pts[0][1], boxes)];
  for (let i = 1; i < pts.length; i++) { const g = walkSnap(pts[i][0], pts[i][1], boxes), seg = walkDetour(path[path.length - 1][0], path[path.length - 1][1], g[0], g[1], boxes);
    for (let k = 1; k < seg.length; k++) path.push(seg[k]); }
  return path; }
function crewBodyOf(obj) {
  if (!obj || !obj.getObjectByName) return obj;
  const k = obj.name && obj.name.split('_')[1];
  if (k) { const r = obj.getObjectByName('C' + k + '_Root'); if (r) return r; }
  return obj.getObjectByName('C2_Root') || obj.getObjectByName('C1_Root') || obj.getObjectByName('C3_Root') || obj.getObjectByName('C4_Root') || obj;
}
function crewNudge(id, obj) {   // move obj so its body root misses the racks. The caller resets obj to the path each frame.
  if (!obj || !WALK.n) return false;
  const body = crewBodyOf(obj); obj.updateWorldMatrix(true, true); body.getWorldPosition(_wP);
  if (_wP.y > 2.8) return false;
  const ax = _wP.x, ay = _wP.y, az = _wP.z, st = walkSteer(id, ax, az, ay), dx = st.x - ax, dz = st.z - az;
  if (dx * dx + dz * dz < 1e-8) return false;
  const par = obj.parent;
  if (!par) { obj.position.x += dx; obj.position.z += dz; return true; }
  const base = obj.getWorldPosition(_wQ); _wP.set(base.x + dx, base.y, base.z + dz); par.worldToLocal(_wP);
  obj.position.x = _wP.x; obj.position.z = _wP.z; return true;
}
function crewNav(id, crew) {    // boarding clip drives C*_Root; undo last shift, then move Crew_N so the body goes around the racks
  if (!crew) return; const nav = crew.userData._nav;
  if (nav) { crew.position.x -= nav[0]; crew.position.z -= nav[1]; crew.userData._nav = null; }
  const body = crewBodyOf(crew); if (!body || !WALK.n) return;
  crew.updateWorldMatrix(true, true); body.getWorldPosition(_wP);
  if (_wP.y > 2.8) return;
  const ax = _wP.x, ay = _wP.y, az = _wP.z, st = walkSteer(id, ax, az, ay), dx = st.x - ax, dz = st.z - az;
  if (dx * dx + dz * dz < 1e-8) return;
  const par = crew.parent; if (!par) { crew.position.x += dx; crew.position.z += dz; crew.userData._nav = [dx, dz]; return; }
  const base = crew.getWorldPosition(_wQ); _wP.set(base.x + dx, base.y, base.z + dz); par.worldToLocal(_wP);
  const ndx = _wP.x - crew.position.x, ndz = _wP.z - crew.position.z;
  crew.position.x = _wP.x; crew.position.z = _wP.z; crew.userData._nav = [ndx, ndz];
}
function routeLocalWalk(obj, leg) {   // replace a straight ship-local lerp with the rack detour, same u
  if (!obj || !leg) return;
  const par = obj.parent;
  _wP.set(leg.ax, 0, leg.az); _wQ.set(leg.bx, 0, leg.bz);
  if (par) { par.localToWorld(_wP); par.localToWorld(_wQ); }
  const y = _wP.y, path = wkRoute([[_wP.x, _wP.z], [_wQ.x, _wQ.z]]), poly = wkPoly(path);
  const u = leg.u < 0 ? 0 : leg.u > 1 ? 1 : leg.u, q = wkAt(poly, u * poly.L);
  _wP.set(q[0], y, q[1]); if (par) par.worldToLocal(_wP);
  obj.position.x = _wP.x; obj.position.z = _wP.z; if (!par) obj.position.y = 0;
}
function routeAccessPeople(people) {
  if (!people) return;
  for (const p of people) {
    if (!p || !p.obj || !p._navLeg) continue;
    if (p.mode !== 'walk' && p.mode !== 'wait') continue;
    routeLocalWalk(p.obj, p._navLeg);
    crewNudge('acc-' + (p.key || ''), p.obj);
  }
}
function walkNear(y, x, z, extra) { const out = [], y0 = y - 0.3, y1 = y + 1.9, e = extra == null ? 18 : extra;
  for (let i = 0; i < WALK.n; i++) { const b = WALK.pool[i]; if (b.y1 < y0 || b.y0 > y1) continue;
    if (x != null && (b.x1 < x - e || b.x0 > x + e || b.z1 < z - e || b.z0 > z + e)) continue; out.push(b); } return out; }
function walkInside(x, z, b) { return x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1; }
function walkSegHit(ax, az, bx, bz, b) { let t0 = 0, t1 = 1, dx = bx - ax, dz = bz - az;
  const clip = (p, q) => { if (Math.abs(p) < 1e-12) return q >= 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
  return clip(-dx, ax - b.x0) && clip(dx, b.x1 - ax) && clip(-dz, az - b.z0) && clip(dz, b.z1 - az) && t1 > t0 + 1e-5; }
function walkClear(ax, az, bx, bz, boxes) { if (Math.hypot(bx - ax, bz - az) < 1e-8) return !boxes.some(b => walkInside((ax + bx) / 2, (az + bz) / 2, b));
  for (const b of boxes) if (walkSegHit(ax, az, bx, bz, b)) return false; return true; }
function walkSnap(x, z, boxes) { let px = x, pz = z;
  for (let k = 0; k < 10; k++) { let hit = null; for (const b of boxes) if (walkInside(px, pz, b)) { hit = b; break; } if (!hit) break;
    const opts = [[hit.x0, pz, -1, 0], [hit.x1, pz, 1, 0], [px, hit.z0, 0, -1], [px, hit.z1, 0, 1]]; let best = opts[0], bd = 1e9;
    for (const o of opts) { const d = (o[0] - px) * (o[0] - px) + (o[1] - pz) * (o[1] - pz); if (d < bd) { bd = d; best = o; } }
    px = best[0] + best[2] * 0.3; pz = best[1] + best[3] * 0.3; }   // stand clear of the face, not on the boundary
  return [px, pz]; }
function walkDetour(ax, az, bx, bz, boxes) { if (walkClear(ax, az, bx, bz, boxes)) return [[ax, az], [bx, bz]];
  const nodes = [[ax, az], [bx, bz]];
  for (const b of boxes) { const e = 0.04; nodes.push([b.x0 - e, b.z0 - e], [b.x0 - e, b.z1 + e], [b.x1 + e, b.z0 - e], [b.x1 + e, b.z1 + e]); }
  const N = nodes.length, dist = new Float64Array(N), prev = new Int16Array(N), used = new Uint8Array(N);
  dist.fill(1e15); prev.fill(-1); dist[0] = 0;
  for (let it = 0; it < N; it++) { let u = -1, bd = 1e15; for (let i = 0; i < N; i++) if (!used[i] && dist[i] < bd) { bd = dist[i]; u = i; }
    if (u < 0) break; if (u === 1) break; used[u] = 1;
    for (let v = 0; v < N; v++) if (!used[v] && walkClear(nodes[u][0], nodes[u][1], nodes[v][0], nodes[v][1], boxes)) {
      const d = dist[u] + Math.hypot(nodes[v][0] - nodes[u][0], nodes[v][1] - nodes[u][1]); if (d < dist[v]) { dist[v] = d; prev[v] = u; } } }
  if (prev[1] < 0) { let best = null, bd = 1e15; for (let i = 2; i < N; i++) if (walkClear(ax, az, nodes[i][0], nodes[i][1], boxes)) { const d = Math.hypot(nodes[i][0] - bx, nodes[i][1] - bz); if (d < bd) { bd = d; best = nodes[i]; } }
    return best ? [[ax, az], best] : [[ax, az]]; }   // never fall back to a segment that crosses a stack
  const path = []; for (let v = 1; v !== 0; v = prev[v]) path.push(nodes[v]); path.reverse(); path.unshift([ax, az]); return path; }
function walkAdvance(from, path, dist) { let x = from[0], z = from[1], left = dist, yaw = null;
  for (let i = 1; i < path.length; i++) { const dx = path[i][0] - x, dz = path[i][1] - z, L = Math.hypot(dx, dz); if (L < 1e-9) continue;
    yaw = Math.atan2(-dz, dx); if (left <= L) return [x + dx / L * left, z + dz / L * left, yaw]; x = path[i][0]; z = path[i][1]; left -= L; }
  return [x, z, yaw]; }
function walkSteer(id, ix, iz, iy) { const boxes = walkNear(iy, ix, iz, 20);
  const [gx, gz] = walkSnap(ix, iz, boxes);
  let st = WALK.st[id]; if (!st) st = WALK.st[id] = { x: gx, z: gz, ix, iz, pix: ix, piz: iz };
  const step = Math.hypot(ix - st.ix, iz - st.iz); st.ix = ix; st.iz = iz;
  const [sx, sz] = walkSnap(st.x, st.z, boxes); st.x = sx; st.z = sz;
  let tx = gx, tz = gz;
  const dx = ix - st.pix, dz = iz - st.piz; st.pix = ix; st.piz = iz;
  if (boxes.some(b => walkInside(ix, iz, b))) { const L = Math.hypot(dx, dz);
    if (L > 1e-4) { const ux = dx / L, uz = dz / L;
      for (let s = 0.35; s <= 16; s += 0.35) { const qx = ix + ux * s, qz = iz + uz * s; if (!boxes.some(b => walkInside(qx, qz, b))) { tx = qx; tz = qz; break; } } } }
  if (walkClear(st.x, st.z, tx, tz, boxes) && Math.hypot(tx - gx, tz - gz) < 0.08) {
    const d = Math.hypot(gx - st.x, gz - st.z), lim = Math.max(step * 1.6, 0.12);
    if (d <= lim) { st.x = gx; st.z = gz; st.moved = d > 0.06; return st; } }
  const path = walkDetour(st.x, st.z, tx, tz, boxes);
  const [nx, nz, yaw] = walkAdvance([st.x, st.z], path, Math.max(step * 1.6, 0.08));
  st.x = nx; st.z = nz; if (yaw != null) st.yaw = yaw; st.moved = Math.hypot(nx - gx, nz - gz) > 0.06; return st; }
function walkApplyObj(id, obj, face) { if (!obj) return false; if (!WALK.n) { delete WALK.st[id]; return false; }
  obj.updateWorldMatrix(true, false); const w = obj.getWorldPosition(_wP), st = walkSteer(id, w.x, w.z, w.y);
  const par = obj.parent; if (par) { _wQ.set(st.x, w.y, st.z); par.worldToLocal(_wQ); obj.position.x = _wQ.x; obj.position.z = _wQ.z; }
  else { obj.position.x = st.x; obj.position.z = st.z; }
  if (face && st.moved && st.yaw != null) obj.rotation.y = st.yaw;
  return !!st.moved; }
function walkHits(x, z, y) { let n = 0; const y0 = y - 0.25, y1 = y + 1.85;
  for (let i = 0; i < WALK.n; i++) { const b = WALK.pool[i]; if (b.y1 < y0 || b.y0 > y1) continue; if (x > b.rx0 && x < b.rx1 && z > b.rz0 && z < b.rz1) n++; } return n; }
function walkList() { const out = [];
  const add = (id, o) => { if (!o) return; let vis = true; for (let p = o; p; p = p.parent) if (p.visible === false) vis = false;
    o.updateWorldMatrix(true, false); const w = o.getWorldPosition(_wP); out.push({ id, x: +w.x.toFixed(3), y: +w.y.toFixed(3), z: +w.z.toFixed(3), vis, hits: walkHits(w.x, w.z, w.y) }); };
  if (BRK.ok && BRK.h) add('handler', BRK.h.root); if (cg3 && cg3.astro) add('astro', cg3.rx ? cg3.rx.root : cg3.astro);
  if (BD.crew) for (let i = 0; i < BD.crew.length; i++) add('crew' + i, BD.crew[i]);
  if (WK.people.miner) add('miner', WK.people.miner.obj); if (WK.people.driver) add('driver', WK.people.driver.obj); if (WK.people.mech) add('mech', WK.people.mech.obj); return out; }
Object.assign(window.__ps3d, { walkBoxes: () => WALK.pool.slice(0, WALK.n).map(b => ({ k: b.k || 'crate', x0: +b.rx0.toFixed(3), x1: +b.rx1.toFixed(3), y0: +b.y0.toFixed(3), y1: +b.y1.toFixed(3), z0: +b.rz0.toFixed(3), z1: +b.rz1.toFixed(3) })), walkers: walkList, walkHits, brStep, walkCollect, wkRoute, walkReset: () => { WALK.st = {}; } });
const _pk = new THREE.Vector3(), _dp = new THREE.Vector3(), _hw = new THREE.Vector3();
function fbPoseAt(c, t, o) {
  const f = c.fb; o.ph = f.st;
  if (f.st === 'load' || f.st === 'unload' || f.st === 'dock') { const p = f.st === 'load' ? FB.S : f.st === 'dock' ? FB.D : FB.U; o.x = p[0]; o.z = p[1]; o.yaw = 0; o.v = 0; return o; }
  const K = f.st === 'out2' ? FB.kD2 : f.st === 'out' ? (f.dk ? FB.kD1 : FB.kOut) : FB.kBack, P = f.st === 'out2' ? FB.pD2 : f.st === 'out' ? (f.dk ? FB.pD1 : FB.pOut) : FB.pBack; kinAt(K, (t - f.t0) / 1000, _ka); pathAt(P, _ka[0], o); o.v = _ka[1]; return o;
}
// ===== Art affea57 cargo props (Director-cleared 20:51): FB-05, HELIUM-3 box, RC-1 Refinery crane, Receiver. Each swaps its gray placeholder
// on load (same alias table / markers, so the sim and poses don't change); a GLB that fails keeps its placeholder.
const CART = { ok: { fb05: false, box: false, crane: false, receiver: false, pad: false }, err: [] };
// ===== Art 4017f16 Launch Pad (Director-cleared 21:50, md5 a82251e2…): pad origin = station origin (PX = 640, 0, 0). Everything comes from its empties:
// Truck_Stop / Turn_Start (+ Road_UTurn mesh), Ship_Center, Pick_Point(_02) / Drop_Point / Pick_Point_Bay / Bay_Slot_01..12, Hold_Door + Hold_01..10 (2 decks of 5),
// Receiver_Spot / Receiver_Home, PC-1 'Crane' (Slew/Trolley/Hoist/Hook, 360° slew, joint extras), cargo_door_open/close (2.0 s). The crane_* clips are proof-only.
// ca-v1-middoor (EM 22:50): V1 mid cargo door pad (ship_parts/middoor_v1v2/v1 launch_pad_game_lv1ship_v5_nosol1_door2_noladder_middoor, md5 119efbb7…, EM_SHEET_V1_middoor 01f79c25):
//   a sliding mid-hull CARGO door (Cargo_Door static at sill 16.82; Cargo_Door_Panel out 0.19 + up 2.30; Cargo_Tray out 3.70 + down 1.612 to the sill; cargo_door_open/close 2.0 s),
//   Hold_Door now 17.0905 (the crane's hold lift sets the crate there), no ladder. Same node names as c404636f, so the door / crane / load-camera code below is unchanged.
//   This is a CARGO door only, NOT the crew door removed 10/25: the top (nose) Crew_Hatch stays the only crew door. Known (not fixed): crane vs Pad_Base (as live), panel vs hull 0.0141.
const PAD_GLB = '../qa3d-next/models/launch_pad_middoor_119efbb7.glb?v=119efbb7';
// const PAD_GLB = '../qa3d-next/models/launch_pad_door2_c404636f.glb?v=c404636f';   // gc-art2 (EM 11:27, Jacob-approved): V1 cargo door v2 (ship_parts/cargo_door launch_pad_game_lv1ship_v5_nosol1_door2, md5 c404636f…): 5fcd4d67 + slide-up slat panel
//   (Cargo_Door_Panel) + slide-out tray (Cargo_Tray) + 4 lift lugs at y 33; same markers / Cam_Target; 16 → 17 draws. Cargo_Door itself is static now (sill y 12.65).
// const PAD_GLB = '../qa3d-next/models/launch_pad_5fcd4d67.glb?v=5fcd4d67';   // AA3 final v4 pad (crane 3.5, 0, 8.32; Aft_Skirt_Seat -> thick skirt, identity). Was:
// const PAD_GLB = '../qa3d-next/models/launch_pad_1042e767.glb?v=1042e767';   // AA2 b8dc5b1 lv1ship (cockpit window CW-1 + Engine_Ring_Mount, Lv1 door changes); was plate pad db78a6f7 (hatch floor plate, from pad_hatchfloor); was 82131aba = Art 6b5c76e (Director 06:02): flush hatch 833a339b + ship tone fix (stainless shadow #3a3e44, mid-blue stripe); was 0a5806f4
//   // Art 62a5dcb (md5 816f18f3…): own copy under qa3d-next/ so /qa3d/ keeps loading a82251e2
// ===== detailed ship (AA3 8c5c7bf aft skirt + gear, AA2 b8dc5b1 cockpit window). Lv1 = 6 engines → aft_skirt_N06 (SPEC §9 engineCountForLevel(1)).
// The skirt module (ring + band + 4 folding legs, 1 skinned mesh, 1 draw) hangs off the hull's Engine_Ring_Mount, so it rides the Ship_Rig.
// The lv1ship hull still carries its merged 4 bells + 6 fixed legs, so (as in AA3's preview, SPEC §9.3) those triangles are collapsed into the
// hull and the module sits 0.9 m below the old bell exit plane (feet on the deck). Gear runs on the cargo clock: Gear_Retract from LO + 1.0 s,
// Gear_Deploy from TD − 7.0 s (art/vfx/engine_flame/aft_skirt/gear.js, inlined below; numbers read from the GLB's extras.gear).
const HOLD_GLB = '../qa3d-next/models/part_hold_lv1_middoor_trimstrip_0fe2092a.glb?v=0fe2092a';   // ca-v1-trim: AA1 hold Lv1 trimstrip (md5 0fe2092a), old low-door trims stripped for the mid cargo door (EM 23:27, dev only)
// const HOLD_GLB = '../qa3d-next/models/part_hold_lv1_18b5cc6c.glb?v=18b5cc6c';   // gc-art2: AA1 V1 hold Lv1 (ship_parts/hold/part_hold_lv1, md5 18b5cc6c…, 564 tris, 1 prim SHM_Stainless): door-trim jambs + lintel round the cargo door
const HOLD_ATTACH = [0, 12.3, 0];   // SPEC_attach_palette Attach_Hold: Ship_Placeholder-local (0, 12.3, 0), identity rotation; rides the Ship_Rig
const SKIRT_GLB = '../qa3d-next/models/aft_skirt_N06_344311ab.glb?v=344311ab';   // old path (1042e767: squash + frame under Engine_Ring_Mount)
const SKIRT_GLB_SEAT = '../qa3d-next/models/aft_skirt_N06_thick_63d0289d.glb?v=63d0289d';   // AA3 thick N06 (md5 63d0289d…): any pad with Aft_Skirt_Seat (AA3 v4 clean ship) gets this one, identity under the seat
const GEAR_T = { R_DOOR_OPEN: [1000, 1600], R_KNEE: [1600, 3400], R_SWING: [2200, 3400], R_SETTLE: [3400, 3600], R_DOOR_CLOSE: [3600, 4200],
  D_DOOR_OPEN: [-7000, -6400], D_KNEE: [-6400, -4400], D_SWING: [-6300, -5200], D_BOUNCE: [-4400, -4000], D_DOOR_CLOSE: [-4000, -3400] };
const gEase = (x) => { x = Math.min(1, Math.max(0, x)); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
const gWin = (t, [a, b]) => gEase((t - a) / (b - a));
const gSettle = (u) => (u >= 0 && u <= 1) ? Math.sin(Math.PI * u) ** 2 * Math.sin(2 * Math.PI * u) * Math.exp(-2.5 * u) / 0.2940373 : 0;
function gearState(phase, t, alt = 0, meta = { stroke_m: 0.05, bounce_rad: 0.07, stow_settle_rad: 0.025 }) {
  const T = meta.timeline_ms || GEAR_T; let door, knee, swing, bounce = 0, hip = 0;
  if (phase === 'launch') { door = gWin(t, T.R_DOOR_OPEN) - gWin(t, T.R_DOOR_CLOSE); knee = gWin(t, T.R_KNEE); swing = gWin(t, T.R_SWING);
    const [a, b] = T.R_SETTLE; hip = (meta.stow_settle_rad ?? 0.025) * gSettle((t - a) / (b - a)); }
  else { door = gWin(t, T.D_DOOR_OPEN) - gWin(t, T.D_DOOR_CLOSE); swing = 1 - gWin(t, T.D_SWING); knee = 1 - gWin(t, T.D_KNEE);
    const [a, b] = T.D_BOUNCE; bounce = -meta.bounce_rad * gSettle((t - a) / (b - a)); }
  const St = meta.stroke_m, ext = 1 - Math.min(1, Math.max(0, (St - alt) / St));
  return { door, knee, swing, bounce, settle: hip, ext };
}
function createGear(root) {
  let meta = null; root.traverse(n => { if (!meta && n.userData && n.userData.gear) meta = n.userData.gear; });
  if (!meta) return null;
  const bone = (name) => root.getObjectByName(name), V = (a) => new THREE.Vector3(...a);
  const legs = meta.legs.map(lg => ({ lg, leg: bone(`Gear_Leg_${lg.k}`), knee: bone(`Gear_Knee_${lg.k}`), foot: bone(`Gear_Foot_${lg.k}`),
    doors: lg.doors.map(d => ({ d, b: bone(`Gear_Door_${lg.k}${d.side}`) })), t: V(lg.t), dvec: V(lg.d), foot0: V(lg.F).add(V(lg.off)).sub(V(lg.K)) }));
  const up = new THREE.Vector3(0, 1, 0), DOOR = THREE.MathUtils.degToRad(meta.door_open_deg);
  const api = { meta, legs, last: null, ph: '', update(phase, t, alt) {
    const st = gearState(phase, t, alt, meta); api.last = st; api.ph = phase;
    for (const L of legs) {
      L.leg.quaternion.setFromAxisAngle(L.t, L.lg.hip_sign * (L.lg.theta * st.swing - st.settle));
      L.knee.quaternion.setFromAxisAngle(L.t, L.lg.knee_sign * (Math.PI * st.knee + st.bounce));
      L.foot.position.copy(L.foot0).addScaledVector(L.dvec, meta.stroke_m * st.ext);
      for (const D of L.doors) D.b.quaternion.setFromAxisAngle(up, D.d.sign * DOOR * st.door);
    }
    return st; } };
  return api;
}
function shipSkirtPrep(o, rig) {      // sync, at pad load (rig at rest): find the old bells, collapse old bells + legs, work out the module frame under Engine_Ring_Mount
  const mount = rig.getObjectByName('Engine_Ring_Mount'), hull = rig.getObjectByName('Ship_Placeholder'), seat = rig.getObjectByName('Aft_Skirt_Seat');
  const meshes = []; hull.traverse(n => { if (n.isMesh && n.geometry && n.geometry.attributes.position) meshes.push(n); });
  // AA3 v4 (clean hull, Aft_Skirt_Seat under Engine_Ring_Mount, +60° yaw baked in): no squash, no computed frame: the module goes under the seat as is (identity)
  if (seat) { seat.updateMatrixWorld(true); return { mount: seat, local: new THREE.Matrix4(), baseY: seat.getWorldPosition(new THREE.Vector3()).y, bells: 0, legs: 0, eng: [], cw: cockpitWindowPrep(rig, meshes), seat: true, url: SKIRT_GLB_SEAT }; }
  if (!mount) throw new Error('Engine_Ring_Mount missing');
  const sc = o.getObjectByName('Ship_Center').getWorldPosition(new THREE.Vector3()), v = new THREE.Vector3(), inv = new THREE.Matrix4();
  const pred = [0, 1, 2, 3].map(k => { const a = (45 + 90 * k + 60) * Math.PI / 180; return new THREE.Vector3(sc.x + 2.25 * Math.cos(a), 0, sc.z - 2.25 * Math.sin(a)); });
  const acc = pred.map(() => []);
  for (const m of meshes) { m.updateMatrixWorld(true); const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (v.y > sc.y + 4) continue;
      pred.forEach((q, k) => { if (Math.hypot(v.x - q.x, v.z - q.z) < 1.0) acc[k].push([v.x, v.y, v.z]); }); } }
  const eng = acc.map((pts, k) => { const yMin = pts.length ? Math.min(...pts.map(q => q[1])) : sc.y + 0.9, ring = pts.filter(q => q[1] < yMin + 0.12), n = ring.length || 1;
    return new THREE.Vector3(ring.length ? ring.reduce((a, q) => a + q[0], 0) / n : pred[k].x, yMin, ring.length ? ring.reduce((a, q) => a + q[2], 0) / n : pred[k].z); });
  const baseY = Math.min(...eng.map(e => e.y)) - 0.9;   // ENGINE_RING.EXIT_Y
  let bells = 0, legs = 0;
  for (const m of meshes) { inv.copy(m.matrixWorld).invert(); const p = m.geometry.attributes.position; let hit = false;   // old bells: within 1.3 m of an old axis, base+0.5 … base+3.9 → a point inside the hull
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); if (v.y > baseY + 3.9 || v.y < baseY + 0.5) continue;
      const a = eng.find(q => Math.hypot(v.x - q.x, v.z - q.z) < 1.3); if (!a) continue; v.set(a.x, baseY + 3.3, a.z).applyMatrix4(inv); p.setXYZ(i, v.x, v.y, v.z); bells++; hit = true; }
    if (hit) { p.needsUpdate = true; m.geometry.computeBoundingSphere(); } }
  const legA = [0, 60, 120, 180, 240, 300].map(d => THREE.MathUtils.degToRad(d + 60)), win = THREE.MathUtils.degToRad(14);   // old 6 legs: triangles past r 4.1 below base + 8.7 within ±14° of a leg
  const angOff = (a) => Math.min(...legA.map(b => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))));
  for (const m of meshes) { inv.copy(m.matrixWorld).invert(); const p = m.geometry.attributes.position, idx = m.geometry.index; if (!idx) continue;
    const W = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld); W[i * 3] = v.x - sc.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z - sc.z; }
    let hit = false; const done = new Uint8Array(p.count);
    for (let t = 0; t < idx.count; t += 3) { const ids = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)]; let rMax = 0, yMin = 1e9, ax = 0, az = 0;
      for (const i of ids) { const x = W[i * 3], y = W[i * 3 + 1], z = W[i * 3 + 2]; rMax = Math.max(rMax, Math.hypot(x, z)); yMin = Math.min(yMin, y); ax += x; az += z; }
      if (rMax <= 4.1 || yMin > baseY + 8.7) continue; const a = Math.atan2(-az, ax); if (angOff(a) > win) continue;
      v.set(sc.x + 3.0 * Math.cos(a), baseY + 4, sc.z - 3.0 * Math.sin(a)).applyMatrix4(inv);
      for (const i of ids) { p.setXYZ(i, v.x, v.y, v.z); if (!done[i]) { done[i] = 1; legs++; } } hit = true; }
    if (hit) { p.needsUpdate = true; m.geometry.computeBoundingSphere(); } }
  // module frame: Ship_Center x/z, baseY, +60° pad yaw (the module is yaw-neutral), expressed in Engine_Ring_Mount space
  mount.updateMatrixWorld(true);
  const Mw = new THREE.Matrix4().compose(new THREE.Vector3(sc.x, baseY, sc.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(60)), new THREE.Vector3(1, 1, 1));
  const local = new THREE.Matrix4().copy(mount.matrixWorld).invert().multiply(Mw);
  const cw = cockpitWindowPrep(rig, meshes);
  return { mount, local, baseY, bells, legs, eng: eng.map(e => [+e.x.toFixed(2), +e.y.toFixed(3), +e.z.toFixed(2)]), cw, seat: false, url: SKIRT_GLB };
}
function cockpitWindowPrep(rig, meshes) {   // moved out of shipSkirtPrep unchanged, so the seat path keeps it
  const v = new THREE.Vector3();
  // cockpit window CW-1 (SPEC_cockpit_window.md): cache the 96 glass vertices (in a box AND pane colour), switch via COLOR_0; default on (#ffb46a)
  const cwN = rig.getObjectByName('Cockpit_Window'), cw = { n: 0, on: true, idx: [], mesh: null };
  try { const boxes = JSON.parse((cwN && cwN.userData.glass_boxes_ship_local_gltf) || '[]');
    for (const m of meshes) { const col = m.geometry.attributes.color; if (!col) continue; const p = m.geometry.attributes.position, ids = [];
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m.matrix);
        if (!boxes.some(b => v.x >= b.min[0] - 1e-3 && v.x <= b.max[0] + 1e-3 && v.y >= b.min[1] - 1e-3 && v.y <= b.max[1] + 1e-3 && v.z >= b.min[2] - 1e-3 && v.z <= b.max[2] + 1e-3)) continue;
        const r = col.getX(i), g = col.getY(i), b = col.getZ(i), on = Math.abs(r - 1.0) < .006 && Math.abs(g - 116 / 255) < .006 && Math.abs(b - 37 / 255) < .006, off = r < .02 && g < .02 && b < .02 && !(Math.abs(r - 6 / 255) < .003 && Math.abs(g - 7 / 255) < .003);
        if (on || off) ids.push(i); }
      if (ids.length) { cw.idx = ids; cw.mesh = m; cw.n = ids.length; break; } } } catch (e) { console.warn('cockpit window: pane lookup failed', e); }
  cw.set = (on) => { if (!cw.mesh) return; const col = cw.mesh.geometry.attributes.color, c = on ? [1.0, 0.4564, 0.1441] : [0.0070, 0.0110, 0.0160];
    for (const i of cw.idx) col.setXYZ(i, c[0], c[1], c[2]); col.needsUpdate = true; cw.on = !!on; };
  if (cw.n) cw.set(true);
  return cw;
}
function shipSkirtLoaded(g, prep) {
  const sk = g.scene; sk.name = 'Aft_Skirt_Module'; prep.local.decompose(sk.position, sk.quaternion, sk.scale);
  sk.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; n.frustumCulled = false; } });
  prep.mount.add(sk); sk.updateMatrixWorld(true);
  const gear = createGear(sk); if (!gear) throw new Error('aft skirt: no extras.gear');
  cg3.skirt = sk; cg3.gear = gear; gear.update('land', 0, 0);   // rest: legs down, doors shut
  if (MZ && MZ.T && MZ.T.ready) MZ.bindLegs(sk);
  if (stationObjs[PADI] === cg3.padArt) fitSite(PADI);   // the pad rest fit needs the landing legs: re-fit now they are in
  window.__ps3d.shipSkirt = { url: prep.url, seat: prep.seat, baseY: +prep.baseY.toFixed(3), bellVerts: prep.bells, legVerts: prep.legs, bells: prep.eng, cockpitVerts: prep.cw.n, nozzles: (() => { let n = 0; sk.traverse(o => { if (/^Engine_Nozzle_\d+$/.test(o.name)) n++; }); return n; })() };
}
function updGear(s, t, alt) {          // cargo clock: launch rel LO (= launch t0), landing rel TD (= land t0 + landSec). A shorter flight runs the same art timeline faster so the legs still finish on the ground.
  const G = cg3.gear; if (!G) return;
  if (s.st === 'launch') G.update('launch', ((t - s.t0) / (shipDur(CG.launchSec, s) * 1000)) * CG.launchSec * 1000, alt);
  else if (s.st === 'land') { const u = (t - s.t0) / (shipDur(CG.landSec, s) * 1000); G.update('land', (u - 1) * CG.landSec * 1000, alt); }
  else if (s.st === 'away') { if (G.ph !== 'away') { G.update('launch', 1e9, 1e3); G.ph = 'away'; } }
  else if (G.ph !== 'pad') { G.update('land', 0, 0); G.ph = 'pad'; }
}
// ===== Lv1 launch VFX (AA2 a422b9c: art/vfx/lv1_launch/lv1_launch_vfx.glb md5 b6d5beb7…, NOTES_for_Coder.md md5 04f0264d…; Jacob-approved, relayed 10/25 12:13).
// Plume_Root goes under the aft skirt (cg3.skirt: rides the ship + gear), Dust_Ring + the two driver empties in pad space (Dust_Ring at Ship_Center x/z, deck top + 0.02).
// Pure function of S.cg.sh + now (reload / offline catch-up / ?speed land on the exact frame), like the gear and the Receiver:
//   takeoff clips: t = 0 at ignition = LO − 2.0 s (LO = 'launch' t0 = board t0 + BOARD_SEC: the last 2 s of 'board', crew already inside), 10 s → LO + 8 s = 'away';
//   landing clips: t = 0 at the 'land' t0 (= TD − 8 s, landSec 8), 9.6 s → the first 1.6 s of 'pad' after touchdown (pad t0 = TD, only after a launch).
// Anything else (pad, away, off-site camera, clip intensity ≈ 0): Plume_Idle_Off once + visible = false (0 draws). ?vfx=off: never loaded.
const VFX_GLB = '../art/vfx/lv1_launch/lv1_launch_vfx.glb?v=b6d5beb7';   // Art's committed path (NOTES §: art/vfx/lv1_launch/), loaded as-is
const VFX = { on: Q.get('vfx') !== 'off', plume: null, dust: null, pI: null, dI: null, mx: null, acts: {}, cur: '', matP: null, matD: null, gainP: 1, gainD: 1, ign: 2.0, toff: 10, land: 9.6, ph: null };
function vfxLoad(prep) { if (!VFX.on) return;
  loader.load(VFX_GLB, (g) => { try { vfxLoaded(g, prep); } catch (e) { console.warn('launch vfx bind failed (no vfx)', e); } }, undefined, (e) => console.warn('launch vfx failed to load', e)); }
function vfxLoaded(g, prep) {
  const s = g.scene, P = s.getObjectByName('Plume_Root'), D = s.getObjectByName('Dust_Ring'), pI = s.getObjectByName('Plume_Intensity'), dI = s.getObjectByName('Dust_Intensity'), pad = cg3.padArt;
  if (!P || !D || !pI || !dI) throw new Error('launch vfx: nodes missing'); if (!pad || !cg3.skirt) throw new Error('launch vfx: no pad / aft skirt');
  const clips = {}; for (const n of ['Plume_Takeoff', 'Dust_Takeoff', 'Plume_Landing', 'Dust_Landing', 'Plume_Idle_Off']) { clips[n] = g.animations.find(a => a.name === n); if (!clips[n]) throw new Error('launch vfx: clip ' + n + ' missing'); }
  cg3.skirt.add(P);                     // NOTES §1: skirt space; Plume_Root's own (0, 0.9, 0) = the nozzle exit plane
  const sc = pad.getObjectByName('Ship_Center'), w = sc.getWorldPosition(new THREE.Vector3()); pad.worldToLocal(w);
  pad.add(D); D.position.set(w.x, prep.baseY - pad.position.y + .02, w.z);   // pad space, NOT the ship: deck top (skirt baseY at rest) + 0.02
  pad.add(pI); pad.add(dI);             // driver empties under the mixer root
  P.traverse(m => { if (!m.isMesh) return; const mt = m.material;   // NOTES §3: additive plume (glTF can't say additive: GLB extras.blending = 'additive')
    mt.blending = THREE.AdditiveBlending; mt.transparent = true; mt.depthWrite = false; mt.depthTest = true; mt.toneMapped = false; mt.forceSinglePass = true;   // single pass: 1 draw, not 2
    m.renderOrder = 11; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; VFX.matP = mt; });
  D.traverse(m => { if (!m.isMesh) return; const mt = m.material;   // normal alpha dust (extras.blending = 'normal (alpha)'), radial fade in COLOR_0 alpha
    mt.blending = THREE.NormalBlending; mt.transparent = true; mt.depthWrite = false; mt.depthTest = true; mt.toneMapped = false; mt.forceSinglePass = true; mt.color.setScalar(1);
    m.renderOrder = 10; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; VFX.matD = mt; });
  if (!VFX.matP || !VFX.matD) throw new Error('launch vfx: meshes missing');
  if (VFX.matD.map && VFX.matD.map === VFX.matP.map) VFX.matD.map = VFX.matD.map.clone();   // the dust UV scroll must not move the plume
  VFX.mx = new THREE.AnimationMixer(pad); for (const n in clips) { const a = VFX.mx.clipAction(clips[n]); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; VFX.acts[n] = a; }
  const mesh = P.getObjectByName('Plume_Mesh');
  let im = null;
  if (mesh && mesh.geometry) {   // one InstancedMesh for every engine (Lv1 6 → Lv6 11). The source mesh stays hidden so the draw stays 1.
    mesh.visible = false;
    im = new THREE.InstancedMesh(mesh.geometry, VFX.matP, 11);
    im.name = 'Plume_Instances'; im.frustumCulled = false; im.castShadow = im.receiveShadow = false; im.renderOrder = mesh.renderOrder || 11; im.count = 0;
    P.add(im);
  }
  Object.assign(VFX, { plume: P, dust: D, pI, dI, im, cur: '', _m: new THREE.Matrix4(), _p: new THREE.Vector3(), _q: new THREE.Quaternion(), _s: new THREE.Vector3() }); vfxOff();
  window.__ps3d.launchVfx = { url: VFX_GLB, plumeParent: P.parent.name, dust: D.position.toArray().map(v => +v.toFixed(3)), clips: Object.keys(clips), instanced: !!im };
}
function vfxPlumes(n, len) {   // nozzle ring in Plume_Root space (same clocking as the art N=6 markers). Parent scale is the clip; Y scale is the level length.
  const im = VFX.im; if (!im) return;
  im.visible = !!(VFX.plume && VFX.plume.visible);
  if (!im.visible) { if (im.count) { im.count = 0; im.instanceMatrix.needsUpdate = true; } return; }
  n = Math.max(1, Math.min(11, n | 0)); len = len > 0 ? len : 1;
  const R = 3.05, ph = (90 + (n % 2 === 0 ? 90 / n : 0) - 60) * Math.PI / 180;
  for (let k = 0; k < n; k++) {
    const a = ph + Math.PI * 2 * k / n;
    VFX._p.set(R * Math.cos(a), -10, -R * Math.sin(a));
    VFX._s.set(4.2, 10 * len, 4.2);
    im.setMatrixAt(k, VFX._m.compose(VFX._p, VFX._q, VFX._s));
  }
  im.count = n; im.instanceMatrix.needsUpdate = true;
}
function vfxPhase(c, t) {              // → { k: 'Takeoff' | 'Landing', x: clip seconds } or null (pure: S.cg.sh + now)
  const s = c && c.sh; if (!s) return null;
  if (s.st === 'board') {
    if (ACC.A.ready) return null;
    const bsec = boardSec(s), fly = flyCrew(s), x = (t - (s.t0 + (bsec - VFX.ign) * 1000)) / 1000, inside = fly.length ? s.t0 + (BCAM.in + Math.max(...fly.map(f => BOARD_INSIDE[f.board] || 0))) * 1000 : s.t0;
    return x >= 0 && t >= inside ? { k: 'Takeoff', x } : null; }
  if (s.st === 'launch') { const u = (t - s.t0) / (shipDur(CG.launchSec, s) * 1000), x = (boardSec(s) && !ACC.A.ready ? VFX.ign : 0) + u * CG.launchSec; return x < VFX.toff ? { k: 'Takeoff', x } : null; }
  if (s.st === 'land') return { k: 'Landing', x: ((t - s.t0) / (shipDur(CG.landSec, s) * 1000)) * CG.landSec };
  if (s.st === 'pad' && c.launches > 0) { const x = CG.landSec + (t - s.t0) / 1000; return x >= CG.landSec && x < VFX.land ? { k: 'Landing', x } : null; }
  return null;
}
function vfxOff() { if (VFX.cur !== 'off') { VFX.mx.stopAllAction(); const a = VFX.acts.Plume_Idle_Off; a.play(); a.time = 0; VFX.mx.update(0); VFX.cur = 'off'; } VFX.plume.visible = VFX.dust.visible = false; VFX.ph = null; }
function updVfx(c, t) {
  if (!VFX.mx) return;
  const ph = Math.abs(camX - PX) < GAP * .75 ? vfxPhase(c, t) : null;   // off-site: nothing drawn (the sim still runs; the next on-site frame lands on the exact pose)
  if (!ph) { vfxOff(); return; }
  const pn = 'Plume_' + ph.k, dn = 'Dust_' + ph.k;
  if (VFX.cur !== ph.k) { VFX.mx.stopAllAction(); VFX.acts[pn].play(); VFX.acts[dn].play(); VFX.cur = ph.k; }
  for (const n of [pn, dn]) { const a = VFX.acts[n]; a.time = clamp(ph.x, 0, a.getClip().duration - 1e-3); }
  VFX.mx.update(0);
  const flick = 1 + 0.06 * Math.sin(t * 0.113) * Math.sin(t * 0.037), pi = VFX.pI.scale.x, di = VFX.dI.scale.x;   // NOTES §3 per-frame code
  const nEng = shipEngines(), flare = shipFlame() * Math.sqrt(6 / Math.max(1, nEng));   // +8%/level, crowded back toward the Lv1 cluster
  VFX.matP.color.setScalar(pi * flick * VFX.gainP * flare); VFX.matD.opacity = Math.min(1, di * VFX.gainD);
  VFX.plume.visible = pi > 0.002; VFX.dust.visible = di > 0.002;
  vfxPlumes(nEng, shipFlame());
  if (VFX.matD.map) VFX.matD.map.offset.y = (-1.6 * t / 1000) % 1;
  VFX.ph = { k: ph.k, x: +ph.x.toFixed(3), pI: +pi.toFixed(3), dI: +di.toFixed(3) };
}
// ===== ca-breakroom (EM go 10/31 23:25; sheet final_em/EM_SHEET_breakroom_final.md 3fe0b538): the Cargo Handler's break room on the Launch Pad
// four EM-assigned GLBs in the pad-local frame (a group at the pad art's origin PX, 0, 0, no rotation): room breakroom_v1c (dc34e0e7), handler v3d (f2308580, lossless meshopt,
// committed byte-identical: never re-encode, gltfpack changes the animation keys), helmet table prop (1aee7cef, placed by ITS OWN node transform 13.389, 0.951, 7.317 yaw 90; the
// room's Breakroom_Helmet_Spot is NOT used) and the pad step (723dcf79). three stays r169 (the door extras.pivot gives NaN after r169). Clips are IN PLACE: code drives the Crew_2
// root (x, z, yaw, y) along the dense path of breakroom_path_v3c.json (data inlined below as BR_PATH), slides the two airlock leaves +X 1.25 m in 0.8 s (smoothstep) on the json events
// (the outer glass is a child of the outer leaf, so it rides with it), and holds the planted foot at corners (BRK.lock, off by default: known issue). Standalone 70.6 s loop on the page clock.
const BR_PATH = {"T":70.622,"legs":[{"k":"turn","c":"Handler_Turn_Step","t0":0.0,"t1":0.4,"p":[-7.85,8.2],"yaw0":22.11,"yaw1":-0.0},{"k":"walk","c":"Handler_Walk_Loop","t0":0.4,"t1":19.806,"d":[0.0,-7.85,0.299,8.2,0.0,0.05,-7.85,0.299,8.25,0,0.1,-7.85,0.299,8.3,1.68,0.15,-7.844,0.299,8.35,20.77,0.2,-7.814,0.299,8.388,59.04,0.25,-7.766,0.299,8.4,86.7,0.3,-7.716,0.299,8.4,90.0,0.35,-7.666,0.299,8.4,90.0,0.4,-7.616,0.299,8.4,90.0,0.45,-7.566,0.299,8.4,90.0,0.5,-7.516,0.299,8.4,90.0,0.55,-7.466,0.299,8.4,90.0,0.6,-7.416,0.299,8.4,90.0,0.65,-7.366,0.299,8.4,90.0,0.7,-7.316,0.299,8.4,90.0,0.75,-7.266,0.299,8.4,90.0,0.8,-7.216,0.299,8.4,90.0,0.85,-7.166,0.299,8.4,90.0,0.9,-7.116,0.299,8.4,90.0,0.95,-7.066,0.299,8.4,90.0,1.0,-7.016,0.299,8.4,90.0,1.05,-6.966,0.299,8.4,90.0,1.1,-6.916,0.299,8.4,90.0,1.15,-6.866,0.299,8.4,90.0,1.2,-6.816,0.299,8.4,90.0,1.25,-6.766,0.299,8.4,90.0,1.3,-6.716,0.299,8.4,90.0,1.35,-6.666,0.299,8.4,90.0,1.4,-6.616,0.299,8.4,90.0,1.45,-6.566,0.299,8.4,90.0,1.5,-6.516,0.299,8.4,90.0,1.55,-6.466,0.299,8.4,90.0,1.601,-6.416,0.299,8.4,90.0,1.651,-6.365,0.299,8.4,90.0,1.701,-6.316,0.299,8.4,90.0,1.751,-6.266,0.299,8.4,90.0,1.801,-6.215,0.299,8.4,90.0,1.851,-6.165,0.299,8.4,90.0,1.901,-6.115,0.299,8.4,90.0,1.951,-6.065,0.299,8.4,90.0,2.001,-6.015,0.299,8.4,90.0,2.051,-5.965,0.299,8.4,90.0,2.101,-5.915,0.299,8.4,90.0,2.151,-5.865,0.299,8.4,90.0,2.201,-5.815,0.299,8.4,90.0,2.251,-5.765,0.299,8.4,90.0,2.301,-5.715,0.299,8.4,90.0,2.351,-5.665,0.299,8.4,90.0,2.401,-5.615,0.299,8.4,90.0,2.451,-5.565,0.299,8.4,90.0,2.501,-5.515,0.299,8.4,90.0,2.551,-5.465,0.299,8.4,90.0,2.601,-5.415,0.304,8.4,90.0,2.651,-5.365,0.304,8.4,90.0,2.701,-5.315,0.304,8.4,90.0,2.751,-5.265,0.304,8.4,90.0,2.801,-5.215,0.304,8.4,90.0,2.851,-5.165,0.304,8.4,90.0,2.901,-5.115,0.304,8.4,90.0,2.951,-5.065,0.299,8.4,90.0,3.001,-5.015,0.299,8.4,90.0,3.051,-4.965,0.304,8.4,90.0,3.101,-4.915,0.304,8.4,90.0,3.151,-4.865,0.304,8.4,90.0,3.201,-4.815,0.304,8.4,90.0,3.251,-4.765,0.304,8.4,90.0,3.301,-4.715,0.304,8.4,90.0,3.351,-4.665,0.299,8.4,90.0,3.401,-4.615,0.299,8.4,90.0,3.451,-4.565,0.299,8.4,90.0,3.501,-4.515,0.299,8.4,90.0,3.551,-4.465,0.299,8.4,90.0,3.601,-4.415,0.299,8.4,90.0,3.651,-4.365,0.299,8.4,90.0,3.701,-4.315,0.299,8.4,90.0,3.751,-4.265,0.304,8.4,90.0,3.801,-4.215,0.304,8.4,90.0,3.851,-4.165,0.299,8.4,90.0,3.901,-4.115,0.299,8.4,90.0,3.951,-4.065,0.298,8.4,90.0,4.001,-4.015,0.295,8.4,90.0,4.051,-3.965,0.291,8.4,90.0,4.101,-3.915,0.286,8.4,90.0,4.151,-3.865,0.281,8.4,90.0,4.201,-3.815,0.275,8.4,90.0,4.251,-3.765,0.267,8.4,90.0,4.301,-3.715,0.253,8.4,90.0,4.351,-3.665,0.238,8.4,90.0,4.401,-3.615,0.222,8.4,90.0,4.451,-3.565,0.204,8.4,90.0,4.501,-3.515,0.187,8.4,90.0,4.551,-3.465,0.175,8.4,90.0,4.601,-3.415,0.172,8.4,90.0,4.651,-3.365,0.174,8.4,90.0,4.701,-3.315,0.173,8.4,90.0,4.751,-3.265,0.17,8.4,90.0,4.802,-3.215,0.167,8.4,90.0,4.852,-3.164,0.163,8.4,90.0,4.902,-3.115,0.16,8.4,90.0,4.952,-3.064,0.156,8.4,90.0,5.002,-3.014,0.152,8.4,90.0,5.052,-2.965,0.148,8.4,90.0,5.102,-2.914,0.143,8.4,90.29,5.152,-2.865,0.142,8.399,94.68,5.202,-2.815,0.146,8.393,99.49,5.252,-2.766,0.152,8.382,106.27,5.302,-2.719,0.156,8.366,110.9,5.352,-2.673,0.153,8.346,117.84,5.402,-2.63,0.149,8.32,124.62,5.452,-2.59,0.146,8.29,127.9,5.502,-2.553,0.143,8.257,133.11,5.552,-2.517,0.139,8.222,134.12,5.602,-2.481,0.13,8.187,134.12,5.652,-2.445,0.116,8.153,134.12,5.702,-2.409,0.101,8.118,134.12,5.752,-2.373,0.086,8.083,134.12,5.802,-2.337,0.078,8.048,134.12,5.852,-2.301,0.075,8.013,134.12,5.902,-2.265,0.076,7.979,134.12,5.952,-2.229,0.077,7.944,134.12,6.002,-2.193,0.078,7.909,134.12,6.052,-2.158,0.082,7.874,134.12,6.102,-2.122,0.088,7.839,134.12,6.152,-2.086,0.09,7.804,134.12,6.202,-2.05,0.091,7.77,134.12,6.252,-2.014,0.091,7.735,134.12,6.302,-1.978,0.092,7.7,134.12,6.352,-1.942,0.091,7.665,134.12,6.402,-1.906,0.09,7.63,134.12,6.452,-1.87,0.087,7.596,134.12,6.502,-1.835,0.084,7.561,134.12,6.552,-1.799,0.08,7.526,134.12,6.602,-1.763,0.082,7.491,134.12,6.652,-1.727,0.082,7.456,134.12,6.702,-1.691,0.082,7.421,134.12,6.752,-1.655,0.082,7.387,134.12,6.802,-1.619,0.082,7.352,134.12,6.852,-1.583,0.082,7.317,134.12,6.902,-1.547,0.082,7.282,134.12,6.952,-1.511,0.082,7.247,134.12,7.002,-1.475,0.082,7.213,134.12,7.052,-1.44,0.083,7.178,134.12,7.102,-1.404,0.083,7.143,134.12,7.152,-1.368,0.083,7.108,134.12,7.202,-1.332,0.083,7.073,134.12,7.252,-1.296,0.083,7.038,134.12,7.302,-1.26,0.083,7.004,134.12,7.352,-1.224,0.083,6.969,134.12,7.402,-1.188,0.083,6.934,134.12,7.452,-1.152,0.083,6.899,134.12,7.502,-1.116,0.083,6.864,134.12,7.552,-1.08,0.084,6.83,134.12,7.602,-1.044,0.084,6.795,134.12,7.652,-1.009,0.084,6.76,134.12,7.702,-0.973,0.084,6.725,134.12,7.752,-0.937,0.084,6.69,134.12,7.802,-0.901,0.084,6.655,134.12,7.852,-0.865,0.084,6.621,134.12,7.902,-0.829,0.084,6.586,134.12,7.952,-0.793,0.084,6.551,134.12,8.003,-0.757,0.084,6.516,134.12,8.053,-0.721,0.084,6.481,134.12,8.103,-0.685,0.085,6.447,134.12,8.153,-0.65,0.085,6.412,134.12,8.203,-0.614,0.085,6.377,134.12,8.253,-0.578,0.085,6.342,134.12,8.303,-0.542,0.085,6.307,134.12,8.353,-0.506,0.085,6.272,134.12,8.403,-0.47,0.085,6.238,134.12,8.453,-0.434,0.085,6.203,134.12,8.503,-0.398,0.085,6.168,134.12,8.553,-0.362,0.085,6.133,134.12,8.603,-0.326,0.085,6.098,134.12,8.653,-0.29,0.085,6.064,134.12,8.703,-0.255,0.086,6.029,134.12,8.753,-0.219,0.086,5.994,134.12,8.803,-0.183,0.086,5.959,134.12,8.853,-0.147,0.086,5.924,134.12,8.903,-0.111,0.086,5.889,134.12,8.953,-0.075,0.086,5.855,134.12,9.003,-0.039,0.086,5.82,134.12,9.053,-0.003,0.086,5.785,134.12,9.103,0.033,0.086,5.75,134.12,9.153,0.069,0.086,5.715,134.12,9.203,0.104,0.086,5.681,134.12,9.253,0.14,0.086,5.646,134.12,9.303,0.176,0.086,5.611,134.12,9.353,0.212,0.086,5.576,134.12,9.403,0.248,0.087,5.541,134.12,9.453,0.284,0.087,5.506,134.12,9.503,0.32,0.087,5.472,134.12,9.553,0.356,0.087,5.437,134.12,9.603,0.392,0.087,5.402,134.12,9.653,0.428,0.087,5.367,134.12,9.703,0.464,0.087,5.332,130.85,9.753,0.502,0.087,5.3,126.31,9.803,0.543,0.087,5.272,122.39,9.853,0.587,0.087,5.248,115.54,9.903,0.633,0.087,5.228,108.58,9.953,0.681,0.087,5.214,103.99,10.003,0.73,0.087,5.205,97.8,10.053,0.78,0.087,5.2,94.68,10.103,0.83,0.087,5.2,90.14,10.153,0.88,0.087,5.2,90.0,10.203,0.93,0.087,5.2,90.0,10.253,0.98,0.087,5.2,90.0,10.303,1.03,0.087,5.2,90.0,10.353,1.08,0.087,5.2,90.0,10.403,1.13,0.087,5.2,90.0,10.453,1.18,0.087,5.2,90.0,10.503,1.23,0.087,5.2,90.0,10.553,1.28,0.087,5.2,90.0,10.603,1.33,0.087,5.2,90.0,10.653,1.38,0.087,5.2,90.0,10.703,1.43,0.087,5.2,90.0,10.753,1.48,0.087,5.2,90.0,10.803,1.53,0.087,5.2,90.0,10.853,1.58,0.087,5.2,90.0,10.903,1.63,0.087,5.2,90.0,10.953,1.68,0.087,5.2,90.0,11.003,1.73,0.087,5.2,90.0,11.053,1.78,0.087,5.2,90.0,11.103,1.83,0.087,5.2,90.0,11.153,1.88,0.087,5.2,90.0,11.204,1.93,0.087,5.2,90.0,11.254,1.98,0.087,5.2,90.0,11.304,2.03,0.087,5.2,90.0,11.354,2.08,0.087,5.2,90.0,11.404,2.13,0.087,5.2,90.0,11.454,2.18,0.087,5.2,90.0,11.504,2.23,0.087,5.2,90.0,11.554,2.28,0.087,5.2,90.0,11.604,2.33,0.087,5.2,90.0,11.654,2.38,0.087,5.2,90.0,11.704,2.43,0.087,5.2,90.0,11.754,2.48,0.087,5.2,90.0,11.804,2.53,0.087,5.2,90.0,11.854,2.58,0.087,5.2,90.0,11.904,2.63,0.087,5.2,90.0,11.954,2.68,0.087,5.2,90.0,12.004,2.73,0.087,5.2,90.0,12.054,2.78,0.087,5.2,90.0,12.104,2.83,0.087,5.2,90.0,12.154,2.88,0.087,5.2,90.0,12.204,2.93,0.087,5.2,90.0,12.254,2.98,0.087,5.2,90.0,12.304,3.03,0.087,5.2,90.0,12.354,3.08,0.087,5.2,90.0,12.404,3.13,0.087,5.2,90.0,12.454,3.18,0.087,5.2,90.0,12.504,3.23,0.087,5.2,90.0,12.554,3.28,0.087,5.2,90.0,12.604,3.33,0.087,5.2,90.0,12.654,3.381,0.087,5.2,90.0,12.704,3.43,0.087,5.2,90.0,12.754,3.481,0.087,5.2,90.0,12.804,3.53,0.087,5.2,90.0,12.854,3.58,0.087,5.2,90.0,12.904,3.631,0.087,5.2,90.0,12.954,3.681,0.087,5.2,90.0,13.004,3.731,0.087,5.2,90.0,13.054,3.781,0.086,5.2,90.0,13.104,3.831,0.086,5.2,90.0,13.154,3.881,0.086,5.2,90.0,13.204,3.931,0.086,5.2,90.0,13.254,3.981,0.086,5.2,90.0,13.304,4.031,0.086,5.2,90.0,13.354,4.081,0.086,5.2,90.0,13.404,4.131,0.086,5.2,90.0,13.454,4.181,0.086,5.2,90.0,13.504,4.231,0.086,5.2,90.0,13.554,4.281,0.086,5.2,90.0,13.604,4.331,0.086,5.2,90.0,13.654,4.381,0.086,5.2,90.0,13.704,4.431,0.086,5.2,90.0,13.754,4.481,0.086,5.2,90.0,13.804,4.531,0.086,5.2,90.0,13.854,4.581,0.086,5.2,90.0,13.904,4.631,0.086,5.2,90.0,13.954,4.681,0.086,5.2,90.0,14.004,4.731,0.086,5.2,90.0,14.054,4.781,0.086,5.2,90.0,14.104,4.831,0.086,5.2,90.0,14.154,4.881,0.086,5.2,90.0,14.204,4.931,0.086,5.2,90.0,14.254,4.981,0.086,5.2,90.0,14.304,5.031,0.086,5.2,90.0,14.354,5.081,0.086,5.2,90.0,14.405,5.131,0.086,5.2,90.0,14.455,5.181,0.086,5.2,90.0,14.505,5.231,0.086,5.2,90.0,14.555,5.281,0.086,5.2,90.0,14.605,5.331,0.086,5.2,90.0,14.655,5.381,0.086,5.2,90.0,14.705,5.431,0.086,5.2,90.0,14.755,5.481,0.086,5.2,90.0,14.805,5.531,0.085,5.2,90.0,14.855,5.581,0.085,5.2,90.0,14.905,5.631,0.085,5.2,90.0,14.955,5.681,0.085,5.2,90.0,15.005,5.731,0.085,5.2,90.0,15.055,5.781,0.085,5.2,90.0,15.105,5.831,0.085,5.2,90.0,15.155,5.881,0.085,5.2,90.0,15.205,5.931,0.085,5.2,90.0,15.255,5.981,0.085,5.2,90.0,15.305,6.031,0.085,5.2,90.0,15.355,6.081,0.085,5.2,90.0,15.405,6.131,0.085,5.2,90.0,15.455,6.181,0.085,5.2,90.0,15.505,6.231,0.085,5.2,90.0,15.555,6.281,0.085,5.2,90.0,15.605,6.331,0.085,5.2,90.0,15.655,6.381,0.085,5.2,90.0,15.705,6.431,0.085,5.2,90.0,15.755,6.481,0.085,5.2,90.0,15.805,6.531,0.085,5.2,90.0,15.855,6.582,0.085,5.2,90.0,15.905,6.631,0.085,5.2,90.0,15.955,6.681,0.085,5.2,90.0,16.005,6.731,0.085,5.2,90.0,16.055,6.782,0.085,5.2,90.0,16.105,6.832,0.085,5.2,90.0,16.155,6.882,0.085,5.2,90.0,16.205,6.932,0.085,5.2,90.0,16.255,6.982,0.084,5.2,90.0,16.305,7.032,0.084,5.2,90.0,16.355,7.082,0.084,5.2,90.0,16.405,7.132,0.084,5.2,90.0,16.455,7.182,0.084,5.2,90.0,16.505,7.232,0.084,5.2,90.0,16.555,7.282,0.084,5.2,90.0,16.605,7.332,0.084,5.2,89.11,16.655,7.382,0.084,5.202,86.78,16.705,7.431,0.084,5.207,82.46,16.755,7.481,0.084,5.215,77.32,16.805,7.529,0.084,5.228,72.64,16.855,7.576,0.084,5.245,66.3,16.905,7.62,0.084,5.268,59.9,16.955,7.662,0.083,5.295,53.15,17.005,7.699,0.083,5.329,43.89,17.055,7.731,0.083,5.367,37.02,17.105,7.758,0.083,5.409,29.69,17.155,7.78,0.083,5.454,23.55,17.205,7.798,0.083,5.501,18.28,17.255,7.81,0.083,5.549,12.83,17.305,7.819,0.083,5.599,8.28,17.355,7.824,0.083,5.648,5.36,17.405,7.828,0.082,5.698,3.44,17.455,7.831,0.082,5.748,3.2,17.505,7.833,0.082,5.798,3.2,17.555,7.836,0.082,5.848,3.2,17.606,7.839,0.082,5.898,3.2,17.656,7.842,0.082,5.948,3.2,17.706,7.845,0.082,5.998,3.2,17.756,7.847,0.082,6.048,3.2,17.806,7.85,0.082,6.098,3.2,17.856,7.853,0.081,6.148,3.2,17.906,7.856,0.081,6.197,3.2,17.956,7.859,0.081,6.247,3.2,18.006,7.861,0.081,6.297,3.2,18.056,7.864,0.081,6.347,3.2,18.106,7.867,0.081,6.397,3.2,18.156,7.87,0.079,6.447,3.2,18.206,7.873,0.074,6.497,3.2,18.256,7.875,0.07,6.547,3.2,18.306,7.878,0.066,6.597,3.2,18.356,7.881,0.061,6.647,3.2,18.406,7.884,0.057,6.697,3.2,18.456,7.886,0.053,6.747,3.2,18.506,7.889,0.048,6.797,3.2,18.556,7.892,0.044,6.847,3.2,18.606,7.895,0.04,6.897,3.2,18.656,7.898,0.035,6.947,3.2,18.706,7.901,0.031,6.997,3.2,18.756,7.903,0.027,7.046,3.2,18.806,7.906,0.021,7.096,3.2,18.856,7.909,0.002,7.146,3.2,18.906,7.912,0.0,7.196,3.2,18.956,7.915,0.0,7.246,3.2,19.006,7.917,0.0,7.296,3.2,19.056,7.92,0.0,7.346,3.2,19.106,7.923,0.0,7.396,3.2,19.156,7.926,0.0,7.446,3.2,19.206,7.928,0.0,7.496,3.2,19.256,7.931,0.0,7.546,3.2,19.306,7.934,0.0,7.596,3.2,19.356,7.937,0.0,7.646,3.2,19.406,7.94,0.0,7.696,3.2,19.456,7.942,0.0,7.746,3.2,19.506,7.945,0.0,7.795,3.2,19.556,7.948,0.0,7.845,3.2,19.606,7.951,0.0,7.895,3.2,19.656,7.954,0.0,7.945,3.2,19.706,7.956,0.0,7.995,3.2,19.756,7.959,0.0,8.045,3.2,19.806,7.962,0.0,8.095,3.2,19.856,7.965,0.0,8.145,3.2,19.906,7.968,0.0,8.195,3.2,19.956,7.97,0.0,8.245,3.2,20.006,7.973,0.0,8.295,3.2,20.056,7.976,0.0,8.345,3.2,20.106,7.979,0.0,8.395,3.2,20.156,7.981,0.0,8.445,3.2,20.206,7.984,0.0,8.495,3.2,20.256,7.987,0.0,8.545,3.2,20.306,7.99,0.0,8.595,3.2,20.356,7.993,0.0,8.644,3.2,20.406,7.995,0.0,8.694,3.2,20.456,7.998,0.0,8.744,3.2,20.506,8.001,0.0,8.794,3.2,20.556,8.004,0.0,8.844,3.2,20.606,8.007,0.0,8.894,3.2,20.656,8.009,0.0,8.944,3.2,20.706,8.012,0.0,8.994,3.2,20.756,8.015,0.0,9.044,3.2,20.807,8.018,0.0,9.094,3.2,20.857,8.021,0.0,9.144,3.2,20.907,8.023,0.0,9.194,3.2,20.957,8.026,0.0,9.244,3.2,21.007,8.029,0.0,9.294,3.2,21.057,8.032,0.0,9.344,3.2,21.107,8.035,0.0,9.393,3.2,21.157,8.037,0.0,9.443,3.2,21.207,8.04,0.0,9.493,3.2,21.257,8.043,0.0,9.543,3.2,21.307,8.046,0.0,9.593,3.2,21.357,8.049,0.0,9.643,3.2,21.407,8.051,0.0,9.693,3.2,21.457,8.054,0.0,9.743,3.2,21.507,8.057,0.0,9.793,3.2,21.557,8.06,0.0,9.843,3.2,21.607,8.062,0.0,9.893,3.2,21.657,8.065,0.0,9.943,3.2,21.707,8.068,0.0,9.993,3.2,21.757,8.071,0.0,10.043,3.2,21.807,8.074,0.0,10.093,3.2,21.857,8.076,0.0,10.143,3.2,21.907,8.079,0.0,10.193,3.2,21.957,8.082,0.0,10.242,3.2,22.007,8.085,0.0,10.292,3.2,22.057,8.088,0.0,10.342,3.2,22.107,8.091,0.0,10.392,3.2,22.157,8.093,0.0,10.442,3.2,22.207,8.096,0.0,10.492,3.2,22.257,8.099,0.0,10.542,3.2,22.307,8.102,0.0,10.592,3.2,22.357,8.104,0.0,10.642,3.2,22.407,8.107,0.0,10.692,3.2,22.457,8.11,0.0,10.742,3.2,22.507,8.113,0.0,10.792,3.2,22.557,8.116,0.0,10.842,3.2,22.607,8.118,0.0,10.892,3.2,22.657,8.121,0.0,10.942,3.2,22.707,8.124,0.0,10.992,3.2,22.757,8.127,0.0,11.041,3.2,22.807,8.13,0.0,11.091,3.2,22.857,8.132,0.0,11.141,3.2,22.907,8.135,0.0,11.191,3.2,22.957,8.138,0.0,11.241,3.2,23.007,8.141,0.0,11.291,3.2,23.057,8.144,0.0,11.341,3.2,23.107,8.146,0.0,11.391,3.2,23.157,8.149,0.0,11.441,3.2,23.207,8.152,0.0,11.491,3.2,23.257,8.155,0.0,11.541,3.2,23.307,8.158,0.0,11.591,3.2,23.357,8.16,0.0,11.641,3.2,23.407,8.163,0.0,11.691,3.2,23.457,8.166,0.0,11.741,3.2,23.507,8.169,0.0,11.79,3.2,23.557,8.171,0.0,11.84,3.2,23.607,8.175,0.0,11.89,4.74,23.657,8.18,0.0,11.94,7.34,23.707,8.188,0.0,11.989,11.77,23.757,8.199,0.0,12.038,15.89,23.807,8.215,0.0,12.085,22.25,23.857,8.236,0.0,12.131,28.29,23.907,8.262,0.0,12.174,34.77,23.957,8.293,0.0,12.213,42.35,24.008,8.329,0.0,12.247,50.85,24.058,8.37,0.0,12.277,58.43,24.108,8.414,0.0,12.3,64.91,24.158,8.46,0.0,12.319,70.95,24.208,8.508,0.0,12.332,76.17,24.258,8.557,0.0,12.342,81.43,24.308,8.607,0.0,12.347,85.86,24.358,8.657,0.0,12.35,88.47,24.408,8.707,0.0,12.35,90.0,24.458,8.757,0.0,12.35,90.0,24.508,8.807,0.0,12.35,90.0,24.558,8.857,0.0,12.35,90.0,24.608,8.907,0.0,12.35,90.0,24.658,8.957,0.0,12.35,90.0,24.708,9.007,0.0,12.35,90.0,24.758,9.057,0.0,12.35,90.0,24.808,9.107,0.0,12.35,90.0,24.858,9.157,0.0,12.35,90.0,24.908,9.207,0.0,12.35,90.0,24.958,9.257,0.0,12.35,90.0,25.008,9.307,0.0,12.35,90.0,25.058,9.357,0.0,12.35,90.0,25.108,9.407,0.0,12.35,90.0,25.158,9.457,0.0,12.35,90.0,25.208,9.507,0.0,12.35,90.0,25.258,9.557,0.0,12.35,90.0,25.308,9.607,0.0,12.35,90.0,25.358,9.657,0.0,12.35,90.0,25.408,9.707,0.0,12.35,90.0,25.458,9.757,0.0,12.35,90.0,25.508,9.807,0.0,12.35,90.0,25.558,9.857,0.0,12.35,90.0,25.608,9.907,0.0,12.35,90.0,25.658,9.957,0.0,12.35,90.0,25.708,10.007,0.0,12.35,90.0,25.758,10.057,0.0,12.35,90.0,25.808,10.107,0.0,12.35,90.0,25.858,10.157,0.0,12.35,90.0,25.908,10.207,0.0,12.35,90.0,25.958,10.257,0.0,12.35,90.0,26.008,10.307,0.0,12.35,90.0,26.058,10.357,0.0,12.35,90.0,26.108,10.407,0.0,12.35,90.0,26.158,10.457,0.0,12.35,90.0,26.208,10.507,0.0,12.35,90.0,26.258,10.557,0.0,12.35,90.23,26.308,10.607,0.0,12.349,95.8,26.358,10.655,0.0,12.335,120.96,26.408,10.688,0.0,12.298,154.29,26.458,10.7,0.0,12.25,174.29,26.508,10.7,0.0,12.2,180.0,26.558,10.7,0.0,12.15,180.0,26.608,10.7,0.0,12.1,180.0],"L":26.6083,"ph":0.1941,"sw":{"c":"Handler_Step_Down","a":3.9283,"b":6.5883,"y":[0.2994,0.2971,0.2936,0.2894,0.2846,0.2796,0.2746,0.2665,0.2528,0.2391,0.2241,0.2074,0.1905,0.1764,0.1721,0.1728,0.175,0.1724,0.169,0.1657,0.1624,0.159,0.1557,0.1524,0.1483,0.1428,0.1421,0.1441,0.1496,0.1567,0.1548,0.1514,0.1481,0.145,0.1421,0.1376,0.1282,0.1153,0.1008,0.0866,0.0784,0.0754,0.0756,0.0765,0.0774,0.0782,0.0849,0.09,0.0908,0.0911,0.0914,0.0916,0.091,0.0904,0.0877,0.0851,0.079,0.0817]}},{"k":"wait","c":"Handler_Door_Wait","t0":19.806,"t1":20.606,"p":[10.7,12.1],"yaw":180.0},{"k":"ramp","c":"Handler_Ramp_Up","t0":20.606,"t1":22.706,"d":[0.0,10.7,0.0,12.1,180.0,0.05,10.7,0.0,12.05,180.0,0.1,10.7,0.0,12.0,180.0,0.15,10.7,0.0,11.95,180.0,0.2,10.7,0.002,11.9,180.0,0.25,10.7,0.011,11.85,180.0,0.3,10.7,0.019,11.8,180.0,0.35,10.7,0.028,11.75,180.0,0.4,10.7,0.037,11.7,-180.0,0.45,10.7,0.046,11.65,180.0,0.5,10.7,0.055,11.6,180.0,0.55,10.7,0.064,11.55,180.0,0.6,10.7,0.073,11.5,180.0,0.65,10.7,0.082,11.45,180.0,0.7,10.7,0.09,11.4,180.0,0.75,10.7,0.099,11.35,180.0,0.8,10.7,0.108,11.3,180.0,0.85,10.7,0.117,11.25,180.0,0.9,10.7,0.126,11.2,180.0,0.95,10.7,0.135,11.15,180.0,1.0,10.7,0.143,11.1,180.0,1.05,10.7,0.152,11.05,180.0,1.1,10.7,0.161,11.0,-180.0,1.15,10.7,0.17,10.95,180.0,1.2,10.7,0.179,10.9,-180.0,1.25,10.7,0.188,10.85,180.0,1.3,10.7,0.196,10.8,180.0,1.35,10.7,0,10.75,180.0,1.4,10.7,0,10.7,180.0,1.45,10.7,0.2,10.65,180.0,1.5,10.7,0.2,10.6,180.0,1.55,10.7,0.2,10.55,180.0,1.6,10.7,0.2,10.5,180.0,1.65,10.7,0.2,10.45,-180.0,1.7,10.7,0.2,10.4,180.0,1.75,10.7,0.2,10.35,180.0,1.8,10.7,0.2,10.3,180.0,1.85,10.7,0.2,10.25,180.0,1.9,10.7,0.2,10.2,180.0,1.95,10.7,0.2,10.15,180.0,2.0,10.7,0.2,10.1,180.0,2.05,10.7,0.2,10.05,180.0,2.1,10.7,0.2,10.0,180.0,2.15,10.7,0.2,9.95,180.0,2.2,10.7,0.2,9.9,180.0,2.25,10.7,0.2,9.85,180.0,2.3,10.7,0.2,9.8,180.0,2.35,10.7,0.2,9.75,180.0,2.4,10.7,0.2,9.7,180.0],"L":2.4,"rs":[0.0,0.0003,0.0024,0.0077,0.0174,0.0323,0.0529,0.0794,0.1115,0.1489,0.1906,0.2356,0.2824,0.3294,0.3765,0.4235,0.4706,0.5176,0.5647,0.6118,0.6588,0.7059,0.7529,0.8,0.8471,0.8941,0.9412,0.9882,1.0353,1.0824,1.1294,1.1765,1.2235,1.2706,1.3176,1.3647,1.4118,1.4588,1.5059,1.5529,1.6,1.6471,1.6941,1.7412,1.7882,1.8353,1.8824,1.9294,1.9765,2.0235,2.0706,2.1176,2.1644,2.2094,2.2511,2.2885,2.3206,2.3471,2.3677,2.3826,2.3923,2.3976,2.3997,2.4],"ry":[0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0001,0.0081,0.0164,0.0247,0.033,0.0413,0.0497,0.058,0.0663,0.0747,0.083,0.0913,0.0996,0.108,0.1163,0.1246,0.133,0.1413,0.1496,0.1579,0.1663,0.1746,0.1829,0.1913,0.1996,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2]},{"k":"wait","c":"Handler_Door_Wait","t0":22.706,"t1":26.306,"p":[10.7,9.7],"yaw":180.0},{"k":"walk","c":"Handler_Walk_Loop","t0":26.306,"t1":29.885,"d":[0.0,10.7,0.2,9.7,180.0,0.05,10.7,0.2,9.65,180.0,0.1,10.7,0.2,9.6,180.0,0.15,10.7,0.2,9.55,-180.0,0.2,10.7,0.2,9.5,180.0,0.25,10.7,0.2,9.45,180.0,0.3,10.7,0.2,9.4,180.0,0.35,10.7,0.2,9.35,180.0,0.4,10.7,0.2,9.3,180.0,0.45,10.7,0.2,9.25,180.0,0.5,10.7,0.2,9.2,180.0,0.55,10.7,0.2,9.15,180.0,0.6,10.7,0.2,9.1,180.0,0.65,10.7,0.2,9.05,180.0,0.7,10.7,0.2,9.0,180.0,0.75,10.7,0.2,8.95,180.0,0.8,10.7,0.2,8.9,177.86,0.85,10.703,0.2,8.85,174.29,0.9,10.71,0.2,8.801,169.2,0.95,10.722,0.2,8.752,162.29,1.0,10.74,0.2,8.705,157.1,1.05,10.762,0.205,8.661,150.7,1.1,10.788,0.205,8.618,147.59,1.15,10.816,0.205,8.576,146.31,1.2,10.844,0.205,8.535,146.31,1.25,10.871,0.205,8.493,146.31,1.3,10.899,0.205,8.452,146.31,1.35,10.927,0.205,8.41,146.31,1.4,10.954,0.205,8.368,146.31,1.45,10.982,0.205,8.327,146.31,1.5,11.01,0.205,8.285,146.31,1.55,11.038,0.205,8.243,146.31,1.6,11.065,0.205,8.202,146.31,1.65,11.093,0.205,8.16,146.31,1.7,11.121,0.205,8.119,146.31,1.75,11.149,0.205,8.077,146.31,1.8,11.176,0.205,8.036,146.31,1.85,11.204,0.205,7.994,146.31,1.9,11.232,0.205,7.952,146.31,1.95,11.259,0.205,7.911,146.31,2.0,11.287,0.205,7.869,146.31,2.05,11.315,0.205,7.827,146.31,2.1,11.343,0.205,7.786,146.31,2.15,11.37,0.205,7.744,146.08,2.2,11.4,0.205,7.704,140.94,2.25,11.433,0.205,7.667,135.45,2.3,11.469,0.205,7.631,135.0,2.35,11.504,0.205,7.596,135.0,2.4,11.539,0.205,7.561,135.0,2.45,11.575,0.205,7.525,135.0,2.5,11.61,0.205,7.49,135.0,2.55,11.645,0.205,7.455,135.0,2.6,11.681,0.205,7.419,135.0,2.65,11.716,0.205,7.384,135.0,2.7,11.752,0.205,7.348,135.0,2.75,11.787,0.205,7.313,135.0,2.8,11.822,0.205,7.278,135.0,2.85,11.858,0.205,7.242,135.0,2.9,11.893,0.205,7.207,135.0,2.95,11.928,0.205,7.172,135.0,3.0,11.964,0.205,7.136,135.0,3.05,11.999,0.205,7.101,135.0,3.1,12.034,0.205,7.066,135.0,3.15,12.07,0.205,7.03,135.0,3.2,12.105,0.205,6.995,135.0,3.25,12.14,0.205,6.96,135.0,3.3,12.176,0.205,6.924,135.0,3.35,12.211,0.205,6.889,135.0,3.4,12.246,0.205,6.854,135.0,3.45,12.282,0.205,6.818,135.0,3.5,12.317,0.205,6.783,135.0,3.55,12.353,0.205,6.747,135.0,3.6,12.388,0.205,6.712,135.0,3.65,12.423,0.205,6.677,135.0,3.7,12.459,0.205,6.641,135.0,3.75,12.494,0.205,6.606,135.0,3.8,12.529,0.205,6.571,135.0,3.85,12.565,0.205,6.535,135.0,3.9,12.6,0.205,6.5,135.0,3.95,12.635,0.205,6.465,135.0,4.0,12.671,0.205,6.429,135.0,4.05,12.706,0.205,6.394,133.51,4.1,12.743,0.205,6.361,127.57,4.15,12.785,0.205,6.333,118.41,4.2,12.831,0.205,6.314,106.59,4.25,12.88,0.205,6.303,97.43,4.3,12.93,0.205,6.3,91.47,4.35,12.98,0.205,6.3,90.0,4.4,13.03,0.205,6.3,90.0,4.45,13.08,0.205,6.3,90.0],"L":4.4502,"ph":0.0213},{"k":"sit","c":"Handler_Sit","t0":29.885,"t1":33.285},{"k":"seated","c":"Handler_Seated_Idle","t0":33.285,"t1":36.285},{"k":"stand","c":"Handler_Stand","t0":36.285,"t1":39.685},{"k":"walk","c":"Handler_Walk_Loop","t0":39.685,"t1":42.085,"d":[0.0,13.08,0.205,6.3,-90.0,0.05,13.03,0.205,6.3,-90.0,0.1,12.98,0.205,6.3,-90.0,0.15,12.93,0.205,6.3,-88.53,0.2,12.88,0.205,6.303,-82.57,0.25,12.831,0.205,6.314,-73.41,0.3,12.785,0.205,6.333,-61.59,0.35,12.743,0.205,6.361,-52.43,0.4,12.706,0.205,6.394,-46.49,0.45,12.671,0.205,6.429,-45.0,0.5,12.636,0.205,6.465,-45.0,0.55,12.6,0.205,6.5,-45.0,0.6,12.565,0.205,6.535,-45.0,0.65,12.529,0.205,6.571,-45.0,0.7,12.494,0.205,6.606,-45.0,0.75,12.459,0.205,6.641,-45.0,0.8,12.423,0.205,6.677,-45.0,0.85,12.388,0.205,6.712,-45.0,0.9,12.353,0.205,6.747,-45.0,0.95,12.317,0.205,6.783,-45.0,1.0,12.282,0.205,6.818,-45.0,1.05,12.246,0.205,6.854,-45.0,1.1,12.211,0.205,6.889,-45.0,1.15,12.176,0.205,6.924,-45.0,1.2,12.14,0.205,6.96,-45.0,1.25,12.105,0.205,6.995,-45.0,1.3,12.07,0.205,7.03,-45.0,1.35,12.034,0.205,7.066,-45.0,1.4,11.999,0.205,7.101,-45.0,1.45,11.964,0.205,7.136,-45.0,1.5,11.928,0.205,7.172,-45.0,1.55,11.893,0.205,7.207,-45.0,1.6,11.858,0.205,7.242,-45.0,1.65,11.822,0.205,7.278,-45.0,1.7,11.787,0.205,7.313,-45.0,1.75,11.752,0.205,7.348,-45.0,1.8,11.716,0.205,7.384,-45.0,1.85,11.681,0.205,7.419,-45.0,1.9,11.646,0.205,7.455,-45.0,1.95,11.61,0.205,7.49,-45.0,2.0,11.575,0.205,7.525,-45.0,2.05,11.539,0.205,7.561,-45.0,2.1,11.504,0.205,7.596,-45.0,2.15,11.469,0.205,7.631,-45.0,2.2,11.433,0.205,7.667,-44.55,2.25,11.4,0.205,7.704,-39.06,2.3,11.37,0.205,7.744,-33.92,2.35,11.343,0.205,7.786,-33.69,2.4,11.315,0.205,7.827,-33.69,2.45,11.287,0.205,7.869,-33.69,2.5,11.26,0.205,7.911,-33.69,2.55,11.232,0.205,7.952,-33.69,2.6,11.204,0.205,7.994,-33.69,2.65,11.176,0.205,8.035,-33.69,2.7,11.149,0.205,8.077,-33.69,2.75,11.121,0.205,8.119,-33.69,2.8,11.093,0.205,8.16,-33.69],"L":2.8,"ph":0.2},{"k":"wait","c":"Handler_Door_Wait","t0":42.085,"t1":42.885,"p":[11.093,8.16],"yaw":-33.69},{"k":"walk","c":"Handler_Walk_Loop","t0":42.885,"t1":44.463,"d":[0.0,11.093,0.205,8.16,-33.69,0.05,11.065,0.205,8.202,-33.69,0.1,11.038,0.205,8.243,-33.69,0.15,11.01,0.205,8.285,-33.69,0.2,10.982,0.205,8.327,-33.69,0.25,10.954,0.205,8.368,-33.69,0.3,10.927,0.205,8.41,-33.69,0.35,10.899,0.205,8.451,-33.69,0.4,10.871,0.205,8.493,-33.69,0.45,10.844,0.205,8.535,-33.69,0.5,10.816,0.205,8.576,-33.69,0.55,10.788,0.205,8.618,-32.42,0.6,10.762,0.205,8.66,-29.31,0.65,10.74,0.2,8.705,-22.89,0.7,10.722,0.2,8.752,-17.71,0.75,10.71,0.2,8.801,-10.8,0.8,10.703,0.2,8.85,-5.71,0.85,10.7,0.2,8.9,-2.14,0.9,10.7,0.2,8.95,0.0,0.95,10.7,0.2,9.0,0.0,1.0,10.7,0.2,9.05,0,1.05,10.7,0.2,9.1,0.0,1.1,10.7,0.2,9.15,0.0,1.15,10.7,0.2,9.2,0.0,1.2,10.7,0.2,9.25,0.0,1.25,10.7,0.2,9.3,0.0,1.3,10.7,0.2,9.35,0.0,1.35,10.7,0.2,9.4,0.0,1.4,10.7,0.2,9.45,0.0,1.45,10.7,0.2,9.5,0.0,1.5,10.7,0.2,9.55,0.0,1.55,10.7,0.2,9.6,0.0,1.6,10.7,0.2,9.65,0.0,1.65,10.7,0.2,9.7,0.0],"L":1.6502,"ph":0.0213},{"k":"wait","c":"Handler_Door_Wait","t0":44.463,"t1":48.063,"p":[10.7,9.7],"yaw":0.0},{"k":"ramp","c":"Handler_Ramp_Down","t0":48.063,"t1":50.163,"d":[0.0,10.7,0.2,9.7,0.0,0.05,10.7,0.2,9.75,0.0,0.1,10.7,0.2,9.8,0.0,0.15,10.7,0.2,9.85,0.0,0.2,10.7,0.2,9.9,0,0.25,10.7,0.2,9.95,0.0,0.3,10.7,0.2,10.0,0.0,0.35,10.7,0.2,10.05,0.0,0.4,10.7,0.2,10.1,0.0,0.45,10.7,0.2,10.15,0.0,0.5,10.7,0.2,10.2,0.0,0.55,10.7,0.2,10.25,0.0,0.6,10.7,0.2,10.3,0.0,0.65,10.7,0.2,10.35,0.0,0.7,10.7,0.2,10.4,0.0,0.75,10.7,0.2,10.45,0.0,0.8,10.7,0.2,10.5,0.0,0.85,10.7,0.2,10.55,0.0,0.9,10.7,0.2,10.6,0.0,0.95,10.7,0.2,10.65,0,1.0,10.7,0,10.7,0.0,1.05,10.7,0,10.75,0.0,1.1,10.7,0.196,10.8,0.0,1.15,10.7,0.188,10.85,0.0,1.2,10.7,0.179,10.9,0.0,1.25,10.7,0.17,10.95,0.0,1.3,10.7,0.161,11.0,0.0,1.35,10.7,0.152,11.05,0,1.4,10.7,0.143,11.1,0.0,1.45,10.7,0.135,11.15,0.0,1.5,10.7,0.126,11.2,0.0,1.55,10.7,0.117,11.25,0.0,1.6,10.7,0.108,11.3,0.0,1.65,10.7,0.099,11.35,0.0,1.7,10.7,0.09,11.4,0.0,1.75,10.7,0.082,11.45,0.0,1.8,10.7,0.073,11.5,0.0,1.85,10.7,0.064,11.55,0.0,1.9,10.7,0.055,11.6,0.0,1.95,10.7,0.046,11.65,0.0,2.0,10.7,0.037,11.7,0.0,2.05,10.7,0.028,11.75,0.0,2.1,10.7,0.019,11.8,0.0,2.15,10.7,0.011,11.85,0,2.2,10.7,0.002,11.9,0.0,2.25,10.7,0.0,11.95,0.0,2.3,10.7,0.0,12.0,0.0,2.35,10.7,0.0,12.05,0.0,2.4,10.7,0.0,12.1,0.0],"L":2.4,"rs":[0.0,0.0003,0.0024,0.0077,0.0174,0.0323,0.0529,0.0794,0.1115,0.1489,0.1906,0.2356,0.2824,0.3294,0.3765,0.4235,0.4706,0.5176,0.5647,0.6118,0.6588,0.7059,0.7529,0.8,0.8471,0.8941,0.9412,0.9882,1.0353,1.0824,1.1294,1.1765,1.2235,1.2706,1.3176,1.3647,1.4118,1.4588,1.5059,1.5529,1.6,1.6471,1.6941,1.7412,1.7882,1.8353,1.8824,1.9294,1.9765,2.0235,2.0706,2.1176,2.1644,2.2094,2.2511,2.2885,2.3206,2.3471,2.3677,2.3826,2.3923,2.3976,2.3997,2.4],"ry":[0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.2,0.1996,0.1913,0.1829,0.1746,0.1663,0.1579,0.1496,0.1413,0.133,0.1246,0.1163,0.108,0.0996,0.0913,0.083,0.0747,0.0663,0.058,0.0497,0.0413,0.033,0.0247,0.0164,0.0081,0.0001,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0,0.0]},{"k":"walk","c":"Handler_Walk_Loop","t0":50.163,"t1":69.569,"d":[0.0,10.7,0.0,12.1,0.0,0.05,10.7,0.0,12.15,0.0,0.1,10.7,0.0,12.2,0.0,0.15,10.7,0.0,12.25,-5.71,0.2,10.688,0.0,12.298,-25.71,0.25,10.655,0.0,12.335,-59.04,0.3,10.607,0.0,12.349,-84.2,0.35,10.557,0.0,12.35,-89.77,0.4,10.507,0.0,12.35,-90.0,0.45,10.457,0.0,12.35,-90.0,0.5,10.407,0.0,12.35,-90.0,0.55,10.357,0.0,12.35,-90.0,0.6,10.307,0.0,12.35,-90.0,0.65,10.257,0.0,12.35,-90.0,0.7,10.207,0.0,12.35,-90.0,0.75,10.157,0.0,12.35,-90.0,0.8,10.107,0.0,12.35,-90.0,0.85,10.057,0.0,12.35,-90.0,0.9,10.007,0.0,12.35,-90.0,0.95,9.957,0.0,12.35,-90.0,1.0,9.907,0.0,12.35,-90.0,1.05,9.857,0.0,12.35,-90.0,1.1,9.807,0.0,12.35,-90.0,1.15,9.757,0.0,12.35,-90.0,1.2,9.707,0.0,12.35,-90.0,1.25,9.657,0.0,12.35,-90.0,1.3,9.607,0.0,12.35,-90.0,1.35,9.557,0.0,12.35,-90.0,1.4,9.507,0.0,12.35,-90.0,1.45,9.457,0.0,12.35,-90.0,1.5,9.407,0.0,12.35,-90.0,1.55,9.357,0.0,12.35,-90.0,1.601,9.307,0.0,12.35,-90.0,1.651,9.257,0.0,12.35,-90.0,1.701,9.207,0.0,12.35,-90.0,1.751,9.157,0.0,12.35,-90.0,1.801,9.107,0.0,12.35,-90.0,1.851,9.057,0.0,12.35,-90.0,1.901,9.007,0.0,12.35,-90.0,1.951,8.957,0.0,12.35,-90.0,2.001,8.907,0.0,12.35,-90.0,2.051,8.857,0.0,12.35,-90.0,2.101,8.807,0.0,12.35,-90.0,2.151,8.757,0.0,12.35,-90.0,2.201,8.707,0.0,12.35,-90.0,2.251,8.657,0.0,12.35,-91.53,2.301,8.607,0.0,12.347,-94.14,2.351,8.557,0.0,12.342,-98.57,2.401,8.508,0.0,12.332,-103.83,2.451,8.46,0.0,12.319,-109.05,2.501,8.414,0.0,12.3,-115.09,2.551,8.37,0.0,12.277,-121.57,2.601,8.329,0.0,12.247,-129.15,2.651,8.293,0.0,12.213,-137.65,2.701,8.262,0.0,12.174,-145.23,2.751,8.236,0.0,12.131,-151.71,2.801,8.215,0.0,12.085,-157.75,2.851,8.199,0.0,12.038,-164.11,2.901,8.188,0.0,11.989,-168.22,2.951,8.18,0.0,11.94,-172.66,3.001,8.175,0.0,11.89,-175.26,3.051,8.171,0.0,11.84,-176.8,3.101,8.169,0.0,11.79,-176.8,3.151,8.166,0.0,11.741,-176.8,3.201,8.163,0.0,11.691,-176.8,3.251,8.16,0.0,11.641,-176.8,3.301,8.158,0.0,11.591,-176.8,3.351,8.155,0.0,11.541,-176.8,3.401,8.152,0.0,11.491,-176.8,3.451,8.149,0.0,11.441,-176.8,3.501,8.146,0.0,11.391,-176.8,3.551,8.144,0.0,11.341,-176.8,3.601,8.141,0.0,11.291,-176.8,3.651,8.138,0.0,11.241,-176.8,3.701,8.135,0.0,11.191,-176.8,3.751,8.132,0.0,11.141,-176.8,3.801,8.13,0.0,11.091,-176.8,3.851,8.127,0.0,11.041,-176.8,3.901,8.124,0.0,10.992,-176.8,3.951,8.121,0.0,10.942,-176.8,4.001,8.118,0.0,10.892,-176.8,4.051,8.116,0.0,10.842,-176.8,4.101,8.113,0.0,10.792,-176.8,4.151,8.11,0.0,10.742,-176.8,4.201,8.107,0.0,10.692,-176.8,4.251,8.104,0.0,10.642,-176.8,4.301,8.102,0.0,10.592,-176.8,4.351,8.099,0.0,10.542,-176.8,4.401,8.096,0.0,10.492,-176.8,4.451,8.093,0.0,10.442,-176.8,4.501,8.091,0.0,10.392,-176.8,4.551,8.088,0.0,10.342,-176.8,4.601,8.085,0.0,10.292,-176.8,4.651,8.082,0.0,10.242,-176.8,4.701,8.079,0.0,10.193,-176.8,4.751,8.076,0.0,10.143,-176.8,4.802,8.074,0.0,10.093,-176.8,4.852,8.071,0.0,10.043,-176.8,4.902,8.068,0.0,9.993,-176.8,4.952,8.065,0.0,9.943,-176.8,5.002,8.062,0.0,9.893,-176.8,5.052,8.06,0.0,9.843,-176.8,5.102,8.057,0.0,9.793,-176.8,5.152,8.054,0.0,9.743,-176.8,5.202,8.051,0.0,9.693,-176.8,5.252,8.049,0.0,9.643,-176.8,5.302,8.046,0.0,9.593,-176.8,5.352,8.043,0.0,9.543,-176.8,5.402,8.04,0.0,9.493,-176.8,5.452,8.037,0.0,9.443,-176.8,5.502,8.035,0.0,9.393,-176.8,5.552,8.032,0.0,9.344,-176.8,5.602,8.029,0.0,9.294,-176.8,5.652,8.026,0.0,9.244,-176.8,5.702,8.023,0.0,9.194,-176.8,5.752,8.021,0.0,9.144,-176.8,5.802,8.018,0.0,9.094,-176.8,5.852,8.015,0.0,9.044,-176.8,5.902,8.012,0.0,8.994,-176.8,5.952,8.009,0.0,8.944,-176.8,6.002,8.007,0.0,8.894,-176.8,6.052,8.004,0.0,8.844,-176.8,6.102,8.001,0.0,8.794,-176.8,6.152,7.998,0.0,8.744,-176.8,6.202,7.995,0.0,8.694,-176.8,6.252,7.993,0.0,8.644,-176.8,6.302,7.99,0.0,8.595,-176.8,6.352,7.987,0.0,8.545,-176.8,6.402,7.984,0.0,8.495,-176.8,6.452,7.981,0.0,8.445,-176.8,6.502,7.979,0.0,8.395,-176.8,6.552,7.976,0.0,8.345,-176.8,6.602,7.973,0.0,8.295,-176.8,6.652,7.97,0.0,8.245,-176.8,6.702,7.968,0.0,8.195,-176.8,6.752,7.965,0.0,8.145,-176.8,6.802,7.962,0.0,8.095,-176.8,6.852,7.959,0.0,8.045,-176.8,6.902,7.956,0.0,7.995,-176.8,6.952,7.954,0.0,7.945,-176.8,7.002,7.951,0.0,7.895,-176.8,7.052,7.948,0.0,7.845,-176.8,7.102,7.945,0.0,7.795,-176.8,7.152,7.942,0.0,7.746,-176.8,7.202,7.94,0.0,7.696,-176.8,7.252,7.937,0.0,7.646,-176.8,7.302,7.934,0.0,7.596,-176.8,7.352,7.931,0.0,7.546,-176.8,7.402,7.928,0.0,7.496,-176.8,7.452,7.926,0.0,7.446,-176.8,7.502,7.923,0.0,7.396,-176.8,7.552,7.92,0.0,7.346,-176.8,7.602,7.917,0.0,7.296,-176.8,7.652,7.915,0.0,7.246,-176.8,7.702,7.912,0.0,7.196,-176.8,7.752,7.909,0.002,7.146,-176.8,7.802,7.906,0.021,7.096,-176.8,7.852,7.903,0.027,7.046,-176.8,7.902,7.901,0.031,6.997,-176.8,7.952,7.898,0.035,6.947,-176.8,8.003,7.895,0.04,6.897,-176.8,8.053,7.892,0.044,6.847,-176.8,8.103,7.889,0.048,6.797,-176.8,8.153,7.886,0.053,6.747,-176.8,8.203,7.884,0.057,6.697,-176.8,8.253,7.881,0.061,6.647,-176.8,8.303,7.878,0.066,6.597,-176.8,8.353,7.875,0.07,6.547,-176.8,8.403,7.873,0.074,6.497,-176.8,8.453,7.87,0.079,6.447,-176.8,8.503,7.867,0.081,6.397,-176.8,8.553,7.864,0.081,6.347,-176.8,8.603,7.861,0.081,6.297,-176.8,8.653,7.859,0.081,6.247,-176.8,8.703,7.856,0.081,6.197,-176.8,8.753,7.853,0.081,6.148,-176.8,8.803,7.85,0.082,6.098,-176.8,8.853,7.847,0.082,6.048,-176.8,8.903,7.845,0.082,5.998,-176.8,8.953,7.842,0.082,5.948,-176.8,9.003,7.839,0.082,5.898,-176.8,9.053,7.836,0.082,5.848,-176.8,9.103,7.833,0.082,5.798,-176.8,9.153,7.831,0.082,5.748,-176.8,9.203,7.828,0.082,5.698,-176.56,9.253,7.824,0.083,5.648,-174.64,9.303,7.819,0.083,5.598,-171.72,9.353,7.81,0.083,5.549,-167.17,9.403,7.798,0.083,5.501,-161.72,9.453,7.78,0.083,5.454,-156.45,9.503,7.758,0.083,5.409,-150.31,9.553,7.731,0.083,5.367,-142.98,9.603,7.699,0.083,5.329,-136.11,9.653,7.662,0.083,5.295,-126.85,9.703,7.62,0.084,5.268,-120.1,9.753,7.576,0.084,5.245,-113.7,9.803,7.529,0.084,5.228,-107.36,9.853,7.481,0.084,5.215,-102.68,9.903,7.431,0.084,5.207,-97.54,9.953,7.382,0.084,5.202,-93.22,10.003,7.332,0.084,5.2,-90.89,10.053,7.282,0.084,5.2,-90.0,10.103,7.232,0.084,5.2,-90.0,10.153,7.182,0.084,5.2,-90.0,10.203,7.132,0.084,5.2,-90.0,10.253,7.082,0.084,5.2,-90.0,10.303,7.032,0.084,5.2,-90.0,10.353,6.982,0.084,5.2,-90.0,10.403,6.932,0.085,5.2,-90.0,10.453,6.882,0.085,5.2,-90.0,10.503,6.832,0.085,5.2,-90.0,10.553,6.782,0.085,5.2,-90.0,10.603,6.731,0.085,5.2,-90.0,10.653,6.681,0.085,5.2,-90.0,10.703,6.631,0.085,5.2,-90.0,10.753,6.582,0.085,5.2,-90.0,10.803,6.531,0.085,5.2,-90.0,10.853,6.481,0.085,5.2,-90.0,10.903,6.431,0.085,5.2,-90.0,10.953,6.381,0.085,5.2,-90.0,11.003,6.331,0.085,5.2,-90.0,11.053,6.281,0.085,5.2,-90.0,11.103,6.231,0.085,5.2,-90.0,11.153,6.181,0.085,5.2,-90.0,11.204,6.131,0.085,5.2,-90.0,11.254,6.081,0.085,5.2,-90.0,11.304,6.031,0.085,5.2,-90.0,11.354,5.981,0.085,5.2,-90.0,11.404,5.931,0.085,5.2,-90.0,11.454,5.881,0.085,5.2,-90.0,11.504,5.831,0.085,5.2,-90.0,11.554,5.781,0.085,5.2,-90.0,11.604,5.731,0.085,5.2,-90.0,11.654,5.681,0.085,5.2,-90.0,11.704,5.631,0.085,5.2,-90.0,11.754,5.581,0.085,5.2,-90.0,11.804,5.531,0.085,5.2,-90.0,11.854,5.481,0.086,5.2,-90.0,11.904,5.431,0.086,5.2,-90.0,11.954,5.381,0.086,5.2,-90.0,12.004,5.331,0.086,5.2,-90.0,12.054,5.281,0.086,5.2,-90.0,12.104,5.231,0.086,5.2,-90.0,12.154,5.181,0.086,5.2,-90.0,12.204,5.131,0.086,5.2,-90.0,12.254,5.081,0.086,5.2,-90.0,12.304,5.031,0.086,5.2,-90.0,12.354,4.981,0.086,5.2,-90.0,12.404,4.931,0.086,5.2,-90.0,12.454,4.881,0.086,5.2,-90.0,12.504,4.831,0.086,5.2,-90.0,12.554,4.781,0.086,5.2,-90.0,12.604,4.731,0.086,5.2,-90.0,12.654,4.681,0.086,5.2,-90.0,12.704,4.631,0.086,5.2,-90.0,12.754,4.581,0.086,5.2,-90.0,12.804,4.531,0.086,5.2,-90.0,12.854,4.481,0.086,5.2,-90.0,12.904,4.431,0.086,5.2,-90.0,12.954,4.381,0.086,5.2,-90.0,13.004,4.331,0.086,5.2,-90.0,13.054,4.281,0.086,5.2,-90.0,13.104,4.231,0.086,5.2,-90.0,13.154,4.181,0.086,5.2,-90.0,13.204,4.131,0.086,5.2,-90.0,13.254,4.081,0.086,5.2,-90.0,13.304,4.031,0.086,5.2,-90.0,13.354,3.981,0.086,5.2,-90.0,13.404,3.931,0.086,5.2,-90.0,13.454,3.881,0.086,5.2,-90.0,13.504,3.831,0.086,5.2,-90.0,13.554,3.781,0.086,5.2,-90.0,13.604,3.731,0.087,5.2,-90.0,13.654,3.681,0.087,5.2,-90.0,13.704,3.631,0.087,5.2,-90.0,13.754,3.58,0.087,5.2,-90.0,13.804,3.53,0.087,5.2,-90.0,13.854,3.481,0.087,5.2,-90.0,13.904,3.43,0.087,5.2,-90.0,13.954,3.381,0.087,5.2,-90.0,14.004,3.33,0.087,5.2,-90.0,14.054,3.28,0.087,5.2,-90.0,14.104,3.23,0.087,5.2,-90.0,14.154,3.18,0.087,5.2,-90.0,14.204,3.13,0.087,5.2,-90.0,14.254,3.08,0.087,5.2,-90.0,14.304,3.03,0.087,5.2,-90.0,14.354,2.98,0.087,5.2,-90.0,14.405,2.93,0.087,5.2,-90.0,14.455,2.88,0.087,5.2,-90.0,14.505,2.83,0.087,5.2,-90.0,14.555,2.78,0.087,5.2,-90.0,14.605,2.73,0.087,5.2,-90.0,14.655,2.68,0.087,5.2,-90.0,14.705,2.63,0.087,5.2,-90.0,14.755,2.58,0.087,5.2,-90.0,14.805,2.53,0.087,5.2,-90.0,14.855,2.48,0.087,5.2,-90.0,14.905,2.43,0.087,5.2,-90.0,14.955,2.38,0.087,5.2,-90.0,15.005,2.33,0.087,5.2,-90.0,15.055,2.28,0.087,5.2,-90.0,15.105,2.23,0.087,5.2,-90.0,15.155,2.18,0.087,5.2,-90.0,15.205,2.13,0.087,5.2,-90.0,15.255,2.08,0.087,5.2,-90.0,15.305,2.03,0.087,5.2,-90.0,15.355,1.98,0.087,5.2,-90.0,15.405,1.93,0.087,5.2,-90.0,15.455,1.88,0.087,5.2,-90.0,15.505,1.83,0.087,5.2,-90.0,15.555,1.78,0.087,5.2,-90.0,15.605,1.73,0.087,5.2,-90.0,15.655,1.68,0.087,5.2,-90.0,15.705,1.63,0.087,5.2,-90.0,15.755,1.58,0.087,5.2,-90.0,15.805,1.53,0.087,5.2,-90.0,15.855,1.48,0.087,5.2,-90.0,15.905,1.43,0.087,5.2,-90.0,15.955,1.38,0.087,5.2,-90.0,16.005,1.33,0.087,5.2,-90.0,16.055,1.28,0.087,5.2,-90.0,16.105,1.23,0.087,5.2,-90.0,16.155,1.18,0.087,5.2,-90.0,16.205,1.13,0.087,5.2,-90.0,16.255,1.08,0.087,5.2,-90.0,16.305,1.03,0.087,5.2,-90.0,16.355,0.98,0.087,5.2,-90.0,16.405,0.93,0.087,5.2,-90.0,16.455,0.88,0.087,5.2,-90.0,16.505,0.83,0.087,5.2,-89.86,16.555,0.78,0.087,5.2,-85.32,16.605,0.73,0.087,5.205,-82.2,16.655,0.681,0.087,5.214,-76.01,16.705,0.633,0.087,5.228,-71.42,16.755,0.587,0.087,5.248,-64.46,16.805,0.543,0.087,5.272,-57.61,16.855,0.502,0.087,5.3,-53.69,16.905,0.464,0.087,5.332,-49.15,16.955,0.428,0.087,5.367,-45.88,17.005,0.392,0.087,5.402,-45.88,17.055,0.356,0.087,5.437,-45.88,17.105,0.32,0.087,5.472,-45.88,17.155,0.284,0.087,5.506,-45.88,17.205,0.248,0.087,5.541,-45.88,17.255,0.212,0.086,5.576,-45.88,17.305,0.176,0.086,5.611,-45.88,17.355,0.14,0.086,5.646,-45.88,17.405,0.104,0.086,5.681,-45.88,17.455,0.069,0.086,5.715,-45.88,17.505,0.033,0.086,5.75,-45.88,17.555,-0.003,0.086,5.785,-45.88,17.606,-0.039,0.086,5.82,-45.88,17.656,-0.075,0.086,5.855,-45.88,17.706,-0.111,0.086,5.889,-45.88,17.756,-0.147,0.086,5.924,-45.88,17.806,-0.183,0.086,5.959,-45.88,17.856,-0.219,0.086,5.994,-45.88,17.906,-0.255,0.086,6.029,-45.88,17.956,-0.29,0.085,6.064,-45.88,18.006,-0.326,0.085,6.098,-45.88,18.056,-0.362,0.085,6.133,-45.88,18.106,-0.398,0.085,6.168,-45.88,18.156,-0.434,0.085,6.203,-45.88,18.206,-0.47,0.085,6.238,-45.88,18.256,-0.506,0.085,6.272,-45.88,18.306,-0.542,0.085,6.307,-45.88,18.356,-0.578,0.085,6.342,-45.88,18.406,-0.614,0.085,6.377,-45.88,18.456,-0.65,0.085,6.412,-45.88,18.506,-0.685,0.085,6.447,-45.88,18.556,-0.721,0.084,6.481,-45.88,18.606,-0.757,0.084,6.516,-45.88,18.656,-0.793,0.084,6.551,-45.88,18.706,-0.829,0.084,6.586,-45.88,18.756,-0.865,0.084,6.621,-45.88,18.806,-0.901,0.084,6.655,-45.88,18.856,-0.937,0.084,6.69,-45.88,18.906,-0.973,0.084,6.725,-45.88,18.956,-1.009,0.084,6.76,-45.88,19.006,-1.044,0.084,6.795,-45.88,19.056,-1.08,0.084,6.83,-45.88,19.106,-1.116,0.083,6.864,-45.88,19.156,-1.152,0.083,6.899,-45.88,19.206,-1.188,0.083,6.934,-45.88,19.256,-1.224,0.083,6.969,-45.88,19.306,-1.26,0.083,7.004,-45.88,19.356,-1.296,0.083,7.038,-45.88,19.406,-1.332,0.083,7.073,-45.88,19.456,-1.368,0.083,7.108,-45.88,19.506,-1.404,0.083,7.143,-45.88,19.556,-1.44,0.083,7.178,-45.88,19.606,-1.475,0.082,7.213,-45.88,19.656,-1.511,0.082,7.247,-45.88,19.706,-1.547,0.082,7.282,-45.88,19.756,-1.583,0.082,7.317,-45.88,19.806,-1.619,0.082,7.352,-45.88,19.856,-1.655,0.082,7.387,-45.88,19.906,-1.691,0.082,7.421,-45.88,19.956,-1.727,0.082,7.456,-45.88,20.006,-1.763,0.082,7.491,-45.88,20.056,-1.799,0.059,7.526,-45.88,20.106,-1.835,0.044,7.561,-45.88,20.156,-1.87,0.046,7.596,-45.88,20.206,-1.906,0.054,7.63,-45.88,20.256,-1.942,0.062,7.665,-45.88,20.306,-1.978,0.07,7.7,-45.88,20.356,-2.014,0.074,7.735,-45.88,20.406,-2.05,0.077,7.77,-45.88,20.456,-2.086,0.081,7.804,-45.88,20.506,-2.122,0.084,7.839,-45.88,20.556,-2.158,0.086,7.874,-45.88,20.606,-2.193,0.084,7.909,-45.88,20.656,-2.229,0.079,7.944,-45.88,20.706,-2.265,0.074,7.979,-45.88,20.756,-2.301,0.071,8.013,-45.88,20.807,-2.337,0.071,8.048,-45.88,20.857,-2.373,0.079,8.083,-45.88,20.907,-2.409,0.093,8.118,-45.88,20.957,-2.445,0.109,8.153,-45.88,21.007,-2.481,0.126,8.187,-45.88,21.057,-2.517,0.141,8.222,-45.88,21.107,-2.553,0.144,8.257,-46.89,21.157,-2.59,0.148,8.29,-52.1,21.207,-2.63,0.152,8.32,-55.38,21.257,-2.673,0.156,8.346,-62.16,21.307,-2.719,0.16,8.366,-69.1,21.357,-2.766,0.165,8.382,-73.73,21.407,-2.815,0.17,8.393,-80.51,21.457,-2.865,0.175,8.399,-85.32,21.507,-2.914,0.18,8.4,-89.71,21.557,-2.965,0.181,8.4,-90.0,21.607,-3.014,0.173,8.4,-90.0,21.657,-3.064,0.165,8.4,-90.0,21.707,-3.115,0.157,8.4,-90.0,21.757,-3.164,0.152,8.4,-90.0,21.807,-3.215,0.148,8.4,-90.0,21.857,-3.265,0.145,8.4,-90.0,21.907,-3.315,0.144,8.4,-90.0,21.957,-3.365,0.147,8.4,-90.0,22.007,-3.415,0.157,8.4,-90.0,22.057,-3.465,0.175,8.4,-90.0,22.107,-3.515,0.198,8.4,-90.0,22.157,-3.565,0.221,8.4,-90.0,22.207,-3.615,0.241,8.4,-90.0,22.257,-3.665,0.257,8.4,-90.0,22.307,-3.715,0.264,8.4,-90.0,22.357,-3.765,0.27,8.4,-90.0,22.407,-3.815,0.277,8.4,-90.0,22.457,-3.865,0.282,8.4,-90.0,22.507,-3.915,0.286,8.4,-90.0,22.557,-3.965,0.29,8.4,-90.0,22.607,-4.015,0.287,8.4,-90.0,22.657,-4.065,0.29,8.4,-90.0,22.707,-4.115,0.299,8.4,-90.0,22.757,-4.165,0.299,8.4,-90.0,22.807,-4.215,0.304,8.4,-90.0,22.857,-4.265,0.304,8.4,-90.0,22.907,-4.315,0.299,8.4,-90.0,22.957,-4.365,0.299,8.4,-90.0,23.007,-4.415,0.299,8.4,-90.0,23.057,-4.465,0.299,8.4,-90.0,23.107,-4.515,0.299,8.4,-90.0,23.157,-4.565,0.299,8.4,-90.0,23.207,-4.615,0.299,8.4,-90.0,23.257,-4.665,0.299,8.4,-90.0,23.307,-4.715,0.304,8.4,-90.0,23.357,-4.765,0.304,8.4,-90.0,23.407,-4.815,0.304,8.4,-90.0,23.457,-4.865,0.304,8.4,-90.0,23.507,-4.915,0.304,8.4,-90.0,23.557,-4.965,0.304,8.4,-90.0,23.607,-5.015,0.299,8.4,-90.0,23.657,-5.065,0.299,8.4,-90.0,23.707,-5.115,0.304,8.4,-90.0,23.757,-5.165,0.304,8.4,-90.0,23.807,-5.215,0.304,8.4,-90.0,23.857,-5.265,0.304,8.4,-90.0,23.907,-5.315,0.304,8.4,-90.0,23.957,-5.365,0.304,8.4,-90.0,24.008,-5.415,0.304,8.4,-90.0,24.058,-5.465,0.299,8.4,-90.0,24.108,-5.515,0.299,8.4,-90.0,24.158,-5.565,0.299,8.4,-90.0,24.208,-5.615,0.299,8.4,-90.0,24.258,-5.665,0.299,8.4,-90.0,24.308,-5.715,0.299,8.4,-90.0,24.358,-5.765,0.299,8.4,-90.0,24.408,-5.815,0.299,8.4,-90.0,24.458,-5.865,0.299,8.4,-90.0,24.508,-5.915,0.299,8.4,-90.0,24.558,-5.965,0.299,8.4,-90.0,24.608,-6.015,0.299,8.4,-90.0,24.658,-6.065,0.299,8.4,-90.0,24.708,-6.115,0.299,8.4,-90.0,24.758,-6.165,0.299,8.4,-90.0,24.808,-6.215,0.299,8.4,-90.0,24.858,-6.266,0.299,8.4,-90.0,24.908,-6.316,0.299,8.4,-90.0,24.958,-6.365,0.299,8.4,-90.0,25.008,-6.416,0.299,8.4,-90.0,25.058,-6.466,0.299,8.4,-90.0,25.108,-6.516,0.299,8.4,-90.0,25.158,-6.566,0.299,8.4,-90.0,25.208,-6.616,0.299,8.4,-90.0,25.258,-6.666,0.299,8.4,-90.0,25.308,-6.716,0.299,8.4,-90.0,25.358,-6.766,0.299,8.4,-90.0,25.408,-6.816,0.299,8.4,-90.0,25.458,-6.866,0.299,8.4,-90.0,25.508,-6.916,0.299,8.4,-90.0,25.558,-6.966,0.299,8.4,-90.0,25.608,-7.016,0.299,8.4,-90.0,25.658,-7.066,0.299,8.4,-90.0,25.708,-7.116,0.299,8.4,-90.0,25.758,-7.166,0.299,8.4,-90.0,25.808,-7.216,0.299,8.4,-90.0,25.858,-7.266,0.299,8.4,-90.0,25.908,-7.316,0.299,8.4,-90.0,25.958,-7.366,0.299,8.4,-90.0,26.008,-7.416,0.299,8.4,-90.0,26.058,-7.466,0.299,8.4,-90.0,26.108,-7.516,0.299,8.4,-90.0,26.158,-7.566,0.299,8.4,-90.0,26.208,-7.616,0.299,8.4,-90.0,26.258,-7.666,0.299,8.4,-90.0,26.308,-7.716,0.299,8.4,-90.0,26.358,-7.766,0.299,8.4,-93.3,26.408,-7.814,0.299,8.388,-120.96,26.458,-7.844,0.299,8.35,-159.23,26.508,-7.85,0.299,8.3,-178.32,26.558,-7.85,0.299,8.25,180.0,26.608,-7.85,0.299,8.2,180.0],"L":26.6083,"ph":0.1941,"sw":{"c":"Handler_Step_Up","a":20.0283,"b":22.6883,"y":[0.0817,0.0443,0.0443,0.0471,0.0551,0.0634,0.0704,0.0742,0.0772,0.0801,0.0831,0.086,0.0864,0.081,0.0757,0.0716,0.0708,0.0717,0.0818,0.0953,0.1107,0.1262,0.1404,0.1436,0.147,0.1506,0.1544,0.1585,0.1627,0.1672,0.1719,0.1769,0.182,0.1803,0.1721,0.1638,0.1572,0.1519,0.148,0.1452,0.1437,0.1448,0.151,0.1662,0.1859,0.2078,0.2287,0.2461,0.2598,0.2651,0.2708,0.2769,0.2814,0.286,0.2903,0.2877,0.2856,0.2994]}},{"k":"turn","c":"Handler_Turn_Step","t0":69.569,"t1":70.622,"p":[-7.85,8.2],"yaw0":180.0,"yaw1":22.11}],"ev":[["arrive_Door_Wait_Outer",19.806],["outer_open_start",19.806],["outer_open_done",20.606],["arrive_W8",22.706],["outer_close_start",22.706],["cycle_amber_start",23.506],["light_green",25.206],["inner_open_start",25.506],["inner_open_done",26.306],["inner_close_start",27.673],["arrive_Sit_Start",29.885],["seated_helmet_off_marker",33.285],["helmet_on_marker_stand_start",36.285],["arrive_Door_Wait_Inner",42.085],["inner_open_start",42.085],["inner_open_done",42.885],["arrive_W8",44.463],["inner_close_start",44.463],["cycle_amber_start",45.263],["light_green",46.963],["outer_open_start",47.263],["outer_open_done",48.063],["outer_close_start",49.463],["arrive_Door_Wait_Outer",50.163],["arrive_W0",69.569]]};
const BRK = { ok: false, err: [], lock: QD.get('footlock') === '1',   // corner foot lock: 2 tries (EM rule) both slid MORE than the plain path (0.44 / 0.50 m vs 0.37 m), so it is OFF; ?footlock=1 = try 2 for review
  t: 0, fix: null, O: new THREE.Vector2(), pl: [null, null], hMin: [0, 0], leg: -1, clip: '', ct: 0, k: { outer: 0, inner: 0 } };
const BR_URL = { room: '../qa3d-next/models/breakroom_v1c_dc34e0e7.glb?v=dc34e0e7', handler: '../qa3d-next/models/cargo_handler_breakroom_v3d_f2308580.glb?v=f2308580',
  helmet: '../qa3d-next/models/breakroom_helmet_table_1aee7cef.glb?v=1aee7cef', step: '../qa3d-next/models/breakroom_pad_step_723dcf79.glb?v=723dcf79' };
const BR_HOME = [13.7, 0.205, 6.3];   // Receiver_Home pad-local (Breakroom 12.2, 0, 7.2 + 1.5, 0, -0.9): Sit / Seated_Idle / Stand play parked here, yaw 0 (root offsets are in the clips)
const brSS = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const brLerpA = (a, x) => { const f = clamp(x, 0, a.length - 1), i = Math.min(Math.floor(f), a.length - 2); return a[i] + (a[i + 1] - a[i]) * (f - i); };
function brDense(d, s) {   // d = flat [s, x, y, z, yaw]*: linear at s (yaw unwrapped)
  const n = d.length / 5; let lo = 0, hi = n - 1; if (s <= d[0]) hi = 0; else if (s >= d[(n - 1) * 5]) lo = hi = n - 1; else while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m * 5] <= s) lo = m; else hi = m; }
  if (lo === hi) return [d[lo * 5 + 1], d[lo * 5 + 2], d[lo * 5 + 3], d[lo * 5 + 4]];
  const a = lo * 5, b = hi * 5, u = (s - d[a]) / (d[b] - d[a] || 1); let dy = d[b + 4] - d[a + 4]; dy -= Math.round(dy / 360) * 360;
  return [d[a + 1] + (d[b + 1] - d[a + 1]) * u, d[a + 2] + (d[b + 2] - d[a + 2]) * u, d[a + 3] + (d[b + 3] - d[a + 3]) * u, d[a + 4] + dy * u];
}
function brWalkS(L, tau) {   // smooth trapezoid (cruise 1.4 m/s, 0.4 s accel / decel, v = vmax * smoothstep): exact integral, as motion.py Builder.walk
  const V = 1.4, A = 0.4, D = L.t1 - L.t0, f = (u) => V * A * (u * u * u - u * u * u * u / 2);
  if (tau <= 0) return 0; if (tau >= D) return L.L; if (tau < A) return f(tau / A); if (tau > D - A) return L.L - f((D - tau) / A); return V * (A / 2 + tau - A);
}
(function brPrep() {   // y for the parked legs (turn / wait) = the neighbour leg's end / start y
  const Ls = BR_PATH.legs, endY = (L) => L.ry ? L.ry[L.ry.length - 1] : L.d ? L.d[L.d.length - 3] : null, startY = (L) => L.ry ? L.ry[0] : L.d ? L.d[2] : null;
  Ls.forEach((L, i) => { if (L.p) { const a = i > 0 ? endY(Ls[i - 1]) : null; L.y = a != null ? a : startY(Ls[i + 1]) || 0; } });
  const ev = (n) => BR_PATH.ev.filter(e => e[0] === n).map(e => e[1]);
  BRK.doorEv = { outer: ev('outer_open_start').map((t, i) => [t, ev('outer_close_start')[i]]), inner: ev('inner_open_start').map((t, i) => [t, ev('inner_close_start')[i]]) };
  BRK.amber = ev('cycle_amber_start').map((t, i) => [t, ev('light_green')[i]]); BRK.green = ev('light_green');
})();
function brLegAt(t) { const Ls = BR_PATH.legs; for (let i = 0; i < Ls.length; i++) if (t < Ls[i].t1) return i; return Ls.length - 1; }
function brPose(i, t) {   // leg i at loop time t: root [x, y, z, yaw°] + clip + clip time
  const L = BR_PATH.legs[i], tau = clamp(t - L.t0, 0, L.t1 - L.t0);
  if (L.k === 'walk') { const s = brWalkS(L, tau), p = brDense(L.d, s), w = L.sw;
    if (w && s >= w.a && s <= w.b) { const ct = (s - w.a) / 1.4; return { r: [p[0], brLerpA(w.y, ct * 30), p[2], p[3]], c: w.c, ct, step: true }; }
    return { r: p, c: L.c, ct: ((L.ph + s / 1.4) % 1 + 1) % 1 }; }
  if (L.k === 'ramp') { const f = tau * 30, s = brLerpA(L.rs, f), p = brDense(L.d, s); return { r: [p[0], brLerpA(L.ry, f), p[2], p[3]], c: L.c, ct: tau }; }
  if (L.k === 'turn') { const u = tau / (L.t1 - L.t0); let dy = L.yaw1 - L.yaw0; dy -= Math.round(dy / 360) * 360; return { r: [L.p[0], L.y, L.p[1], L.yaw0 + dy * brSS(u)], c: L.c, ct: u * 0.8 }; }
  if (L.k === 'wait') return { r: [L.p[0], L.y, L.p[1], L.yaw], c: L.c, ct: tau };
  return { r: BR_HOME.concat(0), c: L.c, ct: tau, park: true };   // sit / seated / stand
}
const brDoorK = (spans, t) => { let k = 0; for (const [o, c] of spans) k = Math.max(k, t < c ? brSS((t - o) / 0.8) : 1 - brSS((t - c) / 0.8)); return k; };
function brStep(t, dt) {   // pose the whole room at loop time t (dt only drives the foot-lock decay)
  if (!BRK.ok) return; walkCollect(); const H = BRK.h; BRK.t = t;
  for (const n of ['outer', 'inner']) { const k = BRK.k[n] = brDoorK(BRK.doorEv[n], t), d = BRK.door[n]; d.o.position.x = d.x0 + 1.25 * k; }
  if (BRK.lamp) { let c = BRK.cIdle; for (const [a, b] of BRK.amber) if (t >= a && t < b) c = BRK.cIdle.clone().lerp(BRK.cAmber, 0.5 + 0.5 * Math.cos((t - a) * Math.PI * 2 / 0.75)); for (const g of BRK.green) if (t >= g && t < g + 1.4) c = BRK.cGreen; BRK.lamp.emissive.copy(c); BRK.lamp.color.copy(c); }
  const i = brLegAt(t), L = BR_PATH.legs[i], tau = t - L.t0; let P = brPose(i, t);
  if (BRK.fix == null && BRK.mode === 'post' && H.acts.Handler_Door_Wait) { const dw = H.acts.Handler_Door_Wait.getClip().duration; P = { r: P.r, c: 'Handler_Door_Wait', ct: BRK.post % dw, step: true }; }   // gc-crew: standing at his post through the lifts
  if (BRK.fix == null && BRK.mode === 'room' && H.acts.Handler_Seated_Idle) { const sd = H.acts.Handler_Seated_Idle.getClip().duration; P = { r: P.r, c: 'Handler_Seated_Idle', ct: BRK.seatT % sd, park: true, step: true }; }   // gc-crane2: seated idle loops (was frozen on frame 0)
  let prev = null; if (i > 0 && tau < 0.2 && !P.step && !P.park) { const Q = BR_PATH.legs[i - 1]; if (!/sit|seated|stand/.test(Q.k)) prev = brPose(i - 1, Q.t1 - 1e-4); }   // 0.2 s crossfade (not across the parked root frame)
  if (P.park && i > 0 && tau < 0.2 && /sit|seated|stand/.test(BR_PATH.legs[i - 1].k)) prev = brPose(i - 1, BR_PATH.legs[i - 1].t1 - 1e-4);
  const w = prev ? tau / 0.2 : 1;
  for (const n in H.acts) { const a = H.acts[n]; a.setEffectiveWeight(n === P.c ? w : prev && n === prev.c ? 1 - w : 0); }
  if (prev && prev.c === P.c) H.acts[P.c].setEffectiveWeight(1);
  H.acts[P.c].time = clamp(P.ct, 0, H.acts[P.c].getClip().duration - 1e-4); if (prev && prev.c !== P.c) H.acts[prev.c].time = clamp(prev.ct, 0, H.acts[prev.c].getClip().duration - 1e-4);
  H.mx.update(0); BRK.leg = i; BRK.clip = P.c; BRK.ct = P.ct;
  const R = H.root; R.position.set(P.r[0], P.r[1], P.r[2]); R.rotation.set(0, P.r[3] * Math.PI / 180, 0);
  const around = walkApplyObj('handler', R, L.k === 'walk' || L.k === 'ramp');   // gc-fix78: around bay / hold crates (after the path pose)
  if (around) { BRK.O.set(0, 0); BRK.pl = [null, null]; R.updateMatrixWorld(true); }
  else {
    if (L.k !== 'walk' || !BRK.lock) { BRK.O.set(0, 0); BRK.pl = [null, null]; }
    R.position.x += BRK.O.x; R.position.z += BRK.O.y; R.updateMatrixWorld(true);
    if (L.k === 'walk' && BRK.lock) brFootLock(P.r[1], dt); }
}
const _brV = new THREE.Vector3();
function brFootLock(y0, dt) {   // corner foot lock (try 2): the most recently planted foot (ankle ≤ its Walk_Loop low + 2 cm) is held where it landed; the root takes the correction
  // (offset O, ≤ 0.35 m), which bleeds back to the path at 1.5 /s; in double support the older foot is about to lift and is not held
  const H = BRK.h, R = H.root; let f0 = -1;
  for (let f = 0; f < 2; f++) { H.feet[f].getWorldPosition(_brV); const down = _brV.y - y0 <= BRK.hMin[f] + 0.02;
    if (!down) { BRK.pl[f] = null; continue; }
    if (!BRK.pl[f]) BRK.pl[f] = [_brV.x, _brV.z, BRK.t]; if (f0 < 0 || BRK.pl[f][2] > BRK.pl[f0][2]) f0 = f; }
  const ox = BRK.O.x, oz = BRK.O.y;
  if (f0 >= 0) { H.feet[f0].getWorldPosition(_brV); BRK.O.x += BRK.pl[f0][0] - _brV.x; BRK.O.y += BRK.pl[f0][1] - _brV.z; }
  BRK.O.multiplyScalar(Math.exp(-1.5 * Math.max(dt, 0))); const m = BRK.O.length(); if (m > 0.35) BRK.O.multiplyScalar(0.35 / m);
  const cx = BRK.O.x - ox, cz = BRK.O.y - oz; if (cx || cz) { R.position.x += cx; R.position.z += cz; R.updateMatrixWorld(true); }
}
// gc-crew (Jacob 10/31 3:40 PM rule, EM 08:42): the handler waits in the break room only while no loading is happening. The loop is no longer a
// free-running 70.6 s clock: its two halves are played on demand from cargo state. On duty (flatbed out / at the Dock / on the way or at the pad, a
// crane lift running, or the ship on the pad with crates in the bay to load) he plays the return half (stand → airlock → walk to his post, τ 36.285 →
// T) and holds at the post on Handler_Door_Wait through every lift. Off duty for BRD.off s he plays the outbound half (post → airlock → sit, τ 0 →
// 33.285) and loops Seated_Idle. Duty flipping mid-walk outside: he turns back at the same spot (the two outdoor walk legs are the same path,
// reversed: τ 0.4–19.806 ↔ 50.163–69.569); inside the room he finishes that leg first. Same GLB / clips / path; reload or a long gap snaps to the end state.
const BRD = { off: 3, wA: [0.4, 19.806], wB: [50.163, 69.569], sit: 29.885, seat: [33.285, 36.285], stand: 36.285, walkOut: 39.685 };
// gc-crane2 (Jacob 11/01 12:00, EM 12:02, GD rulings): the attendant's walk is now part of the cargo sim (S.cg.cr, saved), so live play, a reload and
// the away catch-up agree, and the pad crane waits for him. cr = { m: 'room' | 'out' | 'back', t0: game ms the walk started, u0: loop time τ at t0, o:
// game ms duty went off (0 = on) }. Duty (crDuty) starts when the loaded flatbed leaves the Refinery for the pad (not a Dock store run), or with anything
// already at the pad: the unload, a pad-crane lift, the ship on the pad with bay / Dock crates and hold room. Off for BRD.off s → he walks back in.
// He is at his post at crPostAt (out leg reaches τ T); the pad crane's lifts (unload / dock / hold) start only then (crAt in cgDecide; crNext wakes the
// sim at that time). Any lift the sim wants is a duty case, so he always comes out for it: no deadlock. Old saves / new games: on duty → already at the
// post (no wait), else seated. The outdoor walk legs (τ wA / wB) play BRS× (Walk_Loop phase follows the distance walked, so the feet keep up).
const BRS = 1.2, BRX = [BRD.wA[0], BRD.wA[1], BRD.wB[0], BRD.wB[1]];
const brRate = (u) => (u >= BRD.wA[0] && u < BRD.wA[1]) || (u >= BRD.wB[0] && u < BRD.wB[1]) ? BRS : 1;
const brNextB = (u) => { for (const b of BRX) if (b > u + 1e-9) return b; return Infinity; };
function brDur(u0, u1) { let s = 0, u = u0; while (u < u1 - 1e-9) { const e = Math.min(u1, brNextB(u)); s += (e - u) / brRate(u); u = e; } return s; }   // game s from τ u0 to u1
function brAdvU(u0, sec, uMax) { let u = u0, r = Math.max(0, sec); while (r > 1e-9 && u < uMax - 1e-9) { const e = Math.min(uMax, brNextB(u)), k = brRate(u), need = (e - u) / k; if (r >= need) { r -= need; u = e; } else { u += r * k; r = 0; } } return Math.min(u, uMax); }
function crDuty(c) { const f = c.fb, s = c.sh;
  if (f.st === 'unload' || c.pc.k) return true;
  if (((f.st === 'out' && !f.dk) || f.st === 'out2') && f.bed > 0) return true;   // loaded flatbed on its way to the pad (a Dock store run alone does not call him out)
  return s.st === 'pad' && !s.req && !mzCargoBlocked() && (c.bay > 0 || c.dk > 0) && holdN(c) < holdCap() && (c.autoLoad || c.ml > 0); }
function crGet(c) { let r = c.cr;
  if (!r || typeof r !== 'object' || !/^(room|out|back)$/.test(r.m) || !isFinite(r.t0) || !isFinite(r.u0)) r = c.cr = crDuty(c) ? { m: 'out', t0: c.t, u0: BR_PATH.T, o: 0 } : { m: 'room', t0: c.t, u0: BRD.seat[0], o: 0 };
  if (!(r.o >= 0)) r.o = 0; return r; }
const crTau = (r, t) => r.m === 'room' ? BRD.seat[0] : brAdvU(r.u0, (t - r.t0) / 1000, r.m === 'out' ? BR_PATH.T : BRD.seat[0]);
const crPostAt = (r) => r.t0 + brDur(r.u0, BR_PATH.T) * 1000;
const crAt = (c, t) => { const r = crGet(c); return r.m === 'out' && t >= crPostAt(r) - 1; };   // at his post (1 ms float slack)
function crSync(c, t) { const r = crGet(c), d = crDuty(c), T = BR_PATH.T;
  if (r.m === 'back' && !d) { const tS = r.t0 + brDur(r.u0, BRD.seat[0]) * 1000; if (t >= tS - 1) { r.m = 'room'; r.t0 = tS; r.u0 = BRD.seat[0]; } }
  if (d) { r.o = 0;
    if (r.m === 'room') { r.m = 'out'; r.t0 = t; r.u0 = BRD.stand; cgEv('crew_out', t); }
    else if (r.m === 'back') { const u = crTau(r, t), m0 = r.m;
      if (u < BRD.wA[0]) { r.m = 'out'; r.t0 = t; r.u0 = T; }   // still turning at the post
      else if (u < BRD.wA[1]) { r.m = 'out'; r.t0 = t; r.u0 = BRD.wB[0] + (BRD.wA[1] - u); }   // outdoors: turns back on the same path
      else if (u >= BRD.sit - 1e-6) { r.m = 'out'; r.t0 = t; r.u0 = BRD.stand; }   // at the chair: stands straight back up
      if (r.m !== m0) cgEv('crew_out', t, { turn: 1 }); } }   // (in the airlock / walking in: he reaches the chair first; crNext wakes the sim there)
  else { if (!r.o) r.o = t;
    if (r.m === 'out' && t >= r.o + BRD.off * 1000 - 1) { const u = crTau(r, t);
      if (u >= T - 1e-6) { r.m = 'back'; r.t0 = t; r.u0 = 0; cgEv('crew_back', t); }
      else if (u >= BRD.wB[0] - 1e-6) { r.m = 'back'; r.t0 = t; r.u0 = BRD.wA[1] - (u - BRD.wB[0]); cgEv('crew_back', t, { turn: 1 }); } } } }   // (inside: walks on to the outer door first)
function crNext(c, T) { const r = c.cr, t = c.t; if (!r) return;
  if (r.m === 'out') { const a = crPostAt(r); if (a > t) T(a);
    if (r.o) { const h = r.o + BRD.off * 1000; if (h > t) T(h); else { const w = r.t0 + brDur(r.u0, BRD.wB[0]) * 1000; if (w > t) T(w); } } }
  else if (r.m === 'back') { const a = r.t0 + brDur(r.u0, BRD.sit) * 1000, b = r.t0 + brDur(r.u0, BRD.seat[0]) * 1000; if (a > t) T(a); else if (b > t) T(b); } }
BRK.mode = ''; BRK.tau = 0; BRK.post = 0; BRK.seatT = 0; BRK.atPost = 0;
function brDuty(c = S.cg) { BRK.pk = c.pc.k || c.fb.st; return crDuty(c); }
function brTick() {                    // the visual follows the sim's cr at the game clock: returns the loop time to pose
  const c = S.cg, r = crGet(c), now = nowMs(), T = BR_PATH.T, u = crTau(r, now); BRK.duty = brDuty(c);
  BRK.mode = r.m === 'out' ? (u >= T - 1e-6 ? 'post' : 'out') : r.m; BRK.tau = u; BRK.atPost = r.m === 'out' ? crPostAt(r) : 0;
  if (r.m === 'room') BRK.seatT = Math.max(0, now - r.t0) / 1000;
  if (BRK.mode === 'post') BRK.post = Math.max(0, now - BRK.atPost) / 1000;
  return BRK.mode === 'post' ? T - 1e-4 : r.m === 'room' ? BRD.seat[0] + 1 : u;
}
function updBreakroom(dt) { if (!BRK.ok) return;
  if (WK.ready && wkCmBusy(nowMs())) { const t = BRK.fix != null ? BRK.fix : brTick(); brHelmet(); brPuff(t); return; }
  const t = BRK.fix != null ? BRK.fix : brTick(); brStep(t, dt); brHelmet(); brPuff(t); }
// gc-crane2 helmet (no new art): the helmet GLB on the table is the helmet. Seated (room) it rests on the table; from the stand-start marker (τ 36.285)
// until the seated marker (τ 33.285) on the way back it rides on C2_Head (fit once at bind from the rest pose, visor forward).
function brHelmet() { const M = BRK.helm; if (!M) return; const on = BRK.fix != null ? !(BRK.t >= BRD.seat[0] && BRK.t < BRD.stand) : BRK.mode !== 'room';
  if (on === M.on) return; M.on = on;
  if (on) { M.head.add(M.node); M.node.position.copy(M.hp); M.node.quaternion.copy(M.hq); M.node.scale.copy(M.hs); }
  else { M.par.add(M.node); M.node.position.copy(M.p0); M.node.quaternion.copy(M.q0); M.node.scale.copy(M.s0); } }
// gc-crane2 air puff (code only): a ~1.2 s burst of soft grey sprites venting sideways out of both side walls of the airlock annex (pad-local x 9.9 / 12.8, at
// the airlock's z 8.8-10.8) at the start of each airlock cycle (amber: τ 23.506 in, 45.263 out). One THREE.Points of 2×BRP.n sprites, buffers allocated once.
const BRP = { n: 18, dur: 1.2, y: 1.55, z: 9.75, x: [9.82, 12.88], obj: null, act: false };
function brPuffMake(grp) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.4, 'rgba(255,255,255,0.55)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  const N = BRP.n * 2, pos = new Float32Array(N * 3), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ map: new THREE.CanvasTexture(cv), color: 0xe6ecf2, size: 0.6, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
  const o = new THREE.Points(geo, mat); o.name = 'BR_AirPuff'; o.frustumCulled = false; o.visible = false; o.renderOrder = 5; grp.add(o);
  const v = new Float32Array(N * 4); let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;   // seeded: same burst every cycle
  for (let i = 0; i < N; i++) { const s = i < BRP.n ? -1 : 1; v[i * 4] = s * (1.3 + 1.3 * rnd()); v[i * 4 + 1] = 0.2 + 0.7 * rnd() - 0.25; v[i * 4 + 2] = (rnd() - 0.5) * 1.1; v[i * 4 + 3] = 0.25 * rnd(); }
  BRP.obj = o; BRP.pos = pos; BRP.v = v; BRP.mat = mat; }
function brPuff(t) { if (!BRP.obj) return; let a = -1; for (const [s] of BRK.amber) if (t >= s && t < s + BRP.dur) a = t - s;
  const on = a >= 0; BRK.puff = on ? +a.toFixed(2) : 0; if (!on) { if (BRP.act) { BRP.obj.visible = false; BRP.act = false; } return; }
  BRP.act = true; BRP.obj.visible = true; const N = BRP.n * 2, P = BRP.pos, V = BRP.v, u = a / BRP.dur;
  for (let i = 0; i < N; i++) { const e = Math.max(0, a - V[i * 4 + 3]), d = e * (1 - 0.35 * e);   // decelerating burst
    P[i * 3] = BRP.x[i < BRP.n ? 0 : 1] + V[i * 4] * d; P[i * 3 + 1] = BRP.y + V[i * 4 + 1] * d; P[i * 3 + 2] = BRP.z + V[i * 4 + 2] * d; }
  BRP.obj.geometry.attributes.position.needsUpdate = true; BRP.mat.opacity = 0.9 * Math.pow(1 - u, 1.3) * Math.min(1, a / 0.08); BRP.mat.size = 0.7 + 1.8 * u; }
function brkLoad() {
  const grp = new THREE.Group(); grp.name = 'Breakroom_Pad'; grp.position.set(PX, 0, 0); BRK.grp = grp; const got = {};
  const done = () => { if (!got.room || !got.handler || !got.helmet || !got.step) return;
    try { brkBind(got); scene.add(grp); BRK.ok = true; BRK.t0 = nowMs() / 1000; updBreakroom(0); } catch (e) { BRK.err.push('bind: ' + e.message); console.warn('break room bind failed', e); } };
  for (const k in BR_URL) loader.load(BR_URL[k], (g) => { got[k] = g; done(); }, undefined, (e) => { BRK.err.push(k + ': load'); console.warn('break room ' + k + ' failed to load', e); });
}
function brkBind(G) {
  const grp = BRK.grp;
  for (const k of ['room', 'helmet', 'step']) { const o = G[k].scene; o.name = 'BR_' + k; o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); grp.add(o); }
  const room = G.room.scene; BRK.door = {};
  for (const [n, nm] of [['outer', 'Breakroom_Airlock_Outer'], ['inner', 'Breakroom_Airlock_Inner']]) { const o = room.getObjectByName(nm); if (!o) throw new Error(nm + ' missing'); BRK.door[n] = { o, x0: o.position.x }; }
  BRK.glass = room.getObjectByName('Breakroom_Airlock_Outer_Glass'); if (!BRK.glass || !BRK.door.outer.o.getObjectById(BRK.glass.id)) throw new Error('outer glass is not under the outer leaf');
  const lamp = room.getObjectByName('Breakroom_Airlock_Light'); BRK.lamp = null;
  if (lamp) lamp.traverse(m => { if (m.isMesh && !BRK.lamp && m.material) { m.material = m.material.clone(); BRK.lamp = m.material; } });
  BRK.cIdle = new THREE.Color('#eef6ff'); BRK.cAmber = new THREE.Color('#ffb340'); BRK.cGreen = new THREE.Color('#5cff8a');
  if (BRK.lamp && !BRK.lamp.emissive) BRK.lamp = null;
  const hs = G.handler.scene, root = hs.getObjectByName('Crew_2'); if (!root) throw new Error('Crew_2 missing');
  hs.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } }); grp.add(hs);
  const mx = new THREE.AnimationMixer(hs), acts = {}; for (const c of G.handler.animations) { const a = mx.clipAction(c); a.play(); a.setEffectiveWeight(0); acts[c.name] = a; }
  for (const L of BR_PATH.legs) { if (!acts[L.c]) throw new Error('clip ' + L.c + ' missing'); if (L.sw && !acts[L.sw.c]) throw new Error('clip ' + L.sw.c + ' missing'); }
  const feet = ['C2_Foot_L', 'C2_Foot_R'].map(n => { const b = hs.getObjectByName(n); if (!b) throw new Error(n + ' missing'); return b; });
  BRK.h = { scene: hs, root, mx, acts, feet };
  // gc-crane2 helmet fit (rest pose, before any mixer update): helmet centred over the head mesh, its bottom 1 cm above the head mesh's bottom, visor to the handler's +Z
  { const head = hs.getObjectByName('C2_Head'), hm = hs.getObjectByName('Cargo_Head'), hn = G.helmet.scene.getObjectByName('Breakroom_Helmet_Table');
    if (head && hm && hm.geometry && hn && hn.isMesh) { hs.updateMatrixWorld(true);
      const Bh = new THREE.Matrix4().copy(root.matrixWorld).invert().multiply(head.matrixWorld);
      hm.geometry.computeBoundingBox(); hn.geometry.computeBoundingBox(); const hb = hm.geometry.boundingBox, nb = hn.geometry.boundingBox;
      const tg = new THREE.Matrix4().makeTranslation((hb.min.x + hb.max.x) / 2, hb.min.y + 0.01, (hb.min.z + hb.max.z) / 2).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2))   // visor (helmet −X) → the handler's face (+Z)
        .multiply(new THREE.Matrix4().makeTranslation(-(nb.min.x + nb.max.x) / 2, -nb.min.y, -(nb.min.z + nb.max.z) / 2));
      const L = Bh.invert().multiply(tg), hp = new THREE.Vector3(), hq = new THREE.Quaternion(), hsc = new THREE.Vector3(); L.decompose(hp, hq, hsc); hn.frustumCulled = false;
      BRK.helm = { node: hn, head, par: hn.parent, p0: hn.position.clone(), q0: hn.quaternion.clone(), s0: hn.scale.clone(), hp, hq, hs: hsc, on: false };
    } else BRK.err.push('helmet: no separate helmet node, skipped'); }
  brPuffMake(grp);
  const W = acts.Handler_Walk_Loop; for (const a of Object.values(acts)) a.setEffectiveWeight(0); W.setEffectiveWeight(1); root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
  BRK.hMin = [9, 9]; for (let f = 0; f < 30; f++) { W.time = f / 30; mx.update(0); root.updateMatrixWorld(true); for (let j = 0; j < 2; j++) BRK.hMin[j] = Math.min(BRK.hMin[j], feet[j].getWorldPosition(_brV).y); }
  BRK.step = brStep; window.__ps3d.br = BRK; WK.brReady = true; wkTryBind();
}
function padLoaded(g) {
  const o = g.scene; o.name = 'LaunchPad_Art'; o.position.set(PX, 0, 0);
  o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } if (/^Tier_\d+/.test(n.name) || (n.userData && n.userData.hidden_by_default)) n.visible = false; });
  if (TRAIL_ON) { const ru = o.getObjectByName('Road_UTurn'); if (ru) ru.visible = false; }   // the trail's pad U-turn replaces the road piece
  for (const n of ['Crane', 'Slew', 'Trolley', 'Hoist', 'Hook', 'Ship_Placeholder', 'Cargo_Door', 'Hold_Door', 'Truck_Stop', 'Receiver_Spot', 'Receiver_Home', 'Bay_Slot_12', 'Hold_10'])
    if (!o.getObjectByName(n)) throw new Error('pad marker ' + n + ' missing');
  scene.add(o); o.updateMatrixWorld(true);
  // the ship rig: hull + cargo door + door shelf + hold slots move together on launch / landing
  const hull = o.getObjectByName('Ship_Placeholder'), rig = new THREE.Group(); rig.name = 'Ship_Rig'; rig.position.copy(hull.position); o.add(rig); rig.updateMatrixWorld(true);
  for (const n of ['Ship_Placeholder', 'Cargo_Door', 'Hold_Door', ...Array.from({ length: CG.holdCap }, (_, i) => 'Hold_' + String(i + 1).padStart(2, '0'))]) rig.attach(o.getObjectByName(n));
  { const mid = o.getObjectByName('Crate_Drop_Hold_Mid'); if (mid) rig.attach(mid); }   // mid-door entrance (just inside the open sill); rides with the hull
  rig.traverse(m => { if (m.isMesh) m.frustumCulled = false; });
  try { const prep = shipSkirtPrep(o, rig); cg3.cockpit = prep.cw; window.__ps3d.cockpit = prep.cw;
    loader.load(prep.url, (gs) => { try { shipSkirtLoaded(gs, prep); vfxLoad(prep); } catch (e) { console.warn('aft skirt bind failed', e); } }, undefined, (e) => console.warn('aft skirt failed to load', e));
  } catch (e) { console.warn('detailed ship prep failed (plain hull stays)', e); }
  const crane = o.getObjectByName('Crane'); crane.traverse(m => { if (m.isMesh) m.frustumCulled = false; });
  { const bx = new THREE.Box3().setFromObject(crane), cb = crane.getWorldPosition(new THREE.Vector3());   // pad load camera: PC-1 at its GLB rest (Slew 0 = jib along +X)
    cg3.pcRest = { tip: bx.max.x - cb.x, cj: cb.x - bx.min.x, top: bx.max.y, hw: Math.max(bx.max.z - cb.z, cb.z - bx.min.z, 1) };
    cg3.doorBox = new THREE.Box3().setFromObject(rig.getObjectByName('Cargo_Door')).translate(rig.getWorldPosition(new THREE.Vector3()).negate()); }   // shut, relative to the Ship_Rig origin (= Ship_Center)
  for (const n of ['Slew', 'Trolley', 'Hoist', 'Hook']) { const j = crane.getObjectByName(n); j.userData.q0 = j.quaternion.clone(); }
  // swap the gray placeholder group (slab, bay, crane, ship, gauge) out
  scene.remove(cg3.pg); scene.remove(cg3.ship); if (phBox[PADI]) phBox[PADI] = null;
  cg3.pg = o; cg3.pc = crane; cg3.ship = rig; cg3.shipY0 = rig.position.y; cg3.padArt = o;
  const hd = rig.getObjectByName('Hold_Door'); cg3.holdDoor = hd.position.clone(); cg3.holdDoorYaw = new THREE.Euler().setFromQuaternion(hd.quaternion, 'YXZ').y;
  // PC-1 heights from Art's poses (hook y = sheave − hoist − drop): rest / truck→bay carry at hoist 14.3 (hook 4.4), bay→hold carry at hoist 3.042 (hook 15.66)
  const cu = crane.userData; let poses = {}; try { poses = JSON.parse(cu.poses || '{}'); } catch (e) {}
  const hy = (L) => cu.sheave_y - L - cu.hook_drop_m; CPH.pad.hiUnload = hy(poses.pick_high ? poses.pick_high[2] : 14.3); CPH.pad.hiHold = hy(poses.hold_high ? poses.hold_high[2] : 3.042);
  // cargo door: open / close clips sampled from a 0..1 state (2.0 s each way)
  // door v2 (c404636f): the clips move the CHILDREN Cargo_Door_Panel (slats out + up) and Cargo_Tray (out + down to the sill); Cargo_Door itself never rotates,
  // so any track on the Cargo_Door node itself (the old hinge swing) is dropped here and nothing else in the code turns it
  const mx = new THREE.AnimationMixer(o), ca = {}, cdTr = [];
  for (const c of g.animations) if (/^cargo_door_(open|close)$/.test(c.name)) { const keep = c.tracks.filter(t => !/^Cargo_Door\./.test(t.name)); if (keep.length !== c.tracks.length) cdTr.push(c.name); c.tracks = keep; ca[c.name] = mx.clipAction(c); }
  if (ca.cargo_door_open) cg3.door = { mx, ca, k: 0, last: 0, cur: '' };
  cg3.hatchClips = (g.animations || []).filter((c) => /^crew_hatch_(open|close)$/.test(c.name));
  if (cg3.hatchClips.length) cg3.hatchMx = new THREE.AnimationMixer(rig);
  { const cd = rig.getObjectByName('Cargo_Door'), kids = ['Cargo_Door_Panel', 'Cargo_Tray'].filter(n => cd.getObjectByName(n));
    if (ca.cargo_door_open && kids.length) {   // open pose (clip end) for the load camera: panel parked up + tray out on the sill; then back to shut
      const a = ca.cargo_door_open; a.play(); a.time = a.getClip().duration; mx.update(0); rig.updateMatrixWorld(true);
      cg3.doorBoxOpen = new THREE.Box3().setFromObject(cd).translate(rig.getWorldPosition(new THREE.Vector3()).negate()); a.time = 0; mx.update(0); a.stop(); rig.updateMatrixWorld(true); }
    if (cg3.door && cd.getObjectByName('Cargo_Tray')) rideBind(rig, cd.getObjectByName('Cargo_Tray'), cg3.door);
    window.__ps3d.cargoDoor = { v2: kids.length === 2, kids, sillY: +cd.position.y.toFixed(3), droppedSelfTracks: cdTr, clips: Object.keys(ca) }; }
  shipHoldLoad(rig);
  const before = CPH.pad.unload.join() + CPH.pad.uturn.join(); padFromMarkers(o);
  window.__ps3d.padRouteChanged = before !== CPH.pad.unload.join() + CPH.pad.uturn.join();   // false: the defaults already are this GLB's markers
  if (cg3.rx) { const rv = findA(o, CARGO_ALIAS.receive); cg3.rx.root.position.copy(rv.getWorldPosition(new THREE.Vector3())); cg3.rx.root.quaternion.copy(rv.getWorldQuaternion(new THREE.Quaternion())); }
  stationObjs[PADI] = o; o.userData.camTarget = camTargetOf(o); o.userData.camOv = camOvFor(PAD_GLB); fitSite(PADI); padRoadCheck(); window.__ps3d.pad = o;
  accessLoad(rig);
  if (padUsesTower()) applyPadTower();
  applyControlTower();
  // --- gc/ship-upgrade (begin) ---
  loadShipUpgrade();
  // --- gc/ship-upgrade (end) ---
  applyPadMz();   // gc/mzcrew: ship tower from PAD_TOWER_LV, r2t2 from PAD_MZ_LV / ?mz=1
}
function shipHoldLoad(rig) {          // AA1 V1 hold Lv1 under Ship_Placeholder at Attach_Hold (rides launch / landing with the hull); a failed load just leaves the hull bare
  const hull = rig.getObjectByName('Ship_Placeholder'); if (!hull || Q.get('hold') === 'off') return;
  loader.load(HOLD_GLB, (g) => { const h = g.scene; h.name = 'Part_Hold'; h.position.fromArray(HOLD_ATTACH);
    h.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } });
    hull.add(h); h.updateMatrixWorld(true); cg3.hold = h; window.__ps3d.shipHold = { url: HOLD_GLB, parent: h.parent.name, at: HOLD_ATTACH, part: (h.children[0] && h.children[0].userData.part) || h.userData.part || '' };
  },
    undefined, (e) => console.warn('ship hold part failed to load (bare hull)', e));
}
function padDoorAt(k, n) {             // ca-cargoride: the door at a pose set from game time (the ride's close), sampled on clip n
  const D = cg3.door, a = D.ca[n] || D.ca.cargo_door_open; if (!D.ca[n]) n = 'cargo_door_open'; D.k = k; D.last = performance.now();
  if (D.cur !== n) { D.mx.stopAllAction(); a.play(); D.cur = n; } a.time = (n === 'cargo_door_open' ? k : 1 - k) * a.getClip().duration; D.mx.update(0);
}
function padDoorWant(c) {              // animation only: when the cargo tray should be open. Does not start/stop lifts, money, or crate counts.
  const s = c && c.sh;
  if (!s || s.st !== 'pad') return false;
  if (mzCargoBlocked()) return false;   // Lv20+ stacked: no open tray / crane load
  if (shipUpgradeBusy(S)) return false;   // gc/ship-upgrade: no open tray while the hull is off the pad
  if (c.rd) return true;               // crate riding in
  if (pcHold(c.pc && c.pc.k)) return true;   // mid hold/dock lift — hook needs the open tray
  if (holdN(c) >= holdCap()) return false;
  // Auto-load (or a queued LOAD 1 CRATE) keeps the door open between lifts, as designed 11/2.
  // Turning AUTO LOAD off with nothing queued should restore the closed/stowed tray.
  return !!(c.autoLoad || (c.ml || 0) > 0) && (c.bay > 0 || c.dk > 0);
}
function padDoor(open, sec = 2) {      // 2.0 s each way; open while PC-1 is on a bay→hold lift (the shelf takes the box), closes after (ca-cargoride: 1 s reopen after a ride)
  const D = cg3.door, now = performance.now(), dt = D.last ? Math.min(.25, (now - D.last) / 1000) * SPD : 0; D.last = now;   // × SPD: the door keeps pace with the lift it serves (QA ts; 1 = unchanged)
  const k0 = D.k; D.k = clamp(D.k + (open ? dt : -dt) / sec, 0, 1); if (D.k === k0 && D.cur) return;
  const n = open || !D.ca.cargo_door_close ? 'cargo_door_open' : 'cargo_door_close', a = D.ca[n], dur = a.getClip().duration;
  if (D.cur !== n) { D.mx.stopAllAction(); a.play(); D.cur = n; }
  a.time = n === 'cargo_door_open' ? D.k * dur : (1 - D.k) * dur; D.mx.update(0);
}
function cartSwap(oldO, newO) { if (oldO && oldO.parent) oldO.parent.remove(oldO); scene.add(newO); }
function loadCargoArt() {
  const L = (key, url, fn) => loader.load(url, (g) => { try { fn(g); CART.ok[key] = true; cgBind(); } catch (e) { CART.err.push(key + ': ' + e.message); console.warn('cargo art ' + key + ' bind failed (placeholder stays)', e); } },
    undefined, (e) => { CART.err.push(key + ': load'); console.warn('cargo art ' + key + ' failed to load (placeholder stays)', e); });
  L('fb05', '../qa3d-next/models/fb05_3b404b89.glb?v=3b404b89', (g) => { const o = g.scene; o.name = 'FB05_Art'; o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    o.traverse(m => { if (m.isMesh) { const ms = Array.isArray(m.material) ? m.material : [m.material]; if (ms.some(x => x && x.name === 'SHM_Glass_Clear')) m.castShadow = false; } });
    o.position.copy(cg3.fb.position); o.rotation.copy(cg3.fb.rotation); cartSwap(cg3.fb, o); cg3.fb = o; FBS.wx = null; });
  L('box', '../qa3d-next/models/he3_crate_lbl_cfc95657.glb?v=cfc95657', (g) => {   // ART-SWAP (EM 10/31): Art's labelled He-3 crate (art_next/crates he3_crate_lbl, md5 cfc95657…: "HE-3" stencil letters as geometry on the glow slot, 612 tris, SHM_Paint + SHM_GlowCyan, no textures = the same 2 instanced draws); was 'models/cargo_box_66a3a00c.glb?v=66a3a00c'
    const o = g.scene; o.updateMatrixWorld(true); const parts = [];
    o.traverse(m => { if (m.isMesh) { const im = new THREE.InstancedMesh(m.geometry, m.material, BOXN); im.name = 'CargoBoxes_' + (m.material.name || parts.length); im.castShadow = true; im.receiveShadow = true; im.count = 0;
      parts.push({ im, L: m.matrixWorld.clone() }); } });
    if (!parts.length) throw new Error('no box mesh');
    for (const b of cg3.boxParts) scene.remove(b.im); for (const b of parts) scene.add(b.im); cg3.boxParts = parts; cg3.boxRoot = o; });
  L('crane', CRANE.url, (g) => { const o = g.scene; o.name = 'Crane_Refinery_Art'; o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } });
    if (!o.getObjectByName('Slew') || !o.getObjectByName('Hook')) throw new Error('crane joints missing');
    o.position.set(RX + CPH.ref.crane[0], 0, CPH.ref.crane[1]); cartSwap(cg3.rc, o); cg3.rc = o; if (cg3.pal) { scene.remove(cg3.pal); cg3.pal = null; }   // the pallet is in the crane GLB
    let artPad = null; o.traverse(n => { if (!artPad && PALLET_PAD.re.test(n.name)) artPad = n; }); cg3.artPad = !!artPad; if (artPad && cg3.pad) { scene.remove(cg3.pad); cg3.pad.geometry.dispose(); cg3.pad = null; } cgPad(); });
  if (Q.get('launchpad') !== 'gray') L('pad', PAD_GLB, (g) => padLoaded(g));
  brkLoad();   // ca-breakroom: the break room + Cargo Handler (pad-local group; independent of the pad GLB)   // ?launchpad=gray keeps the gray placeholder pad (same markers)
  L('receiver', 'models/receiver_8c49ee31.glb?v=8c49ee31', (g) => { const o = g.scene; o.name = 'Receiver_Art'; o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; } });
    const mx = new THREE.AnimationMixer(o), acts = {}; for (const c of g.animations) acts[c.name] = mx.clipAction(c);
    for (const n of ['walk_out', 'guide', 'check_in', 'walk_back']) if (!acts[n]) throw new Error('clip ' + n + ' missing');
    cg3.pg.updateMatrixWorld(true); const rv = findA(cg3.pg, CARGO_ALIAS.receive), p = rv.getWorldPosition(new THREE.Vector3()), q = rv.getWorldQuaternion(new THREE.Quaternion());
    o.position.copy(p); o.quaternion.copy(q);   // Receive_Point at the bay (faces +Z: the flatbed on the z 13 lane); Home_Point = (−3, −1.5) from it
    cartSwap(cg3.astro, o); cg3.astro = o; cg3.rx = { root: o, mx, acts, cur: '' }; });
}
function rxPose(c, t, ap) {           // Receiver clips are sampled from S.cg timestamps (no drift, right after reloads/catch-up): walk_out 4.0 → guide loop → check_in 2.0 → walk_back 4.4
  const X = cg3.rx, a = c.as, el = (t - a.t0) / 1000; let n, x;
  if (a.st === 'walk_out') { n = 'walk_out'; x = el; }
  else if (a.st === 'walk_back') { n = 'walk_back'; x = el; }
  else if (a.st === 'ready') { if (ap === 'check_in') { n = 'check_in'; x = (t - c.pc.t0) / 1000 - (pcSec('unload') - CG.checkSec); } else { n = 'guide'; x = el % X.acts.guide.getClip().duration; } }
  else { n = 'walk_out'; x = 0; }         // home: walk_out frame 0 = walk_back's last frame (at the Home_Point)
  const act = X.acts[n], d = act.getClip().duration; x = clamp(x, 0, d - 1e-3);
  if (X.cur !== n) { X.mx.stopAllAction(); act.play(); act.setEffectiveWeight(1); X.cur = n; }
  act.time = x; X.mx.update(0);
}
function updCargo() {
  if (!cg3.fb || !FB.kOut) return; const c = S.cg, t = nowMs(); brFrame(c, t);
  fbPoseAt(c, t, FBS); const fb = cg3.fb; fb.position.set(FBS.x, 0, FBS.z); fb.rotation.set(0, FBS.yaw, 0); fb.updateMatrixWorld(true);
  if (FBS.wx !== null) { const dx = FBS.x - FBS.wx, dz = FBS.z - FBS.wz; if (Math.hypot(dx, dz) < 20) FBS.wa += (dx * Math.cos(FBS.yaw) - dz * Math.sin(FBS.yaw)) / cg3.wheelR; }   // roll by real distance
  FBS.wx = FBS.x; FBS.wz = FBS.z;
  if (cg3.wheelNodes) for (const w of cg3.wheelNodes) w.b.quaternion.copy(w.q0).multiply(_cq2.setFromAxisAngle(_X, FBS.wa));
  else if (cg3.wheels) { const W = cg3.wheels; fb.userData.wheelPos.forEach((p, i) => { _cq.setFromAxisAngle(_cv.set(0, 0, 1), -FBS.wa); W.setMatrixAt(i, _cm.compose(_cp.set(p[0], p[1], p[2]), _cq, _cs)); }); W.instanceMatrix.needsUpdate = true; }
  // ship
  const s = c.sh, sh = cg3.ship, pp = CPH.pad; let sy = cg3.shipY0 != null ? cg3.shipY0 : pp.padTop, vis = true;
  // Lv10+ tower: the hull sits on Ship_Track (y 9.6) or the booster Ship_Seat. followShip /
  // mzPlaceStackedShip pose it, but this function used to run after and write shipY0 (0),
  // dropping the ship 9.6 m and leaving the S6 cab hanging off the tapered upper hull.
  const towerSeat = typeof padTowerWanted === 'function' && padTowerWanted() && MZ && MZ.T && MZ.T.ready;
  const towerBase = towerSeat ? ((typeof mzStackOn === 'function' && mzStackOn() && (s.st === 'launch' || s.st === 'land')) ? mzShipSeatY() : mzShipMountY()) : sy;
  if (towerSeat) sy = towerBase;
  if (s.st === 'launch') { const u = clamp((t - s.t0) / (shipDur(CG.launchSec, s) * 1000), 0, 1); sy += 160 * u * u * u; }
  else if (s.st === 'away') vis = false;
  else if (s.st === 'land') { const u = clamp((t - s.t0) / (shipDur(CG.landSec, s) * 1000), 0, 1); sy += 160 * (1 - u) ** 3; }
  const gearAlt = sy - (towerSeat ? towerBase : (cg3.shipY0 != null ? cg3.shipY0 : pp.padTop));
  // --- gc/ship-upgrade (begin) ---  skip pad y-write while the hull is attached to Ship_Seat
  if (SU.T.carrying) { sh.visible = true; updGear(s, t, 0); sh.updateMatrixWorld(true); updVfx(c, t); }
  else if (towerSeat && s.st !== 'launch' && s.st !== 'away' && s.st !== 'land') {
    sh.visible = vis; updGear(s, t, 0); sh.updateMatrixWorld(true); updVfx(c, t);
  }
  else { sh.visible = vis; sh.position.y = sy; updGear(s, t, gearAlt); sh.updateMatrixWorld(true); updVfx(c, t); }
  if (towerSeat) mzSyncPadCargo();
  // --- gc/ship-upgrade (end) ---
  cg3.fuelFill.scale.y = Math.max(.01, 5.9 * fuelAt(t));
  // astronaut
  const ap = astroPhase(c, t), as = cg3.astro, H = cg3.home, Rv = cg3.receive; let ax, az, ay = 0, ayaw;
  if (cg3.rx) rxPose(c, t, ap); else {
  if (c.as.st === 'walk_out' || c.as.st === 'walk_back') { const out = c.as.st === 'walk_out', u = fss((t - c.as.t0) / ((out ? CG.walkOutSec : CG.walkBackSec) * 1000)); const A = out ? H : Rv, B = out ? Rv : H;
    ax = lerp(A.x, B.x, u); az = lerp(A.z, B.z, u); ay = .12 * Math.abs(Math.sin(u * Math.PI * 6)); ayaw = Math.atan2(-(B.z - A.z), B.x - A.x); }
  else if (c.as.st === 'ready') { ax = Rv.x; az = Rv.z; ayaw = Math.PI / 2 * -1; if (ap === 'check_in') ay = .05 * Math.sin(t / 90); }   // faces the bed (+z)
  else { ax = H.x; az = H.z; ayaw = Math.PI / 2 * -1; }
  as.position.set(ax, ay, az); as.rotation.y = ayaw; }
  // cranes + boxes
  nBox = 0; const RC = cg3.RC, PC = cg3.PC, now = t;
  if (BR.bones) for (let k = 0; k < 3; k++) if (BR.vis[k]) boxAtM(BR.m[k]);   // ca-cratefix: bridge boxes = the labelled cargo crate (was the bridge GLB's baked old box)
  const restR = { a: polar(RC, RC.pick).a + CPH.ref.rest[0], r: 3 }, restP = { a: polar(PC, PC.drop).a, r: PC.glb ? 6 : 5 };
  let ready = c.ref.length;             // the pallet shows every box on it (sealing ones included): up to palletCap, 2 layers of 4
  if (BRC.on && c.brQ) ready = brShown(c, t);   // bridge cargo: only crates whose box has reached the turntable (the rest are on the bridge)
  const pad = BRC.on && BR.hOk && brPad(c, t); if (pad) { ready = Math.max(0, ready - 1); boxAtM(BR.hold); }   // ca-bridgehold: the arrived box waits on the end pad
  for (let i = 0; i < Math.min(ready, 8); i++) boxAt(stackPos(i, _cp));
  let u = -1; if (c.rc) { u = (now - c.rc) / (refLoadSecNow() * 1000); if (BRC.on && c.rcP === 2 && BR.hOk) _pk.setFromMatrixPosition(BR.hold); else if (BRC.on && BR.pick && c.rcP) _pk.copy(BR.pick); else stackPos(ready, _pk); slotW(c.fb.bed, _dp); }   // its box still on the bridge: from the turntable
  const carryR = cranePose(RC, u, c.rc ? _pk : null, _dp, restR);
  if (c.rc && u >= 0) { if (u < .3 && c.rcP === 2 && BR.hOk) boxAtM(BR.hold); else boxAt(u < .3 ? _pk : carryR ? _hw.copy(RC.hookW).setY(RC.hookW.y - BOXP.hookY) : _dp); }   // ca-bridgehold: on the pad until hooked
  for (let i = 0; i < (c.fb.st === 'dock' ? 0 : c.fb.bed); i++) boxAt(slotW(i, _cp), FBS.yaw);   // at the Dock stop dockFrame draws the bed boxes
  dockFrame(c, now);
  for (let i = 0; i < c.bay; i++) boxAt(bayPos(i, _cp));
  if (vis) for (let i = 0; i < s.hold; i++) boxAt(_cp.copy(cg3.holds[i]).applyMatrix4(sh.matrixWorld), cg3.holdYaw[i]);
  let v = -1, P = null;
  if (c.pc.k) { v = pcU(c.pc, now);   // ca-dock 'dock': picked at the next free bay slot (placeholder for the Dock feed)
    if (c.pc.k === 'unload') { slotW(c.fb.bed, _pk); bayPos(c.bay, _dp); } else { bayPos(c.bay, _pk); _dp.copy(RDT.tray ? RDT.seat : cg3.holdDoor || cg3.holds[Math.min(holdN(c), Math.max(0, cg3.holds.length - 1))]).applyMatrix4(sh.matrixWorld); } P = _pk; }   // Art pad: onto the open door shelf (Hold_Door), lands in Hold_NN at the end
  const carryP = PC.hiUnload ? cranePose(PC, v, P, _dp, restP, pcHold(c.pc.k) ? PC.hiHold : PC.hiUnload, PC.hiUnload) : cranePose(PC, v, P, _dp, restP);
  if (cg3.door) { if (c.rd && !cg3.door.cur) cg3.door.k = 1; padDoor(padDoorWant(c)); }   // tray stays open across auto-load gaps; closes after the current lift/ride once auto-load is off (and no LOAD 1 queued)
  if (c.rd && vis) rideDraw(c, now, sh);
  const py0 = c.pc.k === 'unload' ? FBS.yaw : 0, py1 = c.pc.k === 'unload' ? 0 : cg3.holdDoor ? cg3.holdDoorYaw : cg3.holdYaw[holdN(c)] || 0;
  if (P && v >= 0) boxAt(v < .3 ? _pk : carryP ? _hw.copy(PC.hookW).setY(PC.hookW.y - BOXP.hookY) : _dp, carryYaw(v, py0, py1));
  for (const b of cg3.boxParts) { b.im.count = nBox; b.im.instanceMatrix.needsUpdate = true; if (nBox) b.im.computeBoundingSphere(); }   // culled with the camera off-site
  walkCollect();
  if (cg3.astro) walkApplyObj('astro', cg3.rx ? cg3.rx.root : cg3.astro, true);
  window.__ps3d.cargoFrame = { boxes: nBox, astro: ap, oldRecv: OLD_RECV, rxClip: cg3.rx ? cg3.rx.cur : null, fb: FBS.ph, v: +FBS.v.toFixed(2), art: Object.keys(CART.ok).filter(k => CART.ok[k]) };
}
// ca-cargoride (Director 00:43): the crate the crane set on the open Cargo_Tray rides in ON the closing door: for the first CG.rideDoorSec of c.rd the door
// pose is a pure function of game time (cargo_door_close, 1 → 0, so a reload mid-ride resumes the same pose) and the crate is drawn tray-attached
// (tray world × RDT.off, the Hold_Door drop pose taken relative to the tray at the clip's open end). Then a code-only lift from the clip-end pose
// (RDT.p1/q1, tray shut) to Hold_NN. No Hold_Deck_Mid, no slide; the crate mesh is reused (instanced boxAtM), nothing is allocated per frame
const RDT = { tray: null, seat: new THREE.Vector3(), off: new THREE.Matrix4(), p1: new THREE.Vector3(), q1: new THREE.Quaternion(), s1: new THREE.Vector3(), pIn: new THREE.Vector3() }, RDQ = { n: -1, u: 0, ph: '', x: 0, y: 0, z: 0 };
const _rdP = new THREE.Vector3(), _rdQ = new THREE.Quaternion(), _rdH = new THREE.Quaternion(), _rdM = new THREE.Matrix4(), _rdI = new THREE.Matrix4();
function rideBind(rig, tray, D) {      // called once at pad load, rig at rest: tray-relative offset of the Hold_Door drop pose + the pose it ends at when the clip shuts
  const a = D.ca.cargo_door_open, c = D.ca.cargo_door_close;
  a.play(); a.time = a.getClip().duration; D.mx.update(0); rig.updateMatrixWorld(true);
  _rdI.copy(rig.matrixWorld).invert().multiply(tray.matrixWorld).invert();   // (rig⁻¹ · tray_open)⁻¹
  { const b = new THREE.Box3().setFromObject(tray), w = b.getCenter(new THREE.Vector3()); w.y = b.max.y; RDT.seat.copy(w).applyMatrix4(_rdM.copy(rig.matrixWorld).invert()); }   // PT1 01:02: seated ON the open tray (its top, centred), not the old shelf point
  _rdQ.setFromAxisAngle(_Y, cg3.holdDoorYaw); _rdM.compose(RDT.seat, _rdQ, _cs); RDT.off.multiplyMatrices(_rdI, _rdM);   // crate in tray space
  a.stop(); if (c) { c.play(); c.time = c.getClip().duration; } else { a.play(); a.time = 0; } D.mx.update(0); rig.updateMatrixWorld(true);
  _rdM.copy(rig.matrixWorld).invert().multiply(tray.matrixWorld).multiply(RDT.off); _rdM.decompose(RDT.p1, RDT.q1, RDT.s1);   // rig space, tray shut
  { const mid = rig.getObjectByName('Crate_Drop_Hold_Mid');   // just inside the open mid-door sill (level conveyor waypoint); fall back to shut-tray xz kept at seat height
    if (mid) { mid.updateWorldMatrix(true, false); RDT.pIn.copy(mid.getWorldPosition(_rdP)).applyMatrix4(_rdM.copy(rig.matrixWorld).invert()); }
    else RDT.pIn.set(RDT.p1.x, RDT.seat.y, RDT.p1.z);
    RDT.pIn.y = RDT.seat.y; }
  (c || a).stop(); a.play(); a.time = a.getClip().duration; D.mx.update(0); rig.updateMatrixWorld(true); RDT.box = new THREE.Box3().setFromObject(tray); RDT.drop = RDT.seat.clone().applyMatrix4(rig.matrixWorld); RDT.trayW = tray.getWorldPosition(new THREE.Vector3());
  a.time = 0; D.mx.update(0); a.stop(); rig.updateMatrixWorld(true); D.cur = ''; RDT.tray = tray; window.__ps3d.RDT = RDT;
}
function rideDoorK(c, now) { return 1; }   // Jacob 11/2: the door no longer carries the crate (it stays open while loading)
function rideDraw(c, now, sh) {
  const n = Math.min(c.rd.n, Math.max(0, cg3.holds.length - 1)), H = cg3.holds[n]; if (!H || !(RDT.tray || cg3.holdDoor)) return;   // pad rig not bound yet (a reload mid-ride, still loading)
  const u = clamp((now - c.rd.t0) / (rideSecNow() * 1000), 0, 1), ds = rideDoorSecNow() / rideSecNow();
  if (RDT.tray && u < ds) { const w = fss(clamp(u / ds, 0, 1)); _rdP.lerpVectors(RDT.seat, RDT.pIn, w); _rdQ.setFromAxisAngle(_Y, cg3.holdDoorYaw || 0); _rdM.compose(_rdP, _rdQ, _cs).premultiply(sh.matrixWorld); RDQ.ph = 'slide'; }   // level slide through the open doorway (not toward each Hold_NN, which clips the jamb)
  else { const w = fss((u * rideSecNow() - rideDoorSecNow()) / (rideSecNow() - rideDoorSecNow())), p0 = RDT.tray ? RDT.pIn : cg3.holdDoor;
    _rdH.setFromAxisAngle(_Y, cg3.holdYaw[n] || 0); _rdQ.setFromAxisAngle(_Y, cg3.holdDoorYaw || 0);
    _rdP.lerpVectors(p0, H, w); _rdQ.slerp(_rdH, w); _rdM.compose(_rdP, _rdQ, _cs).premultiply(sh.matrixWorld); RDQ.ph = 'lift'; }
  boxAtM(_rdM); RDQ.n = n; RDQ.u = u; RDQ.x = _rdM.elements[12]; RDQ.y = _rdM.elements[13]; RDQ.z = _rdM.elements[14]; window.__ps3d.ride = RDQ;   // QA read-out (one shared object)
}
// ===== Cargo Dock v4 (Art 8ca56d1): GC-1 Store_/Load_{A|B}_Slot_NN clips on their own mixer, time-driven from S.cg.dka (pure function of the save + now,
// so a reload mid-dwell resumes at the same pose); dock_door_open opens over the first 2.5 s of the dwell and closes over the last; boxes at Slot_NN / Hook_Attach
const DK = { o: null, mx: null, clips: {}, slots: [], hook: null, on: {}, cur: '' };
function dockLoaded(o, g) {
  const st = o.getObjectByName('GC_Bridge2_Stub'); if (st) st.visible = false;   // Lv5 only
  DK.o = o; DK.mx = new THREE.AnimationMixer(o); for (const c of g.animations) if (/^(Store|Load)_|^dock_door_open$/.test(c.name)) DK.clips[c.name] = c;
  o.updateMatrixWorld(true); for (let i = 1; i <= CPH.dock.slots; i++) { const n = o.getObjectByName('Slot_' + String(i).padStart(2, '0')); DK.slots.push(n ? n.getWorldPosition(new THREE.Vector3()) : null); }
  DK.hook = o.getObjectByName('Hook_Attach'); window.__ps3d.dockV4 = DK;
}
const _dh = new THREE.Vector3();
// fill order: stored box k → Art slot. Slot_01..05 / 06..10 are 2 rows running straight away from the Dock camera (11..20 = the same on top), so filling 1, 2, 3…
// hid every box behind the next (4 stored read as 1). Back slot of each row/layer first (1, 6, 11, 16), then one step nearer: every new box lands in view
const dkSlot = (k) => { if (k > CPH.dock.slots) k = CPH.dock.slots - 1 + ((k - 1) % 2); return [0, 5, 10, 15][(k - 1) % 4] + Math.floor((k - 1) / 4) + 1; };   // ca-dock: boxes 21..40 have no Art slot: they set onto / lift off the top pair (19/20), so none vanishes mid-clip
function dockFrame(c, t) {
  const D = CPH.dock, a = c.dka, e = a ? (t - a.t0) / 1000 * dockClipEnd() / dockAnimSec(a) : 1e9, end = dockClipEnd(), act = e >= 0 && e < end, want = {};   // gc-dockfix: the clip pair is time-scaled into the store stop (dka.s)
  if (act && e >= D.settle) { const j = e < D.settle + D.clipSec ? 0 : 1, sl = a.k === 'store' ? a.n + 1 + j : a.n - j;
    want[(a.k === 'store' ? 'Store_' : 'Load_') + (j ? 'B' : 'A') + '_Slot_' + String(dkSlot(sl)).padStart(2, '0')] = e - D.settle - j * D.clipSec; }
  if (c.fb.st === 'dock') { const el = (t - c.fb.t0) / 1000; want.dock_door_open = clamp(Math.min(el, dockSec(c.fb) - el) * (c.fb.dk === 'store' ? D.storeSec / dockSec(c.fb) : 1), 0, 2.5); }   // gc-dockfix: door scaled like the store clips
  if (DK.mx) {
    for (const n in DK.on) if (!(n in want)) { DK.on[n].stop(); delete DK.on[n]; }
    for (const n in want) { const cl = DK.clips[n]; if (!cl) continue; const x = DK.on[n] || (DK.on[n] = DK.mx.clipAction(cl)); if (!x.isRunning()) { x.play(); x.paused = true; } x.time = clamp(want[n], 0, cl.duration - 1e-4); }
    DK.mx.update(0); DK.cur = Object.keys(want).filter(n => DK.clips[n] && n !== 'dock_door_open')[0] || ''; window.__ps3d.dockClip = DK.cur;
  }
  if (!DK.slots.length) return;
  const sp = (i) => DK.slots[dkSlot(i) - 1], stat = act ? (a.k === 'store' ? a.n : a.n - 2) : c.dk;
  for (let i = 1, e2 = Math.min(stat, D.slots); i <= e2; i++) if (sp(i)) boxAt(sp(i));   // ca-dock: shows up to the 20 Art slots (the counter shows the rest)
  if (!act) return;
  for (let j = 0; j < 2; j++) { const s0 = D.settle + j * D.clipSec, sl = a.k === 'store' ? a.n + 1 + j : a.n - j, slot = sp(sl);
    const bed = () => c.fb.st === 'dock' ? slotW(j, _dh) : null, from = a.k === 'store' ? bed() : slot, to = a.k === 'store' ? slot : bed();
    if (e < s0 + D.pick) { if (from) boxAt(from); } else if (e < s0 + D.set && DK.hook) { DK.hook.updateWorldMatrix(true, false); boxAt(DK.hook.getWorldPosition(_dh).setY(_dh.y - 1.5)); } else if (to) boxAt(to); }
}
let cargoRoadMesh = null;
function buildCargoRoad() {         // Art's haul-road strip tiles (same as the Mine↔Refinery road), lanes z 13 / 22; flat temp tiles if the strip is not in
  if (TRAIL_ON) return;               // replaced by the tire-track trail
  if (cargoRoadMesh) scene.remove(cargoRoadMesh);
  const R0 = CPH.road; R0.n = roadN(); const M = (i) => new THREE.Matrix4().makeTranslation(R0.x0 + R0.tile * i, 0, CPH.lanes.out);
  // the strip ends at x0 + n·tile (640); Art's pad Road_UTurn starts at Turn_Start (PX + 1 = 641): a 1 m filler (one tile scaled in x) closes the gap
  const xe = R0.x0 + R0.tile * R0.n, fill = Math.max(0, PX + CPH.pad.uturn[0] - xe), F = (z) => new THREE.Matrix4().makeTranslation(xe, 0, z).multiply(new THREE.Matrix4().makeScale(fill / R0.tile, 1, 1));
  if (roadSeg) { const nf = fill > .01 ? 1 : 0, im = new THREE.InstancedMesh(roadSeg.geo, roadSeg.mat, R0.n + nf); for (let i = 0; i < R0.n; i++) im.setMatrixAt(i, M(i).multiply(roadSeg.m));
    if (nf) im.setMatrixAt(R0.n, F(CPH.lanes.out).multiply(roadSeg.m)); im.receiveShadow = true; cargoRoadMesh = im; }
  else { const g = new THREE.PlaneGeometry(R0.tile, 4.6).rotateX(-Math.PI / 2).translate(R0.tile / 2, .03, 0), im = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0x55575c, roughness: .95 }), R0.n * 2);
    for (let i = 0; i < R0.n; i++) { im.setMatrixAt(2 * i, M(i)); im.setMatrixAt(2 * i + 1, M(i).premultiply(new THREE.Matrix4().makeTranslation(0, 0, CPH.lanes.back - CPH.lanes.out))); } im.receiveShadow = true; cargoRoadMesh = im; }
  cargoRoadMesh.computeBoundingSphere(); cargoRoadMesh.name = 'CargoRoad'; scene.add(cargoRoadMesh);
}
function cgMakeDue() {}   // (boxes are made inside settleTo at the exact dump time)
function cargoState() { const c = S.cg, t = nowMs(); return { made: c.made, dumpsFull: c.full, stack: c.ref.length, palletFull: c.ref.length >= CG.palletCap, bayFull: c.bay >= CG.bayCap,
  req: c.sh.req, canLaunch: canLaunch(t), launchBtn: !!(launchEl && launchEl.classList.contains('on')), storeChip: !!(storeEl && storeEl.classList.contains('on')), sold: c.sold, launches: c.launches, earned: +c.earned.toFixed(2), refReady: c.ref.filter(x => x <= t).length, refSealing: c.ref.filter(x => x > t).length,
  refCrane: c.rc ? 'loading' : 'idle', bed: c.fb.bed, flatbed: c.fb.st, dockStored: c.dk, dockCap: CFG.dock.cap, dockChip: DC.on ? dcEl.textContent : '', dockClip: DK.cur, astro: astroPhase(c, t), padCrane: c.pc.k || 'idle', bay: c.bay, ship: c.sh.st, hold: c.sh.hold, fuel: +fuelAt(t).toFixed(3), gauge: +fuelGauge(t).toFixed(4), gaugeOn: !!(fgEl && fgEl.classList.contains('on')),
  simT: c.t, tripOut: FB.kOut && +FB.kOut.T.toFixed(2), tripBack: FB.kBack && +FB.kBack.T.toFixed(2), last: CG_LOG.slice(-6).map(e => e.e) }; }
function cgPad() {                    // placeholder concrete pad under the pallet (see PALLET_PAD); skipped when the crane GLB brings its own
  if (cg3.pad || cg3.artPad || !PALLET_PAD.placeholder) return;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; const v = new THREE.Vector3();
  for (let i = 0; i < 4; i++) { stackPos(i, v); x0 = Math.min(x0, v.x - 1.15); x1 = Math.max(x1, v.x + 1.15); z0 = Math.min(z0, v.z - .65); z1 = Math.max(z1, v.z + .65); }
  x0 -= PALLET_PAD.margin; x1 += PALLET_PAD.margin; z0 = Math.max(PALLET_PAD.zMin, z0 - PALLET_PAD.margin); z1 = Math.min(PALLET_PAD.zMax, z1 + PALLET_PAD.margin);
  const g = new THREE.BoxGeometry(x1 - x0, PALLET_PAD.h, z1 - z0); g.translate(0, PALLET_PAD.h / 2 - .005, 0);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x8a8c90, roughness: .97 })); m.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2); m.receiveShadow = true; m.name = 'Pallet_Pad_PLACEHOLDER';
  scene.add(m); cg3.pad = m; cg3.padBox = { x0: +x0.toFixed(2), x1: +x1.toFixed(2), z0: +z0.toFixed(2), z1: +z1.toFixed(2), h: PALLET_PAD.h };
}
buildCargoRoute(); buildCargoProps(); buildCargoRoad(); loadCargoArt(); cgPad();
const launchEl = $('launchBtn'), storeEl = $('storeChip'), LAUNCH_H = 54;   // LAUNCH_H = #launchBtn CSS height
const fgEl = $('fuelG'), fgFill = fgEl.querySelector('.tr i'), fgLbl = fgEl.querySelector('b'), fgPct = fgEl.querySelector('em'), fgBst = fgEl.querySelector('.bst');   // gc/refuel10: fgBst = the 'Booster: 2x fuel time' line
const FG = { on: false, x: -1, y: -1, q: -1, p: -1, k: '' };   // last written values: the gauge touches the DOM only when what it shows changes (no layout reads)
for (const el of [launchEl, storeEl]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
launchEl.addEventListener('click', (e) => { e.stopPropagation(); if (cgLaunch()) { launchEl.classList.remove('on'); window.__ps3d.launchTaps = (window.__ps3d.launchTaps || 0) + 1; } });
const _sp = {};
function cargoUI() {                  // Launch button (bottom-right of the safe band, Launch Pad only) and the Storage full chip (over the Refinery pallet)
  const t = nowMs(), c = S.cg, live = !document.hidden && !sheetOpen, bd = band();
  dockCounter(bd);   // ca-dock
  awayChip(bd, t);   // gc-dockfix item 5b
  const suBusy = shipUpgradeBusy(S);   // gc/ship-upgrade
  const onPad = live && S.site === PADI && Math.abs(camX - PX) < 3 && (launchReady(t) || suBusy), lp = launchPayFor(c.sh.hold);
  if (onPad) { const dim = !(lp > 0) || suBusy, lock = (dim && launchBlocked()) || suBusy; if (launchEl.classList.contains('dim') !== dim) launchEl.classList.toggle('dim', dim); if (launchEl.classList.contains('lock') !== lock) { launchEl.classList.toggle('lock', lock); launchEl.disabled = lock; } }   // gc-dockfix item 2: gold only when the launch pays; 'dim' allow0 (tappable), 'lock' block (grey, untappable). gc/ship-upgrade: locked while the ship is at the Shipyard
  if (onPad) { const sm = launchEl.querySelector('small'), tx = suBusy ? shipUpgradeLaunchReason() : `LAUNCH PAY +${fmt(lp)}${lp > 0 ? '' : ` · NEEDS ${launchMinBoxes()}`}\nDROP-OFF +${fmt(dropoffPay(c.sh.hold))} · ${c.sh.hold}/${holdCap()}`; if (sm.textContent !== tx) sm.textContent = tx; }   // payout ticket: two values (launch pay, drop-off); upgrade job shows why launch is blocked
  { const y = Math.round(bd.bot - LAUNCH_H) + 'px'; if (launchEl.style.top !== y) launchEl.style.top = y; }   // gc-ui2 (item 9): placed every frame, shown or not (it was display:none → offsetHeight 0 on its first frame → a 54 px jump)
  launchEl.classList.toggle('on', onPad);
  const full = live && S.site === REF && Math.abs(camX - RX) < 3 && c.ref.length >= CG.palletCap;
  if (full && cg3.RC) { const p = toScreen(cg3.RC.pick.x, 2.6, cg3.RC.pick.z, camera, _sp), w = storeEl.offsetWidth || 120;
    storeEl.style.left = Math.round(clamp(p.x - w / 2, bd.l - 22, W - w - 12)) + 'px'; storeEl.style.top = Math.round(clamp(p.y - 34, bd.top, bd.bot - 30)) + 'px'; }
  storeEl.classList.toggle('on', !!full);
  // fuel gauge (Launch Pad only, top-left of the band): fill from S.cg.sh timestamps via fuelAt (same as the sim / canLaunch), so reload, away and ?speed=N stay exact
  const gOn = live && S.site === PADI && Math.abs(camX - PX) < 3;
  if (gOn !== FG.on) { FG.on = gOn; fgEl.classList.toggle('on', gOn); }
  if (!gOn) return;
  const x = Math.round(bd.l + 6), y = Math.round(bd.top + 6);
  if (x !== FG.x || y !== FG.y) { FG.x = x; FG.y = y; fgEl.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
  const f = fuelGauge(t), q = Math.round(f * 400), pc = Math.floor(f * 100 + 1e-9), st = c.sh.st;
  const k = st === 'pad' ? (f >= 1 ? (c.sh.hold >= 1 ? 'full' : 'wait') : fuelNow(t).stall ? 'nofuel' : 'fuel') : st;   // fuel / nofuel (stock 0: fills at the make rate) / full / wait (full, 0 boxes: same S.cg.sh.hold as canLaunch) / launch / away / land
  if (q !== FG.q) { FG.q = q; fgFill.style.transform = 'scaleX(' + (q / 400) + ')'; }
  if (k !== FG.k) { FG.k = k; fgEl.classList.toggle('full', k === 'full' || k === 'wait'); fgEl.classList.toggle('wait', k === 'wait'); fgEl.classList.toggle('nofuel', k === 'nofuel'); fgLbl.textContent = k === 'full' ? 'FUEL FULL' : k === 'wait' ? 'AWAITING CARGO' : k === 'nofuel' ? 'WAITING FOR FUEL' : k === 'board' ? 'BOARDING' : k === 'launch' ? 'BURN' : k === 'away' ? 'SHIP AWAY' : k === 'land' ? 'LANDING' : 'FUEL'; FG.p = -1; }
  const cd = k === 'away' || k === 'land' ? shipEtaSec(t) : -1;   // gc-dockfix item 5: m:ss to touchdown from the saved trip stamps
  const pk = cd >= 0 ? -2 - cd : pc; if (pk !== FG.p) { FG.p = pk; fgPct.textContent = cd >= 0 ? mss(cd) : pc + '%'; }
  const bx = boosterFuelMul() > 1; if (fgBst && bx !== FG.bx) { FG.bx = bx; fgBst.hidden = !bx; fgEl.classList.toggle('bx', bx); }   // gc/refuel10
}

// ===== Cargo Bay label (Director 10/25): floating 'CARGO BAY' / '<stored>/<max> crates' over the Cargo Space Dock, in the FUEL panel's HUD style.
// Read-only from outside the Dock code: stored = S.cg.dk (the save state the cargo sim changes when a store / load finishes), max = CFG.dock.cap, and
// the Dock root stationObjs[DOCKI] for its geometry. Polled every frame from frame(); the DOM is written only when a shown value changes (no allocation
// in steady state). Placement (Director 11:23: never hidden for lack of room while the Dock is on screen): the first of these that fits clear of the Dock
// building and the HUD — 0 normal 112×36 centred CB.gap px above the building top inside band(); 1 compact 92×26 there; 2/3 normal beside the building's
// screen x span (left / right), top-aligned to it; 4 normal / 5 compact docked CB.hud px under the HUD edge (band top − 24); else 6 = 5's spot (least overlap).
// The camera looks straight down −Z (no azimuth), so a point's screen y depends only on its (y, z): the building's (z, y) convex hull, built once on the
// first show, holds every candidate for its top. Those few points (and the anchor) are projected each frame through one reused Matrix4 (projection × view)
// into locals and a Float64Array, so no number is stored into an object field per frame (Node harness: 0 GCs over 10^6 steady frames).
const CB_CSS = '#cargoBay{position:fixed;left:0;top:0;z-index:5;width:112px;height:36px;display:none;pointer-events:none;isolation:isolate;padding:6px 10px 0 12px;box-sizing:border-box;will-change:transform}' +
  '#cargoBay.on{display:block}' +
  "#cargoBay::before,#cargoBay::after{content:'';position:absolute;z-index:-1;clip-path:polygon(8px 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%,0 8px)}" +
  '#cargoBay::before{inset:0;background:linear-gradient(110deg,#3ad0ffcc,#c9d3e699 45%,#8794ad55)}#cargoBay::after{inset:1px;background:linear-gradient(180deg,#1a1f2ef2,#0b101cf2)}' +
  '#cargoBay b{display:block;height:12px;white-space:nowrap;font:800 9px/12px system-ui;font-stretch:condensed;letter-spacing:.2em;color:#9fdff5}' +
  '#cargoBay em{display:block;margin-top:2px;height:12px;white-space:nowrap;font:800 11px/12px system-ui;font-style:normal;font-variant-numeric:tabular-nums;color:#eafcff;text-shadow:0 0 6px #3ad0ff99}' +
  '#cargoBay.full::before{background:linear-gradient(110deg,#ffb340,#ffd58a 45%,#ff7a00aa);filter:drop-shadow(0 0 8px #ff7a0088)}' +
  '#cargoBay.full b{color:#ffd58a;text-shadow:0 0 8px #ff7a00cc}#cargoBay.full em{color:#ffe7c2;text-shadow:0 0 6px #ff7a0099}' +
  '#cargoBay.cmp{width:92px;height:26px;padding:3px 8px 0 9px}#cargoBay.cmp b{height:10px;font-size:8px;line-height:10px;letter-spacing:.16em}#cargoBay.cmp em{margin-top:1px;height:11px;font-size:10px;line-height:11px}';
const cbEl = document.createElement('div'); cbEl.id = 'cargoBay'; cbEl.setAttribute('role', 'status'); cbEl.setAttribute('aria-label', 'Cargo Space Dock storage');
cbEl.innerHTML = '<b>CARGO BAY</b><em>0/0 crates</em>';
{ const st = document.createElement('style'); st.textContent = CB_CSS; document.head.appendChild(st); document.body.appendChild(cbEl); }
const cbTxt = cbEl.querySelector('em').firstChild;
const CB = { on: false, n: -1, m: -1, full: false, x: -1e9, y: -1e9, w: 112, h: 36, gap: 6, yMin: .4, hull: null, x0: 0, x1: 0, ay: 0, az: 0, bd: null,   // last written values
  mode: -1, cmp: false, hud: 4, NW: 112, NH: 36, NG: 6, CW: 92, CH: 26, CG: 4, y1: 0, z0: 0, z1: 0 };   // placement mode (see above); normal / compact sizes + gaps
const _cbV = new THREE.Vector3(), _cbM = new THREE.Matrix4(), _cbO = new Float64Array(3);   // _cbV: build-time only
addEventListener('resize', () => { CB.bd = null; });   // the band only moves on resize / rotation while the label can show (it hides while an upgrade card is open)
function cbHull(o) {                   // once: the Dock building's (z, y) convex hull (monotone chain) + its x span and highest point (the label's x anchor)
  o.updateMatrixWorld(true); const v = _cbV, P = []; let x0 = 1e9, x1 = -1e9, ay = -1e9, az = 0, z0 = 1e9, z1 = -1e9;
  o.traverse(m => { if (!m.isMesh) return; for (let q = m; q; q = q.parent) if (!q.visible) return; const p = m.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); if (v.y <= CB.yMin) continue; P.push([v.z, v.y]); if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x; if (v.z < z0) z0 = v.z; if (v.z > z1) z1 = v.z; if (v.y > ay) { ay = v.y; az = v.z; } } });
  P.sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  const h = lo.slice(0, -1).concat(up.slice(0, -1)), f = new Float32Array(h.length * 2); h.forEach((p, i) => { f[2 * i] = p[1]; f[2 * i + 1] = p[0]; });
  Object.assign(CB, { hull: f, x0, x1, ay, az, y1: ay, z0, z1 }); window.__ps3d.cargoBay = CB;
}
function cargoBayLabel() {
  const o = stationObjs[DOCKI], c = S.cg; let on = !!o && !document.hidden && !sheetOpen, x = 0, y = 0;
  if (on) { if (!CB.hull) cbHull(o);
    const hl = CB.hull, cx = (CB.x0 + CB.x1) / 2, e = _cbM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements; let top = 1e9, behind = false;
    for (let i = 0; i < hl.length; i += 2) { const y = hl[i], z = hl[i + 1], w = e[3] * cx + e[7] * y + e[11] * z + e[15]; if (w <= 0) { behind = true; continue; }
      const sy = (1 - (e[1] * cx + e[5] * y + e[9] * z + e[13]) / w) / 2 * H; if (sy < top) top = sy; }
    { const y = CB.ay, z = CB.az, w = e[3] * cx + e[7] * y + e[11] * z + e[15]; _cbO[0] = ((e[0] * cx + e[4] * y + e[8] * z + e[12]) / w + 1) / 2 * W; _cbO[2] = w; }   // the Dock anchor: building top centre
    const ax = _cbO[0]; if (_cbO[2] <= 0) behind = true;
    let bx0 = 1e9, bx1 = -1e9;                                 // the building's screen x span: its world box corners
    for (let q = 0; q < 8; q++) { const px = q & 1 ? CB.x1 : CB.x0, py = q & 2 ? CB.y1 : CB.yMin, pz = q & 4 ? CB.z1 : CB.z0, w = e[3] * px + e[7] * py + e[11] * pz + e[15];
      if (w <= 0) { behind = true; break; } const sx = ((e[0] * px + e[4] * py + e[8] * pz + e[12]) / w + 1) / 2 * W; if (sx < bx0) bx0 = sx; if (sx > bx1) bx1 = sx; }
    if (behind || !(bx1 > 0 && bx0 < W)) on = false;          // Dock off screen: no part of its building's box on screen (or behind the camera)
    else { if (!CB.bd) CB.bd = band(); const bd = CB.bd, hy = bd.top - 24 + CB.hud;   // hy: just under the HUD edge (band() puts its top 24 px below it)
      const NW = CB.NW, NH = CB.NH, NG = CB.NG, CW = CB.CW, CH = CB.CH, CG = CB.CG, xN = Math.round(clamp(ax - NW / 2, bd.l, bd.r - NW)), xC = Math.round(clamp(ax - CW / 2, bd.l, bd.r - CW));
      let md = 6; const yN = Math.round(Math.min(top - NG, bd.bot) - NH), yC = Math.round(Math.min(top - CG, bd.bot) - CH), yS = Math.round(clamp(top, bd.top, bd.bot - NH));
      if (yN >= bd.top) { md = 0; x = xN; y = yN; }
      else if (yC >= bd.top) { md = 1; x = xC; y = yC; }
      else if (bx0 - NG - NW >= bd.l) { md = 2; x = Math.round(bx0 - NG - NW); y = yS; }
      else if (bx1 + NG + NW <= bd.r) { md = 3; x = Math.round(bx1 + NG); y = yS; }
      else if (Math.round(hy) + NH <= top - NG) { md = 4; x = xN; y = Math.round(hy); }
      else { md = Math.round(hy) + CH <= top - CG ? 5 : 6; x = xC; y = Math.round(hy); }   // 6: nothing fits; the smallest label, highest spot = the least Dock covered
      const cm = md === 1 || md >= 5; if (md !== CB.mode) { CB.mode = md; if (cm !== CB.cmp) { CB.cmp = cm; CB.w = cm ? CW : NW; CB.h = cm ? CH : NH; cbEl.classList.toggle('cmp', cm); } } } }
  if (on !== CB.on) { CB.on = on; cbEl.classList.toggle('on', on); }
  if (!on) return;
  if (x !== CB.x || y !== CB.y) { CB.x = x; CB.y = y; cbEl.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
  const n = c.dk, m = CFG.dock.cap;   // ca-dock: CFG.dock.cap (40)
  if (n !== CB.n || m !== CB.m) { CB.n = n; CB.m = m; cbTxt.nodeValue = n + '/' + m + ' crates'; const f = n >= m; if (f !== CB.full) { CB.full = f; cbEl.classList.toggle('full', f); } }
}
// ===== end Cargo Bay label
// ===== Dock stock counter (ca-dock): 'DOCK n/40' chip in the FUEL panel style, Launch Pad only (where Dock-first loading shows), under the fuel gauge inside
// band() (safe-area insets included). Written only when a shown value changes (no per-frame allocation); amber when the Dock is full.
const DC_CSS = '#dockCt{position:fixed;left:0;top:0;z-index:5;height:22px;display:none;align-items:center;gap:8px;pointer-events:none;isolation:isolate;padding:0 10px 0 12px;box-sizing:border-box;will-change:transform;white-space:nowrap}' +
  '#dockCt.on{display:flex}' +
  "#dockCt::before,#dockCt::after{content:'';position:absolute;z-index:-1;clip-path:polygon(6px 0,100% 0,100% calc(100% - 6px),calc(100% - 6px) 100%,0 100%,0 6px)}" +
  '#dockCt::before{inset:0;background:linear-gradient(110deg,#3ad0ffcc,#c9d3e699 45%,#8794ad55)}#dockCt::after{inset:1px;background:linear-gradient(180deg,#1a1f2ef2,#0b101cf2)}' +
  '#dockCt b{font:800 9px/12px system-ui;font-stretch:condensed;letter-spacing:.2em;color:#9fdff5}' +
  '#dockCt em{font:800 11px/12px system-ui;font-style:normal;font-variant-numeric:tabular-nums;color:#eafcff;text-shadow:0 0 6px #3ad0ff99}' +
  '#dockCt.full::before{background:linear-gradient(110deg,#ffb340,#ffd58a 45%,#ff7a00aa)}#dockCt.full b{color:#ffd58a}#dockCt.full em{color:#ffe7c2;text-shadow:0 0 6px #ff7a0099}';
const dcEl = document.createElement('div'); dcEl.id = 'dockCt'; dcEl.setAttribute('role', 'status'); dcEl.setAttribute('aria-label', 'Cargo Dock stock');
dcEl.innerHTML = '<b>DOCK</b><em>0/0</em>';
{ const st = document.createElement('style'); st.textContent = DC_CSS; document.head.appendChild(st); document.body.appendChild(dcEl); }
const dcTxt = dcEl.querySelector('em').firstChild;
const DC = { on: false, n: -1, x: -1, y: -1, full: false };
function dockCounter(bd) {            // from cargoUI (every 0.1 s), with the band() the fuel gauge uses
  const on = !document.hidden && !sheetOpen && S.site === PADI && Math.abs(camX - PX) < 3;
  if (on !== DC.on) { DC.on = on; dcEl.classList.toggle('on', on); }
  if (!on) return;
  const x = Math.round(bd.l + 6), y = Math.round(bd.top + 6 + 34 + 6);   // under the 34 px fuel gauge (bd.top + 6), same left edge
  if (x !== DC.x || y !== DC.y) { DC.x = x; DC.y = y; dcEl.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
  const n = S.cg.dk; if (n !== DC.n) { DC.n = n; dcTxt.nodeValue = n + '/' + CFG.dock.cap; const f = n >= CFG.dock.cap; if (f !== DC.full) { DC.full = f; dcEl.classList.toggle('full', f); } }
}

// gc-dockfix item 5b (EM 22:11): 'SHIP AWAY m:ss' HUD chip at every station while the ship is away (away / landing), hidden on the pad; top-right of the band
// (under the HUD row and the settings button, clear of the Pad fuel gauge + Dock counter on the left); hidden while a sheet is open, like the Dock counter
const AW_CSS = '#awayCt{position:fixed;left:0;top:0;z-index:5;height:24px;display:none;align-items:center;gap:8px;pointer-events:none;isolation:isolate;padding:0 10px 0 12px;box-sizing:border-box;will-change:transform;white-space:nowrap}' +
  '#awayCt.on{display:flex}' +
  "#awayCt::before,#awayCt::after{content:'';position:absolute;z-index:-1;clip-path:polygon(6px 0,100% 0,100% calc(100% - 6px),calc(100% - 6px) 100%,0 100%,0 6px)}" +
  '#awayCt::before{inset:0;background:linear-gradient(110deg,#3ad0ffcc,#c9d3e699 45%,#8794ad55)}#awayCt::after{inset:1px;background:linear-gradient(180deg,#1a1f2ef2,#0b101cf2)}' +
  '#awayCt i{width:12px;height:12px;background:#9fdff5;-webkit-mask:var(--ri) center/contain no-repeat;mask:var(--ri) center/contain no-repeat;filter:drop-shadow(0 0 3px #3ad0ff)}' +
  '#awayCt b{font:800 9px/12px system-ui;font-stretch:condensed;letter-spacing:.2em;color:#9fdff5}' +
  '#awayCt em{font:800 11px/12px system-ui;font-style:normal;font-variant-numeric:tabular-nums;color:#eafcff;text-shadow:0 0 6px #3ad0ff99;min-width:30px;text-align:right}';
const awEl = document.createElement('div'); awEl.id = 'awayCt'; awEl.setAttribute('role', 'status'); awEl.setAttribute('aria-label', 'Cargo ship away: time to touchdown');
awEl.innerHTML = '<i></i><b>SHIP AWAY</b><em>0:00</em>';
{ const st = document.createElement('style'); st.textContent = AW_CSS; document.head.appendChild(st); document.body.appendChild(awEl); }
const awTxt = awEl.querySelector('em');
{ const li = document.querySelector('#launchBtn i'), v = li ? getComputedStyle(li).getPropertyValue('--ri') : ''; if (v) awEl.style.setProperty('--ri', v); else awEl.querySelector('i').remove(); }   // the LAUNCH rocket glyph (no new art)
const AW = { on: false, s: -1, x: -1, y: -1 };
const shipEtaSec = (t = nowMs(), s = S.cg.sh) => s.st === 'away' || s.st === 'land' ? Math.max(0, Math.ceil(((s.st === 'away' ? s.t0 + (shipDur(CG.awaySec, s) + shipDur(CG.landSec, s)) * 1000 : s.t0 + shipDur(CG.landSec, s) * 1000) - t) / 1000)) : -1;   // s to touchdown from the saved trip stamps (sh.fm)
const mss = (n) => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
function awayChip(bd, t) {            // from cargoUI, every station
  const padG = S.site === PADI && Math.abs(camX - PX) < 3;   // at the Pad the fuel gauge already reads SHIP AWAY m:ss (kept as is): no second chip there
  const cd = shipEtaSec(t), on = cd >= 0 && !padG && !document.hidden && !sheetOpen && coverGone;
  if (on !== AW.on) { AW.on = on; awEl.classList.toggle('on', on); AW.x = -1; }
  if (!on) return;
  if (cd !== AW.s) { AW.s = cd; awTxt.textContent = mss(cd); }
  const tb = ecToast.classList.contains('is-in') ? ecToast.getBoundingClientRect().bottom : 0;   // an Earth Coms call banner is up: sit 8 px under it, not on it
  const w = awEl.offsetWidth || 128, x = Math.round(W - 16 - w), y = Math.round(Math.max(bd.top + 6, tb + 8));
  if (x !== AW.x || y !== AW.y) { AW.x = x; AW.y = y; awEl.style.transform = 'translate(' + x + 'px,' + y + 'px)'; }
}

// ===== upgrade juice: spark burst (1 Points draw, ~0.5 s) + squash-and-bounce (~0.35 s)
const SPK = 48, spkPos = new Float32Array(SPK * 3), spkVel = new Float32Array(SPK * 3);
const spkGeo = new THREE.BufferGeometry(); spkGeo.setAttribute('position', new THREE.BufferAttribute(spkPos, 3));
const spkMat = new THREE.PointsMaterial({ color: 0xffe27a, size: 0.32, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
const sparks = new THREE.Points(spkGeo, spkMat); sparks.frustumCulled = false; sparks.visible = false; scene.add(sparks);
let spkT = -1, sqT = -1;
const RIGXZ = [-7.5, -3.6], FXK = 2.6;   // rig mast (Rig pivot) in Mine-local metres; sparks scaled for the 37 m frame
function upgradeFx() {
  const k = FXK;
  for (let i = 0; i < SPK; i++) {
    const a = Math.random() * Math.PI * 2, e = Math.random() * 1.2, s = 6 + Math.random() * 7, h = (1 + Math.random() * 8) * k;
    spkPos.set([MX + RIGXZ[0] + Math.cos(a) * 1.2 * k, h, RIGXZ[1] + Math.sin(a) * 1.2 * k], i * 3);
    spkVel.set([Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s + 2, Math.sin(a) * Math.cos(e) * s], i * 3);
  }
  spkGeo.attributes.position.needsUpdate = true; spkT = 0; sqT = 0; sparks.visible = true;
  window.__ps3d.fx = (window.__ps3d.fx || 0) + 1;
}
function updFx(dt) {
  if (spkT >= 0) {
    spkT += dt; const u = spkT / 0.5;
    if (u >= 1) { spkT = -1; sparks.visible = false; }
    else { for (let i = 0; i < SPK; i++) { spkVel[i * 3 + 1] -= 18 * FXK * dt; for (let j = 0; j < 3; j++) spkPos[i * 3 + j] += spkVel[i * 3 + j] * FXK * dt; }
      spkGeo.attributes.position.needsUpdate = true; spkMat.opacity = 1 - u * u; spkMat.size = 0.34 * FXK * (1 - .5 * u); }
  }
  let sy = 1;
  if (sqT >= 0) { sqT += dt; const u = sqT / 0.35; if (u >= 1) sqT = -1; else sy = 1 - 0.16 * Math.sin(u * Math.PI * 2) * (1 - u); }   // squash, stretch, settle
  if (rig) { const sxz = 1 / Math.sqrt(sy); rig.scale.set(sxz, sy, sxz); }      // squash-and-bounce on the bore head
  window.__ps3d.sy = sy;
}

// gc-ui2 slide guard (EM 15:52 item 2): a card only opens from a settled camera (upSettled: camX within UP_SETTLE m of the station it is going to), so a
// stale station's object can never be picked. UP_SETTLE 0.3 m ≈ 8 px on screen (< TAP_PX); a tap while the scene still moves is dropped (UP_LATE = UP_SETTLE:
// a deferred tap was re-picked at the same screen point after the scene had moved under it and opened the wrong object). A tap once settled works.
const UP_SETTLE = 0.3, UP_LATE = 0.3, UP_WAIT = 700, upPend = { x: 0, y: 0, t: 0, site: -1 };
let upTapAt = -1e9;   // gc-ui2: the touch's own trailing click lands on the card that just opened under the finger (it could hit Upgrade and buy): swallowed
let upDownAt = 0; addEventListener('pointerdown', () => { upDownAt = performance.now(); }, true);   // a new press after the card opened is a real one: its click goes through
addEventListener('click', (e) => { if (upDownAt < upTapAt && performance.now() - upTapAt < 700 && e.target instanceof Node && upEl.contains(e.target)) { upTapAt = -1e9; e.stopPropagation(); e.preventDefault(); } }, true);
const upSettled = () => !drag && Math.abs(camX - SX[S.site]) <= UP_SETTLE;
function tap(x, y, pk, t0) {   // t0: touch time for a deferred tap (gc-tapfix mover grace)               // pk: the touchstart pick from the canvas pointerdown (undefined = no press record: pick now)
  upPend.site = -1;
  if (pk === null) { window.__ps3d.lastPick = 'sliding'; return; }     // ca-tapfix2 (EM 23:00): camera not settled at touchstart → no card; never re-picked at touch end with a later camera pose
  if (pk || pk === false) {                                             // gc-ui3: settled at touchstart → open exactly that object's card (no touchend re-pick; a moving truck keeps its own card)
    if (!pk) { window.__ps3d.lastPick = null; return closeUp('empty'); }
    if (pk.t.site >= 0 && pk.t.site !== S.site) { window.__ps3d.lastPick = 'other-site'; return; }
    const r = upRect(pk.t) || pk.r; glowTap(pk.t);
    upTapT = pk.t; hlStart(pk.t, r); openUp(pk.t.p); upTapT = null; upTapAt = performance.now();
    window.__ps3d.lastPick = pk.t.id; return;
  }
  if (!upSettled()) {                                                   // mid-glide between stations: no card from this frame
    if (Math.abs(camX - SX[S.site]) <= UP_LATE) Object.assign(upPend, { x, y, t: performance.now(), site: S.site });
    window.__ps3d.lastPick = upPend.site >= 0 ? 'deferred' : 'sliding'; return;
  }
  const h = pickUp(x, y, t0);
  if (!h) { window.__ps3d.lastPick = null; return closeUp('empty'); }  // empty scene: closes the open card
  glowTap(h.t);                                                         // UI-2 item 7 (CA): first real tap at this station ends its glow (saved)
  upTapT = h.t; hlStart(h.t, h.r); openUp(h.t.p); upTapT = null; upTapAt = performance.now();   // an object: its card (switches if another was open)
  window.__ps3d.lastPick = h.t.id;
}
function updUpPend() {                 // frame(): run a deferred tap once the camera has settled (dropped on a station change or after UP_WAIT ms)
  if (upPend.site < 0) return;
  if (upPend.site !== S.site || drag || performance.now() - upPend.t > UP_WAIT) { upPend.site = -1; window.__ps3d.lastPick = 'deferred-dropped'; return; }
  if (upSettled()) { const { x, y, t } = upPend; upPend.site = -1; tap(x, y, undefined, t); }
}

// ===== upgrade panels (UI-2 + UI-3 look, Jacob-approved 10/31): tap a 3D object → that object's own centered card (UI3_SPEC: kicker, name + level,
// next-level effect + tier meter, cost, one buy button; X / tap or swipe on the scrim / Esc close). Replaces the drag-up upgrade sheet (handle, spring, rows: all gone). Swiping (or any station change) closes the card (UI-1).
// Picking is screen-space: each target's world box projected to a CSS-px rect, grown to a ≥ 44 px radius; a rect the finger is really inside wins
// (smallest first), otherwise the nearest grown rect. Same economy / buy code and CFG prices as the sheet had; nothing about the save changes.
const upEl = $('upPanel'), upBuy = $('upBuy'), upStk = $('upStk'), upHlEl = $('upHl');
let sheetOpen = false;    // compat name: true while an upgrade card is open (Eve's upgrade_ready trigger + the Launch / Dock labels read it)
const grab = upBuy;       // compat name: Eve's 'upgrade' pointer beat aims at the card's buy button (no beat uses that point today)
let upCur = null;         // open card id (UP key) or null
const UPK = { k: '', s: -1, site: 0 };   // last card text key / last fuel stock shown (DOM is written only when they change)
const fmtMin = (sec) => Math.round(sec / 6) / 10 + ' min';           // 1800 → '30 min', 450 → '7.5 min'
const fmtMS = (sec) => { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };   // gc/refuel10: 1475 → '24:35' (Fuel Refill card + its log line only)
const pct = (p) => Math.round(p * 100) + '%';
const oreOf = (lv) => Math.round(loadValue(lv) / CFG.oreValue);
const UP = {   // cards (UI-3 look): lv / max / cost / big (now → next, unit) / sub line / meter [segments, on] / buy; info cards (no buy) show a disabled 'Coming soon'
  drill: { name: 'Drill', ico: 'drill', lv: () => S.drill, max: () => false, cost: () => drillCost(), buy: () => buyDrill(),
    big: (m) => [`${oreOf(S.drill)} → ${oreOf(S.drill + 1)}`, 'ore per load'], meter: () => [10, S.drill >= 50 ? 10 : (S.drill - 1) % 10 + 1] },   // segments = progress through the current 10-level tier (as the sheet had)
  chute: { name: 'Chute', ico: 'chute', lock: () => chuteLocked(), lockSub: 'Upgrade the drill first to unlock the Chute', lv: () => S.chute, max: () => S.chute >= CFG.chuteMax, cost: () => chuteCost(), buy: () => buyChute(),   // gc-tapfix: locked until the drill is bought
    big: (m) => [m ? `${Math.round(fillSec())} s` : `${Math.round(fillSec())} s → ${Math.round(fillSec(S.chute + 1))} s`, 'fill time'], meter: () => [10, S.chute >= CFG.chuteMax ? 10 : (S.chute - 1) % 10 + 1] },
  purity: { name: 'He-3 Purity', ico: 'purity', lv: () => S.purLv, max: () => S.purLv >= purityMaxLv(), cost: () => purityCost(), buy: () => buyPurity(),
    big: (m) => [m ? pct(refineryPurity()) : `${pct(refineryPurity())} → ${pct(purityAt(S.purLv + 1))}`, 'He-3 purity'],
    sub: (m) => { const p = m ? refineryPurity() : purityAt(S.purLv + 1); return `${fmt(perCrateValue(p))}/crate · ${fmt(dropoffValue(p))}/hold`; },
    meter: () => [10, S.purLv >= purityMaxLv() ? 10 : (S.purLv - 1) % 10 + 1] },
  fuel: { name: 'Fuel Refill', ico: 'fuel', lv: () => S.fuelLv, max: () => S.fuelLv >= fuelMaxLv(), cost: () => fuelCost(), buy: () => buyFuel(), fuel: true,
    big: (m) => { const k = boosterFuelMul(); return [m ? fmtMS(refuelSec() * k) : `${fmtMS(refuelSec() * k)} → ${fmtMS(refuelSec(S.fuelLv + 1) * k)}`, 'refuel']; },   // gc/refuel10: m:ss (table times are not whole minutes); GD try 2 (a): the actual wait, both sides × the booster 2x while it is on
    sub: (m) => (m ? `+${fuelMake()}/min, stock ${fuelCap()}` : `+${fuelMake()} → +${fuelMake(S.fuelLv + 1)}/min, stock ${fuelCap()} → ${fuelCap(S.fuelLv + 1)}`) + (fuelPrice() > 0 ? ` · ${fmt(fuelPrice())}/refuel` : '') + (boosterFuelMul() > 1 ? '\nBooster: 2x fuel time' : ''),
    meter: () => [fuelMaxLv(), Math.min(S.fuelLv, fuelMaxLv())] },
  truck: { name: 'Haul Truck', ico: 'truck', once: true, lock: () => !truck2Unlocked(), lockSub: 'Truck 2 unlocks later', lv: () => S.rovers, max: () => S.rovers >= CFG.roverMax, cost: () => CFG.econ.p2Prices.truck2, buy: () => buyTruck2(),   // ca-truck2: one-time Truck 2 buy
    big: () => [`${S.rovers}/${CFG.roverMax}`, 'HT-04 trucks'], sub: (m) => m ? 'Truck 2 on the haul loop · they take turns at the chute' : 'A second HT-04 on the haul loop · takes turns at the chute' },
  // gc-ui3 (EM 17:36 item 7): the rocket opens its launch card (hold, fuel, state; the button launches when the HUD LAUNCH would), not 'Coming soon'
  ship: { name: 'Launch Pad', ico: 'ship', launch: true, kick: 'Pad',
    big: () => { const s = S.cg.sh, a = s.st === 'away' || s.st === 'land'; return [`${a ? (s.n >= 0 ? s.n : (s.cargo || 0)) : s.hold}/${holdCap()}`, 'crates aboard']; },   // gc-batch7: away / land show the count that left (sh.n)
    sub: () => { const s = S.cg.sh, t = nowMs(); return s.st === 'pad' ? `Fuel ${Math.floor(fuelGauge(t) * 100 + 1e-9)}% · Launch pay +${fmt(launchPayFor(s.hold))}${launchPayFor(s.hold) > 0 ? '' : ` (needs ${launchMinBoxes()})`}\nDrop-off +${fmt(dropoffPay(s.hold))}` : s.st === 'stack' ? 'Stacking' : s.st === 'board' ? 'Boarding' : s.st === 'deboard' ? 'Deboarding' : s.st === 'launch' ? 'Lifting off' : s.st === 'away' ? (crewWin(t) ? `On the way to Earth · crew ${crewOk(s.crew).length}/${maxPicks()}` : 'On the way to Earth') : 'Landing'; },
    btn: () => { const s = S.cg.sh, t = nowMs(); if (shipUpgradeBusy(S)) return [shipUpgradeLaunchReason(), false]; if (canLaunch(t)) return ['Launch', true]; if (crewWin(t)) return [`Pick crew · ${crewOk(s.crew).length}/${maxPicks()}`, true]; if (s.st === 'stack') return ['Stacking', false]; if (s.st !== 'pad') return ['In flight', false]; if (s.hold < holdCap()) return [`Hold ${s.hold}/${holdCap()}`, false]; if (s.req) return ['Launching…', false]; if (s.hold >= holdCap() && fuelAt(t) >= 1 && crewEnRoute(t)) return ['Crew en route', false]; if (launchReady(t)) return [`Needs ${launchMinBoxes()} crates`, false];
      return [fuelAt(t) < 1 ? 'Fueling' : 'Awaiting cargo', false]; },
    buy: () => { if (crewWin()) return crewOpen(); if (cgLaunch()) { launchEl.classList.remove('on'); window.__ps3d.launchTaps = (window.__ps3d.launchTaps || 0) + 1; closeUp('launch'); } } },
  shipUp: { name: 'Ship Upgrade', ico: 'ship', lock: () => shipUpgradeLocked(), get lockSub() { return shipUpgradeLockSub(); },  // gc/ship-upgrade: staff + docked + not mid-job
    lv: () => shipLvNow() + 1, max: () => shipLvNow() >= shipTop(), cost: () => shipUpgradeCost(), buy: () => buyShip(), ringNote: () => shipUpgradeRingNote(),
    big: (m) => { const a = shipRow(), b = m ? a : shipRow(shipLvNow() + 1); return [m ? `${a.hold}` : `${a.hold} → ${b.hold}`, 'hold']; },
    sub: (m) => { const a = shipRow(), i = shipLvNow(), ft = (k) => ( (CG.launchSec + CG.awaySec + CG.landSec) * shipRow(k).flight / 60 ).toFixed(1);
      if (m) return `${a.seats} seats\n${a.engines} engines\n${ft(i)} min flight`;
      const b = shipRow(i + 1); return `${a.seats} → ${b.seats} seats\n${a.engines} → ${b.engines} engines\n${ft(i)} → ${ft(i + 1)} min flight`; },
    meter: () => [CFG.econ.ship.lv.length, shipLvNow() + 1] },
  padUp: { name: 'Launch Pad', ico: 'ship', lock: () => padUpLocked(), lockSub: 'Upgrade while the ship is on the pad',   // issue 23 / GD: the pad's own level path (Lv10 = launch tower)
    lv: () => padLvNow(), max: () => padLvNow() >= PAD_UP.max, cost: () => padCost(), buy: () => buyPad(),
    big: (m) => m || padLvNow() + 1 >= PAD_LAUNCH_TOWER_LV ? ['Launch tower', 'crew access'] : ['Ladder', 'crew access'],
    sub: (m) => { const lv = padLvNow(); if (lv < PAD_LAUNCH_TOWER_LV - 1) return `Launch tower at Lv ${PAD_LAUNCH_TOWER_LV}`; if (lv === PAD_LAUNCH_TOWER_LV - 1) return 'Next level: the launch tower replaces the ladder'; return (m || lv >= 20) ? 'Control Tower built' : 'Control Tower at Lv 20'; },   // FLAG (GC2 Launch Pad card, do not change economy): still says Control Tower at Lv 20. Chopsticks now start at Lv10; this copy and pad prices are untouched.
    meter: () => [PAD_UP.max, Math.min(padLvNow(), PAD_UP.max)] },
  crew: { name: 'Return Crew', ico: 'habitat', crew: true },   // gc-crewpick: opened by crewPrompt / the ship card; no tap target of its own
  // gc-ui2 (item 3): station buildings with no upgrades yet
  soonLS: { name: 'Life Support', ico: 'ls', info: true, big: () => ['', ''], sub: () => 'Life Support upgrades coming soon' },
  soonDock: { name: 'Cargo Space Dock', ico: 'dock', info: true, bld: ['dock', 'yard'], big: () => ['', ''], sub: () => 'Dock upgrades coming soon' },   // gc-batch8: builds the Dock, then the Shipyard (Jacob 06:48 'from the Dock card')
  soonShipyard: { name: 'Shipyard', ico: 'shipyard', bld: 'yard',  // gc/ship-upgrade: after the yard is built, this is the ship-upgrade card (not the Launch Pad card)
    lock: () => shipUpgradeLocked(), get lockSub() { return shipUpgradeLockSub(); },
    lv: () => shipLvNow() + 1, max: () => shipLvNow() >= shipTop(), cost: () => shipUpgradeCost(), buy: () => buyShip(), ringNote: () => shipUpgradeRingNote(),
    big: (m) => { const a = shipRow(), b = m ? a : shipRow(shipLvNow() + 1); return [m ? `${a.hold}` : `${a.hold} → ${b.hold}`, 'hold']; },
    sub: (m) => { const a = shipRow(), i = shipLvNow(), ft = (k) => ( (CG.launchSec + CG.awaySec + CG.landSec) * shipRow(k).flight / 60 ).toFixed(1);
      if (m) return `${a.seats} seats\n${a.engines} engines\n${ft(i)} min flight`;
      const b = shipRow(i + 1); return `${a.seats} → ${b.seats} seats\n${a.engines} → ${b.engines} engines\n${ft(i)} → ${ft(i + 1)} min flight`; },
    meter: () => [CFG.econ.ship.lv.length, shipLvNow() + 1] },
  soonHabitat: { name: 'Habitat', ico: 'habitat', info: true, bld: 'hab', big: () => [`${Number.isFinite(+S.pop) ? +S.pop : CFG.crew0} / ${HAB_BEDS}`, 'people'], sub: () => 'Habitat upgrades coming soon' },   // gc-hab54: card reads N / 54 people (S.pop, beds HAB_BEDS). Price is CFG.econ.p2Prices.habitat ($750k).   // gc-batch8: bld = a Phase 2 building: 'Not built yet' card + Build button until bought (BLD), then this Coming soon card
  soonEng: { name: 'Engineering', ico: 'eng', info: true, big: () => ['', ''], sub: () => 'Engineering upgrades coming soon' },
};
// tap targets (p = card). objs: nodes whose world boxes make the rect; box: a world box made here (no own mesh); hl: what glows on tap
const nodesOf = (root, names) => root ? names.map(n => root.getObjectByName(n)).filter(Boolean) : [];
const _ub = new THREE.Box3(), _ub2 = new THREE.Box3(), _ub3 = new THREE.Box3(), _uv = new THREE.Vector3(), _uo = { x: 0, y: 0, z: 0 };
function upBox(nodes, hx, y1, hz, b) {   // world box around marker nodes: ±hx / ±hz metres, ground to y1
  b.makeEmpty(); for (const n of nodes) { n.getWorldPosition(_uv); b.expandByPoint(_uv.set(_uv.x - hx, 0, _uv.z - hz)); n.getWorldPosition(_uv); b.expandByPoint(_uv.set(_uv.x + hx, y1, _uv.z + hz)); } return b;
}
const UPT = [
  { id: 'drill', p: 'drill', site: MINE, objs: () => v3hDrillTap(), hl: () => v3hDrillTap() },
  { id: 'chute', p: 'chute', site: MINE, objs: () => v3hChuteTap(), hl: () => mrChuteHL() || v3hChuteTap() },   // ca-minerevamp: Chute_Glow when the GLB has it
  { id: 'refinery', p: 'purity', site: REF, objs: () => nodesOf(stationObjs[REF], ['Kiln_Drum', 'Tier_05', 'Tier_08', 'Base_GlowRed']), hl: () => nodesOf(stationObjs[REF], ['Kiln_Drum', 'Base_GlowRed']) },
  { id: 'fuelPlant', p: 'fuel', site: REF, box: (b) => { const n = nodesOf(stationObjs[REF], ['Fuel_Output']); return n.length ? upBoxRaised(n, 3.2, 0.45, 9, 3.2, b) : null; }, hl: () => [] },
  { id: 'padFuel', p: 'fuel', site: PADI, box: (b) => { if (padTanksMoved()) return padTankBox(b);   // gc/refuel10: Lv20+ the tanks sit at x -41.69, the box follows them
      const n = nodesOf(stationObjs[PADI], ['Hose_LOX', 'Hose_LCH4']); return n.length ? upBoxRaised(n, 2.4, 0.45, 8, 2.4, b) : padTankBox(b); }, hl: () => nodesOf(stationObjs[PADI], ['Hose_LOX', 'Hose_LCH4']),
    add: (b) => padTanksMoved() ? null : padTankBox(b),   // tanks stay; hose box no longer includes y=0 ground
    soft: (b) => padTankSoftBox(b) },   // gc/refuel10 GD try 2 (d): Lv20+ tanks grown to ≥ 60×60 CSS px; only picked when the ray hits no other target (never steals)
  { id: 'truck', p: 'truck', site: -1, own: true, objs: () => truckRoot ? [truckRoot] : [], hl: () => truckRoot ? [truckRoot] : [] },
  { id: 'truck2', p: 'truck', site: -1, own: true, objs: () => truck2Root && truck2Root.visible ? [truck2Root] : [], hl: () => truck2Root && truck2Root.visible ? [truck2Root] : [] },   // ca-truck2: the parked Truck 2 opens the same card (site -1 like Truck 1: no tap-invite glow clones)
  // Hull (docked only) opens the ship upgrade sheet. The hit is a meter-space box around the visual hull
  // (setFromObject applies the quantized skirt/hold node scale). The old integer bounding box (0..16383) only
  // overlapped the rocket at the skirt origin — the tower's bottom corner — whenever a test used it unscaled.
  { id: 'ship', p: 'shipUp', site: PADI, own: true,
    objs: () => shipDocked() && cg3.ship ? [cg3.ship] : [],
    box: (b) => shipHitBox(b),
    hl: () => { const h = shipDocked() && cg3.ship && cg3.ship.getObjectByName('Ship_Placeholder'); if (!h) return [];
      const ms = []; h.traverse(m => { if (m.isMesh && m.geometry && m.geometry.boundingSphere && m.geometry.boundingSphere.radius < 80) ms.push(m); }); return ms; } },
  // Base platform deck → the Launch Pad sheet. Not the crane (tower) and not the ladder.
  { id: 'padDeck', p: 'ship', site: PADI, box: (b) => padDeckBox(b), hl: () => [] },
  // gc-ui2 (EM 15:52 item 3): the main building of each station with no upgrades yet opens a 'Coming soon' card (gray box until its GLB is in)
  { id: 'lifeSupport', p: 'soonLS', site: 0, objs: () => soonObjs(0, ['LS_Paint', 'LS_Metal']), hl: () => soonObjs(0, ['LS_Paint', 'LS_Metal']) },
  { id: 'dock', p: 'soonDock', site: DOCKI, objs: () => soonObjs(DOCKI, ['Base_Paint', 'Base_Metal']), hl: () => soonObjs(DOCKI, ['Base_Paint', 'Base_Metal']) },
  // gc2/shipyard-crane (Jacob 11/17 8:33 AM PT, spec print_shop_and_shipyard_card.md): the glass 3D print shop opens its own upgrade card (BAY.printShop).
  // Before 'shipyard' so a ray on the print shop (also in that list) picks this card (ties go to the earlier target). No glow clones (hl empty).
  { id: 'printShop', p: 'printShop', site: SHIPI, objs: () => soonObjs(SHIPI, ['PS04_Static', 'PS04_Bridge', 'PS04_Head', 'PS04_PrintGlow']).filter(o => o !== phBox[SHIPI]), hl: () => [] },
  { id: 'shipyard', p: 'soonShipyard', site: SHIPI, objs: () => soonObjs(SHIPI, ['HB01_Static', 'HB01_DoorFront', 'HB01_DoorSide', 'HB01_Decks', 'HB01_Welders', 'HB01_BuildStack', 'HB20_Static', 'HB20_DoorFrontA', 'HB20_DoorFrontB', 'HB20_DoorSide', 'HB20_DecksA', 'HB20_DecksB', 'HB20_WeldersA', 'HB20_WeldersB', 'HB20_BuildStackA', 'HB20_BuildStackB', 'HB30_Static', 'HB30_DoorFrontA', 'HB30_DoorFrontB', 'HB30_DoorSide', 'HB30_DecksA', 'HB30_DecksB', 'HB30_WeldersA', 'HB30_WeldersB', 'HB30_BuildStackA', 'HB30_BuildStackB', 'HB30_ExtendedRoof', 'PS04_Static', 'PS04_Bridge', 'PS04_Head', 'PS04_PrintGlow']), hl: () => soonObjs(SHIPI, ['HB01_Static', 'HB20_Static', 'HB30_Static', 'PS04_Static']) },   // hall (lv19_b / lv20_c / lv30_c) + PS04; terrain and the invisible shipyard_base apron are excluded
  { id: 'habitat', p: 'soonHabitat', site: HABI, objs: () => habTapMeshes(), hl: () => habTapMeshes() },   // pinch-zoom: tower meshes only (no ground apron)
  { id: 'engineering', p: 'soonEng', site: 7, objs: () => engTapMeshes(), hl: () => engTapMeshes() },
  // gc-brkfade ticket 1 (Director 01:54, option a): the break room is part of the Pad, so a tap on it opens the Cargo Ship card. Meshes only (room,
  // helmet table, step; not the handler), no own / pose replay, no glow (hl empty). LAST in UPT: ties go to earlier targets in pickRay, and the
  // ship card's ucOpen lookup (first p === 'ship' at the site) still finds the ship entry.
  // Issue 23 / GD: the crane next to the ship (the launch tower; Lv10: the A&A tower too) opens the Launch Pad upgrade card. Meshes only, no glow.
  // It used to open nothing (blockedByTower still keeps the hull / pad deck from opening through it).
  { id: 'padTower', p: 'padUp', site: PADI, objs: () => padTowerObjs(), hl: () => [] },
  { id: 'breakroom', p: 'ship', site: PADI, objs: () => BRK.ok ? ['BR_room', 'BR_helmet', 'BR_step'].map(n => BRK.grp.getObjectByName(n)).filter(Boolean) : [], hl: () => [] },
];

function auditTapTargets() {
  const rows = [];
  for (const t of UPT) {
    const os = t.objs ? t.objs() : [];
    let box = null, boxVol = null;
    if (t.box) { box = t.box(_ub); if (box && !box.isEmpty()) { const s = box.getSize(new THREE.Vector3()); boxVol = +((s.x * s.y * s.z).toFixed(1)); } }
    const meshes = [];
    for (const o of os) o.traverse?.((m) => { if (m.isMesh && m.visible) meshes.push(m.name || m.type); });
    rows.push({ id: t.id, card: t.p, site: t.site, meshN: meshes.length, meshes: meshes.slice(0, 8), hasBox: !!t.box, boxVol, mode: t.box && !os.length ? 'box-only' : (os.length ? 'mesh' : 'empty') });
  }
  window.__ps3d.tapAudit = rows;
  console.info('tapAudit', rows.map((r) => r.id + ':' + r.mode + ':meshes=' + r.meshN + (r.boxVol != null ? ':boxVol=' + r.boxVol : '')).join(' | '));
  return rows;
}
function soonObjs(i, names) {          // the station GLB's main building nodes, else its gray placeholder box (if it is still shown)
  const n = nodesOf(stationObjs[i], names); if (n.length) return n;
  return phBox[i] && phBox[i].parent && phBox[i].visible ? [phBox[i]] : [];
}

function upBoxRaised(nodes, hx, y0, y1, hz, b) {   // like upBox but floor at y0 (not ground) so a ground ray misses
  b.makeEmpty(); for (const n of nodes) { n.getWorldPosition(_uv); b.expandByPoint(_uv.set(_uv.x - hx, y0, _uv.z - hz)); n.getWorldPosition(_uv); b.expandByPoint(_uv.set(_uv.x + hx, y1, _uv.z + hz)); } return b;
}
function habTapMeshes() {
  // Habitat card: Hab_Paint / Hab_Glass / airlock frame — skip any mesh whose bounds sit on the ground apron (max.y < 1.2).
  const root = stationObjs[HABI]; if (!root) return soonObjs(HABI, ['Hab_Paint', 'Hab_Glass']);
  const named = nodesOf(root, ['Hab_Paint', 'Hab_Glass', 'Hab_Airlock', 'Airlock_Frame', 'Hab_Metal']);
  const out = [];
  const consider = named.length ? named : [root];
  for (const o of consider) o.traverse((m) => {
    if (!m.isMesh || !m.visible || !m.geometry) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    _ub.makeEmpty().expandByObject(m);
    if (_ub.isEmpty()) return;
    if (_ub.max.y < 1.2) return;   // ground / apron slab
    out.push(m);
  });
  return out.length ? out : soonObjs(HABI, ['Hab_Paint', 'Hab_Glass']);
}
function engTapMeshes() {
  const root = stationObjs[7]; if (!root) return [];
  const out = [];
  root.traverse((m) => {
    if (!m.isMesh || !m.visible || !m.geometry) return;
    _ub.makeEmpty().expandByObject(m);
    if (_ub.isEmpty() || _ub.max.y < 1.0) return;
    out.push(m);
  });
  return out;
}
const PAD_TANKS = { min: [-19.9, 0.4, -10.7], max: [-11.6, 10.9, -0.5] };   // pad-local tanks; y0=0.4 so ground in front of Habitat/pad doesn't count as fuel
// gc/refuel10: the tank box follows the tanks (PAD_TANKS_POS in pad_mechazilla.mjs: 'below' x -16.54, 'lv20' x -41.69, same z), and no longer needs
// Hose_LOX (the hoses are hidden at Lv10+). Below Lv20 the box is exactly the old one.
const padTanksMoved = () => padLvNow() >= PAD_MZ_LV;
const padTanksDx = () => padTanksMoved() ? PAD_TANKS_POS.lv20.x - PAD_TANKS_POS.below.x : 0;
// gc/refuel10 GD try 2 (d): at pad Lv20+ the moved tanks project to ~21×30 px. Their 'soft' tap box is the tank box grown about its centre until it
// projects to at least PAD_TANK_MIN_PX × PAD_TANK_MIN_PX CSS px (current camera, so pinch zoom keeps it ≥ 60), still placed from PAD_TANKS_POS via padTankBox.
// pickRay only uses a soft box when the ray hits no other target, so the ship, pad platform, tower etc. keep every tap their own box/mesh gets.
const PAD_TANK_MIN_PX = 64, _usc = new THREE.Vector3(), _uss = new THREE.Vector3();
function boxRectPx(b) { camera.updateMatrixWorld(); let l = Infinity, r = -Infinity, tp = Infinity, bt = -Infinity;
  for (let i = 0; i < 8; i++) { toScreen(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z, camera, _uo); if (_uo.z > 1) return null; l = Math.min(l, _uo.x); r = Math.max(r, _uo.x); tp = Math.min(tp, _uo.y); bt = Math.max(bt, _uo.y); }
  return { l, r, t: tp, b: bt }; }
function padTankSoftBox(b) {
  if (!padTanksMoved() || !padTankBox(b) || b.isEmpty()) return null;
  b.getCenter(_usc); b.getSize(_uss);
  for (let k = 0; k < 4; k++) { const r = boxRectPx(b); if (!r) return null; const w = r.r - r.l, h = r.b - r.t; if (w >= PAD_TANK_MIN_PX && h >= PAD_TANK_MIN_PX) break;
    const fx = w < PAD_TANK_MIN_PX ? PAD_TANK_MIN_PX / Math.max(1, w) : 1, fy = h < PAD_TANK_MIN_PX ? PAD_TANK_MIN_PX / Math.max(1, h) : 1;
    _uss.x *= fx * 1.02; _uss.y *= fy * 1.02; _uss.z *= fy * 1.02; b.setFromCenterAndSize(_usc, _uss); }
  return b; }
function padTankBox(b) {
  // gc/refuel10 try 2: at Lv20+ the box is the moved tanks' own world bounds (Pad_Tanks GLB, placed by pad_mechazilla from PAD_TANKS_POS.lv20). The pad-local
  // PAD_TANKS box + dx sat ~10 m (≈25 px) right of the drawn tanks (the tanks GLB rides the tower mount, not the pad origin). Fallback: PAD_TANKS + dx.
  const T = padTanksMoved() && MZ && MZ.T && MZ.T.tanks; if (T && T.visible) { T.updateWorldMatrix(true, true); b.makeEmpty().expandByObject(T); if (!b.isEmpty()) return b; }
  const o = stationObjs[PADI]; if (!o) return null; o.updateWorldMatrix(true, false); const dx = padTanksDx();
  b.makeEmpty(); for (let i = 0; i < 8; i++) b.expandByPoint(_uv.set((i & 1 ? PAD_TANKS.max[0] : PAD_TANKS.min[0]) + dx, i & 2 ? PAD_TANKS.max[1] : PAD_TANKS.min[1], i & 4 ? PAD_TANKS.max[2] : PAD_TANKS.min[2]).applyMatrix4(o.matrixWorld)); return b; }
const PAD_DECK = { min: [-11, 0.05, -18], max: [13, 2.6, 11] };   // pad platform slab (cam-side +Z for phone taps); skip crane tower (~z≥12) and LOX/LCH4 (x≲-12)
function shipDocked() { return !!(cg3.ship && cg3.ship.visible && S.cg && S.cg.sh && S.cg.sh.st === 'pad' && !shipUpgradeBusy(S) && !SU.T.carrying); }  // gc/ship-upgrade: not while seated on the transporter
function shipHitBox(b) {   // meter-space hull only. Quantized skirt/hold bounds are 0..16383; setFromObject on those
  // without a sane scale blows the hit volume up to the tower corner and the deck. Skip any mesh whose
  // bounding sphere is still in that integer space, and add a fixed metre box around the skirt origin.
  if (!shipDocked()) return null;
  const hull = cg3.ship.getObjectByName('Ship_Placeholder'); if (!hull) return null;
  hull.updateWorldMatrix(true, true); b.makeEmpty();
  hull.traverse(m => {
    if (!m.isMesh || !m.geometry) return;
    const bs = m.geometry.boundingSphere; if (bs && bs.radius > 80) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    b.expandByObject(m);
  });
  const sk = cg3.skirt;
  if (sk) { sk.updateWorldMatrix(true, true); sk.getWorldPosition(_uv); const x = _uv.x, y = _uv.y, z = _uv.z;
    b.expandByPoint(_uv.set(x - 6.5, y - 0.2, z - 6.5)); b.expandByPoint(_uv.set(x + 6.5, y + 7, z + 6.5)); }
  if (b.isEmpty()) return null;
  b.expandByScalar(0.7); return b;
}
function padTowerObjs() { const o = [], c = cg3.padArt && cg3.padArt.getObjectByName('Crane'); if (c) o.push(c); if (TW.T.root && TW.T.active) o.push(TW.T.root); if (CT.T.root && CT.T.active) o.push(CT.T.root); return o; }
function padDeckBox(b) { const o = cg3.padArt; if (!o) return null; o.updateWorldMatrix(true, false); b.makeEmpty();
  for (let i = 0; i < 8; i++) b.expandByPoint(_uv.set(i & 1 ? PAD_DECK.max[0] : PAD_DECK.min[0], i & 2 ? PAD_DECK.max[1] : PAD_DECK.min[1], i & 4 ? PAD_DECK.max[2] : PAD_DECK.min[2]).applyMatrix4(o.matrixWorld));
  return b;
}
const _lwp = new THREE.Vector3(), _lhit = new THREE.Vector3();
function blockedByTower(ray, d) {   // the crane (launch tower) and Control Tower sit in front of the pad. A ray that hits them first opens nothing on the hull / deck (the pad card still wins via padTower).
  if (!(d < 1e8) || !ray) return false;
  const objs = [];
  const crane = cg3.padArt && cg3.padArt.getObjectByName('Crane'); if (crane) objs.push(crane);
  if (TW.T.root && TW.T.active) objs.push(TW.T.root);
  if (CT.T.root && CT.T.active) objs.push(CT.T.root);
  if (!objs.length) return false;
  _urc.ray.copy(ray);
  for (const o of objs) { const h = _urc.intersectObject(o, true); if (h.length > 0 && h[0].distance + 0.2 < d) return true; }
  return false;
}
function hitNearLadder(ray) {   // a ray aimed at Ladder_Foot opens nothing (the marker is not a target, and it is not the hull)
  if (!ray) return false;
  const n = cg3.padArt && cg3.padArt.getObjectByName('Ladder_Foot'); if (!n) return false;
  n.getWorldPosition(_lwp);
  const ox = _lwp.x - ray.origin.x, oy = _lwp.y - ray.origin.y, oz = _lwp.z - ray.origin.z;
  const t = ox * ray.direction.x + oy * ray.direction.y + oz * ray.direction.z;
  if (t < 0) return false;
  _lhit.copy(ray.origin).addScaledVector(ray.direction, t);
  return _lhit.distanceTo(_lwp) < 1.7;
}
const upShown = (o) => { for (let n = o; n; n = n.parent) if (!n.visible) return false; return true; };   // own: the object itself must show (truck / ship); else only its parents (hidden Tier_NN boxes still widen the tap rect)
const upSiteNow = () => nearSite(camX);   // the station the camera is at (not S.site, which flips at the start of a glide)
let upWhy = '';                        // why the last upRect() gave null (QA: upRects() reports it per target)
function upRect(t) {                   // projected CSS-px rect of a target now, or null (other station, not loaded, hidden, behind the camera, off screen)
  upWhy = '';
  if (t.site >= 0 && t.site !== S.site) { upWhy = 'other station'; return null; }
  if (!upSettled()) { upWhy = 'camera sliding'; return null; }      // gc-ui2: never measure mid-glide (lists were one station behind)
  let b = null;
  if (t.box) b = t.box(_ub);
  else { const os = t.objs().filter(o => upShown(t.own ? o : o.parent)); if (!os.length) { upWhy = 'not loaded / hidden'; return null; } _ub.makeEmpty(); for (const o of os) { o.updateWorldMatrix(true, true); _ub.expandByObject(o); } b = _ub; }
  if (b && t.add) { const b2 = t.add(_ub2); if (b2 && !b2.isEmpty()) b.union(b2); }   // gc-ui2: extra world box (pad fuel tanks)
  if (b && t.soft) { const b3 = t.soft(_ub3); if (b3 && !b3.isEmpty()) b.union(b3); }   // gc/refuel10: the grown Lv20 tank tap box (rect / highlight ring = what a tap opens)
  if (!b || b.isEmpty()) { upWhy = 'not loaded'; return null; }
  camera.updateMatrixWorld();
  let l = Infinity, r = -Infinity, tp = Infinity, bt = -Infinity;
  for (let i = 0; i < 8; i++) {
    toScreen(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z, camera, _uo);
    if (_uo.z > 1) { upWhy = 'behind camera'; return null; } l = Math.min(l, _uo.x); r = Math.max(r, _uo.x); tp = Math.min(tp, _uo.y); bt = Math.max(bt, _uo.y);
  }
  if (r < 0 || l > W || bt < 0 || tp > H) { upWhy = 'off screen'; return null; }
  return { l, r, t: tp, b: bt };
}
const UP_R = 44;                       // tap radius floor (CSS px)
// gc-tapfix (EM 20:18, QA B1 + the truck→Chute auto-check row): the object whose OWN visible mesh is under the finger, nearest the camera, wins
// (a ray from the touch point; box-only targets such as the Refinery fuel plant and the pad hoses/tanks take part with their world box).
// The projected rects (and their 44 px floor) are only the fallback when the ray hits no target, so a parked truck's rect no longer covers the
// Chute's own dome / belt, and the Chute's rect no longer covers the truck. Movers (truck, ship): a touch also counts a pose the mover had up to
// UP_GRACE ms before the touch (the frame the finger aimed at), so a truck that drives off under the finger still opens its own card.
// ca-tapfix2 (Director, EM 21:54): the TRUCK wins over the chute wherever they overlap on screen. Nearest own mesh still picks first; then, if the
// pick is the chute and the finger is on the truck's own 3D box (now, or a pose within UP_GRACE: a truck driving under the finger), the truck opens.
// That covers the Mine spots where the ray goes through the parked truck's box (above the bed, by the cab) and hits the chute behind it, and a
// moving truck whose mesh is behind a nearer chute mesh. UP_WINS[id] = the targets id beats; every other pair stays nearest-hit.
const UP_WINS = { truck: ['chute'], ship: ['padDeck'] };   // the hull wins where it overlaps the pad deck
const UP_GRACE = 300, _urc = new THREE.Raycaster(), _urn = new THREE.Vector2(), _urr = new THREE.Ray(), _urm = new THREE.Matrix4(), _urp = new THREE.Vector3();
const UPPOSE = UPT.filter(t => t.own).map(t => ({ t, n: 0, i: 0, buf: Array.from({ length: 32 }, () => ({ at: 0, m: new THREE.Matrix4() })) }));
// ca-tapfix2 (chute 2-tap): the camera's own poses too. After a card closes, the card camera eases back (UC, frame-dt based: under load it takes
// seconds); a finger aimed at the frame on screen landed after the view moved, the pick at touchstart found nothing and the tap only closed (QA: 'needed 2 taps').
const UP_CAMG = 700;   // camera poses: as long as UP_WAIT (a slow frame can hold the zoomed view on screen that long); only used when the camera now shows nothing there
const UPCAM = { n: 0, i: 0, buf: Array.from({ length: 64 }, () => ({ at: 0, mw: new THREE.Matrix4(), pm: new THREE.Matrix4(), pi: new THREE.Matrix4() })) };
const _ucP = new THREE.Vector3(), _ucQ = new THREE.Quaternion(), _ucS = new THREE.Vector3(), _ucM = new THREE.Matrix4(), _ucMi = new THREE.Matrix4();
function upAtCam(e, f) {               // run f() with the camera put back at a recorded pose (rects + rays see that frame), then restore it
  const c = camera; _ucP.copy(c.position); _ucQ.copy(c.quaternion); _ucS.copy(c.scale); _ucM.copy(c.projectionMatrix); _ucMi.copy(c.projectionMatrixInverse);
  e.mw.decompose(c.position, c.quaternion, c.scale); c.projectionMatrix.copy(e.pm); c.projectionMatrixInverse.copy(e.pi); c.updateMatrixWorld(true);
  try { return f(); } finally { c.position.copy(_ucP); c.quaternion.copy(_ucQ); c.scale.copy(_ucS); c.projectionMatrix.copy(_ucM); c.projectionMatrixInverse.copy(_ucMi); c.updateMatrixWorld(true); }
}
function upPoseRec() {                 // frame(), after render: each mover's root world matrix (ring buffer, ~0.5 s at 60 fps) + the camera pose drawn
  const at = performance.now();
  { const e = UPCAM.buf[UPCAM.i]; e.at = at; e.mw.copy(camera.matrixWorld); e.pm.copy(camera.projectionMatrix); e.pi.copy(camera.projectionMatrixInverse); UPCAM.i = (UPCAM.i + 1) % UPCAM.buf.length; UPCAM.n = Math.min(UPCAM.n + 1, UPCAM.buf.length); }
  for (const h of UPPOSE) { const o = h.t.objs()[0]; if (!o) { h.n = 0; continue; } const e = h.buf[h.i]; e.at = at; e.m.copy(o.matrixWorld); e.r = upRect(h.t); h.i = (h.i + 1) % h.buf.length; h.n = Math.min(h.n + 1, h.buf.length); }
}
function upMeshes(t) { const ms = []; for (const o of t.objs()) { if (!upShown(t.own ? o : o.parent)) continue; o.traverse(m => { if (m.isMesh && upShown(m)) ms.push(m); }); } return ms; }
function upRectG(t, t0) {              // ca-tapfix2 (EM 23:12): a mover's rect now, or (touch time given) its rect in a frame within the grace: a truck that left the screen in one slow frame is still the truck the finger aimed at
  const r = upRect(t); if (r || t0 == null) return r; const h = UPPOSE.find(q => q.t === t); if (!h) return null;
  let best = null; for (const e of upPoseIn(h, t0)) if (e.r && (!best || e.at > best.at)) best = e; return best ? best.r : null;
}
function upPoseIn(h, t0, g = UP_GRACE) {             // the mover poses a touch at t0 may have aimed at: every frame since t0 − UP_GRACE, plus the frame on screen at t0 − UP_GRACE (slow frames)
  let old = null; const out = [];
  for (let k = 0; k < h.n; k++) { const e = h.buf[k]; if (e.at >= t0 - g) out.push(e); else if (!old || e.at > old.at) old = e; }
  if (old) out.push(old); return out;
}
function upRayDist(t, ray) {           // nearest hit of this target's own visible meshes (box-only targets: their world box) along ray, or Infinity
  let d;
  if (t.box) { d = Infinity; const b = t.box(_ub); if (b && !b.isEmpty() && ray.intersectBox(b, _urp)) d = _urp.distanceTo(ray.origin);
    const b2 = t.add && t.add(_ub2); if (b2 && !b2.isEmpty() && ray.intersectBox(b2, _urp)) d = Math.min(d, _urp.distanceTo(ray.origin)); }
  else { _urc.ray.copy(ray); const h = _urc.intersectObjects(upMeshes(t), false); d = h.length ? h[0].distance : Infinity; }
  if ((t.id === 'ship' || t.id === 'padDeck') && (hitNearLadder(ray) || blockedByTower(ray, d))) return Infinity;   // no ladder, and the tower in front wins nothing
  return d;
}
function upBoxDist(h, ray, t0) {      // a mover's own 3D box along ray: now, and (t0 given) every pose within the grace; { d: nearest entry or Infinity, past }
  const o = h.t.objs()[0]; o.updateWorldMatrix(true, true); _ub.makeEmpty().expandByObject(o);
  let d = ray.intersectBox(_ub, _urp) ? _urp.distanceTo(ray.origin) : Infinity, past = false;
  if (t0 != null) for (const e of upPoseIn(h, t0)) {
    _urm.copy(e.m).invert().premultiply(o.matrixWorld); _urr.copy(ray).applyMatrix4(_urm); if (_urr.intersectBox(_ub, _urp)) { const dk = _urp.distanceTo(_urr.origin); if (dk < d) { d = dk; past = true; } } }
  return { d, past };
}
function pickRay(x, y, t0) {           // t0: touch time (performance.now) → movers also try their poses since t0 − UP_GRACE; undefined = this frame only
  camera.updateMatrixWorld(); _urn.set(x / W * 2 - 1, -(y / H) * 2 + 1); _urc.setFromCamera(_urn, camera); const ray = _urc.ray.clone();
  let best = null, bD = Infinity;
  for (const t of UPT) {
    const r = t.own ? upRectG(t, t0) : upRect(t); if (!r) continue;
    let d = upRayDist(t, ray), past = false;
    const h = t0 != null && UPPOSE.find(q => q.t === t);
    if (h && h.n) { const o = t.objs()[0]; for (const e of upPoseIn(h, t0)) {
      _urm.copy(e.m).invert().premultiply(o.matrixWorld); _urr.copy(ray).applyMatrix4(_urm); const dk = upRayDist(t, _urr); if (dk < d) { d = dk; past = true; } } }   // the ray in the mover's frame then, moved to its pose now
    if (d < bD) { bD = d; best = { t, r, ray: true, past, d: +d.toFixed(2) }; }
  }
  if (best) for (const h of UPPOSE) {    // ca-tapfix2: a mover that beats the picked target (UP_WINS) wins wherever its 3D box (now, or a pose within the grace) is under the finger
    const t = h.t; if (t === best.t || !(UP_WINS[t.id] || []).includes(best.t.id)) continue; const r = upRectG(t, t0); if (!r) continue;
    const b = upBoxDist(h, ray, t0); if (b.d < Infinity && !((t.id === 'ship' || t.id === 'padDeck') && (hitNearLadder(ray) || blockedByTower(ray, b.d)))) { best = { t, r, ray: true, box: true, past: b.past, d: +b.d.toFixed(2), over: best.t.id }; break; }
  }
  if (!best) for (const h of UPPOSE) {   // no mesh under the finger: a mover's own 3D box (now, or a pose within the grace) before the screen rects (the gap between cab and bed)
    const t = h.t, r = upRectG(t, t0); if (!r) continue; const { d, past } = upBoxDist(h, ray, t0);
    if (d < bD && !((t.id === 'ship' || t.id === 'padDeck') && (hitNearLadder(ray) || blockedByTower(ray, d)))) { bD = d; best = { t, r, ray: true, box: true, past, d: +d.toFixed(2) }; }
  }
  if (!best) for (const t of UPT) {     // gc/refuel10 GD try 2 (d): a soft (grown) tap box only when the ray hit no target's own box / mesh: never steals a tap
    if (!t.soft || (t.site >= 0 && t.site !== S.site)) continue; const b = t.soft(_ub3); if (!b || b.isEmpty() || !ray.intersectBox(b, _urp)) continue;
    const r = upRect(t); if (r) { best = { t, r, ray: true, soft: true, d: +_urp.distanceTo(ray.origin).toFixed(2) }; break; } }
  window.__ps3d.lastRay = best ? { id: best.t.id, d: best.d, past: best.past, box: !!best.box, soft: !!best.soft, over: best.over || null } : null;
  return best;
}
function pickUp(x, y, t0) {            // pinch-zoom: MESH/BOX RAY only — never the old screen-rect fallback (it opened Habitat from ground in front).
  const h = pickRay(x, y, t0); if (h || t0 == null) return h;
  for (const e of upPoseIn(UPCAM, t0, UP_CAMG).sort((a, b) => b.at - a.at)) { const p = upAtCam(e, () => pickRay(x, y, t0)); if (p) { p.cam = 'past'; window.__ps3d.lastRay = Object.assign({}, window.__ps3d.lastRay, { cam: 'past' }); return p; } }
  return null; }
function pickRect(x, y) {              // the old screen-rect pick (smallest rect the finger is inside, else the nearest ≥ 44 px grown rect): fallback only
  let best = null, bA = Infinity, near = null, nD = Infinity;
  for (const t of UPT) {
    const r = upRect(t); if (!r) continue;
    if (x >= r.l && x <= r.r && y >= r.t && y <= r.b) { const a = (r.r - r.l) * (r.b - r.t); if (a < bA) { bA = a; best = { t, r }; } continue; }
    const cx = (r.l + r.r) / 2, cy = (r.t + r.b) / 2, hx = Math.max(UP_R, (r.r - r.l) / 2), hy = Math.max(UP_R, (r.b - r.t) / 2);
    if (Math.abs(x - cx) > hx || Math.abs(y - cy) > hy) continue;
    const d = Math.hypot(Math.max(r.l - x, 0, x - r.r), Math.max(r.t - y, 0, y - r.b)); if (d < nD) { nD = d; near = { t, r }; }
  }
  return best || near;
}
// tap highlight: ~200 ms cyan emissive pulse on the target's own meshes (per-mesh material clones, restored + disposed after) + a ring on its rect
const HL = { t: -1, list: [] }, HL_SEC = 0.2, HL_C = new THREE.Color(0x3ad0ff);
function hlEnd() {
  for (const e of HL.list) { if (e.m.material === e.cl) e.m.material = e.orig; (Array.isArray(e.cl) ? e.cl : [e.cl]).forEach((c, i) => { if (c !== (Array.isArray(e.orig) ? e.orig[i] : e.orig)) c.dispose(); }); }
  if (HL.t >= 0) window.__ps3d.hlDur = Math.round(performance.now() - HL.t0);   // QA: how long the last pulse really showed
  clearTimeout(HL.to); HL.list.length = 0; HL.t = -1; window.__ps3d.hlOn = false;
}
function hlStart(t, r) {
  hlEnd(); HL.id = t.id;
  for (const root of t.hl()) root.traverse((m) => {
    if (!m.isMesh || !m.visible || !m.material) return;
    const orig = m.material, arr = Array.isArray(orig) ? orig : [orig];
    if (!arr.some(c => c.emissive && !c.transparent && !c.userData.v3hShade)) return;
    const cl = arr.map(c => c.emissive && !c.transparent && !c.userData.v3hShade ? c.clone() : c);
    const e = { m, orig, cl: Array.isArray(orig) ? cl : cl[0], src: arr }; m.material = e.cl; HL.list.push(e);
  });
  HL.t = 0; HL.t0 = performance.now(); HL.to = setTimeout(hlEnd, (window.__ps3d.qaHlSec || HL_SEC) * 1000 + 30); window.__ps3d.hlOn = true;   // timer too: the glow ends on time even if frames stall
  window.__ps3d.hlMeshes = HL.list.length; window.__ps3d.hlCount = (window.__ps3d.hlCount || 0) + 1;
  const p = 6, w = Math.max(r.r - r.l + 2 * p, UP_R), h = Math.max(r.b - r.t + 2 * p, UP_R), cx = (r.l + r.r) / 2, cy = (r.t + r.b) / 2;
  Object.assign(upHlEl.style, { left: (cx - w / 2) + 'px', top: (cy - h / 2) + 'px', width: w + 'px', height: h + 'px' });
  upHlEl.classList.remove('on'); void upHlEl.offsetWidth; upHlEl.classList.add('on');
}
upHlEl.addEventListener('animationend', () => upHlEl.classList.remove('on'));
// gc-afford (Jacob 8:37 AM PT via GD/EM 08:39, option A; replaces UI-2 item 7's first-tap rule S.tg): a tappable object (UPT target with a station and
// hl() meshes) softly pulses its OWN emissive toward cyan while the player can afford what its card would buy: the next upgrade (not maxed, not locked),
// or the build price of its station's unbuilt Phase 2 building (Dock, Shipyard once the Dock is built, Habitat). It stops the frame they can't (a buy,
// a spend, max level, built-but-info). Same look as before (0x3ad0ff, ~1.5 s cycle on the game clock, reduced motion = steady faint glow); no new art.
// Clones are made per target when it starts pulsing (only meshes of that object, so other objects sharing a material never glow) and disposed when it
// stops (the mesh gets its original material object back; originals are never written). A dimmed unbuilt building's materials are transparent, so they
// are cloned too (u.bld0 marks them). buildSt() stops the station's pulse before bldApply() restores the model. Taps no longer end the pulse; S.tg is unused.
const GLOW = { list: [], on: {}, C: new THREE.Color(0x3ad0ff), per: 1.5, amt: .25, rm: .4 };
const GLOW_T = UPT.filter(t => t.site >= 0);
const glowRM = () => matchMedia('(prefers-reduced-motion: reduce)').matches || Q.get('rm') === '1';
function glowWant(t) {                 // can the player pay for what this object's card buys right now? No allocations.
  const P = UP[t.p]; if (!P) return false;
  if (P.bld) { const k = bldOf(t.site); if (!k || isBuilt(k)) return false; const B = BLD[k]; return !(B.req && !isBuilt(B.req)) && canPay(B.price()); }
  if (P.info || P.launch || !P.cost) return false;
  return !P.max() && !(P.lock && P.lock()) && canPay(P.cost());
}
function glowStart(t) {                // clone this target's meshes; false while its model isn't loaded yet (tried again next frame)
  const roots = t.hl(); if (!roots.length) return false; let n = 0;
  for (const root of roots) root.traverse((m) => {
    if (!m.isMesh || !m.material) return;
    const orig = m.material, arr = Array.isArray(orig) ? orig : [orig], ok = (c) => c.emissive && !c.userData.v3hShade && (!c.transparent || c.userData.bld0);
    if (!arr.some(ok)) return;
    const cl = arr.map(c => ok(c) ? c.clone() : c);
    const e = { site: t.site, id: t.id, m, orig, cl: Array.isArray(orig) ? cl : cl[0], cla: cl, src: arr };
    m.material = e.cl; GLOW.list.push(e); n++;
  });
  return n > 0;
}
function glowStopT(id) {
  for (let i = GLOW.list.length - 1; i >= 0; i--) { const e = GLOW.list[i]; if (e.id !== id) continue;
    if (e.m.material === e.cl) e.m.material = e.orig; else for (const h of HL.list) if (h.m === e.m && h.orig === e.cl) h.orig = e.orig;   // tap highlight active: it restores the original
    e.cla.forEach((c, j) => { if (c !== e.src[j]) c.dispose(); }); GLOW.list.splice(i, 1); }
  GLOW.on[id] = false;
}
function glowStop(site) { for (const t of GLOW_T) if (t.site === site && GLOW.on[t.id]) glowStopT(t.id); }
function glowTap() {}                  // taps no longer end the pulse (gc-afford); kept so tap() is unchanged
function updGlow() {
  for (const t of GLOW_T) { const w = glowWant(t);
    if (w && !GLOW.on[t.id]) GLOW.on[t.id] = glowStart(t); else if (!w && GLOW.on[t.id]) glowStopT(t.id); }
  if (!GLOW.list.length) return;
  const k = glowRM() ? GLOW.rm : .5 - .5 * Math.cos((time / SPD) / GLOW.per * Math.PI * 2), a = GLOW.amt * k;
  for (const e of GLOW.list) { if (e.m.material !== e.cl) continue;   // something else (tap highlight) has the mesh right now
    for (let j = 0; j < e.cla.length; j++) { const c = e.cla[j], o = e.src[j]; if (c === o) continue;
      c.emissive.copy(o.emissive).lerp(GLOW.C, a); const i0 = o.emissiveIntensity; c.emissiveIntensity = i0 + (Math.max(i0, 1) - i0) * k; } }
}
Object.defineProperty(window.__ps3d, 'glow', { configurable: true, get: () => ({ on: [...new Set(GLOW.list.map(e => e.id))], want: GLOW_T.filter(glowWant).map(t => t.id),
  n: GLOW.list.length, list: GLOW.list }) });   // QA (gc-afford)
function updHL() {                     // wall clock (not the clamped frame dt), so the pulse stays ~200 ms even when frames are slow
  if (HL.t < 0) return; const u = (performance.now() - HL.t0) / 1000 / (window.__ps3d.qaHlSec || HL_SEC);   // qaHlSec: QA-only slow pulse for screenshots if (u >= 1) return hlEnd();
  const k = Math.sin(u * Math.PI);
  for (const e of HL.list) (Array.isArray(e.cl) ? e.cl : [e.cl]).forEach((c, i) => { const o = e.src[i]; if (c === o) return; c.emissive.copy(o.emissive).lerp(HL_C, k); c.emissiveIntensity = o.emissiveIntensity + (1.6 - o.emissiveIntensity) * k; });
}
// open / close (UI-3 motion, all CSS: transform + opacity only). Open 240 ms (140 ease-out to 1.05, 100 ease-in-out to 1); close 120 ms card / 160 ms scrim, then hidden.
// prefers-reduced-motion: 120 ms opacity fade only (CSS media query). The scrim blocks the 3D view while open; HUD stays visible under it.
const upScrim = $('upScrim'), upIn = $('upIn'), upH2 = $('upH2');
let upCloseT = 0, upTapT = null;
// gc-ui2 (EM 15:53 item 6): the card stays centred; while it is open the camera eases (UC_SEC, smoothstep) so the tapped object's whole projected box (and
// its highlight) sits in the strip between the HUD and the card's top edge (fitBox on that strip: re-centre, pull back only if needed), and eases
// back to the station's normal view when the card closes (faster on a swipe / station change, so the glide isn't held back).
const UC = { want: 0, p: 0, w: 0, lx: 0, ly: 0, lz: 0, k: 1, t: null, dur: .35, fit: null };
function ucBand() { const top = Math.max(hudEl.getBoundingClientRect().bottom, safeArea().t) + 6 + 6, bot = upEl.offsetTop - 10 - 6; return { top, bot, m: 14 }; }   // + 6 px each side for the highlight ring
function ucOpen(t) {
  if (!t || !camera.userData.dist) { UC.t = null; return; }
  const r0 = upRect(t); if (!r0) { UC.t = null; return; }
  const bb = ucBand(), b = new THREE.Box3();
  if (t.box) t.box(b); else { for (const o of t.objs()) { o.updateWorldMatrix(true, true); b.expandByObject(o); } }
  if (t.add) { const b2 = t.add(new THREE.Box3()); if (b2 && !b2.isEmpty()) b.union(b2); }
  if (t.id === 'padFuel' && upEl.offsetLeft < 220 && cg3.ship && upShown(cg3.ship)) { cg3.ship.updateWorldMatrix(true, true); b.expandByObject(cg3.ship); }   // gc-ui3 (EM 17:40 item 5): the Fuel card frames the rocket too, so its nose and the tank tops stay below the HUD (phones only; gc-ui3b: wide screens frame as in 5c14647)
  if (b.isEmpty()) { UC.t = null; return; }
  const mc = camera.clone(); mc.clearViewOffset();
  const k0 = CAMLOOK.k > 0 ? CAMLOOK.k : 1, phone = upEl.offsetLeft < 220;   // same phone test as the pad-fuel line above (gc-ui3b): the centred 305 px card sits at left < 220 only on a narrow viewport
  const tg = fitBox(mc, b, k0, bb, phone ? k0 * 1.15 : 0);   // phones: at most 15% past the station frame. Desktop (offsetLeft >= 220): uncapped fitBox, the 74e7f02 pull-back. Close still eases UC.w to 0. Shipyard CAM_OVERRIDE is the resting frame either way.
  if (!tg.fit) { UC.t = null; window.__ps3d.ucFit = { id: t.id, fit: false }; return; }
  if (UC.w <= 0) Object.assign(UC, { lx: tg.lx, ly: tg.ly, lz: tg.lz, k: tg.k });
  Object.assign(UC, { want: 1, t, dur: .35, tg }); window.__ps3d.ucFit = { id: t.id, fit: true, k: +tg.k.toFixed(3), band: [bb.top, bb.bot] };
}
function ucClose(why) { UC.want = 0; UC.dur = why === 'swipe' || why === 'site' ? .15 : .35; }
function updUC(dt) {                   // frame(): ease the blend weight; glide the look point toward the current target (a card switched while open)
  if (UC.want === 0 && UC.p === 0) return;
  UC.p = clamp(UC.p + (UC.want ? dt : -dt) / UC.dur, 0, 1); UC.w = fss(UC.p);
  if (UC.tg) { const a = 1 - Math.exp(-dt * 10); UC.lx += (UC.tg.lx - UC.lx) * a; UC.ly += (UC.tg.ly - UC.ly) * a; UC.lz += (UC.tg.lz - UC.lz) * a; UC.k += (UC.tg.k - UC.k) * a; }
  if (UC.p === 0) { UC.t = UC.tg = null; return; }
  if (upCur && UC.t && upHlEl.classList.contains('on')) { const r = upRect(UC.t); if (r) { const p = 6, w = Math.max(r.r - r.l + 2 * p, UP_R), h = Math.max(r.b - r.t + 2 * p, UP_R);   // the ring follows the object
    upHlEl.style.left = ((r.l + r.r) / 2 - w / 2) + 'px'; upHlEl.style.top = ((r.t + r.b) / 2 - h / 2) + 'px'; upHlEl.style.width = w + 'px'; upHlEl.style.height = h + 'px'; } }
}
function openUp(id) {                  // id: a card (drill / chute / purity / fuel / truck / ship) or a tap target id (refinery, fuelPlant, padFuel)
  if (!UP[id]) { const t = UPT.find(q => q.id === id); if (!t) return; id = t.p; } clearTimeout(upCloseT); const was = !!upCur;
  upCur = id; sheetOpen = true; UPK.k = ''; UPK.s = -1; UPK.site = S.site;
  document.body.classList.add('up-open');   // gc-ui3 (item 3): the station name under the card hides while it is open ('Tap outside to close' sat on it at 375×667)
  upEl.hidden = upScrim.hidden = false; upEl.dataset.card = id; upUI(); if (bldCardKey(UP[id])) { UC.t = null; window.__ps3d.ucFit = { id: upTapT ? upTapT.id : id, fit: false, stay: true }; } else ucOpen(upTapT || UPT.find(q => q.p === id && q.site === S.site) || null);   // gc-batch8 (Director 22:43): building cards keep the camera on the station
  if (!was) { for (const el of [upEl, upScrim]) { el.classList.remove('out'); el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); } }
  if (pointBeat === 'upgrade') pointerDone = true;
  window.__ps3d.upOpens = (window.__ps3d.upOpens || 0) + 1;
}
function closeUp(why) {
  if (!upCur) return; upCur = null; sheetOpen = false; window.__ps3d.upClosed = why; ucClose(why); document.body.classList.remove('up-open');
  for (const el of [upEl, upScrim]) { el.classList.remove('in'); el.classList.add('out'); }
  clearTimeout(upCloseT); upCloseT = setTimeout(() => { if (!upCur) { upEl.hidden = upScrim.hidden = true; upEl.classList.remove('out'); upScrim.classList.remove('out'); } }, 170);
}
function fitTitle() { let f = 24; upH2.style.fontSize = ''; upH2.classList.remove('wrap'); while (upH2.scrollWidth > upH2.clientWidth + 0.5 && f > 15) upH2.style.fontSize = (--f) + 'px';
  if (upH2.scrollWidth > upH2.clientWidth + 0.5) upH2.classList.add('wrap'); }   // gc-ui3 (item 3): still too wide at 15 px → wraps (never cut off)   // long names shrink to fit beside the X
function upLaunchUI(P) {               // gc-ui3 item 7: no level / meter / cost row; the button is LAUNCH (enabled exactly when canLaunch)
  const big = P.big(), sub = P.sub(), [bt, ok] = P.btn(), k = [upCur, UPK.site, big[0], sub, bt, ok, S.cg.autoLoad, S.cg.autoLaunch, padLvNow(), padCost(), padUpLocked()].join('|');
  upBuy.style.display = '';   // ca-truck2: a maxed one-time card hides the shared button (#upBuy is display:block, so not [hidden])
  if (k === UPK.k) return; UPK.k = k;
  upEl.dataset.ico = P.ico; $('upKick').textContent = `${STATIONS[UPK.site]} · ${P.kick}`; $('upName').textContent = P.name; $('upLv').textContent = ''; fitTitle();
  $('upEffK').textContent = 'Status'; $('upLvl').hidden = true; $('upMeter').hidden = true; $('upCostRow').hidden = true;
  const bg = $('upBig'); bg.hidden = false; bg.textContent = big[0]; const sm = document.createElement('small'); sm.textContent = big[1]; bg.append(sm);
  $('upSub').textContent = sub; upStk.textContent = ''; UPK.s = -2;
  upBuy.disabled = !ok; upBuy.className = ok ? '' : 'max'; upBuy.textContent = bt;
  let tg = $('shipTgls'); if (!tg) { tg = document.createElement('div'); tg.id = 'shipTgls';   // auto load / launch switches
    for (const [key, label] of [['autoLoad', 'AUTO LOAD'], ['autoLaunch', 'AUTO LAUNCH']]) { const b = document.createElement('button'); b.className = 'tgl'; b.setAttribute('role', 'switch'); b.dataset.k = key;
      const lab = document.createElement('span'); lab.className = 'tg-lab'; lab.textContent = label; b.append(lab, document.createElement('b')); b.addEventListener('click', (e) => { e.stopPropagation(); setShipTgl(key); }); tg.append(b); }
    const lb = document.createElement('button'); lb.className = 'tgl'; lb.dataset.k = 'load1'; const ll = document.createElement('span'); ll.className = 'tg-lab'; ll.textContent = 'LOAD 1 CRATE'; lb.append(ll); lb.addEventListener('click', (e) => { e.stopPropagation(); loadOne(); }); tg.append(lb);
    // Issue 23 / GD: the pad's own upgrade (was SHIP UPGRADE: ship upgrades move to the ship bay). Same row style (.shipup).
    const ub = document.createElement('button'); ub.className = 'tgl shipup'; ub.dataset.k = 'padUp';
    const ul = document.createElement('span'); ul.className = 'tg-lab'; ul.textContent = 'PAD UPGRADE';
    const um = document.createElement('span'); um.className = 'su-meta'; const ug = document.createElement('span'); ug.className = 'su-go'; ug.textContent = 'UPGRADE';
    ub.append(ul, um, ug); ub.addEventListener('click', (e) => { e.stopPropagation(); upTapT = UPT.find(q => q.id === 'padTower') || upTapT; openUp('padUp'); }); tg.append(ub);
    $('upSub').insertAdjacentElement('afterend', tg); }
  for (const b of tg.children) { if (b.dataset.k === 'load1') { b.style.display = S.cg.autoLoad ? 'none' : ''; continue; } if (b.dataset.k === 'padUp') { b.style.display = ''; const lv = padLvNow(), maxed = lv >= PAD_UP.max, meta = b.querySelector('.su-meta'), go = b.querySelector('.su-go'); if (meta) meta.textContent = maxed ? `LV ${lv} · MAX` : `LV ${lv} · ${fmt(padCost())}`; if (go) go.textContent = maxed ? 'MAX' : 'UPGRADE'; continue; } const on = !!S.cg[b.dataset.k]; b.setAttribute('aria-checked', on); b.querySelector('b').textContent = on ? 'ON' : 'OFF'; }
  tg.hidden = false;
}
// ===== gc-crewpick: pick card in the standard panel. One chip per role (tap = +1, the − corner = −1; repeats allowed).
// Total ≤ min(free passenger seats, free beds). A tap saves the pick on the trip at once. The ship still flies on its timer;
// when it leaves Earth (crewWin ends) the card closes with the pick locked in. The button only closes the card.
const crewWin = (t = nowMs()) => { const s = S.cg && S.cg.sh; return !!(S.bt.hab === 1 && s && s.st === 'away' && tripFly(s) < CFG.crew0 && t < s.t0 + shipDur(CG.awaySec, s) * 500); };   // halfway to Earth follows the trip's flight multiplier. shipFreePassengerSeats() is shipSeats()-tripFly(sh).
const CRW = { seats: 0 };
const crewMax = (seats = CRW.seats) => Math.max(0, Math.min(seats, freeBeds()));
const upCrewEl = $('upCrew'), crewBtns = {};
for (const [k, nm] of CREW_ROLES) { const b = document.createElement('button'); b.type = 'button'; b.dataset.role = k; b.innerHTML = '<span></span><b></b><i aria-label="Remove one">−</i>'; b.firstChild.textContent = nm; upCrewEl.append(b); crewBtns[k] = b; bindBuy(b, () => crewTap(k, b.dataset.rm === '1')); }
upCrewEl.addEventListener('pointerdown', (e) => { const b = e.target.closest('button'); if (b) b.dataset.rm = e.target.tagName === 'I' ? '1' : ''; }, true);
function crewTap(k, rm) {
  if (upCur !== 'crew' || !crewWin()) return; const s = S.cg.sh, a = crewOk(s.crew), i = a.lastIndexOf(k);
  if (rm) { if (i < 0) return; a.splice(i, 1); } else if (a.length < crewMax()) a.push(k); else return;
  s.crew = a; save(); upUI(); window.__ps3d.crewPick = a.slice();
}
function crewOpen() { CRW.seats = S.bt.hab === 1 ? freeSeats() : 0; openUp('crew'); window.__ps3d.crewSeats = CRW.seats; }
function crewLock(why) {
  const s = S.cg.sh; CRW.seats = S.bt.hab === 1 ? freeSeats() : 0;
  const a = crewOk(s.crew); if (s.crew && a.length > crewMax()) { s.crew = a.slice(0, crewMax()); save(); }
  window.__ps3d.crewLocked = { pick: crewOk(s.crew), seats: CRW.seats, why }; closeUp(why);
}
function upCrewUI() {
  const t = nowMs(); if (!crewWin(t)) { crewLock('crew-lock'); return; }
  const s = S.cg.sh, a = crewOk(s.crew), mx = crewMax(), room = freeBeds(), left = Math.max(0, Math.ceil((s.t0 + shipDur(CG.awaySec, s) * 500 - t) / 1000));
  const k = ['crew', a.join(), mx, CRW.seats, S.pop, left].join('|'); upBuy.style.display = ''; if (k === UPK.k) return; UPK.k = k;
  upEl.dataset.ico = 'habitat'; upEl.dataset.locked = ''; $('upKick').textContent = 'Earth → Moon · Crew pick'; $('upName').textContent = 'Return Crew'; $('upLv').textContent = ''; fitTitle();
  $('upEffK').textContent = mx === 0 ? 'Habitat full' : 'Passenger seats'; $('upLvl').hidden = true; $('upMeter').hidden = true; $('upCostRow').hidden = true;
  const bg = $('upBig'); bg.hidden = false; bg.textContent = `Seats ${a.length}/${mx}`; const sm = document.createElement('small'); sm.textContent = 'filled'; bg.append(sm);
  $('upSub').textContent = (mx === 0 ? `Population ${S.pop}/54: no room for new crew.` : room < CRW.seats ? `Room for ${room} more · population ${S.pop}/54` : `They join the base when the ship lands · population ${S.pop}/54`) + `\nLeaves Earth in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  if (UPK.s !== -2) { UPK.s = -2; upStk.textContent = ''; }
  for (const [r] of CREW_ROLES) { const n = a.filter(x => x === r).length, dim = !n && a.length >= mx, b = crewBtns[r]; b.className = n ? 'on' : dim ? 'dim' : ''; b.children[1].textContent = n ? '×' + n : ''; b.setAttribute('aria-pressed', n ? 'true' : 'false'); b.setAttribute('aria-disabled', a.length >= mx ? 'true' : 'false'); }
  upBuy.disabled = false; upBuy.className = ''; upBuy.textContent = a.length ? `Confirm · ${a.length} crew` : 'No crew this trip';
}
function crewPrompt() {   // once per trip (sh.cp, saved): Eve's line if she is free + the card if no other card is open; never blocks the sim
  const s = S.cg.sh; if (s.cp || !coverGone || !crewWin()) return; const eve = !EC.ring && !EC.call && !ecIsOpen(), card = !upCur;
  if (!eve && !card) return; s.cp = 1; save(); window.__ps3d.crewPrompted = { at: nowMs(), eve, card };
  if (eve) ecRing({ id: 'crew_pick', tut: false, rep: true, point: null, lines: [freeBeds() > 0 ? 'Ship\'s on its way to Earth, Commander. Fill the passenger seats with specialists for the trip back. They join the base when it lands.' : 'The base is full, Commander. No free beds, so no new crew this trip.'] });
  if (card) crewOpen();
}
function upUI() {                      // refreshes the open card (0.1 s tick + after buys); DOM only rebuilt when something shown changes
  if (!upCur) return; const P = UP[upCur]; upCrewEl.hidden = !P.crew;
  { const tg = $('shipTgls'); if (tg && !P.launch) tg.hidden = true; }
  BAY.ui(upCur);   // gc2/bay-upgrades: BAY UPGRADE row on the built Shipyard card (hidden on every other card)
  if (P.crew) return upCrewUI();   // gc-crewpick
  if (P.launch) return upLaunchUI(P);   // gc-ui3 item 7: the rocket's launch card
  const bk = bldCardKey(P); if (bk) return upBuildUI(P, bk);   // gc-batch8: a Phase 2 building not built yet
  const lk = !!(P.lock && P.lock());   // gc-tapfix: a locked card (Chute before the drill) shows like a Coming soon card: no level / meter / cost, a disabled 'Locked' button
  const info = !!P.info || lk, max = !info && P.max(), lv = info ? 0 : P.lv(), c = info || max ? 0 : P.cost(), ok = !info && !max && canPay(c);
  const big = lk ? ['', ''] : P.big(max), sub = lk ? P.lockSub : P.sub ? P.sub(max) : '', mt = !info && P.meter ? P.meter() : null;
  const rnote = !info && !max && P.ringNote ? P.ringNote() : '';   // ring economy: 'Needs 1 ring' beside the ship upgrade's cash price
  const k = [upCur, UPK.site, lk, lv, c, ok, max, big[0], big[1], sub, mt && mt.join(), rnote].join('|');
  if (k !== UPK.k) { UPK.k = k;
    upEl.dataset.ico = P.ico; upEl.dataset.locked = lk ? '1' : ''; $('upKick').textContent = `${STATIONS[UPK.site]} · ${lk ? 'Locked' : info ? 'Coming soon' : 'Upgrade'}`;
    $('upName').textContent = P.name; $('upLv').textContent = info || P.once ? '' : `Level ${lv}`; fitTitle();
    $('upEffK').textContent = info || P.launch || (P.once && max) ? 'Status' : max ? 'Max level' : 'Next level';
    const ll = $('upLvl'); ll.hidden = info || !!P.once; if (!info && !P.once) ll.innerHTML = max ? `LV ${lv} <span class="ar"></span> <b>MAX</b>` : `LV ${lv} <span class="ar"></span> <b>LV ${lv + 1}</b>`;
       // gc-ui3 (item 4): Coming soon cards have no level line (empty big → hidden)
    const bg = $('upBig'); bg.textContent = big[0]; bg.hidden = !big[0]; if (big[1]) { const sm = document.createElement('small'); sm.textContent = big[1]; bg.append(sm); }
    $('upSub').textContent = sub;
    const me = $('upMeter'); me.hidden = !mt; if (mt) { const [n, on] = mt; if (me.children.length !== n) me.innerHTML = '<i></i>'.repeat(n); [...me.children].forEach((x, i) => { x.className = i < on ? 'on' : (!max && i === on ? 'nx' : ''); }); }
    $('upCostRow').hidden = info; $('upCost').textContent = max ? '—' : fmt(c);
    if (rnote) { const rs = document.createElement('small'); rs.id = 'upRing'; rs.textContent = ' · ' + rnote; rs.style.cssText = 'font:700 12px/1 system-ui;color:#7ff3ff;text-shadow:none;margin-left:6px;white-space:nowrap'; $('upCost').append(rs); }
    const shipLkTap = lk && (upCur === 'shipUp' || upCur === 'soonShipyard');   // keep Locked tappable so a bay-full (or other lock) tap can toast
    upBuy.disabled = shipLkTap ? false : !ok; upBuy.className = info || max ? 'max' : ok ? '' : 'need';
    upBuy.textContent = lk ? 'Locked' : info ? 'Coming soon' : max ? 'Max' : ok ? (P.once ? 'Buy' : 'Upgrade') : 'Need ' + fmt(c);
    upBuy.style.display = P.once && max ? 'none' : ''; $('upCostRow').hidden = info || (!!P.once && max);   // ca-truck2: a one-time buy has no button / cost once owned
  }
  if (P.fuel) { const sv = Math.floor(fuelStock() + 1e-9); if (sv !== UPK.s) { UPK.s = sv; upStk.textContent = `LOX+LCH4 ${sv}/${fuelCap()} +${fuelMake()}/min`; } }   // P2-FUEL: cap + rate follow the Fuel level
  else if (UPK.s !== -2) { UPK.s = -2; upStk.textContent = ''; }
}
upEl.addEventListener('pointerdown', (e) => e.stopPropagation());   // taps inside the card never close it
// gc-ui2 (EM 15:52 item 5): a swipe that starts ON the card (any direction, > TAP_PX) closes it; buttons (Upgrade, ✕) stop their own pointerdown, so they still work
let cardP = null;
upEl.addEventListener('pointerdown', (e) => { if (!upCur || cardP || e.target.closest('button')) return; cardP = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { upEl.setPointerCapture(e.pointerId); } catch (_) {} });
upEl.addEventListener('pointermove', (e) => { if (cardP && e.pointerId === cardP.id && Math.hypot(e.clientX - cardP.x, e.clientY - cardP.y) > TAP_PX) { cardP = null; closeUp('swipe-card'); } });
for (const ev of ['pointerup', 'pointercancel']) upEl.addEventListener(ev, (e) => { if (cardP && e.pointerId === cardP.id) cardP = null; });
$('upX').addEventListener('click', () => closeUp('x'));
addEventListener('keydown', (e) => { if (e.key === 'Escape' && upCur) closeUp('esc'); });
// scrim: a tap closes; a swipe closes too (UI-1); gc-ui3: it never moves the station
let scrimP = null;
upScrim.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (!upCur || scrimP) return; scrimP = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp || performance.now(), m: 0 }; try { upScrim.setPointerCapture(e.pointerId); } catch (_) {} });
upScrim.addEventListener('pointermove', (e) => { if (scrimP && e.pointerId === scrimP.id) { scrimP.m = Math.max(scrimP.m, Math.hypot(e.clientX - scrimP.x, e.clientY - scrimP.y)); if (scrimP.m > 10) closeUp('swipe'); } });
const scrimEnd = (e) => { const d = scrimP; if (!d || e.pointerId !== d.id) return; scrimP = null; if (e.type !== 'pointerup') return closeUp('outside');
  const dx = e.clientX - d.x, dt = Math.max(16, (e.timeStamp || performance.now()) - d.t), m = Math.max(d.m, Math.hypot(dx, e.clientY - d.y));
  if (m <= 10) return closeUp('outside');
  closeUp('swipe'); window.__ps3d.scrimSwipe = { dx: Math.round(dx), dt: Math.round(dt) }; };   // gc-ui3 (EM 17:40 item 6): a swipe on the dim area only closes the card, same as a swipe on the card (no station slide)
upScrim.addEventListener('pointerup', scrimEnd); upScrim.addEventListener('pointercancel', scrimEnd);
// buy buttons fire on pointerup (one tap = one buy even when frames lag); the trailing click is swallowed,
// keyboard / assistive clicks (no pointer press) still work
function bindBuy(el, fn) {
  let press = null, swallow = false;
  el.addEventListener('pointerdown', (e) => { e.stopPropagation(); press = { id: e.pointerId, x: e.clientX, y: e.clientY }; swallow = false; try { el.setPointerCapture(e.pointerId); } catch (_) {} });
  el.addEventListener('pointerup', (e) => { const p = press; press = null; if (!p || p.id !== e.pointerId) return; swallow = true;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < 24) fn(); });
  el.addEventListener('pointercancel', () => { press = null; swallow = true; });   // a cancelled press never buys, even if a stray click follows
  el.addEventListener('click', (e) => { if (swallow) { swallow = false; return; } if (!press) fn(); });
}
bindBuy(upBuy, () => { const P = upCur && UP[upCur]; if (!P || upBuy.disabled) return; if (P.crew) return closeUp('crew-done'); const bk = bldCardKey(P); if (bk) return buildSt(bk); if (P.buy) P.buy(); });   // gc-batch8: a building card's button builds it
// ===== gc-batch8 Phase 2 buildings (Director 22:43, Habitat): until bought the station's model is dimmed (in place: colour ×BLD_DIM.c, emissive ×BLD_DIM.e,
// opacity ×BLD_DIM.a; the materials are never swapped, so the tap highlight / glow clones still restore them), a 'Not built' plate sits over the station
// name, and its card reads '<Station> · Not built yet' with the price on the Build button (camera stays). Prices: CFG.econ.p2Prices (Director LOCKED 10/31).
// Buying pays, shows the model at full brightness, logs, saves (S.bt). Nothing else in the economy reads S.bt.
// Dock + Shipyard (gc-batch8 commit 2): same pattern; the Dock card builds the Dock, then the Shipyard (req: the Dock first, sim order Dock → Shipyard).
// gc-dockbld (Jacob 11/01): the flatbed stores at the Dock only once it is built (cgDecide); stock an older save already holds still drains Dock-first.
const BLD = { hab: { i: HABI, name: 'Habitat', price: () => CFG.econ.p2Prices.habitat },
  dock: { i: DOCKI, name: 'Dock', price: () => CFG.econ.p2Prices.dock },
  yard: { i: SHIPI, name: 'Shipyard', price: () => CFG.econ.p2Prices.shipyard, req: 'dock' } };
const BLD_DIM = { c: 0.35, e: 0.15, a: 0.55 };
const bldOf = (i) => Object.keys(BLD).find(k => BLD[k].i === i) || null;
const isBuilt = (k) => !BLD[k] || S.bt[k] === 1;
function bldCardKey(P) { return P && P.bld ? [].concat(P.bld).find(k => !isBuilt(k)) || null : null; }
function bldApply(i) {                 // dim (not built) or restore (built) station i's model; idempotent
  const k = bldOf(i), o = stationObjs[i]; if (!k || !o) return; const dim = !isBuilt(k); if (o.userData.bldDim === dim) return; o.userData.bldDim = dim;
  const seen = new Set(); o.traverse(m => { if (!m.isMesh) return; for (const mt of [].concat(m.material)) { if (!mt || seen.has(mt)) continue; seen.add(mt);
    const u = mt.userData; if (!u.bld0) u.bld0 = { c: mt.color ? mt.color.clone() : null, ei: mt.emissiveIntensity, op: mt.opacity, tr: mt.transparent };
    const b = u.bld0; if (b.c) mt.color.copy(b.c).multiplyScalar(dim ? BLD_DIM.c : 1); if (b.ei != null) mt.emissiveIntensity = b.ei * (dim ? BLD_DIM.e : 1);
    mt.opacity = b.op * (dim ? BLD_DIM.a : 1); const tr = dim ? true : b.tr; if (mt.transparent !== tr) { mt.transparent = tr; mt.needsUpdate = true; } } });
  (window.__ps3d.bld = window.__ps3d.bld || {})[k] = { dim, mats: seen.size };
}
const nbEl = $('nbPlate');
function nbUI() { const k = bldOf(S.site); const on = !!k && !isBuilt(k); nbEl.classList.toggle('on', on); }   // the 'Not built' plate over the station name
function upBuildUI(P, k) {             // not-built card: no level / meter / cost row; the button carries the price
  upBuy.style.display = '';   // the Truck 2 card hides the shared button once owned (ca-truck2); a building card always shows it
  const c = BLD[k].price(), rq = BLD[k].req && !isBuilt(BLD[k].req) ? BLD[BLD[k].req] : null, ok = !rq && canPay(c), pop = Number.isFinite(+S.pop) ? +S.pop : CFG.crew0, key = ['bld', upCur, k, UPK.site, c, ok, !!rq, k === 'hab' ? pop : ''].join('|'); if (key === UPK.k) return; UPK.k = key;
  upEl.dataset.ico = P.ico; upEl.dataset.locked = ''; $('upKick').textContent = `${STATIONS[UPK.site]} · ${BLD[k].i === UPK.site ? 'Not built yet' : BLD[k].name + ' not built yet'}`; $('upName').textContent = STATIONS[BLD[k].i]; $('upLv').textContent = ''; fitTitle();
  $('upEffK').textContent = 'Status'; $('upLvl').hidden = true; $('upMeter').hidden = true; $('upCostRow').hidden = true;
  const bg = $('upBig'); if (k === 'hab') { bg.hidden = false; bg.textContent = pop + ' / ' + HAB_BEDS; const sm = document.createElement('small'); sm.textContent = 'people'; bg.append(sm); } else bg.hidden = true;
  $('upSub').textContent = rq ? `Build the ${rq.name} first, then the ${BLD[k].name} (${fmt(c)}).` : `Not built yet. Build the ${BLD[k].name} for ${fmt(c)}.`; if (UPK.s !== -2) { UPK.s = -2; upStk.textContent = ''; }
  upBuy.disabled = !ok; upBuy.className = rq ? 'max' : ok ? '' : 'need'; upBuy.textContent = rq ? `${rq.name} first` : ok ? `Build · ${fmt(c)}` : `Need ${fmt(c)}`;
}
function buildSt(k) {
  const B = BLD[k]; if (!B || isBuilt(k) || (B.req && !isBuilt(B.req))) return; const c = B.price(); if (!canPay(c)) return;
  const t = nowMs(); if (k === 'dock') settleTo(t, null);   // gc-dockbld: settle the cargo sim to now, then decide again at now, so a waiting loaded flatbed leaves for the Dock at once (no reload)
  pay(c); glowStop(B.i); S.bt[k] = 1; if (k === 'dock' && RT.ready && R.tl) { if (S.cg.t < t) S.cg.t = t; cgSettle(t, null); } bldApply(B.i); nbUI(); upgradeFx(); save(); UPK.k = ''; upUI(); hud();
  popAtBuy(B.name + ' built'); logU('upgrade', `${B.name} built (${fmt(c)})`);
  window.__ps3d.buys = (window.__ps3d.buys || 0) + 1; window.__ps3d.lastBuild = { k, cost: c, money: S.money };
}
Object.assign(window.__ps3d, { accessAssertFeet, deboardSec, deboardOf, accessUpdateDeboard, auditTapTargets, freezeClock: (on) => { if (on) { if (HOLD === null) HOLD = rawMs(); } else if (HOLD !== null) { WARP += HOLD - rawMs(); HOLD = null; } }, BLD, isBuilt, buildSt, bldApply, nbUI, addPopulation, habFreeBeds, residentFlyers, flyCrew, boardSec, truckClock, minerAway, crewWin, crewTap, crewPrompt, crewOpen, crewLock, maxPicks, freeBeds, freeSeats, CREW_ROLES, HAB_BEDS, cargoStoresFull, shipLeft, shipBack, rnrShouldGo, rnrShouldBack, rnrTick, rnrApplyShift, rnrOffAt, rnrYardOffAt, rnrRoles, rnrYardRoles, rnrHasYard, rnrHomeAt, rnrWorkAt, rnrYardAt, rnrEndAt, rnrSec, rnrPickSec, rnrYardPickSec, rnrDropSec, rnrYardDropSec, rnrSpaceFree, rnrSch, yardClock, shiftYard });   // gc-hab54 + gc-crewpick hooks. shipFreePassengerSeats / shipSeats / seatCap belong to economy.   // QA hooks + the ui() / GLB-load calls (gc-batch8)
for (const k in BLD) bldApply(BLD[k].i); nbUI();
const popAtBuy = (txt) => { const r = upBuy.getBoundingClientRect(); pop(txt, r.left + r.width / 2, r.top - 8, 'info'); };
// gc2/bay-upgrades: Shipyard Bay card (UP.bayUp), hall afford glow, ship upgrade time x bayTimeMul, bay build slots. Reads the ship upgrade state, never writes its entry.
BAY.install({ QD, UP, UPT, GLOW, GLOW_T, glowWant, isBuilt, canPay, pay, fmt, nowMs, logU, save, settle: (t) => settleTo(t, null), popAtBuy, pop, openUp: (id) => openUp(id), crewLock: () => (shipUpgradeStaffed(S, shipLvNow() + 1) ? '' : shipUpgradeShortfallText(S, shipLvNow() + 1)),
  refresh: () => { UPK.k = ''; upUI(); hud(); }, shipUpgradeBusy: () => shipUpgradeBusy(S), hall: () => stationObjs[SHIPI] || null,
  shipUpgradeWork0: () => { const e = suEnv(); return SU.schedule(e.padX, e.bayX, S.upg.workSec > 0 ? +S.upg.workSec : WORK_SEC_DEFAULT).tWork0; },
  CFG, SU, suEnv, driveV: SU.timings.DRIVE_V, stationX: () => SHIPI * GAP });   // bay B route: reads SU / suEnv, sets only CFG.shipyardCrawlerStopX during a bay-B job (see BAY_B_ROUTE)
window.__ps3d.bay = BAY;   // QA: bay.info(), bay.setLv(n), bay.start('ship2' | 'booster' | 'ring'), bay.onLook(tier, fn)
syHookBayLook();
if (SYV.root) { syLoadHall(); syLoadPrintShop(); }
function buyDrill() {
  const c = drillCost(); if (!canPay(c)) return;
  pay(c); S.drill++; applyRigLevel(); applyTiers(S.drill); upgradeFx(); save(); upUI(); hud();
  popAtBuy('Drill Lv ' + S.drill);
  logU('upgrade', `Drill upgraded to Lv ${S.drill}`);
  window.__ps3d.buys = (window.__ps3d.buys || 0) + 1;
}
function buyChute() {
  const c = chuteCost(); if (chuteLocked() || S.chute >= CFG.chuteMax || !canPay(c)) return;   // gc-tapfix: no buy while locked
  const t = nowMs(); settleTo(t, null);
  for (const k of [S.tk, S.tk2]) if (k && !k.dep) { k.add = fillAt(t, k); k.c0 = t; }   // rebase so the bed level never jumps; the new rate applies from now
  pay(c); S.chute++; save(); upUI(); hud();
  popAtBuy('Chute Lv ' + S.chute);
  logU('upgrade', `Chute Feed Rate Lv ${S.chute}: fills in ${Math.round(fillSec())} s`);
  window.__ps3d.buys = (window.__ps3d.buys || 0) + 1;
}
function buyFuel() {
  const c = fuelCost(); if (S.fuelLv >= fuelMaxLv() || !canPay(c)) return;
  const t = nowMs(); settleTo(t, null);
  fuelAnchor(S.cg, t);                                                // re-anchor tank + stock at the old pump rate, make rate and cap (P2-FUEL: rate + cap change every level, so always), so nothing jumps; the new rates apply from now
  pay(c); S.fuelLv++;
  save(); upUI(); hud();
  popAtBuy('Fuel Lv ' + S.fuelLv);
  logU('upgrade', `Fuel Refill Lv ${S.fuelLv}: refuel in ${fmtMS(refuelSec())} · LOX+LCH4 +${fuelMake()}/min, stock ${fuelCap()}`);
  window.__ps3d.buys = (window.__ps3d.buys || 0) + 1;
}
function buyPad() {                 // Launch Pad Lv N → N+1 (issue 23 / GD). Lv10: the launch tower replaces the ladder (setPadLv → applyPadTower)
  const lv = padLvNow(), c = padCost(); if (lv >= PAD_UP.max || padUpLocked() || !canPay(c)) return;
  const t = nowMs(); settleTo(t, null); pay(c); setPadLv(lv + 1);
  save(); upUI(); hud();
  popAtBuy('Launch Pad Lv ' + padLvNow());
  logU('upgrade', `Launch Pad Lv ${padLvNow()}` + (padLvNow() === PAD_LAUNCH_TOWER_LV ? ': launch tower' : padLvNow() === 20 ? ': control tower' : ''));
  window.__ps3d.buys = (window.__ps3d.buys || 0) + 1;
}
function buyTruck2() {               // ca-truck2: one-time; same check / deduct / save as the other buys; loads departing from now count 2
  const c = CFG.econ.p2Prices.truck2; if (!truck2Unlocked() || S.rovers >= CFG.roverMax || !canPay(c)) return;
  const t = nowMs(); settleTo(t, null); pay(c); S.rovers = Math.min(CFG.roverMax, S.rovers + 1); if (TQ.init && !S.tk2) tk2Spawn(t);   // ca-truckrot: rolls in at the Mine holding spot
  save(); upUI(); hud(); popAtBuy('Truck 2'); logU('upgrade', 'Truck 2 bought: 2 HT-04 trucks take turns at the chute');
  window.__ps3d.buys = (window.__ps3d.buys || 0) + 1;
}
function buyPurity() {
  const c = purityCost(); if (S.purLv >= purityMaxLv() || !canPay(c)) return;
  pay(c); S.purLv++; save(); upUI(); hud();
  popAtBuy('Purity ' + pct(refineryPurity()));
  logU('upgrade', `He-3 Purity Lv ${S.purLv}: ${pct(refineryPurity())}, ${fmt(perCrateValue())}/crate, full hold ${fmt(dropoffValue(refineryPurity()))}`);
  window.__ps3d.buys = (window.__ps3d.buys || 0) + 1;
}
function buyShip() {   // Docked only. Settle first so a full hold launches at the old capacity; the new hold/seats/engines apply when the Shipyard work finishes.
  if (shipUpgradeLocked()) {   // includes bay-full; toast uses the existing #devToast style
    if (typeof PSD !== 'undefined' && PSD.toast) PSD.toast(shipUpgradeLockReason());
    return;
  }
  const lv = shipLvNow(); if (lv >= shipTop()) return;
  const c = shipUpgradeCost(); if (!canPay(c)) return;
  // ring economy: it may start with an empty rack while a paid ring is printing / queued (it waits at the Shipyard), but not with no ring at all,
  // or the ship would sit at the Shipyard with no trips to pay for one (before the Shipyard is built there is no Print Shop)
  if (!(BAY.ringsPaid() > 0)) { if (typeof PSD !== 'undefined' && PSD.toast) PSD.toast(isBuilt('yard') ? 'Need 1 ring · print one at the 3D Print Shop' : 'Need 1 ring · build the Shipyard to print rings'); return; }
  const t = nowMs(); settleTo(t, null);
  pay(c);
  // --- gc/ship-upgrade (begin) ---
  const rings0 = S.bay && S.bay.rings > 0;
  S.upg = { t0: t, fromLv: lv, workSec: shipUpgradeWorkSec(QD), applied: 0, rn: 1 };   // ring economy: rn = rings this upgrade stacks (pulled at its work phase)
  tickShipUpgrade(t);
  save(); UPK.k = ''; upUI(); hud();
  popAtBuy(rings0 ? 'Upgrade in progress' : 'Upgrade in progress · waiting for rings');
  logU('upgrade', `Ship upgrade to Lv ${lv + 2} started (${fmt(c)})`);
  // --- gc/ship-upgrade (end) ---
  window.__ps3d.buys = (window.__ps3d.buys || 0) + 1;
}
Object.assign(window.__ps3d, { refuelTable: CFG.econ.fuel.refuelTable, fmtMS, fuelAt: (t) => fuelAt(t), fuelGauge: (t) => fuelGauge(t), fuelNowQ: (t) => fuelNow(t), boosterFuelWant, boosterFuelMul, boosterFuelSync, padTankBox, padTanksDx, padTankSoftBox: () => { const b = padTankSoftBox(new THREE.Box3()); return b && boxRectPx(b); }, PAD_TANK_MIN_PX, migrateSaveFuel: (sv) => migrateSave(sv, true), refineryPurity, refuelSec, fuelCost, purityCost, purityAt, purityMaxLv, fuelMaxLv, econCost, dropoffValue, perCrateValue, holdCap, holdCapNow, shipSeats, seatCap, shipFreePassengerSeats, shipUpgradeCost, shipLvNow, shipEngines, shipFlightAt, tripFlightMul, shipFlame, shipDur, shipRow, shipTop, padLvNow, padUsesTower, padUsesControlTower, setPadLv, padCost, padUpLocked, buyPad, PAD_UP, PAD_PRICE_GROWTH_AFTER_10, PAD_LAUNCH_TOWER_LV, PAD_TOWER_LV, PAD_MZ_LV, padUsesLegacyTower, wkMzApproach, towerBoardSeconds, towerDeboardSeconds, towerPoseAt, TW, CT, MZ, BST, PAD_MZ_URL, PAD_MZ_CAM, applyPadMz, applyPadMzCam, applyCrewLadderVisible, padMzLegacyCtx, syncBooster, padTowerWanted, padTowerSrcNow, padMzWanted, boosterWanted, HS, syncHallStack, accessPeople, towerReleasePeople, ACC, mzPoseCatch, mzUpdateBoard, mzUpdateDeboard, mzBoardingOn, mzStackOn, mzPlaceStackedShip, mzShipMountY, mzShipSeatY, mzSyncPadCargo, mzTowerCrane, mzCargoSeatY, mzWantStackLaunch, mzStackSec, mzKeepBoosterOnPad, mzCargoBlocked, mzUpdateStack });   // QA hooks (Refinery lane + ship hull + Lv10 tower + Control Tower + gc/mzcrew)
// --- gc/ship-upgrade (begin) ---
Object.assign(window.__ps3d, {
  SU, SHIP_UPGRADE_REQ, migrateShipUpgrade, shipUpgradeBusy: () => shipUpgradeBusy(S),
  shipUpgradeLocked, shipUpgradeLockReason, shipBayFull, shipUpgradeRingWait, shipUpgradeRingNote, shipUpgradeLaunchReason, shipUpgradeStaffed: () => shipUpgradeStaffed(S, shipLvNow() + 1),
  shipUpgradeShortfallText: () => shipUpgradeShortfallText(S, shipLvNow() + 1),
  shipUpgradeWorkSec: () => shipUpgradeWorkSec(QD), tickShipUpgrade, suEnv,
  setCrewRole: (k, n) => { if (!S.crewRoles) S.crewRoles = {}; S.crewRoles[k] = Math.max(0, n | 0); save(); UPK.k = ''; upUI(); return Object.assign({}, S.crewRoles); },
  startShipUpgrade: () => buyShip(),
  suSchedule: () => { const e = suEnv(); const work = shipUpgradeBusy(S) && S.upg.workSec > 0 ? +S.upg.workSec : shipUpgradeWorkSec(QD); return SU.schedule(e.padX, e.bayX, work); },
  suTimings: SU.timings,
});
// --- gc/ship-upgrade (end) ---
Object.assign(window.__ps3d, { fuelStock, fuelMake, fuelCap, p2Prices: CFG.econ.p2Prices, fuelFinishAt: () => fuelFinishAt(), fuelState: (t = nowMs()) => Object.assign({ t, fu: Object.assign({}, fuelFu(S.cg)) }, fuelNow(t)),   // QA hooks (fuel stock)
  fuelSet: (o = {}) => { const t = nowMs(); settleTo(t, null); fuelAnchor(S.cg, t); if (o.lv >= 1) S.fuelLv = Math.min(fuelMaxLv(), Math.floor(o.lv));   // QA: force a stock / tank / fuel level now (e.g. { v: 0, g: 30, lv: 5 } → WAITING FOR FUEL on the pad)
    if (o.v >= 0) S.cg.fu.v = Math.min(fuelCap(), o.v); if (o.g >= 0) S.cg.fu.g = Math.min(CFG.econ.fuel.tank, o.g); UPK.k = ''; settleTo(t, null); save(); upUI(); return window.__ps3d.fuelState(t); } });
Object.assign(window.__ps3d, { SX, ORD, stepSite, nearSite, UP, UPT, openUp, closeUp, pickUp, pickRay, pickRect, UPCAM, chuteLocked, upUI, upRects: () => { const a = UPT.map(t => { const r = upRect(t); return { id: t.id, p: t.p, title: UP[t.p].name, site: t.site, r, why: r ? '' : upWhy }; });   // gc-ui2: + station, settled and a reason when nothing here is tappable
    const n = a.filter(e => e.r).length; return Object.assign(a, { station: S.site, name: STATIONS[S.site], settled: upSettled(), n, why: n ? '' : !upSettled() ? 'camera sliding' : 'no tappable objects here' }); } });
Object.defineProperties(window.__ps3d, Object.getOwnPropertyDescriptors({ get uc() { return { w: +UC.w.toFixed(3), want: UC.want, id: UC.t && UC.t.id, look: [CAMLOOK.lx, CAMLOOK.ly, CAMLOOK.lz, CAMLOOK.k].map(v => +v.toFixed(2)) }; }, get upSettled() { return upSettled(); } }));   // QA hooks (upgrade cards)
Object.defineProperty(window.__ps3d, 'upCur', { get: () => upCur, configurable: true });
// extra trucks come later: the truck card shows 'Coming soon' (was TRUCK_SALE = false on the sheet's hidden truck row)

// ===== Earth Coms (Art's kit, art/ui/earth_coms): bubble + incoming-call toast + panel (Task / Updates / Calls) + call view.
// Tutorial calls ring until opened; story calls time out after 8 s and leave a missed-call badge. Motion constants mirror MOTION.md.
const EVE_BEATS = [
  { id: 'mine_first_view', tut: true, point: null, lines: ["Moonbase, this is Eve at Earth Coms. Good to hear you made it. Your truck is filling under the chute.",
    "Once it's full it hauls the ore to the Refinery on its own. Over."] },
  { id: 'first_deposit', tut: false, point: null, lines: ["Rich load, nice. Once that truck is full it hauls to the Refinery and pays as the bed tips. Over."] },
  // UI-2 item 8 (Director, EM 15:52): no wording that points at a button; the clip upgrade_ready_0 still says the old line, so this beat is silent until a new clip lands
  { id: 'upgrade_ready', tut: true, silent: true, point: null, lines: ["You've got the cash for an upgrade. Bigger mine, bigger loads. Tap the drill to upgrade it."] },
  // 10/29 (was cargo_early): Eve calls for a launch only at a full hold (holdCap()), first launch only.
  // A full, fuelled ship lifts off on Auto Launch or a pending Launch tap (cgDecide). Launch is full-hold only.
  { id: 'cargo_full', tut: true, point: null, lines: ["Moonbase, Eve here. The ship's hold is full. Time to launch.",
    "With her tanks full she lifts off for Earth on her own. Earth pays for every crate. Over."] },
  // First crate aboard, hold still short. ecAnswer fills lines from the live hold and purity. No launch pointer: she cannot lift off yet.
  { id: 'first_launch', tut: true, point: null, lines: [] },
];
function firstLaunchLines() {   // answered copy: full hold only. No short-load $20k.
  const n = holdCap(), p = refineryPurity();
  return [
    `Moonbase, Eve here. The first He-3 crate is aboard. She lifts off only with a full hold of ${n} crates.`,
    `A full hold pays ${fmt(CFG.econ.launchPay || 0)} at launch, then ${fmt(dropoffValue(p))} on Earth: ${fmt(perCrateValue(p))} a crate at ${pct(p)} purity. Fewer crates do not launch and do not pay. Over.`
  ];
}
const EVE_TRIG = {
  mine_first_view: () => S.site === MINE && coverGone && Math.abs(camX - MX) < 1,
  first_deposit: () => false,   // click-rock removed: this beat never rings
  upgrade_ready: () => S.drill <= 1 && canPay(drillCost()) && !sheetOpen,   // gc-ui3 (item 2): only while the drill has never been bought
  cargo_full: () => S.cg.launches === 0 && S.cg.sh.hold >= holdCap(),
  first_launch: () => S.cg.launches === 0 && firstLaunchPass() && S.cg.sh.st === 'pad' && !S.cg.sh.req && S.cg.sh.hold >= 1 && S.cg.sh.hold < holdCap(),   // explanation only, while the hold is still short
};
const ECM = { toastIn: 420, tapOut: 160, typeStart: 420, charMs: 30, commaMs: 120, stopMs: 240, closeCrt: 120, closeSlide: 260, toastTimeout: 8000, rmFade: 150 };
const ecRoot = $('ec'), ecToast = $('ecToast'), ecPanel = $('ecPanel'), ecTxt = $('ecTxt'), ecTx = $('ecTx'), ecBubble = $('ecBubble'), ecBadge = $('ecBadge');
const pointEl = $('point'), POINT_UP_H = 40;
if (matchMedia('(prefers-reduced-motion: reduce)').matches || Q.get('rm') === '1') ecRoot.classList.add('ec-reduced');
const ecReduced = () => ecRoot.classList.contains('ec-reduced');
const EC = { ring: null, call: null, lines: [], li: 0, typing: 0, toastT: 0, full: '' };
let pointerDone = false, pointBeat = null;
const hudDim = (on) => hudEl.classList.toggle('ec-hud-dim', on);
const ICO = { call: '<svg viewBox="0 0 16 16"><path d="M4 3h2l1 3-1.5 1a7 7 0 0 0 3.5 3.5L10 9l3 1v2a1 1 0 0 1-1 1A10 10 0 0 1 3 4a1 1 0 0 1 1-1z"/></svg>',
  truck: '<svg viewBox="0 0 16 16"><path d="M2 5h7v6H2zM9 7h3l2 2v2H9z"/><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/></svg>',
  upgrade: '<svg viewBox="0 0 16 16"><path d="M8 13V3M4 7l4-4 4 4"/></svg>' };
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const ago = (t) => { const m = Math.max(0, Math.round((nowMs() - t) / 60000)); return m < 1 ? 'now' : m < 60 ? m + 'm' : Math.round(m / 60) + 'h'; };
function logU(type, text) { S.log.unshift({ type, text, at: nowMs() }); if (S.log.length > 20) S.log.length = 20; if (ecPanel.classList.contains('is-open')) renderUpd(); }
function addCall(id, missed) { S.calls.unshift({ id, at: nowMs(), missed: !!missed }); if (S.calls.length > 20) S.calls.length = 20; renderCalls(); }
function setMissed(n) { S.missed = n; ecBadge.dataset.count = n; ecBadge.textContent = n || '';
  const tb = ecPanel.querySelector('.ec-tab[data-tab="calls"] .ec-badge'); tb.dataset.count = n; tb.textContent = n || ''; }
function renderTask() {
  const g = S.loads < 3 ? ['Haul 3 loads to the Refinery', 'Loads delivered', S.loads, 3]
    : S.chute < 3 ? ['Upgrade the Chute Feed Rate to Lv 3', 'Chute level', S.chute, 3] : ["Fill the ship's tanks", 'Oxygen + methane loads', 0, 3];
  $('ecTask').innerHTML = `<div class="ec-kicker">CURRENT GOAL</div><div class="ec-goal">${esc(g[0])}</div><div class="ec-prog"><span>${esc(g[1])}</span><b>${Math.min(g[2], g[3])}/${g[3]}</b></div>`
    + `<div class="ec-bar"><i style="width:${Math.round(100 * Math.min(1, g[2] / g[3]))}%"></i></div><div class="ec-tip">A full truck leaves on its own.</div>`;
}
function renderUpd() { $('ecUpd').innerHTML = S.log.length ? S.log.map(u => `<li><span class="ec-ico"${u.type === 'upgrade' ? ' data-type="unlock"' : ''}>${ICO[u.type] || ICO.truck}</span><span>${esc(u.text)}</span><time>${ago(u.at)}</time></li>`).join('') : '<li><span>No updates yet.</span></li>'; }
function renderCalls() { $('ecCalls').innerHTML = S.calls.map(c => { const b = EVE_BEATS.find(x => x.id === c.id); if (!b) return '';
  return `<li><span class="ec-ico">${ICO.call}</span><span>${c.missed ? 'Missed call' : 'Eve'}<span class="ec-sub">Eve · ${ago(c.at)} ago</span></span><button class="ec-replay" data-beat="${esc(c.id)}">▶ REPLAY</button></li>`; }).join('') || '<li><span>No calls yet.</span></li>'; }
function showTab(t) {
  ecPanel.querySelectorAll('.ec-tab').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t || (t === 'call' && b.dataset.tab === 'calls')));
  ecPanel.querySelectorAll('.ec-view').forEach(v => v.classList.toggle('is-on', v.dataset.view === t));
  if (t === 'task') renderTask(); if (t === 'updates') renderUpd(); if (t === 'calls') renderCalls();
}
const ecToastWho = ecToast.querySelector('.ec-toast__who'), ecToastWho0 = ecToastWho.innerHTML, ecToastKick = ecToast.querySelector('.ec-toast__kicker'), ecToastKick0 = ecToastKick.textContent;   // static kit markup, restored after the greeting
function ecResetUI() { ecToastWho.innerHTML = ecToastWho0; ecToastWho.classList.remove('ps-greet'); ecToastKick.textContent = ecToastKick0; clearTimeout(EC.toastT); clearTimeout(EC.typing); ecToast.className = 'ec-toast'; ecPanel.className = 'ec-panel'; ecBubble.classList.remove('is-ringing'); ecTxt.textContent = ''; ecTx.textContent = 'STANDING BY'; }
function ecRing(b) {
  ecResetUI(); EC.ring = b; void ecToast.offsetWidth; ecToast.classList.add('is-in'); hudDim(true); ecBubble.classList.add('is-ringing');
  if (b.tut) { ecToast.dataset.tutorial = ''; ecBubble.dataset.tutorial = ''; return; }     // tutorial: no timeout, pulses until opened
  delete ecToast.dataset.tutorial; delete ecBubble.dataset.tutorial;
  if (!b.rep) { S.eve.push(b.id); save(); }                                                   // story beat: rings once, never repeats (rep: delivery calls ring every time)
  if (!b.stay) EC.toastT = setTimeout(() => { if (EC.ring !== b) return;   // b.stay (greeting): no auto-hide, rings until tapped
    ecToast.classList.replace('is-in', 'is-out'); setTimeout(() => hudDim(false), ECM.closeSlide); ecBubble.classList.remove('is-ringing');
    EC.ring = null; if (!b.rep) { setMissed(S.missed + 1); addCall(b.id, true); save(); } }, ECM.toastTimeout);
  window.__ps3d.eveShown = (window.__ps3d.eveShown || []).concat(b.id);
}
// Eve on each live drop-off (Phase 1 Step 2): "Cargo delivered! +$X" rings like a story call (8 s, no missed-call badge); if Eve is busy the line stays in Updates only
function eveDelivered(amt) {
  if (!CFG.econ.eveDeliveredCall || EC.ring || EC.call || ecIsOpen()) return;   // switch off: light toast only (cargoPop + Updates line)
  ecRing({ id: 'cargo_delivered', tut: false, rep: true, point: null, lines: [`Cargo delivered! +${fmt(amt)}`] });
}
// Eve on return from away (Director 10/29): ONE call 'While you were away: N deliveries, +$X.' for every drop-off replayed while away (no per-drop-off call);
// waits for the cover and for Eve to be free, then is marked shown and saved at once, so a reload never replays it. N = 0 → no summary.
function eveLivePay() {               // a short-gap drop-off (cgQueuePay): the same pop-up + 'Cargo delivered! +$X' call as a live landing, once the cover is gone and Eve is free
  const p = S.cg.pay; if (!p || p.shown !== false || !coverGone || EC.ring || EC.call || ecIsOpen()) return;
  p.shown = true; save(); window.__ps3d.livePayShown = Object.assign({}, p); cargoPop(p.amt); eveDelivered(p.amt);
}
function eveAwaySum() {
  const a = S.cg.asum; if (!a || a.shown || !(a.n > 0) || !coverGone || EC.ring || EC.call || ecIsOpen()) return;
  const line = `While you were away: ${a.n} ${a.n === 1 ? 'delivery' : 'deliveries'}, +${fmt(a.amt)}.`;
  a.shown = true; logU('truck', line); save(); window.__ps3d.awaySum = Object.assign({}, a);
  ecRing({ id: 'away_summary', tut: false, rep: true, point: null, lines: [line] });
}
function ecAnswer(b = EC.ring) {
  if (!b) return; if (b.id === 'first_launch') { const lines = firstLaunchLines(); b.lines = lines; const src = EVE_BEATS.find(x => x.id === 'first_launch'); if (src) src.lines = lines; }
  clearTimeout(EC.toastT); EC.ring = null; EC.call = b; EC.lines = b.lines; EC.li = 0;
  ecBubble.classList.remove('is-ringing'); showTab('call');
  if (ecToast.classList.contains('is-in')) { ecToast.classList.replace('is-in', 'is-tapped'); setTimeout(() => hudDim(false), ECM.tapOut); } else hudDim(false);
  ecPanel.classList.remove('is-closing', 'is-out'); ecPanel.classList.add('is-open');
  if (b.tut && !S.eve.includes(b.id)) { S.eve.push(b.id); addCall(b.id, false); save(); window.__ps3d.eveShown = (window.__ps3d.eveShown || []).concat(b.id); }
  setTimeout(() => sayLine(EC.lines[0]), ecReduced() ? ECM.rmFade : ECM.typeStart);
}
// ===== DEV: Eve voice hook (EM 10/29 22:28), on the existing CFG.eveVoice { dir, lines } map. Line n (0-based) of Eve call <id> plays
// CFG.eveVoice.dir + '<id>_<n>.mp3' (e.g. mine_first_view_0, mine_first_view_1, upgrade_ready_0, cargo_full_0, cargo_full_1, first_deposit_0, cargo_delivered_0, away_summary_0, name_greeting_0;
// see AUDIO/eve_line_list.md). dir is dev/audio/eve/ resolved from this file's own URL (the page's <base href="../qa3d/"> would send 'audio/eve/' to qa3d/).
// CFG.eveVoice.lines is filled from dev/audio/eve/manifest.json, format {"clips":["mine_first_view_0","cargo_full_1",...]} (each entry '<id>_<n>', no
// extension; committed empty). The manifest is fetched once, lazily (first tap); an id/line not listed is silent with no request; a missing manifest
// = silent. Web Audio: the context is created/resumed inside the first tap (iOS Safari) with a 1-sample silent buffer. A clip that fails to load or
// decode is cached as missing (one console.debug line, never warn/error). Settings ▸ Voice on/off is saved in localStorage 'planetstack-dev-voice' (default on).
CFG.eveVoice.dir = new URL('audio/eve/', import.meta.url).href.replace(/\?.*$/, ''); CFG.eveVoice.lines = {};
const VOX = PSD.voice = { manifest: null, manP: null, bufs: {}, loading: {}, miss: {}, ctx: null, src: null, src2: null, tok: 0, unlocked: false, played: [], on: true, get dir() { return CFG.eveVoice.dir; } };
try { VOX.on = localStorage.getItem('planetstack-dev-voice') !== '0'; } catch (e) {}
function voxManifest() {
  if (VOX.manP) return VOX.manP;
  return VOX.manP = fetch(CFG.eveVoice.dir + 'manifest.json?v=' + (PSD.v || ''), { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null)
    .then(j => { VOX.manifest = j && Array.isArray(j.clips) ? j.clips.map(String) : []; if (!j) console.debug('eve voice: no manifest, staying silent');
      for (const c of VOX.manifest) { const m = /^(.+)_(\d+)$/.exec(c); if (m) (CFG.eveVoice.lines[m[1]] = CFG.eveVoice.lines[m[1]] || [])[+m[2]] = c + '.mp3'; }
      return CFG.eveVoice.lines; });
}
function voxUnlock() {                 // first tap anywhere (and any later tap after an iOS interruption): create/resume the voice context inside the gesture
  if (!VOX.on || document.hidden) return;
  try { if (!VOX.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; VOX.ctx = new AC(); }
    if (VOX.ctx.state !== 'running') { const pr = VOX.ctx.resume(); if (pr && pr.catch) pr.catch(() => {}); }
    if (!VOX.unlocked) { const b = VOX.ctx.createBuffer(1, 1, 22050), s = VOX.ctx.createBufferSource(); s.buffer = b; s.connect(VOX.ctx.destination); s.start(0); VOX.unlocked = true; voxManifest(); }
  } catch (e) { console.debug('eve voice: audio unavailable', e && e.message); }
}
for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, voxUnlock, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => { if (!VOX.ctx) return; if (document.hidden) { eveVoiceStop(); VOX.ctx.suspend().catch(() => {}); } else if (VOX.on) VOX.ctx.resume().catch(() => {}); });
function voxClip(f) {                 // f = file name from CFG.eveVoice.lines, e.g. 'cargo_full_0.mp3'
  if (VOX.miss[f]) return Promise.resolve(null); if (VOX.bufs[f]) return Promise.resolve(VOX.bufs[f]); if (VOX.loading[f]) return VOX.loading[f];
  return VOX.loading[f] = fetch(CFG.eveVoice.dir + f + '?v=' + (PSD.v || '')).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
    .then(ab => new Promise((res, rej) => { const pr = VOX.ctx.decodeAudioData(ab, res, rej); if (pr && pr.catch) pr.catch(rej); }))
    .then(b => (VOX.bufs[f] = b)).catch(e => { VOX.miss[f] = true; console.debug('eve voice: no clip', f, e && e.message); return null; })
    .finally(() => { VOX.loading[f] = null; });
}
// gc-evename (Jacob 10/31 rule, EM 11/01 19:58): Eve says the typed name in her own voice. The Worker's POST /tts {code, name} returns audio/mpeg of
// "Commander <name>." (Kokoro af_heart 0.95, generated on the fly, cached per name). The welcome line plays the head of the fixed clip name_greeting_0
// ("Welcome aboard,", first VOXN.cut s) and then the generated clip. The request starts as soon as a name is known (this point, and any later
// Settings ▸ Name change via eveVoice), fetch only (no audio context needed), with a 4 s timeout; on any failure (HTTP error, timeout, decode) the whole
// fixed clip name_greeting_0 plays as before (the fallback). Banner/call text unchanged. ?mock (local test server only): no Worker call (fallback)
// unless ?tts=1 (local probe flag, read from QD like mock; the probe stubs the route).
const VOXN = VOX.name = { key: '', abP: null, bufP: null, st: '', ms: 0, cut: 0.965, gap: 0.08, timeout: 4000, url: DEV_WORKER_URL ? DEV_WORKER_URL + '/tts' : '', played: '' };
function voxNameFetch(n) {          // -> Promise<ArrayBuffer|null>, one request per name per page load
  const key = String(n || '').trim().toLowerCase(); if (!key) return Promise.resolve(null); if (VOXN.key === key && VOXN.abP) return VOXN.abP;
  VOXN.key = key; VOXN.bufP = null; VOXN.st = 'loading';
  if (!VOXN.url || (MOCK && QD.get('tts') !== '1')) { VOXN.st = 'skip'; return VOXN.abP = Promise.resolve(null); }
  const t0 = performance.now(), ac = window.AbortController ? new AbortController() : null, to = setTimeout(() => { if (ac) ac.abort(); }, VOXN.timeout);
  const late = new Promise(res => setTimeout(() => res(null), VOXN.timeout + 50));   // hard cap even where abort is unsupported
  const ck = location.origin + '/ps-evename/' + encodeURIComponent(key), cP = window.caches ? caches.open('ps-evename').then(cc => cc.match(ck)).catch(() => null) : Promise.resolve(null);
  const req = cP.then(hit => hit || fetch(VOXN.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ code: PSD.code || '', name: String(n) }), signal: ac ? ac.signal : undefined, cache: 'no-store' }))
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); })
    .then(ab => { if (!ab || ab.byteLength < 256) throw new Error('empty'); VOXN.st = 'ok'; if (window.caches) caches.open('ps-evename').then(cc => cc.put(ck, new Response(ab.slice(0)))).catch(() => {}); return ab; })
    .catch(e => { VOXN.st = 'fail ' + (e && e.name === 'AbortError' ? 'timeout' : (e && e.message)); console.debug('eve voice: name clip unavailable, fixed clip instead', VOXN.st); return null; })
    .finally(() => { clearTimeout(to); VOXN.ms = Math.round(performance.now() - t0); });
  return VOXN.abP = Promise.race([req, late]).then(ab => { if (!ab && VOXN.st === 'loading') VOXN.st = 'fail timeout'; return ab; });
}
function voxNameClip(n) {           // -> Promise<AudioBuffer|null>; needs VOX.ctx (decoded on the first call after the context exists)
  const abP = voxNameFetch(n); if (VOXN.bufP) return VOXN.bufP;
  return VOXN.bufP = abP.then(ab => ab && VOX.ctx ? new Promise((res, rej) => { const pr = VOX.ctx.decodeAudioData(ab.slice(0), res, rej); if (pr && pr.catch) pr.catch(rej); }) : null)
    .catch(e => { VOXN.st = 'fail decode'; console.debug('eve voice: name clip decode failed', e && e.message); return null; })
    .then(b => { if (!b) VOXN.bufP = null; return b; });   // not decoded (no context yet / failed): a later call may decode the cached bytes again
}
if (PSD.playerName) voxNameFetch(PSD.playerName);
function eveVoiceName(tok) {        // welcome line 0 with a name: 'Welcome aboard,' (head of name_greeting_0) + generated 'Commander <name>.'; fallback = whole fixed clip
  const play = (buf, off, dur, at, main) => { const s = VOX.ctx.createBufferSource(), g = VOX.ctx.createGain(); g.gain.value = .9; s.buffer = buf; s.connect(g); g.connect(VOX.ctx.destination);
    if (main) { s.onended = () => { if (VOX.src === s) { VOX.src = null; musicDuck(false); } }; VOX.src = s; } else VOX.src2 = s; s.start(at, off, dur); return s; };
  Promise.all([voxManifest().then(L => { const f = (L.name_greeting || [])[0]; return f && !VOX.miss[f] ? voxClip(f).then(b => [f, b]) : [f, null]; }), voxNameClip(PSD.playerName)]).then(([[f, head], nb]) => {
    if (tok !== VOX.tok || !EC.call || !VOX.on || !VOX.ctx) return;
    const t = VOX.ctx.currentTime + .02; musicDuck(true);
    if (nb) { let at = t; if (head) { play(head, 0, Math.min(VOXN.cut, head.duration), t, false); at = t + Math.min(VOXN.cut, head.duration) + VOXN.gap; }
      play(nb, 0, nb.duration, at, true); VOXN.played = 'name'; VOX.played.push('tts:' + VOXN.key); }
    else if (head) { play(head, 0, head.duration, t, true); VOXN.played = 'fallback'; VOX.played.push(f); }
    else { musicDuck(false); return; }
    if (VOX.played.length > 20) VOX.played.shift(); window.__ps3d.eveNameVoice = { played: VOXN.played, st: VOXN.st, ms: VOXN.ms };
  }).catch(() => {});
}
function eveVoiceStop() { VOX.tok++; const s2 = VOX.src2; if (s2) { VOX.src2 = null; try { s2.stop(); } catch (e) {} } const s = VOX.src; if (s) { VOX.src = null; s.onended = null; try { s.stop(); } catch (e) {} musicDuck(false); } }
function eveVoice(id, li) {
  eveVoiceStop(); if (!VOX.on || !VOX.ctx || (EC.call && EC.call.silent)) return; const tok = VOX.tok; let f = null;
  if (id === 'name_greeting' && li === 0 && PSD.playerName) return eveVoiceName(tok);   // gc-evename
  voxManifest().then(L => { f = (L[id] || [])[li]; return f && !VOX.miss[f] ? voxClip(f) : null; }).then(buf => {
    if (!buf || tok !== VOX.tok || !EC.call || !VOX.on || !VOX.ctx) return;
    const s = VOX.ctx.createBufferSource(), g = VOX.ctx.createGain(); g.gain.value = .9; s.buffer = buf; s.connect(g); g.connect(VOX.ctx.destination);
    s.onended = () => { if (VOX.src === s) { VOX.src = null; musicDuck(false); } }; VOX.src = s; musicDuck(true); s.start(0); VOX.played.push(f); if (VOX.played.length > 20) VOX.played.shift();
  }).catch(() => {});
}
function setVoice(on) { VOX.on = !!on; try { localStorage.setItem('planetstack-dev-voice', on ? '1' : '0'); } catch (e) {} if (on) voxUnlock(); else eveVoiceStop(); renderSettings(); }
// Eve dedupe (QA ui2_PT1, 10/31): on a new game the welcome's second line 'Tap the drill to upgrade it.' and the upgrade_ready beat say it twice in a row.
// Director 17:52: a beat whose lines carry that sentence is DROPPED for good (marked shown, never rings) if it triggers less than 30 s after the sentence was said
// (real time, like the rest of Eve's queue: setTimeout typing / toasts); a trigger after the 30 s window rings as normal.
const EVE_DUP = { re: /Tap the drill to upgrade it\./, ms: 30000, at: -Infinity };
const eveDupSoon = (b) => performance.now() - EVE_DUP.at < EVE_DUP.ms && (b.lines || []).some(l => EVE_DUP.re.test(l));
function sayLine(s) {
  if (!EC.call || s == null) return; EC.full = s; if (EVE_DUP.re.test(s)) { EVE_DUP.at = performance.now(); window.__ps3d.eveDupAt = EVE_DUP.at; } eveVoice(EC.call.id, EC.li); ecTxt.textContent = ''; ecPanel.classList.remove('is-waiting');
  if (ecReduced()) return lineDone();
  ecPanel.classList.add('is-talking'); ecTx.textContent = 'TRANSMITTING'; let i = 0;
  const step = () => { ecTxt.textContent = s.slice(0, ++i); if (i >= s.length) return lineDone(); const c = s[i - 1];
    EC.typing = setTimeout(step, /[.!?]/.test(c) && s[i] === ' ' ? ECM.stopMs : c === ',' ? ECM.commaMs : ECM.charMs); };
  step();
}
function lineDone() { clearTimeout(EC.typing); ecTxt.textContent = EC.full; ecPanel.classList.remove('is-talking'); ecPanel.classList.add('is-waiting'); ecTx.textContent = 'STANDING BY'; }
function ecHangUp() {
  const b = EC.call; clearTimeout(EC.typing); EC.call = null; eveVoiceStop();
  ecPanel.classList.remove('is-talking', 'is-waiting'); ecPanel.classList.add('is-closing');
  setTimeout(() => { ecPanel.classList.remove('is-open'); ecPanel.classList.add('is-out'); }, 0);
  setTimeout(() => { if (!EC.call && !EC.ring) ecResetUI(); }, (ecReduced() ? ECM.rmFade : ECM.closeCrt + ECM.closeSlide) + 30);
  if (b && b.point) { pointBeat = b.point; pointerDone = b.point === 'deposit'; }
}
function ecOpen(tab) { clearTimeout(EC.toastT); EC.ring = null; ecToast.className = 'ec-toast'; hudDim(false); ecBubble.classList.remove('is-ringing');
  showTab(tab || 'task'); ecPanel.className = 'ec-panel is-open'; }
const ecIsOpen = () => ecPanel.classList.contains('is-open');
ecBubble.addEventListener('click', (e) => { e.stopPropagation(); EC.ring ? ecAnswer() : ecIsOpen() ? ecHangUp() : ecOpen('task'); });
ecToast.addEventListener('click', (e) => { e.stopPropagation(); ecAnswer(); });
ecRoot.addEventListener('pointerdown', (e) => e.stopPropagation());
ecPanel.addEventListener('click', (e) => {
  e.stopPropagation();
  const tb = e.target.closest('.ec-tab'); if (tb) { showTab(tb.dataset.tab); if (tb.dataset.tab === 'calls') { setMissed(0); save(); } return; }
  const rp = e.target.closest('.ec-replay'); if (rp) { const b = EVE_BEATS.find(x => x.id === rp.dataset.beat); if (b) ecAnswer(Object.assign({}, b, { replay: true })); return; }
  if (e.target.closest('.ec-close')) return ecHangUp();
  if (!ecPanel.querySelector('.ec-view[data-view="call"]').classList.contains('is-on')) return;
  if (ecPanel.classList.contains('is-talking')) return lineDone();
  if (++EC.li < EC.lines.length) return sayLine(EC.lines[EC.li]);
  ecHangUp();
});
let ecSy = null; ecPanel.addEventListener('touchstart', e => ecSy = e.touches[0].clientY, { passive: true });
ecPanel.addEventListener('touchend', e => { if (ecSy !== null && ecSy - e.changedTouches[0].clientY > 40) ecHangUp(); ecSy = null; });
document.addEventListener('pointerdown', (e) => { if (ecIsOpen() && !e.target.closest('.ec-panel, .ec-bubble, .ec-toast') && e.target !== canvas) ecHangUp(); });
setMissed(S.missed); renderCalls();
// the 3D view slides down by the panel's height while it's open (setViewOffset), eased 300 ms
const VS = { cur: 0, from: 0, to: 0, t0: 0 };
function updViewShift() {
  let want = 0; if (ecIsOpen()) { const r = ecPanel.getBoundingClientRect(); want = Math.round(Math.max(r.height, ecPanel.offsetHeight)); }
  const now = performance.now();
  if (want !== VS.to) { VS.from = VS.cur; VS.to = want; VS.t0 = now; }
  const dur = ecReduced() ? 1 : 300, u = clamp((now - VS.t0) / dur, 0, 1), k = VS.to > VS.from ? 1 - Math.pow(2, -10 * u) : u * u * u;
  VS.cur = u >= 1 ? VS.to : VS.from + (VS.to - VS.from) * k;
  if (VS.cur > .5) camera.setViewOffset(W, H, 0, -VS.cur, W, H); else if (camera.view && camera.view.enabled) camera.clearViewOffset();
  document.body.classList.toggle('ec-shift', VS.to > .5);   // gc-batch7 TAKEOFF & LANDING label (QA 00:48): the view slides down under Eve's panel, so the station label (and its lines) would sit on the building (break room at 375); hidden while shifted, like body.up-open
  window.__ps3d.viewShift = Math.round(VS.cur);
}
// DEV greeting (Director 10/31 07:31): once per page load, first thing after the cover (coverGone: rings only once the loading cover has been removed), Eve rings 'Welcome aboard, Commander <name>.' The typed name is
// text only (toast banner + call line, set with textContent); the voice is 'Welcome aboard,' + the Worker's generated 'Commander <name>.' (gc-evename, eveVoiceName),
// or the fixed clip name_greeting_0 ("Welcome aboard, Commander") when that fails.
// UI-2 item 8 (Director, EM 15:52): a NEW game (no save with a clock stamp: S.wel = 1, saved) rings the welcome first, name or not ('Commander <name>' /
// 'Commander', the ui4 rule), with a second line 'Tap the drill to upgrade it.'; every story beat (upgrade_ready included) waits until it is answered (S.wel → 0).
// Saves made before this build have no S.wel: unchanged (named greeting once per page load, one line, story beats as before).
if (!hadRt && !('wel' in S)) S.wel = 1;
const GREET = { done: false, b: null }, DRILL_LINE = 'Tap the drill to upgrade it.';
// gc-ui3 (EM 17:40 item 2): once the drill is bought, Eve's drill lines clear and never come back: upgrade_ready is marked done (never rings), a ringing
// upgrade_ready toast is taken down, a ringing welcome drops its drill line, and an open call on a drill line hangs up.
function eveDrillDone() {
  if (S.drill <= 1) return;
  if (!S.eve.includes('upgrade_ready')) { S.eve.push('upgrade_ready'); save(); }
  if (EC.ring && EC.ring.id === 'upgrade_ready') { clearTimeout(EC.toastT); EC.ring = null; ecToast.className = 'ec-toast'; hudDim(false); ecBubble.classList.remove('is-ringing'); ecResetUI(); }
  if (GREET.b && GREET.b.lines.length > 1) { GREET.b.lines = GREET.b.lines.filter(l => l !== DRILL_LINE); if (EC.call === GREET.b) EC.lines = GREET.b.lines; }
  if (EC.call && !EC.call.replay && (EC.call.id === 'upgrade_ready' || EC.full === DRILL_LINE)) ecHangUp();
  window.__ps3d.eveDrillDone = true;
}
// ca-greetpass (Director 23:01, EM 06:50): a world tap while the Welcome greeting rings dismisses it (toast slides out, HUD back, bubble stops) and the tap
// still goes through (tap() runs right after). Counts as answered for the new-game rule (S.wel → 0, so story beats may ring). A tap on the toast itself
// is unchanged: stopPropagation, so it never reaches the world, and it answers the call (lines in the Earth Coms panel).
function greetDismiss(why) {
  const b = GREET.b; if (!b || EC.ring !== b) return false;
  clearTimeout(EC.toastT); EC.ring = null; ecBubble.classList.remove('is-ringing');
  if (ecToast.classList.contains('is-in')) { ecToast.classList.replace('is-in', 'is-out'); setTimeout(() => { hudDim(false); if (!EC.ring && !EC.call) ecResetUI(); }, ECM.closeSlide); } else hudDim(false);
  if (S.wel === 1) { S.wel = 0; save(); } window.__ps3d.greetDismissed = why; return true;
}
function eveGreet() {
  if (GREET.b && S.wel === 1 && EC.call === GREET.b) { S.wel = 0; save(); }   // welcome answered: story beats may ring after it
  if (GREET.done || !coverGone || !(PSD.playerName || S.wel === 1) || EC.ring || EC.call || ecIsOpen()) return; GREET.done = true;
  const who = PSD.playerName ? `Commander ${PSD.playerName}` : 'Commander';
  const MONEY_LINE = `Here's $${CFG.econ.startMoney.toLocaleString('en-US')} in starting money.`;   // EM + Director 22:21: a new save is told the $25k is starting money; the drill line stays right after it
  const line = `Welcome aboard, ${who}.`, b = GREET.b = { id: 'name_greeting', tut: false, rep: true, stay: true, point: null, lines: S.wel === 1 ? (S.drill <= 1 ? [line, MONEY_LINE, DRILL_LINE] : [line, MONEY_LINE]) : [line] }; ecRing(b);   // QA run 2 BUG-3: stays up until tapped (no 8 s timeout)
  ecToastKick.textContent = 'WELCOME ABOARD'; const nb = document.createElement('b'); nb.textContent = who; ecToastWho.replaceChildren(nb); ecToastWho.classList.add('ps-greet');   // banner: kicker + name (wraps to 2 lines if long), fits 375 px
  window.__ps3d.greeting = line; window.__ps3d.greetAnswer = () => ecAnswer(b);   // QA hook: answer the greeting even after its toast timed out
}
function updEve() {
  eveDrillDone(); eveGreet(); eveLivePay(); eveAwaySum(); crewPrompt();         // short-gap live drop-off call, then the away summary, first when Eve is free (a story beat already ringing / open goes on; the next beat waits for them)
  if (S.wel !== 1 && !EC.ring && !EC.call && !ecIsOpen() && !(S.cg.asum && !S.cg.asum.shown) && !(S.cg.pay && S.cg.pay.shown === false)) for (const b of EVE_BEATS) if (!S.eve.includes(b.id) && EVE_TRIG[b.id]()) { if (eveDupSoon(b)) { S.eve.push(b.id); save(); window.__ps3d.eveSkipped = (window.__ps3d.eveSkipped || []).concat(b.id); continue; } ecRing(b); break; }   // story beats wait while the away summary is due
  let p = null;
  if (pointBeat && !pointerDone) {
    if (pointBeat === 'launch') { if (S.cg.launches > 0) pointerDone = true; else if (launchEl.classList.contains('on')) { const r = launchEl.getBoundingClientRect(); p = _pt; p.x = r.left + r.width / 2; p.y = r.top + 2; p.l = 'LAUNCH'; p.up = false; } }
    if (pointBeat === 'upgrade') { const r = grab.getBoundingClientRect(); p = _pt; p.x = r.left + r.width / 2; p.y = r.top + 4; p.l = 'UPGRADE'; p.up = false; }
  }
  pointEl.style.display = p ? 'block' : 'none';
  if (p) { pointEl.style.left = p.x + 'px'; pointEl.style.top = p.y + 'px'; if (pointEl.firstChild.textContent !== p.l) pointEl.firstChild.textContent = p.l; if (pointEl._up !== p.up) { pointEl._up = p.up; pointEl.classList.toggle('up', p.up); } }
}

// ===== music (Director 20:35; tracks picked by Jacob 20:56, CC0, credits in audio/CREDITS.txt). Web Audio: unlocked on the first tap; each track is
// a buffer loop (sample-exact, gapless: the mp3s are LAME-tagged so decodeAudioData trims encoder delay/padding), played for whole loops ≈ dwellSec
// (2–3 min) and then crossfaded (xfadeSec) into the next; the list rotates and wraps. Only track 1 loads on the first tap; each next one loads while
// the current one plays. Quiet under SFX/Eve audio (musicDuck), Settings ▸ Music on/off is saved, suspended while hidden. Empty list = silent.
const MUS = { ctx: null, gain: null, bufs: [], cur: -1, v: null, switchAt: 0, loading: {}, ducked: false, err: [], started: false, plays: [] };
const musTracks = () => (CFG.music.tracks || []).filter(Boolean);
const musVol = () => (S.set.music === false ? 0 : CFG.music.vol * (MUS.ducked ? CFG.music.duckTo : 1));
function musSetGain(sec = .25) { if (!MUS.gain) return; const g = MUS.gain.gain, t = MUS.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(musVol(), t + sec); }
function musLoad(i) {
  if (MUS.bufs[i] || MUS.loading[i]) return MUS.loading[i] || Promise.resolve(MUS.bufs[i]);
  return MUS.loading[i] = (async () => { try { const r = await fetch(CFG.music.dir + musTracks()[i]); if (!r.ok) throw new Error('HTTP ' + r.status);
    MUS.bufs[i] = await MUS.ctx.decodeAudioData(await r.arrayBuffer()); return MUS.bufs[i]; }
    catch (e) { MUS.err.push(musTracks()[i]); console.warn('music: skipped', musTracks()[i], e.message); return null; } finally { MUS.loading[i] = null; } })();
}
const musLoops = (d) => Math.max(1, Math.round(CFG.music.dwellSec / d));     // whole loops ≈ dwellSec
function musStart(i) {                // fade the current voice out and this one in over xfadeSec; the new one loops until its switch time
  const C = MUS.ctx, b = MUS.bufs[i], t = C.currentTime + .03, xf = MUS.v ? CFG.music.xfadeSec : .05;
  const src = C.createBufferSource(), g = C.createGain(); src.buffer = b; src.loop = true; src.connect(g); g.connect(MUS.gain);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + xf); src.start(t);
  if (MUS.v) { const o = MUS.v; o.g.gain.cancelScheduledValues(t); o.g.gain.setValueAtTime(o.g.gain.value, t); o.g.gain.linearRampToValueAtTime(0, t + xf); o.src.stop(t + xf + .05); }
  MUS.v = { src, g, i, t0: t }; MUS.cur = i; MUS.plays.push(musTracks()[i]); if (MUS.plays.length > 12) MUS.plays.shift();
  MUS.switchAt = musTracks().length > 1 ? t + musLoops(b.duration) * b.duration - CFG.music.xfadeSec : Infinity;   // crossfade over the end of the last loop
  const n = musTracks().length; if (n > 1) musLoad((i + 1) % n);           // lazy: the next track loads while this one plays
}
function musTick() {
  if (!MUS.ctx || !MUS.v || MUS.ctx.state !== 'running' || MUS.ctx.currentTime < MUS.switchAt) return;
  const n = musTracks().length; let j = (MUS.cur + 1) % n;
  for (let k = 0; k < n && MUS.err.includes(musTracks()[j]); k++) j = (j + 1) % n;
  if (j === MUS.cur) { MUS.switchAt = Infinity; return; }
  if (MUS.bufs[j]) musStart(j); else { musLoad(j); MUS.switchAt += MUS.bufs[MUS.cur].duration; }   // not loaded yet: one more loop of the current track
}
setInterval(musTick, 250);
async function musPlay(i) {
  const n = musTracks().length;
  for (let k = 0; k < n; k++) { const j = (i + k) % n, b = await musLoad(j); if (b) { musStart(j); return; } }
}
function musUnlock() {                // first tap anywhere: create/resume the context inside the gesture (iOS)
  if (!musTracks().length || S.set.music === false || document.hidden) return;
  try { if (!MUS.ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; MUS.ctx = new AC(); MUS.gain = MUS.ctx.createGain(); MUS.gain.gain.value = 0; MUS.gain.connect(MUS.ctx.destination); }
    if (MUS.ctx.state !== 'running') MUS.ctx.resume();
    if (!MUS.started) { MUS.started = true; musPlay(0); } musSetGain(1.2); } catch (e) { console.warn('music unavailable', e.message); }
}
for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, musUnlock, { capture: true, passive: true });
// Rocket sounds. Synthesized offline with ffmpeg (sine + brown noise, no third-party recording; original, free to ship).
// boom.ogg/m4a ~1 s low crack, roar.ogg/m4a ~4 s burn (looped under a fade). OGG for Chromium, M4A/AAC for iPhone Safari.
// First tap unlocks the AudioContext (iOS). Full volume on the Launch Pad camera, about 30% at any other station.
// Hidden tab, and a timestamp catch-up (reload or a gap over 1.5 s), never play.
const SFX = { ctx: null, master: null, boom: null, roar: null, phase: undefined, hold: false, plays: 0, last: '', err: '', voice: null };
const sfxOn = () => S.set.sfx !== false;
function sfxDist() { const u = Math.min(1, Math.abs(camX - PX) / GAP); return 1 - 0.7 * u; }
function sfxExt() { try { const a = document.createElement('audio'); if (a.canPlayType('audio/ogg; codecs=vorbis')) return 'ogg'; } catch (e) {} return 'm4a'; }
function sfxUnlock() {
  if (!sfxOn() || document.hidden) return;
  try { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    if (!SFX.ctx) { SFX.ctx = new AC(); SFX.master = SFX.ctx.createGain(); SFX.master.gain.value = 1; SFX.master.connect(SFX.ctx.destination); sfxLoad(); }
    if (SFX.ctx.state !== 'running') SFX.ctx.resume();
  } catch (e) { SFX.err = e.message; }
}
for (const ev of ['pointerdown', 'touchend', 'keydown']) addEventListener(ev, sfxUnlock, { capture: true, passive: true });
function sfxLoad() {
  if (!SFX.ctx || SFX.boom || SFX.loading) return;
  const ext = sfxExt();
  SFX.loading = Promise.all(['boom', 'roar'].map(async (n) => {
    const r = await fetch(new URL('./audio/' + n + '.' + ext, import.meta.url)); if (!r.ok) throw new Error(n + ' HTTP ' + r.status);
    SFX[n] = await SFX.ctx.decodeAudioData(await r.arrayBuffer());
  })).then(() => { SFX.loading = null; }).catch((e) => { SFX.loading = null; SFX.err = e.message; console.warn('ship sfx', e.message); });
}
function sfxStop() { const v = SFX.voice; SFX.voice = null; if (v) { try { v.src.stop(); } catch (e) {} } }
function thrustPh() {
  const c = S.cg, s = c && c.sh; if (!s || document.hidden) return null;
  if (s.st === 'board' || s.st === 'launch') { const ph = vfxPhase(c, nowMs()); if (ph && ph.k === 'Takeoff') return { k: 'up', dur: 4 }; }
  if (s.st === 'land') { const dur = shipDur(CG.landSec, s), x = (nowMs() - s.t0) / 1000; if (x >= 0 && x < dur) return { k: 'down', dur: Math.max(0.35, dur - x) }; }
  return null;
}
function sfxStart(ph) {
  const ctx = SFX.ctx; if (!ctx || ctx.state !== 'running' || !SFX.boom || !SFX.roar) return false;
  sfxStop();
  const t = ctx.currentTime + 0.02, fade = Math.max(0.35, ph.dur / (SPD || 1));
  SFX.master.gain.setValueAtTime(sfxDist(), t);
  const b = ctx.createBufferSource(); b.buffer = SFX.boom; b.connect(SFX.master); b.start(t);
  const src = ctx.createBufferSource(); src.buffer = SFX.roar; src.loop = true;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.85, t); g.gain.linearRampToValueAtTime(0, t + fade);
  src.connect(g); g.connect(SFX.master); src.start(t); src.stop(t + fade + 0.05);
  SFX.voice = { src, g }; SFX.plays++; SFX.last = ph.k; return true;
}
function updShipSfx() {
  if (!coverGone) return;
  if (document.hidden || !sfxOn()) { sfxStop(); SFX.phase = undefined; return; }
  const ph = thrustPh(), key = ph ? ph.k : '';
  if (SFX.phase === undefined || SFX.hold) { SFX.phase = key; SFX.hold = false; return; }
  if (key && key !== SFX.phase) { if (sfxStart(ph)) SFX.phase = key; }
  else SFX.phase = key;
  if (SFX.voice && SFX.ctx && SFX.ctx.state === 'running') SFX.master.gain.setTargetAtTime(sfxDist(), SFX.ctx.currentTime, 0.08);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) { sfxStop(); SFX.phase = undefined; try { SFX.ctx && SFX.ctx.suspend(); } catch (e) {} } else if (sfxOn() && SFX.ctx) { SFX.phase = undefined; SFX.ctx.resume(); } });
function setSfx(on) { S.set.sfx = !!on; save(); if (!on) { sfxStop(); SFX.phase = undefined; } else sfxUnlock(); renderSettings(); }
Object.defineProperty(window.__ps3d, 'sfx', { configurable: true, get: () => ({ plays: SFX.plays, last: SFX.last, phase: SFX.phase == null ? '' : SFX.phase, err: SFX.err, have: !!(SFX.boom && SFX.roar), dist: +sfxDist().toFixed(2), on: sfxOn() }) });
function musicDuck(on) { MUS.ducked = !!on; musSetGain(on ? .12 : .6); }   // SFX / Eve line audio call this
function setMusic(on) { S.set.music = !!on; save(); if (on) musUnlock(); else if (MUS.ctx) { musSetGain(.2); setTimeout(() => { if (S.set.music === false && MUS.ctx) MUS.ctx.suspend(); }, 260); } renderSettings(); }
document.addEventListener('visibilitychange', () => { if (!MUS.ctx) return; if (document.hidden) MUS.ctx.suspend(); else if (S.set.music !== false) { MUS.ctx.resume(); musSetGain(.6); } });
addEventListener('pagehide', () => { if (MUS.ctx) MUS.ctx.suspend(); });
// settings (gear under the Eve bubble): Music on/off
const setBtn = $('setBtn'), setPop = $('setPop'), musTgl = $('musTgl'), voiceTgl = $('voiceTgl'), sfxTgl = $('sfxTgl');
function renderSettings() { const on = S.set.music !== false; musTgl.setAttribute('aria-checked', on); musTgl.querySelector('b').textContent = on ? 'ON' : 'OFF';
  $('musNote').textContent = musTracks().length ? '' : 'No tracks yet';
  voiceTgl.setAttribute('aria-checked', VOX.on); voiceTgl.querySelector('b').textContent = VOX.on ? 'ON' : 'OFF';
  if (sfxTgl) { const sOn = sfxOn(); sfxTgl.setAttribute('aria-checked', sOn); sfxTgl.querySelector('b').textContent = sOn ? 'ON' : 'OFF'; }
  $('nameBtn').querySelector('b').textContent = PSD.playerName || '—';
  $('devBuild').textContent = `BUILD ${PSD.build}${PSD.v ? ' · ' + PSD.v : ''}\nTESTER ${PSD.code || '—'}${MOCK ? ' · MOCK ' + MOCK : ''}`; }
for (const el of [setBtn, setPop]) el.addEventListener('pointerdown', (e) => e.stopPropagation());
setBtn.addEventListener('click', (e) => { e.stopPropagation(); renderSettings(); setPop.classList.toggle('on'); setBtn.setAttribute('aria-expanded', setPop.classList.contains('on')); });
musTgl.addEventListener('click', (e) => { e.stopPropagation(); setMusic(S.set.music === false); });
if (sfxTgl) sfxTgl.addEventListener('click', (e) => { e.stopPropagation(); setSfx(!sfxOn()); });
voiceTgl.addEventListener('click', (e) => { e.stopPropagation(); setVoice(!VOX.on); });
$('nameBtn').addEventListener('click', async (e) => { e.stopPropagation(); setPop.classList.remove('on'); setBtn.setAttribute('aria-expanded', false);
  const n = await devAskName(PSD.playerName); devStoreName(n); S.name = n; save(); renderSettings(); });
document.addEventListener('pointerdown', (e) => { if (setPop.classList.contains('on') && !e.target.closest('#setPop,#setBtn')) { setPop.classList.remove('on'); setBtn.setAttribute('aria-expanded', false); } });
renderSettings();

// ===== away catch-up: the truck + cargo loops are replayed from their timestamps (sales while away pay 50%), capped at 4 h, plus offlineEarn below
const awayEl = $('away');
$('awayOk').addEventListener('click', () => awayEl.classList.remove('on'));
awayEl.addEventListener('pointerdown', (e) => e.stopPropagation());
// Offline earnings (Phase 1 econ, Locked: 50%, 4 h cap, valued by dropoffValue): away past offlineAfterSec, the player is credited
// CFG.econ.offline.rate × (live drop-offs per second) × dropoffValue(purity) × min(away, CFG.econ.offline.capSec). One drop-off = one full hold
// (holdCap() boxes, one box per truck tip), so a cycle is the slower of making a hold (holdCap × truck cycle) and the ship turnaround.
const offPurity = () => cargoPurity();   // one purity source (was S.purity with a base fallback)
function offlineDropSec() {           // live seconds per Earth drop-off at the current drill / chute / ship-hold levels
  const truck = fillSec() + (R.tl ? R.tl.trip : 60), ship = refuelSec() * boosterFuelMul() + boardSec() + CG.launchSec + CG.awaySec + CG.landSec;
  return Math.max(holdCap() * truck, ship);
}
function offlineEarn(sec) {           // whole dollars credited for sec seconds away (0 for ≤ 0, NaN or a bad config)
  const O = CFG.econ.offline, t = Math.min(+sec, O.capSec), cyc = offlineDropSec();
  if (!(t > 0) || !(cyc > 0) || !(O.rate > 0)) return 0;
  const v = Math.floor(O.rate * dropoffValue(offPurity()) * t / cyc); return v > 0 ? v : 0;
}
function catchUp(card) {
  if (!RT.ready) { RT.card = RT.card || card; return 0; }             // B1: replayed once the marker route is final (routeReady)
  const now = nowMs(), el = (now - S.rt) / 1000;
  if (!(el > 0)) { S.rt = now; window.__ps3d.lastAway = { sec: Math.round(el), X: 0 }; return 0; }   // clock set backward: nothing
  if (S.cg && S.cg.fu && S.cg.fu.t <= S.rt) boosterFuelSync(S.rt);   // gc/refuel10: the away replay starts from the same multiplier as live play (flag state at the last-seen time; a finished 2x refill clears at its finish time)
  const acc = { base: 0, rich: 0, n: 0, full: el < CFG.offlineAfterSec }, capEnd = S.rt + CFG.offlineCapSec * 1000;
  if (now > capEnd) { settleTo(capEnd, acc); shiftTk(now - capEnd); } else settleTo(now, acc);   // past the cap the loop just resumes from where it stood
  acc.drop = acc.full || !CFG.econ.offlineFormula ? 0 : offlineEarn(el); S.money += acc.drop;   // off by default: the replay above already credits (or holds) every landing; under offlineAfterSec it paid at the live rate
  if (acc.dn > 0) { const a = S.cg.asum && !S.cg.asum.shown ? S.cg.asum : { n: 0, amt: 0 }; S.cg.asum = { at: now, n: a.n + acc.dn, amt: a.amt + (acc.cargo || 0) + (acc.launch || 0), shown: false }; }   // launch pay while away is in the summary's +$X   // one Eve summary per return (adds to one not yet shown)
  S.rt = now; save();
  const X = acc.base + acc.rich + (acc.cargo || 0) + (acc.launch || 0) + acc.drop;
  if (card && !acc.full && !(acc.dn > 0) && Math.floor(X) >= 1) { $('awayAmt').textContent = '+' + fmt(X); awayEl.classList.add('on'); clearTimeout(catchUp.t);
    const arm = () => { if (!coverGone) { catchUp.t = setTimeout(arm, 100); return; } catchUp.t = setTimeout(() => awayEl.classList.remove('on'), 9000); }; arm(); }   // B9: 9 s counted from when the card can be seen
  window.__ps3d.lastAway = { sec: Math.round(el), X: +X.toFixed(2), loads: acc.n, deliveries: acc.dn || 0, liveDeliveries: acc.ln || 0, cargo: +(acc.cargo || 0).toFixed(2), launch: +(acc.launch || 0).toFixed(2), launches: acc.lpn || 0, drop: acc.drop, full: acc.full };
  return X;
}
function resync() {                   // bring the loop up to now before anything reads or draws it (frozen page, slow resume, QA reads)
  if (document.hidden || !RT.ready) return; const t = nowMs(); if (t < S.rt - 1000) { stampGuard(t); return; }   // clock behind the save: shift every stamp back, credit nothing
  if ((t - S.rt) / 1000 > AWAY_SEC) catchUp(true); else { settleTo(t, null); S.rt = t; }
}
for (const ev of ['resume', 'pageshow', 'focus']) (ev === 'resume' ? document : window).addEventListener(ev, resync);   // iOS freeze/thaw and bfcache restores
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save(); else { catchUp(true); clock.getDelta(); }
});
addEventListener('pagehide', save);

// ===== loop + ?dev=1 readout (fps, min fps over last 5 s, draws, tris)
const devEl = $('dev'); devEl.hidden = !DEV; if (DEV) devEl.textContent = 'measuring…';
const clock = new THREE.Clock(); let frames = 0, acc = 0, fps = 0, saveT = 0, uiT = 0, time = 0; const hist = [];
renderer.info.autoReset = true;
// ===== Crew van (Jacob 11/10 9:07): pickup at the pad after deboarding, drop-off at the Shipyard / Habitat, with a tire-track trail. Module: crew_van.mjs
// (stand-in van). Hooks: cvLanded() at the deboard → pad step (cgComplete), cvFrame() each frame after updCrew(). Visual only.
function cvLanded(td, s) {   // riders = this landing's picked crew who joined (crewLand: crewLanded.added at the touchdown = deboard start)
  try { const L = window.__ps3d.crewLanded, a = crewOk(s && s.crew), n = L && L.at === s.t0 ? L.added : a.length; const roles = a.slice(0, Math.max(0, n));
    if (window.__ps3d.crewVan) window.__ps3d.crewVan.landed(td, roles); else (window.__ps3d.cvQ = window.__ps3d.cvQ || []).push([td, roles]); } catch (e) {} }
const CV = createCrewVan(THREE, { scene, PX, SHIPI, HABI, MINEI: MINE, mergeGeometries,
  habBuilt: () => !!(S.bt && S.bt.hab === 1), yardBuilt: () => !!(S.bt && S.bt.yard === 1), trailOn: () => TRAIL_ON, ladder: () => wkLadder(),
  rnr: () => S.rnr, rnrRoles,
  marker: (i, n) => { const r = stationObjs[i], o = r && r.getObjectByName(n); if (!o) return null; const v = new THREE.Vector3(); o.getWorldPosition(v); return [v.x, v.z]; },
  groundRoots: () => [[PADI, 'Pad_Base'], [SHIPI, 'shipyard_base'], [HABI, 'Hab_Paint']].map(([i, n]) => stationObjs[i] && stationObjs[i].getObjectByName(n)),   // floor meshes only (cheap rays)
  terrainRoots: () => { const a = ['mineTerrain', 'refTerrain', 'dockTerrain', 'padTerrain', 'shipyardTerrain', 'habTerrain'].map(k => window.__ps3d[k]);
    if (a.some(t => !t)) return null;   // null = still loading; Terrain_Ground only (no rocks)
    const r = []; for (const t of a) if (t.obj) t.obj.traverse(o => { if (o.isMesh && o.name === 'Terrain_Ground') r.push(o); }); return r; },
  trailMaterial: () => { const o = scene.getObjectByName('Truck_Trails_Art'); let m = null; if (o) o.traverse(x => { if (!m && x.isMesh) m = x.material; }); return m; },
  crewTemplate: () => WK.stash && WK.stash.getObjectByName('Crew_2'), walkClip: () => WK.src && WK.src.walk, idleClip: () => WK.src && WK.src.idle,
  route: (pts) => { try { return wkRoute(pts); } catch (e) { return pts; } },
  steer: (id, obj) => { try { walkCollect(); crewNudge(id, obj); } catch (e) {} } });
window.__ps3d.crewVan = CV; for (const [td, r] of (window.__ps3d.cvQ || [])) CV.landed(td, r); window.__ps3d.cvQ = [];
function cvFrame() { if (stationObjs[SHIPI] && stationObjs[HABI]) CV.update(nowMs()); }
function frame() {
  if (DEVHALT) return;                   // devHalt: the loop stops for good (no rAF scheduled)
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), document.hidden ? 0.1 : 0.25), gdt = dt * SPD; time += gdt; window.__ps3d.frames = (window.__ps3d.frames || 0) + 1;
  const now = nowMs();
  if (now < S.rt - 1000) stampGuard(now);                        // clock went backward mid-session: every stamp shifts back with S.rt, credit nothing
  SFX.hold = false;
  if (!document.hidden && RT.ready) { const gap = (now - S.rt) / 1000; if (gap > AWAY_SEC) { catchUp(true); SFX.hold = true; } else { if (gap > 1.5) SFX.hold = true; settleTo(now, null); S.rt = now; } }   // frozen page without a visibilitychange: away rules. A long gap is catch-up: no rocket sound
  if (!drag) camX += (target - camX) * (1 - Math.exp(-dt * 9));
  updUpPend(); updUC(dt); updFocus(); updViewShift(); updCrew(); cvFrame(); if (CT && CT.update) CT.update(gdt); updPadCam(dt); placeCamera();
  tickShipUpgrade(now);   // gc/ship-upgrade: pose ST-10B from saved S.upg stamps, then updCargo skips hull y if carrying
  if (MZ && MZ.T && MZ.T.ready) {
    MZ.tick(gdt);
    const st = S.cg && S.cg.sh && S.cg.sh.st;
    if (padTowerWanted() && st === 'stack') {
      mzUpdateStack((nowMs() - S.cg.sh.t0) / 1000);
    } else if (padTowerWanted() && st === 'land') {
      const dur = shipDur(CG.landSec, S.cg.sh) * 1000;
      const u = dur > 0 ? clamp((nowMs() - S.cg.sh.t0) / dur, 0, 1) : 1;
      MZ.poseReceive(u, mzStackOn());   // elevator rises to the hatch; arm stays parked until deboard (Extend / reverse board)
    } else if (padTowerWanted() && st === 'launch') {
      const stack = mzStackOn();
      const down = MZ.T.data && (stack ? MZ.T.data.elevDownStackSec : MZ.T.data.elevDownMountSec);
      if (down > 0 && MZ.poseElevDown) MZ.poseElevDown(Math.min((nowMs() - S.cg.sh.t0) / 1000, down), stack);
    } else if (padTowerWanted() && cg3.ship && st !== 'away' && !boardOf() && !deboardOf() && !(SU.T && SU.T.carrying)) {
      if (MZ.followShip(cg3.ship)) {
        const y = +cg3.ship.position.y.toFixed(4);
        if (y > 5) cg3.mzMountY = y;
      }
    }
  }
  if (MZ && padTowerWanted()) MZ.applyLegacyHide(padMzLegacyCtx(), true);   // re-hide after late TW/ACC loads and applyPadTower
  applyCrewLadderVisible();   // Lv10+: no ship / pad / access ladder on board or land; Lv1–9 unchanged
  if (BST && BST.T && BST.T.ready) syncBooster();
  updCargo();
  BAY.tick(yardClock(now));   // gc/rnr: cap at S.rnr.go until the specialists are dropped back at the Shipyard
  boosterFuelSync(now);   // gc/refuel10: booster 2x refuel on / off (re-anchored at the old rate)
  // gc2/bay-upgrades: finish due bay builds; scale a new ship upgrade's work time once; bay-B crawler stop (pose: SU.poseAt wrapper)
  syTickDoors();   // open DoorFrontB (3 s, parked in pockets) while a bay-B job is running; crawler stop stays GC2's 957
  if (BST && BST.T && BST.T.ready) syncBooster();   // own.booster is set in BAY.tick; show the cradle the same frame
  if (BST && BST.T && BST.T.ready && BST.T.seq) BST.tick(gdt);   // gc/cradle6: collar open -> drop -> close
  if (HS && HS.T && HS.T.ready) HS.tick(gdt);   // door60 r3 hall-stack (no-op unless driving)
  updShipSfx();
  updTruck(); updMineRev(gdt); updDrillV3h(dt);        // ca-minerevamp (after updTruck: MR.fillNow / digOn are this frame's). v3h ore + mast lamps use digOn. updTruck poses the truck + sets its clips, then its mixer applies them this frame
  if (tMixer) tMixer.update(gdt);
  if (t2Mixer && fleetN() > 1) t2Mixer.update(gdt);   // ca-truckrot: Truck 2's clips
  v3hFlatHeap();   // the HT-04 fill morph is a smooth heap on the body mesh; the v3h chunks are the bed pile
  updMet();
  if (V3H.mounted && MET.o) MET.o.visible = false;   // the fragment sat on that heap; chunks are the load now
  if (mixer) mixer.update(gdt);
  updOperator(gdt);
  for (const m of stationMixers) m.update(gdt);
  updBreakroom(dt);
  updFillArc();
  updRefDust(); updChunks(dt); updFx(dt); updHL(); updGlow(); updTiers(dt);
  updEve(); cargoBayLabel();   // Cargo Bay label: every frame, after the camera and the cargo sim
  { const bLate = boardOf(); if (ACC.A.ready && bLate && !padUsesTower()) accessUpdate((nowMs() - bLate.B) / 1000); }
  uiT += dt; if (uiT > .1) { uiT = 0; hud(); upUI(); cargoUI(); }
  saveT += dt; if (saveT > CFG.saveEvery) { saveT = 0; save(); }
  renderer.render(scene, camera); upPoseRec();
  if (DEV) {
    frames++; acc += dt;
    if (acc >= 0.5) { fps = frames / acc; hist.push([performance.now(), fps]); frames = 0; acc = 0;
      while (hist.length && performance.now() - hist[0][0] > 5000) hist.shift();
      const mn = Math.min(...hist.map(h => h[1]));
      devEl.textContent = `${fps.toFixed(0)}fps min${mn.toFixed(0)} · ${renderer.info.render.calls}dc · ${(renderer.info.render.triangles / 1000).toFixed(0)}k · ${TS.ph}`;
      const tg = $('tag').getBoundingClientRect(); devEl.style.left = (tg.width ? tg.right + 6 : 10) + 'px';   // B10: sits right of the version tag, never over it
      Object.assign(window.__ps3d, { fps, min5: mn, calls: renderer.info.render.calls, tris: renderer.info.render.triangles });
    }
  }
}
Object.defineProperties(window.__ps3d, Object.getOwnPropertyDescriptors({ renderer, scene, camera, rigScaleAt: rigScale, fxStep: updFx, tierStep: updTiers, get tierList() { return tiers; }, EVE_BEATS,
  get boxIM() { return cg3.boxParts && cg3.boxParts[0] ? cg3.boxParts[0].im : null; }, cargoDoorK: () => (cg3.door ? +cg3.door.k.toFixed(3) : null),   // ca-cargoride QA read-outs
  get eveId() { return (EC.call || EC.ring || {}).id; }, get ec() { return { ring: EC.ring && EC.ring.id, call: EC.call && EC.call.id, open: ecIsOpen(), missed: S.missed, dim: hudEl.classList.contains('ec-hud-dim'), li: EC.li }; },
  ecAnswer: () => ecAnswer(), ecHangUp, ecOpen, sparks, S, CFG, goSite, STATIONS, catchUp, settleTo, save, toScreen, drillCost, chuteCost, rate, fmt, fillSec, fillAt, loadValue, oreMin, RT, R, TV, safeArea, band, poseAt, fbPoseAt, kinAt, pathAt, oreMinOf: oreMin, hallDoorCfg: CFG.hallDoor,
  buildRoute, MK, poseNow: () => { resync(); updTruck(); tickShipUpgrade(nowMs()); if (S.cg && S.cg.sh && S.cg.sh.st === 'stack') mzUpdateStack((nowMs() - S.cg.sh.t0) / 1000); updCargo(); if (tMixer) tMixer.update(0); if (t2Mixer) t2Mixer.update(0); updMet(); },
  get cargo() { return cargoState(); }, get cgLog() { return CG_LOG.slice(); }, shiftTk, stampGuard, stampGap, migrateSave, DOCKI, PADI, SHIPI, HABI, PX, cgLaunch, setShipTgl, crewEnRoute, launchReady, canLaunch, MONEY_ICON_URL, MONEY_ICON_URL_2X, shipHudText, shipHudFit, shipHudRefit, shipHudFrac, shipLaunchFrac, shipBayWorkFrac, shipTripPct, hud, cargoUI, setMusic, get music() { return { on: S.set.music !== false, tracks: musTracks().length, ctx: MUS.ctx ? MUS.ctx.state : 'none', cur: MUS.cur, ducked: MUS.ducked, plays: MUS.plays.slice(), switchIn: MUS.ctx && MUS.v ? +(MUS.switchAt - MUS.ctx.currentTime).toFixed(1) : null, loaded: MUS.bufs.map(b => !!b), gain: MUS.gain ? +MUS.gain.gain.value.toFixed(3) : 0, err: MUS.err.slice() }; }, musicDuck, musNext() { MUS.switchAt = 0; }, get eveVoice() { return VOX.src ? VOX.played[VOX.played.length - 1] : null; }, cg3, CART, FB, CPH, CARGO_ALIAS, DOCK_LOAD_S, CRANE_TIME_MULT, craneLoadSec, craneJobSec, pcSec, rideSecNow, rideDoorSecNow, refLoadSecNow, dockSec, dockClipEnd, dockAnimSec, get cargoLog() { return CG_LOG.slice(); },
  warpTo: () => {},   // DEV: no clock skips
  hold: () => null, /* DEV: no clock freeze */ TS, truckState: TS, poseAt, R, TV, RMK, get wheel() { return { ang: WH.a, dist: WH.d }; }, OP, CREW, SITECAM, CAM_OVERRIDE, MR, stationObjs, tap, focusTier, FOCT, THREE, popXY, SPD, nowMs,
  get focus() { return { i: FOC.i, w: +FOC.w.toFixed(3), ph: FOC.ph, q: FOC.q.length, to: FOC.to && FOC.to.name, t: FOC.i < 0 ? 0 : +((performance.now() - FOC.seg0) / 1000).toFixed(2) }; },
  get stationLoops() { return stationMixers.flatMap(m => m._actions.map(a => a.getClip().name + ':' + (a.loop === THREE.LoopPingPong ? 'pingpong' : a.loop === THREE.LoopRepeat ? 'repeat' : a.loop))); },
  get camX() { return camX; }, set camX(v) { camX = target = +v; }, get coverGone() { return coverGone; }, get eveOpen() { return ecIsOpen(); }, get cashTarget() { return cashTarget().id; }, get sheetOpen() { return sheetOpen; } }));
buildRoute();                         // temporary (README fallback) route: drawn under the cover only; nothing settles on it (B1)
setTimeout(() => { if (!RT.ready) { console.warn('route markers still loading after 30 s: settling on the fallback route'); RT.mine = RT.ref = true; routeReady(); } }, 30000);
Object.defineProperties(window.__ps3d, Object.getOwnPropertyDescriptors({ VFX, vfxPhase, updVfx, CREW_BOARD, BD, BC, BCAM, CAMLOOK, ZOOM, zoomApply, zoomClamp, zoomPtrsReset, get pinchCount() { return _ptrs.size; }, get pinchActive() { return !!(_pinch || ZOOM.pinching); }, get BOARD_SEC() { return boardSec(); }, crewCount, rxAlpha, makeFollowCam, boardOf, crewPose: crewPoseB, crewCamAt, crewCamW, updCrew, placeCamera, band, PADCAM, padCam: LD, padLoadTarget, padLoadPts,
  get crew() { return { tb: +BC.tb.toFixed(3), w: +BC.w.toFixed(4), ph: BC.ph, bc: S.bc || null, vis: !!(BD.root && BD.root.visible), cur: BD.cur }; } }));
hud(); upUI();
loadRig(); loadTruck(); loadMeteor(); loadOperator(); loadCrew(); loadMineTerrain(); loadFix1Terrains(); loadDrillV3h();
frame();

// ===== QA fast-forward hook + badge (dev/ with ?qa=1 only; see QA_ON). Nothing below exists on a normal load.
// PS_QA.skipToTouchdown(): moves the game clock (WARP, as live play) to each next ship deadline (board → launch → away → [Earth] → land → touchdown)
// and settles there through the normal settleTo/cgComplete path, so the drop-off pays exactly once (live rules: full value, pop + Eve). S.rt follows
// the clock, so no catch-up / away rules run. Returns { ok, from, st, paid, skippedSec } or { ok: false, reason }.
function qaSkipToTouchdown() {
  if (DEVHALT || PSD.paused || HOLD !== null) return { ok: false, reason: 'paused' };
  if (!RT.ready || !S.cg || !FB.kOut) return { ok: false, reason: 'not_ready' };
  let t = nowMs(); settleTo(t, null); S.rt = t;
  const from = S.cg.sh.st, m0 = S.money, w0 = WARP;
  if (from === 'pad') return { ok: false, reason: 'no_trip', st: from };
  for (let i = 0; i < 8 && S.cg.sh.st !== 'pad'; i++) {
    const s = S.cg.sh, due = s.st === 'stack' ? s.t0 + mzStackSec() * 1000 : s.st === 'board' ? s.t0 + boardSec(s) * 1000 : s.st === 'deboard' ? s.t0 + (s.dsec != null ? s.dsec : deboardSec(s)) * 1000 : s.st === 'launch' ? s.t0 + shipDur(CG.launchSec, s) * 1000 : s.st === 'land' ? s.t0 + shipDur(CG.landSec, s) * 1000
      : s.st === 'away' ? s.t0 + shipDur(CG.awaySec, s) * (payEarth() && s.cargo > 0 ? 500 : 1000) : t;
    if (due > t) WARP += due - t + 1;
    t = nowMs(); settleTo(t, null); S.rt = t;
  }
  save();
  return { ok: S.cg.sh.st === 'pad', from, st: S.cg.sh.st, paid: S.money - m0, skippedSec: Math.round((WARP - w0) / 1000) };
}
if (QA_ON) {
  window.PS_QA = Object.freeze({ scale: SPD, skipToTouchdown: qaSkipToTouchdown, warp: (ms) => { WARP += (+ms || 0); } });
  if (SPD !== 1) { const b = document.createElement('div'); b.id = 'qaBadge'; b.textContent = 'QA x' + +SPD.toFixed(2); b.setAttribute('aria-hidden', 'true');
    b.style.cssText = 'position:fixed;left:110px;top:calc(env(safe-area-inset-top,0px) + 6px);z-index:6;pointer-events:none;font:700 10px/1 ui-monospace,monospace;color:#ffd84d;background:#000a;padding:4px 6px;border-radius:6px';
    document.body.appendChild(b); }
}

// ===== DEV build: a new tester code gets its own save at once (key planetstack-dev-<code>)
if (!hadRt) save();

// ===== DEV: hooks for Code Assistant (bug form, worker.js). CA's code replaces window.PS_DEV.openBugReport / window.PS_DEV.lock; the game always
// looks them up at call time. PS_DEV = { WORKER_URL, code, build, settingsEl, lock: { acquire(code), heartbeat(), release() }, openBugReport(), canvas, renderNow }.
PSD.canvas = renderer.domElement;
PSD.renderNow = () => renderer.render(scene, camera);
const devToastEl = $('devToast'); let devToastT = 0;
PSD.toast = (t, ms = 2200) => { devToastEl.textContent = t; devToastEl.classList.add('on'); clearTimeout(devToastT); devToastT = setTimeout(() => devToastEl.classList.remove('on'), ms); };
PSD.openBugReport = function () { console.log('[dev] openBugReport stub: bug form coming soon (code ' + PSD.code + ', ' + PSD.build + ')'); PSD.toast('Bug reports are coming soon.'); };
window.openBugReport = (...a) => window.PS_DEV.openBugReport(...a);
$('devBugBtn').addEventListener('click', (e) => { e.stopPropagation(); setPop.classList.remove('on'); setBtn.setAttribute('aria-expanded', false); window.PS_DEV.openBugReport(); });
// lock heartbeat: every 30 s while held. A failed beat keeps the game running and retries quietly; after HB_FAIL_MS of continuous failure the game
// pauses (game clock frozen, state kept) under the reconnect screen, which closes and resumes by itself on the next good beat. not_held → re-acquire.
const HB_MS = (MOCK && +QD.get('hb') > 0 ? +QD.get('hb') : 30) * 1000, HB_FAIL_MS = (MOCK && +QD.get('hbfail') > 0 ? +QD.get('hbfail') : 300) * 1000;
const HB = PSD.hb = { t: 0, failSince: 0, ok: 0, fail: 0, busy: false, stopped: false, last: '', at: Date.now(), okAt: Date.now(), ttl: 90 };
const reconEl = $('recon'), reconBtn = $('reconBtn');
PSD.paused = false;
function devPause(on) {
  if (on === PSD.paused) return; PSD.paused = on;
  if (on) { if (HOLD === null) HOLD = rawMs(); save(); reconEl.hidden = false; reconEl.classList.add('on'); }
  else { if (HOLD !== null) { WARP += HOLD - rawMs(); HOLD = null; } reconEl.classList.remove('on'); reconEl.hidden = true; }
}
async function devBeat() {
  if (HB.busy || HB.stopped) return; HB.busy = true; clearTimeout(HB.t); reconBtn.disabled = true;
  const back = HB.back; HB.back = false;   // first beat after coming back on screen (devBack)
  let r; try { const L = window.PS_DEV.lock; const gone = Date.now() - HB.okAt >= HB.ttl * 1000 - 2000;   // past the TTL (thawed / long sleep): acquire directly, no 404 beat
    r = gone ? (back ? await devAcquireBack() : await L.acquire(PSD.code)) : await L.heartbeat(); if (!r.ok && r.reason === 'not_held') r = back ? await devAcquireBack() : await L.acquire(PSD.code); } catch (e) { r = { ok: false, reason: 'unreachable' }; }
  if (back && r.ok) HB.confirm = 2;
  HB.busy = false; reconBtn.disabled = false; HB.last = r.ok ? 'ok' : r.reason; HB.at = Date.now(); if (r.ok) { HB.okAt = HB.at; HB.ttl = +r.ttl || 90; } if (HB.stopped) return;
  if (!r.ok && r.reason === 'in_use') { HB.inUse = (HB.inUse || 0) + 1; devHalt(DEVMSG.in_use, 'in_use'); return; }   // QA run 1 BUG-1: another device holds the code now (beat 409, or not_held → acquire 409): stop at once; only a network failure counts as unreachable
  if (r.ok) { HB.ok++; HB.failSince = 0; devPause(false); }
  else { HB.fail++; if (!HB.failSince) HB.failSince = Date.now(); if (Date.now() - HB.failSince >= HB_FAIL_MS) devPause(true); }
  HB.t = setTimeout(devBeat, PSD.paused ? Math.min(HB_MS, 10000) : r.ok && HB.confirm > 0 ? (HB.confirm--, HB_CONFIRM_MS) : HB_MS);
}
reconBtn.addEventListener('click', (e) => { e.stopPropagation(); devBeat(); });
for (const ev of ['pointerdown', 'click', 'touchstart']) reconEl.addEventListener(ev, (e) => e.stopPropagation());
HB.t = setTimeout(devBeat, HB_MS);
// back on screen (phone unlocked / tab shown / page thawed): check in at once instead of waiting for the 30 s timer (at most one extra check per 3 s)
// lock fix 10/31: hidden = release the Worker lock too. iOS Safari often never fires pagehide when a tab is closed from the switcher or the app is
// swiped away / killed while in the background, but it does fire visibilitychange 'hidden' first, so the code is freed at once instead of after the
// 90 s TTL. The tab lock (this browser only) is kept. While away the heartbeat is stopped (a background timer would re-acquire); back on screen the
// lock is taken again at once (acquire, no 3 s throttle); in_use there means another device took the code meanwhile -> the normal stop screen.
// lock return fix 10/31 (QA ui2_PT1 bug 3): coming back re-acquires our own released code at once, and a stop caused by another device is no longer final.
// - Return acquire (devAcquireBack): an in_use answer is retried twice (0.6 s apart) before it counts, so only a device that still holds the code stops us.
// - Our hidden/pagehide release goes out as a sendBeacon that may reach the Worker AFTER the return acquire (iOS sends queued beacons on resume) and
//   free our fresh lock. So after a return acquire two confirm beats run 2.5 s apart (HB.confirm): not_held -> acquire again at once.
// - in_use stop (devHalt) is no longer final: when the player comes back to this page (visibilitychange visible, resume, bfcache pageshow, window
//   focus, or a tap on the stop screen) it tries the code once more; if the other device has let go it takes the tab lock and the code back, closes
//   the stop screen and restarts the loop (devUnhalt). No timer poll: a forgotten tab left on the stop screen must not grab the code while the real
//   player only switched apps for a moment (the hidden release frees it). Saves were blocked while stopped, so the game carries on from where it
//   stopped, like a return from the background. RELOAD still works as before.
const DEV_RELEASE_ON_HIDDEN = true, HB_CONFIRM_MS = 2500;
async function devAcquireBack(tries = 3) { let r;
  for (let k = 0; k < tries; k++) { if (k) await new Promise(res => setTimeout(res, 600));
    try { r = await window.PS_DEV.lock.acquire(PSD.code); } catch (e) { r = { ok: false, reason: 'unreachable' }; } if (r.ok || r.reason !== 'in_use') return r; }
  return r; }
function devRetakeStart() { if (!HB.retake) HB.retake = { since: Date.now(), n: 0, busy: false }; }
async function devRetake() { const R = HB.retake; if (!R || R.busy || document.hidden || !DEVHALT || window.__ps3d.halted !== 'in_use') return;
  R.busy = true; R.n++;
  try { if (!(await tabClaim(PSD.code))) return;   // the code is open in another tab of this browser now: stay stopped (that tab has it)
    let r; try { r = await window.PS_DEV.lock.acquire(PSD.code); } catch (e) { r = { ok: false, reason: 'unreachable' }; }
    if (r.ok && HB.retake === R && DEVHALT && !document.hidden) devUnhalt(r); else tabRelease();
  } finally { R.busy = false; } }
function devUnhalt(r) { HB.retake = null;
  DEVHALT = false; window.__ps3d.halted = ''; window.__ps3d.retaken = (window.__ps3d.retaken || 0) + 1;
  const el = document.getElementById('devStop'); el.classList.remove('on'); el.hidden = true; window.__ps3d.stopMsg = ''; window.__ps3d.stopReload = false;
  HB.stopped = false; HB.away = false; HB.back = false; HB.okAt = HB.at = Date.now(); HB.ttl = +r.ttl || 90; HB.failSince = 0; HB.confirm = 2;
  clearTimeout(HB.t); HB.t = setTimeout(devBeat, HB_CONFIRM_MS);
  try { if (MUS.ctx && S.set.music !== false && !document.hidden) MUS.ctx.resume(); } catch (e) {}
  try { clock.getDelta(); } catch (e) {} requestAnimationFrame(frame); }
const devAway = () => { if (!DEV_RELEASE_ON_HIDDEN || HB.stopped || DEVHALT) return; HB.away = true; HB.stopped = true; clearTimeout(HB.t);
  try { window.PS_DEV.lock.release(); } catch (e) {} };
const devBack = () => { if (!HB.away || document.hidden || DEVHALT) return false; HB.away = false; HB.stopped = false; HB.okAt = 0; HB.at = 0; HB.back = true;   // okAt 0 -> devBeat acquires directly
  if (HB.busy) HB.t = setTimeout(devBeat, 1000); else devBeat(); return true; };   // a beat still in flight from before: check again right after it
const devBeatNow = () => { if (DEVHALT) { devRetake(); return; } if (devBack() || document.hidden || HB.stopped || HB.busy || Date.now() - (HB.at || 0) < 3000) return; devBeat(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) devAway(); else devBeatNow(); });
document.addEventListener('resume', devBeatNow); addEventListener('pageshow', (e) => { if (!e.persisted) devBeatNow(); });
addEventListener('focus', () => { if (DEVHALT) devRetake(); }); document.getElementById('devStop').addEventListener('pointerdown', () => { if (DEVHALT) devRetake(); });   // stop screen: a tap tries the code again
addEventListener('pagehide', () => { HB.away = false; HB.stopped = true; clearTimeout(HB.t); try { window.PS_DEV.lock.release(); } catch (e) {} });   // pagehide owns the bfcache return (pageshow below)
addEventListener('pageshow', async (e) => { if (!e.persisted) return; if (DEVHALT) { devRetake(); return; }   // stopped by another device: try to take the code back
  if (!HB.stopped) return; HB.stopped = false;   // back from the bfcache: take the tab lock, then the Worker lock again
  if (!(await tabClaim(PSD.code))) return tabLost();
  const r = await devAcquireBack(); if (!r.ok && r.reason === 'in_use') return devHalt(DEVMSG.in_use, 'in_use');
  if (r.ok) { HB.okAt = Date.now(); HB.ttl = +r.ttl || 90; HB.confirm = 2; } if (!r.ok && !HB.failSince) HB.failSince = Date.now(); HB.t = setTimeout(devBeat, r.ok ? HB_CONFIRM_MS : 2000); });
if (MOCK) PSD.__mockHeal = () => { MOCKW.healed = true; };   // smoke only: the mock Worker answers beats again
renderSettings();
