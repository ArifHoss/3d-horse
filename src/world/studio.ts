/**
 * Studio mode: the same horse, presented the way the prototype references are
 * — seamless light backdrop, soft three-point light, long lens, and a set of
 * preset camera positions that match those reference angles.
 */

import * as THREE from "three";

export interface StudioPreset {
  id: string;
  label: string;
  camera: [number, number, number];
  target: [number, number, number];
}

export const STUDIO_PRESETS: StudioPreset[] = [
  { id: "side", label: "Side", camera: [0.05, 1.02, 6.3], target: [0.05, 0.98, 0] },
  { id: "front34", label: "Front ¾", camera: [3.4, 1.25, 4.6], target: [0.05, 0.98, 0] },
  { id: "front", label: "Front", camera: [6.2, 1.1, 0.25], target: [0.1, 0.98, 0] },
  { id: "rear34", label: "Rear ¾", camera: [-3.5, 1.3, 3.9], target: [-0.2, 0.98, 0] },
  { id: "head", label: "Head", camera: [1.95, 1.62, 1.15], target: [1.02, 1.6, 0] },
  { id: "leg", label: "Leg", camera: [1.05, 0.55, 1.5], target: [0.5, 0.42, 0] },
];

export class Studio {
  readonly group = new THREE.Group();
  private key: THREE.DirectionalLight;
  private fill: THREE.DirectionalLight;
  private rim: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private floor: THREE.Mesh;
  private backdrop: THREE.Mesh;
  private prevBackground: THREE.Color | THREE.Texture | null = null;
  private prevFog: THREE.Fog | THREE.FogExp2 | null = null;
  private prevLights: THREE.Light[] = [];
  private scene: THREE.Scene;
  visible = false;

  constructor(scene: THREE.Scene, extraLights: THREE.Light[]) {
    this.scene = scene;
    this.prevLights = extraLights;

    // seamless backdrop: a large sphere lit softly, so no horizon shows
    const bd = new THREE.Mesh(
      new THREE.SphereGeometry(60, 32, 24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color("#d8d8d8"), side: THREE.BackSide }),
    );
    this.backdrop = bd;
    this.group.add(bd);

    // a soft floor for the contact shadow
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: new THREE.Color("#cfcfcf"), roughness: 0.95, metalness: 0 }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.group.add(this.floor);

    this.hemi = new THREE.HemisphereLight(0xf4f6ff, 0xb9b2a6, 0.75);
    this.key = new THREE.DirectionalLight(0xfff6ea, 2.3);
    this.key.position.set(-3.6, 5.2, 4.2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    const sc = this.key.shadow.camera;
    sc.left = -2.6;
    sc.right = 2.6;
    sc.top = 2.8;
    sc.bottom = -1.6;
    sc.near = 1;
    sc.far = 16;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 3;

    this.fill = new THREE.DirectionalLight(0xe8eeff, 0.55);
    this.fill.position.set(4.5, 2.6, 3.5);
    this.rim = new THREE.DirectionalLight(0xffffff, 0.9);
    this.rim.position.set(-2.5, 3.0, -5.0);

    this.group.add(this.hemi, this.key, this.fill, this.rim);
    this.group.visible = false;
    scene.add(this.group);
  }

  setVisible(on: boolean) {
    this.visible = on;
    this.group.visible = on;
    for (const l of this.prevLights) l.visible = !on;
    if (on) {
      this.prevBackground = this.scene.background;
      this.prevFog = this.scene.fog;
      this.scene.background = null;
      this.scene.fog = null;
    } else {
      this.scene.background = this.prevBackground;
      this.scene.fog = this.prevFog;
    }
  }
}
