import * as THREE from 'three';

/**
 * Detailed bicycles built from primitives: tube frame, spoked wheels with tyres and deep
 * rims, drivetrain, cockpit. Forward is -Z, up is +Y, origin on the ground between the
 * wheels. Two builds: a carbon road bike and a Dutch city bike with basket and mudguards.
 */

export const UP = new THREE.Vector3(0, 1, 0);
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface Materials {
  paint: THREE.Material;
  dark: THREE.Material;
  chrome: THREE.Material;
  tyre: THREE.Material;
  rim: THREE.Material;
  accent: THREE.Material;
}

export function standard(
  color: number,
  roughness = 0.6,
  metalness = 0,
  extra: THREE.MeshStandardMaterialParameters = {},
) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
}

/** A tapered tube between two points. */
export function tube(
  a: THREE.Vector3,
  b: THREE.Vector3,
  r1: number,
  r2: number,
  material: THREE.Material,
  seg = 10,
) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const geo = new THREE.CylinderGeometry(r2, r1, dir.length(), seg);
  geo.translate(0, dir.length() / 2, 0);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(a);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  return mesh;
}

export interface BikeGeometry {
  wheelRadius: number;
  wheelbase: number;
  bb: THREE.Vector3;
  crank: number;
  saddle: THREE.Vector3;
  /** Where the hands hold the bars (right side; left is mirrored). */
  grip: THREE.Vector3;
}

export interface BuiltBike {
  root: THREE.Group;
  wheels: THREE.Group[];
  crankset: THREE.Group;
  pedals: THREE.Object3D[];
  geometry: BikeGeometry;
}

function wheel(radius: number, m: Materials, deep: boolean, spokes: number): THREE.Group {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(radius - 0.014, 0.016, 10, 48), m.tyre);
  tyre.rotation.y = Math.PI / 2;
  const rimDepth = deep ? 0.055 : 0.022;
  const rim = new THREE.Mesh(
    new THREE.RingGeometry(radius - 0.03 - rimDepth, radius - 0.026, 48),
    m.rim,
  );
  rim.rotation.y = Math.PI / 2;
  (rim.material as THREE.Material).side = THREE.DoubleSide;
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.1, 12), m.chrome);
  hub.rotation.z = Math.PI / 2;
  g.add(tyre, rim, hub);
  const spokeGeo = new THREE.CylinderGeometry(0.0022, 0.0022, radius - 0.04 - rimDepth, 4);
  spokeGeo.translate(0, (radius - 0.04 - rimDepth) / 2, 0);
  for (let i = 0; i < spokes; i++) {
    const s = new THREE.Mesh(spokeGeo, m.chrome);
    s.rotation.x = (i / spokes) * Math.PI * 2;
    s.position.x = i % 2 ? 0.03 : -0.03;
    s.rotation.z = i % 2 ? -0.08 : 0.08;
    g.add(s);
  }
  return g;
}

function crankset(
  geo: BikeGeometry,
  m: Materials,
  ring: number,
): { group: THREE.Group; pedals: THREE.Object3D[] } {
  const group = new THREE.Group();
  group.position.copy(geo.bb);
  const chainring = new THREE.Mesh(new THREE.CylinderGeometry(ring, ring, 0.006, 40), m.chrome);
  chainring.rotation.z = Math.PI / 2;
  chainring.position.x = 0.055;
  group.add(chainring);
  const pedals: THREE.Object3D[] = [];
  [1, -1].forEach((side, i) => {
    const arm = new THREE.Group();
    arm.rotation.x = i * Math.PI;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.018, geo.crank, 0.03), m.dark);
    bar.position.set(side * 0.075, geo.crank / 2, 0);
    const pedal = new THREE.Object3D();
    pedal.position.set(side * 0.11, geo.crank, 0);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.018, 0.09), m.dark);
    pedal.add(body);
    arm.add(bar, pedal);
    group.add(arm);
    pedals.push(pedal);
  });
  return { group, pedals };
}

export function roadBike(m: Materials): BuiltBike {
  const geo: BikeGeometry = {
    wheelRadius: 0.34,
    wheelbase: 1.0,
    bb: v3(0, 0.27, 0.09),
    crank: 0.17,
    saddle: v3(0, 0.975, 0.3),
    grip: v3(0.2, 0.93, -0.6),
  };
  const root = new THREE.Group();
  const rearAxle = v3(0, 0.34, 0.5);
  const frontAxle = v3(0, 0.34, -0.5);
  const seatTop = v3(0, 0.79, 0.245);
  const headTop = v3(0, 0.84, -0.43);
  const headBottom = v3(0, 0.67, -0.47);
  const p = m.paint;
  root.add(
    tube(geo.bb, headBottom, 0.026, 0.024, p),
    tube(geo.bb, seatTop, 0.022, 0.02, p),
    tube(seatTop, headTop, 0.018, 0.02, p),
    tube(headBottom, headTop, 0.025, 0.025, p),
    tube(v3(0, 0.9, 0.29), seatTop, 0.013, 0.013, m.dark),
  );
  for (const x of [-0.055, 0.055]) {
    const axle = rearAxle.clone().setX(x);
    root.add(
      tube(geo.bb.clone().setX(x * 0.6), axle, 0.012, 0.01, p),
      tube(seatTop.clone().setX(x * 0.4), axle, 0.01, 0.01, p),
    );
    root.add(tube(headBottom.clone().setX(x * 0.5), frontAxle.clone().setX(x), 0.016, 0.01, p));
  }
  // Cockpit: stem, tops, drops, hoods.
  const stemEnd = v3(0, 0.87, -0.55);
  root.add(tube(headTop, stemEnd, 0.014, 0.014, m.dark));
  const tops = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.42, 10), m.dark);
  tops.rotation.z = Math.PI / 2;
  tops.position.copy(stemEnd);
  root.add(tops);
  for (const s of [-1, 1]) {
    const drop = new THREE.Mesh(
      new THREE.TorusGeometry(0.075, 0.012, 8, 16, Math.PI * 1.15),
      m.dark,
    );
    drop.rotation.set(0, Math.PI / 2, Math.PI * 0.45);
    drop.position.set(s * 0.2, 0.8, -0.6);
    const hood = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.05, 4, 8), m.dark);
    hood.rotation.x = Math.PI / 2.3;
    hood.position.set(s * 0.2, 0.9, -0.63);
    root.add(drop, hood);
  }
  const saddle = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), m.dark);
  saddle.scale.set(0.065, 0.022, 0.14);
  saddle.position.copy(geo.saddle).add(v3(0, -0.02, 0));
  const bottle = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.12, 4, 10), m.accent);
  bottle.position
    .copy(geo.bb)
    .lerp(headBottom, 0.45)
    .add(v3(0, 0.05, 0));
  bottle.quaternion.setFromUnitVectors(
    UP,
    new THREE.Vector3().subVectors(headBottom, geo.bb).normalize(),
  );
  root.add(saddle, bottle);

  const wheels = [wheel(geo.wheelRadius, m, true, 20), wheel(geo.wheelRadius, m, true, 18)];
  wheels[0].position.copy(rearAxle);
  wheels[1].position.copy(frontAxle);
  const cs = crankset(geo, m, 0.1);
  root.add(...wheels, cs.group);
  return { root, wheels, crankset: cs.group, pedals: cs.pedals, geometry: geo };
}

/** A sit-up-and-beg Dutch bike: step-through frame, mudguards, chain guard, rack, basket. */
export function dutchBike(
  m: Materials,
  basketMat: THREE.Material,
): BuiltBike & { basket: THREE.Group; rack: THREE.Group } {
  const geo: BikeGeometry = {
    wheelRadius: 0.35,
    wheelbase: 1.12,
    bb: v3(0, 0.29, 0.1),
    crank: 0.16,
    saddle: v3(0, 1.02, 0.34),
    grip: v3(0.27, 1.09, -0.24),
  };
  const root = new THREE.Group();
  const rearAxle = v3(0, 0.35, 0.56);
  const frontAxle = v3(0, 0.35, -0.56);
  const headTop = v3(0, 0.93, -0.44);
  const headBottom = v3(0, 0.74, -0.49);
  const seatTop = v3(0, 0.84, 0.28);
  const low = v3(0, 0.36, -0.12);
  const p = m.paint;
  root.add(
    tube(headBottom, low, 0.026, 0.026, p),
    tube(low, geo.bb, 0.026, 0.026, p),
    tube(v3(0, 0.82, -0.46), v3(0, 0.45, -0.1), 0.02, 0.02, p),
    tube(v3(0, 0.45, -0.1), seatTop.clone().lerp(geo.bb, 0.55), 0.02, 0.02, p),
    tube(geo.bb, seatTop, 0.026, 0.024, p),
    tube(headBottom, headTop, 0.028, 0.028, p),
    tube(seatTop, v3(0, 0.98, 0.33), 0.014, 0.014, m.chrome),
  );
  for (const x of [-0.06, 0.06]) {
    const axle = rearAxle.clone().setX(x);
    root.add(
      tube(geo.bb.clone().setX(x * 0.6), axle, 0.013, 0.011, p),
      tube(seatTop.clone().setX(x * 0.4), axle, 0.012, 0.011, p),
    );
    root.add(tube(headBottom.clone().setX(x * 0.5), frontAxle.clone().setX(x), 0.016, 0.012, p));
  }
  // Swept-back handlebar with cork grips.
  const stemTop = v3(0, 1.1, -0.45);
  root.add(tube(headTop, stemTop, 0.016, 0.016, m.chrome));
  for (const s of [-1, 1]) {
    root.add(tube(stemTop, v3(s * 0.2, 1.1, -0.42), 0.012, 0.012, m.chrome));
    root.add(tube(v3(s * 0.2, 1.1, -0.42), v3(s * 0.28, 1.09, -0.22), 0.012, 0.012, m.chrome));
    root.add(tube(v3(s * 0.27, 1.09, -0.26), v3(s * 0.285, 1.088, -0.16), 0.02, 0.02, m.accent));
  }
  // Sprung leather saddle.
  const saddle = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), m.accent);
  saddle.scale.set(0.11, 0.035, 0.13);
  saddle.position.copy(geo.saddle).add(v3(0, -0.02, 0));
  root.add(saddle);
  for (const s of [-1, 1]) {
    const spring = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.005, 6, 12), m.chrome);
    spring.rotation.x = Math.PI / 2;
    spring.position.set(s * 0.05, 0.97, 0.43);
    root.add(spring);
  }
  // Mudguards and chain guard.
  for (const axle of [rearAxle, frontAxle]) {
    const guard = new THREE.Mesh(
      new THREE.TorusGeometry(geo.wheelRadius + 0.03, 0.028, 6, 30, Math.PI * 0.8),
      p,
    );
    guard.scale.set(1, 1, 0.5);
    guard.rotation.set(0, Math.PI / 2, axle === rearAxle ? Math.PI * 0.12 : Math.PI * 0.08);
    guard.position.copy(axle);
    root.add(guard);
  }
  const chainGuard = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.4, 4, 10), p);
  chainGuard.rotation.x = Math.PI / 2;
  chainGuard.scale.set(0.35, 1, 1);
  chainGuard.position.set(0.07, 0.32, 0.33);
  root.add(chainGuard);
  // Rear rack (grandma's rockets are strapped to it).
  const rack = new THREE.Group();
  rack.position.set(0, 0.78, 0.6);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.015, 0.38), m.chrome);
  rack.add(deck);
  root.add(rack);
  for (const x of [-0.07, 0.07])
    root.add(tube(rearAxle.clone().setX(x), v3(x, 0.77, 0.72), 0.008, 0.008, m.chrome));
  // Front basket, lamp, bell.
  const basket = new THREE.Group();
  basket.position.set(0, 1.0, -0.7);
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.28), basketMat);
  bottom.position.y = -0.11;
  basket.add(bottom);
  for (const [w, d, x, z] of [
    [0.36, 0.02, 0, -0.14],
    [0.36, 0.02, 0, 0.14],
    [0.02, 0.28, -0.18, 0],
    [0.02, 0.28, 0.18, 0],
  ]) {
    const side = new THREE.Mesh(new THREE.BoxGeometry(w, 0.22, d), basketMat);
    side.position.set(x, 0, z);
    basket.add(side);
  }
  root.add(basket, tube(v3(0, 0.9, -0.55), v3(0, 0.88, -0.62), 0.01, 0.01, m.chrome));
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 0.06, 12), m.chrome);
  lamp.rotation.x = Math.PI / 2;
  lamp.position.set(0, 0.62, -0.62);
  const bell = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    m.chrome,
  );
  bell.position.set(0.16, 1.12, -0.42);
  root.add(lamp, bell);

  const wheels = [wheel(geo.wheelRadius, m, false, 32), wheel(geo.wheelRadius, m, false, 32)];
  wheels[0].position.copy(rearAxle);
  wheels[1].position.copy(frontAxle);
  const cs = crankset(geo, m, 0.09);
  root.add(...wheels, cs.group);
  return { root, wheels, crankset: cs.group, pedals: cs.pedals, geometry: geo, basket, rack };
}
