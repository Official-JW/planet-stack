// ST-10B arm-pose check (gc/transporter, door60 r3 71193d09).
// Shows exactly one Cradle_* node per pose; Wide is blocked in the lane.
// NEW port = the branch under test. Optional OLD port = origin/main, for ST draws/tris.
import { chromium } from 'playwright-core';
import fs from 'fs';

const NEW = +(process.env.NEW || 8971);
const OLD = process.env.OLD ? +process.env.OLD : 0;
const STILLS = process.env.STILLS || '/workspace/transporter/stills';
const OUT = process.env.OUT || '/workspace/transporter/reg';
const WANT_MD5 = '71193d09f5f949e743196153cd9158d5';
const POSES = ['open', 'loaded', 'swing50', 'wide'];
const NODE = { open: 'Cradle_Empty', loaded: 'Cradle_Loaded', swing50: 'Cradle_Swing50', wide: 'Cradle_Wide' };

fs.mkdirSync(STILLS, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rep = { ok: true, checks: [] };
function rec(name, pass, ev) {
  rep.checks.push({ name, pass: !!pass, ev });
  if (!pass) rep.ok = false;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} — ${JSON.stringify(ev)}`);
}

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--mute-audio', '--ignore-gpu-blocklist'],
});

async function boot(port, extra = '') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 300)));
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) {} });
  await page.goto(`http://127.0.0.1:${port}/dev/?mock=1&qa=1&ts=1${extra}&v=ap_${port}_${Date.now()}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForSelector('#gateCode', { timeout: 30000 });
  await page.fill('#gateCode', '00010'); await page.click('#gateGo');
  const nameEl = await page.waitForSelector('#nameIn', { state: 'visible', timeout: 8000 }).catch(() => null);
  if (nameEl) {
    await page.fill('#nameIn', 'VW');
    await page.click('#nameGo', { force: true, timeout: 5000 }).catch(() => {});
    await page.keyboard.press('Enter').catch(() => {});
  }
  await page.waitForFunction(() => window.__ps3d?.coverGone, null, { timeout: 180000 });
  await page.evaluate(() => { try { window.__ps3d.setMusic?.(false); window.__ps3d.ecHangUp?.(); } catch (e) {} });
  await page.waitForFunction(() => !!(window.__ps3d?.SU?.T?.ready || window.__ps3d?.SU?.T?.failed), null, { timeout: 180000 });
  await sleep(400);
  return { page, ctx, errs };
}

const snap = (page) => page.evaluate(() => {
  const p = window.__ps3d, SU = p.SU, T = SU.T, i = SU.info();
  const shown = [];
  T.root.traverse((o) => {
    if (!/^Cradle_/.test(o.name)) return;
    let vis = true;
    for (let n = o; n; n = n.parent) if (n.visible === false) vis = false;
    if (vis) shown.push(o.name);
  });
  const e = p.suEnv ? p.suEnv() : {};
  return {
    i, shown, armPose: T.armPose, x: T.root ? +T.root.position.x.toFixed(2) : null,
    padX: T.padX, bayX: T.bayX, inLane: typeof SU.inLane === 'function' ? SU.inLane() : i.inLane,
    env: { padX: e.padX, bayX: e.bayX, padZ: e.padZ, shipY0: e.shipY0 },
    failed: !!T.failed, ready: !!T.ready,
  };
});

const N = await boot(NEW);
rec('boot no page errors', N.errs.length === 0, N.errs);
const s0 = await snap(N.page);
rec('ST-10B GLB 71193d09 loaded (url+md5)', s0.i.md5 === WANT_MD5 && /71193d09/.test(s0.i.url) && s0.ready && !s0.failed, { url: s0.i.url, md5: s0.i.md5 });
const have = await N.page.evaluate(() => {
  const A = window.__ps3d.SU.T.arms || {};
  return Object.fromEntries(['open', 'loaded', 'swing50', 'wide'].map((k) => [k, !!(A[k] && A[k].name)]));
});
rec('all four Cradle_* pose nodes present', POSES.every((k) => have[k]), have);

// Park at the bay (not in the lane) and step through every pose.
const atBay = await N.page.evaluate((POSES) => {
  const p = window.__ps3d, SU = p.SU, e = p.suEnv();
  SU.T.padX = e.padX; SU.T.bayX = e.bayX;
  SU.place(e.bayX, (e.shipY0 != null ? e.shipY0 : 0) - 0.45, e.padZ);
  const rows = [];
  for (const pose of POSES) {
    const r = SU.stSetArmPose(pose);
    const i = SU.info();
    const shown = [];
    SU.T.root.traverse((o) => {
      if (!/^Cradle_/.test(o.name)) return;
      let vis = true;
      for (let n = o; n; n = n.parent) if (n.visible === false) vis = false;
      if (vis) shown.push(o.name);
    });
    rows.push({ pose, r, shown, armPose: SU.T.armPose, st: i.st, inLane: SU.inLane() });
  }
  return { padX: e.padX, bayX: e.bayX, rows };
}, POSES);
for (const row of atBay.rows) {
  rec(`pose ${row.pose} at bay: exactly one Cradle_* (${NODE[row.pose]}), not in lane, accepted`,
    row.r && row.r.ok && !row.r.blocked && !row.inLane && row.armPose === row.pose
      && row.shown.length === 1 && row.shown[0] === NODE[row.pose],
    row);
}

// setCradle wrapper stays Empty/Loaded
const wrap = await N.page.evaluate(() => {
  const SU = window.__ps3d.SU;
  const a = SU.setCradle(false);
  const open = { a, pose: SU.T.armPose, shown: SU.info().shown };
  const b = SU.setCradle(true);
  const loaded = { b, pose: SU.T.armPose, shown: SU.info().shown };
  SU.setCradle(false);
  return { open, loaded };
});
rec('setCradle(false/true) still maps to open/loaded',
  wrap.open.pose === 'open' && wrap.open.shown.join() === 'open'
    && wrap.loaded.pose === 'loaded' && wrap.loaded.shown.join() === 'loaded',
  wrap);

// Mid-lane: Wide must be refused / clamped
const lane = await N.page.evaluate(() => {
  const p = window.__ps3d, SU = p.SU, e = p.suEnv();
  const mid = (e.padX + e.bayX) / 2;
  const y = (e.shipY0 != null ? e.shipY0 : 0) - 0.45;
  SU.T.padX = e.padX; SU.T.bayX = e.bayX;
  SU.place(mid, y, e.padZ);
  SU.stSetArmPose('open');
  const fromOpen = SU.stSetArmPose('wide');
  const afterOpen = { pose: SU.T.armPose, shown: SU.info().shown, inLane: SU.inLane(), x: +SU.T.root.position.x.toFixed(2) };
  SU.stSetArmPose('loaded');
  const fromLoaded = SU.stSetArmPose('wide');
  const afterLoaded = { pose: SU.T.armPose, shown: SU.info().shown, inLane: SU.inLane() };
  SU.place(e.bayX, y, e.padZ);
  SU.stSetArmPose('open');
  return { mid, padX: e.padX, bayX: e.bayX, fromOpen, afterOpen, fromLoaded, afterLoaded };
});
rec('Wide is blocked in the lane (from open: stays open)',
  lane.afterOpen.inLane && lane.fromOpen.blocked && lane.fromOpen.ok === false
    && lane.afterOpen.pose === 'open' && lane.afterOpen.shown.join() === 'open'
    && !lane.afterOpen.shown.includes('wide'),
  lane);
rec('Wide is blocked in the lane (from loaded: stays loaded)',
  lane.fromLoaded.blocked && lane.afterLoaded.pose === 'loaded' && lane.afterLoaded.shown.join() === 'loaded',
  { fromLoaded: lane.fromLoaded, afterLoaded: lane.afterLoaded });

// Existing pad↔bay drive: mid to_bay is loaded (not wide); idle at bay is open
const trip = await N.page.evaluate(() => {
  const p = window.__ps3d, SU = p.SU;
  if (!p.tickShipUpgrade || !SU.T.ready) return { ok: false, why: 'no SU' };
  const now = p.nowMs();
  const workSec = (typeof p.shipUpgradeWorkSec === 'function' ? p.shipUpgradeWorkSec() : 60) || 60;
  p.S.upg = { t0: now, fromLv: p.shipLvNow?.() || 1, workSec, applied: 0 };
  const sch = p.suSchedule();
  const mid = sch.tToBay0 + sch.toBay * 0.5;
  p.tickShipUpgrade(now + mid * 1000);
  const driving = { ph: p.SU.T && p.SU.info(), pose: SU.T.armPose, shown: SU.info().shown, inLane: SU.inLane(), x: +SU.T.root.position.x.toFixed(2) };
  p.S.upg = { t0: 0 };
  p.tickShipUpgrade(now);
  const idle = { pose: SU.T.armPose, shown: SU.info().shown, inLane: SU.inLane(), x: +SU.T.root.position.x.toFixed(2) };
  return { ok: true, mid, driving, idle };
});
rec('pad↔bay mid-drive is loaded only (same as main Empty/Loaded toggle)',
  trip.ok && trip.driving.pose === 'loaded' && trip.driving.shown.join() === 'loaded' && trip.driving.inLane,
  trip.driving);
rec('idle at bay is open, not in the lane',
  trip.ok && trip.idle.pose === 'open' && trip.idle.shown.join() === 'open' && trip.idle.inLane === false,
  trip.idle);

// draws/tris vs main (open pose at bay)
let oldSt = null;
if (OLD) {
  const O = await boot(OLD);
  rec('baseline boot no page errors', O.errs.length === 0, O.errs);
  oldSt = await O.page.evaluate(() => {
    const p = window.__ps3d, SU = p.SU, e = p.suEnv();
    SU.place(e.bayX, (e.shipY0 != null ? e.shipY0 : 0) - 0.45, e.padZ);
    if (SU.setCradle) SU.setCradle(false);
    const i = SU.info();
    let draws = 0, tris = 0;
    const worldVis = (o) => { for (let n = o; n; n = n.parent) if (n.visible === false) return false; return true; };
    SU.T.root.traverse((o) => {
      if (!worldVis(o) || !o.isMesh || !o.geometry) return;
      const g = o.geometry;
      tris += g.index ? g.index.count / 3 : (g.getAttribute('position')?.count || 0) / 3;
      draws += Array.isArray(o.material) ? o.material.length : 1;
    });
    return { draws, tris: Math.round(tris), url: i.url, armPose: SU.T.armPose || null };
  });
  await O.ctx.close();
}
const newOpen = atBay.rows.find((r) => r.pose === 'open');
const newLoaded = atBay.rows.find((r) => r.pose === 'loaded');
if (oldSt) {
  rec('ST draws/tris at open match main (one pose visible)',
    newOpen && newOpen.st.draws === oldSt.draws && newOpen.st.tris === oldSt.tris,
    { newOpen: newOpen && newOpen.st, newLoaded: newLoaded && newLoaded.st, old: oldSt });
} else {
  rec('ST draws/tris recorded at open/loaded (no baseline port)',
    !!(newOpen && newOpen.st && newOpen.st.draws > 0),
    { newOpen: newOpen && newOpen.st, newLoaded: newLoaded && newLoaded.st });
}

// stills of the 4 poses, parked at the bay, QA camera on the ST
const caps = [];
const off = [-22, 12, 20, 4];
for (const pose of POSES) {
  const r = await N.page.evaluate(([pose, off]) => {
    const p = window.__ps3d, SU = p.SU, e = p.suEnv();
    SU.T.padX = e.padX; SU.T.bayX = e.bayX;
    SU.place(e.bayX, (e.shipY0 != null ? e.shipY0 : 0) - 0.45, e.padZ);
    const set = SU.stSetArmPose(pose);
    const root = SU.T.root, V = root.position.constructor, w = new V();
    root.getWorldPosition(w);
    const cam = p.camera || p.cam;
    cam.position.set(w.x + off[0], w.y + off[1], w.z + off[2]);
    cam.lookAt(w.x, w.y + off[3], w.z);
    cam.updateMatrixWorld(true);
    p.renderer.render(p.scene, p.camera);
    const src = p.renderer.domElement;
    const cv = document.createElement('canvas');
    cv.width = 390; cv.height = Math.round(390 * src.height / src.width);
    cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
    return { url: cv.toDataURL('image/jpeg', 0.82), w: [w.x, w.y, w.z].map((v) => +v.toFixed(2)), set, info: SU.info() };
  }, [pose, off]);
  const f = `${STILLS}/st10b_arm_${pose}.jpg`;
  fs.writeFileSync(f, Buffer.from(r.url.split(',')[1], 'base64'));
  caps.push({ file: f, pose, caption: `ST-10B arm pose ${pose} (node ${NODE[pose]}), parked at the bay, not in the lane.`, world: r.w, set: r.set, st: r.info.st, shown: r.info.shown });
  rec(`still ${pose} written`, !!r.url && r.set && r.set.ok, { file: f, shown: r.info.shown, st: r.info.st });
}
fs.writeFileSync(`${STILLS}/captions.json`, JSON.stringify(caps, null, 2));

fs.writeFileSync(`${OUT}/armpose_checks.json`, JSON.stringify({ ...rep, atBay, lane, trip, oldSt }, null, 2));
console.log(`RESULT ${rep.checks.filter((c) => c.pass).length}/${rep.checks.length}`);
await browser.close();
if (!rep.ok) process.exit(1);
