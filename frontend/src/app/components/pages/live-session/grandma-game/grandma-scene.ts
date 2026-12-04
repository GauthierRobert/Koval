import * as THREE from 'three';
import { GrandmaMood } from './grandma-race';
import {
  buildGrandma,
  buildHouse,
  buildRider,
  buildTree,
  buildWindmill,
  GrandmaModel,
  mat,
  RiderModel,
} from './grandma-models';

export interface SceneFrame {
  /** Metres the rider leads grandma by (negative = she is ahead). */
  gap: number;
  /** Rider speed in m/s, drives scenery scroll and pedalling. */
  speed: number;
  mood: GrandmaMood;
}

const WORLD_BACK = 20;
const WORLD_LENGTH = 140;
const WHEEL_RADIUS = 0.35;

/** Owns the Three.js renderer, scene graph and per-frame animation. */
export class GrandmaScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  private readonly rider: RiderModel;
  private readonly grandma: GrandmaModel;
  private readonly scenery: THREE.Object3D[] = [];
  private readonly windmillBlades: THREE.Group[] = [];
  private readonly headAnchor = new THREE.Vector3();
  private grandmaZ = 0;
  private boost = 0;
  private time = 0;
  private crank = 0;
  private width = 1;
  private height = 1;

  constructor(host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    host.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color(0x9fd3ff);
    this.scene.fog = new THREE.Fog(0x9fd3ff, 30, 90);
    this.camera.position.set(5, 2.8, 7.5);
    this.camera.lookAt(-0.5, 1, -4);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x4a7c3a, 1.6));
    const sun = new THREE.DirectionalLight(0xfff2cc, 1.8);
    sun.position.set(8, 15, 6);
    this.scene.add(sun);

    this.buildGround();
    this.buildScenery();

    this.rider = buildRider();
    this.rider.root.position.x = 0.9;
    this.grandma = buildGrandma();
    this.grandma.root.position.x = -1.1;
    this.scene.add(this.rider.root, this.grandma.root);
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  render(dt: number, frame: SceneFrame): void {
    this.time += dt;
    const travel = frame.speed * dt;
    this.scrollScenery(travel);
    this.animateBike(this.rider, travel);
    this.animateGrandma(dt, travel, frame);
    this.windmillBlades.forEach((b) => (b.rotation.x += dt * 0.8));
    this.renderer.render(this.scene, this.camera);
  }

  /** Grandma's head position in CSS pixels, for the speech bubble overlay. */
  grandmaHeadOnScreen(): { x: number; y: number } | null {
    this.headAnchor.set(this.grandma.root.position.x, 2.2, this.grandma.root.position.z);
    this.headAnchor.project(this.camera);
    if (this.headAnchor.z > 1) return null;
    return {
      x: ((this.headAnchor.x + 1) / 2) * this.width,
      y: ((1 - this.headAnchor.y) / 2) * this.height,
    };
  }

  dispose(): void {
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (Array.isArray(obj.material) ? obj.material : [obj.material]).forEach((m) => m.dispose());
      }
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private buildGround(): void {
    const grass = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat(0x68b04a));
    grass.rotation.x = -Math.PI / 2;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 200), mat(0x4a4a52));
    road.rotation.x = -Math.PI / 2;
    road.position.y = 0.01;
    this.scene.add(grass, road);

    const stripeMat = mat(0xffffff);
    for (let z = -WORLD_LENGTH + WORLD_BACK; z < WORLD_BACK; z += 4) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 1.8), stripeMat);
      stripe.position.set(0, 0.02, z);
      this.addScenery(stripe);
    }
  }

  private buildScenery(): void {
    const houseColors = [0xfefcbf, 0xfbd38d, 0xbee3f8, 0xfed7e2];
    const tulipColors = [0xe53e3e, 0xecc94b, 0xed64a6, 0xffffff];
    for (let i = 0; i < 28; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = WORLD_BACK - (i / 28) * WORLD_LENGTH;
      const pick = i % 7;
      let obj: THREE.Object3D;
      if (pick === 3) {
        const windmill = buildWindmill();
        windmill.blades.position.x *= -side;
        this.windmillBlades.push(windmill.blades);
        obj = windmill.root;
        obj.position.x = side * (12 + (i % 3) * 3);
      } else if (pick === 5) {
        obj = buildHouse(houseColors[i % houseColors.length]);
        obj.position.x = side * 7.5;
        obj.rotation.y = side * 0.3;
      } else {
        obj = buildTree();
        obj.position.x = side * (4 + (i % 4) * 1.3);
      }
      obj.position.z = z;
      this.addScenery(obj);
    }
    // Tulip field rows on both sides.
    for (let i = 0; i < 60; i++) {
      const tulip = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 5, 4),
        mat(tulipColors[i % tulipColors.length]),
      );
      const side = i % 2 === 0 ? -1 : 1;
      tulip.position.set(side * (2.8 + (i % 3) * 0.35), 0.2, WORLD_BACK - (i / 60) * WORLD_LENGTH);
      this.addScenery(tulip);
    }
  }

  private addScenery(obj: THREE.Object3D): void {
    this.scenery.push(obj);
    this.scene.add(obj);
  }

  private scrollScenery(travel: number): void {
    for (const obj of this.scenery) {
      obj.position.z += travel;
      if (obj.position.z > WORLD_BACK) obj.position.z -= WORLD_LENGTH;
    }
  }

  private animateBike(model: RiderModel | GrandmaModel, travel: number): void {
    model.wheels.forEach((w) => (w.rotation.x -= travel / WHEEL_RADIUS));
    this.crank += travel * 1.4;
    model.legs.forEach((leg, i) => (leg.rotation.x = Math.sin(this.crank + i * Math.PI) * 0.45));
  }

  private animateGrandma(dt: number, travel: number, frame: SceneFrame): void {
    const g = this.grandma;
    // She sits `gap` metres behind the rider; clamp so she stays in frame.
    const targetZ = THREE.MathUtils.clamp(frame.gap, -16, 4);
    this.grandmaZ = THREE.MathUtils.damp(this.grandmaZ, targetZ, 3, dt);
    g.root.position.z = this.grandmaZ;
    this.animateBike(g, travel * 0.9);

    const boosting = frame.mood === 'boosting';
    this.boost = THREE.MathUtils.damp(this.boost, boosting ? 1 : 0, 6, dt);
    const flicker = 0.75 + Math.sin(this.time * 40) * 0.25;
    g.flames.forEach((f) => {
      f.visible = this.boost > 0.05;
      f.scale.set(this.boost, this.boost * flicker * 1.6, this.boost);
    });
    g.body.position.y =
      Math.sin(this.time * 6) * 0.02 + (boosting ? Math.sin(this.time * 50) * 0.015 : 0);

    // Waves at you whenever she is ahead, or after winning.
    const waving = frame.gap < 0 || frame.mood === 'beaten';
    g.wavingArm.rotation.z = waving ? -2.2 + Math.sin(this.time * 10) * 0.5 : 0;
    g.wavingArm.rotation.x = waving ? 0.6 : 0;
  }
}
