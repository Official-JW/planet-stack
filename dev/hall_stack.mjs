// Door60 r3 hall-stack sequence (gc/transporter). Staging set + booster sections 02–12.
// Off unless ?hallstack=1|play AND Shipyard Bay / hall is Lv30. Lv1–19 and Lv20 stay as on main.
// Lv30 hall is shipyard_hb01_lv30_door60_25bec08a (drop-in for da8cad5d, all Lv30 players).
// Hall crane uses the real HB30_CraneGirder / Trolley / Hoist / Hook nodes; ranges come from
// each node's extras.lv30_movable. West door is the 59.6 m opening with the SideOpen key.

export const STAGING_URL = '../dev/models/staging_set_door60r3_5ef88724.glb?v=5ef88724';
export const STAGING_MD5 = '5ef887249b8e15f87e207728eddaaddb';
export const SECTIONS_URL = '../dev/models/booster_sections_hr3_door60r3_e4cad380.glb?v=e4cad380';
export const SECTIONS_MD5 = 'e4cad3808f0807e75abfb503f5e0fa5b';

export const OFFSET = { x: 640, y: 0, z: 0 };   // r3 pad origin 0 / hall 160 vs game pad 640 / hall 800
export const LANE_X = 0;                         // bay A / ST / hook drop, hall-local x (world 800)
export const LANE_Z = -8;                        // west-door / hall-stack lane (glTF). The lane is z −8, not x −8.
export const BUILD_X = 800;                      // r3 build spot pad-local 160
export const ROLLOUT_X = 700;                    // r3 rollout end pad-local 60
export const PICKUP_X = 726;                     // staging hook over lane P: pad-local 86
export const ST_Y = 0.25;                        // hall floor under bay A (not the 0.30 west-sill plate)

export const SLEW_STAND = 0;
export const SLEW_LANE = 56.3 * Math.PI / 180;
export const TROLLEY_STAND = 24.0;
export const TROLLEY_LANE = 43.3;
export const HOIST_HANG = 97.7;
export const RIG_Y0 = 0;
export const RIG_Y1 = 10.5;
export const RIG_PARK_Y = 11.8;
export const SLEW_PIVOT = { x: 62, y: 0, z: 28 };

export const SEC_NAMES = Array.from({ length: 11 }, (_, i) => `HR3_Sec${String(i + 2).padStart(2, '0')}`);
export const SEC_SEATS = Array.from({ length: 11 }, (_, i) => 4.5 * (i + 1));

// Fallback ranges if extras are missing (same values as extras.lv30_movable on 25bec08a).
export const CRANE_FALLBACK = {
  girder: { min: -30.8, max: 18.5, rest: 18.5 },
  trolley: { min: -37.05, max: 37.05, rest: 37.65 }, // rest 37.65 is 0.6 m past max; clamp to 37.05 before moving
  hoist: { min: 0.005556, max: 1, rest: 1, ropeM: 9 },
  hook: { min: -9.0, max: -0.05, rest: -9.0 },
};
export const TROLLEY_GIRDER_X = 5.25;            // girder hall-local x; trolley local x + 5.25 = hall-local x
export const HOOK_ROPE_M = 9;
export const HOOK_TROLLEY_Y = 60.2;              // trolley underside (girder Y 61.8 + trolley local −1.6)
export const HOOK_LEN = 1.4;                     // hook top → bottom; at hookY −0.05 the bottom is 58.75
export const HOOK_RAISED_Y = -0.05;              // section-12 hook point (hook bottom 58.75)
// Hook bottom world Y = (HOOK_TROLLEY_Y - HOOK_LEN) + hookY = 58.8 + hookY.
// Seated empty-cradle lift point: measured AABB top of Booster_Cradle_ST10B with the ST at y 0.25 is 5.65 m.
export const CRADLE_LIFT_Y = 5.65;
export function hookYForBottom(worldY) { return worldY - (HOOK_TROLLEY_Y - HOOK_LEN); }
export const HOOK_CRADLE_Y = hookYForBottom(CRADLE_LIFT_Y);  // −53.15, scale 5.90556; hook sits on the cradle, not the floor
// Section tops when parented at the ST root (y 0.25): Sec02 9.25 … Sec11 49.75, Sec12 56.25.
export function sectionTopY(stackedCount) {
  const n = stackedCount | 0;
  if (n <= 0) return CRADLE_LIFT_Y;
  if (n >= 11) return 56.25;
  return 9.25 + 4.5 * (n - 1);
}
export function hookYForStacked(n) {
  const k = n | 0;
  if (k <= 0) return HOOK_CRADLE_Y;
  if (k >= 11) return HOOK_RAISED_Y;            // designed section-12 hook point
  return hookYForBottom(sectionTopY(k));
}

const PHASES = ['idle', 'st_enter', 'cradle_lower', 'stack', 'collar_close', 'arms_loaded', 'rollout', 'takeover', 'done'];

function hallStackWanted(QD, bayLv) {
  const q = QD && typeof QD.get === 'function' ? QD.get('hallstack') : QD;
  if (q !== '1' && q !== 'play') return false;
  return (bayLv | 0) >= 30;
}

function worldVisible(o) {
  for (let n = o; n; n = n.parent) if (n.visible === false) return false;
  return true;
}
function countMesh(root) {
  let draws = 0, tris = 0;
  if (!root) return { draws, tris };
  root.traverse((o) => {
    if (!worldVisible(o) || !o.isMesh || !o.geometry) return;
    const g = o.geometry;
    const n = g.index ? g.index.count / 3 : (g.getAttribute('position')?.count || 0) / 3;
    tris += n * (o.isInstancedMesh ? o.count : 1);
    draws += Array.isArray(o.material) ? o.material.length : 1;
  });
  return { draws, tris: Math.round(tris) };
}

function ease(u) { return u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u); }
function lerp(a, b, u) { return a + (b - a) * u; }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function movableOf(node) {
  const u = node && node.userData;
  return (u && u.lv30_movable) || {};
}

export function hookXZ(slew, trolleyX) {
  const c = Math.cos(slew), si = Math.sin(slew);
  return { x: SLEW_PIVOT.x + trolleyX * c, z: SLEW_PIVOT.z - trolleyX * si };
}

export function createHallCraneStub() {
  const s = { trolleyX: 0, hoistDz: 0, girderZ: null, hookY: null };
  return {
    kind: 'stub',
    nodes: { girder: false, trolley: false, hoist: false, hook: false },
    ranges: null,
    setTrolleyX(x) { s.trolleyX = +x; },
    setHoistDz(dz) { s.hoistDz = +dz; },
    set(p) {
      if (!p) return this.get();
      if (p.trolleyX != null) s.trolleyX = +p.trolleyX;
      if (p.hoistDz != null) s.hoistDz = +p.hoistDz;
      if (p.girderZ != null) s.girderZ = +p.girderZ;
      if (p.hookY != null) s.hookY = +p.hookY;
      return this.get();
    },
    get() { return { ...s, kind: 'stub' }; },
    reset() { s.trolleyX = 0; s.hoistDz = 0; s.girderZ = null; s.hookY = null; },
  };
}

// Real HB30 crane. Ranges are read from extras.lv30_movable on each node.
export function bindHallCrane(hall) {
  if (!hall) return createHallCraneStub();
  const girder = hall.getObjectByName('HB30_CraneGirder');
  const trolley = hall.getObjectByName('HB30_Trolley');
  const hoist = hall.getObjectByName('HB30_Hoist');
  const hook = hall.getObjectByName('HB30_Hook');
  if (!girder || !trolley || !hoist || !hook) return createHallCraneStub();

  const gR = { ...CRANE_FALLBACK.girder, ...movableOf(girder) };
  const tR = { ...CRANE_FALLBACK.trolley, ...movableOf(trolley) };
  const hR = { ...CRANE_FALLBACK.hoist, ...movableOf(hoist) };
  const kR = { ...CRANE_FALLBACK.hook, ...movableOf(hook) };
  const ropeM = hR.ropeM || HOOK_ROPE_M;
  const rest = {
    girderZ: girder.position.z,
    trolleyX: trolley.position.x,
    hoistSy: hoist.scale.y,
    hookY: hook.position.y,
  };
  let started = false;
  const s = { trolleyX: trolley.position.x, hoistDz: 0, girderZ: girder.position.z, hookY: hook.position.y };

  function ensureInRange() {
    if (started) return;
    started = true;
    // Rest trolley (37.65 / world 202.9 in r3) sits 0.6 m past max 37.05 / 202.3. Clamp before the first move.
    trolley.position.x = clamp(trolley.position.x, tR.min, tR.max);
    s.trolleyX = trolley.position.x;
  }
  function setGirderZ(z) {
    ensureInRange();
    girder.position.z = clamp(+z, gR.min, gR.max);
    s.girderZ = girder.position.z;
  }
  function setTrolleyX(x) {
    ensureInRange();
    trolley.position.x = clamp(+x, tR.min, tR.max);
    s.trolleyX = trolley.position.x;
  }
  function setHookY(y) {
    // Raised end still stops at extras max (−0.05) so the hook does not enter the trolley.
    // The extras min (−9) / hoist max (1.0) are the authored 9 m rest rope only. The approved
    // r3 clip lowers the empty cradle onto the ST deck, so travel below −9 is allowed here;
    // scale.y = −hookY / 9 is not clamped to 1 (≈ 6.51 at the deck). Trolley clamp is unchanged.
    const yy = Math.min(+y, kR.max);
    hook.position.y = yy;
    const sy = Math.max(-yy / ropeM, hR.min);
    hoist.scale.set(hoist.scale.x || 1, sy, hoist.scale.z || 1);
    s.hookY = yy;
    s.hoistSy = sy;
  }

  return {
    kind: 'hb30',
    nodes: { girder: true, trolley: true, hoist: true, hook: true },
    ranges: { girder: gR, trolley: tR, hoist: hR, hook: kR, ropeM },
    rest: { ...rest },
    objects: { girder, trolley, hoist, hook },
    setTrolleyX,
    setGirderZ,
    setHookY,
    setHoistDz(dz) {           // 28.15 = hook raised (max), 0 = hook at the foot of the 9 m rope
      const u = clamp(+dz / 28.15, 0, 1);
      setHookY(lerp(kR.min, kR.max, u));
      s.hoistDz = +dz;
    },
    set(p) {
      if (!p) return this.get();
      if (p.girderZ != null) setGirderZ(p.girderZ);
      if (p.trolleyX != null) setTrolleyX(p.trolleyX);
      if (p.hookY != null) setHookY(p.hookY);
      else if (p.hoistDz != null) this.setHoistDz(p.hoistDz);
      return this.get();
    },
    get() {
      return {
        kind: 'hb30',
        trolleyX: +trolley.position.x.toFixed(4),
        girderZ: +girder.position.z.toFixed(4),
        hookY: +hook.position.y.toFixed(4),
        hoistSy: +hoist.scale.y.toFixed(5),
        hoistDz: s.hoistDz,
        started,
      };
    },
    reset() {
      started = false;
      girder.position.z = rest.girderZ;
      trolley.position.x = rest.trolleyX;   // authored rest, even if it is past the range end
      hoist.scale.y = rest.hoistSy;
      hook.position.y = rest.hookY;
      s.trolleyX = rest.trolleyX;
      s.girderZ = rest.girderZ;
      s.hookY = rest.hookY;
      s.hoistDz = 0;
    },
  };
}

function setMorph(root, nodeName, key, value) {
  const n = root && root.getObjectByName(nodeName);
  if (!n) return false;
  let ok = false;
  n.traverse((m) => {
    const d = m.morphTargetDictionary, inf = m.morphTargetInfluences;
    if (d && inf && key in d) { inf[d[key]] = value; ok = true; }
  });
  return ok;
}
function morphOf(root, nodeName, key) {
  const n = root && root.getObjectByName(nodeName);
  let v = null;
  n && n.traverse((m) => {
    const d = m.morphTargetDictionary, inf = m.morphTargetInfluences;
    if (v == null && d && inf && key in d) v = inf[d[key]];
  });
  return v;
}

export function createHallStack(THREE) {
  let hallCrane = createHallCraneStub();
  const T = {
    ready: false, failed: false, loading: 0, shown: false, driving: false,
    staging: null, sections: null, secs: {},
    mast: null, slew: null, trolley: null, hoist: null, rig: null, stand: null,
    hall: null,
    phase: 'idle', u: 0, autoPlay: false,
    dep: null,
  };

  function setStagingPose({ slew, trolley, hoistH, rigY, followHook } = {}) {
    if (slew != null && T.slew) T.slew.rotation.set(0, slew, 0);
    if (trolley != null && T.trolley) T.trolley.position.x = trolley;
    if (hoistH != null && T.hoist) {
      T.hoist.position.y = hoistH;
      T.hoist.scale.set(1, Math.max(0.01, HOIST_HANG - hoistH), 1);
    }
    if (T.rig && (rigY != null || followHook)) {
      const sl = T.slew ? T.slew.rotation.y : SLEW_STAND;
      const tr = T.trolley ? T.trolley.position.x : TROLLEY_STAND;
      const p = hookXZ(sl, tr);
      T.rig.position.x = p.x;
      T.rig.position.z = p.z;
      if (rigY != null) T.rig.position.y = rigY;
    }
  }

  function setStacked(n) {
    const show = Math.max(0, Math.min(SEC_NAMES.length, n | 0));
    for (let i = 0; i < SEC_NAMES.length; i++) {
      const o = T.secs[SEC_NAMES[i]];
      if (o) o.visible = i < show;
    }
    if (T.sections) T.sections.visible = show > 0;
    return show;
  }

  function stackedCount() {
    let n = 0;
    for (const name of SEC_NAMES) { const o = T.secs[name]; if (o && o.visible) n++; }
    return n;
  }

  function attachSections(stRoot) {
    if (!T.sections || !stRoot) return;
    if (T.sections.parent !== stRoot) stRoot.add(T.sections);
    T.sections.position.set(0, 0, 0);
    T.sections.rotation.set(0, 0, 0);
  }

  function placeST(x, z = LANE_Z, y = ST_Y) {
    const SU = T.dep && T.dep.SU;
    if (SU && SU.place) SU.place(x, y, z);
    else if (SU && SU.T && SU.T.root) SU.T.root.position.set(x, y, z);
    if (SU && SU.T && SU.T.root) SU.T.root.rotation.y = 0;
  }

  // West door SideOpen, DecksA/WeldersA DecksRetract, hide BuildStackA. Bay B is left alone.
  function setBayA(on, doorK, retractK) {
    const hall = T.hall;
    if (!hall) return;
    const stackA = hall.getObjectByName('HB30_BuildStackA');
    if (stackA) stackA.visible = !on;
    setMorph(hall, 'HB30_DoorSide', 'SideOpen', on ? (doorK == null ? 1 : doorK) : 0);
    // DecksRetract 1.0 is full retract. Never push past 1.0 or move deck geometry.
    const r = on ? Math.min(1, retractK == null ? 1 : +retractK) : 0;
    setMorph(hall, 'HB30_DecksA', 'DecksRetract', r);
    setMorph(hall, 'HB30_WeldersA', 'DecksRetract', r);
  }

  function hallPose() {
    const hall = T.hall;
    if (!hall) return null;
    const a = hall.getObjectByName('HB30_BuildStackA');
    const b = hall.getObjectByName('HB30_BuildStackB');
    return {
      doorSide: morphOf(hall, 'HB30_DoorSide', 'SideOpen'),
      decksA: morphOf(hall, 'HB30_DecksA', 'DecksRetract'),
      weldersA: morphOf(hall, 'HB30_WeldersA', 'DecksRetract'),
      decksB: morphOf(hall, 'HB30_DecksB', 'DecksRetract'),
      weldersB: morphOf(hall, 'HB30_WeldersB', 'DecksRetract'),
      frontA: morphOf(hall, 'HB30_DoorFrontA', 'FrontAOpen'),
      frontB: morphOf(hall, 'HB30_DoorFrontB', 'FrontBOpen'),
      stackA: a ? !!a.visible : null,
      stackB: b ? !!b.visible : null,
    };
  }

  // Live DecksRetract weights on every mesh under DecksA / WeldersA (after mixer update these should still be 1.0).
  function liveDeckMorphs() {
    const hall = T.hall;
    const out = { decksA: [], weldersA: [] };
    if (!hall) return out;
    const collect = (nodeName, key, bag) => {
      const n = hall.getObjectByName(nodeName);
      n && n.traverse((m) => {
        const d = m.morphTargetDictionary, inf = m.morphTargetInfluences;
        if (d && inf && key in d) {
          const path = [];
          for (let x = m; x; x = x.parent) path.push(x.name || x.type);
          bag.push({ name: m.name, path: path.reverse().join('/'), key, weight: inf[d[key]], influences: Array.from(inf) });
        }
      });
    };
    collect('HB30_DecksA', 'DecksRetract', out.decksA);
    collect('HB30_WeldersA', 'DecksRetract', out.weldersA);
    return out;
  }

  // Hook / trolley / girder / ST / cradle in hall-local and world XZ. Drop stays over bay A at hall-local (LANE_X, LANE_Z).
  function hookDropPose() {
    const hall = T.hall;
    if (!hall) return null;
    hall.updateWorldMatrix(true, true);
    const inv = new THREE.Matrix4().copy(hall.matrixWorld).invert();
    const xzOf = (obj, localOffset) => {
      if (!obj) return null;
      obj.updateWorldMatrix(true, true);
      const w = localOffset
        ? new THREE.Vector3(localOffset[0], localOffset[1], localOffset[2]).applyMatrix4(obj.matrixWorld)
        : new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
      const l = w.clone().applyMatrix4(inv);
      return {
        world: [+w.x.toFixed(4), +w.y.toFixed(4), +w.z.toFixed(4)],
        hallLocal: [+l.x.toFixed(4), +l.y.toFixed(4), +l.z.toFixed(4)],
      };
    };
    const hook = hallCrane.objects && hallCrane.objects.hook;
    const girder = hallCrane.objects && hallCrane.objects.girder;
    const trolley = hallCrane.objects && hallCrane.objects.trolley;
    const st = T.dep && T.dep.SU && T.dep.SU.T && T.dep.SU.T.root;
    const cradle = T.dep && T.dep.BST && T.dep.BST.T && T.dep.BST.T.cradle;
    return {
      hook: xzOf(hook),
      hookBottom: xzOf(hook, [0, -HOOK_LEN, 0]),
      trolley: xzOf(trolley),
      girder: xzOf(girder),
      st: xzOf(st),
      cradle: xzOf(cradle),
      crane: hallCrane.get(),
    };
  }

  function craneOverST(hookY) {
    // Bay A lane is hall-local (LANE_X 0, LANE_Z −8) = world (800, −8), over the ST / cradle / sections.
    hallCrane.set({ girderZ: LANE_Z, trolleyX: LANE_X - TROLLEY_GIRDER_X, hookY });
  }

  function bindStaging(gltf) {
    const root = gltf.scene;
    root.name = 'Staging_R3_Root';
    root.position.set(OFFSET.x, OFFSET.y, OFFSET.z);
    root.rotation.set(0, 0, 0);
    root.scale.set(1, 1, 1);
    root.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    T.staging = root;
    T.mast = root.getObjectByName('SG_CraneMast');
    T.slew = root.getObjectByName('SG_Slew');
    T.trolley = root.getObjectByName('SG_Trolley');
    T.hoist = root.getObjectByName('SG_Hoist');
    T.rig = root.getObjectByName('SG_Rig');
    T.stand = root.getObjectByName('BS3_Fixed');
    if (!T.slew || !T.trolley || !T.hoist || !T.rig || !T.stand) {
      throw new Error('staging set missing SG_Slew / SG_Trolley / SG_Hoist / SG_Rig / BS3_Fixed');
    }
    setStagingPose({ slew: SLEW_STAND, trolley: TROLLEY_STAND, hoistH: RIG_PARK_Y, rigY: RIG_PARK_Y, followHook: true });
    return root;
  }

  function bindSections(gltf) {
    const root = gltf.scene;
    root.name = 'Booster_Sections_HR3';
    root.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    T.sections = root;
    T.secs = {};
    for (const name of SEC_NAMES) {
      const o = root.getObjectByName(name);
      if (!o) throw new Error('missing ' + name);
      T.secs[name] = o;
      o.visible = false;
    }
    root.visible = false;
    return root;
  }

  function show(on) {
    T.shown = !!on;
    if (T.staging) T.staging.visible = !!on;
    if (T.sections && !T.driving) T.sections.visible = false;
  }

  function load(loader, scene, onOk, onErr) {
    if (T.ready) { if (scene && T.staging && T.staging.parent == null) scene.add(T.staging); show(true); if (onOk) onOk(info()); return; }
    if (T.loading) return;
    T.loading = 2;
    T.failed = false;
    const fail = (e) => { T.failed = true; T.loading = 0; console.warn('hall-stack load failed', e); if (onErr) onErr(e); };
    const done = () => {
      if (T.loading > 0) return;
      if (!T.staging || !T.sections) return;
      T.ready = !T.failed;
      if (T.staging.parent == null && scene) scene.add(T.staging);
      show(true);
      if (T.autoPlay) play();
      if (onOk) onOk(info());
    };
    loader.load(STAGING_URL, (g) => { try { bindStaging(g); } catch (e) { return fail(e); } T.loading--; done(); }, undefined, fail);
    loader.load(SECTIONS_URL, (g) => { try { bindSections(g); } catch (e) { return fail(e); } T.loading--; done(); }, undefined, fail);
  }

  function bindHall(hall) {
    T.hall = hall || null;
    hallCrane = bindHallCrane(hall);
    return hallCrane;
  }

  function sync(opts) {
    const dep = opts || {};
    T.dep = dep;
    const QD = dep.QD, lv = dep.bayLv, loader = dep.loader, scene = dep.scene;
    T.autoPlay = !!(QD && QD.get && QD.get('hallstack') === 'play');
    if (dep.hall) bindHall(dep.hall);
    if (!hallStackWanted(QD, lv)) {
      if (T.ready || T.staging) {
        show(false);
        stop();
        if (T.staging) T.staging.visible = false;
        if (T.sections) T.sections.visible = false;
      }
      return info();
    }
    if (loader && scene) load(loader, scene);
    else show(true);
    return info();
  }

  const DUR = {
    st_enter: 4, cradle_lower: 3, stack: 8, collar_close: 1.5, arms_loaded: 0.6, rollout: 5, takeover: 6,
  };

  function play() {
    if (!T.ready) { T.autoPlay = true; return info(); }
    T.driving = true;
    T.phase = 'st_enter';
    T.u = 0;
    setStacked(0);
    if (T.sections) T.sections.visible = true;
    const SU = T.dep && T.dep.SU, BST = T.dep && T.dep.BST;
    if (SU && SU.stSetArmPose) SU.stSetArmPose('open');
    if (BST) {
      if (BST.T) BST.T.seq = null;
      if (BST.setCollar) BST.setCollar(0);
      if (BST.T && BST.T.booster) BST.T.booster.visible = false;
      if (BST.T && BST.T.cradle) BST.T.cradle.visible = false;
    }
    attachSections(SU && SU.T && SU.T.root);
    placeST(ROLLOUT_X);
    setStagingPose({ slew: SLEW_LANE, trolley: TROLLEY_LANE, hoistH: RIG_Y1, rigY: RIG_Y1, followHook: true });
    setBayA(true, 0, 1);
    craneOverST(-0.05);
    applyPhase('st_enter', 0);
    return info();
  }

  function stop() {
    T.driving = false;
    T.phase = 'idle';
    T.u = 0;
    setStacked(0);
    if (T.sections) T.sections.visible = false;
    if (T.ready) setStagingPose({ slew: SLEW_STAND, trolley: TROLLEY_STAND, hoistH: RIG_PARK_Y, rigY: RIG_PARK_Y, followHook: true });
    if (hallCrane && hallCrane.reset) hallCrane.reset();
    setBayA(false);
  }

  function goto(phase, u) {
    if (!PHASES.includes(phase)) return info();
    if (phase === 'idle') { stop(); return info(); }
    if (!T.driving) play();
    T.phase = phase;
    T.u = u == null ? 1 : Math.max(0, Math.min(1, +u));
    applyPhase(T.phase, T.u);
    if (phase === 'done') T.driving = true;
    return info();
  }

  function applyPhase(phase, u) {
    const SU = T.dep && T.dep.SU, BST = T.dep && T.dep.BST;
    const k = ease(u);
    attachSections(SU && SU.T && SU.T.root);
    if (T.sections) T.sections.visible = true;
    const hookMax = HOOK_RAISED_Y;
    const hookCradle = HOOK_CRADLE_Y;

    if (phase === 'st_enter') {
      if (SU && SU.stSetArmPose) SU.stSetArmPose('open');
      if (BST && BST.T && BST.T.cradle) BST.T.cradle.visible = false;
      if (BST && BST.setCollar) BST.setCollar(0);
      setStacked(0);
      // Open the west door before the nose moves. The body overhangs ~15.6 m east of the
      // root, so driving on the same curve as the door put the crawler through the half-open
      // leaves (around u 0.5). Door is fully open at u 0.35; the roll into the bay follows.
      const doorU = Math.min(1, u / 0.35);
      const moveU = u <= 0.35 ? 0 : (u - 0.35) / 0.65;
      placeST(lerp(ROLLOUT_X, BUILD_X, ease(moveU)));
      setBayA(true, ease(doorU), 1);       // west door opens first; DecksA/WeldersA stay at DecksRetract 1.0
      craneOverST(hookMax);                // hook stays raised until st_enter is done
    } else if (phase === 'cradle_lower') {
      if (SU && SU.stSetArmPose) SU.stSetArmPose('open');
      placeST(BUILD_X);
      setBayA(true, 1, 1);
      if (BST) {
        if (BST.T && BST.T.booster) BST.T.booster.visible = false;
        if (BST.T && BST.T.cradle) BST.T.cradle.visible = true;
        if (BST.attachCradle && SU && SU.T) BST.attachCradle(SU.T.root);
        if (BST.setCollar) BST.setCollar(1);
      }
      setStacked(0);
      // Hook lowers onto the seated cradle's lift point (bottom at CRADLE_LIFT_Y 5.65). It never goes to the floor.
      // DecksA is already at DecksRetract 1.0 from st_enter; do not push the key past 1.0.
      craneOverST(lerp(hookMax, hookCradle, k));
    } else if (phase === 'stack') {
      placeST(BUILD_X);
      if (SU && SU.stSetArmPose) SU.stSetArmPose('open');
      if (BST && BST.T && BST.T.cradle) BST.T.cradle.visible = true;
      if (BST && BST.setCollar) BST.setCollar(1);
      setBayA(true, 1, 1);
      // Hook visits each section's place height, starting from the cradle lift point and ending at
      // the designed section-12 hook point (−0.05).
      const t = k * 11;
      setStacked(Math.round(t));
      const i0 = Math.floor(t), i1 = Math.min(11, i0 + 1), f = t - i0;
      craneOverST(lerp(hookYForStacked(i0), hookYForStacked(i1), f));
    } else if (phase === 'collar_close') {
      placeST(BUILD_X);
      setBayA(true, 1, 1);
      if (BST && BST.T && BST.T.cradle) BST.T.cradle.visible = true;
      if (BST && BST.setCollar) BST.setCollar(lerp(1, 0, k));
      setStacked(11);
      craneOverST(hookMax);
    } else if (phase === 'arms_loaded') {
      placeST(BUILD_X);
      setBayA(true, 1, 1);
      if (BST && BST.setCollar) BST.setCollar(0);
      if (SU && SU.stSetArmPose) SU.stSetArmPose('loaded');
      setStacked(11);
      craneOverST(hookMax);
    } else if (phase === 'rollout') {
      if (SU && SU.stSetArmPose) SU.stSetArmPose('loaded');
      if (BST && BST.setCollar) BST.setCollar(0);
      setStacked(11);
      setBayA(true, 1, 1);                 // BuildStackA stays hidden for the drive-out; door stays open
      placeST(lerp(BUILD_X, ROLLOUT_X, k));
      craneOverST(hookMax);
      setStagingPose({ slew: SLEW_LANE, trolley: TROLLEY_LANE, hoistH: RIG_Y1, rigY: RIG_Y1, followHook: true });
    } else if (phase === 'takeover' || phase === 'done') {
      if (SU && SU.stSetArmPose) SU.stSetArmPose('loaded');
      if (BST && BST.setCollar) BST.setCollar(0);
      setStacked(11);
      setBayA(true, 1, 1);
      placeST(lerp(ROLLOUT_X, PICKUP_X, ease(Math.min(1, k / 0.25))));
      const u2 = k <= 0.25 ? 0 : (k - 0.25) / 0.75;
      const sl = lerp(SLEW_LANE, SLEW_STAND, ease(u2));
      const tr = lerp(TROLLEY_LANE, TROLLEY_STAND, ease(u2));
      const ry = u2 < 0.5 ? lerp(RIG_Y1, RIG_Y0, ease(u2 / 0.5)) : lerp(RIG_Y0, RIG_Y1, ease((u2 - 0.5) / 0.5));
      setStagingPose({ slew: sl, trolley: tr, hoistH: ry, rigY: ry, followHook: true });
    }
  }

  function tick(dt) {
    if (!T.driving || !T.ready) return info();
    if (T.phase === 'done' || T.phase === 'idle') return info();
    const dur = DUR[T.phase] || 1;
    T.u = Math.min(1, T.u + Math.max(0, dt) / dur);
    applyPhase(T.phase, T.u);
    if (T.u >= 1) {
      const i = PHASES.indexOf(T.phase);
      const next = PHASES[i + 1];
      if (!next || next === 'idle') { T.phase = 'done'; T.u = 1; }
      else { T.phase = next; T.u = 0; applyPhase(T.phase, 0); }
    }
    return info();
  }

  function info() {
    const st = countMesh(T.staging);
    const se = countMesh(T.sections);
    const hallMesh = T.hall ? countMesh(T.hall) : null;
    const shownSecs = SEC_NAMES.filter((n) => T.secs[n] && T.secs[n].visible);
    return {
      ready: T.ready, failed: T.failed, shown: T.shown, driving: T.driving,
      wanted: !!(T.dep && hallStackWanted(T.dep.QD, T.dep.bayLv)),
      phase: T.phase, u: +T.u.toFixed(4),
      url: STAGING_URL, md5: STAGING_MD5, sectionsUrl: SECTIONS_URL, sectionsMd5: SECTIONS_MD5,
      offset: { ...OFFSET }, laneX: LANE_X, laneZ: LANE_Z, buildX: BUILD_X, rolloutX: ROLLOUT_X, pickupX: PICKUP_X, stY: ST_Y,
      staging: st, sections: se, hall: hallMesh,
      nodes: {
        slew: !!T.slew, trolley: !!T.trolley, hoist: !!T.hoist, rig: !!T.rig, stand: !!T.stand,
        secN: Object.keys(T.secs).length, shownSecs,
        crane: hallCrane && hallCrane.nodes,
      },
      pose: T.slew && T.trolley && T.hoist && T.rig ? {
        slewDeg: +(T.slew.rotation.y * 180 / Math.PI).toFixed(2),
        trolleyX: +T.trolley.position.x.toFixed(3),
        hoistTy: +T.hoist.position.y.toFixed(3),
        hoistSy: +T.hoist.scale.y.toFixed(3),
        rig: T.rig.position.toArray().map((v) => +v.toFixed(3)),
      } : null,
      hallCrane: hallCrane.get(),
      hallCraneKind: hallCrane.kind,
      hallCraneRanges: hallCrane.ranges || null,
      hallPose: hallPose(),
      stacked: stackedCount(),
    };
  }

  function driving() { return !!T.driving; }

  return {
    T, get hallCrane() { return hallCrane; },
    load, sync, bindHall, show, play, stop, goto, tick, info, driving,
    setStagingPose, setStacked, attachSections, placeST, setBayA, hallPose, liveDeckMorphs, hookDropPose,
    wanted: hallStackWanted,
    consts: {
      STAGING_URL, STAGING_MD5, SECTIONS_URL, SECTIONS_MD5,
      OFFSET, LANE_X, LANE_Z, BUILD_X, ROLLOUT_X, PICKUP_X, ST_Y,
      SLEW_STAND, SLEW_LANE, TROLLEY_STAND, TROLLEY_LANE, HOIST_HANG,
      RIG_Y0, RIG_Y1, RIG_PARK_Y, SLEW_PIVOT, SEC_NAMES, SEC_SEATS,
      CRANE_FALLBACK, TROLLEY_GIRDER_X, HOOK_ROPE_M,
      HOOK_TROLLEY_Y, HOOK_LEN, HOOK_RAISED_Y, CRADLE_LIFT_Y, HOOK_CRADLE_Y,
      hookYForBottom, sectionTopY, hookYForStacked,
    },
  };
}
