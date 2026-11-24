// Door60 r3 hall-stack sequence (gc/transporter). Staging set + booster sections 02–12.
// Off unless ?hallstack=1|play AND Shipyard Bay / hall is Lv30. Lv1–19 and Lv20 stay as on main.
// The door60 Lv30 hall (raised west door + movable crane) is not delivered; do not fake hall art.
// Hall crane is an abstract { trolleyX, hoistDz } interface with a stub that stores state only.
// Placement: r3 is pad-local (Staging_R3_Root at origin, Shipyard_HB01 empty at blender (160,0,0)).
// Game pad is at x=640, hall at x=800 (same 160 m). World = pad-local + (640, 0, 0). Lane z is
// blender y=8 → glTF z=-8 (west-door centre), not PATH_Z=-13 (current pad↔bay crawler road).

export const STAGING_URL = '../dev/models/staging_set_door60r3_5ef88724.glb?v=5ef88724';
export const STAGING_MD5 = '5ef887249b8e15f87e207728eddaaddb';
export const SECTIONS_URL = '../dev/models/booster_sections_hr3_door60r3_e4cad380.glb?v=e4cad380';
export const SECTIONS_MD5 = 'e4cad3808f0807e75abfb503f5e0fa5b';

export const OFFSET = { x: 640, y: 0, z: 0 };   // derived: r3 pad origin 0 / hall 160 vs game pad 640 / hall 800
export const LANE_Z = -8;                        // west-door / hall-stack lane (glTF)
export const BUILD_X = 800;                      // r3 build spot pad-local 160
export const ROLLOUT_X = 700;                    // r3 rollout end pad-local 60 (also CFG.shipyardCrawlerStopX)
export const PICKUP_X = 726;                     // hook over lane P: pad-local 86
export const ST_Y = -0.45;                       // same as SU.idle (Ship_Seat is 0.45)

export const SLEW_STAND = 0;                     // radians; jib +X over the stand Q
export const SLEW_LANE = 56.3 * Math.PI / 180;   // over the ST lane P
export const TROLLEY_STAND = 24.0;
export const TROLLEY_LANE = 43.3;
export const HOIST_HANG = 97.7;                  // rope top: T.y = h, S.y = 97.7 − h
export const RIG_Y0 = 0;
export const RIG_Y1 = 10.5;                      // driven range; authored park is 11.8
export const RIG_PARK_Y = 11.8;
export const SLEW_PIVOT = { x: 62, y: 0, z: 28 }; // pad-local, under Staging_R3_Root

export const SEC_NAMES = Array.from({ length: 11 }, (_, i) => `HR3_Sec${String(i + 2).padStart(2, '0')}`);
export const SEC_SEATS = Array.from({ length: 11 }, (_, i) => 4.5 * (i + 1)); // 4.5 … 49.5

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

export function createHallCraneStub() {
  const s = { trolleyX: 0, hoistDz: 0 };
  return {
    kind: 'stub',
    setTrolleyX(x) { s.trolleyX = +x; },
    setHoistDz(dz) { s.hoistDz = +dz; },
    set(p) {
      if (!p) return s;
      if (p.trolleyX != null) s.trolleyX = +p.trolleyX;
      if (p.hoistDz != null) s.hoistDz = +p.hoistDz;
      return { ...s, kind: 'stub' };
    },
    get() { return { trolleyX: s.trolleyX, hoistDz: s.hoistDz, kind: 'stub' }; },
  };
}

export function hookXZ(slew, trolleyX) {
  const c = Math.cos(slew), si = Math.sin(slew);
  return { x: SLEW_PIVOT.x + trolleyX * c, z: SLEW_PIVOT.z - trolleyX * si };
}

export function createHallStack(THREE) {
  const hallCrane = createHallCraneStub();
  const T = {
    ready: false, failed: false, loading: 0, shown: false, driving: false,
    staging: null, sections: null, secs: {},
    mast: null, slew: null, trolley: null, hoist: null, rig: null, stand: null,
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

  function placeST(x, z = LANE_Z) {
    const SU = T.dep && T.dep.SU;
    if (SU && SU.place) SU.place(x, ST_Y, z);
    else if (SU && SU.T && SU.T.root) SU.T.root.position.set(x, ST_Y, z);
    if (SU && SU.T && SU.T.root) SU.T.root.rotation.y = 0;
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
    // Park over the stand, rig raised (authored park height). Stand mesh stays fixed.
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

  function unload(scene) {
    stop();
    if (T.staging && T.staging.parent) T.staging.parent.remove(T.staging);
    if (T.sections && T.sections.parent) T.sections.parent.remove(T.sections);
    T.staging = T.sections = null;
    T.mast = T.slew = T.trolley = T.hoist = T.rig = T.stand = null;
    T.secs = {};
    T.ready = false;
    T.shown = false;
    T.loading = 0;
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

  function sync(opts) {
    const dep = opts || {};
    T.dep = dep;
    const QD = dep.QD, lv = dep.bayLv, loader = dep.loader, scene = dep.scene;
    T.autoPlay = !!(QD && QD.get && QD.get('hallstack') === 'play');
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

  // ---- sequence ----------------------------------------------------------
  // ST in arms Open → stub hall crane lowers empty r6 cradle (collar open) →
  // sections 2–12 stack → collar close → arms Loaded → roll out west door
  // (door height unchanged) → staging crane takes over at the fixed stand.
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
    hallCrane.set({ trolleyX: 0, hoistDz: 28.15 }); // empty cradle hung (state only; no hall mesh)
    return info();
  }

  function stop() {
    T.driving = false;
    T.phase = 'idle';
    T.u = 0;
    setStacked(0);
    if (T.sections) T.sections.visible = false;
    if (T.ready) setStagingPose({ slew: SLEW_STAND, trolley: TROLLEY_STAND, hoistH: RIG_PARK_Y, rigY: RIG_PARK_Y, followHook: true });
    hallCrane.set({ trolleyX: 0, hoistDz: 0 });
  }

  function goto(phase, u) {
    if (!PHASES.includes(phase)) return info();
    if (phase === 'idle') { stop(); return info(); }
    if (!T.driving) play();
    T.phase = phase;
    T.u = u == null ? 1 : Math.max(0, Math.min(1, +u));
    applyPhase(T.phase, T.u);
    if (phase === 'done') T.driving = true; // stay in the final pose until stop()
    return info();
  }

  function applyPhase(phase, u) {
    const SU = T.dep && T.dep.SU, BST = T.dep && T.dep.BST;
    const k = ease(u);
    attachSections(SU && SU.T && SU.T.root);
    if (T.sections) T.sections.visible = true;

    if (phase === 'st_enter') {
      if (SU && SU.stSetArmPose) SU.stSetArmPose('open');
      if (BST && BST.T && BST.T.cradle) BST.T.cradle.visible = false;
      if (BST && BST.setCollar) BST.setCollar(0);
      setStacked(0);
      placeST(lerp(ROLLOUT_X, BUILD_X, k));
      hallCrane.set({ trolleyX: 0, hoistDz: 28.15 });
    } else if (phase === 'cradle_lower') {
      if (SU && SU.stSetArmPose) SU.stSetArmPose('open');
      placeST(BUILD_X);
      if (BST) {
        if (BST.T && BST.T.booster) BST.T.booster.visible = false;
        if (BST.T && BST.T.cradle) BST.T.cradle.visible = true;
        if (BST.attachCradle && SU && SU.T) BST.attachCradle(SU.T.root);
        if (BST.setCollar) BST.setCollar(1); // empty r6 cradle, collar open
      }
      setStacked(0);
      hallCrane.set({ trolleyX: 0, hoistDz: lerp(28.15, 0, k) });
    } else if (phase === 'stack') {
      placeST(BUILD_X);
      if (SU && SU.stSetArmPose) SU.stSetArmPose('open');
      if (BST && BST.T && BST.T.cradle) BST.T.cradle.visible = true;
      if (BST && BST.setCollar) BST.setCollar(1);
      setStacked(Math.round(lerp(0, 11, k)));
      hallCrane.set({ trolleyX: 0, hoistDz: 0 });
    } else if (phase === 'collar_close') {
      placeST(BUILD_X);
      if (BST && BST.T && BST.T.cradle) BST.T.cradle.visible = true;
      if (BST && BST.setCollar) BST.setCollar(lerp(1, 0, k));
      setStacked(11);
    } else if (phase === 'arms_loaded') {
      placeST(BUILD_X);
      if (BST && BST.setCollar) BST.setCollar(0);
      if (SU && SU.stSetArmPose) SU.stSetArmPose('loaded');
      setStacked(11);
    } else if (phase === 'rollout') {
      if (SU && SU.stSetArmPose) SU.stSetArmPose('loaded');
      if (BST && BST.setCollar) BST.setCollar(0);
      setStacked(11);
      placeST(lerp(BUILD_X, ROLLOUT_X, k));
      // rig parked raised on the lane so the ST can roll under it; door height is not changed
      setStagingPose({ slew: SLEW_LANE, trolley: TROLLEY_LANE, hoistH: RIG_Y1, rigY: RIG_Y1, followHook: true });
    } else if (phase === 'takeover' || phase === 'done') {
      if (SU && SU.stSetArmPose) SU.stSetArmPose('loaded');
      if (BST && BST.setCollar) BST.setCollar(0);
      setStacked(11);
      // roll to P (under the lane hook) then the staging crane slews the hook to the stand
      const u1 = Math.min(1, k / 0.25);
      const u2 = k <= 0.25 ? 0 : (k - 0.25) / 0.75;
      placeST(lerp(ROLLOUT_X, PICKUP_X, ease(u1)));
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
    const shownSecs = SEC_NAMES.filter((n) => T.secs[n] && T.secs[n].visible);
    return {
      ready: T.ready, failed: T.failed, shown: T.shown, driving: T.driving,
      wanted: !!(T.dep && hallStackWanted(T.dep.QD, T.dep.bayLv)),
      phase: T.phase, u: +T.u.toFixed(4),
      url: STAGING_URL, md5: STAGING_MD5, sectionsUrl: SECTIONS_URL, sectionsMd5: SECTIONS_MD5,
      offset: { ...OFFSET }, laneZ: LANE_Z, buildX: BUILD_X, rolloutX: ROLLOUT_X, pickupX: PICKUP_X,
      staging: st, sections: se,
      nodes: {
        slew: !!T.slew, trolley: !!T.trolley, hoist: !!T.hoist, rig: !!T.rig, stand: !!T.stand,
        secN: Object.keys(T.secs).length, shownSecs,
      },
      pose: T.slew && T.trolley && T.hoist && T.rig ? {
        slewDeg: +(T.slew.rotation.y * 180 / Math.PI).toFixed(2),
        trolleyX: +T.trolley.position.x.toFixed(3),
        hoistTy: +T.hoist.position.y.toFixed(3),
        hoistSy: +T.hoist.scale.y.toFixed(3),
        rig: T.rig.position.toArray().map((v) => +v.toFixed(3)),
      } : null,
      hallCrane: hallCrane.get(),
      stacked: stackedCount(),
    };
  }

  function driving() { return !!T.driving; }

  return {
    T, hallCrane, load, sync, show, unload, play, stop, goto, tick, info, driving,
    setStagingPose, setStacked, attachSections, placeST,
    wanted: hallStackWanted,
    consts: {
      STAGING_URL, STAGING_MD5, SECTIONS_URL, SECTIONS_MD5,
      OFFSET, LANE_Z, BUILD_X, ROLLOUT_X, PICKUP_X, ST_Y,
      SLEW_STAND, SLEW_LANE, TROLLEY_STAND, TROLLEY_LANE, HOIST_HANG,
      RIG_Y0, RIG_Y1, RIG_PARK_Y, SLEW_PIVOT, SEC_NAMES, SEC_SEATS,
    },
  };
}
