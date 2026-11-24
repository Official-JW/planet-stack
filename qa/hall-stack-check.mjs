// gc/transporter: door60 r3 staging + sections, Lv30 + ?hallstack=1 only. Hall crane is a stub.
import { chromium } from 'playwright-core';
import fs from 'fs';

const NEW = +(process.env.NEW || 8971);
const STILLS = process.env.STILLS || '/workspace/transporter/stills';
const OUT = process.env.OUT || '/workspace/transporter/reg';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const recs = [];
function rec(name, pass, ev) {
  recs.push({ name, pass: !!pass, ev });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name} — ${JSON.stringify(ev).slice(0, 900)}`);
}

const browser = await chromium.launch({
  channel: 'chrome', headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--mute-audio', '--ignore-gpu-blocklist'],
});


function aabbY(obj) {
  if (!obj) return null;
  let minY = Infinity, maxY = -Infinity;
  const Vec = obj.position.constructor;
  obj.updateWorldMatrix(true, true);
  obj.traverse((m) => {
    if (!m.isMesh || !m.geometry) return;
    const g = m.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox;
    const pts = [[b.min.x,b.min.y,b.min.z],[b.min.x,b.min.y,b.max.z],[b.min.x,b.max.y,b.min.z],[b.min.x,b.max.y,b.max.z],[b.max.x,b.min.y,b.min.z],[b.max.x,b.min.y,b.max.z],[b.max.x,b.max.y,b.min.z],[b.max.x,b.max.y,b.max.z]];
    for (const p of pts) {
      const v = new Vec(p[0], p[1], p[2]).applyMatrix4(m.matrixWorld);
      if (v.y < minY) minY = v.y;
      if (v.y > maxY) maxY = v.y;
    }
  });
  return isFinite(minY) ? [+minY.toFixed(3), +maxY.toFixed(3)] : null;
}
function findDoor(root) {
  if (!root) return null;
  return root.getObjectByName('HB01_DoorSide') || root.getObjectByName('HB30_DoorSide') || root.getObjectByName('HB20_DoorSide');
}

async function boot(port, extra = '') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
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

function snap(page, file, look) {
  return page.evaluate(async ({ file, look }) => {
    const p = window.__ps3d, cam = p.camera || p.cam;
    if (!cam) return null;
    const [lx, ly, lz] = look.target;
    cam.position.set(look.cam[0], look.cam[1], look.cam[2]);
    cam.lookAt(lx, ly, lz);
    cam.updateMatrixWorld(true);
    p.renderer.render(p.scene, cam);
    const url = p.renderer.domElement.toDataURL('image/jpeg', 0.85);
    return { url, look };
  }, { file, look }).then((r) => {
    if (!r || !r.url) return { file, ok: false };
    const b64 = r.url.replace(/^data:image\/jpeg;base64,/, '');
    fs.mkdirSync(STILLS, { recursive: true });
    fs.writeFileSync(file, Buffer.from(b64, 'base64'));
    return { file, ok: true, bytes: fs.statSync(file).size };
  });
}

const CAM = {
  staging: { cam: [700, 45, 80], target: [726, 15, 10] },
  hall: { cam: [740, 40, 70], target: [800, 20, -8] },
  door: { cam: [680, 30, 40], target: [760, 15, -8] },
  stack: { cam: [760, 35, 50], target: [800, 20, -8] },
  takeover: { cam: [680, 40, 70], target: [726, 15, 10] },
};

async function sceneFlags(page) {
  return page.evaluate(() => {
    const p = window.__ps3d;
    const HS = p.HS;
    const names = [];
    p.scene.traverse((o) => { if (o.name === 'Staging_R3_Root' || o.name === 'Booster_Sections_HR3' || o.name === 'BS3_Fixed') names.push([o.name, !!o.visible, o.parent && o.parent.name]); });
    const hallRoot = (typeof p.hall === 'function' ? p.hall() : p.hall) || (p.shipyardV3 && p.shipyardV3.hall);
    const door = hallRoot && (hallRoot.getObjectByName('HB01_DoorSide') || hallRoot.getObjectByName('HB30_DoorSide') || hallRoot.getObjectByName('HB20_DoorSide'));
    const aabbY = (obj) => {
      if (!obj) return null;
      let minY = Infinity, maxY = -Infinity;
      const Vec = obj.position.constructor;
      obj.updateWorldMatrix(true, true);
      obj.traverse((m) => {
        if (!m.isMesh || !m.geometry) return;
        const g = m.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const b = g.boundingBox;
        const pts = [[b.min.x,b.min.y,b.min.z],[b.min.x,b.min.y,b.max.z],[b.min.x,b.max.y,b.min.z],[b.min.x,b.max.y,b.max.z],[b.max.x,b.min.y,b.min.z],[b.max.x,b.min.y,b.max.z],[b.max.x,b.max.y,b.min.z],[b.max.x,b.max.y,b.max.z]];
        for (const pt of pts) {
          const v = new Vec(pt[0], pt[1], pt[2]).applyMatrix4(m.matrixWorld);
          if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
        }
      });
      return isFinite(minY) ? [+minY.toFixed(3), +maxY.toFixed(3)] : null;
    };
    let doorY = aabbY(door), doorMorph = null, doorName = door && door.name;
    if (door) {
      const mesh = door.isMesh ? door : (() => { let m = null; door.traverse((o) => { if (!m && o.isMesh) m = o; }); return m; })();
      if (mesh && mesh.morphTargetDictionary) doorMorph = { dict: mesh.morphTargetDictionary, inf: mesh.morphTargetInfluences && [...mesh.morphTargetInfluences] };
    }
    const hallUrl = p.shipyardV3 && p.shipyardV3.hallUrl;
    const st = p.SU && p.SU.T && p.SU.T.root;
    const stPos = st ? st.position.toArray().map((v) => +v.toFixed(3)) : null;
    return {
      names, hallUrl, doorName, doorY, doorMorph,
      bayLv: p.BAY && p.BAY.lvNow ? p.BAY.lvNow() : (p.HS && p.HS.T && p.HS.T.dep && p.HS.T.dep.bayLv),
      hs: HS ? HS.info() : null,
      stPos, armPose: p.SU && p.SU.T && p.SU.T.armPose,
      collar: p.BST && p.BST.info && p.BST.info().collar,
    };
  });
}

// 1) no flag, default level — must not load staging
const A = await boot(NEW, '');
const a = await sceneFlags(A.page);
rec('boot no flag: no page errors', A.errs.length === 0, A.errs);
rec('boot no flag: staging/sections not in the scene', !a.names.length && !(a.hs && a.hs.ready) && !(a.hs && a.hs.shown), { names: a.names, ready: a.hs && a.hs.ready, shown: a.hs && a.hs.shown });
await A.ctx.close();

// 2) baylv=20, no flag
const B = await boot(NEW, '&baylv=20');
const b = await sceneFlags(B.page);
rec('baylv=20 no flag: no staging, hall is lv20', !b.names.length && /b3e5d7a3/.test(b.hallUrl || '') && !(b.hs && b.hs.shown), { hallUrl: b.hallUrl, names: b.names, shown: b.hs && b.hs.shown });
await B.ctx.close();

// 3) baylv=30, no flag — hall lv30, no staging, record door height
const C = await boot(NEW, '&baylv=30');
const c = await sceneFlags(C.page);
rec('baylv=30 no flag: no staging, hall is lv30', !c.names.length && /da8cad5d/.test(c.hallUrl || '') && !(c.hs && c.hs.shown), { hallUrl: c.hallUrl, names: c.names, doorY: c.doorY, doorName: c.doorName });
const doorY30 = c.doorY;
await C.ctx.close();

// 4) hallstack=1 but baylv=20 — still no staging
const D = await boot(NEW, '&hallstack=1&baylv=20');
const d = await sceneFlags(D.page);
rec('hallstack=1 at lv20: staging stays unloaded (Lv30-only)', !d.names.length && /b3e5d7a3/.test(d.hallUrl || '') && !(d.hs && d.hs.shown), { hallUrl: d.hallUrl, names: d.names, wanted: d.hs && d.hs.wanted });
await D.ctx.close();

// 5) hallstack=1 + baylv=30 — load and inspect
const E = await boot(NEW, '&hallstack=1&baylv=30');
await E.page.waitForFunction(() => !!(window.__ps3d?.HS?.T?.ready || window.__ps3d?.HS?.T?.failed), null, { timeout: 180000 });
await sleep(400);
const e = await sceneFlags(E.page);
const hs = e.hs || {};
rec('hallstack=1 at lv30: no page errors', E.errs.length === 0, E.errs);
rec('hallstack=1 at lv30: staging 5ef88724 and sections e4cad380 loaded',
  hs.ready && !hs.failed && hs.shown && /5ef88724/.test(hs.url || '') && hs.md5 === '5ef887249b8e15f87e207728eddaaddb'
  && /e4cad380/.test(hs.sectionsUrl || '') && hs.sectionsMd5 === 'e4cad3808f0807e75abfb503f5e0fa5b',
  { url: hs.url, md5: hs.md5, sectionsUrl: hs.sectionsUrl, sectionsMd5: hs.sectionsMd5, ready: hs.ready });
rec('placement offset is +640 x (r3 pad-local vs game pad 640 / hall 800), lane z -8',
  hs.offset && hs.offset.x === 640 && hs.offset.y === 0 && hs.offset.z === 0 && hs.laneZ === -8 && hs.buildX === 800 && hs.rolloutX === 700,
  { offset: hs.offset, laneZ: hs.laneZ, buildX: hs.buildX, rolloutX: hs.rolloutX, pickupX: hs.pickupX });
rec('staging idle draws/tris 39 / 8,152; chain nodes + BS3_Fixed present',
  hs.staging && hs.staging.draws === 39 && hs.staging.tris === 8152 && hs.nodes && hs.nodes.slew && hs.nodes.trolley && hs.nodes.hoist && hs.nodes.rig && hs.nodes.stand && hs.nodes.secN === 11,
  { staging: hs.staging, nodes: hs.nodes, sections: hs.sections });
rec('west door height unchanged vs lv30 without the flag',
  !!doorY30 && !!e.doorY && doorY30[0] === e.doorY[0] && doorY30[1] === e.doorY[1],
  { baseline: doorY30, now: e.doorY, doorName: e.doorName, morph: e.doorMorph });

const idleStill = await snap(E.page, `${STILLS}/hallstack_staging_idle.jpg`, CAM.staging);
rec('still hallstack_staging_idle.jpg', idleStill.ok && idleStill.bytes > 2000, idleStill);

const kin = await E.page.evaluate(() => {

  const HS = window.__ps3d.HS, C = HS.consts, THREE = window.__ps3d.THREE;
  const hook = (slew, tr) => HS.T ? { x: 62 + tr * Math.cos(slew), z: 28 - tr * Math.sin(slew) } : null;
  HS.setStagingPose({ slew: C.SLEW_STAND, trolley: C.TROLLEY_STAND, hoistH: 20, rigY: 20, followHook: true });
  const stand = HS.info().pose;
  const hStand = hook(C.SLEW_STAND, C.TROLLEY_STAND);
  HS.setStagingPose({ slew: C.SLEW_LANE, trolley: C.TROLLEY_LANE, hoistH: 10.5, rigY: 10.5, followHook: true });
  const lane = HS.info().pose;
  const hLane = hook(C.SLEW_LANE, C.TROLLEY_LANE);
  const rigPar = HS.T.rig && HS.T.rig.parent && HS.T.rig.parent.name;
  const hoistPar = HS.T.hoist && HS.T.hoist.parent && HS.T.hoist.parent.name;
  const chain = [HS.T.mast && HS.T.mast.name, HS.T.slew && HS.T.slew.parent && HS.T.slew.parent.name, HS.T.trolley && HS.T.trolley.parent && HS.T.trolley.parent.name, HS.T.hoist && HS.T.hoist.parent && HS.T.hoist.parent.name];
  HS.setStacked(11);
  const all = HS.info();
  HS.setStacked(0);
  return { stand, lane, hStand, hLane, rigPar, hoistPar, chain, allDraws: all.sections, hoistTy20: stand.hoistTy, hoistSy20: stand.hoistSy };
});
rec('kinematics: hoist T.y=h and S.y=97.7-h; slew 0° hook at stand, 56.3° hook at lane; rig not parented to hoist',
  kin.hoistTy20 === 20 && Math.abs(kin.hoistSy20 - 77.7) < 0.02
  && Math.abs(kin.stand.rig[0] - 86) < 0.05 && Math.abs(kin.stand.rig[2] - 28) < 0.05
  && Math.abs(kin.lane.rig[0] - 86) < 0.15 && Math.abs(kin.lane.rig[2] - (-8)) < 0.15
  && kin.rigPar !== 'SG_Hoist' && kin.chain[1] === 'SG_CraneMast' && kin.chain[2] === 'SG_Slew' && kin.chain[3] === 'SG_Trolley'
  && kin.allDraws && kin.allDraws.draws === 14,
  kin);

const stub = await E.page.evaluate(() => {
  const p = window.__ps3d, HS = p.HS;
  const hall = (typeof p.hall === "function" ? p.hall() : p.hall) || (p.shipyardV3 && p.shipyardV3.hall);
  const names = [];
  if (hall) hall.traverse((o) => { if (o.name) names.push(o.name); });
  const movable = names.filter((n) => /Trolley|Hoist|Slew|Crane(?!Mast)/i.test(n) && !/^HB/.test(n));
  const before = HS.info().hallCrane;
  const doorBefore = (p.HS && p.HS.T, (() => {
    const d = hall && (hall.getObjectByName('HB01_DoorSide') || hall.getObjectByName('HB30_DoorSide') || hall.getObjectByName('HB20_DoorSide'));
    if (!d) return null;
    let minY = Infinity, maxY = -Infinity; const Vec = d.position.constructor;
    d.updateWorldMatrix(true, true);
    d.traverse((m) => {
      if (!m.isMesh || !m.geometry) return;
      const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox;
      for (const pt of [[b.min.x,b.min.y,b.min.z],[b.min.x,b.min.y,b.max.z],[b.min.x,b.max.y,b.min.z],[b.min.x,b.max.y,b.max.z],[b.max.x,b.min.y,b.min.z],[b.max.x,b.min.y,b.max.z],[b.max.x,b.max.y,b.min.z],[b.max.x,b.max.y,b.max.z]]) {
        const v = new Vec(pt[0], pt[1], pt[2]).applyMatrix4(m.matrixWorld);
        if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      }
    });
    return isFinite(minY) ? [+minY.toFixed(3), +maxY.toFixed(3)] : null;
  })());
  HS.hallCrane.set({ trolleyX: 12, hoistDz: 28.15 });
  const after = HS.info().hallCrane;
  const doorAfter = (hall && (() => {
    const d = hall.getObjectByName('HB01_DoorSide') || hall.getObjectByName('HB30_DoorSide') || hall.getObjectByName('HB20_DoorSide');
    if (!d) return null;
    let minY = Infinity, maxY = -Infinity; const Vec = d.position.constructor;
    d.updateWorldMatrix(true, true);
    d.traverse((m) => {
      if (!m.isMesh || !m.geometry) return;
      const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox;
      for (const pt of [[b.min.x,b.min.y,b.min.z],[b.min.x,b.min.y,b.max.z],[b.min.x,b.max.y,b.min.z],[b.min.x,b.max.y,b.max.z],[b.max.x,b.min.y,b.min.z],[b.max.x,b.min.y,b.max.z],[b.max.x,b.max.y,b.min.z],[b.max.x,b.max.y,b.max.z]]) {
        const v = new Vec(pt[0], pt[1], pt[2]).applyMatrix4(m.matrixWorld);
        if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      }
    });
    return isFinite(minY) ? [+minY.toFixed(3), +maxY.toFixed(3)] : null;
  })());
  return { movable, before, after, doorBefore, doorAfter, kind: after && after.kind };
});
rec('hall crane is a stub (no movable hall-crane node); set() stores trolleyX/hoistDz and does not change the door',
  stub.kind === 'stub' && stub.after && stub.after.trolleyX === 12 && stub.after.hoistDz === 28.15
  && JSON.stringify(stub.doorBefore) === JSON.stringify(stub.doorAfter) && stub.movable.length === 0,
  stub);

// sequence stills + phase checks
const phases = [
  { phase: 'st_enter', u: 1, cam: 'hall', file: 'hallstack_st_enter.jpg', want: { arm: 'open', x: 800, stacked: 0 } },
  { phase: 'cradle_lower', u: 1, cam: 'stack', file: 'hallstack_cradle_lower.jpg', want: { arm: 'open', x: 800, collar: 1, stacked: 0 } },
  { phase: 'stack', u: 1, cam: 'stack', file: 'hallstack_sections_stacked.jpg', want: { stacked: 11, x: 800 } },
  { phase: 'collar_close', u: 1, cam: 'stack', file: 'hallstack_collar_closed.jpg', want: { collar: 0, stacked: 11 } },
  { phase: 'arms_loaded', u: 1, cam: 'hall', file: 'hallstack_arms_loaded.jpg', want: { arm: 'loaded', stacked: 11 } },
  { phase: 'rollout', u: 1, cam: 'door', file: 'hallstack_rollout_west.jpg', want: { x: 700, arm: 'loaded' } },
  { phase: 'takeover', u: 1, cam: 'takeover', file: 'hallstack_takeover_stand.jpg', want: { slew: 0 } },
];

const seq = await E.page.evaluate(() => window.__ps3d.HS.play() && window.__ps3d.HS.info().driving);
rec('sequence play() starts the driver', !!seq, { driving: seq });

for (const step of phases) {
  const ev = await E.page.evaluate((step) => {
    const p = window.__ps3d, HS = p.HS;
    HS.goto(step.phase, step.u);
    p.renderer.render(p.scene, p.camera);
    const i = HS.info();
    const st = p.SU && p.SU.T && p.SU.T.root;
    return {
      phase: i.phase, u: i.u, stacked: i.stacked, pose: i.pose,
      st: st ? st.position.toArray().map((v) => +v.toFixed(2)) : null,
      arm: p.SU && p.SU.T && p.SU.T.armPose,
      collar: p.BST && p.BST.T && p.BST.T.collar && +p.BST.T.collar.k.toFixed(3),
      crane: i.hallCrane,
    };
  }, step);
  const okArm = !step.want.arm || ev.arm === step.want.arm;
  const okX = step.want.x == null || (ev.st && Math.abs(ev.st[0] - step.want.x) < 0.6);
  const okZ = ev.st && Math.abs(ev.st[2] - (-8)) < 0.6;
  const okStack = step.want.stacked == null || ev.stacked === step.want.stacked;
  const okCollar = step.want.collar == null || Math.abs((ev.collar ?? -1) - step.want.collar) < 0.05;
  const okSlew = step.want.slew == null || (ev.pose && Math.abs(ev.pose.slewDeg - step.want.slew) < 1);
  rec(`phase ${step.phase}: ST on the z=-8 lane, expected pose`,
    okArm && okX && okZ && okStack && okCollar && okSlew,
    ev);
  const still = await snap(E.page, `${STILLS}/${step.file}`, CAM[step.cam]);
  rec(`still ${step.file}`, still.ok && still.bytes > 2000, still);
}

// restore park and confirm door still unchanged
const doorEnd = await E.page.evaluate(() => {
  const p = window.__ps3d;
  p.HS.stop();
  const hall = p.shipyardV3 && p.shipyardV3.hall;
  const d = hall && (hall.getObjectByName('HB01_DoorSide') || hall.getObjectByName('HB30_DoorSide') || hall.getObjectByName('HB20_DoorSide'));
  if (!d) return null;
    let minY = Infinity, maxY = -Infinity; const Vec = d.position.constructor;
    d.updateWorldMatrix(true, true);
    d.traverse((m) => {
      if (!m.isMesh || !m.geometry) return;
      const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox;
      for (const pt of [[b.min.x,b.min.y,b.min.z],[b.min.x,b.min.y,b.max.z],[b.min.x,b.max.y,b.min.z],[b.min.x,b.max.y,b.max.z],[b.max.x,b.min.y,b.min.z],[b.max.x,b.min.y,b.max.z],[b.max.x,b.max.y,b.min.z],[b.max.x,b.max.y,b.max.z]]) {
        const v = new Vec(pt[0], pt[1], pt[2]).applyMatrix4(m.matrixWorld);
        if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y;
      }
    });
    return isFinite(minY) ? [+minY.toFixed(3), +maxY.toFixed(3)] : null;
});
rec('after stop(): west door height still matches the lv30 baseline (not faked / not raised)',
  !!doorY30 && !!doorEnd && doorY30[0] === doorEnd[0] && doorY30[1] === doorEnd[1],
  { baseline: doorY30, after: doorEnd });

await E.ctx.close();
await browser.close();

const pass = recs.filter((r) => r.pass).length;
const result = { ok: pass === recs.length, pass, total: recs.length, checks: recs };
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(`${OUT}/hallstack_checks.json`, JSON.stringify(result, null, 2));
console.log(`RESULT ${pass}/${recs.length}`);
process.exit(result.ok ? 0 : 1);
