// gc/transporter: door60 Lv30 hall 25bec08a + real HB30 crane + staging/sections (Lv30 + ?hallstack=1).
import { chromium } from 'playwright-core';
import fs from 'fs';

const NEW = +(process.env.NEW || 8975);
const OLD = +(process.env.OLD || 8976);
const STILLS = process.env.STILLS || '/workspace/transporter/stills';
const OUT = process.env.OUT || '/workspace/transporter/reg';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const recs = [];
function rec(name, pass, ev) {
  recs.push({ name, pass: !!pass, ev });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} — ${JSON.stringify(ev).slice(0, 1100)}`);
}

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--mute-audio', '--ignore-gpu-blocklist'],
});

async function boot(port, extra = '', vp = { width: 390, height: 844 }, dpr = 2) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: dpr, isMobile: vp.width < 800, hasTouch: true });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message || e).slice(0, 300)));
  await page.addInitScript(() => { try { localStorage.clear(); } catch (e) {} });
  await page.goto(`http://127.0.0.1:${port}/dev/?mock=1&qa=1&ts=1${extra}&v=hs_${port}_${Date.now()}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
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
  await sleep(800);
  return { page, ctx, errs };
}

function hallRoot(p) {
  return (typeof p.hall === 'function' ? p.hall() : p.hall) || (p.shipyardV3 && p.shipyardV3.hall);
}

async function sceneFlags(page) {
  return page.evaluate(() => {
    const p = window.__ps3d;
    const hallRoot = (typeof p.hall === 'function' ? p.hall() : p.hall) || (p.shipyardV3 && p.shipyardV3.hall);
    const names = [];
    p.scene.traverse((o) => { if (o.name === 'Staging_R3_Root' || o.name === 'Booster_Sections_HR3' || o.name === 'BS3_Fixed') names.push([o.name, !!o.visible]); });
    const door = hallRoot && (hallRoot.getObjectByName('HB30_DoorSide') || hallRoot.getObjectByName('HB20_DoorSide') || hallRoot.getObjectByName('HB01_DoorSide'));
    const aabbY = (obj) => {
      if (!obj) return null;
      let minY = Infinity, maxY = -Infinity;
      const Vec = obj.position.constructor;
      obj.updateWorldMatrix(true, true);
      obj.traverse((m) => {
        if (!m.isMesh || !m.geometry) return;
        const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
        const b = g.boundingBox;
        const pts = [[b.min.x,b.min.y,b.min.z],[b.min.x,b.min.y,b.max.z],[b.min.x,b.max.y,b.min.z],[b.min.x,b.max.y,b.max.z],[b.max.x,b.min.y,b.min.z],[b.max.x,b.min.y,b.max.z],[b.max.x,b.max.y,b.min.z],[b.max.x,b.max.y,b.max.z]];
        for (const pt of pts) {
          const v = new Vec(pt[0], pt[1], pt[2]).applyMatrix4(m.matrixWorld);
          if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
        }
      });
      return isFinite(minY) ? [+minY.toFixed(3), +maxY.toFixed(3)] : null;
    };
    const morph = (node, key) => {
      let v = null;
      node && node.traverse((m) => {
        const d = m.morphTargetDictionary, inf = m.morphTargetInfluences;
        if (v == null && d && inf && key in d) v = inf[d[key]];
      });
      return v;
    };
    // Lintel underside near the west door (hall-local x ≈ −38, y > 50).
    let lintel = null;
    const stat = hallRoot && hallRoot.getObjectByName('HB30_Static');
    if (stat) {
      let lo = Infinity;
      const Vec = stat.position.constructor;
      stat.updateWorldMatrix(true, true);
      stat.traverse((m) => {
        if (!m.isMesh || !m.geometry) return;
        const pos = m.geometry.getAttribute('position'); if (!pos) return;
        const v = new Vec();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          const lx = v.x - 800; // hall is at world x 800
          if (lx > -42 && lx < -34 && v.z > -20 && v.z < 20 && v.y > 50 && v.y < 70 && v.y < lo) lo = v.y;
        }
      });
      if (isFinite(lo)) lintel = +lo.toFixed(3);
    }
    const countHall = () => {
      if (!hallRoot) return null;
      let draws = 0, tris = 0;
      hallRoot.traverse((o) => {
        let vis = true; for (let n = o; n; n = n.parent) if (n.visible === false) { vis = false; break; }
        if (!vis || !o.isMesh || !o.geometry) return;
        const g = o.geometry;
        const n = g.index ? g.index.count / 3 : (g.getAttribute('position')?.count || 0) / 3;
        tris += n * (o.isInstancedMesh ? o.count : 1);
        draws += Array.isArray(o.material) ? o.material.length : 1;
      });
      return { draws, tris: Math.round(tris) };
    };
    const crane = {
      girder: !!(hallRoot && hallRoot.getObjectByName('HB30_CraneGirder')),
      trolley: !!(hallRoot && hallRoot.getObjectByName('HB30_Trolley')),
      hoist: !!(hallRoot && hallRoot.getObjectByName('HB30_Hoist')),
      hook: !!(hallRoot && hallRoot.getObjectByName('HB30_Hook')),
    };
    const st = p.SU && p.SU.T && p.SU.T.root;
    return {
      names, hallUrl: p.shipyardV3 && p.shipyardV3.hallUrl,
      doorName: door && door.name, doorY: aabbY(door), doorSide: morph(door, 'SideOpen'),
      lintel,
      hallDraws: countHall(),
      crane,
      hs: p.HS ? p.HS.info() : null,
      stPos: st ? st.position.toArray().map((v) => +v.toFixed(3)) : null,
      armPose: p.SU && p.SU.T && p.SU.T.armPose,
      collar: p.BST && p.BST.info && p.BST.info().collar,
    };
  });
}

async function snap(page, file, look) {
  const r = await page.evaluate((look) => {
    const p = window.__ps3d, cam = p.camera || p.cam;
    if (!cam) return null;
    cam.aspect = look.aspect || (1280 / 800);
    cam.updateProjectionMatrix();
    cam.position.set(look.cam[0], look.cam[1], look.cam[2]);
    cam.lookAt(look.target[0], look.target[1], look.target[2]);
    cam.updateMatrixWorld(true);
    if (p.renderer.setSize) p.renderer.setSize(look.w || 1280, look.h || 800, false);
    p.renderer.render(p.scene, cam);
    return p.renderer.domElement.toDataURL('image/jpeg', 0.88);
  }, look);
  if (!r) return { file, ok: false };
  fs.mkdirSync(STILLS, { recursive: true });
  fs.writeFileSync(file, Buffer.from(r.replace(/^data:image\/jpeg;base64,/, ''), 'base64'));
  return { file, ok: true, bytes: fs.statSync(file).size };
}

// ---------- Lv1–19 / Lv20 / Lv30 normal (no hallstack) vs baseline ----------
const A = await boot(NEW, '');
const a = await sceneFlags(A.page);
rec('boot no flag: no page errors', A.errs.length === 0, A.errs);
rec('boot no flag (Lv1-19 hall): staging not loaded, hall is lv19',
  !a.names.length && /fd5332aa/.test(a.hallUrl || '') && !(a.hs && a.hs.shown),
  { hallUrl: a.hallUrl, names: a.names, draws: a.hallDraws });
const aErrs = A.errs;
await A.ctx.close();

const Aold = await boot(OLD, '');
const ao = await sceneFlags(Aold.page);
rec('Lv1-19 hall URL matches main (fd5332aa)',
  /fd5332aa/.test(a.hallUrl || '') && a.hallUrl === ao.hallUrl,
  { new: a.hallUrl, old: ao.hallUrl, drawsNew: a.hallDraws, drawsOld: ao.hallDraws });
await Aold.ctx.close();

const B = await boot(NEW, '&baylv=20');
const b = await sceneFlags(B.page);
const Bold = await boot(OLD, '&baylv=20');
const bo = await sceneFlags(Bold.page);
rec('baylv=20 no flag: no staging, hall is lv20 and matches main (b3e5d7a3)',
  !b.names.length && /b3e5d7a3/.test(b.hallUrl || '') && b.hallUrl === bo.hallUrl
  && b.hallDraws && bo.hallDraws && b.hallDraws.draws === bo.hallDraws.draws && b.hallDraws.tris === bo.hallDraws.tris
  && !b.crane.girder,
  { hallUrl: b.hallUrl, old: bo.hallUrl, drawsNew: b.hallDraws, drawsOld: bo.hallDraws, crane: b.crane });
await B.ctx.close();
await Bold.ctx.close();

const C = await boot(NEW, '&baylv=30');
await C.page.waitForFunction(() => /25bec08a|da8cad5d/.test((window.__ps3d?.shipyardV3 && window.__ps3d.shipyardV3.hallUrl) || ''), null, { timeout: 60000 }).catch(() => {});
await sleep(400);
const c = await sceneFlags(C.page);
const Cold = await boot(OLD, '&baylv=30');
const co = await sceneFlags(Cold.page);
rec('Lv30 normal play: hall is 25bec08a (not da8cad5d), 22 draws; no staging; no page errors',
  C.errs.length === 0 && /25bec08a/.test(c.hallUrl || '') && !c.names.length && !(c.hs && c.hs.shown)
  && c.hallDraws && c.hallDraws.draws === 22 && c.crane.girder && c.crane.trolley && c.crane.hoist && c.crane.hook,
  { hallUrl: c.hallUrl, draws: c.hallDraws, crane: c.crane, errs: C.errs, doorSide: c.doorSide, doorY: c.doorY });
rec('Lv30 normal play: west door starts closed (syZeroMorphs), SideOpen key present; baseline main was da8cad5d / 18 draws',
  (c.doorSide === 0 || c.doorSide === 0.0) && c.doorName === 'HB30_DoorSide'
  && /da8cad5d/.test(co.hallUrl || '') && co.hallDraws && co.hallDraws.draws === 18,
  { newDoor: c.doorSide, newDoorY: c.doorY, newDraws: c.hallDraws, oldUrl: co.hallUrl, oldDraws: co.hallDraws, oldDoor: co.doorSide, oldDoorY: co.doorY });

const doorAnim = await C.page.evaluate(() => {
  const p = window.__ps3d;
  const hall = (typeof p.hall === 'function' ? p.hall() : p.hall) || (p.shipyardV3 && p.shipyardV3.hall);
  const play = (name, snap) => {
    const a = p.shipyardV3 && p.shipyardV3.clips && p.shipyardV3.clips[name];
    if (a) { const sib = name.endsWith('_Open') ? name.replace('_Open', '_Close') : name.replace('_Close', '_Open');
      const other = p.shipyardV3.clips[sib]; if (other) { other.stop(); other.enabled = false; }
      a.reset(); a.enabled = true; a.paused = !!snap; a.play();
      if (snap) { a.time = a.getClip().duration; a.paused = true; if (p.shipyardV3.mx) p.shipyardV3.mx.update(0); }
      return true;
    }
    // morph fallback
    const door = hall && hall.getObjectByName('HB30_DoorSide');
    door && door.traverse((m) => { const d = m.morphTargetDictionary, inf = m.morphTargetInfluences; if (d && inf && 'SideOpen' in d) inf[d.SideOpen] = name.endsWith('_Open') ? 1 : 0; });
    return !!door;
  };
  const before = (() => { const door = hall.getObjectByName('HB30_DoorSide'); let v = null; door.traverse((m) => { const d = m.morphTargetDictionary, inf = m.morphTargetInfluences; if (v == null && d && 'SideOpen' in d) v = inf[d.SideOpen]; }); return v; })();
  play('DoorSide_Open', true);
  const open = (() => { const door = hall.getObjectByName('HB30_DoorSide'); let v = null; door.traverse((m) => { const d = m.morphTargetDictionary, inf = m.morphTargetInfluences; if (v == null && d && 'SideOpen' in d) v = inf[d.SideOpen]; }); return v; })();
  play('DoorSide_Close', true);
  const closed = (() => { const door = hall.getObjectByName('HB30_DoorSide'); let v = null; door.traverse((m) => { const d = m.morphTargetDictionary, inf = m.morphTargetInfluences; if (v == null && d && 'SideOpen' in d) v = inf[d.SideOpen]; }); return v; })();
  return { before, open, closed, hasOpen: !!(p.shipyardV3 && p.shipyardV3.clips && p.shipyardV3.clips.DoorSide_Open), hasClose: !!(p.shipyardV3 && p.shipyardV3.clips && p.shipyardV3.clips.DoorSide_Close) };
});
rec('Lv30 normal play: DoorSide_Open / _Close clips still drive the SideOpen key',
  doorAnim.hasOpen && doorAnim.hasClose && doorAnim.open === 1 && doorAnim.closed === 0,
  doorAnim);

const stillLv30 = await snap(C.page, `${STILLS}/hall_lv30_normal.jpg`, { cam: [680, 80, 160], target: [800, 25, 10] });
rec('still hall_lv30_normal.jpg', stillLv30.ok && stillLv30.bytes > 2000, stillLv30);
await C.ctx.close();

const stillLv20 = await (async () => {
  const P = await boot(NEW, '&baylv=20', { width: 1280, height: 800 }, 1);
  const s = await snap(P.page, `${STILLS}/hall_lv20.jpg`, { cam: [680, 80, 160], target: [800, 25, 10] });
  await P.ctx.close();
  return s;
})();
rec('still hall_lv20.jpg', stillLv20.ok && stillLv20.bytes > 2000, stillLv20);
await Cold.ctx.close();

// hallstack=1 at lv20 still unloaded
const D = await boot(NEW, '&hallstack=1&baylv=20');
const d = await sceneFlags(D.page);
rec('hallstack=1 at lv20: staging stays unloaded (Lv30-only)', !d.names.length && /b3e5d7a3/.test(d.hallUrl || '') && !(d.hs && d.hs.shown), { hallUrl: d.hallUrl, wanted: d.hs && d.hs.wanted });
await D.ctx.close();

// ---------- hallstack=1 + baylv=30 ----------
const E = await boot(NEW, '&hallstack=1&baylv=30', { width: 1280, height: 800 }, 1);
await E.page.waitForFunction(() => !!(window.__ps3d?.HS?.T?.ready || window.__ps3d?.HS?.T?.failed), null, { timeout: 180000 });
await E.page.waitForFunction(() => window.__ps3d?.HS?.hallCraneKind === 'hb30' || (window.__ps3d?.HS?.info && window.__ps3d.HS.info().hallCraneKind === 'hb30'), null, { timeout: 60000 }).catch(() => {});
await sleep(500);
const e = await sceneFlags(E.page);
const hs = e.hs || {};
rec('hallstack=1 at lv30: no page errors; staging 5ef88724 + sections e4cad380; hall 25bec08a',
  E.errs.length === 0 && hs.ready && /5ef88724/.test(hs.url || '') && hs.md5 === '5ef887249b8e15f87e207728eddaaddb'
  && /e4cad380/.test(hs.sectionsUrl || '') && /25bec08a/.test(e.hallUrl || ''),
  { url: hs.url, md5: hs.md5, hallUrl: e.hallUrl, errs: E.errs, hallDraws: e.hallDraws });
rec('placement offset +640 x, lane z -8, ST hall floor y 0.25 (not 0.30)',
  hs.offset && hs.offset.x === 640 && hs.laneZ === -8 && hs.stY === 0.25 && hs.buildX === 800,
  { offset: hs.offset, laneZ: hs.laneZ, stY: hs.stY, buildX: hs.buildX });
rec('staging idle 39 / 8,152; hall 22 draws with real crane nodes',
  hs.staging && hs.staging.draws === 39 && hs.staging.tris === 8152 && e.hallDraws && e.hallDraws.draws === 22
  && e.crane.girder && hs.hallCraneKind === 'hb30',
  { staging: hs.staging, hall: e.hallDraws, kind: hs.hallCraneKind, nodes: hs.nodes, crane: e.crane });

const kin = await E.page.evaluate(() => {
  const HS = window.__ps3d.HS, C = HS.consts, crane = HS.hallCrane;
  const ranges = crane.ranges || {};
  const rest = crane.get();
  const restX = rest.trolleyX;
  // First move must clamp 37.65 → 37.05
  crane.set({ trolleyX: restX }); // triggers ensureInRange even if we set the rest value (clamped)
  const afterClamp = crane.get();
  crane.set({ girderZ: -8, trolleyX: -C.TROLLEY_GIRDER_X, hookY: -0.05 });
  const high = crane.get();
  crane.set({ hookY: -9 });
  const mid9 = crane.get();
  crane.set({ hookY: C.HOOK_CRADLE_Y });
  const deck = crane.get();
  crane.set({ hookY: 0 }); // must still clamp to the raised end, not into the trolley
  const tooHigh = crane.get();
  const scaleAt = (g) => Math.abs(g.hoistSy - (-g.hookY / 9)) < 1e-3;
  const scaleOk = scaleAt(high) && scaleAt(mid9) && scaleAt(deck) && scaleAt(tooHigh)
    && Math.abs(mid9.hoistSy - 1) < 1e-3
    && Math.abs(deck.hookY - C.HOOK_CRADLE_Y) < 1e-3
    && Math.abs(deck.hoistSy - (-C.HOOK_CRADLE_Y / 9)) < 1e-3
    && Math.abs(tooHigh.hookY + 0.05) < 1e-3;
  const extras = {
    girder: ranges.girder && { min: ranges.girder.min, max: ranges.girder.max },
    trolley: ranges.trolley && { min: ranges.trolley.min, max: ranges.trolley.max, rest: ranges.trolley.rest },
    hook: ranges.hook && { min: ranges.hook.min, max: ranges.hook.max },
    hoist: ranges.hoist && { min: ranges.hoist.min, max: ranges.hoist.max },
  };
  crane.reset();
  const back = crane.get();
  return { rest, afterClamp, high, mid9, deck, tooHigh, scaleOk, extras, back, kind: crane.kind, hookCradle: C.HOOK_CRADLE_Y };
});
rec('crane ranges come from extras; trolley clamped to 37.05 before moving; hook scale.y = -hookY/9 past the 9 m rest; reset restores rest 37.65',
  kin.kind === 'hb30'
  && kin.extras.girder && kin.extras.girder.min === -30.8 && kin.extras.girder.max === 18.5
  && kin.extras.trolley && kin.extras.trolley.min === -37.05 && kin.extras.trolley.max === 37.05
  && kin.extras.hook && kin.extras.hook.min === -9 && kin.extras.hook.max === -0.05
  && Math.abs(kin.afterClamp.trolleyX - 37.05) < 1e-3
  && kin.scaleOk
  && Math.abs(kin.high.hookY + 0.05) < 1e-3 && Math.abs(kin.mid9.hookY + 9) < 1e-3
  && Math.abs(kin.deck.hookY - kin.hookCradle) < 1e-3 && Math.abs(kin.deck.hoistSy - (-kin.hookCradle / 9)) < 1e-3
  && Math.abs(kin.tooHigh.hookY + 0.05) < 1e-3
  && Math.abs(kin.back.trolleyX - 37.65) < 1e-3,
  kin);

// sequence + hall setpieces
const seq0 = await E.page.evaluate(() => { window.__ps3d.HS.play(); return window.__ps3d.HS.info(); });
rec('sequence play() starts the driver', !!seq0.driving, { driving: seq0.driving, kind: seq0.hallCraneKind });

const phases = [
  { phase: 'st_enter', u: 1, file: 'hallstack_st_enter.jpg', cam: [680, 55, 130], target: [800, 18, -8], want: { arm: 'open', x: 800, y: 0.25, stacked: 0, door: 1, retract: 1, stackA: false } },
  { phase: 'cradle_lower', u: 1, file: 'hallstack_cradle_lower.jpg', cam: [780, 12, 24], target: [800, 7, -8], want: { arm: 'open', x: 800, y: 0.25, collar: 1, stacked: 0, hookCradle: true, retract: 1 } },
  { phase: 'stack', u: 1, file: 'hallstack_sections_stacked.jpg', cam: [700, 45, 110], target: [800, 22, -8], want: { stacked: 11, x: 800, hookMax: true } },
  { phase: 'collar_close', u: 1, file: 'hallstack_collar_closed.jpg', cam: [700, 35, 80], target: [800, 8, -8], want: { collar: 0, stacked: 11 } },
  { phase: 'arms_loaded', u: 1, file: 'hallstack_arms_loaded.jpg', cam: [700, 40, 100], target: [800, 16, -8], want: { arm: 'loaded', stacked: 11, y: 0.25 } },
  { phase: 'rollout', u: 0.6, file: 'hallstack_rollout_west.jpg', cam: [620, 40, 90], target: [760, 18, -8], want: { arm: 'loaded', door: 1, stackA: false } },
  { phase: 'rollout', u: 1, file: 'hallstack_door_open_596.jpg', cam: [640, 35, 40], target: [760, 30, -8], want: { door: 1, lintel: 59.6 } },
  { phase: 'takeover', u: 1, file: 'hallstack_takeover_stand.jpg', cam: [600, 60, 140], target: [726, 18, 8], want: { slew: 0 } },
];

let bayBAtEnter = null;
for (const step of phases) {
  const ev = await E.page.evaluate((step) => {
    const p = window.__ps3d, HS = p.HS;
    HS.goto(step.phase, step.u);
    p.renderer.render(p.scene, p.camera);
    const i = HS.info();
    const st = p.SU && p.SU.T && p.SU.T.root;
    const hall = (typeof p.hall === 'function' ? p.hall() : p.hall) || (p.shipyardV3 && p.shipyardV3.hall);
    // lintel
    let lintel = null;
    const stat = hall && hall.getObjectByName('HB30_Static');
    if (stat) {
      let lo = Infinity;
      const Vec = stat.position.constructor;
      stat.updateWorldMatrix(true, true);
      stat.traverse((m) => {
        if (!m.isMesh || !m.geometry) return;
        const pos = m.geometry.getAttribute('position'); if (!pos) return;
        const v = new Vec();
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld);
          const lx = v.x - 800;
          if (lx > -42 && lx < -34 && v.z > -20 && v.z < 20 && v.y > 50 && v.y < 70 && v.y < lo) lo = v.y;
        }
      });
      if (isFinite(lo)) lintel = +lo.toFixed(3);
    }
    const hook = hall && hall.getObjectByName('HB30_Hook');
    let hookBottom = null;
    if (hook) {
      hook.updateWorldMatrix(true, true);
      const THREE = p.THREE;
      const b = new THREE.Box3().setFromObject(hook);
      hookBottom = b.isEmpty() ? null : +b.min.y.toFixed(4);
    }
    const cradle = p.BST && p.BST.T && p.BST.T.cradle;
    let cradleTop = null;
    const THREE = p.THREE;
    if (cradle) {
      cradle.updateWorldMatrix(true, true);
      const cb = new THREE.Box3().setFromObject(cradle);
      if (!cb.isEmpty()) cradleTop = +cb.max.y.toFixed(4);
    }
    return {
      phase: i.phase, u: i.u, stacked: i.stacked, pose: i.pose, crane: i.hallCrane, hallPose: i.hallPose,
      hookBottom, hookCradleY: HS.consts.HOOK_CRADLE_Y, cradleTop, cradleLiftY: HS.consts.CRADLE_LIFT_Y,
      st: st ? st.position.toArray().map((v) => +v.toFixed(2)) : null,
      arm: p.SU && p.SU.T && p.SU.T.armPose,
      collar: p.BST && p.BST.T && p.BST.T.collar && +p.BST.T.collar.k.toFixed(3),
      lintel,
    };
  }, step);
  if (step.phase === 'st_enter' && ev.hallPose) bayBAtEnter = { decksB: ev.hallPose.decksB, weldersB: ev.hallPose.weldersB, stackB: ev.hallPose.stackB, frontB: ev.hallPose.frontB };
  const okArm = !step.want.arm || ev.arm === step.want.arm;
  const okX = step.want.x == null || (ev.st && Math.abs(ev.st[0] - step.want.x) < 0.6);
  const okY = step.want.y == null || (ev.st && Math.abs(ev.st[1] - step.want.y) < 0.02);
  const okZ = ev.st && Math.abs(ev.st[2] - (-8)) < 0.6;
  const okStack = step.want.stacked == null || ev.stacked === step.want.stacked;
  const okCollar = step.want.collar == null || Math.abs((ev.collar ?? -1) - step.want.collar) < 0.05;
  const okSlew = step.want.slew == null || (ev.pose && Math.abs(ev.pose.slewDeg - step.want.slew) < 1);
  const okDoor = step.want.door == null || (ev.hallPose && ev.hallPose.doorSide === step.want.door);
  const okRetr = step.want.retract == null || (ev.hallPose && ev.hallPose.decksA === step.want.retract && ev.hallPose.weldersA === step.want.retract);
  const okSA = step.want.stackA == null || (ev.hallPose && ev.hallPose.stackA === step.want.stackA);
  const okHookMin = !step.want.hookMin || (ev.crane && Math.abs(ev.crane.hookY + 9) < 0.02);
  const okHookCradle = !step.want.hookCradle || (ev.crane && ev.hookBottom != null && ev.cradleTop != null && Math.abs(ev.hookBottom - ev.cradleTop) < 0.05 && ev.hookBottom > ev.st[1] + 1 && Math.abs(ev.crane.hookY - ev.hookCradleY) < 0.05);
  const okHookMax = !step.want.hookMax || (ev.crane && Math.abs(ev.crane.hookY + 0.05) < 0.02);
  const okLintel = step.want.lintel == null || (ev.lintel != null && Math.abs(ev.lintel - step.want.lintel) < 0.05);
  rec(`phase ${step.phase}@${step.u}: pose / door / crane`,
    okArm && okX && okY && okZ && okStack && okCollar && okSlew && okDoor && okRetr && okSA && okHookMin && okHookCradle && okHookMax && okLintel,
    ev);
  const still = await snap(E.page, `${STILLS}/${step.file}`, { cam: step.cam, target: step.target });
  rec(`still ${step.file}`, still.ok && still.bytes > 2000, still);
}


// DecksA must already be at DecksRetract 1.0 before the hook leaves the raised point.
// Re-read live morphTargetInfluences after the hall mixer update + a render so a clip
// overwrite would be visible (setMorph alone can look fine in the same tick).
const preDrop = await E.page.evaluate(() => {
  const p = window.__ps3d, HS = p.HS;
  const afterMixer = () => {
    if (p.shipyardV3 && p.shipyardV3.mx) p.shipyardV3.mx.update(0);
    p.renderer.render(p.scene, p.camera);
    return { pose: HS.hallPose(), crane: HS.hallCrane.get(), morphs: HS.liveDeckMorphs(), drop: HS.hookDropPose() };
  };
  const atEnter = (() => { HS.goto('st_enter', 1); return afterMixer(); })();
  const atLower0 = (() => { HS.goto('cradle_lower', 0); return afterMixer(); })();
  return { atEnter, atLower0 };
});
const morphHeld = (row) => {
  const a = row && row.morphs && row.morphs.decksA;
  const w = row && row.morphs && row.morphs.weldersA;
  return Array.isArray(a) && a.length && a.every((m) => Math.abs(m.weight - 1) < 1e-3)
    && Array.isArray(w) && w.length && w.every((m) => Math.abs(m.weight - 1) < 1e-3)
    && a.every((m) => m.weight <= 1);
};
rec('DecksA/WeldersA at DecksRetract 1.0 before the hook starts down; hook still raised at cradle_lower@0',
  preDrop.atEnter.pose && preDrop.atEnter.pose.decksA === 1 && preDrop.atEnter.pose.weldersA === 1
  && preDrop.atLower0.pose && preDrop.atLower0.pose.decksA === 1 && preDrop.atLower0.pose.weldersA === 1
  && preDrop.atEnter.pose.decksA <= 1 && preDrop.atLower0.crane && Math.abs(preDrop.atLower0.crane.hookY + 0.05) < 0.02
  && morphHeld(preDrop.atEnter) && morphHeld(preDrop.atLower0),
  preDrop);

// Hook reaches the seated-cradle lift point and each section target during stack.
// Also records hall-local / world XZ of the hook vs the ST / cradle (drop must stay on the bay A lane).
const sectionHits = await E.page.evaluate(() => {
  const p = window.__ps3d, HS = p.HS, C = HS.consts, THREE = p.THREE;
  const hall = (typeof p.hall === 'function' ? p.hall() : p.hall) || (p.shipyardV3 && p.shipyardV3.hall);
  const hook = hall && hall.getObjectByName('HB30_Hook');
  const rows = [];
  const easeInv = (k) => {
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      const v = mid * mid * (3 - 2 * mid);
      if (v < k) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const dropOk = (d) => {
    if (!d || !d.hookBottom) return false;
    const hx = d.hookBottom.hallLocal[0], hz = d.hookBottom.hallLocal[2];
    const wx = d.hookBottom.world[0], wz = d.hookBottom.world[2];
    const laneX = C.LANE_X, laneZ = C.LANE_Z;
    if (Math.abs(hx - laneX) > 0.05 || Math.abs(hz - laneZ) > 0.05) return false;
    if (Math.abs(wx - 800) > 0.05 || Math.abs(wz - (-8)) > 0.05) return false;
    if (d.st) {
      if (Math.abs(d.st.world[0] - wx) > 0.08 || Math.abs(d.st.world[2] - wz) > 0.08) return false;
    }
    if (d.cradle) {
      if (Math.abs(d.cradle.world[0] - wx) > 0.08 || Math.abs(d.cradle.world[2] - wz) > 0.08) return false;
    }
    return true;
  };
  for (let n = 0; n <= 11; n++) {
    const u = n === 0 ? 1 : easeInv(n / 11);
    HS.goto(n === 0 ? 'cradle_lower' : 'stack', u);
    if (p.shipyardV3 && p.shipyardV3.mx) p.shipyardV3.mx.update(0);
    p.renderer.render(p.scene, p.camera);
    hook.updateWorldMatrix(true, true);
    const box = new THREE.Box3().setFromObject(hook);
    const wantY = C.hookYForStacked(n);
    const wantBottom = n >= 11 ? 58.75 : C.sectionTopY(n);
    const got = HS.hallCrane.get();
    const drop = HS.hookDropPose();
    const morphs = HS.liveDeckMorphs();
    rows.push({
      n, phase: HS.info().phase, stacked: HS.info().stacked,
      hookY: got.hookY, hoistSy: got.hoistSy, wantY,
      hookBottom: +box.min.y.toFixed(4), hookTop: +box.max.y.toFixed(4), wantBottom,
      scaleOk: Math.abs(got.hoistSy - (-got.hookY / 9)) < 1e-3,
      yOk: Math.abs(got.hookY - wantY) < 0.06,
      bottomOk: Math.abs(box.min.y - wantBottom) < 0.06,
      drop, dropOk: dropOk(drop),
      morphs,
      morphOk: morphs.decksA.every((m) => Math.abs(m.weight - 1) < 1e-3)
        && morphs.weldersA.every((m) => Math.abs(m.weight - 1) < 1e-3),
    });
  }
  return rows;
});
const allSecOk = sectionHits.every((r) => r.yOk && r.bottomOk && r.scaleOk);
const allDropOk = sectionHits.every((r) => r.dropOk);
const allMorphOk = sectionHits.every((r) => r.morphOk);
rec('hook stops at the cradle lift point (~5.65 m) and reaches each section target during stack',
  allSecOk && sectionHits.length === 12
  && Math.abs(sectionHits[0].hookBottom - 5.65) < 0.06
  && sectionHits[0].hookBottom > 5
  && Math.abs(sectionHits[11].hookY + 0.05) < 0.02,
  sectionHits);
rec('live DecksRetract stays at 1.0 on every DecksA/WeldersA mesh after mixer update + render (st_enter through stack targets)',
  morphHeld(preDrop.atEnter) && morphHeld(preDrop.atLower0) && allMorphOk && sectionHits.length === 12,
  { preDrop: { atEnter: preDrop.atEnter.morphs, atLower0: preDrop.atLower0.morphs }, stack: sectionHits.map((r) => ({ n: r.n, morphOk: r.morphOk, decksA: r.morphs && r.morphs.decksA })) });
rec('hook drop stays over the bay A lane and the ST / cradle (hall-local x 0, z −8; world x 800, z −8)',
  allDropOk && sectionHits.length === 12
  && sectionHits.every((r) => r.drop && r.drop.hookBottom
    && Math.abs(r.drop.hookBottom.hallLocal[0] - 0) < 0.05
    && Math.abs(r.drop.hookBottom.hallLocal[2] + 8) < 0.05
    && Math.abs(r.drop.hookBottom.world[0] - 800) < 0.05
    && Math.abs(r.drop.hookBottom.world[2] + 8) < 0.05),
  sectionHits.map((r) => ({ n: r.n, phase: r.phase, hook: r.drop && r.drop.hook, hookBottom: r.drop && r.drop.hookBottom, st: r.drop && r.drop.st, cradle: r.drop && r.drop.cradle, dropOk: r.dropOk })));

// Rope stills at mid drop (hook bottom ~32.2) and full drop on the cradle lift point (~5.65).
await E.page.evaluate(() => window.__ps3d.HS.goto('cradle_lower', 0.5));
const stillRopeMid = await snap(E.page, `${STILLS}/hallstack_rope_mid_drop.jpg`, { cam: [814, 36, 16], target: [800, 33, -8] });
const stillRopeMidHook = await snap(E.page, `${STILLS}/hallstack_rope_mid_drop_hook.jpg`, { cam: [808, 33.4, 9], target: [800, 32.8, -8] });
rec('still hallstack_rope_mid_drop.jpg', stillRopeMid.ok && stillRopeMid.bytes > 2000, stillRopeMid);
rec('still hallstack_rope_mid_drop_hook.jpg', stillRopeMidHook.ok && stillRopeMidHook.bytes > 2000, stillRopeMidHook);
// Art-like camera at the hook-pass height (~21.35 m): DecksA at retract 1.0, clear well around the hook.
const passU = await E.page.evaluate(() => {
  const HS = window.__ps3d.HS;
  let bestU = 0.64, bestD = 1e9;
  for (let u = 0; u <= 1; u += 0.005) {
    HS.goto('cradle_lower', u);
    const d = Math.abs(58.8 + HS.hallCrane.get().hookY - 21.35);
    if (d < bestD) { bestD = d; bestU = u; }
  }
  HS.goto('cradle_lower', bestU);
  return { u: bestU, bottom: 58.8 + HS.hallCrane.get().hookY, morphs: HS.liveDeckMorphs() };
});
const stillDecksPass = await snap(E.page, `${STILLS}/hallstack_decks_retracted_hook_pass.jpg`, { cam: [780, 24, 19.5], target: [800, 21, -8] });
rec('still hallstack_decks_retracted_hook_pass.jpg', stillDecksPass.ok && stillDecksPass.bytes > 2000, { ...stillDecksPass, passU });
await E.page.evaluate(() => window.__ps3d.HS.goto('cradle_lower', 1));
const stillRopeFull = await snap(E.page, `${STILLS}/hallstack_rope_full_drop.jpg`, { cam: [816, 20, 20], target: [800, 14, -8] });
const stillRopeFullHook = await snap(E.page, `${STILLS}/hallstack_rope_full_drop_hook.jpg`, { cam: [790, 9, 16], target: [800, 6.3, -8] });
rec('still hallstack_rope_full_drop.jpg', stillRopeFull.ok && stillRopeFull.bytes > 2000, stillRopeFull);
rec('still hallstack_rope_full_drop_hook.jpg', stillRopeFullHook.ok && stillRopeFullHook.bytes > 2000, stillRopeFullHook);

// Clip sweep: hook + rope vs ST, cradle, DecksA, WeldersA, sections.
// DecksA / WeldersA use morphed vertex proximity (0.30 m). A fat AABB around DecksA spans the
// empty well even at retract 1.0 (~15.5 m clear), so AABB overlap is recorded only as a note.
const sweep = await E.page.evaluate(() => {
  const p = window.__ps3d, HS = p.HS, THREE = p.THREE;
  const hall = (typeof p.hall === 'function' ? p.hall() : p.hall) || (p.shipyardV3 && p.shipyardV3.hall);
  const hook = hall.getObjectByName('HB30_Hook');
  const hoist = hall.getObjectByName('HB30_Hoist');
  const liftY = (HS.consts && HS.consts.CRADLE_LIFT_Y) || 5.65;
  const decksA = hall.getObjectByName('HB30_DecksA');
  const weldersA = hall.getObjectByName('HB30_WeldersA');
  const st = p.SU && p.SU.T && p.SU.T.root;
  const cradle = p.BST && p.BST.T && p.BST.T.cradle;
  const secRoot = st && st.getObjectByName('Booster_Sections_HR3');
  const CLEAR = 0.30;

  const worldVisible = (o) => { for (let n = o; n; n = n.parent) if (n.visible === false) return false; return true; };
  const boxOf = (obj) => {
    if (!obj || !worldVisible(obj)) return null;
    obj.updateWorldMatrix(true, true);
    const b = new THREE.Box3();
    let any = false;
    obj.traverse((m) => {
      if (!m.isMesh || !m.geometry || !worldVisible(m)) return;
      const bb = new THREE.Box3().setFromObject(m);
      if (!bb.isEmpty()) { b.union(bb); any = true; }
    });
    return any ? b : null;
  };
  const sampleVerts = (obj, step, useMorph) => {
    const out = [];
    if (!obj) return out;
    const inc = Math.max(1, step || 2);
    const v = new THREE.Vector3(), t = new THREE.Vector3();
    obj.updateWorldMatrix(true, true);
    obj.traverse((m) => {
      if (!m.isMesh || !m.geometry || !worldVisible(m)) return;
      const pos = m.geometry.getAttribute('position'); if (!pos) return;
      const morphs = useMorph && m.geometry.morphAttributes && m.geometry.morphAttributes.position;
      const inf = m.morphTargetInfluences || [];
      const rel = m.geometry.morphTargetsRelative;
      for (let i = 0; i < pos.count; i += inc) {
        v.fromBufferAttribute(pos, i);
        if (morphs && morphs.length) {
          if (rel !== false) {
            for (let k = 0; k < morphs.length; k++) {
              const w = inf[k] || 0; if (!w) continue;
              t.fromBufferAttribute(morphs[k], i);
              v.x += t.x * w; v.y += t.y * w; v.z += t.z * w;
            }
          }
        }
        v.applyMatrix4(m.matrixWorld);
        out.push(v.x, v.y, v.z);
      }
    });
    return out;
  };
  const vertsInBox = (verts, box, eps) => {
    if (!box || !verts.length) return { n: 0, minY: null, maxY: null, nSink: 0 };
    let n = 0, nSink = 0, minY = Infinity, maxY = -Infinity;
    const mn = box.min, mx = box.max, e = eps || 0.02;
    for (let i = 0; i < verts.length; i += 3) {
      const x = verts[i], y = verts[i + 1], z = verts[i + 2];
      if (x >= mn.x - e && x <= mx.x + e && y >= mn.y - e && y <= mx.y + e && z >= mn.z - e && z <= mx.z + e) {
        n++; if (y < minY) minY = y; if (y > maxY) maxY = y;
        if (y < liftY - e) nSink++;
      }
    }
    return { n, nSink, minY: n ? +minY.toFixed(3) : null, maxY: n ? +maxY.toFixed(3) : null };
  };
  const minDist = (src, dst) => {
    let best = Infinity, yAt = null;
    if (!src.length || !dst.length) return { d: null, nClose: 0, y: null };
    let nClose = 0, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < src.length; i += 3) {
      const x = src[i], y = src[i + 1], z = src[i + 2];
      for (let j = 0; j < dst.length; j += 3) {
        const d = Math.hypot(x - dst[j], y - dst[j + 1], z - dst[j + 2]);
        if (d < best) { best = d; yAt = y; }
        if (d < CLEAR) {
          nClose++;
          if (y < minY) minY = y; if (y > maxY) maxY = y;
        }
      }
    }
    return { d: +best.toFixed(4), nClose, y: nClose ? [+minY.toFixed(3), +maxY.toFixed(3)] : (yAt != null ? [+yAt.toFixed(3), +yAt.toFixed(3)] : null) };
  };

  const hits = [];
  const frames = [];
  const pushFrame = (phase, u) => {
    HS.goto(phase, u);
    if (p.shipyardV3 && p.shipyardV3.mx) p.shipyardV3.mx.update(0);
    hook.updateWorldMatrix(true, true);
    hoist.updateWorldMatrix(true, true);
    const hookV = sampleVerts(hook, 1, false);
    const ropeV = sampleVerts(hoist, 1, false);
    const crane = HS.hallCrane.get();
    const info = HS.info();
    const morphs = HS.liveDeckMorphs();
    const drop = HS.hookDropPose();
    const retractA = morphs.decksA.length ? Math.min(...morphs.decksA.map((m) => m.weight)) : (info.hallPose && info.hallPose.decksA);
    const targets = [];
    if (st) {
      const b = new THREE.Box3();
      let any = false;
      st.updateWorldMatrix(true, true);
      st.traverse((m) => {
        if (!m.isMesh || !m.geometry || !worldVisible(m)) return;
        let skip = false;
        for (let n = m; n && n !== st; n = n.parent) {
          if (n === secRoot || n === cradle) { skip = true; break; }
        }
        if (skip) return;
        const bb = new THREE.Box3().setFromObject(m);
        if (!bb.isEmpty()) { b.union(bb); any = true; }
      });
      if (any) targets.push({ name: 'ST', box: b, kind: 'aabb' });
    }
    if (cradle && worldVisible(cradle)) targets.push({ name: 'cradle', box: boxOf(cradle), kind: 'aabb' });
    if (decksA) targets.push({ name: 'DecksA', kind: 'morph', verts: sampleVerts(decksA, 1, true) });
    if (weldersA) targets.push({ name: 'WeldersA', kind: 'morph', verts: sampleVerts(weldersA, 1, true) });
    if (secRoot) {
      for (const name of (HS.consts.SEC_NAMES || [])) {
        const o = secRoot.getObjectByName(name);
        if (o && worldVisible(o) && o.visible) targets.push({ name, box: boxOf(o), kind: 'aabb' });
      }
    }
    const rowHits = [];
    for (const t of targets) {
      if (t.kind === 'morph') {
        const hHook = minDist(hookV, t.verts);
        const hRope = minDist(ropeV, t.verts);
        const dMin = Math.min(hHook.d == null ? Infinity : hHook.d, hRope.d == null ? Infinity : hRope.d);
        const close = (hHook.nClose || 0) + (hRope.nClose || 0);
        if (close) {
          const hit = { against: t.name, kind: 'morph', hookVerts: hHook.nClose, ropeVerts: hRope.nClose, hookSink: 0, ropeSink: 0, yHook: hHook.y, yRope: hRope.y, minDist: +dMin.toFixed(4) };
          rowHits.push(hit);
          hits.push({ phase, u: +u.toFixed(3), hookY: crane.hookY, stacked: info.stacked, retractA, ...hit });
        }
      } else {
        if (!t.box) continue;
        const hHook = vertsInBox(hookV, t.box, 0.02);
        const hRope = vertsInBox(ropeV, t.box, 0.02);
        if (hHook.n || hRope.n) {
          const hit = { against: t.name, kind: 'aabb', hookVerts: hHook.n, ropeVerts: hRope.n, hookSink: hHook.nSink, ropeSink: hRope.nSink, yHook: [hHook.minY, hHook.maxY], yRope: [hRope.minY, hRope.maxY] };
          rowHits.push(hit);
          hits.push({ phase, u: +u.toFixed(3), hookY: crane.hookY, stacked: info.stacked, retractA, ...hit });
        }
      }
    }
    const dropOk = !!(drop && drop.hookBottom
      && Math.abs(drop.hookBottom.hallLocal[0] - 0) < 0.05
      && Math.abs(drop.hookBottom.hallLocal[2] + 8) < 0.05
      && Math.abs(drop.hookBottom.world[0] - 800) < 0.05
      && Math.abs(drop.hookBottom.world[2] + 8) < 0.05);
    frames.push({
      phase, u: +u.toFixed(3), hookY: crane.hookY, hoistSy: crane.hoistSy, stacked: info.stacked,
      retractA, morphOk: morphs.decksA.every((m) => Math.abs(m.weight - 1) < 1e-3),
      dropOk, hookHall: drop && drop.hookBottom && drop.hookBottom.hallLocal, hookWorld: drop && drop.hookBottom && drop.hookBottom.world,
      nHits: rowHits.length,
    });
  };

  for (let i = 0; i <= 20; i++) pushFrame('cradle_lower', i / 20);
  for (let i = 0; i <= 22; i++) pushFrame('stack', i / 22);
  const by = {};
  for (const h of hits) {
    const k = h.against;
    if (!by[k]) by[k] = { against: k, frames: 0, first: null, last: null, hookY: [Infinity, -Infinity], y: [Infinity, -Infinity], minDist: Infinity };
    by[k].frames++;
    const fr = `${h.phase}@${h.u}`;
    if (!by[k].first) by[k].first = fr;
    by[k].last = fr;
    by[k].hookY[0] = Math.min(by[k].hookY[0], h.hookY);
    by[k].hookY[1] = Math.max(by[k].hookY[1], h.hookY);
    if (h.minDist != null) by[k].minDist = Math.min(by[k].minDist, h.minDist);
    for (const pair of [h.yHook, h.yRope]) {
      if (pair && pair[0] != null) { by[k].y[0] = Math.min(by[k].y[0], pair[0]); by[k].y[1] = Math.max(by[k].y[1], pair[1]); }
    }
  }
  const summary = Object.values(by).map((g) => ({
    against: g.against, frames: g.frames, first: g.first, last: g.last,
    hookY: g.hookY.map((v) => +v.toFixed(3)),
    y: g.y.map((v) => (v === Infinity || v === -Infinity ? null : +v.toFixed(3))),
    minDist: g.minDist === Infinity ? null : +g.minDist.toFixed(4),
  }));
  const stHits = (summary.find((g) => g.against === 'ST') || null);
  const cradleHits = (summary.find((g) => g.against === 'cradle') || null);
  const decksHits = (summary.find((g) => g.against === 'DecksA') || null);
  const weldersHits = (summary.find((g) => g.against === 'WeldersA') || null);
  const sinkHits = hits.filter((h) => (h.hookSink || h.ropeSink) && (h.against === 'ST' || h.against === 'cradle'));
  const morphHeldAll = frames.every((f) => f.morphOk && Math.abs((f.retractA || 0) - 1) < 1e-3);
  const dropHeldAll = frames.every((f) => f.dropOk);
  return {
    nFrames: frames.length, nHits: hits.length, summary, hits: hits.slice(0, 40),
    stHits, cradleHits, decksHits, weldersHits, sinkHits, liftY,
    morphHeldAll, dropHeldAll, clear: CLEAR,
    retractMin: Math.min(...frames.map((f) => f.retractA)),
  };
});
const noSink = sweep && Array.isArray(sweep.sinkHits) && sweep.sinkHits.length === 0;
rec('clip sweep: hook/rope do not sink into the ST or the cradle (flush sit on the lift point is ok)',
  sweep && sweep.nFrames >= 40 && noSink,
  { nFrames: sweep.nFrames, nHits: sweep.nHits, noSink, liftY: sweep.liftY, stHits: sweep.stHits, cradleHits: sweep.cradleHits, sinkHits: sweep.sinkHits, summary: sweep.summary });
rec('clip sweep: hook/rope vs morphed DecksA/WeldersA at live DecksRetract 1.0 (0.30 m; section-center AABB passes are fine)',
  sweep && sweep.nFrames >= 40 && !sweep.decksHits && !sweep.weldersHits && sweep.morphHeldAll,
  { decksHits: sweep.decksHits, weldersHits: sweep.weldersHits, morphHeldAll: sweep.morphHeldAll, retractMin: sweep.retractMin, dropHeldAll: sweep.dropHeldAll, clear: sweep.clear });



const bayBEnd = await E.page.evaluate(() => window.__ps3d.HS.info().hallPose);
rec('Bay B left unchanged (BuildStackB visible, DecksB/WeldersB/FrontB morphs not driven by hall-stack)',
  bayBAtEnter && bayBEnd && bayBEnd.stackB === true
  && bayBAtEnter.decksB === bayBEnd.decksB && bayBAtEnter.weldersB === bayBEnd.weldersB && bayBAtEnter.frontB === bayBEnd.frontB,
  { enter: bayBAtEnter, end: bayBEnd });

// crane + stack still
await E.page.evaluate(() => window.__ps3d.HS.goto('stack', 1));
const stillCrane = await snap(E.page, `${STILLS}/hallstack_crane_over_stack.jpg`, { cam: [760, 50, 60], target: [800, 40, -8] });
rec('still hallstack_crane_over_stack.jpg', stillCrane.ok && stillCrane.bytes > 2000, stillCrane);

const seated = await E.page.evaluate(() => {
  window.__ps3d.HS.goto('arms_loaded', 1);
  const st = window.__ps3d.SU.T.root;
  return st.position.toArray().map((v) => +v.toFixed(3));
});
rec('ST seated on the hall floor at y 0.25', Math.abs(seated[1] - 0.25) < 1e-3 && Math.abs(seated[0] - 800) < 0.2, { st: seated });
const stillSeat = await snap(E.page, `${STILLS}/hallstack_st_seated.jpg`, { cam: [740, 20, 40], target: [800, 6, -8] });
rec('still hallstack_st_seated.jpg', stillSeat.ok && stillSeat.bytes > 2000, stillSeat);

const idleStill = await snap(E.page, `${STILLS}/hallstack_staging_idle.jpg`, { cam: [520, 80, 160], target: [726, 20, 8] });
// stop first for idle staging? current pose is arms_loaded. Take staging wide after stop so ST returns... stop doesn't move ST back. Snap anyway after goto idle.
await E.page.evaluate(() => window.__ps3d.HS.stop());
const idle2 = await snap(E.page, `${STILLS}/hallstack_staging_idle.jpg`, { cam: [520, 80, 160], target: [726, 20, 8] });
rec('still hallstack_staging_idle.jpg', idle2.ok && idle2.bytes > 2000, idle2);

const afterStop = await sceneFlags(E.page);
rec('after stop(): west door closed again; BuildStackA visible; crane at authored rest; Bay B still untouched',
  afterStop.hs && afterStop.hs.hallPose && afterStop.hs.hallPose.doorSide === 0 && afterStop.hs.hallPose.stackA === true
  && afterStop.hs.hallCrane && Math.abs(afterStop.hs.hallCrane.trolleyX - 37.65) < 1e-3
  && afterStop.hs.hallPose.stackB === true,
  { pose: afterStop.hs && afterStop.hs.hallPose, crane: afterStop.hs && afterStop.hs.hallCrane, lintel: afterStop.lintel });

await E.ctx.close();
await browser.close();

const pass = recs.filter((r) => r.pass).length;
const result = { ok: pass === recs.length, pass, total: recs.length, checks: recs };
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/hallstack_checks.json`, JSON.stringify(result, null, 2));
console.log(`RESULT ${pass}/${recs.length}`);
process.exit(result.ok ? 0 : 1);
