// Close-ups of the pad boarding walk going around the HE-3 racks.
//   node qa/crewnav-shot.mjs
// Writes stills and a short mp4 under /opt/cursor/artifacts/.
import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = '/opt/cursor/artifacts';
const FR = '/tmp/crewnav-frames';
const PORT = 8773;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg' };

function serve() {
  const server = createServer((req, res) => {
    try {
      const url = new URL(req.url, 'http://127.0.0.1');
      let p = decodeURIComponent(url.pathname);
      if (p.endsWith('/')) p += 'index.html';
      const file = normalize(join(ROOT, p));
      if (!file.startsWith(normalize(ROOT))) { res.writeHead(403); res.end(); return; }
      res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(readFileSync(file));
    } catch (e) { res.writeHead(404); res.end(); }
  });
  return new Promise(r => server.listen(PORT, '127.0.0.1', () => r(server)));
}

async function boot(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1' });
  page.setDefaultTimeout(180000);
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) {} });
  await page.goto(`http://127.0.0.1:${PORT}/dev/index.html?mock=1&qa=1&fresh=1`, { waitUntil: 'domcontentloaded' });
  await page.fill('#gateCode', '00010');
  await page.click('#gateGo');
  await page.waitForSelector('#nameIn', { state: 'visible' });
  await page.fill('#nameIn', 'Nav QA');
  await page.click('#nameGo');
  await page.waitForFunction(() => {
    const p = window.__ps3d;
    return p && p.coverGone && p.wk && p.wk.ready && p.cg3 && p.cg3.baySlots && p.access1720 && p.cg3.boxParts && p.cg3.boxParts.some(b => b.L);
  });
  await page.evaluate(() => {
    for (const el of document.body.children) if (el.id !== 'c') el.style.display = 'none';
    window.__ps3d.goSite(window.__ps3d.PADI);
  });
  await page.waitForFunction(() => Math.abs(window.__ps3d.camX - window.__ps3d.PX) < 3);
  await page.evaluate(() => {
    const ps = window.__ps3d, c = ps.S.cg;
    c.bay = 12; c.dk = 20; c.ref = Array.from({ length: 8 }, () => 1e15); c.sh.st = 'pad'; c.sh.req = 0;
    ps.poseNow();
  });
  return page;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  mkdirSync(FR, { recursive: true });
  const server = await serve();
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  const page = await boot(browser);
  const trace = await page.evaluate(() => {
    const ps = window.__ps3d, v = new ps.THREE.Vector3();
    ps.walkCollect();
    const bay = (ps.walkBoxes().find(b => b.k === 'bay')) || { x0: 628, x1: 636, z0: 1, z1: 7 };
    const now = ps.nowMs();
    ps.S.wk = { go: 0, down: 0, cx: 0, cz: 0, hs: 0 }; ps.S.cg.sh.st = 'pad'; ps.wkUpd(now);
    const samples = [];
    for (let tb = 0; tb <= 28; tb += 0.2) {
      ps.S.cg.sh.st = 'board'; ps.S.cg.sh.fly = 4; ps.S.cg.sh.req = 0; ps.S.cg.sh.t0 = ps.nowMs() - tb * 1000;
      ps.updCrew();
      const wk = ps.wk.people;
      for (const key of ['miner', 'driver', 'mech', 'cm']) {
        const p = wk[key]; if (!p) continue;
        const o = p.handler ? (p.root || p.obj) : (p.obj && (p.obj.getObjectByName((p.pfx || 'C1') + '_Root') || p.obj));
        if (!o) continue;
        let vis = true; for (let n = o; n; n = n.parent) if (n.visible === false) vis = false;
        if (!vis) continue;
        o.updateWorldMatrix(true, false); o.getWorldPosition(v);
        if (v.y > 2.6) continue;
        const dx = Math.max(bay.x0 - v.x, 0, v.x - bay.x1), dz = Math.max(bay.z0 - v.z, 0, v.z - bay.z1);
        const c = dx === 0 && dz === 0 ? -1 : Math.hypot(dx, dz);
        samples.push({ tb: +tb.toFixed(2), key, x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2), c: +c.toFixed(2) });
      }
    }
    return { bay, samples };
  });
  const bay = trace.bay;
  const beside = trace.samples.filter(s => s.key === 'mech' && s.x > bay.x1 + 0.4 && s.z < bay.z1 && s.z > bay.z0);
  if (beside.length < 3) throw new Error('mech did not walk the east side: ' + JSON.stringify(trace.samples.filter(s => s.key === 'mech').slice(0, 12)));
  const picks = [beside[0], beside[Math.floor(beside.length / 2)], beside[beside.length - 1]];
  console.log('BAY', JSON.stringify(trace.bay));
  console.log('PICKS', JSON.stringify(picks));
  await page.evaluate(() => {
    const ps = window.__ps3d, cam = ps.camera;
    cam.fov = 46; cam.updateProjectionMatrix();
    if (ps.renderer.__navLock) return;
    const render = ps.renderer.render.bind(ps.renderer);
    ps.renderer.render = function () {
      const lk = ps.renderer.__navLook;
      if (lk) { cam.position.set(lk.ex, lk.ey, lk.ez); cam.lookAt(lk.lx, lk.ly, lk.lz); cam.updateMatrixWorld(); }
      return render(ps.scene, cam);
    };
    ps.renderer.__navLock = true;
  });
  const names = ['crewnav_beside_racks', 'crewnav_rack_corner', 'crewnav_past_racks'];
  for (let i = 0; i < picks.length; i++) {
    const s = picks[i];
    const ndc = await page.evaluate((s) => {
      const ps = window.__ps3d;
      ps.S.cg.sh.st = 'board'; ps.S.cg.sh.fly = 4; ps.S.cg.sh.req = 0;
      ps.S.cg.sh.t0 = ps.nowMs() - s.tb * 1000;
      ps.updCrew();
      ps.renderer.__navLook = { ex: s.x + 0.5, ey: 3.6, ez: s.z + 7.4, lx: s.x, ly: 1.05, lz: s.z };
      const cam = ps.camera;
      cam.position.set(s.x + 0.5, 3.6, s.z + 7.4); cam.lookAt(s.x, 1.05, s.z); cam.updateMatrixWorld();
      const p = new ps.THREE.Vector3(s.x, 1.1, s.z).project(cam);
      return { x: +p.x.toFixed(2), y: +p.y.toFixed(2) };
    }, s);
    await page.waitForTimeout(120);
    const path = `${OUT}/${names[i]}.png`;
    await page.screenshot({ path });
    console.log('STILL', path, s.key, 'tb', s.tb, 'clear', s.c, 'ndc', JSON.stringify(ndc));
  }
  const t0 = Math.max(0, picks[0].tb - 1.2);
  const t1 = picks[2].tb + 1.6;
  let n = 0;
  for (let tb = t0; tb <= t1; tb += 0.2) {
    await page.evaluate((tb) => {
      const ps = window.__ps3d, v = new ps.THREE.Vector3();
      ps.S.cg.sh.st = 'board'; ps.S.cg.sh.fly = 4; ps.S.cg.sh.req = 0;
      ps.S.cg.sh.t0 = ps.nowMs() - tb * 1000;
      ps.updCrew();
      const bay = ps.walkBoxes().find(b => b.k === 'bay');
      let best = null, bd = 1e9;
      const wk = ps.wk.people;
      for (const key of ['miner', 'driver', 'mech', 'cm']) {
        const p = wk[key]; if (!p || !p.obj) continue;
        const o = p.handler ? (p.root || p.obj) : (p.obj.getObjectByName((p.pfx || 'C1') + '_Root') || p.obj);
        o.updateWorldMatrix(true, false); o.getWorldPosition(v);
        if (v.y > 2.6) continue;
        const dx = bay ? Math.max(bay.x0 - v.x, 0, v.x - bay.x1) : 0;
        const dz = bay ? Math.max(bay.z0 - v.z, 0, v.z - bay.z1) : 0;
        const c = Math.hypot(dx, dz);
        if (c < bd) { bd = c; best = { x: v.x, z: v.z }; }
      }
      if (!best) best = { x: (bay.x0 + bay.x1) / 2, z: bay.z1 + 2 };
      ps.renderer.__navLook = { ex: best.x + 0.5, ey: 3.6, ez: best.z + 7.4, lx: best.x, ly: 1.05, lz: best.z };
    }, tb);
    await page.screenshot({ path: FR + '/f' + String(n).padStart(3, '0') + '.png' });
    n++;
  }
  const mp4 = OUT + '/crewnav_around_racks.mp4';
  const ff = spawnSync('ffmpeg', ['-y', '-framerate', '8', '-i', FR + '/f%03d.png', '-an', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
  if (ff.status) throw new Error('ffmpeg ' + ff.status);
  console.log('MP4', mp4, 'frames', n);
  await browser.close();
  server.close();
}

main().catch(e => { console.error(e); process.exit(1); });
