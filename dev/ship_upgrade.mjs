// gc/ship-upgrade — specialist requirements + ST-10B transporter.
// Isolated module so pad/tower/crew-climb code can merge without colliding.
// Meshopt GLB: load with GLTFLoader.setMeshoptDecoder (the game loader already does).
// Look meshes up by the named parent (gltfpack adds unnamed dequantise children).
// Do not edit hull or Ship_Placeholder materials. Parent the ship with Object3D.attach
// (world-preserving). The 10:15 PM ship-bay stills (transporter_bay_2150, STILLS.md 10:12 PM)
// have no game GLB — gantries were blend-only study meshes — so the bay here is a
// stand-in apron at CFG.shipyardCrawlerStopX (700), z = Ship_Center z (−13).

export const SU_URL = '../dev/models/st10b_game_armposes_71193d09.glb?v=71193d09';
export const SU_MD5 = '71193d09f5f949e743196153cd9158d5';

// Arm poses (door60 r3 71193d09): show exactly one Cradle_* node. Open = Cradle_Empty.
export const ARM_POSES = {
  open: 'Cradle_Empty',
  loaded: 'Cradle_Loaded',
  swing50: 'Cradle_Swing50',
  wide: 'Cradle_Wide',
};
const ARM_KEYS = ['open', 'loaded', 'swing50', 'wide'];
const LANE_EPS = 1;          // metres from a pad/bay park point — inside this is not "in the lane"

// Requirement to upgrade FROM display level N (L1 = shipLv 0) to N+1.
// weld / eng / mech. Specialists must be present on the Moon; they are not consumed.
export const SHIP_UPGRADE_REQ = {
  1: { weld: 2, eng: 1, mech: 2 },
  2: { weld: 3, eng: 2, mech: 3 },
  3: { weld: 4, eng: 2, mech: 3 },
  4: { weld: 5, eng: 3, mech: 4 },
  5: { weld: 6, eng: 3, mech: 4 },
  6: { weld: 7, eng: 4, mech: 5 },
  7: { weld: 8, eng: 4, mech: 5 },
  8: { weld: 9, eng: 5, mech: 6 },
  9: { weld: 10, eng: 5, mech: 6 },
  10: { weld: 10, eng: 6, mech: 7 },
};

export const SPEC_KEYS = [['weld', 'welder', 'welders'], ['eng', 'engineer', 'engineers'], ['mech', 'mechanic', 'mechanics']];

export const DRIVE_V = 5.0;       // m/s along the HB-1 crawler trail (z −13)
export const PICK_SEC = 2.5;
export const DROP_SEC = 2.5;
export const WORK_SEC_DEFAULT = 60;
export const BAY_X = 700;         // CFG.shipyardCrawlerStopX — park outside HB-1, never into the door
export const PATH_Z = -13;        // Ship_Center z; trail_ext_hb1 is a straight z −13 run

export function migrateShipUpgrade(sv) {
  if (!sv || typeof sv !== 'object' || Array.isArray(sv)) return sv;
  // 561a538-era and older saves have no specialist counters and no upgrade job.
  if (!sv.crewRoles || typeof sv.crewRoles !== 'object' || Array.isArray(sv.crewRoles)) sv.crewRoles = {};
  for (const [k] of SPEC_KEYS) if (!(sv.crewRoles[k] >= 0)) sv.crewRoles[k] = 0;
  if (!sv.upg || typeof sv.upg !== 'object' || Array.isArray(sv.upg)) sv.upg = { t0: 0 };
  if (!(sv.upg.t0 > 0)) sv.upg.t0 = 0;
  return sv;
}

export function shipUpgradeReq(displayLv) {
  const n = Math.max(1, Math.min(10, displayLv | 0));
  return SHIP_UPGRADE_REQ[n] || SHIP_UPGRADE_REQ[1];
}

function countOf(S, k) {
  const n = S && S.crewRoles && S.crewRoles[k];
  return n >= 0 ? (n | 0) : 0;
}

export function shipUpgradeShortfall(S, displayLv) {
  const req = shipUpgradeReq(displayLv);
  const out = {};
  for (const [k] of SPEC_KEYS) {
    const need = Math.max(0, (req[k] | 0) - countOf(S, k));
    if (need) out[k] = need;
  }
  return out;
}

export function shipUpgradeStaffed(S, displayLv) {
  return Object.keys(shipUpgradeShortfall(S, displayLv)).length === 0;
}

export function shipUpgradeShortfallText(S, displayLv) {
  const sf = shipUpgradeShortfall(S, displayLv);
  const parts = [];
  for (const [k, one, many] of SPEC_KEYS) {
    const n = sf[k];
    if (!n) continue;
    parts.push(n === 1 ? `1 more ${one}` : `${n} ${many}`);
  }
  if (!parts.length) return '';
  if (parts.length === 1) return 'Need ' + parts[0];
  if (parts.length === 2) return 'Need ' + parts[0] + ', ' + parts[1];
  return 'Need ' + parts.slice(0, -1).join(', ') + ', ' + parts[parts.length - 1];
}

export function shipUpgradeBusy(S) { return !!(S && S.upg && S.upg.t0 > 0); }

export function shipUpgradeWorkSec(QD) {
  const q = QD && QD.get && QD.get('upsec');
  if (q != null && q !== '' && isFinite(+q) && +q > 0) return Math.max(0.5, +q);
  return WORK_SEC_DEFAULT;
}

export function driveSecFor(dx) { return Math.max(0.4, Math.abs(dx) / DRIVE_V); }

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smoother(u) { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); }

export function createShipUpgrade(THREE) {
  const _zero = new THREE.Vector3();
  const _ident = new THREE.Quaternion();
  const _v = new THREE.Vector3();
  const _q = new THREE.Quaternion();
  const _q2 = new THREE.Quaternion();
  const _seatQ = new THREE.Quaternion();
  const T = {
    ready: false, failed: false, loading: false,
    root: null, seat: null, empty: null, loaded: null,
    arms: null, armPose: null, padX: null, bayX: null,
    bay: null, shipHome: null, carrying: false,
    dockPose: null, dockQuat: null, dockParent: null,
  };

  function normPose(p) {
    const k = String(p || '').toLowerCase();
    if (k === 'empty') return 'open';
    return ARM_KEYS.includes(k) ? k : null;
  }

  function inLane() {
    if (!T.root) return false;
    const pad = T.padX, bay = T.bayX != null ? T.bayX : BAY_X;
    if (pad == null || !isFinite(pad) || !isFinite(bay)) return false;
    const x = T.root.position.x, lo = Math.min(pad, bay), hi = Math.max(pad, bay);
    return x > lo + LANE_EPS && x < hi - LANE_EPS;
  }

  function armParent() {
    return (T.root && (T.root.getObjectByName('ST10B') || T.root)) || null;
  }
  function applyPose(pose) {
    const par = armParent();
    for (const k of ARM_KEYS) {
      const n = T.arms && T.arms[k];
      if (!n) continue;
      if (k === pose) {
        n.visible = true;
        if (par && n.parent !== par) par.add(n);
      } else {
        n.visible = false;
        if (n.parent) n.parent.remove(n);   // keep hidden poses out of AABBs / raycasts
      }
    }
    T.armPose = pose;
  }

  // Show exactly one Cradle_* node. Wide is refused/clamped while the transporter is in the lane
  // (the pad↔bay road, not at either park). Widen only inside the hall, which is not wired yet.
  function stSetArmPose(want) {
    const pose = normPose(want);
    if (!pose) return { ok: false, pose: T.armPose || null, wanted: want, reason: 'unknown', inLane: inLane() };
    let applied = pose, blocked = false;
    if (pose === 'wide' && inLane()) {
      applied = (T.armPose && T.armPose !== 'wide') ? T.armPose : 'open';
      blocked = true;
    }
    applyPose(applied);
    return { ok: !blocked, pose: applied, wanted: pose, blocked, inLane: inLane() };
  }

  function setCradle(on) {
    return stSetArmPose(on ? 'loaded' : 'open');
  }

  function makeBay(scene, bayX, bayZ) {
    if (T.bay) return T.bay;
    const g = new THREE.Group();
    g.name = 'ShipBay_StandIn';
    const slabMat = new THREE.MeshStandardMaterial({ color: 0x9a958c, roughness: 0.92, metalness: 0 });
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x2fc4dc, roughness: 0.35, emissive: new THREE.Color(0x1a8aa0), emissiveIntensity: 0.6 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x4a5560, roughness: 0.45, metalness: 0.15 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(36, 0.16, 32), slabMat);
    slab.position.y = 0.08; slab.receiveShadow = true; slab.name = 'ShipBay_Slab';
    g.add(slab);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(16, 0.04, 16), edgeMat);
    ring.position.y = 0.17; ring.receiveShadow = true; ring.name = 'ShipBay_Berth';
    g.add(ring);
    const hole = new THREE.Mesh(new THREE.BoxGeometry(14.5, 0.05, 14.5), slabMat);
    hole.position.y = 0.18; hole.receiveShadow = true;
    g.add(hole);
    for (const [x, z] of [[-16, -14], [16, -14], [-16, 14], [16, 14]]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.4, 2.2, 0.4), postMat);
      p.position.set(x, 1.1, z); p.castShadow = true;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), edgeMat);
      cap.position.set(x, 2.22, z);
      g.add(p, cap);
    }
    g.position.set(bayX, 0, bayZ);
    scene.add(g);
    T.bay = g;
    return g;
  }

  function bind(gltf, scene, bayX, bayZ) {
    const root = gltf.scene;
    root.name = 'ST10B_Art';
    root.traverse((m) => {
      if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
    });
    T.root = root;
    T.seat = root.getObjectByName('Ship_Seat');
    T.arms = {
      open: root.getObjectByName(ARM_POSES.open),
      loaded: root.getObjectByName(ARM_POSES.loaded),
      swing50: root.getObjectByName(ARM_POSES.swing50),
      wide: root.getObjectByName(ARM_POSES.wide),
    };
    T.empty = T.arms.open;
    T.loaded = T.arms.loaded;
    if (!T.seat || !T.empty || !T.loaded || !T.arms.swing50 || !T.arms.wide) {
      throw new Error('ST-10B nodes missing (Ship_Seat / arm poses)');
    }
    stSetArmPose('open');
    scene.add(root);
    makeBay(scene, bayX, bayZ);
    T.ready = true;
    T.failed = false;
    return info();
  }

  function load(loader, scene, bayX, bayZ, onOk, onErr) {
    if (T.ready) { if (onOk) onOk(info()); return; }
    if (T.loading) return;
    T.loading = true;
    loader.load(SU_URL, (g) => {
      T.loading = false;
      try { const i = bind(g, scene, bayX, bayZ); if (onOk) onOk(i); }
      catch (e) { T.failed = true; console.warn('ST-10B bind failed', e); if (onErr) onErr(e); }
    }, undefined, (e) => {
      T.loading = false; T.failed = true;
      console.warn('ST-10B GLB failed to load', e); if (onErr) onErr(e);
    });
  }

  function worldVisible(o) {
    for (let n = o; n; n = n.parent) if (n.visible === false) return false;
    return true;
  }
  function countMesh(o) {
    if (!worldVisible(o) || !o.isMesh || !o.geometry) return { draws: 0, tris: 0 };
    const g = o.geometry;
    const n = g.index ? g.index.count / 3 : (g.getAttribute('position')?.count || 0) / 3;
    return { draws: Array.isArray(o.material) ? o.material.length : 1, tris: n };
  }
  function info() {
    let draws = 0, tris = 0, stDraws = 0, stTris = 0;
    if (T.root) T.root.traverse((o) => {
      const c = countMesh(o); stDraws += c.draws; stTris += c.tris; draws += c.draws; tris += c.tris;
    });
    if (T.bay) T.bay.traverse((o) => {
      const c = countMesh(o); draws += c.draws; tris += c.tris;
    });
    const shown = [];
    if (T.arms) for (const k of ARM_KEYS) if (T.arms[k] && T.arms[k].visible) shown.push(k);
    return {
      ready: T.ready, draws, tris: Math.round(tris), st: { draws: stDraws, tris: Math.round(stTris) },
      carrying: !!T.carrying, url: SU_URL, md5: SU_MD5, armPose: T.armPose, shown, inLane: inLane(),
    };
  }

  function place(x, y, z) {
    if (!T.root) return;
    T.root.position.set(x, y, z);
    T.root.rotation.set(0, 0, 0);
    T.root.updateMatrixWorld(true);
  }

  function attachShip(ship) {
    if (!T.seat || !ship) return;
    if (ship.parent === T.seat) { T.carrying = true; return; }
    if (!T.shipHome) T.shipHome = { parent: ship.parent, x: ship.position.x, y: ship.position.y, z: ship.position.z };
    ship.updateWorldMatrix(true, false);
    T.seat.updateWorldMatrix(true, false);
    T.seat.attach(ship);            // world-preserving
    T.carrying = true;
  }

  function detachShip(ship, rest) {
    if (!ship) return;
    const home = T.shipHome && T.shipHome.parent;
    const dest = home || (rest && rest.parent) || ship.parent;
    if (dest && ship.parent !== dest) {
      dest.updateWorldMatrix(true, false);
      dest.attach(ship);
    }
    if (rest) ship.position.set(rest.x, rest.y, rest.z);
    ship.rotation.set(0, 0, 0);
    ship.updateMatrixWorld(true);
    T.carrying = false;
  }

  function schedule(padX, bayX, workSec) {
    const drive = driveSecFor(bayX - padX);
    const toPad = drive, pick = PICK_SEC, toBay = drive, work = workSec, back = drive, drop = DROP_SEC, home = drive;
    const t0 = 0;
    const tPick0 = t0 + toPad;
    const tToBay0 = tPick0 + pick;
    const tWork0 = tToBay0 + toBay;
    const tBack0 = tWork0 + work;
    const tDrop0 = tBack0 + back;
    const tHome0 = tDrop0 + drop;
    const tEnd = tHome0 + home;
    return { drive, toPad, pick, toBay, work, back, drop, home, tPick0, tToBay0, tWork0, tBack0, tDrop0, tHome0, tEnd };
  }

  function phaseAt(u, sch) {
    if (u < sch.tPick0) return { k: 'to_pad', s: 0, e: sch.tPick0, loaded: false, attach: false, drop: false };
    if (u < sch.tToBay0) return { k: 'pickup', s: sch.tPick0, e: sch.tToBay0, loaded: true, attach: true, drop: false };
    if (u < sch.tWork0) return { k: 'to_bay', s: sch.tToBay0, e: sch.tWork0, loaded: true, attach: true, drop: false };
    if (u < sch.tBack0) return { k: 'work', s: sch.tWork0, e: sch.tBack0, loaded: true, attach: true, drop: false };
    if (u < sch.tDrop0) return { k: 'to_pad_back', s: sch.tBack0, e: sch.tDrop0, loaded: true, attach: true, drop: false };
    if (u < sch.tHome0) return { k: 'drop', s: sch.tDrop0, e: sch.tHome0, loaded: false, attach: false, drop: true };
    if (u < sch.tEnd) return { k: 'to_bay_home', s: sch.tHome0, e: sch.tEnd, loaded: false, attach: false, drop: true };
    return { k: 'idle', s: sch.tEnd, e: sch.tEnd, loaded: false, attach: false, drop: true };
  }

  function xAlong(from, to, u) { return from + (to - from) * smoother(u); }

  // Body bottom is local y 0 (wheels). Ship_Seat is local y 0.45, so the hull rides
  // 0.45 m above the wheels — the jack lift — instead of the whole crawler being
  // dropped by 0.45 m into the trail. env.laneY is that wheel height (0 on the
  // z −13 trail, the apron top when the Lv10+ crawler apron is the lane).
  // env.padDeckY raises the wheels onto the launch-pad deck only near padX.
  function laneYAt(x, env) {
    const base = (env && isFinite(env.laneY)) ? +env.laneY : 0;
    const deck = env && env.padDeckY;
    if (!(deck > base) || env.padX == null || !isFinite(env.padX)) return base;
    const span = 16;
    const d = Math.abs(x - env.padX);
    if (d >= span) return base;
    const u = 1 - d / span;
    const s = u * u * (3 - 2 * u);
    return base + (deck - base) * s;
  }

  function captureDock(ship, env) {
    if (T.dockPose || !ship || ship.parent === T.seat) return;
    ship.updateWorldMatrix(true, true);
    T.dockPose = ship.getWorldPosition(new THREE.Vector3());
    T.dockQuat = ship.getWorldQuaternion(new THREE.Quaternion());
    T.dockParent = ship.parent;
    // Tower follow runs after this pose. Until it has seated the hull, the live
    // y is still the pad origin; the mount height is the dock the ship leaves from.
    if (env && env.tower && env.mountY > 5 && T.dockPose.y < 5) T.dockPose.y = env.mountY;
  }

  // k = 0 at the saved dock pose, k = 1 seated on Ship_Seat (local origin).
  function seatBlend(ship, k, env) {
    if (!T.seat || !ship) return;
    captureDock(ship, env);
    if (!T.dockPose) return;
    if (ship.parent !== T.seat) T.seat.attach(ship);
    T.carrying = true;
    _v.copy(T.dockPose);
    T.seat.worldToLocal(_v);
    ship.position.lerpVectors(_v, _zero, k);
    _q.copy(T.seat.getWorldQuaternion(_seatQ)).invert();
    _q2.copy(T.dockQuat).premultiply(_q);
    ship.quaternion.copy(_q2).slerp(_ident, k);
    ship.updateMatrixWorld(true);
  }

  function releaseShip(ship, rest) {
    if (!ship) return;
    if (ship.parent !== T.seat && !T.carrying) return;
    const parent = (T.dockParent && T.dockParent !== T.seat) ? T.dockParent
      : (T.shipHome && T.shipHome.parent && T.shipHome.parent !== T.seat ? T.shipHome.parent : null)
      || (rest && rest.parent && rest.parent !== T.seat ? rest.parent : null);
    if (T.dockPose && parent) {
      if (ship.parent !== parent) parent.attach(ship);
      parent.updateWorldMatrix(true, false);
      _v.copy(T.dockPose);
      parent.worldToLocal(_v);
      ship.position.copy(_v);
      _q.copy(parent.getWorldQuaternion(_seatQ)).invert();
      ship.quaternion.copy(T.dockQuat).premultiply(_q);
    } else detachShip(ship, rest);
    ship.updateMatrixWorld(true);
    T.carrying = false;
  }

  // Pose from saved S.upg timestamps (offline-safe). env: { ship, shipY0, padX, padZ, bayX, laneY, padDeckY, rest }
  function poseAt(u, sch, env) {
    if (!T.ready) return null;
    const padX = env.padX, bayX = env.bayX, z = env.padZ;
    T.padX = padX; T.bayX = bayX;
    const ph = phaseAt(u, sch);
    let x = bayX, loaded = false;
    if (ph.k === 'to_pad') { x = xAlong(bayX, padX, sch.toPad > 0 ? (u - 0) / sch.toPad : 1); loaded = false; }
    else if (ph.k === 'pickup') { x = padX; loaded = true; }
    else if (ph.k === 'to_bay') { x = xAlong(padX, bayX, sch.toBay > 0 ? (u - sch.tToBay0) / sch.toBay : 1); loaded = true; }
    else if (ph.k === 'work') { x = bayX; loaded = true; }
    else if (ph.k === 'to_pad_back') { x = xAlong(bayX, padX, sch.back > 0 ? (u - sch.tBack0) / sch.back : 1); loaded = true; }
    else if (ph.k === 'drop') { x = padX; loaded = false; }
    else if (ph.k === 'to_bay_home') { x = xAlong(padX, bayX, sch.home > 0 ? (u - sch.tHome0) / sch.home : 1); loaded = false; }
    else { x = bayX; loaded = false; }
    place(x, laneYAt(x, env), z);
    setCradle(loaded);
    if (env.ship) {
      if (ph.attach || ph.k === 'drop') {
        const k = ph.k === 'pickup' ? smoother(sch.pick > 0 ? (u - sch.tPick0) / sch.pick : 1)
          : ph.k === 'drop' ? 1 - smoother(sch.drop > 0 ? (u - sch.tDrop0) / sch.drop : 1)
          : 1;
        seatBlend(env.ship, k, env);
      } else releaseShip(env.ship, env.rest);
    }
    return { ph: ph.k, x, u, loaded, carrying: T.carrying, y: T.root ? T.root.position.y : 0 };
  }

  function idle(env) {
    if (!T.ready) return;
    if (env.padX != null) T.padX = env.padX;
    if (env.bayX != null) T.bayX = env.bayX;
    if (env.ship && (T.carrying || (T.seat && env.ship.parent === T.seat))) releaseShip(env.ship, env.rest);
    T.dockPose = null;
    T.dockQuat = null;
    T.dockParent = null;
    place(env.bayX, laneYAt(env.bayX, env), env.padZ);
    setCradle(false);
  }

  return {
    T, load, bind, info, setCradle, stSetArmPose, inLane, place, attachShip, detachShip,
    schedule, phaseAt, poseAt, idle, makeBay,
    timings: { DRIVE_V, PICK_SEC, DROP_SEC, WORK_SEC_DEFAULT, BAY_X, PATH_Z },
  };
}
