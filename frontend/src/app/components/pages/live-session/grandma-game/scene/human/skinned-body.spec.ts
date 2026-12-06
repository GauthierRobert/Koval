import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { bodyParts } from './body-parts';
import { BONE_NAMES, BonePose, SkinnedBody, straightPose } from './skinned-body';

/** A seated rider: knees and elbows bent, as the rigs bind them. */
function ridingPose(): BonePose {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const pose = {} as BonePose;
  const set = (name: keyof BonePose, from: THREE.Vector3, to: THREE.Vector3) =>
    (pose[name] = { from, to });
  set('pelvis', v(0, 1, 0.27), v(0, 1.15, 0.06));
  set('chest', v(0, 1.15, 0.06), v(0, 1.36, -0.22));
  set('neck', v(0, 1.38, -0.22), v(0, 1.45, -0.3));
  set('head', v(0, 1.45, -0.3), v(0, 1.65, -0.3));
  for (const s of [1, -1]) {
    const k = s === 1 ? 'R' : 'L';
    set(`thigh${k}`, v(s * 0.09, 1, 0.27), v(s * 0.1, 0.75, -0.1));
    set(`shin${k}`, v(s * 0.1, 0.75, -0.1), v(s * 0.11, 0.35, 0.05));
    set(`foot${k}`, v(s * 0.11, 0.35, 0.05), v(s * 0.11, 0.3, -0.09));
    set(`upperArm${k}`, v(s * 0.17, 1.33, -0.2), v(s * 0.19, 1.12, -0.38));
    set(`forearm${k}`, v(s * 0.19, 1.12, -0.38), v(s * 0.2, 0.95, -0.58));
    set(`hand${k}`, v(s * 0.2, 0.95, -0.58), v(s * 0.2, 0.93, -0.67));
  }
  return pose;
}

const parts = () =>
  bodyParts(
    { girth: 1, hips: 1, waist: 1, chest: 1, shoulders: 1, muscle: 1 },
    { shortsTo: 0.7, sleeveTo: 0.6, sockHeight: 0.25, gloves: true, legs: 'skin' },
  );
const slots = () =>
  Object.fromEntries(
    ['top', 'hem', 'bottom', 'sleeve', 'skin', 'legwear', 'sock', 'shoe', 'glove'].map((n) => [
      n,
      new THREE.MeshBasicMaterial(),
    ]),
  );

describe('SkinnedBody', () => {
  it('straightens the legs and arms without changing any bone length', () => {
    const bind = ridingPose();
    const straight = straightPose(bind);
    for (const name of BONE_NAMES) {
      expect(straight[name].from.distanceTo(straight[name].to)).toBeCloseTo(
        bind[name].from.distanceTo(bind[name].to),
        6,
      );
    }
    const thigh = straight.thighR.to.clone().sub(straight.thighR.from).normalize();
    const shin = straight.shinR.to.clone().sub(straight.shinR.from).normalize();
    expect(thigh.dot(shin)).toBeCloseTo(1, 6);
    // The foot follows the ankle.
    expect(straight.footR.from.distanceTo(straight.shinR.to)).toBeCloseTo(0, 6);
  });

  it('builds one skinned mesh with valid weights and every vertex near the body', () => {
    const root = new THREE.Group();
    const body = new SkinnedBody(root, ridingPose(), parts(), slots());
    const geo = body.mesh.geometry;
    const pos = geo.attributes['position'];
    const weights = geo.attributes['skinWeight'];
    expect(pos.count).toBeGreaterThan(1000);
    for (let i = 0; i < pos.count; i++) {
      expect(Number.isFinite(pos.getX(i) + pos.getY(i) + pos.getZ(i))).toBe(true);
      // A seated adult fits in a 1.2 m box around the saddle.
      expect(Math.abs(pos.getX(i))).toBeLessThan(0.6);
      expect(pos.getY(i)).toBeGreaterThan(0.1);
      expect(pos.getY(i)).toBeLessThan(1.8);
      const w = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i);
      expect(w).toBeCloseTo(1, 5);
    }
    // Every material slot used by the parts gets a draw group.
    expect(geo.groups.length).toBe(9);
  });

  it('follows the joints when posed', () => {
    const root = new THREE.Group();
    const bind = ridingPose();
    const body = new SkinnedBody(root, bind, parts(), slots());
    const moved = ridingPose();
    moved.shinR.to.add(new THREE.Vector3(0, 0.05, -0.05));
    body.pose(moved);
    const shin = body.bones.shinR;
    expect(shin.position.distanceTo(moved.shinR.from)).toBeCloseTo(0, 6);
    const dir = new THREE.Vector3(0, 1, 0).applyQuaternion(shin.quaternion);
    const want = moved.shinR.to.clone().sub(moved.shinR.from).normalize();
    expect(dir.dot(want)).toBeCloseTo(1, 6);
  });
});
