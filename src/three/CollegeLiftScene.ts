import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  CameraPresetId,
  FLOOR_HEIGHT,
  FLOORS,
  FloorIndex,
  LightingMode,
  Passenger,
  TelemetrySnapshot,
} from '../simulation/types';
import {
  DynamicLedDisplay,
  createBrushedMetalTexture,
  createBuildingFacadeBannerTexture,
  createConcreteTexture,
  createFloorSignTexture,
  createLabTileTexture,
  createPlazaTexture,
  createTerrazzoTexture,
  createWelcomeBoardTexture,
  createWhiteboardTexture,
  createWoodFloorTexture,
} from './textures';

const SLAB_T = 0.28;
const SHAFT_Z = -0.3;
const SHAFT_HALF_W = 1.75;
const DOOR_Z = 1.22;
const CABIN_H = 2.65;
const CABIN_DOOR_OPEN_DIST = 0.68;

interface FloorVisuals {
  floor: FloorIndex;
  leftDoor: THREE.Mesh;
  rightDoor: THREE.Mesh;
  hallLed: DynamicLedDisplay;
  upBtnMat: THREE.MeshStandardMaterial;
  downBtnMat: THREE.MeshStandardMaterial;
  accentLight: THREE.PointLight;
  hoverStripMat: THREE.MeshBasicMaterial;
}

interface PassengerMesh {
  group: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  lastPhase: string;
}

interface CameraTarget {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}

const PRESETS: Record<Exclude<CameraPresetId, 'CABIN'>, CameraTarget> = {
  HERO: {
    pos: new THREE.Vector3(21.5, 13.6, 31.0),
    look: new THREE.Vector3(4.6, 8.6, 0),
  },
  CUTAWAY: {
    pos: new THREE.Vector3(4.4, 9.0, 31.5),
    look: new THREE.Vector3(4.4, 8.6, 0),
  },
  MACHINE: {
    pos: new THREE.Vector3(6.8, 19.6, 9.2),
    look: new THREE.Vector3(0, 18.6, -0.3),
  },
  TOP: {
    pos: new THREE.Vector3(-15.5, 28.0, 21.5),
    look: new THREE.Vector3(0, 7.6, 0),
  },
};

export interface SceneCallbacks {
  onFloorClick?: (floor: FloorIndex) => void;
  onCabinClick?: () => void;
}

export class CollegeLiftScene {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private callbacks: SceneCallbacks;

  private pmrem: THREE.PMREMGenerator;
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fillLight!: THREE.DirectionalLight;
  private nightBollardLights: THREE.PointLight[] = [];
  private nightBollardMats: THREE.MeshStandardMaterial[] = [];
  private labMonitorMats: THREE.MeshStandardMaterial[] = [];
  private serverLedMats: THREE.MeshStandardMaterial[] = [];
  private lampShadeMats: THREE.MeshStandardMaterial[] = [];
  private shaftAccentMats: THREE.MeshStandardMaterial[] = [];

  private floorVisuals: FloorVisuals[] = [];
  private clickableObjects: THREE.Object3D[] = [];
  private hoveredFloor: FloorIndex | null = null;

  private cabinGroup!: THREE.Group;
  private cabinLeftDoor!: THREE.Mesh;
  private cabinRightDoor!: THREE.Mesh;
  private cabinCeilingMat!: THREE.MeshStandardMaterial;
  private cabinLed!: DynamicLedDisplay;
  private cabinLight!: THREE.PointLight;
  private cabinHitMesh!: THREE.Mesh;

  private counterweightGroup!: THREE.Group;
  private sheaveMesh!: THREE.Group;
  private governorMesh!: THREE.Mesh;
  private motorLedMat!: THREE.MeshStandardMaterial;
  private frontCables: THREE.Mesh[] = [];
  private rearCables: THREE.Mesh[] = [];

  private passengerMeshes = new Map<number, PassengerMesh>();
  private passengersRoot = new THREE.Group();

  private cameraPreset: CameraPresetId = 'HERO';
  private transitionGoal: CameraTarget | null = null;
  private autoOrbit = false;
  private lightingMode: LightingMode = 'DAY';

  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };

  private clockTime = 0;
  private lastCabinY = 0;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: SceneCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#dce9f5');
    this.scene.fog = new THREE.Fog('#dce9f5', 38, 105);

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.15, 220);
    this.camera.position.copy(PRESETS.HERO.pos);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    // Subtle studio reflection map for glass and brushed steel
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = this.pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.copy(PRESETS.HERO.look);
    this.controls.minDistance = 4.2;
    this.controls.maxDistance = 54;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;
    this.controls.addEventListener('start', () => {
      // Let user smoothly interrupt preset transition when dragging
      if (this.cameraPreset !== 'CABIN') {
        this.transitionGoal = null;
      }
    });

    this.buildLighting();
    this.buildCampusEnvironment();
    this.buildBuildingStructure();
    this.buildLiftShaftAndMachinery();
    this.buildLiftCabin();
    this.buildStaircase();
    this.scene.add(this.passengersRoot);

    this.setLightingMode('DAY');

    window.addEventListener('resize', this.handleResize);
    this.renderer.domElement.addEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.handlePointerUp);
  }

  private buildLighting(): void {
    this.hemiLight = new THREE.HemisphereLight('#f0f9ff', '#94a3b8', 0.9);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff7ed', 2.0);
    this.sunLight.position.set(22, 34, 24);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 90;
    const d = 22;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.fillLight = new THREE.DirectionalLight('#bfdbfe', 0.55);
    this.fillLight.position.set(-20, 14, 14);
    this.scene.add(this.fillLight);
  }

  private buildCampusEnvironment(): void {
    const plazaTex = createPlazaTexture();
    const plazaMat = new THREE.MeshStandardMaterial({
      map: plazaTex,
      roughness: 0.88,
      metalness: 0.04,
    });
    const plaza = new THREE.Mesh(new THREE.PlaneGeometry(110, 110), plazaMat);
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.y = -0.06;
    plaza.receiveShadow = true;
    this.scene.add(plaza);

    // Raised architectural podium under building
    const podiumMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      roughness: 0.72,
      metalness: 0.12,
    });
    const podium = new THREE.Mesh(new THREE.BoxGeometry(22.4, 0.22, 11.4), podiumMat);
    podium.position.set(0, -0.14, 0.2);
    podium.receiveShadow = true;
    this.scene.add(podium);

    // Green landscaped lawn strips on sides
    const grassMat = new THREE.MeshStandardMaterial({ color: '#4d7c4f', roughness: 0.96 });
    const leftLawn = new THREE.Mesh(new THREE.BoxGeometry(10, 0.08, 13), grassMat);
    leftLawn.position.set(-16.5, -0.03, 1.5);
    leftLawn.receiveShadow = true;
    this.scene.add(leftLawn);

    const rightLawn = new THREE.Mesh(new THREE.BoxGeometry(10, 0.08, 13), grassMat);
    rightLawn.position.set(16.5, -0.03, 1.5);
    rightLawn.receiveShadow = true;
    this.scene.add(rightLawn);

    // Campus walkway strip toward front entrance
    const walkwayMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.8 });
    const walkway = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.04, 14), walkwayMat);
    walkway.position.set(0, -0.03, 11.8);
    walkway.receiveShadow = true;
    this.scene.add(walkway);

    // Stylized modern campus trees
    const treePositions: [number, number, number][] = [
      [-14.2, 0, -2.5],
      [-16.8, 0, 3.2],
      [-13.5, 0, 6.2],
      [14.2, 0, -2.2],
      [16.8, 0, 3.6],
      [13.8, 0, 6.4],
    ];
    treePositions.forEach(([x, y, z], i) => {
      const tree = this.createCampusTree(0.88 + (i % 3) * 0.14);
      tree.position.set(x, y, z);
      this.scene.add(tree);
    });

    // Campus bollard lamps along entrance path
    const bollardPositions: [number, number][] = [
      [-3.4, 7.2],
      [3.4, 7.2],
      [-3.4, 11.5],
      [3.4, 11.5],
    ];
    const postMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.7 });
    bollardPositions.forEach(([x, z], idx) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 1.05, 10), postMat);
      post.position.set(x, 0.5, z);
      post.castShadow = true;
      this.scene.add(post);

      const glowMat = new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#fbbf24',
        emissiveIntensity: 0.4,
        roughness: 0.2,
      });
      const bulb = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.22, 10), glowMat);
      bulb.position.set(x, 1.06, z);
      this.scene.add(bulb);
      this.nightBollardMats.push(glowMat);

      if (idx < 2) {
        const pt = new THREE.PointLight('#fbbf24', 0.2, 8);
        pt.position.set(x, 1.2, z);
        this.scene.add(pt);
        this.nightBollardLights.push(pt);
      }
    });

    // Outdoor plaza benches
    const benchMat = new THREE.MeshStandardMaterial({ color: '#78553a', roughness: 0.78 });
    [-6.6, 6.6].forEach((bx) => {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.12, 0.6), benchMat);
      seat.position.set(bx, 0.45, 7.8);
      seat.castShadow = true;
      this.scene.add(seat);
      [-0.85, 0.85].forEach((lx) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.45, 0.52), postMat);
        leg.position.set(bx + lx, 0.22, 7.8);
        this.scene.add(leg);
      });
    });
  }

  private createCampusTree(scale: number): THREE.Group {
    const g = new THREE.Group();
    const trunkMat = new THREE.MeshStandardMaterial({ color: '#5c4033', roughness: 0.92 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.2, 8), trunkMat);
    trunk.position.y = 1.1;
    trunk.castShadow = true;
    g.add(trunk);

    const shades = ['#2d6a4f', '#40916c', '#52b788'];
    const blobs: [number, number, number, number][] = [
      [0, 3.0, 0, 1.35],
      [0.75, 2.65, 0.35, 0.88],
      [-0.72, 2.75, -0.3, 0.92],
      [0.15, 3.9, -0.15, 0.86],
    ];
    blobs.forEach(([bx, by, bz, r], i) => {
      const mat = new THREE.MeshStandardMaterial({ color: shades[i % shades.length], roughness: 0.88 });
      const sphere = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), mat);
      sphere.position.set(bx, by, bz);
      sphere.castShadow = true;
      sphere.receiveShadow = true;
      g.add(sphere);
    });
    g.scale.setScalar(scale);
    return g;
  }

  private buildBuildingStructure(): void {
    const concreteTex = createConcreteTexture();
    const concreteMat = new THREE.MeshStandardMaterial({
      map: concreteTex,
      roughness: 0.78,
      metalness: 0.05,
    });
    const darkFrameMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.35,
      metalness: 0.68,
    });
    const brushedMat = new THREE.MeshStandardMaterial({
      map: createBrushedMetalTexture('#cbd5e1'),
      roughness: 0.28,
      metalness: 0.82,
    });
    const backWallMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      roughness: 0.85,
      metalness: 0.08,
    });
    const glassRailMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.26,
      roughness: 0.08,
      metalness: 0.05,
      transmission: 0.35,
    });

    const floorMats = [
      new THREE.MeshStandardMaterial({ map: createTerrazzoTexture('#f1f5f9', '#cbd5e1', '#64748b'), roughness: 0.42 }),
      new THREE.MeshStandardMaterial({ map: createWoodFloorTexture('#a47148', '#835432'), roughness: 0.62 }),
      new THREE.MeshStandardMaterial({ map: createLabTileTexture(), roughness: 0.36, metalness: 0.15 }),
      new THREE.MeshStandardMaterial({ map: createWoodFloorTexture('#7d5235', '#5e3c24'), roughness: 0.68 }),
    ];

    // Structural vertical exterior columns (front + back)
    const colXs = [-9.85, -2.02, 2.02, 9.85];
    const totalH = 4 * FLOOR_HEIGHT + 0.15;
    colXs.forEach((cx) => {
      // Back column
      const backCol = new THREE.Mesh(new THREE.BoxGeometry(0.36, totalH, 0.36), darkFrameMat);
      backCol.position.set(cx, totalH / 2, -4.32);
      backCol.castShadow = true;
      this.scene.add(backCol);

      // Front architectural fin column (slender so interior stays wide open!)
      const frontCol = new THREE.Mesh(new THREE.BoxGeometry(0.28, totalH, 0.46), darkFrameMat);
      frontCol.position.set(cx, totalH / 2, 4.18);
      frontCol.castShadow = true;
      this.scene.add(frontCol);
    });

    // Back structural wall panel (with glazed window bands on outer bays)
    const leftBack = new THREE.Mesh(new THREE.BoxGeometry(7.9, totalH, 0.22), concreteMat);
    leftBack.position.set(-5.95, totalH / 2, -4.38);
    leftBack.receiveShadow = true;
    this.scene.add(leftBack);

    const rightBack = new THREE.Mesh(new THREE.BoxGeometry(7.9, totalH, 0.22), concreteMat);
    rightBack.position.set(5.95, totalH / 2, -4.38);
    rightBack.receiveShadow = true;
    this.scene.add(rightBack);

    const shaftBack = new THREE.Mesh(new THREE.BoxGeometry(4.0, totalH + 3.8, 0.24), backWallMat);
    shaftBack.position.set(0, (totalH + 3.8) / 2 - 1.6, -2.15);
    this.scene.add(shaftBack);

    // Side exterior glass curtain walls (partially open/tinted for airy look)
    const sideGlass = new THREE.MeshPhysicalMaterial({
      color: '#cfe9ff',
      transparent: true,
      opacity: 0.2,
      roughness: 0.08,
      metalness: 0.1,
    });
    [-9.95, 9.95].forEach((sx) => {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.08, totalH, 8.5), sideGlass);
      panel.position.set(sx, totalH / 2, -0.1);
      this.scene.add(panel);
    });

    // Build all 4 floors with TRUE shaft hole cutout + landing doors + hall call panels + themed interiors
    for (let f = 0; f < 4; f++) {
      const floor = f as FloorIndex;
      const yTop = f * FLOOR_HEIGHT;
      const meta = FLOORS[f];

      const floorGroup = new THREE.Group();
      floorGroup.position.y = yTop;
      this.scene.add(floorGroup);

      // Left slab (-10 to -1.85)
      const leftSlab = new THREE.Mesh(new THREE.BoxGeometry(8.15, SLAB_T, 8.6), floorMats[f]);
      leftSlab.position.set(-5.925, -SLAB_T / 2, -0.05);
      leftSlab.receiveShadow = true;
      leftSlab.castShadow = true;
      leftSlab.userData = { floorClick: floor };
      floorGroup.add(leftSlab);
      this.clickableObjects.push(leftSlab);

      // Right slab (+1.85 to +10)
      const rightSlab = new THREE.Mesh(new THREE.BoxGeometry(8.15, SLAB_T, 8.6), floorMats[f]);
      rightSlab.position.set(5.925, -SLAB_T / 2, -0.05);
      rightSlab.receiveShadow = true;
      rightSlab.castShadow = true;
      rightSlab.userData = { floorClick: floor };
      floorGroup.add(rightSlab);
      this.clickableObjects.push(rightSlab);

      // Center front landing bridge (in front of lift shaft: Z = +1.2 to +4.25)
      const frontBridge = new THREE.Mesh(new THREE.BoxGeometry(3.75, SLAB_T, 3.05), floorMats[f]);
      frontBridge.position.set(0, -SLAB_T / 2, 2.725);
      frontBridge.receiveShadow = true;
      frontBridge.castShadow = true;
      frontBridge.userData = { floorClick: floor };
      floorGroup.add(frontBridge);
      this.clickableObjects.push(frontBridge);

      // Rear slab beam behind shaft (Z = -4.35 to -1.85)
      const rearBeam = new THREE.Mesh(new THREE.BoxGeometry(3.75, SLAB_T, 2.5), concreteMat);
      rearBeam.position.set(0, -SLAB_T / 2, -3.1);
      floorGroup.add(rearBeam);

      // Crisp architectural slab fascia edge band along front (+Z)
      const fascia = new THREE.Mesh(new THREE.BoxGeometry(20.1, 0.34, 0.16), darkFrameMat);
      fascia.position.set(0, -0.14, 4.24);
      floorGroup.add(fascia);

      // Subtle glowing floor accent / hover indicator strip on front fascia
      const hoverStripMat = new THREE.MeshBasicMaterial({
        color: meta.accent,
        transparent: true,
        opacity: 0.42,
      });
      const hoverStrip = new THREE.Mesh(new THREE.BoxGeometry(19.8, 0.075, 0.08), hoverStripMat);
      hoverStrip.position.set(0, -0.04, 4.35);
      floorGroup.add(hoverStrip);

      // Safety glass front railing for upper floors
      if (f > 0) {
        const leftRail = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.0, 0.06), glassRailMat);
        leftRail.position.set(-5.9, 0.5, 4.12);
        floorGroup.add(leftRail);
        const leftCap = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.06, 0.1), brushedMat);
        leftCap.position.set(-5.9, 1.01, 4.12);
        floorGroup.add(leftCap);

        const rightRail = new THREE.Mesh(new THREE.BoxGeometry(7.6, 1.0, 0.06), glassRailMat);
        rightRail.position.set(5.9, 0.5, 4.12);
        floorGroup.add(rightRail);
        const rightCap = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.06, 0.1), brushedMat);
        rightCap.position.set(5.9, 1.01, 4.12);
        floorGroup.add(rightCap);
      }

      // Overhead ceiling strip light on each floor
      const stripMat = new THREE.MeshStandardMaterial({
        color: '#f8fafc',
        emissive: f === 2 ? '#bae6fd' : '#fef3c7',
        emissiveIntensity: 0.85,
        roughness: 0.2,
      });
      const leftLightBar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.06, 0.24), stripMat);
      leftLightBar.position.set(-5.9, FLOOR_HEIGHT - 0.34, 0);
      floorGroup.add(leftLightBar);

      const rightLightBar = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.06, 0.24), stripMat);
      rightLightBar.position.set(7.4, FLOOR_HEIGHT - 0.34, 0);
      floorGroup.add(rightLightBar);

      // Floor warm interior point light
      const accentLight = new THREE.PointLight(f === 2 ? '#e0f2fe' : '#fff7e6', 0.9, 14, 1.4);
      accentLight.position.set(-5.5, FLOOR_HEIGHT - 1.0, 0.8);
      floorGroup.add(accentLight);

      // Landing Elevator Door Frame & Bi-parting Sliding Doors
      const frameH = 2.55;
      const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.18, frameH, 0.24), brushedMat);
      leftJamb.position.set(-1.12, frameH / 2, DOOR_Z);
      floorGroup.add(leftJamb);

      const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(0.18, frameH, 0.24), brushedMat);
      rightJamb.position.set(1.12, frameH / 2, DOOR_Z);
      floorGroup.add(rightJamb);

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.42, 0.26), darkFrameMat);
      lintel.position.set(0, frameH + 0.14, DOOR_Z);
      floorGroup.add(lintel);

      // Side infill frame panels around landing door
      const infillMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.45, metalness: 0.4 });
      [-1.48, 1.48].forEach((ix) => {
        const infill = new THREE.Mesh(new THREE.BoxGeometry(0.56, FLOOR_HEIGHT - 0.28, 0.12), infillMat);
        infill.position.set(ix, (FLOOR_HEIGHT - 0.28) / 2, DOOR_Z - 0.02);
        floorGroup.add(infill);
      });

      // Semi-translucent brushed steel landing doors
      const doorMat = new THREE.MeshPhysicalMaterial({
        color: '#94a3b8',
        transparent: true,
        opacity: 0.62,
        roughness: 0.22,
        metalness: 0.55,
      });
      const leftDoor = new THREE.Mesh(new THREE.BoxGeometry(1.01, frameH - 0.06, 0.06), doorMat);
      leftDoor.position.set(-0.51, (frameH - 0.06) / 2, DOOR_Z + 0.02);
      leftDoor.userData = { floorClick: floor };
      floorGroup.add(leftDoor);
      this.clickableObjects.push(leftDoor);

      const rightDoor = new THREE.Mesh(new THREE.BoxGeometry(1.01, frameH - 0.06, 0.06), doorMat);
      rightDoor.position.set(0.51, (frameH - 0.06) / 2, DOOR_Z + 0.02);
      rightDoor.userData = { floorClick: floor };
      floorGroup.add(rightDoor);
      this.clickableObjects.push(rightDoor);

      // Overhead dynamic Hall LED floor display
      const hallLed = new DynamicLedDisplay(256, 108);
      const ledMat = new THREE.MeshBasicMaterial({ map: hallLed.texture });
      const ledPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.4), ledMat);
      ledPanel.position.set(0, frameH + 0.15, DOOR_Z + 0.15);
      floorGroup.add(ledPanel);

      // Hall Call Panel on right jamb (UP / DOWN glowing buttons)
      const panelBack = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.52, 0.06), darkFrameMat);
      panelBack.position.set(1.48, 1.32, DOOR_Z + 0.08);
      panelBack.userData = { floorClick: floor };
      floorGroup.add(panelBack);
      this.clickableObjects.push(panelBack);

      const upBtnMat = new THREE.MeshStandardMaterial({
        color: '#334155',
        emissive: '#38bdf8',
        emissiveIntensity: 0,
        roughness: 0.25,
      });
      const downBtnMat = new THREE.MeshStandardMaterial({
        color: '#334155',
        emissive: '#f59e0b',
        emissiveIntensity: 0,
        roughness: 0.25,
      });

      const upBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 16), upBtnMat);
      upBtn.rotation.x = Math.PI / 2;
      upBtn.position.set(1.48, 1.44, DOOR_Z + 0.115);
      upBtn.visible = f < 3;
      floorGroup.add(upBtn);

      const downBtn = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.04, 16), downBtnMat);
      downBtn.rotation.x = Math.PI / 2;
      downBtn.position.set(1.48, 1.2, DOOR_Z + 0.115);
      downBtn.visible = f > 0;
      floorGroup.add(downBtn);

      // Crisp Floor Signage Banner on Left Column
      const signTex = createFloorSignTexture(meta.code, meta.shortName, meta.accent);
      const signMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(2.15, 0.58),
        new THREE.MeshBasicMaterial({ map: signTex })
      );
      signMesh.position.set(-3.1, 3.25, 4.18);
      signMesh.userData = { floorClick: floor };
      floorGroup.add(signMesh);
      this.clickableObjects.push(signMesh);

      // Populate distinctive themed college interiors per floor!
      if (f === 0) this.populateGroundLobby(floorGroup);
      if (f === 1) this.populateClassroomFloor(floorGroup);
      if (f === 2) this.populateComputerLabFloor(floorGroup);
      if (f === 3) this.populateLibraryFloor(floorGroup);

      this.floorVisuals.push({
        floor,
        leftDoor,
        rightDoor,
        hallLed,
        upBtnMat,
        downBtnMat,
        accentLight,
        hoverStripMat,
      });
    }

    // Roof slab with shaft hole cutout (at y = 16.8)
    const roofY = 4 * FLOOR_HEIGHT;
    const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.36, 8.8), concreteMat);
    roofLeft.position.set(-5.9, roofY + 0.18, -0.05);
    roofLeft.castShadow = true;
    roofLeft.receiveShadow = true;
    this.scene.add(roofLeft);

    const roofRight = new THREE.Mesh(new THREE.BoxGeometry(8.2, 0.36, 8.8), concreteMat);
    roofRight.position.set(5.9, roofY + 0.18, -0.05);
    roofRight.castShadow = true;
    roofRight.receiveShadow = true;
    this.scene.add(roofRight);

    const roofFront = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.36, 2.9), concreteMat);
    roofFront.position.set(0, roofY + 0.18, 2.9);
    roofFront.castShadow = true;
    this.scene.add(roofFront);

    // Bold top parapet fascia + glowing Apex Engineering Tower banner
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(20.4, 0.68, 0.28), darkFrameMat);
    parapet.position.set(0, roofY + 0.52, 4.26);
    this.scene.add(parapet);

    const bannerTex = createBuildingFacadeBannerTexture();
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(11.2, 1.75),
      new THREE.MeshBasicMaterial({ map: bannerTex })
    );
    banner.position.set(0, roofY + 1.12, 4.44);
    this.scene.add(banner);

    // Subtle rooftop railing along outer edge
    const roofEdgeMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4, metalness: 0.6 });
    const topBarL = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.08, 0.08), roofEdgeMat);
    topBarL.position.set(-6.0, roofY + 1.2, 4.2);
    this.scene.add(topBarL);
    const topBarR = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.08, 0.08), roofEdgeMat);
    topBarR.position.set(6.0, roofY + 1.2, 4.2);
    this.scene.add(topBarR);
  }

  private populateGroundLobby(g: THREE.Group): void {
    // Curved reception counter
    const deskMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.35, metalness: 0.3 });
    const deskTopMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.25 });
    const desk = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.0, 0.9), deskMat);
    desk.position.set(-5.8, 0.5, -1.6);
    desk.castShadow = true;
    g.add(desk);
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.1, 1.08), deskTopMat);
    top.position.set(-5.8, 1.03, -1.6);
    g.add(top);

    // Reception glowing LED trim strip
    const trimMat = new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#10b981',
      emissiveIntensity: 1.1,
    });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.08, 0.04), trimMat);
    trim.position.set(-5.8, 0.82, -1.14);
    g.add(trim);

    // Reception monitor
    const mon = new THREE.Mesh(
      new THREE.BoxGeometry(0.65, 0.42, 0.05),
      new THREE.MeshStandardMaterial({ color: '#0f172a', emissive: '#38bdf8', emissiveIntensity: 0.5 })
    );
    mon.position.set(-5.8, 1.38, -1.6);
    g.add(mon);

    // Digital campus welcome screen on back wall
    const welcomeBoard = new THREE.Mesh(
      new THREE.PlaneGeometry(4.0, 2.0),
      new THREE.MeshBasicMaterial({ map: createWelcomeBoardTexture() })
    );
    welcomeBoard.position.set(-5.8, 2.35, -4.22);
    g.add(welcomeBoard);

    // Modern waiting sofa
    const sofaMat = new THREE.MeshStandardMaterial({ color: '#0f766e', roughness: 0.82 });
    const sofaSeat = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.42, 0.88), sofaMat);
    sofaSeat.position.set(-7.2, 0.28, 1.6);
    sofaSeat.castShadow = true;
    g.add(sofaSeat);
    const sofaBack = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.52, 0.22), sofaMat);
    sofaBack.position.set(-7.2, 0.65, 1.95);
    g.add(sofaBack);

    // Security turnstiles & coffee kiosk on far right
    const metalMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.25 });
    [6.5, 7.6, 8.7].forEach((tx) => {
      const gate = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.92, 1.2), metalMat);
      gate.position.set(tx, 0.46, 2.3);
      gate.castShadow = true;
      g.add(gate);
    });

    // Indoor potted plants
    this.addPlanter(g, -3.2, -3.2);
    this.addPlanter(g, -9.0, 2.6);
    this.addPlanter(g, 9.1, -3.1);
  }

  private populateClassroomFloor(g: THREE.Group): void {
    // Glowing scheduling whiteboard on back wall
    const board = new THREE.Mesh(
      new THREE.PlaneGeometry(4.6, 2.1),
      new THREE.MeshBasicMaterial({ map: createWhiteboardTexture() })
    );
    board.position.set(-5.9, 2.25, -4.22);
    g.add(board);

    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 2.28, 0.08),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.4 })
    );
    frame.position.set(-5.9, 2.25, -4.26);
    g.add(frame);

    // Lecturer podium
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7c4d2d', roughness: 0.65 });
    const podium = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.05, 0.6), woodMat);
    podium.position.set(-3.4, 0.52, -2.9);
    podium.castShadow = true;
    g.add(podium);

    // Rows of student desks & benches
    const deskTopMat = new THREE.MeshStandardMaterial({ color: '#e8d5b7', roughness: 0.55 });
    const legMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.5, roughness: 0.45 });
    const rows = [-1.4, 0.35, 2.0];
    const cols = [-7.8, -4.6];
    rows.forEach((rz) => {
      cols.forEach((cx) => {
        const table = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.08, 0.62), deskTopMat);
        table.position.set(cx, 0.76, rz);
        table.castShadow = true;
        g.add(table);

        [-1.0, 1.0].forEach((ox) => {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.76, 0.5), legMat);
          leg.position.set(cx + ox, 0.38, rz);
          g.add(leg);
        });

        const bench = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.07, 0.36), woodMat);
        bench.position.set(cx, 0.44, rz + 0.52);
        g.add(bench);
      });
    });

    // Right seminar table
    const semTable = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 1.2), deskTopMat);
    semTable.position.set(7.6, 0.78, -1.2);
    semTable.castShadow = true;
    g.add(semTable);
    this.addPlanter(g, 9.0, 2.5);
  }

  private populateComputerLabFloor(g: THREE.Group): void {
    const deskMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.25 });
    const rows = [-1.5, 0.55, 2.35];
    const cols = [-7.6, -4.6];

    rows.forEach((rz) => {
      cols.forEach((cx) => {
        const bench = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 0.76), deskMat);
        bench.position.set(cx, 0.76, rz);
        bench.castShadow = true;
        g.add(bench);

        // Two glowing dual-monitors per station
        [-0.52, 0.52].forEach((mx) => {
          const monMat = new THREE.MeshStandardMaterial({
            color: '#0c4a6e',
            emissive: '#38bdf8',
            emissiveIntensity: 0.72,
            roughness: 0.15,
          });
          this.labMonitorMats.push(monMat);

          const screen = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.38, 0.04), monMat);
          screen.position.set(cx + mx, 1.12, rz - 0.18);
          g.add(screen);

          const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.08), deskMat);
          stand.position.set(cx + mx, 0.88, rz - 0.18);
          g.add(stand);
        });
      });
    });

    // Tall Server Rack with blinking LEDs on left back corner
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.95, 2.6, 0.85), new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.35, metalness: 0.6 }));
    rack.position.set(-9.1, 1.3, -3.5);
    rack.castShadow = true;
    g.add(rack);

    for (let i = 0; i < 6; i++) {
      const ledMat = new THREE.MeshStandardMaterial({
        color: '#22d3ee',
        emissive: i % 2 === 0 ? '#38bdf8' : '#10b981',
        emissiveIntensity: 1.4,
      });
      this.serverLedMats.push(ledMat);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.03), ledMat);
      led.position.set(-9.1, 0.55 + i * 0.36, -3.06);
      g.add(led);
    }

    // Robotics workbench on right wing
    const roboBench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.82, 1.2), deskMat);
    roboBench.position.set(7.7, 0.41, -1.6);
    g.add(roboBench);
    const holoMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.72,
    });
    const holo = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), holoMat);
    holo.position.set(7.7, 1.28, -1.6);
    g.add(holo);
  }

  private populateLibraryFloor(g: THREE.Group): void {
    const shelfMat = new THREE.MeshStandardMaterial({ color: '#5c3a21', roughness: 0.72 });
    const bookColors = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#e2e8f0', '#0284c7'];

    // Three tall bookshelves stocked with colorful book rows
    [-8.5, -5.9, -3.3].forEach((sx, sIdx) => {
      const unit = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.75, 0.48), shelfMat);
      unit.position.set(sx, 1.38, -3.7);
      unit.castShadow = true;
      g.add(unit);

      for (let tier = 0; tier < 4; tier++) {
        for (let b = 0; b < 7; b++) {
          const bh = 0.28 + ((sIdx + tier + b) % 3) * 0.05;
          const bMat = new THREE.MeshStandardMaterial({
            color: bookColors[(sIdx * 3 + tier * 2 + b) % bookColors.length],
            roughness: 0.75,
          });
          const book = new THREE.Mesh(new THREE.BoxGeometry(0.18, bh, 0.34), bMat);
          book.position.set(sx - 0.68 + b * 0.22, 0.52 + tier * 0.58, -3.55);
          g.add(book);
        }
      }
    });

    // Reading tables with glowing warm desk lamps
    const tableMat = new THREE.MeshStandardMaterial({ color: '#a47148', roughness: 0.58 });
    [-7.3, -4.4].forEach((tx) => {
      const table = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.09, 1.15), tableMat);
      table.position.set(tx, 0.78, 0.9);
      table.castShadow = true;
      g.add(table);

      const shadeMat = new THREE.MeshStandardMaterial({
        color: '#fef3c7',
        emissive: '#f59e0b',
        emissiveIntensity: 0.9,
      });
      this.lampShadeMats.push(shadeMat);
      const shade = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.22, 12), shadeMat);
      shade.position.set(tx, 1.24, 0.9);
      g.add(shade);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.4, 8), new THREE.MeshStandardMaterial({ color: '#334155' }));
      stem.position.set(tx, 1.0, 0.9);
      g.add(stem);
    });

    // Right wing reading lounge chair + ficus tree
    const loungeMat = new THREE.MeshStandardMaterial({ color: '#6d28d9', roughness: 0.85 });
    const chair = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.52, 1.0), loungeMat);
    chair.position.set(7.6, 0.26, -0.5);
    g.add(chair);
    this.addPlanter(g, 9.0, -3.0);
    this.addPlanter(g, 8.8, 2.3);
  }

  private addPlanter(g: THREE.Group, x: number, z: number): void {
    const pot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.24, 0.52, 12),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', roughness: 0.65 })
    );
    pot.position.set(x, 0.26, z);
    g.add(pot);

    const plant = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.45, 0),
      new THREE.MeshStandardMaterial({ color: '#16a34a', roughness: 0.82 })
    );
    plant.position.set(x, 0.95, z);
    g.add(plant);
  }

  private buildLiftShaftAndMachinery(): void {
    const steelMat = new THREE.MeshStandardMaterial({
      color: '#475569',
      metalness: 0.82,
      roughness: 0.28,
    });
    const darkSteelMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      metalness: 0.72,
      roughness: 0.35,
    });
    const yellowMat = new THREE.MeshStandardMaterial({
      color: '#eab308',
      roughness: 0.42,
      metalness: 0.3,
    });

    // Pit floor & buffer springs below Ground
    const pitBase = new THREE.Mesh(new THREE.BoxGeometry(3.9, 0.3, 3.6), darkSteelMat);
    pitBase.position.set(0, -1.65, SHAFT_Z);
    this.scene.add(pitBase);

    [-0.65, 0.65].forEach((bx) => {
      const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.9, 12), yellowMat);
      spring.position.set(bx, -1.05, SHAFT_Z);
      this.scene.add(spring);
    });

    // 4 Corner steel guide rails spanning pit to roof penthouse
    const railH = 4 * FLOOR_HEIGHT + 2.0;
    const railCoords: [number, number][] = [
      [-SHAFT_HALF_W + 0.08, SHAFT_Z],
      [SHAFT_HALF_W - 0.08, SHAFT_Z],
      [-0.78, -1.78],
      [0.78, -1.78],
    ];
    railCoords.forEach(([rx, rz]) => {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, railH, 0.14), steelMat);
      rail.position.set(rx, railH / 2 - 1.5, rz);
      this.scene.add(rail);
    });

    // Shaft LED vertical accent strips (change subtle glow on night mode!)
    [-1.72, 1.72].forEach((sx) => {
      const stripMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 0.85,
      });
      this.shaftAccentMats.push(stripMat);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 4 * FLOOR_HEIGHT, 0.05), stripMat);
      strip.position.set(sx, (4 * FLOOR_HEIGHT) / 2, 1.15);
      this.scene.add(strip);
    });

    // Counterweight traveling inversely at back of shaft
    this.counterweightGroup = new THREE.Group();
    const cwBody = new THREE.Mesh(new THREE.BoxGeometry(1.42, 1.8, 0.34), darkSteelMat);
    cwBody.position.y = 0.9;
    this.counterweightGroup.add(cwBody);
    for (let i = 0; i < 4; i++) {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.18, 0.38), yellowMat);
      plate.position.y = 0.32 + i * 0.38;
      this.counterweightGroup.add(plate);
    }
    this.counterweightGroup.position.set(0, 12.6, -1.52);
    this.scene.add(this.counterweightGroup);

    // Rooftop Machine Room Penthouse (open glass front so machinery is visible!)
    const mrY = 4 * FLOOR_HEIGHT + 0.36;
    const mrBack = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3.8, 0.24), darkSteelMat);
    mrBack.position.set(0, mrY + 1.9, -2.0);
    this.scene.add(mrBack);

    const mrRoof = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.32, 4.2), darkSteelMat);
    mrRoof.position.set(0, mrY + 3.9, -0.2);
    mrRoof.castShadow = true;
    this.scene.add(mrRoof);

    const mrGlassMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.22,
      roughness: 0.1,
    });
    [-2.2, 2.2].forEach((sx) => {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.8, 3.8), mrGlassMat);
      side.position.set(sx, mrY + 1.9, -0.2);
      this.scene.add(side);
    });

    // Overhead structural steel I-beams supporting traction machine
    const beam = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.32, 2.2), steelMat);
    beam.position.set(0, mrY + 0.9, -0.55);
    this.scene.add(beam);

    // Electric Traction Motor housing
    const motorMat = new THREE.MeshStandardMaterial({ color: '#0369a1', roughness: 0.38, metalness: 0.65 });
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 1.3, 24), motorMat);
    motor.rotation.z = Math.PI / 2;
    motor.position.set(-0.85, mrY + 1.75, -0.75);
    motor.castShadow = true;
    this.scene.add(motor);

    // Rotating Traction Sheave (grooved pulley wheel!)
    this.sheaveMesh = new THREE.Group();
    this.sheaveMesh.position.set(0.15, mrY + 1.75, -0.75);
    const sheaveRim = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 0.38, 28), steelMat);
    sheaveRim.rotation.z = Math.PI / 2;
    this.sheaveMesh.add(sheaveRim);
    // Visible spokes so rotation reads crisply!
    for (let s = 0; s < 4; s++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.35, 0.12), yellowMat);
      spoke.rotation.x = (s * Math.PI) / 4;
      this.sheaveMesh.add(spoke);
    }
    this.scene.add(this.sheaveMesh);

    // Overspeed Governor small wheel
    this.governorMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.16, 18), yellowMat);
    this.governorMesh.rotation.z = Math.PI / 2;
    this.governorMesh.position.set(1.35, mrY + 1.45, -0.75);
    this.scene.add(this.governorMesh);

    // VFD Control Cabinet with blinking LED
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.65, 0.55), new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.45 }));
    cabinet.position.set(1.45, mrY + 0.85, 0.75);
    this.scene.add(cabinet);

    this.motorLedMat = new THREE.MeshStandardMaterial({
      color: '#10b981',
      emissive: '#10b981',
      emissiveIntensity: 1.8,
    });
    const ledDot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.04), this.motorLedMat);
    ledDot.position.set(1.45, mrY + 1.32, 1.04);
    this.scene.add(ledDot);

    // Dynamic steel hoist cables (4 front -> cabin, 2 rear -> counterweight)
    const cableMat = new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.9, roughness: 0.3 });
    const cableGeo = new THREE.CylinderGeometry(0.022, 0.022, 1, 6);
    [-0.14, -0.05, 0.05, 0.14].forEach((ox) => {
      const c = new THREE.Mesh(cableGeo, cableMat);
      c.position.set(ox, 10, SHAFT_Z);
      this.scene.add(c);
      this.frontCables.push(c);
    });
    [-0.08, 0.08].forEach((ox) => {
      const c = new THREE.Mesh(cableGeo, cableMat);
      c.position.set(ox, 10, -1.52);
      this.scene.add(c);
      this.rearCables.push(c);
    });
  }

  private buildLiftCabin(): void {
    this.cabinGroup = new THREE.Group();
    this.cabinGroup.position.set(0, 0, SHAFT_Z);
    this.scene.add(this.cabinGroup);

    const brushedMat = new THREE.MeshStandardMaterial({
      map: createBrushedMetalTexture('#d4dde8'),
      roughness: 0.25,
      metalness: 0.84,
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', roughness: 0.38, metalness: 0.65 });
    const cabinFloorMat = new THREE.MeshStandardMaterial({
      map: createWoodFloorTexture('#6b4f35', '#4c3624'),
      roughness: 0.55,
    });
    const panoramicGlass = new THREE.MeshPhysicalMaterial({
      color: '#e0f2fe',
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });

    // Base chassis & interior floor
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.24, 2.38), darkMat);
    base.position.y = -0.12;
    base.castShadow = true;
    this.cabinGroup.add(base);

    const innerFloor = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.06, 2.2), cabinFloorMat);
    innerFloor.position.y = 0.02;
    innerFloor.receiveShadow = true;
    this.cabinGroup.add(innerFloor);

    // Roof + overhead crosshead hitch beam
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2.68, 0.18, 2.38), darkMat);
    roof.position.y = CABIN_H;
    this.cabinGroup.add(roof);

    const crosshead = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.22, 0.42), brushedMat);
    crosshead.position.y = CABIN_H + 0.22;
    this.cabinGroup.add(crosshead);

    // Glowing recessed LED ceiling diffuser panel inside cabin
    this.cabinCeilingMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#38bdf8',
      emissiveIntensity: 1.0,
      roughness: 0.2,
    });
    const ceilingPanel = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 1.5), this.cabinCeilingMat);
    ceilingPanel.position.y = CABIN_H - 0.1;
    this.cabinGroup.add(ceilingPanel);

    // Warm interior cabin point light
    this.cabinLight = new THREE.PointLight('#f0f9ff', 1.5, 8);
    this.cabinLight.position.set(0, CABIN_H - 0.45, 0);
    this.cabinGroup.add(this.cabinLight);

    // 4 Corner stainless structural pillars
    const pillarOffsets: [number, number][] = [
      [-1.24, -1.09],
      [1.24, -1.09],
      [-1.24, 1.09],
      [1.24, 1.09],
    ];
    pillarOffsets.forEach(([px, pz]) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, CABIN_H, 0.14), brushedMat);
      p.position.set(px, CABIN_H / 2, pz);
      this.cabinGroup.add(p);
    });

    // Panoramic clear glass walls (back + left + right)
    const backGlass = new THREE.Mesh(new THREE.BoxGeometry(2.36, CABIN_H - 0.15, 0.04), panoramicGlass);
    backGlass.position.set(0, CABIN_H / 2, -1.09);
    this.cabinGroup.add(backGlass);

    const leftGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, CABIN_H - 0.15, 2.08), panoramicGlass);
    leftGlass.position.set(-1.24, CABIN_H / 2, 0);
    this.cabinGroup.add(leftGlass);

    const rightGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, CABIN_H - 0.15, 2.08), panoramicGlass);
    rightGlass.position.set(1.24, CABIN_H / 2, 0);
    this.cabinGroup.add(rightGlass);

    // Interior brushed steel handrail
    const railBack = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.1, 10), brushedMat);
    railBack.rotation.z = Math.PI / 2;
    railBack.position.set(0, 0.98, -0.94);
    this.cabinGroup.add(railBack);

    // Cabin interior dynamic LED floor display
    this.cabinLed = new DynamicLedDisplay(256, 108);
    const ledSign = new THREE.Mesh(
      new THREE.PlaneGeometry(0.72, 0.3),
      new THREE.MeshBasicMaterial({ map: this.cabinLed.texture, side: THREE.DoubleSide })
    );
    ledSign.position.set(0, CABIN_H - 0.32, -1.02);
    this.cabinGroup.add(ledSign);

    // Bi-parting panoramic glass cabin doors
    const cabinDoorMat = new THREE.MeshPhysicalMaterial({
      color: '#bae6fd',
      transparent: true,
      opacity: 0.35,
      roughness: 0.08,
      metalness: 0.15,
    });
    this.cabinLeftDoor = new THREE.Mesh(new THREE.BoxGeometry(1.16, CABIN_H - 0.2, 0.05), cabinDoorMat);
    this.cabinLeftDoor.position.set(-0.58, CABIN_H / 2, 1.07);
    this.cabinGroup.add(this.cabinLeftDoor);

    this.cabinRightDoor = new THREE.Mesh(new THREE.BoxGeometry(1.16, CABIN_H - 0.2, 0.05), cabinDoorMat);
    this.cabinRightDoor.position.set(0.58, CABIN_H / 2, 1.07);
    this.cabinGroup.add(this.cabinRightDoor);

    // Invisible click target to focus camera inside cabin
    this.cabinHitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, CABIN_H, 2.3),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.cabinHitMesh.position.y = CABIN_H / 2;
    this.cabinHitMesh.userData = { cabinClick: true };
    this.cabinGroup.add(this.cabinHitMesh);
    this.clickableObjects.push(this.cabinHitMesh);
  }

  private buildStaircase(): void {
    const stepMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.65 });
    const railMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.72, roughness: 0.28 });

    // Zig-zag architectural staircase between x = +2.5 and x = +5.4
    for (let f = 0; f < 3; f++) {
      const yBase = f * FLOOR_HEIGHT;
      const numSteps = 12;
      for (let s = 0; s < numSteps; s++) {
        const t = (s + 0.5) / numSteps;
        const sy = yBase + t * FLOOR_HEIGHT;
        const sz = f % 2 === 0 ? -2.2 + t * 4.4 : 2.2 - t * 4.4;
        const step = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.12, 0.4), stepMat);
        step.position.set(3.85, sy - 0.06, sz);
        step.castShadow = true;
        step.receiveShadow = true;
        this.scene.add(step);
      }
      // Subtle angled side stringer rail
      const stringerLen = Math.hypot(4.6, FLOOR_HEIGHT);
      const angle = Math.atan2(FLOOR_HEIGHT, 4.6) * (f % 2 === 0 ? -1 : 1);
      const stringer = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.14, stringerLen), railMat);
      stringer.position.set(4.7, yBase + FLOOR_HEIGHT / 2 + 0.75, 0);
      stringer.rotation.x = angle;
      this.scene.add(stringer);
    }
  }

  private createPassengerMesh(p: Passenger): PassengerMesh {
    const g = new THREE.Group();

    const skinMat = new THREE.MeshStandardMaterial({ color: p.skinTone, roughness: 0.72 });
    const shirtMat = new THREE.MeshStandardMaterial({ color: p.shirtColor, roughness: 0.78 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: p.pantsColor, roughness: 0.82 });
    const hairMat = new THREE.MeshStandardMaterial({ color: p.hairColor, roughness: 0.88 });

    // Legs
    const legGeo = new THREE.CylinderGeometry(0.08, 0.072, 0.74, 8);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.1, 0.37, 0);
    leftLeg.castShadow = true;
    g.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.1, 0.37, 0);
    rightLeg.castShadow = true;
    g.add(rightLeg);

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.56, 0.22), shirtMat);
    torso.position.y = 1.02;
    torso.castShadow = true;
    g.add(torso);

    // Arms
    [-0.24, 0.24].forEach((ax) => {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.48, 7), shirtMat);
      arm.position.set(ax, 1.02, 0);
      g.add(arm);
    });

    // Head + hair cap
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), skinMat);
    head.position.y = 1.48;
    head.castShadow = true;
    g.add(head);

    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(0.172, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
      hairMat
    );
    hair.position.y = 1.5;
    g.add(hair);

    // Student backpack!
    if (p.hasBackpack) {
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.36, 0.16),
        new THREE.MeshStandardMaterial({ color: p.backpackColor, roughness: 0.75 })
      );
      pack.position.set(0, 1.02, -0.18);
      g.add(pack);
    }

    g.scale.setScalar(p.heightScale);
    return { group: g, leftLeg, rightLeg, lastPhase: p.phase };
  }

  private getWaitingPos(floor: FloorIndex, slot: number): THREE.Vector3 {
    const col = slot % 3;
    const row = Math.floor(slot / 3);
    return new THREE.Vector3(-0.72 + col * 0.72, floor * FLOOR_HEIGHT, 2.25 + row * 0.72);
  }

  private getCabinSlotPos(cabinY: number, slot: number): THREE.Vector3 {
    const col = slot % 4;
    const row = Math.floor(slot / 4);
    return new THREE.Vector3(
      -0.78 + col * 0.52,
      cabinY + 0.04,
      SHAFT_Z + (row === 0 ? -0.45 : 0.35)
    );
  }

  private updatePassengersVisual(snapshot: TelemetrySnapshot): void {
    const aliveIds = new Set<number>();

    for (const p of snapshot.passengers) {
      aliveIds.add(p.id);
      let entry = this.passengerMeshes.get(p.id);
      if (!entry) {
        entry = this.createPassengerMesh(p);
        this.passengerMeshes.set(p.id, entry);
        this.passengersRoot.add(entry.group);
      }

      let walking = false;
      if (p.phase === 'WAITING') {
        const pos = this.getWaitingPos(p.originFloor, p.slotIndex);
        entry.group.position.copy(pos);
        entry.group.rotation.y = Math.PI; // Facing lift door
      } else if (p.phase === 'BOARDING') {
        walking = true;
        const start = this.getWaitingPos(p.originFloor, Math.min(p.slotIndex, 5));
        const end = this.getCabinSlotPos(snapshot.positionY, p.slotIndex);
        entry.group.position.lerpVectors(start, end, p.phaseProgress);
        entry.group.rotation.y = Math.PI;
      } else if (p.phase === 'RIDING') {
        const pos = this.getCabinSlotPos(snapshot.positionY, p.slotIndex);
        entry.group.position.copy(pos);
        entry.group.rotation.y = 0; // Facing out panoramic doors
      } else if (p.phase === 'EXITING') {
        walking = true;
        const doorExit = new THREE.Vector3(0, p.destFloor * FLOOR_HEIGHT, 2.35);
        const dirSign = p.id % 2 === 0 ? -1 : 1;
        const finalSpot = new THREE.Vector3(dirSign * 6.8, p.destFloor * FLOOR_HEIGHT, 2.65);
        if (p.phaseProgress < 0.32) {
          const t = p.phaseProgress / 0.32;
          const start = this.getCabinSlotPos(p.destFloor * FLOOR_HEIGHT, p.slotIndex % 8);
          entry.group.position.lerpVectors(start, doorExit, t);
          entry.group.rotation.y = 0;
        } else {
          const t = (p.phaseProgress - 0.32) / 0.68;
          entry.group.position.lerpVectors(doorExit, finalSpot, t);
          entry.group.rotation.y = dirSign > 0 ? Math.PI / 2 : -Math.PI / 2;
        }
      }

      if (walking) {
        const swing = Math.sin(this.clockTime * 10 + p.id) * 0.42;
        entry.leftLeg.rotation.x = swing;
        entry.rightLeg.rotation.x = -swing;
      } else {
        entry.leftLeg.rotation.x = 0;
        entry.rightLeg.rotation.x = 0;
      }
    }

    // Remove finished passengers
    for (const [id, entry] of this.passengerMeshes.entries()) {
      if (!aliveIds.has(id)) {
        this.passengersRoot.remove(entry.group);
        this.passengerMeshes.delete(id);
      }
    }
  }

  public setLightingMode(mode: LightingMode): void {
    this.lightingMode = mode;
    if (mode === 'DAY') {
      this.scene.background = new THREE.Color('#dce9f5');
      this.scene.fog = new THREE.Fog('#dce9f5', 40, 110);
      this.hemiLight.color.set('#f0f9ff');
      this.hemiLight.groundColor.set('#94a3b8');
      this.hemiLight.intensity = 0.95;
      this.sunLight.color.set('#fff9ef');
      this.sunLight.intensity = 2.05;
      this.sunLight.position.set(22, 34, 24);
      this.fillLight.color.set('#bfdbfe');
      this.fillLight.intensity = 0.55;
      this.renderer.toneMappingExposure = 1.08;
      this.nightBollardLights.forEach((l) => (l.intensity = 0.15));
      this.nightBollardMats.forEach((m) => (m.emissiveIntensity = 0.3));
      this.floorVisuals.forEach((fv) => (fv.accentLight.intensity = 0.85));
      this.shaftAccentMats.forEach((m) => (m.emissiveIntensity = 0.65));
    } else if (mode === 'GOLDEN') {
      this.scene.background = new THREE.Color('#f4c79a');
      this.scene.fog = new THREE.Fog('#e6b38c', 36, 98);
      this.hemiLight.color.set('#fde68a');
      this.hemiLight.groundColor.set('#78350f');
      this.hemiLight.intensity = 0.72;
      this.sunLight.color.set('#ff9e5e');
      this.sunLight.intensity = 2.35;
      this.sunLight.position.set(32, 13, 18);
      this.fillLight.color.set('#93c5fd');
      this.fillLight.intensity = 0.48;
      this.renderer.toneMappingExposure = 1.02;
      this.nightBollardLights.forEach((l) => (l.intensity = 1.1));
      this.nightBollardMats.forEach((m) => (m.emissiveIntensity = 1.4));
      this.floorVisuals.forEach((fv) => (fv.accentLight.intensity = 1.45));
      this.shaftAccentMats.forEach((m) => (m.emissiveIntensity = 1.25));
    } else {
      // Dramatic CAMPUS NIGHT mood!
      this.scene.background = new THREE.Color('#09111f');
      this.scene.fog = new THREE.Fog('#09111f', 30, 88);
      this.hemiLight.color.set('#38bdf8');
      this.hemiLight.groundColor.set('#020617');
      this.hemiLight.intensity = 0.42;
      this.sunLight.color.set('#93c5fd');
      this.sunLight.intensity = 0.68;
      this.sunLight.position.set(-18, 28, 20);
      this.fillLight.color.set('#6366f1');
      this.fillLight.intensity = 0.25;
      this.renderer.toneMappingExposure = 1.18;
      this.nightBollardLights.forEach((l) => (l.intensity = 2.8));
      this.nightBollardMats.forEach((m) => (m.emissiveIntensity = 2.6));
      this.floorVisuals.forEach((fv) => (fv.accentLight.intensity = 2.45));
      this.shaftAccentMats.forEach((m) => (m.emissiveIntensity = 2.1));
    }
  }

  public setCameraPreset(preset: CameraPresetId): void {
    this.cameraPreset = preset;
    if (preset === 'CABIN') {
      this.transitionGoal = null;
      return;
    }
    const target = PRESETS[preset];
    this.transitionGoal = {
      pos: target.pos.clone(),
      look: target.look.clone(),
    };
  }

  public setAutoOrbit(enabled: boolean): void {
    this.autoOrbit = enabled;
    this.controls.autoRotate = enabled;
    this.controls.autoRotateSpeed = 0.85;
  }

  public update(snapshot: TelemetrySnapshot, dt: number): void {
    if (this.disposed) return;
    this.clockTime += dt;

    // Move hero cabin smoothly
    const y = snapshot.positionY;
    this.cabinGroup.position.y = y;

    // Inverse counterweight
    const cwY = 12.6 - y;
    this.counterweightGroup.position.y = cwY;

    // Spin rooftop traction sheave & governor proportional to cabin delta
    const dy = y - this.lastCabinY;
    this.lastCabinY = y;
    const wheelDelta = dy / 0.76;
    this.sheaveMesh.rotation.x += wheelDelta;
    this.governorMesh.rotation.x += wheelDelta * 1.9;

    // Dynamic tension cables from cabin/CW to sheave
    const sheaveCenterY = 4 * FLOOR_HEIGHT + 0.36 + 1.75;
    const frontStart = y + CABIN_H + 0.3;
    const frontLen = Math.max(0.2, sheaveCenterY - frontStart);
    this.frontCables.forEach((c) => {
      c.scale.y = frontLen;
      c.position.y = frontStart + frontLen / 2;
    });

    const rearStart = cwY + 1.75;
    const rearLen = Math.max(0.2, sheaveCenterY - rearStart);
    this.rearCables.forEach((c) => {
      c.scale.y = rearLen;
      c.position.y = rearStart + rearLen / 2;
    });

    // Cabin door animation
    const cabinOpenOffset = snapshot.doorOpen * CABIN_DOOR_OPEN_DIST;
    this.cabinLeftDoor.position.x = -0.58 - cabinOpenOffset;
    this.cabinRightDoor.position.x = 0.58 + cabinOpenOffset;

    // Cabin status glow (emerald idle, sky moving, amber down, pulsing rose overload/estop)
    if (snapshot.liftState === 'EMERGENCY_STOP' || snapshot.liftState === 'OVERLOAD') {
      const pulse = 0.6 + 0.8 * Math.abs(Math.sin(this.clockTime * 7));
      this.cabinCeilingMat.emissive.set('#f43f5e');
      this.cabinCeilingMat.emissiveIntensity = pulse;
      this.cabinLight.color.set('#fda4af');
      this.motorLedMat.emissive.set('#f43f5e');
      this.motorLedMat.emissiveIntensity = pulse * 1.8;
    } else if (snapshot.direction === 'DOWN') {
      this.cabinCeilingMat.emissive.set('#f59e0b');
      this.cabinCeilingMat.emissiveIntensity = 0.95;
      this.cabinLight.color.set('#fef3c7');
      this.motorLedMat.emissive.set('#f59e0b');
      this.motorLedMat.emissiveIntensity = 1.4;
    } else if (snapshot.liftState === 'IDLE') {
      this.cabinCeilingMat.emissive.set('#10b981');
      this.cabinCeilingMat.emissiveIntensity = 0.8;
      this.cabinLight.color.set('#f0fdf4');
      this.motorLedMat.emissive.set('#10b981');
      this.motorLedMat.emissiveIntensity = 1.2;
    } else {
      this.cabinCeilingMat.emissive.set('#38bdf8');
      this.cabinCeilingMat.emissiveIntensity = 1.1;
      this.cabinLight.color.set('#e0f2fe');
      this.motorLedMat.emissive.set('#38bdf8');
      this.motorLedMat.emissiveIntensity = 1.8;
    }

    // Update dynamic LED inside cabin
    const floorCode = FLOORS[snapshot.nearestFloor].code;
    this.cabinLed.update(floorCode, snapshot.direction, snapshot.liftState);

    // Update every floor's landing doors, hall LED, call button lights, & hover highlight
    for (const fv of this.floorVisuals) {
      const isHere = Math.abs(y - fv.floor * FLOOR_HEIGHT) < 0.08;
      const openAmt = isHere ? snapshot.doorOpen * 0.68 : 0;
      fv.leftDoor.position.x = -0.51 - openAmt;
      fv.rightDoor.position.x = 0.51 + openAmt;

      fv.hallLed.update(floorCode, snapshot.direction, snapshot.liftState);

      fv.upBtnMat.emissiveIntensity = snapshot.hallUp[fv.floor] ? 2.4 : 0;
      fv.downBtnMat.emissiveIntensity = snapshot.hallDown[fv.floor] ? 2.4 : 0;

      const isHovered = this.hoveredFloor === fv.floor;
      fv.hoverStripMat.opacity = isHovered ? 0.95 : this.lightingMode === 'NIGHT' ? 0.68 : 0.36;
    }

    // Subtle animated blinking server rack LEDs & monitor flicker
    this.serverLedMats.forEach((m, idx) => {
      m.emissiveIntensity = Math.sin(this.clockTime * (3 + idx * 1.1)) > -0.2 ? 1.8 : 0.25;
    });
    this.lampShadeMats.forEach((m) => {
      m.emissiveIntensity = this.lightingMode === 'NIGHT' ? 1.8 : 0.85;
    });

    // Update passengers in 3D space
    this.updatePassengersVisual(snapshot);

    // Camera handling
    if (this.cameraPreset === 'CABIN') {
      const desiredPos = new THREE.Vector3(0, y + 1.62, SHAFT_Z - 0.38);
      const desiredLook = new THREE.Vector3(0, y + 1.48, 8.0);
      this.camera.position.lerp(desiredPos, Math.min(1, dt * 6));
      this.controls.target.lerp(desiredLook, Math.min(1, dt * 6));
    } else if (this.transitionGoal) {
      const alpha = Math.min(1, dt * 4.2);
      this.camera.position.lerp(this.transitionGoal.pos, alpha);
      this.controls.target.lerp(this.transitionGoal.look, alpha);
      if (
        this.camera.position.distanceTo(this.transitionGoal.pos) < 0.08 &&
        this.controls.target.distanceTo(this.transitionGoal.look) < 0.08
      ) {
        this.transitionGoal = null;
      }
    }

    this.controls.autoRotate = this.autoOrbit && this.cameraPreset !== 'CABIN';
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private getIntersectedObject(e: PointerEvent): THREE.Object3D | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickableObjects, false);
    return hits.length > 0 ? hits[0].object : null;
  }

  private handlePointerMove = (e: PointerEvent): void => {
    const hit = this.getIntersectedObject(e);
    if (hit && hit.userData.floorClick !== undefined) {
      this.hoveredFloor = hit.userData.floorClick as FloorIndex;
      this.renderer.domElement.style.cursor = 'pointer';
    } else if (hit && hit.userData.cabinClick) {
      this.hoveredFloor = null;
      this.renderer.domElement.style.cursor = 'pointer';
    } else {
      this.hoveredFloor = null;
      this.renderer.domElement.style.cursor = 'grab';
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerUp = (e: PointerEvent): void => {
    const moved = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    if (moved > 5) return; // Ignore orbit drags
    const hit = this.getIntersectedObject(e);
    if (!hit) return;
    if (hit.userData.cabinClick) {
      this.callbacks.onCabinClick?.();
    } else if (hit.userData.floorClick !== undefined) {
      this.callbacks.onFloorClick?.(hit.userData.floorClick as FloorIndex);
    }
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  };

  public dispose(): void {
    this.disposed = true;
    window.removeEventListener('resize', this.handleResize);
    this.renderer.domElement.removeEventListener('pointermove', this.handlePointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.handlePointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.handlePointerUp);
    this.controls.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
