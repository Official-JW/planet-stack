// Headless crew-nav check. Serves the repo, loads dev/ with ?mock=1&qa=1,
// code 00010, name "Nav QA", and samples every ground walk at bay 0 / 6 / 12.
//
//   node qa/crewnav-check.mjs
//
// Exit 0 when no body or walk polyline enters a rack or crate (0.15 m margin).
// Exit 1 on a hit. Exit 2 if the harness crashes.
//
// Walks: pre-hab pad / mine taxi (wkUpd), access1720 board and deboard (pad Lv1–9),
// the break-room handler loop, the crew-van pad / yard / habitat / mine walks,
// and — when the tower GLB is ready — pad Lv10 and Lv20 elevator walks.
// Shipyard / Habitat / Mine authored Crew_Path polylines are sampled too.
// The Lv30 hall crane and the ST-10B transporter are vehicles; they have no walker.

import { createServer } from 'node:http';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const PORT = +opt('--port', '8771');
const MARGIN = 0.15;
const DT = 1 / 20;

function serve() {
  const server = createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      let p = decodeURIComponent(url.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = normalize(join(ROOT, p));
      if (!file.startsWith(normalize(ROOT))) { res.writeHead(403); res.end(); return; }
      const buf = readFileSync(file);
      res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(buf);
    } catch (e) { res.writeHead(404); res.end(String(e.code || e.message)); }
  });
  return new Promise(r => server.listen(PORT, '127.0.0.1', () => r(server)));
}

const SWEEP = `(() => {
const MARGIN = ${MARGIN}, DT = ${DT};
const ps = window.__ps3d, THREE = ps.THREE, v = new THREE.Vector3();
const footOf = () => window.__foot || { x0: -1.2, x1: 1.2, y0: 0, y1: 1.5, z0: -0.66, z1: 0.66 };
function hull(slots, k) {
  const f = footOf(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9, n = 0;
  for (const s of slots || []) { if (!s) continue; n++;
    x0 = Math.min(x0, s.x + f.x0); x1 = Math.max(x1, s.x + f.x1);
    y0 = Math.min(y0, (s.y || 0) + f.y0); y1 = Math.max(y1, (s.y || 0) + f.y1);
    z0 = Math.min(z0, s.z + f.z0); z1 = Math.max(z1, s.z + f.z1); }
  return n ? [{ k, x0, x1, y0, y1, z0, z1 }] : [];
}
function columns(slots, k) {
  const cols = [];
  for (const s of slots || []) { if (!s) continue; let c = null; for (const o of cols) if (Math.abs(o.x - s.x) < 2) c = o;
    if (!c) cols.push(c = { x: s.x, s: [] }); c.s.push(s); }
  return cols.flatMap(c => hull(c.s, k));
}
function obstacles() {
  if (typeof ps.walkCollect === 'function') ps.walkCollect();
  const live = (ps.walkBoxes ? ps.walkBoxes() : []).filter(b => b.y0 < 2.6 && b.y1 > 0.15).map(b => ({ k: b.k || 'crate', x0: +b.x0, x1: +b.x1, y0: +b.y0, y1: +b.y1, z0: +b.z0, z1: +b.z1 }));
  const dock = ps.dockV4 && ps.dockV4.slots;
  const pal = ps.cg3 && ps.cg3.RC && ps.cg3.RC.slots;
  return [...hull(ps.cg3.baySlots, 'bay'), ...columns(dock, 'dock'), ...hull(pal, 'pallet'), ...live];
}
function clearance(x, z, boxes) {
  let best = 1e9, bk = '';
  for (const b of boxes) {
    const dx = Math.max(b.x0 - MARGIN - x, 0, x - (b.x1 + MARGIN));
    const dz = Math.max(b.z0 - MARGIN - z, 0, z - (b.z1 + MARGIN));
    let c; if (dx === 0 && dz === 0) c = -Math.min(x - (b.x0 - MARGIN), (b.x1 + MARGIN) - x, z - (b.z0 - MARGIN), (b.z1 + MARGIN) - z);
    else c = Math.hypot(dx, dz);
    if (c < best) { best = c; bk = b.k; }
  }
  return { c: best, k: bk };
}
function bodies() {
  const out = [];
  const add = (id, o) => {
    if (!o) return; let vis = true, ride = false;
    for (let p = o; p; p = p.parent) { if (p.visible === false) vis = false; if (/Bed|Truck|CrewVan_StandIn/.test(p.name || '')) ride = true; }
    o.updateWorldMatrix(true, false); o.getWorldPosition(v);
    out.push({ id, x: v.x, y: v.y, z: v.z, vis, ride });
  };
  const wk = (ps.wk && ps.wk.people) || {};
  const root = (o, n) => o && (o.getObjectByName(n) || o);
  add('miner', root(wk.miner && wk.miner.obj, 'C3_Root'));
  add('driver', root(wk.driver && wk.driver.obj, 'C4_Root'));
  add('mech', root(wk.mech && wk.mech.obj, 'C1_Root'));
  if (wk.cm) add('cm', wk.cm.root || wk.cm.obj);
  return out;
}
function vanBodies() {
  const out = [];
  if (!ps.scene) return out;
  for (let i = 0; i < 8; i++) {
    const o = ps.scene.getObjectByName('CrewVan_Rider_' + i);
    if (!o || !o.visible) continue;
    const b = o.getObjectByName('C2_Root') || o;
    let vis = true; for (let p = b; p; p = p.parent) if (p.visible === false) vis = false;
    b.updateWorldMatrix(true, false); b.getWorldPosition(v);
    out.push({ id: o.name, x: v.x, y: v.y, z: v.z, vis, ride: false });
  }
  return out;
}
function resetNav() {
  if (typeof ps.walkReset === 'function') ps.walkReset();
  const wk = (ps.wk && ps.wk.people) || {};
  for (const k in wk) { const p = wk[k]; if (p && p.obj && p.obj.userData) { p.obj.userData._nav = null; p.obj.userData._accStand = null; } }
}
function park() {
  const c = ps.S.cg; c.sh.st = 'pad'; c.sh.req = 0;
  ps.S.wk = { go: 0, down: 0, cx: 0, cz: 0, hs: 0 };
  resetNav();
  const wk = (ps.wk && ps.wk.people) || {};
  for (const k of ['miner', 'driver', 'mech']) {
    const p = wk[k]; if (!p || !p.obj || !ps.scene) continue;
    try { ps.scene.attach(p.obj); } catch (e) {}
  }
  ps.wkUpd(ps.nowMs());
}
const stat = () => ({ samples: 0, ground: 0, hits: 0, min: 1e9, minK: '', ex: [] });
function take(st, list, boxes) {
  for (const b of list) {
    if (!b.vis || b.ride) continue;
    st.samples++;
    if (b.y > 2.6) continue;
    st.ground++;
    const q = clearance(b.x, b.z, boxes);
    if (q.c < st.min) { st.min = q.c; st.minK = q.k + ':' + b.id; }
    if (q.c < 0) { st.hits++; if (st.ex.length < 6) st.ex.push({ id: b.id, x: +b.x.toFixed(2), y: +b.y.toFixed(2), z: +b.z.toFixed(2), k: q.k, pen: +(-q.c).toFixed(3) }); }
  }
}
function samplePoly(st, pts, boxes, id) {
  if (!pts || pts.length < 2) return;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 0.25));
    for (let k = 0; k <= n; k++) {
      const u = k / n, x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u;
      take(st, [{ id, x, y: 0, z, vis: true, ride: false }], boxes);
    }
  }
}
function sweepWalk(dir, boxes) {
  const st = stat(); const now = ps.nowMs();
  park();
  const back0 = dir === 'back' ? ps.wkDescSec() : 0;
  const dur = dir === 'back' ? ps.wkReturnSec() : Math.max(ps.wkGatherSec(), ps.wkPersonSec('mech'), ps.wkPersonSec('cm'));
  for (let tau = 0; tau <= dur + 1e-6; tau += DT) {
    if (dir === 'back') { ps.S.wk.go = now - 1; ps.S.wk.down = now - (back0 + tau) * 1000; }
    else { ps.S.wk.go = now - tau * 1000; ps.S.wk.down = 0; }
    ps.S.cg.sh.st = 'pad'; ps.S.cg.sh.req = 0;
    ps.wkUpd(now);
    take(st, bodies(), boxes);
  }
  park();
  st.dur = +dur.toFixed(2); st.min = st.min === 1e9 ? null : +st.min.toFixed(3); return st;
}
function sweepBoard(boxes, which) {
  const st = stat(); const now = ps.nowMs();
  park();
  ps.S.cg.sh.st = which === 'deboard' ? 'deboard' : 'board';
  ps.S.cg.sh.fly = 4; ps.S.cg.sh.req = 0;
  ps.S.cg.sh.t0 = now; ps.updCrew();
  const info = which === 'deboard' ? null : (ps.access1720 || ps.padMzBoard || ps.lv10tower);
  let end = 70;
  const launch = info && (info.launch || info.done);
  if (launch > 1 && launch < 180) end = launch + 0.5;
  st.kind = ps.padLvNow() >= 10 ? 'tower' : (ps.access1720 ? 'access1720' : 'legacy-clip');
  for (let tb = 0; tb <= end; tb += DT) {
    ps.S.cg.sh.st = which === 'deboard' ? 'deboard' : 'board';
    ps.S.cg.sh.t0 = now - tb * 1000;
    ps.updCrew();
    take(st, bodies(), boxes);
  }
  park();
  st.dur = +end.toFixed(2); st.min = st.min === 1e9 ? null : +st.min.toFixed(3); return st;
}
function sweepHandler(boxes) {
  const st = stat();
  park();
  if (typeof ps.brStep !== 'function') { st.skipped = 'brStep is not exported'; st.min = null; return st; }
  const spans = [[0.4, 19.81], [50.16, 69.57]];
  for (const [a, b] of spans) for (let t = a; t <= b; t += DT) { ps.brStep(t, DT); take(st, bodies().filter(x => x.id === 'cm'), boxes); }
  st.min = st.min === 1e9 ? null : +st.min.toFixed(3); return st;
}
function sweepPolys(boxes) {
  const st = stat();
  const cv = ps.crewVan;
  if (!cv) { st.skipped = 'no crew van'; st.min = null; return st; }
  const bt = ps.S.bt || (ps.S.bt = {});
  const prev = { hab: bt.hab, yard: bt.yard };
  bt.hab = 1; bt.yard = 1;
  if (ps.S.bay && typeof ps.S.bay === 'object') ps.S.bay.lv = 30;
  try { cv.landed(ps.nowMs(), ['miner', 'mech', 'eng']); cv.update(ps.nowMs()); } catch (e) { st.skipped = String(e && e.message || e); }
  const polys = (cv.walkPolys && cv.walkPolys()) || [];
  const Lo = cv.layout;
  if (Lo) {
    if (Lo.shipWalk) polys.push({ id: 'shipyard-crew-path', pts: Lo.shipWalk });
    if (Lo.habWalk) polys.push({ id: 'habitat-crew-path', pts: Lo.habWalk });
    if (Lo.mineWalk) polys.push({ id: 'mine-crew-path', pts: Lo.mineWalk });
  }
  for (const pl of polys) samplePoly(st, pl.pts, boxes, pl.id);
  const T = ps.nowMs();
  try { cv.landed(T, ['miner', 'mech', 'eng']); } catch (e) {}
  for (let u = 0; u <= 40; u += 0.2) {
    try { cv.update(T + u * 1000); } catch (e) { break; }
    take(st, vanBodies(), boxes);
  }
  bt.hab = prev.hab; bt.yard = prev.yard;
  st.polys = polys.length;
  st.bayLv = ps.S.bay && ps.S.bay.lv;
  st.min = st.min === 1e9 ? null : +st.min.toFixed(3);
  st.note = 'Lv30 hall crane and ST-10B transporter have no walker; shipyard Crew_Path and van walks are the crew paths';
  return st;
}
function runFill(bay, dk, pallet) {
  const c = ps.S.cg; c.bay = bay; c.dk = dk; c.sh.st = 'pad'; c.sh.req = 0;
  c.ref = Array.from({ length: pallet }, () => 1e15);
  if (typeof ps.poseNow === 'function') ps.poseNow();
  const boxes = obstacles();
  const paths = {
    'pad-and-pickup-out': sweepWalk('out', boxes),
    'return-to-mine': sweepWalk('back', boxes),
    'boarding': sweepBoard(boxes, 'board'),
    'deboard': sweepBoard(boxes, 'deboard'),
    'handler-pad-loop': sweepHandler(boxes),
    'van-and-authored-paths': sweepPolys(boxes)
  };
  let hits = 0, ground = 0;
  for (const k in paths) { hits += paths[k].hits || 0; ground += paths[k].ground || 0; }
  return { bay, dk, pallet, padLv: ps.padLvNow(), boxes: boxes.filter((b, i, a) => a.findIndex(o => o.k === b.k && o.x0 === b.x0 && o.z0 === b.z0) === i).map(b => ({ k: b.k, x0: +b.x0.toFixed(2), x1: +b.x1.toFixed(2), z0: +b.z0.toFixed(2), z1: +b.z1.toFixed(2) })), ground, hits, paths };
}
return { padLv: ps.padLvNow(), fills: [runFill(0, 0, 0), runFill(6, 10, 4), runFill(12, 20, 8)] };
})()`;

function summarize(label, report) {
  let hits = 0;
  console.log('\\n== ' + label + ' padLv=' + report.padLv + ' ==');
  for (const f of report.fills || []) {
    console.log(`FILL bay=${f.bay} dock=${f.dk} pallet=${f.pallet} ground=${f.ground} hits=${f.hits} boxes=${(f.boxes || []).length}`);
    for (const [name, st] of Object.entries(f.paths || {})) {
      console.log(`  ${name}: samples=${st.samples} ground=${st.ground} hits=${st.hits || 0} minClear=${st.min} ${st.minK || ''} dur=${st.dur || ''} kind=${st.kind || ''} polys=${st.polys || ''} ${st.skipped || ''} ${st.note || ''}`);
      for (const ex of st.ex || []) console.log('    HIT', JSON.stringify(ex));
    }
    hits += f.hits || 0;
  }
  if (report.err) console.log('ERR', report.err);
  return hits;
}

async function boot(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1' });
  page.setDefaultTimeout(600000);
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) {} });
  const url = `http://127.0.0.1:${PORT}/dev/index.html?mock=1&qa=1&fresh=1`;
  console.log('LOAD', url);
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.fill('#gateCode', '00010');
  await page.click('#gateGo');
  await page.waitForSelector('#nameIn', { state: 'visible', timeout: 20000 });
  await page.fill('#nameIn', 'Nav QA');
  await page.click('#nameGo');
  await page.waitForFunction(() => {
    const p = window.__ps3d;
    return p && p.coverGone && p.wk && p.wk.ready && p.cg3 && p.cg3.baySlots && p.BD && p.BD.root && p.cg3.boxParts && p.cg3.boxParts.some(b => b.L);
  }, null, { timeout: 180000 });
  await page.waitForFunction(() => window.__ps3d && window.__ps3d.access1720, null, { timeout: 120000 }).catch(() => console.log('access1720 not ready; legacy clip path will be sampled'));
  await page.evaluate(() => window.__ps3d.goSite(window.__ps3d.PADI));
  await page.waitForFunction(() => Math.abs(window.__ps3d.camX - window.__ps3d.PX) < 3);
  await page.waitForTimeout(800);
  return page;
}

async function main() {
  const server = await serve();
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  const page = await boot(browser);
  const foot = await page.evaluate(() => {
    const ps = window.__ps3d, THREE = ps.THREE;
    ps.S.cg.bay = 1; ps.S.cg.dk = 0; ps.S.cg.ref = []; ps.S.cg.sh.st = 'pad'; if (ps.poseNow) ps.poseNow();
    const s = ps.cg3.baySlots[0], v = new THREE.Vector3(), M = new THREE.Matrix4();
    let best = null, vol = -1;
    for (const part of ps.cg3.boxParts || []) { const im = part.im; if (!im || !im.count || !im.geometry) continue;
      if (!im.geometry.boundingBox) im.geometry.computeBoundingBox(); const lb = im.geometry.boundingBox;
      const size = (lb.max.x - lb.min.x) * (lb.max.y - lb.min.y) * (lb.max.z - lb.min.z); if (size <= vol) continue; vol = size;
      let pick = 0, pd = 1e9;
      for (let n = 0; n < im.count; n++) { im.getMatrixAt(n, M); v.set(0, 0, 0).applyMatrix4(M); const d = Math.hypot(v.x - s.x, v.z - s.z); if (d < pd) { pd = d; pick = n; } }
      im.getMatrixAt(pick, M);
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 2; k++) {
        v.set(i ? lb.max.x : lb.min.x, j ? lb.max.y : lb.min.y, k ? lb.max.z : lb.min.z).applyMatrix4(M);
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z);
      }
      best = { x0: +(x0 - s.x).toFixed(3), x1: +(x1 - s.x).toFixed(3), y0: +(y0 - (s.y || 0)).toFixed(3), y1: +(y1 - (s.y || 0)).toFixed(3), z0: +(z0 - s.z).toFixed(3), z1: +(z1 - s.z).toFixed(3), d: +pd.toFixed(3) };
    }
    return best;
  });
  console.log('FOOT', JSON.stringify(foot));
  if (foot) await page.evaluate(f => { window.__foot = f; }, foot);
  const reports = [];
  const t0 = Date.now();
  const pad1 = await page.evaluate(SWEEP);
  reports.push(pad1);
  let hits = summarize('pad Lv1', pad1);
  for (const lv of [10, 20]) {
    const ready = await page.evaluate(async (lv) => {
      const ps = window.__ps3d;
      try { ps.setPadLv(lv); } catch (e) { return { ok: false, err: String(e && e.message || e) }; }
      const t1 = performance.now();
      while (performance.now() - t1 < 90000) {
        const mz = ps.MZ && ps.MZ.T;
        if (mz && (mz.ready || mz.failed)) return { ok: !!mz.ready, failed: !!mz.failed, padLv: ps.padLvNow() };
        await new Promise(r => setTimeout(r, 250));
      }
      return { ok: false, err: 'tower load timeout', padLv: ps.padLvNow() };
    }, lv);
    console.log('PAD', lv, JSON.stringify(ready));
    if (!ready.ok) {
      reports.push({ padLv: lv, err: ready.err || 'tower not ready', fills: [] });
      hits += 1;
      continue;
    }
    const rep = await page.evaluate(SWEEP);
    reports.push(rep);
    hits += summarize('pad Lv' + lv, rep);
  }
  const outDir = join(ROOT, 'qa', 'crewnav-out');
  mkdirSync(outDir, { recursive: true });
  const payload = { hits, foot, margin: MARGIN, dt: DT, ms: Date.now() - t0, reports };
  writeFileSync(join(outDir, 'fixed.json'), JSON.stringify(payload, null, 1));
  console.log(`\\nTOTAL hits=${hits} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  await browser.close();
  server.close();
  process.exit(hits === 0 ? 0 : 1);
}

main().catch(e => { console.error('HARNESS', e); process.exit(2); });
