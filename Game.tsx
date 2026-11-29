import {Canvas, useFrame, useThree} from '@react-three/fiber';
import {Bloom, EffectComposer} from '@react-three/postprocessing';
import {
  BallCollider,
  CuboidCollider,
  CylinderCollider,
  Physics,
  type RapierRigidBody,
  RigidBody,
} from '@react-three/rapier';
import type {MutableRefObject} from 'react';
import React, {
  Component,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {
  getConfig,
  getEndlessWaveSpec,
  THEME,
} from './constants';
import {
  ArrowVisual,
  CourtyardEnvironment,
  createBlossomPetalGeometry,
} from './CourtyardEnvironment';
import {InputSnapshot, useInput} from './input';
import type {
  GuideAnchorState,
  HitZone,
  PathRing,
  RoundHudState,
  SettledArrow,
  ShotFeedback,
} from './types';
import {
  clamp,
  gameAudio,
  isBodyAlive,
  tempEuler,
  tempMatrix,
  tempQuat,
  tempVec3,
  tempVec3B,
  toVec3,
} from './utils';
import {GameState} from './utils/helper';
import {tapVibrateLong, tapVibrateShort} from './utils/taptap';

// Module-scope static configs for <Canvas> (never inline objects on <Canvas>).
const CANVAS_DPR: [number, number] = [1, 1.5];
const MENU_CAMERA_POS: readonly [number, number, number] = [5.8, 2.42, 8.2];
const MENU_CAMERA_LOOK: readonly [number, number, number] = [-1.25, 1.48, 0.35];
const CANVAS_CAMERA_DEFAULTS = {
  fov: getConfig('fov'),
  near: 0.1,
  far: 200,
  position: [
    MENU_CAMERA_POS[0],
    MENU_CAMERA_POS[1],
    MENU_CAMERA_POS[2],
  ] as [number, number, number],
};
const SCENE_DEFAULT_PROPS = {
  background: new THREE.Color(getConfig('backgroundColor')),
};
const PHYSICS_GRAVITY: [number, number, number] = [0, getConfig('gravity'), 0];

// Module-scope scratch temporaries (allocation-free useFrame math).
const ANCHOR_POS: [number, number, number] = [0, 1.52, 3.65];
const ANCHOR_VEC = new THREE.Vector3(0, 1.52, 3.65);
const LEFT_FORK_TIP = new THREE.Vector3(-0.18, 1.58, 3.65);
const RIGHT_FORK_TIP = new THREE.Vector3(0.18, 1.58, 3.65);
const PARKED_POS: [number, number, number] = [0, -25, 0];

const PLAY_PLANE = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);
const raycaster = new THREE.Raycaster();
const pointerNdcVec = new THREE.Vector2();
const dragStartVec = new THREE.Vector3();
const dragCurrVec = new THREE.Vector3();
const arrowTailVec = new THREE.Vector3();
const bandMidVec = new THREE.Vector3();
const bandDirVec = new THREE.Vector3();
const yUpAxis = new THREE.Vector3(0, 1, 0);
const arrowForwardAxis = new THREE.Vector3(0, 0, -1);
const launchDirVec = new THREE.Vector3();
const launchVelVec = new THREE.Vector3();
const prevArrowPosVec = new THREE.Vector3(0, 1.52, 3.65);
const arrowDirVec = new THREE.Vector3(0, 0, -1);
const targetArrowQuat = new THREE.Quaternion();

// Sample points (forward offset along arrow -Z, collision radius) from tip to feathers
const ARROW_SAMPLES: ReadonlyArray<readonly [number, number]> = [
  [0.395, 0.022],
  [0.14, 0.02],
  [-0.12, 0.022],
  [-0.295, 0.052],
];

/** Exact top Y surface of courtyard flagstones, central runner, throwing mat, and pond curb. */
function getGroundSurfaceY(x: number, z: number): number {
  // Crimson & Gold Throwing Mat (x: -0.825..0.825, z: 3.025..4.175)
  if (Math.abs(x) <= 0.84 && z >= 3.01 && z <= 4.19) {
    return 0.067;
  }
  // Central Carved Stone Runner Strip (x: -0.825..0.825, z: -6.2..9.0)
  if (Math.abs(x) <= 0.84 && z >= -6.22 && z <= 9.02) {
    return 0.016;
  }
  // Bluestone Pond Curb (x: -1.37..-1.13, z: -8.6..13.8)
  if (x >= -1.39 && x <= -1.11 && z >= -8.62 && z <= 13.82) {
    return 0.15;
  }
  return 0.0;
}

const camDesiredVec = new THREE.Vector3();
const camLookTargetVec = new THREE.Vector3();
const camCurrentLookVec = new THREE.Vector3(
  MENU_CAMERA_LOOK[0],
  MENU_CAMERA_LOOK[1],
  MENU_CAMERA_LOOK[2],
);
const camBasePosVec = new THREE.Vector3(
  MENU_CAMERA_POS[0],
  MENU_CAMERA_POS[1],
  MENU_CAMERA_POS[2],
);
const camShakeOffsetVec = new THREE.Vector3();
const sunFocusVec = new THREE.Vector3();
const sunForwardVec = new THREE.Vector3();
const dotScaleVec = new THREE.Vector3(1, 1, 1);
const zeroScaleVec = new THREE.Vector3(0, 0, 0);
const tangentDirVec = new THREE.Vector3();

const SUN_FOCUS_DISTANCE = 10;
const SUN_OFFSET: readonly [number, number, number] = [12, 22, 14];
const SUN_SHADOW_EXTENT = 20;

const MAX_PULL_DIST = 1.65;
const MIN_FIRE_POWER = 0.14;
const TRAJECTORY_DOT_COUNT = 8;
const PATH_RING_RADIUS = 0.25;
const WALL_WREATH_SLOTS: ReadonlyArray<{x: number; y: number; z: number}> = [
  {x: -5.16, y: 2.52, z: 3.68},
  {x: -5.16, y: 2.82, z: 3.0},
  {x: -5.16, y: 2.52, z: 2.32},
];
const WALL_WREATH_ROT_Y = Math.PI / 2 - 0.44;
const TRAIL_POINTS = 14;
const TRAIL_SAMPLE_STEP = 0.045;
const PETAL_BURST_COUNT = 96;
const PETAL_BURST_PALETTE = [
  '#ff7aa2', // 桃粉
  '#ffb7cc', // 樱粉
  '#ffd166', // 杏黄
  '#ff5c6c', // 朱红花瓣
  '#c77dff', // 紫薇粉紫
  '#fff1f5', // 玉兰白
  '#ff9f59', // 丹桂橙
  '#7ae5b8', // 浅青翠瓣点缀
] as const;
const RIBBON_BURST_PALETTE = [
  '#ff4d5a', // 朱红彩条
  '#ffd23f', // 鎏金彩条
  '#2ceaa3', // 翠青彩条
  '#4cc9f0', // 天青彩条
  '#ff7eb6', // 桃粉彩条
  '#b57bff', // 紫罗兰彩条
  '#ff8c42', // 丹橘彩条
] as const;
const petalBurstScaleVec = new THREE.Vector3(1, 1, 1);
const ribbonBurstScaleVec = new THREE.Vector3(1, 1, 1);
const RING_POPUP_SLOTS = 3;
const RING_RIBBON_BURST_COUNT = 78;

/** Create a slender S-curved confetti ribbon strip geometry for wreath-pass bursts. */
function createConfettiRibbonGeometry(): THREE.PlaneGeometry {
  const geo = new THREE.PlaneGeometry(0.024, 0.165, 1, 6);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = (y / 0.165) + 0.5;
    const zWave = Math.sin(t * Math.PI * 2.0) * 0.018;
    const xTwist = Math.sin(t * Math.PI * 1.5) * 0.006;
    pos.setX(i, pos.getX(i) + xTwist);
    pos.setZ(i, zWave);
  }
  geo.computeVertexNormals();
  return geo;
}

interface RingPopupEvent {
  x: number;
  y: number;
  z: number;
  tiltX: number;
  count: number;
}

interface SceneProps {
  runId: number;
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  inputRef: MutableRefObject<InputSnapshot>;
  exitChat: (payload: Record<string, unknown>) => Promise<void>;
  gameStateRef: MutableRefObject<GameState>;
  isPaused: boolean;
  onHudSync: (hud: RoundHudState) => void;
  onLoadProgress?: (progress: number, statusText: string) => void;
  onSceneReady?: () => void;
  guideAnchorRef?: MutableRefObject<GuideAnchorState>;
  onFirstPlayerAction?: () => void;
}

/** Ornate Carved Rosewood & Gilded Brass Slingshot Stand (雕花红木曲臂弹弓架) at the throwing mat. */
function SlingshotRig({
  leftBandRef,
  rightBandRef,
  pouchRef,
}: {
  leftBandRef: React.RefObject<THREE.Mesh>;
  rightBandRef: React.RefObject<THREE.Mesh>;
  pouchRef: React.RefObject<THREE.Group>;
}) {
  const {pillarGeo, leftArmGeo, rightArmGeo, finialGeo} = useMemo(() => {
    // 1. Turned classical baluster post (y: 0.15 .. 1.15)
    const pillarPts = [
      new THREE.Vector2(0.0, 0.15),
      new THREE.Vector2(0.115, 0.15),
      new THREE.Vector2(0.105, 0.21),
      new THREE.Vector2(0.068, 0.28),
      new THREE.Vector2(0.056, 0.42),
      new THREE.Vector2(0.072, 0.58),
      new THREE.Vector2(0.052, 0.78),
      new THREE.Vector2(0.044, 0.96),
      new THREE.Vector2(0.064, 1.07),
      new THREE.Vector2(0.076, 1.12),
      new THREE.Vector2(0.06, 1.16),
      new THREE.Vector2(0.0, 1.16),
    ];
    const pGeo = new THREE.LatheGeometry(pillarPts, 18);

    // 2. Graceful S-curved left & right horn-shaped fork arms reaching (-0.18, 1.58, 0) & (+0.18, 1.58, 0)
    const leftCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.015, 1.14, 0),
      new THREE.Vector3(-0.085, 1.22, 0.018),
      new THREE.Vector3(-0.155, 1.38, 0.01),
      new THREE.Vector3(-0.18, 1.56, 0),
    ]);
    const rightCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.015, 1.14, 0),
      new THREE.Vector3(0.085, 1.22, 0.018),
      new THREE.Vector3(0.155, 1.38, 0.01),
      new THREE.Vector3(0.18, 1.56, 0),
    ]);
    const lGeo = new THREE.TubeGeometry(leftCurve, 18, 0.032, 12, false);
    const rGeo = new THREE.TubeGeometry(rightCurve, 18, 0.032, 12, false);

    // 3. Flared lotus-bud brass finial cap at fork tips
    const finialPts = [
      new THREE.Vector2(0.0, -0.04),
      new THREE.Vector2(0.038, -0.04),
      new THREE.Vector2(0.046, -0.015),
      new THREE.Vector2(0.032, 0.015),
      new THREE.Vector2(0.042, 0.032),
      new THREE.Vector2(0.022, 0.055),
      new THREE.Vector2(0.0, 0.068),
    ];
    const fGeo = new THREE.LatheGeometry(finialPts, 14);

    return {
      pillarGeo: pGeo,
      leftArmGeo: lGeo,
      rightArmGeo: rGeo,
      finialGeo: fGeo,
    };
  }, []);

  useEffect(() => {
    return () => {
      pillarGeo.dispose();
      leftArmGeo.dispose();
      rightArmGeo.dispose();
      finialGeo.dispose();
    };
  }, [pillarGeo, leftArmGeo, rightArmGeo, finialGeo]);

  return (
    <group>
      {/* Static Ornate Rosewood & Brass Y-Fork Slingshot Pedestal */}
      <group position={[0, 0, ANCHOR_POS[2]]}>
        {/* Stepped Octagonal Pedestal Base resting flush on Throwing Mat (y = 0.065) */}
        <mesh position={[0, 0.092, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.19, 0.23, 0.055, 8]} />
          <meshStandardMaterial color="#3c130d" roughness={0.48} />
        </mesh>
        <mesh position={[0, 0.138, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.14, 0.175, 0.038, 8]} />
          <meshStandardMaterial color="#b88835" metalness={0.78} roughness={0.28} />
        </mesh>

        {/* Turned Rosewood Baluster Post */}
        <mesh geometry={pillarGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#611e14"
            roughness={0.34}
            metalness={0.06}
            clearcoat={0.6}
            clearcoatRoughness={0.2}
          />
        </mesh>

        {/* Gilded Waist & Yoke Collar Rings */}
        <mesh position={[0, 0.58, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.072, 0.01, 10, 20]} />
          <meshStandardMaterial color="#dfb660" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[0, 1.12, 0]} castShadow>
          <cylinderGeometry args={[0.082, 0.068, 0.068, 12]} />
          <meshStandardMaterial color={THEME.bronzeGold} metalness={0.86} roughness={0.24} />
        </mesh>
        {/* Decorative Jade Cabochon Inlay on Yoke */}
        <mesh position={[0.078, 1.12, 0]}>
          <sphereGeometry args={[0.018, 10, 10]} />
          <meshStandardMaterial color="#39b88b" roughness={0.2} metalness={0.15} />
        </mesh>

        {/* Graceful Curved Rosewood Fork Arms */}
        <mesh geometry={leftArmGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#692116"
            roughness={0.34}
            metalness={0.05}
            clearcoat={0.58}
            clearcoatRoughness={0.2}
          />
        </mesh>
        <mesh geometry={rightArmGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#692116"
            roughness={0.34}
            metalness={0.05}
            clearcoat={0.58}
            clearcoatRoughness={0.2}
          />
        </mesh>

        {/* Brass Arm Cuffs */}
        <mesh position={[-0.095, 1.24, 0.016]} rotation={[0, 0, 0.72]}>
          <cylinderGeometry args={[0.037, 0.037, 0.036, 12]} />
          <meshStandardMaterial color="#dfb660" metalness={0.86} roughness={0.22} />
        </mesh>
        <mesh position={[0.095, 1.24, 0.016]} rotation={[0, 0, -0.72]}>
          <cylinderGeometry args={[0.037, 0.037, 0.036, 12]} />
          <meshStandardMaterial color="#dfb660" metalness={0.86} roughness={0.22} />
        </mesh>

        {/* Sculpted Lotus-Bud Brass Tip Finials & Cord Eyelets */}
        <group position={[-0.18, 1.58, 0]}>
          <mesh geometry={finialGeo} castShadow>
            <meshStandardMaterial color="#e6bf66" metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.038, 0.008, 8, 18]} />
            <meshStandardMaterial color="#c9953b" metalness={0.86} roughness={0.24} />
          </mesh>
        </group>
        <group position={[0.18, 1.58, 0]}>
          <mesh geometry={finialGeo} castShadow>
            <meshStandardMaterial color="#e6bf66" metalness={0.9} roughness={0.2} />
          </mesh>
          <mesh rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.038, 0.008, 8, 18]} />
            <meshStandardMaterial color="#c9953b" metalness={0.86} roughness={0.24} />
          </mesh>
        </group>
      </group>

      {/* Dynamic Crimson Silk-Braided Elastic Bowstrings */}
      <mesh ref={leftBandRef} castShadow>
        <cylinderGeometry args={[0.0115, 0.0115, 1, 8]} />
        <meshStandardMaterial color="#c43323" roughness={0.4} />
      </mesh>
      <mesh ref={rightBandRef} castShadow>
        <cylinderGeometry args={[0.0115, 0.0115, 1, 8]} />
        <meshStandardMaterial color="#c43323" roughness={0.4} />
      </mesh>

      {/* Handcrafted Leather & Gold-Eyelet Arrow Pouch */}
      <group ref={pouchRef}>
        <mesh castShadow>
          <boxGeometry args={[0.044, 0.048, 0.026]} />
          <meshStandardMaterial color="#5c2414" roughness={0.62} />
        </mesh>
        <mesh position={[-0.022, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.013, 0.0045, 8, 12]} />
          <meshStandardMaterial color="#e4bb62" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[0.022, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.013, 0.0045, 8, 12]} />
          <meshStandardMaterial color="#e4bb62" metalness={0.88} roughness={0.22} />
        </mesh>
      </group>
    </group>
  );
}

/** Procedural Qinghua Blue-and-White Porcelain texture with lotus vines, cloud motifs & gold bands. */
function createPorcelainVaseTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;

    // 1. Warm creamy celadon-white porcelain glaze background (V=1 top lip -> y=0, V=0 foot -> y=h)
    const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
    bgGrad.addColorStop(0, '#fcfaf3');
    bgGrad.addColorStop(0.38, '#f4f0e4');
    bgGrad.addColorStop(0.75, '#f8f5ec');
    bgGrad.addColorStop(1, '#ebe4d3');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle porcelain crackle/sheen stipple
    for (let i = 0; i < 1600; i++) {
      const px = ((i * 73) % w);
      const py = ((i * 197) % h);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(205,215,230,0.12)';
      ctx.fillRect(px, py, 2, 2);
    }

    const cobaltDark = '#1a3f7a';
    const cobaltMid = '#285ca8';
    const cobaltSoft = '#5285cc';
    const goldLeaf = '#cfa144';

    // 2. Top Neck Band (y: 12..118): Gilded lip trim + Key-Fret (回纹) + Upright Banana Leaves (蕉叶纹)
    ctx.fillStyle = goldLeaf;
    ctx.fillRect(0, 0, w, 12);
    ctx.fillStyle = cobaltDark;
    ctx.fillRect(0, 14, w, 5);
    ctx.fillRect(0, 42, w, 4);

    // Key-fret geometric border
    ctx.strokeStyle = cobaltMid;
    ctx.lineWidth = 3;
    const fretStep = 32;
    for (let x = 0; x < w; x += fretStep) {
      ctx.strokeRect(x + 4, 20, fretStep - 8, 18);
      ctx.fillStyle = cobaltSoft;
      ctx.fillRect(x + 11, 26, fretStep - 22, 6);
    }

    // Upright Banana-Leaf (蕉叶纹) spears around neck
    const leafCount = 16;
    const leafW = w / leafCount;
    for (let i = 0; i < leafCount; i++) {
      const cx = (i + 0.5) * leafW;
      ctx.beginPath();
      ctx.moveTo(cx - leafW * 0.38, 126);
      ctx.quadraticCurveTo(cx - leafW * 0.25, 80, cx, 50);
      ctx.quadraticCurveTo(cx + leafW * 0.25, 80, cx + leafW * 0.38, 126);
      ctx.closePath();
      ctx.fillStyle = cobaltSoft;
      ctx.fill();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = cobaltDark;
      ctx.stroke();

      // Central leaf vein
      ctx.beginPath();
      ctx.moveTo(cx, 56);
      ctx.lineTo(cx, 124);
      ctx.strokeStyle = '#f8f5ec';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 3. Shoulder Ruyi Cloud Collar (如意云肩纹, y: 132..190)
    ctx.fillStyle = goldLeaf;
    ctx.fillRect(0, 128, w, 5);
    ctx.fillStyle = cobaltDark;
    ctx.fillRect(0, 135, w, 4);

    const cloudCount = 12;
    const cloudW = w / cloudCount;
    for (let i = 0; i < cloudCount; i++) {
      const cx = (i + 0.5) * cloudW;
      ctx.beginPath();
      ctx.moveTo(cx - cloudW * 0.5, 140);
      ctx.quadraticCurveTo(cx - cloudW * 0.25, 178, cx, 186);
      ctx.quadraticCurveTo(cx + cloudW * 0.25, 178, cx + cloudW * 0.5, 140);
      ctx.closePath();
      ctx.fillStyle = cobaltMid;
      ctx.fill();
      ctx.strokeStyle = cobaltDark;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Inner white ruyi pearl
      ctx.beginPath();
      ctx.arc(cx, 158, 9, 0, Math.PI * 2);
      ctx.fillStyle = '#faf7ef';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, 158, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = goldLeaf;
      ctx.fill();
    }

    // 4. Main Belly Band: Scrolling Lotus & Peony Vine Motif (缠枝莲纹, y: 205..385)
    // Flowing continuous vine wave
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = 295 + Math.sin((x / w) * Math.PI * 12) * 34;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = cobaltMid;
    ctx.lineWidth = 5;
    ctx.stroke();

    // Secondary curling tendrils & leaves
    const blossomCount = 6;
    const span = w / blossomCount;
    for (let i = 0; i < blossomCount; i++) {
      const cx = (i + 0.5) * span;
      const cy = i % 2 === 0 ? 275 : 315;

      // Swirling tendril leaves flanking each lotus
      [-1, 1].forEach((dir) => {
        ctx.beginPath();
        ctx.moveTo(cx + dir * 24, cy + 10);
        ctx.bezierCurveTo(
          cx + dir * 56,
          cy - 28,
          cx + dir * 78,
          cy + 14,
          cx + dir * 48,
          cy + 36,
        );
        ctx.strokeStyle = cobaltSoft;
        ctx.lineWidth = 4;
        ctx.stroke();

        // Small curled leaf tip
        ctx.beginPath();
        ctx.ellipse(
          cx + dir * 56,
          cy - 6,
          14,
          7,
          dir * 0.5,
          0,
          Math.PI * 2,
        );
        ctx.fillStyle = cobaltMid;
        ctx.fill();
      });

      // Multi-layered Lotus Blossom
      for (let p = 0; p < 8; p++) {
        const ang = (p / 8) * Math.PI * 2;
        const px = cx + Math.cos(ang) * 26;
        const py = cy + Math.sin(ang) * 20;
        ctx.beginPath();
        ctx.ellipse(px, py, 16, 9, ang, 0, Math.PI * 2);
        ctx.fillStyle = p % 2 === 0 ? cobaltMid : cobaltSoft;
        ctx.fill();
        ctx.strokeStyle = cobaltDark;
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Inner crisp white lotus petals
      for (let p = 0; p < 6; p++) {
        const ang = (p / 6) * Math.PI * 2 + 0.3;
        const px = cx + Math.cos(ang) * 13;
        const py = cy + Math.sin(ang) * 10;
        ctx.beginPath();
        ctx.ellipse(px, py, 9, 5.5, ang, 0, Math.PI * 2);
        ctx.fillStyle = '#fcfaf3';
        ctx.fill();
      }

      // Gilded lotus seedpod center
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.fillStyle = goldLeaf;
      ctx.fill();
      ctx.strokeStyle = cobaltDark;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 5. Lower Foot Petal Band (仰莲瓣纹, y: 405..512)
    ctx.fillStyle = cobaltDark;
    ctx.fillRect(0, 398, w, 4);
    ctx.fillStyle = goldLeaf;
    ctx.fillRect(0, 404, w, 4);

    const petalCount = 16;
    const petalW = w / petalCount;
    for (let i = 0; i < petalCount; i++) {
      const cx = (i + 0.5) * petalW;
      ctx.beginPath();
      ctx.moveTo(cx - petalW * 0.44, 486);
      ctx.quadraticCurveTo(cx - petalW * 0.32, 422, cx, 412);
      ctx.quadraticCurveTo(cx + petalW * 0.32, 422, cx + petalW * 0.44, 486);
      ctx.closePath();
      ctx.fillStyle = cobaltSoft;
      ctx.fill();
      ctx.strokeStyle = cobaltDark;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, 448, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#faf7ef';
      ctx.fill();
    }

    ctx.fillStyle = cobaltDark;
    ctx.fillRect(0, 490, w, 8);
    ctx.fillStyle = goldLeaf;
    ctx.fillRect(0, 500, w, 12);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function isSpriteDigitGap(ch: string, next: string): boolean {
  return (
    ((ch >= '0' && ch <= '9') || ch === '+' || ch === '×') &&
    next >= '0' &&
    next <= '9'
  );
}

function drawCenteredSpacedSpriteText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  digitGap: number,
  mode: 'fill' | 'stroke',
) {
  let totalW = 0;
  for (let i = 0; i < text.length; i++) {
    totalW += ctx.measureText(text[i]).width;
    if (i < text.length - 1 && isSpriteDigitGap(text[i], text[i + 1])) {
      totalW += digitGap;
    }
  }
  let curX = centerX - totalW * 0.5;
  ctx.save();
  ctx.textAlign = 'left';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (mode === 'stroke') {
      ctx.strokeText(ch, curX, y);
    } else {
      ctx.fillText(ch, curX, y);
    }
    curX += ctx.measureText(ch).width;
    if (i < text.length - 1 && isSpriteDigitGap(ch, text[i + 1])) {
      curX += digitGap;
    }
  }
  ctx.restore();
}

/** Canvas-drawn 3D floating calligraphy feedback billboard above the Pitch-Pot (zero DOM). */
function PotFeedbackCanvasSprite({
  feedback,
}: {
  feedback: ShotFeedback | null;
}) {
  const spriteRef = useRef<THREE.Sprite>(null);
  const matRef = useRef<THREE.SpriteMaterial>(null);
  const animRef = useRef({id: -1, age: 0});

  const {canvas, texture} = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 512;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return {canvas: c, texture: tex};
  }, []);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  const drawFeedbackToCanvas = useCallback(
    (fb: ShotFeedback | null) => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      if (!fb) {
        texture.needsUpdate = true;
        return;
      }

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;

      if (fb.zone === 'miss') {
        ctx.font = `800 56px ${THEME.titleFontFamily}`;
        ctx.lineWidth = 10;
        ctx.strokeStyle = '#1f0a06';
        ctx.strokeText(fb.label, w * 0.5, h * 0.52);
        ctx.shadowColor = 'rgba(0,0,0,0.9)';
        ctx.shadowBlur = 12;
        ctx.fillStyle = '#ffe4c4';
        ctx.fillText(fb.label, w * 0.5, h * 0.52);
      } else {
        const isEar = fb.zone === 'ear_left' || fb.zone === 'ear_right';
        const mainColor = isEar ? '#ff4d2e' : '#ffe642';
        const sparkleColor = fb.zone === 'main_mouth' ? '#ff5a36' : '#ffe44d';
        const scoreColor = isEar ? '#ffe84d' : '#ff5130';
        const strokeColor = isEar ? '#2d0604' : '#260a03';
        const glowColor = isEar
          ? 'rgba(255, 94, 58, 0.88)'
          : 'rgba(255, 216, 58, 0.85)';

        // 1. Main calligraphic exclamation + flanking petal/star ornaments
        const mainSize = isEar ? 96 : 82;
        ctx.font = `900 ${mainSize}px ${THEME.titleFontFamily}`;
        const labelW = ctx.measureText(fb.label).width;
        const mainY = fb.subLabel ? 155 : 180;

        ctx.shadowColor = glowColor;
        ctx.shadowBlur = 24;
        ctx.lineWidth = 14;
        ctx.strokeStyle = strokeColor;
        ctx.strokeText(fb.label, w * 0.5, mainY);
        ctx.fillStyle = mainColor;
        ctx.fillText(fb.label, w * 0.5, mainY);

        // Decorative floral & star sparks flanking the title
        ctx.font = `700 44px ${THEME.titleFontFamily}`;
        ctx.lineWidth = 8;
        ctx.strokeStyle = strokeColor;
        const leftX = w * 0.5 - labelW * 0.5 - 44;
        const rightX = w * 0.5 + labelW * 0.5 + 44;
        ctx.strokeText('✿', leftX, mainY - 4);
        ctx.fillStyle = sparkleColor;
        ctx.fillText('✿', leftX, mainY - 4);
        ctx.strokeText('✦', rightX, mainY - 4);
        ctx.fillText('✦', rightX, mainY - 4);

        // 2. Crisp +Points readout
        if (fb.points > 0) {
          const scoreStr = `+${fb.points}`;
          const scoreY = fb.subLabel ? 266 : 292;
          ctx.font = `900 92px ${THEME.titleFontFamily}`;
          ctx.shadowColor = 'rgba(255, 140, 40, 0.78)';
          ctx.shadowBlur = 20;
          ctx.lineWidth = 13;
          ctx.strokeStyle = '#240603';
          drawCenteredSpacedSpriteText(ctx, scoreStr, w * 0.5, scoreY, 9, 'stroke');
          ctx.fillStyle = scoreColor;
          drawCenteredSpacedSpriteText(ctx, scoreStr, w * 0.5, scoreY, 9, 'fill');
        }

        // 3. Jade sub-label (ring multiplier / combo / life restored / wave up)
        if (fb.subLabel) {
          const subY = 354;
          ctx.font = `800 38px ${THEME.titleFontFamily}`;
          ctx.shadowColor = 'rgba(0, 0, 0, 0.9)';
          ctx.shadowBlur = 12;
          ctx.lineWidth = 9;
          ctx.strokeStyle = '#072219';
          drawCenteredSpacedSpriteText(ctx, fb.subLabel, w * 0.5, subY, 3, 'stroke');
          ctx.fillStyle = '#5effc3';
          drawCenteredSpacedSpriteText(ctx, fb.subLabel, w * 0.5, subY, 3, 'fill');
        }
      }

      ctx.restore();
      texture.needsUpdate = true;
    },
    [canvas, texture],
  );

  useEffect(() => {
    if (feedback && feedback.id !== animRef.current.id) {
      animRef.current.id = feedback.id;
      animRef.current.age = 0;
    }
    drawFeedbackToCanvas(feedback);
    if (feedback && typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => drawFeedbackToCanvas(feedback)).catch(() => {});
    }
  }, [feedback, drawFeedbackToCanvas]);

  useFrame((_, delta) => {
    const sp = spriteRef.current;
    const mat = matRef.current;
    if (!sp || !mat) return;
    if (!feedback) {
      sp.visible = false;
      return;
    }
    sp.visible = true;
    const dt = Math.min(delta, 0.05);
    animRef.current.age += dt;
    const t = animRef.current.age;

    // Elastic pop-in -> gentle float -> smooth fade out
    let s = 1;
    let yOff = 0;
    if (t < 0.16) {
      const u = t / 0.16;
      s = 0.35 + u * 0.87;
      yOff = -0.18 + u * 0.22;
    } else if (t < 0.32) {
      const u = (t - 0.16) / 0.16;
      s = 1.22 - u * 0.22;
      yOff = 0.04 + u * 0.08;
    } else {
      yOff = 0.12 + Math.min(0.18, (t - 0.32) * 0.14);
    }

    const totalDur = feedback.zone === 'miss' ? 0.95 : 1.45;
    const fadeStart = totalDur - 0.28;
    const alpha =
      t > fadeStart ? clamp(1 - (t - fadeStart) / 0.28, 0, 1) : 1;

    sp.position.set(0, 1.98 + yOff, 0);
    sp.scale.set(2.85 * s, 1.425 * s, 1);
    mat.opacity = alpha;
  });

  return (
    <sprite
      ref={spriteRef}
      position={[0, 1.98, 0]}
      scale={[2.85, 1.425, 1]}
      visible={Boolean(feedback)}
      renderOrder={10}>
      <spriteMaterial
        ref={matRef}
        map={texture}
        transparent
        depthTest={false}
        depthWrite={false}
        toneMapped={false}
      />
    </sprite>
  );
}

/** Graceful Porcelain Double-Ear Flower Vase (青花描金双耳赏瓶) with exact sensor alignment. */
function PitchPot({
  potBodyRef,
  initialY,
  initialZ,
  settledInPot,
  hitFlash,
  lastFeedback,
}: {
  potBodyRef: React.RefObject<RapierRigidBody>;
  initialY: number;
  initialZ: number;
  settledInPot: SettledArrow[];
  hitFlash: HitZone | null;
  lastFeedback: ShotFeedback | null;
}) {
  // 10 cuboid segments forming the hollow cylindrical neck & wide mouth rim
  const neckWallSegments = useMemo(() => {
    const segs: Array<{
      x: number;
      z: number;
      rotY: number;
    }> = [];
    const count = 10;
    const radius = 0.215;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      segs.push({
        x: Math.cos(ang) * radius,
        z: Math.sin(ang) * radius,
        rotY: -ang,
      });
    }
    return segs;
  }, []);

  // Sculpted classical Chinese baluster vase profile (y: 0.36..1.22)
  const vaseGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.18, 0.36),
      new THREE.Vector2(0.195, 0.385),
      new THREE.Vector2(0.172, 0.415),
      new THREE.Vector2(0.225, 0.46),
      new THREE.Vector2(0.285, 0.55),
      new THREE.Vector2(0.295, 0.64),
      new THREE.Vector2(0.255, 0.74),
      new THREE.Vector2(0.195, 0.84),
      new THREE.Vector2(0.168, 0.94),
      new THREE.Vector2(0.172, 1.04),
      new THREE.Vector2(0.185, 1.14),
      new THREE.Vector2(0.208, 1.22),
    ];
    return new THREE.LatheGeometry(pts, 40);
  }, []);

  const vaseTex = useMemo(() => createPorcelainVaseTexture(), []);

  useEffect(() => {
    return () => {
      vaseGeo.dispose();
      vaseTex.dispose();
    };
  }, [vaseGeo, vaseTex]);

  const isMainFlash = hitFlash === 'main_mouth';
  const isNearEarFlash = hitFlash === 'ear_left';
  const isFarEarFlash = hitFlash === 'ear_right';

  return (
    <RigidBody
      ref={potBodyRef}
      type="kinematicPosition"
      colliders={false}
      position={[0, initialY, initialZ]}
      name="pot_body">
      {/* Telescoping Stone Lift Pillar Collider (covers y <= 0 down to floor during vertical waves) */}
      <CuboidCollider args={[0.37, 0.78, 0.37]} position={[0, -0.78, 0]} />
      {/* Red-lacquer wooden pedestal colliders matching stepped visual tiers (y: 0..0.36) */}
      <CuboidCollider args={[0.44, 0.05, 0.44]} position={[0, 0.05, 0]} />
      <CuboidCollider args={[0.41, 0.13, 0.41]} position={[0, 0.23, 0]} />
      {/* Vase belly solid lower body collider (y: 0.36..0.78) */}
      <CylinderCollider args={[0.21, 0.29]} position={[0, 0.57, 0]} />
      {/* Interior floor stopper inside vase so scored arrows rest nicely */}
      <CylinderCollider args={[0.04, 0.21]} position={[0, 0.43, 0]} />

      {/* Hollow neck & mouth rim colliders (10 segments around clear inner radius ~0.19) */}
      {neckWallSegments.map((s, idx) => (
        <CuboidCollider
          key={idx}
          args={[0.022, 0.23, 0.072]}
          position={[s.x, 1.0, s.z]}
          rotation={[0, s.rotY, 0]}
          restitution={0.35}
          friction={0.4}
        />
      ))}

      {/* Main Mouth Interior Sensor (y: 1.05) */}
      <CylinderCollider
        args={[0.09, 0.178]}
        position={[0, 1.05, 0]}
        sensor
        name="sensor_main_mouth"
      />
      {/* Near Ear (+Z, left side of vase in side-view) Interior Sensor */}
      <CylinderCollider
        args={[0.08, 0.088]}
        position={[0, 1.12, 0.315]}
        sensor
        name="sensor_ear_left"
      />
      {/* Far Ear (-Z, right side of vase in side-view) Interior Sensor */}
      <CylinderCollider
        args={[0.08, 0.088]}
        position={[0, 1.12, -0.315]}
        sensor
        name="sensor_ear_right"
      />

      {/* --- VISUAL MESHES --- */}
      <group>
        {/* Telescoping Carved Stone Lift Pillar (roots vase smoothly to floor during vertical waves) */}
        <mesh position={[0, -0.78, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.68, 1.56, 0.68]} />
          <meshStandardMaterial color="#676c68" roughness={0.88} />
        </mesh>
        <mesh position={[0, -0.02, 0]} receiveShadow>
          <boxGeometry args={[0.74, 0.05, 0.74]} />
          <meshStandardMaterial color="#9c7538" metalness={0.65} roughness={0.35} />
        </mesh>

        {/* Carved Rosewood Pedestal */}
        <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.88, 0.1, 0.88]} />
          <meshStandardMaterial color="#4a1711" roughness={0.55} />
        </mesh>
        <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.74, 0.2, 0.74]} />
          <meshStandardMaterial color="#652118" roughness={0.48} />
        </mesh>
        <mesh position={[0, 0.33, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.82, 0.06, 0.82]} />
          <meshStandardMaterial color={THEME.bronzeGold} metalness={0.72} roughness={0.28} />
        </mesh>

        {/* Sculpted Qinghua Porcelain Vase Body (LatheGeometry with floral glaze texture) */}
        <mesh geometry={vaseGeo} castShadow receiveShadow>
          <meshPhysicalMaterial
            map={vaseTex}
            roughness={0.18}
            metalness={0.05}
            clearcoat={0.85}
            clearcoatRoughness={0.12}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Dark Hollow Interior Cavity Lining */}
        <mesh position={[0, 0.9, 0]}>
          <cylinderGeometry args={[0.162, 0.155, 0.42, 24]} />
          <meshStandardMaterial color="#18120e" roughness={0.95} />
        </mesh>

        {/* Gilded Gold Lip Rim */}
        <mesh position={[0, 1.22, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.208, 0.022, 14, 36]} />
          <meshStandardMaterial
            color={isMainFlash ? '#fff0a8' : '#dfb660'}
            metalness={0.88}
            roughness={0.2}
            emissive={isMainFlash ? '#ffbf3f' : '#000000'}
            emissiveIntensity={isMainFlash ? 1.15 : 0}
          />
        </mesh>

        {/* Gilded Shoulder & Foot Accent Rings */}
        <mesh position={[0, 0.84, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.197, 0.011, 10, 32]} />
          <meshStandardMaterial color="#d8ae56" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[0, 0.385, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.194, 0.011, 10, 32]} />
          <meshStandardMaterial color="#d8ae56" metalness={0.88} roughness={0.22} />
        </mesh>

        {/* Near Porcelain-Gold Ear Handle (+Z, left of vase in side-view) */}
        <group position={[0, 1.11, 0.315]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.088, 0.088, 0.15, 20, 1, true]} />
            <meshPhysicalMaterial
              color="#f3efe3"
              roughness={0.2}
              clearcoat={0.8}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh position={[0, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.088, 0.015, 10, 24]} />
            <meshStandardMaterial
              color={isNearEarFlash ? '#fff0a8' : '#e0b85c'}
              metalness={0.88}
              roughness={0.22}
              emissive={isNearEarFlash ? '#ffbf3f' : '#000000'}
              emissiveIntensity={isNearEarFlash ? 1.4 : 0}
            />
          </mesh>
          <mesh position={[0, -0.075, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.088, 0.012, 10, 24]} />
            <meshStandardMaterial color="#214f96" roughness={0.25} />
          </mesh>
          {/* Sculpted upper & lower scroll brackets connecting ear to vase neck */}
          <mesh position={[0, 0.04, -0.1]}>
            <boxGeometry args={[0.036, 0.04, 0.09]} />
            <meshStandardMaterial color="#d8ae56" metalness={0.82} roughness={0.26} />
          </mesh>
          <mesh position={[0, -0.045, -0.1]}>
            <boxGeometry args={[0.036, 0.04, 0.09]} />
            <meshStandardMaterial color="#214f96" roughness={0.25} />
          </mesh>
        </group>

        {/* Far Porcelain-Gold Ear Handle (-Z, right of vase in side-view) */}
        <group position={[0, 1.11, -0.315]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.088, 0.088, 0.15, 20, 1, true]} />
            <meshPhysicalMaterial
              color="#f3efe3"
              roughness={0.2}
              clearcoat={0.8}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh position={[0, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.088, 0.015, 10, 24]} />
            <meshStandardMaterial
              color={isFarEarFlash ? '#fff0a8' : '#e0b85c'}
              metalness={0.88}
              roughness={0.22}
              emissive={isFarEarFlash ? '#ffbf3f' : '#000000'}
              emissiveIntensity={isFarEarFlash ? 1.4 : 0}
            />
          </mesh>
          <mesh position={[0, -0.075, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.088, 0.012, 10, 24]} />
            <meshStandardMaterial color="#214f96" roughness={0.25} />
          </mesh>
          <mesh position={[0, 0.04, 0.1]}>
            <boxGeometry args={[0.036, 0.04, 0.09]} />
            <meshStandardMaterial color="#d8ae56" metalness={0.82} roughness={0.26} />
          </mesh>
          <mesh position={[0, -0.045, 0.1]}>
            <boxGeometry args={[0.036, 0.04, 0.09]} />
            <meshStandardMaterial color="#214f96" roughness={0.25} />
          </mesh>
        </group>

        {/* Scored arrows seated inside the vase (move automatically with the vase!) */}
        {settledInPot.map((arrow) => (
          <group
            key={arrow.id}
            position={arrow.position}
            rotation={arrow.rotation}>
            <ArrowVisual />
          </group>
        ))}

        {/* Canvas-drawn 3D Celebratory Calligraphy Feedback above the pot */}
        <PotFeedbackCanvasSprite feedback={lastFeedback} />
      </group>
    </RigidBody>
  );
}

/** Colorful sculpted flower petal fountain erupting upward out of the pot mouth on hit. */
function PetalFountainBurst({
  petalSignalRef,
  isPaused,
}: {
  petalSignalRef: MutableRefObject<{
    active: boolean;
    x: number;
    y: number;
    z: number;
    big: boolean;
  }>;
  isPaused: boolean;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const poolRef = useRef(
    Array.from({length: PETAL_BURST_COUNT}, () => ({
      x: 0,
      y: -30,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      size: 1,
      phase: 0,
      life: 0,
      maxLife: 2.0,
    })),
  );

  // Sculpted organic curved blossom petal geometry
  const petalGeo = useMemo(() => createBlossomPetalGeometry(1), []);

  useEffect(() => {
    return () => {
      petalGeo.dispose();
    };
  }, [petalGeo]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const col = new THREE.Color();
    for (let i = 0; i < PETAL_BURST_COUNT; i++) {
      col.set(PETAL_BURST_PALETTE[i % PETAL_BURST_PALETTE.length]);
      mesh.setColorAt(i, col);
    }
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, []);

  useFrame(({clock}, delta) => {
    if (isPaused || !meshRef.current) return;
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const sig = petalSignalRef.current;

    if (sig.active) {
      sig.active = false;
      const power = sig.big ? 1.25 : 1.0;
      for (let i = 0; i < PETAL_BURST_COUNT; i++) {
        const p = poolRef.current[i];
        // Spawn inside the pot mouth opening and erupt upward in a blooming conical fountain
        const ang = (i / PETAL_BURST_COUNT) * Math.PI * 2 + Math.random() * 0.45;
        const spawnR = Math.random() * 0.11;
        const coneSpeed = (0.5 + Math.random() * 1.55) * power;
        p.x = sig.x + Math.cos(ang) * spawnR;
        p.y = sig.y + Math.random() * 0.06;
        p.z = sig.z + Math.sin(ang) * spawnR;
        p.vx = Math.cos(ang) * coneSpeed;
        p.vy = (3.2 + Math.random() * 2.4) * power;
        p.vz = Math.sin(ang) * coneSpeed;
        p.rx = Math.random() * Math.PI * 2;
        p.ry = Math.random() * Math.PI * 2;
        p.rz = Math.random() * Math.PI * 2;
        p.vrx = (Math.random() - 0.5) * 9.5;
        p.vry = (Math.random() - 0.5) * 8.0;
        p.vrz = (Math.random() - 0.5) * 9.5;
        p.size = 0.85 + Math.random() * 0.55;
        p.phase = Math.random() * Math.PI * 2;
        p.maxLife = 1.7 + Math.random() * 0.85;
        p.life = p.maxLife;
      }
    }

    for (let i = 0; i < PETAL_BURST_COUNT; i++) {
      const p = poolRef.current[i];
      if (p.life > 0) {
        p.life -= dt;
        // Air drag & airy petal sway for graceful floral drift
        p.vx *= Math.max(0, 1 - 1.65 * dt);
        p.vz *= Math.max(0, 1 - 1.55 * dt);
        p.vy = (p.vy - 3.9 * dt) * Math.max(0, 1 - 1.05 * dt);

        p.x += (p.vx + Math.sin(t * 5.2 + p.phase) * 0.34) * dt;
        p.y += p.vy * dt;
        p.z += (p.vz + Math.cos(t * 4.5 + p.phase) * 0.3) * dt;

        if (p.y < 0.03) {
          p.y = 0.03;
          p.vx *= 0.72;
          p.vz *= 0.72;
          p.vy = 0;
          p.vrx *= 0.85;
          p.vrz *= 0.85;
        }

        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
        p.rz += p.vrz * dt;

        const fade = clamp(p.life / 0.42, 0, 1) * p.size;
        tempVec3.set(p.x, p.y, p.z);
        tempEuler.set(p.rx, p.ry, p.rz);
        tempQuat.setFromEuler(tempEuler);
        petalBurstScaleVec.set(fade, fade, fade);
        tempMatrix.compose(tempVec3, tempQuat, petalBurstScaleVec);
      } else {
        tempVec3.set(0, -30, 0);
        tempQuat.identity();
        tempMatrix.compose(tempVec3, tempQuat, zeroScaleVec);
      }
      meshRef.current.setMatrixAt(i, tempMatrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      geometry={petalGeo}
      frustumCulled={false}
      args={[undefined, undefined, PETAL_BURST_COUNT]}>
      <meshStandardMaterial
        roughness={0.48}
        metalness={0.04}
        side={THREE.DoubleSide}
      />
    </instancedMesh>
  );
}

interface RingFlightState extends PathRing {
  curX: number;
  curY: number;
  curZ: number;
  curRotX: number;
  curRotY: number;
  curRotZ: number;
  startX: number;
  startY: number;
  startZ: number;
  startRotX: number;
  startRotY: number;
  targetX: number;
  targetZ: number;
  targetRotY: number;
  animTime: number;
  animDuration: number;
  animDelay: number;
  arcLift: number;
}

/** Create 3 persistent wreath slots initially hung on the back courtyard wall opposite the camera. */
function createInitialRingStates(): RingFlightState[] {
  return WALL_WREATH_SLOTS.map((slot, idx) => ({
    id: idx,
    z: slot.z,
    baseY: slot.y,
    y: slot.y,
    radius: PATH_RING_RADIUS,
    tiltX: 0,
    bobAmp: 0.075,
    bobSpeed: 0.95 + idx * 0.18,
    phase: idx * 2.1 + 0.4,
    passed: false,
    deployed: false,
    curX: slot.x,
    curY: slot.y,
    curZ: slot.z,
    curRotX: 0,
    curRotY: WALL_WREATH_ROT_Y,
    curRotZ: 0,
    startX: slot.x,
    startY: slot.y,
    startZ: slot.z,
    startRotX: 0,
    startRotY: WALL_WREATH_ROT_Y,
    targetX: slot.x,
    targetZ: slot.z,
    targetRotY: WALL_WREATH_ROT_Y,
    animTime: 1,
    animDuration: 1,
    animDelay: 0,
    arcLift: 0,
  }));
}

/** Compute 3 physically reachable trajectory positions from wave 2 onward (none in wave 1). */
function computeTrajectoryRingTargets(
  potY: number,
  potZ: number,
  wave: number,
) {
  if (wave <= 1) return null;
  const y0 = ANCHOR_POS[1];
  const z0 = ANCHOR_POS[2];
  const yT = potY + 1.24;
  const zT = potZ;
  const g = getConfig('gravity');

  const dist = Math.abs(z0 - zT);
  const baseT = 0.64 + dist * 0.068;
  const highArcChance = Math.random();
  const arcExtra =
    highArcChance < 0.35
      ? 0.04 + Math.random() * 0.14
      : highArcChance < 0.72
        ? 0.26 + Math.random() * 0.22
        : 0.48 + Math.random() * 0.18;
  const T = clamp(baseT + arcExtra, 0.88, 1.54);
  const vz = (zT - z0) / T;
  const vy0 = (yT - y0 - 0.5 * g * T * T) / T;

  const fractions = [0.28, 0.52, 0.76];
  return fractions.map((u, idx) => {
    const t = u * T;
    const z = z0 + vz * t;
    const rawY = y0 + vy0 * t + 0.5 * g * t * t;
    const vyAt = vy0 + g * t;
    const tiltX = Math.atan2(vyAt, Math.max(0.01, -vz));
    const yJitter =
      idx === 1 ? (Math.random() - 0.35) * 0.26 : (Math.random() - 0.4) * 0.16;
    const baseY = clamp(rawY + yJitter, 1.55, 4.35);
    const bobAmp = wave >= 3 ? Math.min(0.24, 0.11 + (wave - 3) * 0.03) : 0.075;
    const bobSpeed = wave >= 3 ? 1.25 + idx * 0.24 : 0.95 + idx * 0.18;
    return {z, baseY, tiltX, bobAmp, bobSpeed};
  });
}

/** Smoothly transition the 3 persistent wreaths between wall hooks and mid-air trajectory spots. */
function applyRingTargets(
  rings: RingFlightState[],
  potY: number,
  potZ: number,
  wave: number,
  instant = false,
): void {
  const targets = computeTrajectoryRingTargets(potY, potZ, wave);
  for (let idx = 0; idx < rings.length; idx++) {
    const r = rings[idx];
    const wall = WALL_WREATH_SLOTS[idx];
    const wasDeployed = r.deployed;

    r.passed = false;
    r.startX = r.curX;
    r.startY = r.curY;
    r.startZ = r.curZ;
    r.startRotX = r.curRotX;
    r.startRotY = r.curRotY;

    if (!targets) {
      r.deployed = false;
      r.targetX = wall.x;
      r.baseY = wall.y;
      r.targetZ = wall.z;
      r.z = wall.z;
      r.tiltX = 0;
      r.targetRotY = WALL_WREATH_ROT_Y;
      if (instant || !wasDeployed) {
        r.curX = wall.x;
        r.curY = wall.y;
        r.y = wall.y;
        r.curZ = wall.z;
        r.curRotX = 0;
        r.curRotY = WALL_WREATH_ROT_Y;
        r.curRotZ = 0;
        r.animDuration = 1;
        r.animTime = 1;
        r.animDelay = 0;
        r.arcLift = 0;
      } else {
        r.animTime = 0;
        r.animDelay = (rings.length - 1 - idx) * 0.09;
        r.animDuration = 0.84;
        r.arcLift = 0.36;
      }
    } else {
      const t = targets[idx];
      r.deployed = true;
      r.targetX = 0;
      r.baseY = t.baseY;
      r.targetZ = t.z;
      r.z = t.z;
      r.tiltX = t.tiltX;
      r.targetRotY = 0;
      r.bobAmp = t.bobAmp;
      r.bobSpeed = t.bobSpeed;
      if (instant) {
        r.curX = 0;
        r.curY = t.baseY;
        r.y = t.baseY;
        r.curZ = t.z;
        r.curRotX = t.tiltX;
        r.curRotY = 0;
        r.curRotZ = 0;
        r.animDuration = 1;
        r.animTime = 1;
        r.animDelay = 0;
        r.arcLift = 0;
      } else if (!wasDeployed) {
        // Peel off the wall hooks one after another and fly gracefully into the courtyard sky
        r.animTime = 0;
        r.animDelay = idx * 0.13;
        r.animDuration = 0.96;
        r.arcLift = 0.5 + idx * 0.08;
      } else {
        // Already airborne -> glide smoothly to updated wave heights/positions
        r.animTime = 0;
        r.animDelay = idx * 0.05;
        r.animDuration = 0.58;
        r.arcLift = 0.14;
      }
    }
  }
}

function toPathRingSnapshots(rings: RingFlightState[]): PathRing[] {
  return rings.map((r) => ({
    id: r.id,
    z: r.curZ,
    baseY: r.baseY,
    y: r.curY,
    radius: r.radius,
    tiltX: r.tiltX,
    bobAmp: r.bobAmp,
    bobSpeed: r.bobSpeed,
    phase: r.phase,
    passed: r.passed,
    deployed: r.deployed,
  }));
}

const WREATH_BLOSSOM_ANGLES = [0.45, 1.35, 2.35, 3.45, 4.35, 5.45] as const;
const WREATH_LEAF_ANGLES = [0.05, 0.92, 1.88, 2.85, 3.92, 4.95, 5.85] as const;

/** Poetic Peach-Blossom & Willow Wind-Chime Wreath (桃花竹枝风铃花环) hung on wall or floating in air. */
function PathRingMesh({
  ring,
  groupRef,
  isPaused,
}: {
  ring: PathRing;
  groupRef: (el: THREE.Group | null) => void;
  isPaused: boolean;
}) {
  const passed = ring.passed;
  const chimeRef = useRef<THREE.Group>(null);
  const blossomRadius = ring.radius + 0.018;

  const contentRef = useRef<THREE.Group>(null);
  const pulseRef = useRef({wasPassed: false, timer: 0});

  useFrame(({clock}, delta) => {
    if (isPaused) return;
    const t = clock.getElapsedTime();
    if (chimeRef.current) {
      const swayBoost = passed ? 0.24 : ring.deployed ? 0.14 : 0.075;
      const depthSway = ring.deployed ? 0.09 : 0.032;
      chimeRef.current.rotation.z = Math.sin(t * 2.2 + ring.phase) * swayBoost;
      chimeRef.current.rotation.x = Math.cos(t * 1.6 + ring.phase) * depthSway;
    }
    if (passed && !pulseRef.current.wasPassed) {
      pulseRef.current.wasPassed = true;
      pulseRef.current.timer = 0.36;
    } else if (!passed) {
      pulseRef.current.wasPassed = false;
      pulseRef.current.timer = 0;
    }
    if (contentRef.current) {
      if (pulseRef.current.timer > 0) {
        pulseRef.current.timer = Math.max(0, pulseRef.current.timer - Math.min(delta, 0.05));
        const u = 1 - pulseRef.current.timer / 0.36;
        const pop = 1 + Math.sin(u * Math.PI) * 0.22;
        contentRef.current.scale.setScalar(pop);
      } else {
        contentRef.current.scale.setScalar(1);
      }
    }
  });

  return (
    <group
      ref={groupRef}
      position={[
        ring.deployed ? 0 : WALL_WREATH_SLOTS[ring.id]?.x ?? -5.16,
        ring.y,
        ring.z,
      ]}
      rotation={[
        ring.tiltX,
        ring.deployed ? 0 : WALL_WREATH_ROT_Y,
        0,
      ]}>
      {/* Slight Y yaw makes the open floral wreath clearly readable from the side camera */}
      <group ref={contentRef} rotation={[0, 0.44, 0]}>
        {/* Primary Natural Willow-Vine Branch Hoop */}
        <mesh castShadow>
          <torusGeometry args={[blossomRadius, 0.015, 10, 32]} />
          <meshStandardMaterial
            color={passed ? '#38b57d' : '#5e3c22'}
            roughness={0.78}
            metalness={0.08}
            emissive={passed ? '#10b981' : '#000000'}
            emissiveIntensity={passed ? 0.55 : 0}
          />
        </mesh>
        {/* Secondary Intertwined Spring-Twig Vine */}
        <mesh rotation={[0.14, 0.1, 0.4]} castShadow>
          <torusGeometry args={[blossomRadius + 0.011, 0.009, 8, 28]} />
          <meshStandardMaterial
            color={passed ? '#6ee7b7' : '#4d7338'}
            roughness={0.68}
            emissive={passed ? '#10b981' : '#000000'}
            emissiveIntensity={passed ? 0.45 : 0}
          />
        </mesh>

        {/* Jade Leaves Sprinkled Around the Vine */}
        {WREATH_LEAF_ANGLES.map((ang, idx) => (
          <group
            key={`leaf_${idx}`}
            position={[
              Math.cos(ang) * (blossomRadius + 0.014),
              Math.sin(ang) * (blossomRadius + 0.014),
              (idx % 2 === 0 ? 1 : -1) * 0.012,
            ]}
            rotation={[0.25, 0.2, ang + 0.6]}>
            <mesh scale={[1.55, 0.72, 0.35]}>
              <sphereGeometry args={[0.024, 7, 6]} />
              <meshStandardMaterial
                color={passed ? '#5eead4' : idx % 2 === 0 ? '#3f7d43' : '#549650'}
                roughness={0.55}
              />
            </mesh>
          </group>
        ))}

        {/* Blooming 5-Petal Peach Blossoms on the Wreath */}
        {WREATH_BLOSSOM_ANGLES.map((ang, idx) => {
          const bx = Math.cos(ang) * (blossomRadius + 0.016);
          const by = Math.sin(ang) * (blossomRadius + 0.016);
          const bz = idx % 2 === 0 ? 0.015 : -0.015;
          const flowerCol = passed
            ? '#a7f3d0'
            : idx % 2 === 0
              ? '#f285a2'
              : '#ffc4d4';
          return (
            <group
              key={`fl_${idx}`}
              position={[bx, by, bz]}
              rotation={[0, idx % 2 === 0 ? 0.28 : -0.28, ang]}>
              {[0, 1, 2, 3, 4].map((pIdx) => {
                const pa = (pIdx / 5) * Math.PI * 2;
                return (
                  <mesh
                    key={pIdx}
                    position={[Math.cos(pa) * 0.017, Math.sin(pa) * 0.017, 0]}
                    scale={[1, 0.82, 0.48]}>
                    <sphereGeometry args={[0.014, 7, 6]} />
                    <meshStandardMaterial
                      color={flowerCol}
                      emissive={passed ? '#34d399' : '#d65a7e'}
                      emissiveIntensity={passed ? 0.95 : 0.14}
                      roughness={0.42}
                    />
                  </mesh>
                );
              })}
              {/* Golden Blossom Stamen */}
              <mesh position={[0, 0, 0.004]}>
                <sphereGeometry args={[0.0085, 7, 6]} />
                <meshStandardMaterial
                  color={passed ? '#fef08a' : '#f5c042'}
                  emissive={passed ? '#facc15' : '#b8861e'}
                  emissiveIntensity={passed ? 0.9 : 0.15}
                  roughness={0.32}
                />
              </mesh>
            </group>
          );
        })}

        {/* Swaying Antique Brass Wind-Bell & Silk Ribbon Pendant Below the Wreath */}
        <group ref={chimeRef} position={[0, -(blossomRadius + 0.014), 0]}>
          {/* Silk Hanging Cord */}
          <mesh position={[0, -0.028, 0]}>
            <cylinderGeometry args={[0.0035, 0.0035, 0.056, 6]} />
            <meshStandardMaterial color="#b52d22" roughness={0.65} />
          </mesh>
          {/* Small Antique Brass Garden Bell */}
          <mesh position={[0, -0.072, 0]} castShadow>
            <coneGeometry args={[0.028, 0.048, 12, 1, true]} />
            <meshStandardMaterial
              color={passed ? '#fde047' : '#d9ae52'}
              metalness={0.86}
              roughness={0.22}
              emissive={passed ? '#facc15' : '#000000'}
              emissiveIntensity={passed ? 0.85 : 0}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh position={[0, -0.095, 0]}>
            <sphereGeometry args={[0.009, 8, 8]} />
            <meshStandardMaterial color="#e6bf66" metalness={0.88} roughness={0.2} />
          </mesh>
          {/* Fluttering Crimson-Gold Silk Prayer Ribbon (风铃飘带) */}
          <mesh position={[0, -0.155, 0]} rotation={[0, 0.3, 0]}>
            <boxGeometry args={[0.022, 0.11, 0.004]} />
            <meshStandardMaterial
              color={passed ? '#34d399' : '#c8382c'}
              emissive={passed ? '#10b981' : '#000000'}
              emissiveIntensity={passed ? 0.65 : 0}
              roughness={0.52}
            />
          </mesh>
          <mesh position={[0, -0.205, 0]} rotation={[0, 0.3, 0]}>
            <boxGeometry args={[0.023, 0.014, 0.005]} />
            <meshStandardMaterial color="#e0b85c" metalness={0.82} roughness={0.24} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/** Draw crisp celebratory multiplier text onto a pooled ring-pass CanvasTexture. */
function drawRingPopupToCanvas(
  canvas: HTMLCanvasElement,
  texture: THREE.CanvasTexture,
  count: number,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const mult = Math.pow(2, count);
  const mainText =
    count === 1
      ? '×2 翻倍!'
      : count === 2
        ? '×4 连环翻倍!'
        : `×${mult} 惊世连穿!!`;
  const subText =
    count === 1
      ? '✿ 惊鸿穿环 ✿'
      : count === 2
        ? '✦ 御风双绝 ✦'
        : '✦ 穿云破雾 ✦';

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;

  // Soft warm radiant halo behind text so it pops crisply against daylight courtyard
  const rad = ctx.createRadialGradient(w * 0.5, h * 0.46, 12, w * 0.5, h * 0.46, 220);
  rad.addColorStop(
    0,
    count >= 3
      ? 'rgba(255, 86, 54, 0.44)'
      : count === 2
        ? 'rgba(255, 168, 48, 0.42)'
        : 'rgba(255, 220, 72, 0.36)',
  );
  rad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Main multiplier calligraphy line
  const mainFontSize = count >= 2 ? 96 : 104;
  ctx.font = `900 ${mainFontSize}px ${THEME.titleFontFamily}`;
  ctx.shadowColor =
    count >= 3
      ? 'rgba(255, 72, 42, 0.95)'
      : count === 2
        ? 'rgba(255, 145, 36, 0.95)'
        : 'rgba(255, 208, 48, 0.92)';
  ctx.shadowBlur = 24;
  ctx.lineWidth = 14;
  ctx.strokeStyle = count >= 2 ? '#2e0603' : '#2b0b04';
  drawCenteredSpacedSpriteText(ctx, mainText, w * 0.5, h * 0.4, 5, 'stroke');

  const grad = ctx.createLinearGradient(0, h * 0.22, 0, h * 0.58);
  if (count === 1) {
    grad.addColorStop(0, '#fff79a');
    grad.addColorStop(1, '#ffc436');
  } else if (count === 2) {
    grad.addColorStop(0, '#fff49c');
    grad.addColorStop(0.55, '#ffb732');
    grad.addColorStop(1, '#ff6838');
  } else {
    grad.addColorStop(0, '#fff7b2');
    grad.addColorStop(0.45, '#ff8e3c');
    grad.addColorStop(1, '#ff3d2e');
  }
  ctx.fillStyle = grad;
  drawCenteredSpacedSpriteText(ctx, mainText, w * 0.5, h * 0.4, 5, 'fill');

  // Crisp poetic sub-caption
  ctx.font = `800 42px ${THEME.titleFontFamily}`;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.92)';
  ctx.shadowBlur = 12;
  ctx.lineWidth = 9;
  ctx.strokeStyle = count === 2 ? '#06261b' : '#2d0614';
  ctx.strokeText(subText, w * 0.5, h * 0.72);
  ctx.fillStyle = count === 1 ? '#ffa8cb' : count === 2 ? '#6bffcc' : '#fde047';
  ctx.fillText(subText, w * 0.5, h * 0.72);

  ctx.restore();
  texture.needsUpdate = true;
}

/** Pooled 3D floating multiplier pop-ups, shockwave rings & colorful confetti ribbons on wreath pass. */
function RingPassPopups({
  queueRef,
  isPaused,
}: {
  queueRef: MutableRefObject<RingPopupEvent[]>;
  isPaused: boolean;
}) {
  const spriteRefs = useRef<Array<THREE.Sprite | null>>([]);
  const spriteMatRefs = useRef<Array<THREE.SpriteMaterial | null>>([]);
  const shockRefs = useRef<Array<THREE.Mesh | null>>([]);
  const shockMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const ribbonMeshRef = useRef<THREE.InstancedMesh>(null);

  const slotResources = useMemo(() => {
    return Array.from({length: RING_POPUP_SLOTS}, () => {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 320;
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      return {canvas, texture};
    });
  }, []);

  const slotsStateRef = useRef(
    Array.from({length: RING_POPUP_SLOTS}, () => ({
      active: false,
      age: 0,
      maxLife: 1.15,
      x: 0,
      y: 0,
      z: 0,
      tiltX: 0,
      count: 1,
    })),
  );

  const ribbonGeo = useMemo(() => createConfettiRibbonGeometry(), []);
  const ribbonPoolRef = useRef(
    Array.from({length: RING_RIBBON_BURST_COUNT}, () => ({
      x: 0,
      y: -30,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: 0,
      vry: 0,
      vrz: 0,
      lengthScale: 1,
      widthScale: 1,
      phase: 0,
      life: 0,
      maxLife: 1.4,
    })),
  );
  const nextRibbonCursorRef = useRef(0);

  useEffect(() => {
    const mesh = ribbonMeshRef.current;
    if (!mesh) return;
    const col = new THREE.Color();
    for (let i = 0; i < RING_RIBBON_BURST_COUNT; i++) {
      col.set(RIBBON_BURST_PALETTE[i % RIBBON_BURST_PALETTE.length]);
      mesh.setColorAt(i, col);
    }
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, []);

  useEffect(() => {
    return () => {
      slotResources.forEach((r) => r.texture.dispose());
      ribbonGeo.dispose();
    };
  }, [slotResources, ribbonGeo]);

  useFrame(({clock}, delta) => {
    if (isPaused) return;
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();

    // Dequeue newly pierced wreath events
    while (queueRef.current.length > 0) {
      const ev = queueRef.current.shift()!;
      const slots = slotsStateRef.current;
      let targetIdx = slots.findIndex((s) => !s.active);
      if (targetIdx === -1) {
        targetIdx = 0;
        for (let i = 1; i < slots.length; i++) {
          if (slots[i].age > slots[targetIdx].age) targetIdx = i;
        }
      }
      const slot = slots[targetIdx];
      slot.active = true;
      slot.age = 0;
      slot.maxLife = ev.count >= 2 ? 1.25 : 1.1;
      slot.x = ev.x;
      slot.y = ev.y;
      slot.z = ev.z;
      slot.tiltX = ev.tiltX;
      slot.count = ev.count;

      const res = slotResources[targetIdx];
      drawRingPopupToCanvas(res.canvas, res.texture, ev.count);
      const shockMat = shockMatRefs.current[targetIdx];
      if (shockMat) {
        shockMat.color.set(
          ev.count >= 3 ? '#5effc3' : ev.count === 2 ? '#10b981' : '#2ceaa3',
        );
      }

      // Burst colorful fluttering confetti ribbons outward from the pierced wreath
      const ribbonsPerRing = ev.count >= 2 ? 30 : 24;
      const burstBoost = ev.count >= 2 ? 1.18 : 1.0;
      for (let k = 0; k < ribbonsPerRing; k++) {
        const idx = nextRibbonCursorRef.current % RING_RIBBON_BURST_COUNT;
        nextRibbonCursorRef.current += 1;
        const p = ribbonPoolRef.current[idx];
        const ang = (k / ribbonsPerRing) * Math.PI * 2 + Math.random() * 0.35;
        const rad = 0.14 + Math.random() * 0.12;
        const radialSpd = (1.35 + Math.random() * 1.95) * burstBoost;
        p.x = ev.x + Math.cos(ang) * rad * 0.65;
        p.y = ev.y + Math.sin(ang) * rad;
        p.z = ev.z + (Math.random() - 0.5) * 0.12;
        p.vx = (Math.cos(ang) * radialSpd * 0.72) + (Math.random() - 0.5) * 0.6;
        p.vy = (Math.sin(ang) * radialSpd + 1.45) * burstBoost;
        p.vz = -1.2 - Math.random() * 1.9;
        p.rx = Math.random() * Math.PI * 2;
        p.ry = Math.random() * Math.PI * 2;
        p.rz = Math.random() * Math.PI * 2;
        p.vrx = (Math.random() - 0.5) * 14;
        p.vry = (Math.random() - 0.5) * 12;
        p.vrz = (Math.random() - 0.5) * 13;
        p.widthScale = 0.85 + Math.random() * 0.45;
        p.lengthScale = 0.85 + Math.random() * 0.65;
        p.phase = Math.random() * Math.PI * 2;
        p.maxLife = 1.2 + Math.random() * 0.55;
        p.life = p.maxLife;
      }
    }

    // Update active pop-up sprites & shockwave halo rings
    const slots = slotsStateRef.current;
    for (let i = 0; i < RING_POPUP_SLOTS; i++) {
      const slot = slots[i];
      const sp = spriteRefs.current[i];
      const spMat = spriteMatRefs.current[i];
      const sh = shockRefs.current[i];
      const shMat = shockMatRefs.current[i];

      if (!slot.active) {
        if (sp) sp.visible = false;
        if (sh) sh.visible = false;
        continue;
      }

      slot.age += dt;
      if (slot.age >= slot.maxLife) {
        slot.active = false;
        if (sp) sp.visible = false;
        if (sh) sh.visible = false;
        continue;
      }

      const age = slot.age;
      if (sp && spMat) {
        sp.visible = true;
        let popScale = 1;
        if (age < 0.13) {
          const u = age / 0.13;
          popScale = 0.28 + u * 1.08;
        } else if (age < 0.25) {
          const u = (age - 0.13) / 0.12;
          popScale = 1.36 - u * 0.36;
        } else {
          popScale = 1.0 + Math.min(0.08, (age - 0.25) * 0.08);
        }

        const riseProgress = 1 - Math.pow(1 - clamp(age / slot.maxLife, 0, 1), 2);
        const yPos = slot.y + 0.36 + riseProgress * 0.54;
        const fadeStart = slot.maxLife - 0.28;
        const alpha =
          age > fadeStart ? clamp(1 - (age - fadeStart) / 0.28, 0, 1) : 1;

        const baseW = slot.count >= 2 ? 2.25 : 2.02;
        const baseH = baseW * 0.5;
        sp.position.set(slot.x, yPos, slot.z);
        sp.scale.set(baseW * popScale, baseH * popScale, 1);
        spMat.opacity = alpha;
      }

      if (sh && shMat) {
        const shockDur = 0.44;
        if (age < shockDur) {
          const u = age / shockDur;
          const easeOut = 1 - Math.pow(1 - u, 2.2);
          const s = 1.0 + easeOut * (1.15 + slot.count * 0.22);
          sh.visible = true;
          sh.position.set(slot.x, slot.y, slot.z);
          sh.rotation.set(slot.tiltX, 0.44, 0);
          sh.scale.set(s, s, 1);
          shMat.opacity = (1 - u) * 0.85;
        } else {
          sh.visible = false;
        }
      }
    }

    // Update fluttering confetti ribbons
    const rMesh = ribbonMeshRef.current;
    if (rMesh) {
      for (let i = 0; i < RING_RIBBON_BURST_COUNT; i++) {
        const p = ribbonPoolRef.current[i];
        if (p.life > 0) {
          p.life -= dt;
          p.vx *= Math.max(0, 1 - 2.3 * dt);
          p.vz *= Math.max(0, 1 - 2.1 * dt);
          p.vy = (p.vy - 3.6 * dt) * Math.max(0, 1 - 1.5 * dt);
          p.x += (p.vx + Math.sin(t * 7.2 + p.phase) * 0.36) * dt;
          p.y += p.vy * dt;
          p.z += (p.vz + Math.cos(t * 6.0 + p.phase) * 0.3) * dt;
          p.rx += p.vrx * dt;
          p.ry += p.vry * dt;
          p.rz += p.vrz * dt;

          const fade = clamp(p.life / 0.34, 0, 1);
          tempVec3.set(p.x, p.y, p.z);
          tempEuler.set(p.rx, p.ry, p.rz);
          tempQuat.setFromEuler(tempEuler);
          ribbonBurstScaleVec.set(
            p.widthScale * fade,
            p.lengthScale * fade,
            fade,
          );
          tempMatrix.compose(tempVec3, tempQuat, ribbonBurstScaleVec);
        } else {
          tempVec3.set(0, -30, 0);
          tempQuat.identity();
          tempMatrix.compose(tempVec3, tempQuat, zeroScaleVec);
        }
        rMesh.setMatrixAt(i, tempMatrix);
      }
      rMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {slotResources.map((res, idx) => (
        <React.Fragment key={idx}>
          <sprite
            ref={(el) => {
              spriteRefs.current[idx] = el;
            }}
            visible={false}
            renderOrder={11}>
            <spriteMaterial
              ref={(el) => {
                spriteMatRefs.current[idx] = el;
              }}
              map={res.texture}
              transparent
              depthTest={false}
              depthWrite={false}
              toneMapped={false}
            />
          </sprite>
          <mesh
            ref={(el) => {
              shockRefs.current[idx] = el;
            }}
            visible={false}
            renderOrder={9}>
            <ringGeometry args={[0.25, 0.305, 32]} />
              <meshBasicMaterial
                ref={(el) => {
                  shockMatRefs.current[idx] = el;
                }}
                color="#2ceaa3"
                transparent
                opacity={0}
                depthWrite={false}
                side={THREE.DoubleSide}
                toneMapped={false}
              />
          </mesh>
        </React.Fragment>
      ))}
      <instancedMesh
        ref={ribbonMeshRef}
        geometry={ribbonGeo}
        frustumCulled={false}
        args={[undefined, undefined, RING_RIBBON_BURST_COUNT]}>
        <meshStandardMaterial
          roughness={0.38}
          metalness={0.14}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
    </group>
  );
}

/** Sun light following camera target so shadows stay crisp across the courtyard. */
function SunLight() {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const {camera} = useThree();

  useFrame(() => {
    const light = lightRef.current;
    if (!light) return;
    camera.getWorldDirection(sunForwardVec);
    sunFocusVec
      .copy(camera.position)
      .addScaledVector(sunForwardVec, SUN_FOCUS_DISTANCE);
    sunFocusVec.y = 0;

    light.position.set(
      sunFocusVec.x + SUN_OFFSET[0],
      sunFocusVec.y + SUN_OFFSET[1],
      sunFocusVec.z + SUN_OFFSET[2],
    );
    light.target.position.copy(sunFocusVec);
    light.target.updateMatrixWorld();
  });

  return (
    <directionalLight
      ref={lightRef}
      intensity={getConfig('sunIntensity')}
      color={getConfig('sunColor')}
      castShadow
      shadow-mapSize={[1024, 1024]}
      shadow-camera-near={0.5}
      shadow-camera-far={75}
      shadow-camera-left={-SUN_SHADOW_EXTENT}
      shadow-camera-right={SUN_SHADOW_EXTENT}
      shadow-camera-top={SUN_SHADOW_EXTENT}
      shadow-camera-bottom={-SUN_SHADOW_EXTENT}
      shadow-bias={-0.0005}
      shadow-normalBias={0.02}
    />
  );
}

function CameraSetup(): null {
  const {camera} = useThree();
  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = getConfig('fov');
      camera.updateProjectionMatrix();
    }
  }, [camera]);
  return null;
}

const PRELOAD_FONT_GLYPHS =
  '庭院投壶分数开始游戏设置音乐音效继续投壶返回主页雅集结束再来一局未中贯口耳穿环翻倍连中容错晋升阶开关江南雅韵景致载入0123456789+×·%✿✦';

/** Preloads calligraphic fonts, WebGL shaders, and warmup frames before revealing the Main Menu. */
function ScenePreloader({
  onLoadProgress,
  onSceneReady,
}: {
  onLoadProgress?: (progress: number, statusText: string) => void;
  onSceneReady?: () => void;
}): null {
  const {gl, scene, camera} = useThree();
  const stateRef = useRef({
    startedAt: typeof performance !== 'undefined' ? performance.now() : 0,
    compiled: false,
    fontsReady: false,
    warmupFrames: 0,
    finished: false,
    lastReported: -1,
  });

  const progressCbRef = useRef(onLoadProgress);
  const readyCbRef = useRef(onSceneReady);
  progressCbRef.current = onLoadProgress;
  readyCbRef.current = onSceneReady;

  useEffect(() => {
    const st = stateRef.current;
    st.startedAt = performance.now();
    progressCbRef.current?.(28, '正在加载书法字体…');

    let cancelled = false;
    let fontTimeoutId: number | null = null;

    const markFontsReady = () => {
      if (!cancelled) {
        st.fontsReady = true;
      }
    };

    const preloadFonts = async () => {
      try {
        if (typeof document !== 'undefined' && document.fonts) {
          // Wait a tick for stylesheet @font-face rules to register, then actively fetch glyphs
          await new Promise<void>((resolve) => setTimeout(resolve, 60));
          await Promise.allSettled([
            document.fonts.load('400 64px "Ma Shan Zheng"', PRELOAD_FONT_GLYPHS),
            document.fonts.load('700 24px "Ma Shan Zheng"', PRELOAD_FONT_GLYPHS),
            document.fonts.load('900 64px "Ma Shan Zheng"', PRELOAD_FONT_GLYPHS),
          ]);
          await document.fonts.ready;

          // Force canvas glyph rasterization warm-up so first frame uses the loaded font cleanly
          const probe = document.createElement('canvas');
          probe.width = 64;
          probe.height = 64;
          const pCtx = probe.getContext('2d');
          if (pCtx) {
            pCtx.font = `900 32px ${THEME.titleFontFamily}`;
            pCtx.fillText('庭院投壶0123456789', 0, 32);
          }
        }
      } catch {
        // Proceed gracefully if browser blocks external font loading
      } finally {
        markFontsReady();
      }
    };

    preloadFonts();
    fontTimeoutId = window.setTimeout(markFontsReady, 900);

    return () => {
      cancelled = true;
      if (fontTimeoutId !== null) {
        window.clearTimeout(fontTimeoutId);
      }
    };
  }, []);

  useFrame(() => {
    const st = stateRef.current;
    if (st.finished) return;

    if (!st.compiled) {
      st.compiled = true;
      try {
        gl.compile(scene, camera);
      } catch {
        // Ignore shader precompile warnings on fallback drivers
      }
      progressCbRef.current?.(56, '正在布置江南庭院…');
    }

    st.warmupFrames += 1;
    const elapsedMs = performance.now() - st.startedAt;
    const minDurationMs = 680;
    const timePct = clamp(elapsedMs / minDurationMs, 0, 1);
    const framePct = clamp(st.warmupFrames / 6, 0, 1);
    const readyCap = st.fontsReady ? 100 : 84;
    const rawPct = 28 + Math.min(timePct, framePct) * 72;
    const displayPct = Math.min(readyCap, Math.round(rawPct));

    if (displayPct > st.lastReported) {
      st.lastReported = displayPct;
      const msg = !st.fontsReady
        ? '正在加载书法字体…'
        : displayPct >= 92
          ? '庭院备妥，即将入席…'
          : displayPct >= 68
            ? '正在调试晨光与水韵…'
            : '正在温润青花瓷瓶与光影…';
      progressCbRef.current?.(displayPct, msg);
    }

    if (st.fontsReady && st.warmupFrames >= 6 && elapsedMs >= minDurationMs) {
      st.finished = true;
      progressCbRef.current?.(100, '庭院备妥，即将入席…');
      readyCbRef.current?.();
    }
  });

  return null;
}

/** Helper to update a cylinder mesh connecting point A to point B without allocations. */
function alignCylinderBetween(
  mesh: THREE.Mesh | null,
  pointA: THREE.Vector3,
  pointB: THREE.Vector3,
) {
  if (!mesh) return;
  bandMidVec.addVectors(pointA, pointB).multiplyScalar(0.5);
  bandDirVec.subVectors(pointB, pointA);
  const dist = bandDirVec.length();
  mesh.position.copy(bandMidVec);
  if (dist > 0.001) {
    bandDirVec.divideScalar(dist);
    tempQuat.setFromUnitVectors(yUpAxis, bandDirVec);
    mesh.quaternion.copy(tempQuat);
    mesh.scale.set(1, dist, 1);
  } else {
    mesh.scale.set(1, 0.001, 1);
  }
}

/** Core 3D Side-View Slingshot Pitch-Pot Gameplay Scene. */
function Scene({
  runId,
  gameState,
  setGameState,
  inputRef,
  gameStateRef,
  isPaused,
  onHudSync,
  onLoadProgress,
  onSceneReady,
  guideAnchorRef,
  onFirstPlayerAction,
}: SceneProps) {
  const {camera, size} = useThree();
  const initialWave = Math.max(1, gameState.level);
  const initialWaveSpec = getEndlessWaveSpec(initialWave);
  const startPotY = (initialWaveSpec.minY + initialWaveSpec.maxY) * 0.5;
  const startPotZ = (initialWaveSpec.minZ + initialWaveSpec.maxZ) * 0.5;

  const potBodyRef = useRef<RapierRigidBody>(null);
  const flightBodyRef = useRef<RapierRigidBody>(null);
  const flightVisualRef = useRef<THREE.Group>(null);
  const handArrowRef = useRef<THREE.Group>(null);
  const leftBandRef = useRef<THREE.Mesh>(null);
  const rightBandRef = useRef<THREE.Mesh>(null);
  const pouchRef = useRef<THREE.Group>(null);
  const trajectoryRef = useRef<THREE.InstancedMesh>(null);
  const trajectoryGlowRef = useRef<THREE.InstancedMesh>(null);

  const windRef = useRef(0.25);
  const petalSignalRef = useRef({
    active: false,
    x: 0,
    y: startPotY + 1.15,
    z: startPotZ,
    big: false,
  });
  const ringPopupQueueRef = useRef<RingPopupEvent[]>([]);

  const [settledArrows, setSettledArrows] = useState<SettledArrow[]>([]);
  const [hitFlash, setHitFlash] = useState<HitZone | null>(null);
  const [lastFeedback, setLastFeedback] = useState<ShotFeedback | null>(null);
  const [arrowVisibleInHand, setArrowVisibleInHand] = useState(true);
  const [arrowFlyingVisible, setArrowFlyingVisible] = useState(false);
  const [pathRings, setPathRings] = useState<PathRing[]>(() =>
    toPathRingSnapshots(createInitialRingStates()),
  );
  const ringGroupRefs = useRef<Array<THREE.Group | null>>([]);

  // Pre-allocated ribbon geometry & history buffers for the subtle flying arrow trail
  const trailMeshRef = useRef<THREE.Mesh>(null);
  const trailMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const trailBuffers = useMemo(() => {
    const positions = new Float32Array(TRAIL_POINTS * 2 * 3);
    const colors = new Float32Array(TRAIL_POINTS * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_POINTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = new THREE.BufferGeometry();
    const posAttr = new THREE.BufferAttribute(positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const colAttr = new THREE.BufferAttribute(colors, 3);
    colAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', posAttr);
    geo.setAttribute('color', colAttr);
    geo.setIndex(indices);

    const headR = 1.0;
    const headG = 0.94;
    const headB = 0.72;
    const tailR = 0.78;
    const tailG = 0.96;
    const tailB = 0.88;
    for (let i = 0; i < TRAIL_POINTS; i++) {
      const u = i / (TRAIL_POINTS - 1);
      const r = THREE.MathUtils.lerp(headR, tailR, u);
      const g = THREE.MathUtils.lerp(headG, tailG, u);
      const b = THREE.MathUtils.lerp(headB, tailB, u);
      const idx0 = i * 6;
      colors[idx0] = r;
      colors[idx0 + 1] = g;
      colors[idx0 + 2] = b;
      colors[idx0 + 3] = r;
      colors[idx0 + 4] = g;
      colors[idx0 + 5] = b;
    }
    colAttr.needsUpdate = true;

    const history = new Float32Array(TRAIL_POINTS * 3);
    return {geo, positions, posAttr, history};
  }, []);
  const trailStateRef = useRef({
    reset: false,
    alpha: 0,
    lastSampleX: 0,
    lastSampleY: 0,
    lastSampleZ: 0,
  });

  useEffect(() => {
    return () => {
      trailBuffers.geo.dispose();
    };
  }, [trailBuffers]);

  // Mutable 60fps gameplay state
  const playRef = useRef({
    phase: 'aiming' as 'aiming' | 'charging' | 'flying' | 'resolving',
    chargeMode: 'none' as 'none' | 'pointer' | 'keyboard',
    pullZ: 0.48,
    pullY: -0.35,
    powerRatio: 0.38,
    kbPitch: 0.62,
    kbPower: 0.55,
    wasPointerDown: false,
    wasSpaceDown: false,
    flightTime: 0,
    resolveTimer: 0,
    hitDetected: null as HitZone | null,
    hasBounced: false,
    groundBounces: 0,
    lyingFlat: false,
    lyingOnPedestal: false,
    lyingTime: 0,
    arrowYaw: 0,
    arrowPitch: 0,
    arrowPitchVel: 0,
    pedestalTouched: false,
    ringsPassed: 0,
    rings: createInitialRingStates(),
    lastClinkTime: 0,
    potY: startPotY,
    prevPotY: startPotY,
    basePotY: startPotY,
    targetPotY: startPotY,
    potZ: startPotZ,
    basePotZ: startPotZ,
    targetPotZ: startPotZ,
    combo: 0,
    lives: getConfig('maxMissLives'),
    hits: (initialWave - 1) * 3,
    wave: initialWave,
    nextArrowId: 1,
    lastMissZ: startPotZ,
    lastMissY: 0.2,
    shakeTime: 0,
    shakeDuration: 0.22,
    shakeStrength: 0,
  });

  const feedbackTimerRef = useRef<number | null>(null);
  const camIntroTimerRef = useRef(0);
  const inputGraceTimerRef = useRef(0);
  const hasInitializedCameraRef = useRef(false);
  const hasTriggeredActionRef = useRef(false);

  const syncHudSnapshot = useCallback(
    (fb: ShotFeedback | null) => {
      const p = playRef.current;
      onHudSync({
        combo: p.combo,
        lives: p.lives,
        maxLives: getConfig('maxMissLives'),
        hits: p.hits,
        wave: p.wave,
        lastFeedback: fb,
      });
    },
    [onHudSync],
  );

  // Reset round state cleanly in-place (zero scene remount/reload)
  const resetSceneRound = useCallback(
    (waveInput: number, preserveMenuState = false) => {
      const p = playRef.current;
      const wave = Math.max(1, waveInput);
      const waveSpec = getEndlessWaveSpec(wave);
      const initialPotY = (waveSpec.minY + waveSpec.maxY) * 0.5;
      const initialPotZ = (waveSpec.minZ + waveSpec.maxZ) * 0.5;
      const maxLives = getConfig('maxMissLives');

      p.phase = 'aiming';
      p.chargeMode = 'none';
      p.pullZ = 0;
      p.pullY = 0;
      p.powerRatio = 0;
      p.kbPitch = 0.62;
      p.kbPower = 0.55;
      p.wasPointerDown = false;
      p.wasSpaceDown = false;
      p.flightTime = 0;
      p.resolveTimer = 0;
      p.hitDetected = null;
      p.hasBounced = false;
      p.groundBounces = 0;
      p.lyingFlat = false;
      p.lyingOnPedestal = false;
      p.lyingTime = 0;
      p.arrowYaw = 0;
      p.arrowPitch = 0;
      p.arrowPitchVel = 0;
      p.pedestalTouched = false;
      p.ringsPassed = 0;
      p.potY = initialPotY;
      p.prevPotY = initialPotY;
      p.basePotY = initialPotY;
      p.targetPotY = initialPotY;
      p.potZ = initialPotZ;
      p.basePotZ = initialPotZ;
      p.targetPotZ = initialPotZ;
      applyRingTargets(
        p.rings,
        initialPotY,
        initialPotZ,
        preserveMenuState ? 1 : wave,
        !hasInitializedCameraRef.current && (preserveMenuState || wave <= 1),
      );
      p.combo = 0;
      p.lives = maxLives;
      p.hits = (wave - 1) * 3;
      p.wave = wave;
      p.shakeTime = 0;
      hasTriggeredActionRef.current = false;
      if (guideAnchorRef?.current) {
        guideAnchorRef.current.ready = false;
      }
      windRef.current = 0.25;

      setPathRings(toPathRingSnapshots(p.rings));
      setSettledArrows([]);
      setHitFlash(null);
      setLastFeedback(null);
      setArrowVisibleInHand(true);
      setArrowFlyingVisible(false);
      trailStateRef.current.alpha = 0;
      if (trailMeshRef.current) {
        trailMeshRef.current.visible = false;
      }

      if (flightBodyRef.current && isBodyAlive(flightBodyRef.current)) {
        flightBodyRef.current.setGravityScale(0, true);
        flightBodyRef.current.setLinvel({x: 0, y: 0, z: 0}, true);
        flightBodyRef.current.setAngvel({x: 0, y: 0, z: 0}, true);
        flightBodyRef.current.setTranslation(
          {x: PARKED_POS[0], y: PARKED_POS[1], z: PARKED_POS[2]},
          true,
        );
      }

      if (potBodyRef.current && isBodyAlive(potBodyRef.current)) {
        const potPos = {x: 0, y: initialPotY, z: initialPotZ};
        potBodyRef.current.setTranslation(potPos, true);
        potBodyRef.current.setNextKinematicTranslation(potPos);
      }

      // Snap camera ONLY on the very first mount so later Menu <-> Gameplay transitions glide smoothly
      if (!hasInitializedCameraRef.current) {
        hasInitializedCameraRef.current = true;
        if (gameStateRef.current.status === 'PLAYING') {
          const midZ = (ANCHOR_POS[2] + initialPotZ) * 0.5;
          camBasePosVec.set(
            getConfig('cameraX'),
            getConfig('cameraY') + initialPotY * 0.45,
            midZ + 0.65,
          );
          camCurrentLookVec.set(0, 1.88 + initialPotY * 0.45, midZ);
        } else {
          const aspect = size.width / Math.max(1, size.height);
          const tPortrait = clamp((0.95 - aspect) / 0.5, 0, 1);
          camBasePosVec.set(
            THREE.MathUtils.lerp(MENU_CAMERA_POS[0], 8.2, tPortrait),
            THREE.MathUtils.lerp(MENU_CAMERA_POS[1], 2.85, tPortrait),
            THREE.MathUtils.lerp(MENU_CAMERA_POS[2], 8.8, tPortrait),
          );
          camCurrentLookVec.set(
            THREE.MathUtils.lerp(MENU_CAMERA_LOOK[0], -0.55, tPortrait),
            THREE.MathUtils.lerp(MENU_CAMERA_LOOK[1], 1.55, tPortrait),
            THREE.MathUtils.lerp(MENU_CAMERA_LOOK[2], 0.75, tPortrait),
          );
        }
        camera.position.copy(camBasePosVec);
        camera.lookAt(camCurrentLookVec);
      }

      syncHudSnapshot(null);
    },
    [camera, gameStateRef, size.height, size.width, syncHudSnapshot],
  );

  // Trigger round reset when runId changes (Start Game / Retry / Replay Wave) without remounting Canvas
  useEffect(() => {
    const isInitialMount = runId === 0;
    const status = gameStateRef.current.status;
    resetSceneRound(
      Math.max(1, gameStateRef.current.level),
      isInitialMount && status === 'START',
    );
    if (!isInitialMount && status === 'PLAYING') {
      camIntroTimerRef.current = 1.15;
      inputGraceTimerRef.current = 0.25;
    }
  }, [runId, gameStateRef, resetSceneRound]);

  // Reset playing entities cleanly when returning to Main Menu without reloading the scene
  useEffect(() => {
    if (gameState.status === 'START') {
      camIntroTimerRef.current = 0;
      inputGraceTimerRef.current = 0;
      resetSceneRound(1, true);
    }
  }, [gameState.status, resetSceneRound]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showTempFeedback = useCallback((fb: ShotFeedback) => {
    setLastFeedback(fb);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(
      () => {
        setLastFeedback(null);
        setHitFlash(null);
      },
      fb.zone === 'miss' ? 950 : 1450,
    );
  }, []);

  // Finalize arrow hit or miss cleanly inside useFrame
  const settleCurrentShot = useCallback(
    (zone: HitZone, worldPos: THREE.Vector3) => {
      const p = playRef.current;

      const body = flightBodyRef.current;
      if (body && isBodyAlive(body)) {
        body.setGravityScale(0, true);
        body.setLinvel({x: 0, y: 0, z: 0}, true);
        body.setAngvel({x: 0, y: 0, z: 0}, true);
        body.setTranslation(
          {x: PARKED_POS[0], y: PARKED_POS[1], z: PARKED_POS[2]},
          true,
        );
      }
      setArrowFlyingVisible(false);

      const id = p.nextArrowId++;
      let pointsEarned = 0;
      let label = '未中';
      let subLabel: string | undefined;
      let lifeRestored = false;
      const inPot = zone !== 'miss';

      if (zone === 'main_mouth' || zone === 'ear_left' || zone === 'ear_right') {
        p.combo += 1;
        p.hits += 1;
        const base =
          zone === 'main_mouth'
            ? getConfig('mainPotScore')
            : getConfig('earPotScore');
        const comboMult = 1 + Math.min(4, p.combo - 1) * 0.25;
        const ringMult = p.ringsPassed > 0 ? Math.pow(2, p.ringsPassed) : 1;
        pointsEarned = Math.round(base * comboMult * ringMult);

        const maxLives = getConfig('maxMissLives');
        const prevWave = p.wave;
        p.wave = 1 + Math.floor(p.hits / 3);
        const waveSpec = getEndlessWaveSpec(p.wave);
        if (p.wave >= 2) {
          const spanZ = waveSpec.maxZ - waveSpec.minZ;
          p.targetPotZ = Number(
            (waveSpec.minZ + Math.random() * spanZ).toFixed(2),
          );
          const spanY = waveSpec.maxY - waveSpec.minY;
          p.targetPotY = Number(
            (waveSpec.minY + Math.random() * spanY).toFixed(2),
          );
        }
        if (
          (zone !== 'main_mouth' || (p.combo > 0 && p.combo % 5 === 0)) &&
          p.lives < maxLives
        ) {
          p.lives = Math.min(maxLives, p.lives + 1);
          lifeRestored = true;
        }
        if (p.wave > prevWave) {
          gameAudio.playLevelUpStinger();
        }

        const subParts: string[] = [];
        if (p.ringsPassed === 1) {
          subParts.push('穿环翻倍 ×2');
        } else if (p.ringsPassed === 2) {
          subParts.push('连穿双环 ×4');
        } else if (p.ringsPassed >= 3) {
          subParts.push(`连穿${p.ringsPassed}环 ×${ringMult}`);
        }
        if (p.combo >= 2) {
          subParts.push(`${p.combo}连中`);
        }
        if (lifeRestored) {
          subParts.push('♥ +1容错');
        }
        if (p.wave > prevWave) {
          subParts.push(`晋升第${p.wave}阶!`);
        }
        if (subParts.length > 0) {
          subLabel = subParts.join(' · ');
        }

        if (zone === 'main_mouth') {
          if (p.ringsPassed >= 2) {
            const multiRingLabels = ['穿云破雾·入壶!', '御风连环·贯口!'];
            label = multiRingLabels[id % multiRingLabels.length];
          } else if (p.ringsPassed === 1) {
            const ringLabels = ['穿环入壶!', '惊鸿穿环·贯口!'];
            label = ringLabels[id % ringLabels.length];
          } else if (p.combo >= 5) {
            const highComboLabels = ['百步穿杨!', '妙手连珠!', '矢无虚发!'];
            label = highComboLabels[id % highComboLabels.length];
          } else if (p.combo >= 2) {
            const comboLabels = ['乘胜追击!', '雅韵连中!', '势如破竹!'];
            label = comboLabels[id % comboLabels.length];
          } else {
            const mainLabels = ['妙投贯口!', '应弦入壶!', '清雅入壶!', '一矢中的!'];
            label = mainLabels[id % mainLabels.length];
          }
          gameAudio.playPotHit(false, p.combo, p.ringsPassed);
          gameAudio.playApplauseAndCheer(p.ringsPassed > 0);
          if (p.ringsPassed > 0 || p.combo >= 3) {
            tapVibrateLong();
          } else {
            tapVibrateShort('medium');
          }
        } else {
          if (p.ringsPassed > 0) {
            const ringEarLabels = ['穿环绝技·贯耳!', '双美并臻·贯耳!'];
            label = ringEarLabels[id % ringEarLabels.length];
          } else {
            const earLabels = ['绝技贯耳!', '巧夺天工·贯耳!', '矢贯双耳!'];
            label = earLabels[id % earLabels.length];
          }
          gameAudio.playPotHit(true, p.combo, p.ringsPassed);
          gameAudio.playApplauseAndCheer(true);
          tapVibrateLong();
        }

        const earOffsetZ =
          zone === 'ear_left' ? 0.315 : zone === 'ear_right' ? -0.315 : 0;
        petalSignalRef.current = {
          active: true,
          x: 0,
          y: p.potY + 1.18,
          z: p.potZ + earOffsetZ,
          big: zone !== 'main_mouth' || p.ringsPassed > 0,
        };
        p.shakeDuration = zone === 'main_mouth' ? 0.24 : 0.32;
        p.shakeTime = p.shakeDuration;
        p.shakeStrength = zone === 'main_mouth' ? 0.036 : 0.062;
        setHitFlash(zone);

        let localPos: [number, number, number];
        let localRot: [number, number, number];
        if (zone === 'ear_left') {
          localPos = [0, 1.1, 0.315];
          localRot = [-1.46, 0, 0];
        } else if (zone === 'ear_right') {
          localPos = [0, 1.1, -0.315];
          localRot = [-1.46, 0, 0];
        } else {
          const lx = clamp(worldPos.x, -0.08, 0.08);
          const lz = clamp(worldPos.z - p.potZ, -0.09, 0.09);
          localPos = [lx, 0.94, lz];
          localRot = [-1.34 + lz * 1.1, 0, -lx * 1.1];
        }

        setSettledArrows((prev) => {
          const next = [
            ...prev,
            {id, position: localPos, rotation: localRot, inPot: true, hitZone: zone},
          ];
          const potOnes = next.filter((a) => a.inPot).slice(-6);
          const groundOnes = next.filter((a) => !a.inPot).slice(-4);
          return [...potOnes, ...groundOnes];
        });

        setGameState((prev) => ({
          ...prev,
          level: p.wave,
          score: prev.score + pointsEarned,
        }));
      } else {
        p.combo = 0;
        p.lives = Math.max(0, p.lives - 1);
        p.lastMissZ = worldPos.z;
        p.lastMissY = worldPos.y;
        if (p.ringsPassed > 0) {
          label = '穿环未入壶';
        }
        gameAudio.playErrorBuzz();
        tapVibrateShort('heavy');
        const yaw = clamp(p.arrowYaw, -Math.PI, Math.PI);
        const settledYaw = Number.isFinite(yaw) ? yaw : 0;

        // Check if the missed arrow came to rest right on top of the rosewood pedestal ledge
        const landedOnPedestalTop =
          (p.lyingOnPedestal || p.pedestalTouched) &&
          Math.abs(worldPos.x) <= 0.44 &&
          Math.abs(worldPos.z - p.potZ) <= 0.44 &&
          worldPos.y >= p.potY + 0.34;

        if (landedOnPedestalTop) {
          let lx = clamp(worldPos.x, -0.34, 0.34);
          let lz = clamp(worldPos.z - p.potZ, -0.34, 0.34);
          // Keep outside the porcelain vase foot (radius ~0.20)
          const r = Math.hypot(lx, lz);
          if (r < 0.25) {
            if (r > 0.001) {
              lx = (lx / r) * 0.26;
              lz = (lz / r) * 0.26;
            } else {
              lz = 0.28;
            }
          }
          setSettledArrows((prev) => {
            const next = [
              ...prev,
              {
                id,
                position: [lx, 0.412, lz] as [number, number, number],
                rotation: [0, settledYaw, 0] as [number, number, number],
                inPot: false,
                onPedestal: true,
                hitZone: 'miss' as HitZone,
              },
            ];
            const potOnes = next.filter((a) => a.inPot || a.onPedestal).slice(-6);
            const groundOnes = next.filter((a) => !a.inPot && !a.onPedestal).slice(-4);
            return [...potOnes, ...groundOnes];
          });
        } else {
          let wx = clamp(worldPos.x, -1.08, 2.5);
          let wz = clamp(worldPos.z, -9.2, 11.5);
          const waveSpec = getEndlessWaveSpec(p.wave);
          const safeHalfZ = 0.86;
          const safeHalfX = 0.56;
          // Keep fallen arrows strictly outside the pedestal & stone lift pillar footprint
          if (Math.abs(wx) < safeHalfX && Math.abs(wz - p.potZ) < safeHalfZ) {
            if (Math.abs(wx) > 0.24) {
              wx = Math.sign(wx) * safeHalfX;
            } else {
              wz = p.potZ + (wz >= p.potZ ? safeHalfZ : -safeHalfZ);
            }
          }
          // Also clear horizontal oscillation path in later waves so the moving pedestal never slices fallen arrows
          if (
            waveSpec.moveAmplitude > 0 &&
            Math.abs(wx) < safeHalfX &&
            Math.abs(wz - p.basePotZ) < waveSpec.moveAmplitude + safeHalfZ
          ) {
            wx = (wx >= 0 ? 1 : -1) * safeHalfX;
          }
          wz = clamp(wz, -9.2, 11.5);
          const restingGroundY = getGroundSurfaceY(wx, wz);
          setSettledArrows((prev) => {
            const next = [
              ...prev,
              {
                id,
                position: [wx, restingGroundY + 0.052, wz] as [
                  number,
                  number,
                  number,
                ],
                rotation: [0, settledYaw, 0] as [
                  number,
                  number,
                  number,
                ],
                inPot: false,
                onPedestal: false,
                hitZone: 'miss' as HitZone,
              },
            ];
            const potOnes = next.filter((a) => a.inPot || a.onPedestal).slice(-6);
            const groundOnes = next.filter((a) => !a.inPot && !a.onPedestal).slice(-4);
            return [...potOnes, ...groundOnes];
          });
        }
      }

      const fb: ShotFeedback = {
        id,
        label,
        subLabel,
        points: pointsEarned,
        combo: p.combo,
        ringsPassed: p.ringsPassed,
        lifeRestored,
        zone,
      };
      showTempFeedback(fb);

      syncHudSnapshot(fb);

      p.phase = 'resolving';
      p.resolveTimer = inPot ? 0.72 : 0.48;
    },
    [setGameState, showTempFeedback, syncHudSnapshot],
  );

  // Main 60Hz game loop
  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const elapsed = state.clock.getElapsedTime();
    const p = playRef.current;
    const status = gameStateRef.current.status;

    // Keep slingshot bowstrings & arrow tidy at rest and hide trajectory dots when outside PLAYING
    if (status !== 'PLAYING') {
      if (handArrowRef.current) {
        handArrowRef.current.position.set(0, ANCHOR_POS[1], ANCHOR_POS[2]);
        handArrowRef.current.rotation.order = 'YXZ';
        handArrowRef.current.rotation.set(0.48, 0, 0);
      }
      arrowTailVec.set(0, ANCHOR_POS[1], ANCHOR_POS[2] + 0.04);
      alignCylinderBetween(leftBandRef.current, LEFT_FORK_TIP, arrowTailVec);
      alignCylinderBetween(rightBandRef.current, RIGHT_FORK_TIP, arrowTailVec);
      if (pouchRef.current) {
        pouchRef.current.position.copy(arrowTailVec);
        pouchRef.current.rotation.set(0, 0, 0);
      }
      if (trajectoryRef.current) {
        for (let i = 0; i < TRAJECTORY_DOT_COUNT; i++) {
          tempVec3.set(0, -30, 0);
          tempQuat.identity();
          tempMatrix.compose(tempVec3, tempQuat, zeroScaleVec);
          trajectoryRef.current.setMatrixAt(i, tempMatrix);
          trajectoryGlowRef.current?.setMatrixAt(i, tempMatrix);
        }
        trajectoryRef.current.instanceMatrix.needsUpdate = true;
        if (trajectoryGlowRef.current) {
          trajectoryGlowRef.current.instanceMatrix.needsUpdate = true;
        }
      }
      if (trailMeshRef.current) {
        trailMeshRef.current.visible = false;
      }
      if (potBodyRef.current && isBodyAlive(potBodyRef.current)) {
        potBodyRef.current.setNextKinematicTranslation(
          toVec3({x: 0, y: p.potY, z: p.potZ}),
        );
      }
    }

    // Always animate the 3 persistent floral wreaths (wall hooks <-> mid-air flight path)
    if (!isPaused) {
      for (let i = 0; i < p.rings.length; i++) {
        const r = p.rings[i];
        r.animTime += dt;
        const rawU = clamp(
          (r.animTime - r.animDelay) / Math.max(0.01, r.animDuration),
          0,
          1,
        );
        const eased =
          rawU < 0.5
            ? 4 * rawU * rawU * rawU
            : 1 - Math.pow(-2 * rawU + 2, 3) / 2;

        // Weightless floating bob blends in smoothly once an airborne wreath reaches its target
        const primaryBob = Math.sin(elapsed * r.bobSpeed + r.phase) * r.bobAmp;
        const secondaryDrift =
          Math.sin(elapsed * 0.72 + r.phase * 1.7) * 0.025;
        const floatBlend = r.deployed
          ? clamp((rawU - 0.65) / 0.35, 0, 1)
          : 0;
        const airBob = (primaryBob + secondaryDrift) * floatBlend;
        const swoopLift =
          rawU > 0 && rawU < 1 ? Math.sin(rawU * Math.PI) * r.arcLift : 0;

        r.curX = THREE.MathUtils.lerp(r.startX, r.targetX, eased);
        r.curY =
          THREE.MathUtils.lerp(r.startY, r.baseY, eased) + swoopLift + airBob;
        r.curZ = THREE.MathUtils.lerp(r.startZ, r.targetZ, eased);
        r.y = r.curY;
        r.z = r.curZ;

        r.curRotX = THREE.MathUtils.lerp(r.startRotX, r.tiltX, eased);
        r.curRotY = THREE.MathUtils.lerp(r.startRotY, r.targetRotY, eased);
        r.curRotZ =
          rawU > 0 && rawU < 1
            ? Math.sin(rawU * Math.PI) * (r.deployed ? -0.14 : 0.14)
            : 0;

        const airTiltX = r.deployed
          ? Math.sin(elapsed * 1.1 + r.phase) * 0.08 * floatBlend
          : 0;
        const airTiltY = r.deployed
          ? Math.sin(elapsed * 0.85 + r.phase) * 0.09 * floatBlend
          : 0;
        const airTiltZ = r.deployed
          ? Math.cos(elapsed * 0.95 + r.phase) * 0.07 * floatBlend
          : 0;

        const g = ringGroupRefs.current[i];
        if (g) {
          g.position.set(r.curX, r.curY, r.curZ);
          g.rotation.order = 'YXZ';
          g.rotation.set(
            r.curRotX + airTiltX,
            r.curRotY + airTiltY,
            r.curRotZ + airTiltZ,
          );
        }
      }
    }

    // Gentle scenic camera motion on Start / Game Over screens
    if (!isPaused && status !== 'PLAYING') {
      const aspect = size.width / Math.max(1, size.height);
      const baseFov = getConfig('fov');
      const portraitBoost = clamp((0.9 - aspect) / 0.45, 0, 1) * 9;
      const targetFov = baseFov + portraitBoost;
      if (
        camera instanceof THREE.PerspectiveCamera &&
        Math.abs(camera.fov - targetFov) > 0.05
      ) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }

      if (status === 'GAME_OVER') {
        const endX = Math.max(7.4, aspect < 0.85 ? 11.2 : 7.8);
        camDesiredVec.set(
          endX + Math.sin(elapsed * 0.32) * 0.25,
          2.75 + p.potY * 0.5 + Math.cos(elapsed * 0.26) * 0.08,
          p.potZ + 1.05 + Math.sin(elapsed * 0.22) * 0.25,
        );
        camLookTargetVec.set(0, 1.42 + p.potY * 0.6, p.potZ + 0.15);
      } else {
        // Scenic angled 3/4 courtyard composition framing slingshot, vase, lotus pond & bridge
        const tPortrait = clamp((0.95 - aspect) / 0.5, 0, 1);
        const baseX = THREE.MathUtils.lerp(MENU_CAMERA_POS[0], 8.2, tPortrait);
        const baseY = THREE.MathUtils.lerp(MENU_CAMERA_POS[1], 2.85, tPortrait);
        const baseZ = THREE.MathUtils.lerp(MENU_CAMERA_POS[2], 8.8, tPortrait);
        const lookX = THREE.MathUtils.lerp(MENU_CAMERA_LOOK[0], -0.55, tPortrait);
        const lookY = THREE.MathUtils.lerp(MENU_CAMERA_LOOK[1], 1.55, tPortrait);
        const lookZ = THREE.MathUtils.lerp(MENU_CAMERA_LOOK[2], 0.75, tPortrait);

        camDesiredVec.set(
          baseX + Math.sin(elapsed * 0.34) * 0.26,
          baseY + Math.sin(elapsed * 0.26) * 0.09,
          baseZ + Math.cos(elapsed * 0.22) * 0.28,
        );
        camLookTargetVec.set(lookX, lookY, lookZ);
      }
      const idleAlpha = 1 - Math.exp(-2.8 * dt);
      camBasePosVec.lerp(camDesiredVec, idleAlpha);
      camCurrentLookVec.lerp(camLookTargetVec, idleAlpha);
      camera.position.copy(camBasePosVec);
      camera.lookAt(camCurrentLookVec);
      return;
    }

    const input = inputRef.current;
    if (isPaused || status !== 'PLAYING') return;

    // 1. Update kinematic Pitch-Pot position (horizontal Z + vertical Y oscillation)
    const potBody = potBodyRef.current;
    p.prevPotY = p.potY;
    if (potBody && isBodyAlive(potBody)) {
      const waveSpec = getEndlessWaveSpec(p.wave);
      p.basePotZ = THREE.MathUtils.lerp(
        p.basePotZ,
        p.targetPotZ,
        Math.min(1, 3.2 * dt),
      );
      p.basePotY = THREE.MathUtils.lerp(
        p.basePotY,
        p.targetPotY,
        Math.min(1, 3.2 * dt),
      );

      if (waveSpec.moveAmplitude > 0) {
        p.potZ =
          p.basePotZ +
          Math.sin(elapsed * waveSpec.moveSpeed) * waveSpec.moveAmplitude;
      } else {
        p.potZ = p.basePotZ;
      }

      if (waveSpec.yAmplitude > 0) {
        p.potY = Math.max(
          0,
          p.basePotY +
            Math.sin(elapsed * waveSpec.ySpeed + 0.9) * waveSpec.yAmplitude,
        );
      } else {
        p.potY = Math.max(0, p.basePotY);
      }

      potBody.setNextKinematicTranslation(toVec3({x: 0, y: p.potY, z: p.potZ}));
    }

    // Helper to launch arrow from current pull vector
    const launchFromPull = () => {
      const minSpd = getConfig('minThrowPower');
      const maxSpd = getConfig('maxThrowPower');
      const speed = minSpd + p.powerRatio * (maxSpd - minSpd);

      launchDirVec.set(0, -p.pullY, -p.pullZ).normalize();
      launchVelVec.copy(launchDirVec).multiplyScalar(speed);

      const flightBody = flightBodyRef.current;
      if (flightBody && isBodyAlive(flightBody)) {
        p.phase = 'flying';
        p.chargeMode = 'none';
        p.flightTime = 0;
        p.hitDetected = null;
        p.hasBounced = false;
        p.groundBounces = 0;
        p.lyingFlat = false;
        p.lyingOnPedestal = false;
        p.lyingTime = 0;
        p.arrowYaw = Math.atan2(-launchVelVec.x, -launchVelVec.z);
        p.arrowPitch = Math.atan2(
          launchVelVec.y,
          Math.max(0.01, Math.hypot(launchVelVec.x, launchVelVec.z)),
        );
        p.arrowPitchVel = 0;
        p.pedestalTouched = false;
        p.ringsPassed = 0;
        for (let i = 0; i < p.rings.length; i++) {
          p.rings[i].passed = false;
        }
        setPathRings(toPathRingSnapshots(p.rings));

        const startY = ANCHOR_POS[1] + p.pullY * 0.52;
        const startZ = ANCHOR_POS[2] + p.pullZ * 0.52;
        prevArrowPosVec.set(0, startY, startZ);
        flightBody.setTranslation({x: 0, y: startY, z: startZ}, true);
        flightBody.setLinvel(toVec3(launchVelVec), true);
        flightBody.setAngvel({x: 0, y: 0, z: 0}, true);
        flightBody.setGravityScale(1, true);

        if (flightVisualRef.current) {
          flightVisualRef.current.position.set(0, 0, 0);
          arrowDirVec.copy(launchVelVec).normalize();
          tempQuat.setFromUnitVectors(arrowForwardAxis, arrowDirVec);
          flightVisualRef.current.quaternion.copy(tempQuat);
        }

        trailStateRef.current.reset = true;
        trailStateRef.current.alpha = 0.52;

        setArrowVisibleInHand(false);
        setArrowFlyingVisible(true);
        gameAudio.playArrowShoot(p.powerRatio);

        syncHudSnapshot(null);
      }
    };

    // 2. Angry-Birds style Slingshot Drag-and-Release + Keyboard fallback
    const pointer = input?.pointer;
    const actions = input?.actions;
    const pointerDown = Boolean(pointer?.down);
    const spaceDown = Boolean(actions?.confirm);
    if (inputGraceTimerRef.current > 0) {
      inputGraceTimerRef.current = Math.max(0, inputGraceTimerRef.current - dt);
    }

    if (p.phase === 'aiming' || p.phase === 'charging') {
      // A) Pointer Drag Start
      if (
        inputGraceTimerRef.current <= 0 &&
        pointerDown &&
        !p.wasPointerDown &&
        p.phase === 'aiming'
      ) {
        pointerNdcVec.set(pointer.nx, pointer.ny);
        raycaster.setFromCamera(pointerNdcVec, camera);
        if (raycaster.ray.intersectPlane(PLAY_PLANE, dragStartVec)) {
          p.phase = 'charging';
          p.chargeMode = 'pointer';
          p.pullZ = 0;
          p.pullY = 0;
          p.powerRatio = 0;
          if (!hasTriggeredActionRef.current) {
            hasTriggeredActionRef.current = true;
            onFirstPlayerAction?.();
          }
          gameAudio.playCrispClick();
        }
      }

      // B) Pointer Drag Update
      if (pointerDown && p.phase === 'charging' && p.chargeMode === 'pointer') {
        pointerNdcVec.set(pointer.nx, pointer.ny);
        raycaster.setFromCamera(pointerNdcVec, camera);
        if (raycaster.ray.intersectPlane(PLAY_PLANE, dragCurrVec)) {
          let rawZ = dragCurrVec.z - dragStartVec.z; // +Z = dragged left (backwards)
          let rawY = dragCurrVec.y - dragStartVec.y; // -Y = dragged down (aims up)

          if (rawZ <= 0.04) {
            p.pullZ = 0;
            p.pullY = 0;
            p.powerRatio = 0;
          } else {
            // Clamp launch elevation between -8 deg and +76 deg
            const minLaunchY = -0.14 * rawZ;
            const maxLaunchY = 4.0 * rawZ;
            const clampedLaunchY = clamp(-rawY, minLaunchY, maxLaunchY);
            rawY = -clampedLaunchY;

            const len = Math.hypot(rawZ, rawY);
            if (len > MAX_PULL_DIST) {
              const s = MAX_PULL_DIST / len;
              rawZ *= s;
              rawY *= s;
            }
            p.pullZ = rawZ;
            p.pullY = rawY;
            p.powerRatio = clamp(Math.hypot(rawZ, rawY) / MAX_PULL_DIST, 0, 1);
          }
        }
      }

      // C) Pointer Release -> Fire or Cancel
      if (!pointerDown && p.wasPointerDown && p.phase === 'charging' && p.chargeMode === 'pointer') {
        if (p.powerRatio >= MIN_FIRE_POWER && p.pullZ > 0.1) {
          launchFromPull();
        } else {
          // Released near center -> cancel cleanly without firing
          p.phase = 'aiming';
          p.chargeMode = 'none';
          p.pullZ = 0;
          p.pullY = 0;
          p.powerRatio = 0;
        }
      }

      // D) Optional Keyboard Fallback (WASD/Arrows + Space)
      if (p.chargeMode !== 'pointer' && actions) {
        if (actions.up) p.kbPitch = clamp(p.kbPitch + 0.9 * dt, 0.15, 1.25);
        if (actions.down) p.kbPitch = clamp(p.kbPitch - 0.9 * dt, 0.15, 1.25);
        if (actions.left) p.kbPower = clamp(p.kbPower - 0.65 * dt, 0.2, 1.0);
        if (actions.right) p.kbPower = clamp(p.kbPower + 0.65 * dt, 0.2, 1.0);

        if (spaceDown && !p.wasSpaceDown && p.phase === 'aiming') {
          p.phase = 'charging';
          p.chargeMode = 'keyboard';
          if (!hasTriggeredActionRef.current) {
            hasTriggeredActionRef.current = true;
            onFirstPlayerAction?.();
          }
          gameAudio.playCrispClick();
        }

        if (p.phase === 'charging' && p.chargeMode === 'keyboard') {
          const dist = p.kbPower * MAX_PULL_DIST;
          p.pullZ = Math.cos(p.kbPitch) * dist;
          p.pullY = -Math.sin(p.kbPitch) * dist;
          p.powerRatio = p.kbPower;
          if (!spaceDown && p.wasSpaceDown) {
            launchFromPull();
          }
        }
      }

      p.wasPointerDown = pointerDown;
      p.wasSpaceDown = spaceDown;

      // Position hand-held arrow & elastic bowstrings on slingshot
      const activePull = p.phase === 'charging' && p.powerRatio > 0.04;
      const pullPosY = activePull ? ANCHOR_POS[1] + p.pullY * 0.52 : ANCHOR_POS[1];
      const pullPosZ = activePull ? ANCHOR_POS[2] + p.pullZ * 0.52 : ANCHOR_POS[2];
      const aimPitch = activePull
        ? Math.atan2(-p.pullY, Math.max(0.01, p.pullZ))
        : 0.48;

      if (handArrowRef.current) {
        handArrowRef.current.position.set(0, pullPosY, pullPosZ);
        handArrowRef.current.rotation.order = 'YXZ';
        handArrowRef.current.rotation.set(aimPitch, 0, 0);
      }

      // Anchor bowstring pouch to the arrow nock (+Z tail at local +0.305)
      if (activePull && arrowVisibleInHand) {
        arrowTailVec.set(
          0,
          pullPosY - Math.sin(aimPitch) * 0.305,
          pullPosZ + Math.cos(aimPitch) * 0.305,
        );
      } else {
        arrowTailVec.set(0, ANCHOR_POS[1], ANCHOR_POS[2] + 0.04);
      }

      alignCylinderBetween(leftBandRef.current, LEFT_FORK_TIP, arrowTailVec);
      alignCylinderBetween(rightBandRef.current, RIGHT_FORK_TIP, arrowTailVec);
      if (pouchRef.current) {
        pouchRef.current.position.copy(arrowTailVec);
        pouchRef.current.rotation.set(activePull ? aimPitch : 0, 0, 0);
      }

      // Update short, crisp dashed parabolic guide line while pulling back or adjusting keyboard aim
      if (trajectoryRef.current) {
        const kbAiming =
          p.phase === 'aiming' &&
          Boolean(actions && (actions.up || actions.down || actions.left || actions.right));
        const pointerPulling =
          p.phase === 'charging' && p.powerRatio >= 0.06 && p.pullZ > 0.05;
        const showGuide = getConfig('showTrajectoryGuide') && (pointerPulling || kbAiming);

        if (!showGuide) {
          for (let i = 0; i < TRAJECTORY_DOT_COUNT; i++) {
            tempVec3.set(0, -30, 0);
            tempQuat.identity();
            tempMatrix.compose(tempVec3, tempQuat, zeroScaleVec);
            trajectoryRef.current.setMatrixAt(i, tempMatrix);
            trajectoryGlowRef.current?.setMatrixAt(i, tempMatrix);
          }
        } else {
          const minSpd = getConfig('minThrowPower');
          const maxSpd = getConfig('maxThrowPower');
          const guidePower = kbAiming ? p.kbPower : p.powerRatio;
          const previewSpeed = minSpd + guidePower * (maxSpd - minSpd);
          if (kbAiming) {
            launchDirVec.set(0, Math.sin(p.kbPitch), -Math.cos(p.kbPitch)).normalize();
          } else {
            launchDirVec.set(0, -p.pullY, -p.pullZ).normalize();
          }

          let simY = pullPosY;
          let simZ = pullPosZ;
          let simVy = launchDirVec.y * previewSpeed;
          let simVz = launchDirVec.z * previewSpeed;
          const grav = getConfig('gravity');
          const stepDt = 0.042;
          const damp = Math.max(0, 1 - 0.06 * stepDt);

          for (let i = 0; i < TRAJECTORY_DOT_COUNT; i++) {
            simVy = (simVy + grav * stepDt) * damp;
            simVz = simVz * damp;
            simY += simVy * stepDt;
            simZ += simVz * stepDt;

            tangentDirVec.set(0, simVy, simVz);
            if (tangentDirVec.lengthSq() > 0.0001) {
              tangentDirVec.normalize();
              tempQuat.setFromUnitVectors(yUpAxis, tangentDirVec);
            } else {
              tempQuat.identity();
            }

            const fade = 1.0 - (i / TRAJECTORY_DOT_COUNT) * 0.55;
            tempVec3.set(0, simY, simZ);
            dotScaleVec.set(fade, fade, fade);
            tempMatrix.compose(tempVec3, tempQuat, dotScaleVec);
            trajectoryRef.current.setMatrixAt(i, tempMatrix);
            trajectoryGlowRef.current?.setMatrixAt(i, tempMatrix);
          }
        }
        trajectoryRef.current.instanceMatrix.needsUpdate = true;
        if (trajectoryGlowRef.current) {
          trajectoryGlowRef.current.instanceMatrix.needsUpdate = true;
        }
      }
    } else {
      // Relax slingshot cords cleanly while arrow is in flight
      arrowTailVec.set(0, ANCHOR_POS[1], ANCHOR_POS[2] + 0.04);
      alignCylinderBetween(leftBandRef.current, LEFT_FORK_TIP, arrowTailVec);
      alignCylinderBetween(rightBandRef.current, RIGHT_FORK_TIP, arrowTailVec);
      if (pouchRef.current) {
        pouchRef.current.position.copy(arrowTailVec);
        pouchRef.current.rotation.set(0, 0, 0);
      }

      if (trajectoryRef.current) {
        for (let i = 0; i < TRAJECTORY_DOT_COUNT; i++) {
          tempVec3.set(0, -30, 0);
          tempQuat.identity();
          tempMatrix.compose(tempVec3, tempQuat, zeroScaleVec);
          trajectoryRef.current.setMatrixAt(i, tempMatrix);
          trajectoryGlowRef.current?.setMatrixAt(i, tempMatrix);
        }
        trajectoryRef.current.instanceMatrix.needsUpdate = true;
        if (trajectoryGlowRef.current) {
          trajectoryGlowRef.current.instanceMatrix.needsUpdate = true;
        }
      }
    }

    // 3. Active Flight Simulation & Deterministic Entry Check
    if (p.phase === 'flying') {
      p.flightTime += dt;
      const body = flightBodyRef.current;
      if (body && isBodyAlive(body)) {
        const pos = body.translation();
        const vel = body.linvel();
        tempVec3.set(pos.x, pos.y, pos.z);
        tempVec3B.set(vel.x, vel.y, vel.z);

        // Update arrow orientation smoothly (tracks trajectory in clean flight; flattens cleanly after bounce)
        const horizSpeed = Math.hypot(tempVec3B.x, tempVec3B.z);
        if (!p.lyingFlat) {
          if (!p.hasBounced) {
            if (horizSpeed > 0.15) {
              p.arrowYaw = Math.atan2(-tempVec3B.x, -tempVec3B.z);
            }
            if (horizSpeed > 0.05 || Math.abs(tempVec3B.y) > 0.05) {
              p.arrowPitch = Math.atan2(tempVec3B.y, Math.max(0.05, horizSpeed));
            }
          } else {
            // After bouncing off vase/pedestal/ground, gently steer pitch toward horizontal and never stand vertically
            if (horizSpeed > 0.65) {
              const targetYaw = Math.atan2(-tempVec3B.x, -tempVec3B.z);
              let dYaw = targetYaw - p.arrowYaw;
              if (dYaw > Math.PI) dYaw -= Math.PI * 2;
              if (dYaw < -Math.PI) dYaw += Math.PI * 2;
              p.arrowYaw += dYaw * Math.min(1, 8 * dt);
            }
            p.arrowPitch += p.arrowPitchVel * dt;
            p.arrowPitchVel *= Math.exp(-5.5 * dt);
            p.arrowPitch += (0 - p.arrowPitch) * Math.min(1, 4.2 * dt);
            p.arrowPitch = clamp(p.arrowPitch, -0.82, 0.36);
          }
        } else {
          // Lying flat on ground/pedestal: smoothly finish flattening pitch to 0
          p.lyingTime += dt;
          p.arrowPitch *= Math.exp(-26 * dt);
          if (Math.abs(p.arrowPitch) < 0.004) p.arrowPitch = 0;
        }

        const cosPitch = Math.cos(p.arrowPitch);
        arrowDirVec.set(
          -Math.sin(p.arrowYaw) * cosPitch,
          Math.sin(p.arrowPitch),
          -Math.cos(p.arrowYaw) * cosPitch,
        );

        // Check if arrow passed through any deployed bonus path rings
        let ringJustPassed = false;
        for (let i = 0; i < p.rings.length; i++) {
          const r = p.rings[i];
          if (
            r.deployed &&
            Math.abs(r.curX) <= 0.35 &&
            !r.passed &&
            prevArrowPosVec.z >= r.curZ &&
            pos.z <= r.curZ
          ) {
            const frac =
              (prevArrowPosVec.z - r.curZ) /
              Math.max(0.0001, prevArrowPosVec.z - pos.z);
            const crossY = THREE.MathUtils.lerp(prevArrowPosVec.y, pos.y, frac);
            if (Math.abs(crossY - r.curY) <= r.radius) {
              r.passed = true;
              p.ringsPassed += 1;
              ringJustPassed = true;
              gameAudio.playRingPass(p.ringsPassed);
              ringPopupQueueRef.current.push({
                x: 0,
                y: r.curY,
                z: r.curZ,
                tiltX: r.tiltX,
                count: p.ringsPassed,
              });
              trailStateRef.current.alpha = Math.min(
                0.84,
                0.6 + p.ringsPassed * 0.09,
              );
              p.shakeDuration = 0.12;
              p.shakeTime = 0.12;
              p.shakeStrength = 0.013 + p.ringsPassed * 0.005;
            }
          }
        }
        if (ringJustPassed) {
          setPathRings(toPathRingSnapshots(p.rings));
        }

        // Deterministic entry check relative to moving pot Y (dual-layer alongside Rapier sensors)
        const prevRelY = prevArrowPosVec.y - p.prevPotY;
        const currRelY = pos.y - p.potY;
        if (!p.hitDetected && vel.y < 0.85) {
          // Main mouth entry plane at local y = 1.14
          if (prevRelY >= 1.11 && currRelY <= 1.19) {
            const distMain = Math.hypot(pos.x, pos.z - p.potZ);
            if (distMain <= 0.185) {
              p.hitDetected = 'main_mouth';
            }
          }
          // Near & Far ear planes along Z at local y = 1.12
          if (!p.hitDetected && prevRelY >= 1.06 && currRelY <= 1.19) {
            const distNear = Math.hypot(pos.x, pos.z - (p.potZ + 0.315));
            const distFar = Math.hypot(pos.x, pos.z - (p.potZ - 0.315));
            if (distNear <= 0.092) p.hitDetected = 'ear_left';
            else if (distFar <= 0.092) p.hitDetected = 'ear_right';
          }
        }

        // Anti-clipping multi-point surface guard & clean 1-2 bounce -> lie-flat settling
        if (!p.hitDetected) {
          let stateDirty = false;
          const now = performance.now();

          if (p.lyingFlat) {
            // Deterministic friction slide on ground or pedestal top (zero gravity tug-of-war / jitter)
            const stillOnPedestal =
              p.lyingOnPedestal &&
              Math.abs(tempVec3.x) <= 0.42 &&
              Math.abs(tempVec3.z - p.potZ) <= 0.42;

            if (p.lyingOnPedestal && !stillOnPedestal) {
              // Slid off pedestal edge -> resume free fall onto ground
              p.lyingFlat = false;
              p.lyingOnPedestal = false;
              p.lyingTime = 0;
              body.setGravityScale(1, true);
            } else {
              const baseSurfaceY = stillOnPedestal
                ? p.potY + 0.36
                : getGroundSurfaceY(tempVec3.x, tempVec3.z);
              const pitchLift =
                0.395 * Math.max(0, -Math.sin(p.arrowPitch)) + 0.022;
              const tailLift =
                0.295 * Math.max(0, Math.sin(p.arrowPitch)) + 0.052;
              const targetY = baseSurfaceY + Math.max(0.052, pitchLift, tailLift);

              tempVec3.y = targetY;
              const slideDecay = Math.exp(-8.5 * dt);
              tempVec3B.x *= slideDecay;
              tempVec3B.y = 0;
              tempVec3B.z *= slideDecay;

              // Prevent sliding ground arrows from clipping horizontally into the pedestal base
              if (!stillOnPedestal) {
                for (let i = 0; i < ARROW_SAMPLES.length; i++) {
                  const [u, rad] = ARROW_SAMPLES[i];
                  const px = tempVec3.x + arrowDirVec.x * u;
                  const pz = tempVec3.z + arrowDirVec.z * u;
                  const hw = 0.45 + rad;
                  if (Math.abs(px) < hw && Math.abs(pz - p.potZ) < hw) {
                    const pF = p.potZ + hw - pz;
                    const pB = pz - (p.potZ - hw);
                    const pR = hw - px;
                    const pL = px + hw;
                    const m = Math.min(pF, pB, pL, pR);
                    if (m === pF) {
                      tempVec3.z += pF;
                      if (tempVec3B.z < 0) tempVec3B.z = -tempVec3B.z * 0.25;
                    } else if (m === pB) {
                      tempVec3.z -= pB;
                      if (tempVec3B.z > 0) tempVec3B.z = -tempVec3B.z * 0.25;
                    } else if (m === pR) {
                      tempVec3.x += pR;
                      if (tempVec3B.x < 0) tempVec3B.x = -tempVec3B.x * 0.25;
                    } else {
                      tempVec3.x -= pL;
                      if (tempVec3B.x > 0) tempVec3B.x = -tempVec3B.x * 0.25;
                    }
                    break;
                  }
                }
              }

              stateDirty = true;
            }
          }

          if (!p.lyingFlat) {
            // A) Pedestal & Stone Lift Pillar AABB guard
            for (let i = 0; i < ARROW_SAMPLES.length; i++) {
              const [u, rad] = ARROW_SAMPLES[i];
              const px = tempVec3.x + arrowDirVec.x * u;
              const py = tempVec3.y + arrowDirVec.y * u;
              const pz = tempVec3.z + arrowDirVec.z * u;

              const halfW =
                py <= p.potY + 0.005
                  ? 0.37
                  : py <= p.potY + 0.11
                    ? 0.44
                    : 0.415;
              const topY = p.potY + 0.36 + rad;

              if (
                py < topY &&
                Math.abs(px) < halfW + rad &&
                Math.abs(pz - p.potZ) < halfW + rad
              ) {
                const penTop = topY - py;
                const penFront = p.potZ + halfW + rad - pz;
                const penBack = pz - (p.potZ - halfW - rad);
                const penRight = halfW + rad - px;
                const penLeft = px + (halfW + rad);

                const minSidePen = Math.min(penFront, penBack, penLeft, penRight);
                if (
                  py >= p.potY + 0.25 &&
                  tempVec3B.y <= 0.45 &&
                  penTop <= minSidePen + 0.06
                ) {
                  tempVec3.y += penTop + 0.002;
                  p.hasBounced = true;
                  p.pedestalTouched = true;
                  p.groundBounces += 1;
                  const impactVy = Math.max(0, -tempVec3B.y);
                  const shouldBounce =
                    (p.groundBounces === 1 && impactVy > 1.45) ||
                    (p.groundBounces === 2 && impactVy > 2.45);

                  if (shouldBounce) {
                    tempVec3B.y =
                      p.groundBounces === 1
                        ? clamp(impactVy * 0.24, 0.75, 1.65)
                        : clamp(impactVy * 0.16, 0.45, 0.8);
                    tempVec3B.x *= 0.56;
                    tempVec3B.z *= 0.56;
                    p.arrowPitch = clamp(p.arrowPitch * 0.35 + 0.08, -0.35, 0.18);
                    p.arrowPitchVel = 1.2;
                  } else {
                    p.lyingFlat = true;
                    p.lyingOnPedestal = true;
                    p.lyingTime = 0;
                    tempVec3B.y = 0;
                    tempVec3B.x *= 0.65;
                    tempVec3B.z *= 0.65;
                    body.setGravityScale(0, true);
                  }
                  if (now - p.lastClinkTime > 140) {
                    p.lastClinkTime = now;
                    gameAudio.playJumpLandingThud();
                  }
                } else {
                  p.hasBounced = true;
                  if (penFront === minSidePen) {
                    tempVec3.z += penFront + 0.006;
                    if (tempVec3B.z < 0) tempVec3B.z = -tempVec3B.z * 0.34;
                    tempVec3B.y *= 0.65;
                  } else if (penBack === minSidePen) {
                    tempVec3.z -= penBack + 0.006;
                    if (tempVec3B.z > 0) tempVec3B.z = -tempVec3B.z * 0.34;
                    tempVec3B.y *= 0.65;
                  } else if (penRight === minSidePen) {
                    tempVec3.x += penRight + 0.006;
                    if (tempVec3B.x < 0) tempVec3B.x = -tempVec3B.x * 0.34;
                  } else {
                    tempVec3.x -= penLeft + 0.006;
                    if (tempVec3B.x > 0) tempVec3B.x = -tempVec3B.x * 0.34;
                  }
                  p.arrowPitch = clamp(p.arrowPitch * 0.4, -0.45, 0.2);
                  p.arrowPitchVel = 0;
                  if (now - p.lastClinkTime > 140) {
                    p.lastClinkTime = now;
                    gameAudio.playJumpLandingThud();
                  }
                }
                stateDirty = true;
                break;
              }
            }

            // B) Porcelain Vase Outer Belly Cylinder guard (y: potY+0.36 .. potY+0.84)
            for (let i = 0; i < ARROW_SAMPLES.length; i++) {
              const [u, rad] = ARROW_SAMPLES[i];
              const px = tempVec3.x + arrowDirVec.x * u;
              const py = tempVec3.y + arrowDirVec.y * u;
              const pz = tempVec3.z + arrowDirVec.z * u;
              const localY = py - p.potY;
              if (localY >= 0.36 && localY <= 0.84) {
                const vaseR =
                  localY < 0.55 ? 0.265 : localY < 0.72 ? 0.295 : 0.245;
                const dx = px;
                const dz = pz - p.potZ;
                const dist = Math.hypot(dx, dz);
                if (dist < vaseR + rad && dist > 0.0001) {
                  const nx = dx / dist;
                  const nz = dz / dist;
                  const push = vaseR + rad + 0.006 - dist;
                  tempVec3.x += nx * push;
                  tempVec3.z += nz * push;
                  const vn = tempVec3B.x * nx + tempVec3B.z * nz;
                  if (vn < 0) {
                    tempVec3B.x -= 1.36 * vn * nx;
                    tempVec3B.z -= 1.36 * vn * nz;
                  }
                  p.hasBounced = true;
                  p.arrowPitch = clamp(p.arrowPitch * 0.45 - 0.12, -0.55, 0.2);
                  p.arrowPitchVel = -0.8;
                  stateDirty = true;
                  if (now - p.lastClinkTime > 150) {
                    p.lastClinkTime = now;
                    gameAudio.playSwordClash();
                    p.shakeDuration = 0.16;
                    p.shakeTime = 0.16;
                    p.shakeStrength = 0.024;
                  }
                  break;
                }
              }
            }

            // Recompute arrowDirVec before ground check if pedestal/vase updated pitch/yaw
            if (stateDirty) {
              const cP = Math.cos(p.arrowPitch);
              arrowDirVec.set(
                -Math.sin(p.arrowYaw) * cP,
                Math.sin(p.arrowPitch),
                -Math.cos(p.arrowYaw) * cP,
              );
            }

            // C) Ground / Stone Runner / Throwing Mat / Pond Curb 4-point clearance guard
            if (!p.lyingFlat) {
              let maxGroundPen = 0;
              for (let i = 0; i < ARROW_SAMPLES.length; i++) {
                const [u, rad] = ARROW_SAMPLES[i];
                const px = tempVec3.x + arrowDirVec.x * u;
                const py = tempVec3.y + arrowDirVec.y * u;
                const pz = tempVec3.z + arrowDirVec.z * u;
                const gy = getGroundSurfaceY(px, pz);
                const pen = gy + rad - py;
                if (pen > maxGroundPen) {
                  maxGroundPen = pen;
                }
              }
              if (maxGroundPen > 0) {
                tempVec3.y += maxGroundPen + 0.002;
                p.hasBounced = true;
                p.groundBounces += 1;
                stateDirty = true;

                const impactVy = Math.max(0, -tempVec3B.y);
                const shouldBounce =
                  (p.groundBounces === 1 && impactVy > 1.35) ||
                  (p.groundBounces === 2 && impactVy > 2.35);

                if (shouldBounce) {
                  tempVec3B.y =
                    p.groundBounces === 1
                      ? clamp(impactVy * 0.25, 0.78, 1.75)
                      : clamp(impactVy * 0.16, 0.45, 0.8);
                  tempVec3B.x *= 0.58;
                  tempVec3B.z *= 0.55;
                  // Level pitch smoothly toward horizontal across the 1-2 bounces
                  p.arrowPitch = clamp(p.arrowPitch * 0.3 + 0.08, -0.35, 0.18);
                  p.arrowPitchVel = 1.4;
                  if (now - p.lastClinkTime > 120) {
                    p.lastClinkTime = now;
                    gameAudio.playJumpLandingThud();
                  }
                } else {
                  // Final touch -> lie flat immediately and slide softly to rest
                  p.lyingFlat = true;
                  p.lyingOnPedestal = false;
                  p.lyingTime = 0;
                  tempVec3B.y = 0;
                  tempVec3B.x *= 0.65;
                  tempVec3B.z *= 0.65;
                  body.setGravityScale(0, true);
                  if (now - p.lastClinkTime > 120) {
                    p.lastClinkTime = now;
                    gameAudio.playJumpLandingThud();
                  }
                }
              }
            }
          }

          if (stateDirty) {
            body.setTranslation(toVec3(tempVec3), true);
            body.setLinvel(toVec3(tempVec3B), true);
            const postCos = Math.cos(p.arrowPitch);
            arrowDirVec.set(
              -Math.sin(p.arrowYaw) * postCos,
              Math.sin(p.arrowPitch),
              -Math.cos(p.arrowYaw) * postCos,
            );
          }
        }

        // Sync visual offset & orientation on this exact frame (no 1-frame Rapier lag)
        if (flightVisualRef.current) {
          flightVisualRef.current.position.set(
            tempVec3.x - pos.x,
            tempVec3.y - pos.y,
            tempVec3.z - pos.z,
          );
          targetArrowQuat.setFromUnitVectors(arrowForwardAxis, arrowDirVec);
          flightVisualRef.current.quaternion.copy(targetArrowQuat);
        }

        prevArrowPosVec.copy(tempVec3);

        // Update subtle tapered silk-wind trail behind flying arrow feathers
        const ts = trailStateRef.current;
        const tMesh = trailMeshRef.current;
        const tMat = trailMatRef.current;
        if (tMesh && tMat) {
          const tailX = tempVec3.x - arrowDirVec.x * 0.305;
          const tailY = tempVec3.y - arrowDirVec.y * 0.305;
          const tailZ = tempVec3.z - arrowDirVec.z * 0.305;
          const hist = trailBuffers.history;
          const posArr = trailBuffers.positions;

          if (ts.reset) {
            ts.reset = false;
            ts.lastSampleX = tailX;
            ts.lastSampleY = tailY;
            ts.lastSampleZ = tailZ;
            for (let i = 0; i < TRAIL_POINTS; i++) {
              hist[i * 3] = tailX;
              hist[i * 3 + 1] = tailY;
              hist[i * 3 + 2] = tailZ;
            }
          } else if (!p.hasBounced && !p.lyingFlat && !p.hitDetected) {
            const stepDist = Math.hypot(
              tailX - ts.lastSampleX,
              tailY - ts.lastSampleY,
              tailZ - ts.lastSampleZ,
            );
            if (stepDist >= TRAIL_SAMPLE_STEP) {
              for (let i = TRAIL_POINTS - 1; i >= 1; i--) {
                hist[i * 3] = hist[(i - 1) * 3];
                hist[i * 3 + 1] = hist[(i - 1) * 3 + 1];
                hist[i * 3 + 2] = hist[(i - 1) * 3 + 2];
              }
              ts.lastSampleX = tailX;
              ts.lastSampleY = tailY;
              ts.lastSampleZ = tailZ;
            }
            hist[0] = tailX;
            hist[1] = tailY;
            hist[2] = tailZ;
            ts.alpha = 0.5;
          }

          for (let i = 0; i < TRAIL_POINTS; i++) {
            const hx = hist[i * 3];
            const hy = hist[i * 3 + 1];
            const hz = hist[i * 3 + 2];

            const nextI = Math.min(TRAIL_POINTS - 1, i + 1);
            const prevI = Math.max(0, i - 1);
            const dy = hist[prevI * 3 + 1] - hist[nextI * 3 + 1];
            const dz = hist[prevI * 3 + 2] - hist[nextI * 3 + 2];
            let py = -dz;
            let pz = dy;
            const pLen = Math.hypot(py, pz);
            if (pLen > 0.0001) {
              py /= pLen;
              pz /= pLen;
            } else {
              py = 1;
              pz = 0;
            }

            const u = i / (TRAIL_POINTS - 1);
            const hw = 0.022 * Math.pow(1 - u, 1.45);
            const vIdx = i * 6;
            posArr[vIdx] = hx;
            posArr[vIdx + 1] = hy + py * hw;
            posArr[vIdx + 2] = hz + pz * hw;
            posArr[vIdx + 3] = hx;
            posArr[vIdx + 4] = hy - py * hw;
            posArr[vIdx + 5] = hz - pz * hw;
          }
          trailBuffers.posAttr.needsUpdate = true;
          tMesh.visible = ts.alpha > 0.01;
          tMat.opacity = ts.alpha;
        }

        if (p.hitDetected) {
          settleCurrentShot(p.hitDetected, tempVec3);
        } else {
          const horizSq = tempVec3B.x * tempVec3B.x + tempVec3B.z * tempVec3B.z;
          const settledFlat =
            p.lyingFlat &&
            p.lyingTime > 0.12 &&
            (horizSq < 0.04 || p.lyingTime > 0.42);
          const timedOut = p.flightTime > 3.0;
          if (settledFlat || timedOut) {
            settleCurrentShot('miss', tempVec3);
          }
        }
      }
    }

    // Fade out subtle arrow flight trail cleanly once arrow bounces, lands, or scores
    if (
      (p.phase !== 'flying' || p.hasBounced || p.lyingFlat || p.hitDetected) &&
      trailStateRef.current.alpha > 0 &&
      trailMeshRef.current &&
      trailMatRef.current
    ) {
      trailStateRef.current.alpha = Math.max(
        0,
        trailStateRef.current.alpha - dt * 4.5,
      );
      trailMatRef.current.opacity = trailStateRef.current.alpha;
      if (trailStateRef.current.alpha <= 0.01) {
        trailMeshRef.current.visible = false;
      }
    }

    // 4. Post-Shot Resolution Timer -> Ready Next Arrow or End Run
    if (p.phase === 'resolving') {
      p.resolveTimer -= dt;
      if (p.resolveTimer <= 0) {
        if (p.lives <= 0) {
          setGameState((prev) => ({...prev, status: 'GAME_OVER'}));
          p.phase = 'aiming';
        } else {
          p.phase = 'aiming';
          p.chargeMode = 'none';
          p.pullZ = 0;
          p.pullY = 0;
          p.powerRatio = 0;
          p.wasPointerDown = false;
          p.wasSpaceDown = false;
          p.ringsPassed = 0;
          // Deploy rings from the wall (Wave 2) / glide to new arc heights on hit, or reset passed state on miss
          if (p.hitDetected) {
            applyRingTargets(p.rings, p.targetPotY, p.targetPotZ, p.wave, false);
          } else {
            for (let i = 0; i < p.rings.length; i++) {
              p.rings[i].passed = false;
            }
          }
          setPathRings(toPathRingSnapshots(p.rings));
          setArrowVisibleInHand(true);
          syncHudSnapshot(null);
        }
      }
    }

    // 5. Elevated 2.5D Courtyard Camera (clean HUD headroom, portrait/landscape FOV fit, fluid tracking)
    const aspect = size.width / Math.max(1, size.height);
    const baseFov = getConfig('fov');
    const portraitBoost = clamp((0.9 - aspect) / 0.45, 0, 1) * 9;
    const activeFov = baseFov + portraitBoost;
    if (
      camera instanceof THREE.PerspectiveCamera &&
      Math.abs(camera.fov - activeFov) > 0.05
    ) {
      camera.fov = activeFov;
      camera.updateProjectionMatrix();
    }

    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(activeFov * 0.5));
    const waveSpec = getEndlessWaveSpec(p.wave);
    const refPotZ = p.basePotZ;

    // Bounding box covering full slingshot pull-back, pot oscillation, and floating rings
    const zLeft = ANCHOR_POS[2] + 1.38;
    const zRight = refPotZ - waveSpec.moveAmplitude - 1.28;
    const zSpan = zLeft - zRight;
    const aimLookZ = (zLeft + zRight) * 0.5;

    let maxRingY = 2.6;
    for (let i = 0; i < p.rings.length; i++) {
      if (
        p.rings[i].deployed &&
        p.rings[i].baseY + p.rings[i].bobAmp > maxRingY
      ) {
        maxRingY = p.rings[i].baseY + p.rings[i].bobAmp;
      }
    }
    const maxPotTopY = p.basePotY + waveSpec.yAmplitude + 1.55;
    const yTop = Math.max(3.65, maxRingY + 1.15, maxPotTopY + 1.15);
    const yBottom = -0.18;
    const ySpan = yTop - yBottom;
    // Extra ~10% vertical headroom keeps high arcs and floating score badges clear of the top HUD bar
    const reqX_V = ((ySpan * 0.5) / tanHalfFov) * 1.1;
    const reqX_H = (zSpan * 0.5) / (tanHalfFov * Math.max(0.42, aspect));
    const fitCamX = clamp(Math.max(7.85, reqX_V, reqX_H), 7.85, 14.5);

    const extraHeight = Math.max(0, yTop - 3.65);
    const aimLookY = 1.92 + p.basePotY * 0.38 + extraHeight * 0.44;
    const elevatedOffsetY = 0.96 + extraHeight * 0.08;
    const depthAngleOffsetZ = 0.68;

    let posSpeed = 4.6;
    let lookSpeed = 5.4;

    if (
      p.phase === 'flying' &&
      flightBodyRef.current &&
      isBodyAlive(flightBodyRef.current)
    ) {
      const fPos = flightBodyRef.current.translation();
      const totalSpanZ = Math.max(1.0, ANCHOR_POS[2] - p.potZ);
      const flightProgress = clamp(
        (ANCHOR_POS[2] - fPos.z) / totalSpanZ,
        0,
        1,
      );
      // Gentle cinematic follow: keep both pot and flight path readable without jarring zoom snaps
      const pushIn = 0.1 * Math.sin(flightProgress * Math.PI * 0.72);
      const arcLift = Math.max(0, fPos.y - (aimLookY + 0.7)) * 0.34;
      const trackZ = clamp(fPos.z, p.potZ - 0.6, ANCHOR_POS[2] - 0.5);

      camDesiredVec.set(
        Math.max(6.9, fitCamX * (1 - pushIn) + arcLift * 0.55),
        aimLookY + elevatedOffsetY + arcLift * 0.85,
        THREE.MathUtils.lerp(aimLookZ, trackZ, 0.28) + depthAngleOffsetZ,
      );
      camLookTargetVec.set(
        0,
        aimLookY + arcLift * 0.55,
        THREE.MathUtils.lerp(aimLookZ, THREE.MathUtils.lerp(trackZ, p.potZ, 0.35), 0.32),
      );
      posSpeed = 3.8;
      lookSpeed = 4.6;
    } else if (p.phase === 'resolving') {
      if (p.hitDetected) {
        // Celebratory close-up on the scored porcelain vase, sparks & confetti
        const resolveX = clamp(fitCamX * 0.78, 5.9, 8.6);
        camDesiredVec.set(
          resolveX,
          2.28 + p.potY * 0.65,
          p.potZ + 0.85,
        );
        camLookTargetVec.set(0, 1.32 + p.potY * 0.85, p.potZ);
        posSpeed = 4.2;
        lookSpeed = 5.2;
      } else {
        // On miss, frame both the pot and landing spot so the player sees how to adjust
        const missZ = clamp(p.lastMissZ, p.potZ - 2.4, ANCHOR_POS[2] + 0.5);
        const focusZ = THREE.MathUtils.lerp(p.potZ, missZ, 0.42);
        const missSpan = Math.abs(p.potZ - missZ);
        const missCamX = clamp(Math.max(fitCamX * 0.94, 7.2 + missSpan * 0.35), 7.2, 13.5);
        camDesiredVec.set(
          missCamX,
          2.52 + p.potY * 0.45,
          focusZ + 0.72,
        );
        camLookTargetVec.set(0, 1.35 + p.potY * 0.5, focusZ);
        posSpeed = 3.6;
        lookSpeed = 4.5;
      }
    } else {
      // Aiming & Charging: rock-steady framing with subtle pull-back anticipation & extra arc headroom
      const isCharging = p.phase === 'charging' && p.powerRatio > 0.04;
      const pullAnticipation = isCharging ? p.powerRatio : 0;
      const highAimLift = isCharging ? Math.max(0, -p.pullY) * 0.18 : 0;

      camDesiredVec.set(
        fitCamX + pullAnticipation * 0.38,
        aimLookY + elevatedOffsetY + highAimLift,
        aimLookZ + depthAngleOffsetZ + pullAnticipation * 0.22,
      );
      camLookTargetVec.set(
        0,
        aimLookY + highAimLift * 0.7,
        aimLookZ + pullAnticipation * 0.14,
      );
      if (camIntroTimerRef.current > 0) {
        camIntroTimerRef.current = Math.max(0, camIntroTimerRef.current - dt);
        posSpeed = 3.2;
        lookSpeed = 3.6;
      } else {
        posSpeed = isCharging ? 5.2 : 4.4;
        lookSpeed = isCharging ? 6.0 : 5.0;
      }
    }

    // Framerate-independent exponential damping
    const posAlpha = 1 - Math.exp(-posSpeed * dt);
    const lookAlpha = 1 - Math.exp(-lookSpeed * dt);
    camBasePosVec.lerp(camDesiredVec, posAlpha);
    camCurrentLookVec.lerp(camLookTargetVec, lookAlpha);

    // Crisp post-lerp damped sinusoidal impact shake
    camShakeOffsetVec.set(0, 0, 0);
    if (p.shakeTime > 0) {
      p.shakeTime = Math.max(0, p.shakeTime - dt);
      const norm = p.shakeTime / Math.max(0.01, p.shakeDuration);
      const env = norm * norm;
      const freq = elapsed * 58;
      camShakeOffsetVec.set(
        Math.sin(freq * 0.8) * p.shakeStrength * 0.35 * env,
        Math.sin(freq * 1.15) * p.shakeStrength * env,
        Math.cos(freq * 0.95) * p.shakeStrength * 0.85 * env,
      );
    }

    camera.position.copy(camBasePosVec).add(camShakeOffsetVec);
    camera.lookAt(camCurrentLookVec);

    // Project 3D slingshot bow anchor + pull direction into screen coordinates for tutorial hand
    if (!hasTriggeredActionRef.current && guideAnchorRef?.current) {
      camera.updateMatrixWorld();
      tempVec3.copy(ANCHOR_VEC).project(camera);
      tempVec3B
        .set(0, ANCHOR_POS[1] - 0.56, ANCHOR_POS[2] + 0.92)
        .project(camera);
      if (tempVec3.z < 1 && tempVec3B.z < 1) {
        guideAnchorRef.current.startX = (tempVec3.x * 0.5 + 0.5) * size.width;
        guideAnchorRef.current.startY = (-tempVec3.y * 0.5 + 0.5) * size.height;
        guideAnchorRef.current.endX = (tempVec3B.x * 0.5 + 0.5) * size.width;
        guideAnchorRef.current.endY = (-tempVec3B.y * 0.5 + 0.5) * size.height;
        guideAnchorRef.current.ready = true;
      }
    }
  });

  const potArrows = useMemo(
    () => settledArrows.filter((a) => a.inPot || a.onPedestal),
    [settledArrows],
  );
  const groundArrows = useMemo(
    () => settledArrows.filter((a) => !a.inPot && !a.onPedestal),
    [settledArrows],
  );

  return (
    <group>
      <ScenePreloader
        onLoadProgress={onLoadProgress}
        onSceneReady={onSceneReady}
      />

      <CourtyardEnvironment
        arrowsLeft={playRef.current.lives * 2}
        windRef={windRef}
        isPaused={isPaused}
      />

      {/* Classical Rosewood Slingshot Stand & Bowstrings */}
      <SlingshotRig
        leftBandRef={leftBandRef}
        rightBandRef={rightBandRef}
        pouchRef={pouchRef}
      />

      {/* Floating Peach-Blossom Wind-Chime Wreaths Along Trajectory Path */}
      {pathRings.map((ring, idx) => (
        <PathRingMesh
          key={ring.id}
          ring={ring}
          groupRef={(el) => {
            ringGroupRefs.current[idx] = el;
          }}
          isPaused={isPaused}
        />
      ))}

      {/* Instant 3D Multiplier Pop-up, Halo Shockwave & Blossom Petals on Wreath Pass */}
      <RingPassPopups
        queueRef={ringPopupQueueRef}
        isPaused={isPaused}
      />

      {/* Bronze Pitch-Pot Target */}
      <PitchPot
        potBodyRef={potBodyRef}
        initialY={startPotY}
        initialZ={startPotZ}
        settledInPot={potArrows}
        hitFlash={hitFlash}
        lastFeedback={lastFeedback}
      />

      {/* Hand-held Arrow Mounted on the Slingshot */}
      {arrowVisibleInHand && (
        <group ref={handArrowRef} position={ANCHOR_POS}>
          <ArrowVisual glow />
        </group>
      )}

      {/* Short High-Contrast Dashed Parabolic Aiming Guide Line (Deep Vivid Luminous Emerald) */}
      <instancedMesh
        ref={trajectoryGlowRef}
        frustumCulled={false}
        renderOrder={4}
        args={[undefined, undefined, TRAJECTORY_DOT_COUNT]}>
        <capsuleGeometry args={[0.027, 0.098, 4, 8]} />
        <meshBasicMaterial
          color="#048a57"
          transparent
          opacity={0.34}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={trajectoryRef}
        frustumCulled={false}
        renderOrder={5}
        args={[undefined, undefined, TRAJECTORY_DOT_COUNT]}>
        <capsuleGeometry args={[0.015, 0.088, 4, 8]} />
        <meshStandardMaterial
          color="#034a34"
          emissive="#0ce88f"
          emissiveIntensity={2.65}
          roughness={0.22}
          metalness={0.1}
          toneMapped={false}
        />
      </instancedMesh>

      {/* Subtle Tapered Silk-Wind Flight Trail Behind Flying Arrow */}
      <mesh
        ref={trailMeshRef}
        geometry={trailBuffers.geo}
        visible={false}
        frustumCulled={false}
        renderOrder={4}>
        <meshBasicMaterial
          ref={trailMatRef}
          vertexColors
          transparent
          opacity={0.5}
          depthWrite={false}
          side={THREE.DoubleSide}
          toneMapped={false}
        />
      </mesh>

      {/* Persistent Active Flight Projectile RigidBody */}
      <RigidBody
        ref={flightBodyRef}
        type="dynamic"
        colliders={false}
        gravityScale={0}
        ccd
        lockRotations
        restitution={0.28}
        friction={0.65}
        linearDamping={0.06}
        position={PARKED_POS}
        name="active_arrow"
        onIntersectionEnter={({other}) => {
          const p = playRef.current;
          if (
            gameStateRef.current.status !== 'PLAYING' ||
            p.phase !== 'flying' ||
            p.hitDetected
          ) {
            return;
          }
          const colName = other.colliderObject?.name ?? '';
          if (colName === 'sensor_main_mouth') {
            p.hitDetected = 'main_mouth';
          } else if (colName === 'sensor_ear_left') {
            p.hitDetected = 'ear_left';
          } else if (colName === 'sensor_ear_right') {
            p.hitDetected = 'ear_right';
          }
        }}
        onCollisionEnter={({other}) => {
          const p = playRef.current;
          if (
            gameStateRef.current.status !== 'PLAYING' ||
            p.phase !== 'flying'
          ) {
            return;
          }
          p.hasBounced = true;
          const now = performance.now();
          if (now - p.lastClinkTime < 160) return;
          p.lastClinkTime = now;
          const bodyName = other.rigidBodyObject?.name ?? '';
          if (bodyName === 'pot_body') {
            gameAudio.playSwordClash();
            tapVibrateShort('light');
            p.shakeDuration = 0.16;
            p.shakeTime = 0.16;
            p.shakeStrength = 0.026;
          } else {
            gameAudio.playJumpLandingThud();
          }
        }}>
        <BallCollider args={[0.048]} mass={0.4} />
        <group ref={flightVisualRef} visible={arrowFlyingVisible}>
          <ArrowVisual glow />
        </group>
      </RigidBody>

      {/* Arrows That Missed & Landed on Courtyard Stone */}
      {groundArrows.map((arrow) => (
        <group
          key={arrow.id}
          position={arrow.position}
          rotation={arrow.rotation}>
          <ArrowVisual />
        </group>
      ))}

      {/* Colorful Flower Petal Fountain on Hit (petals only) */}
      <PetalFountainBurst
        petalSignalRef={petalSignalRef}
        isPaused={isPaused}
      />
    </group>
  );
}

function canCreateWebGLContext(): boolean {
  if (typeof document === 'undefined') return true;
  try {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    probeCanvas.width = 0;
    probeCanvas.height = 0;
    return true;
  } catch {
    return false;
  }
}

function WebGlUnavailableFallback() {
  return (
    <div
      role="alert"
      className="w-full h-full flex items-center justify-center bg-zinc-950 text-zinc-300 p-6 text-center text-sm">
      当前浏览器或设备暂不支持 3D WebGL 渲染。
    </div>
  );
}

const WEBGL_CONTEXT_ERROR_RE = /webgl2? context/i;

interface CanvasErrorBoundaryProps {
  readonly children: React.ReactNode;
}

interface CanvasErrorBoundaryState {
  readonly error: Error | null;
}

class CanvasErrorBoundary extends Component {
  declare readonly props: CanvasErrorBoundaryProps;
  state: CanvasErrorBoundaryState = {error: null};

  static getDerivedStateFromError(error: Error): CanvasErrorBoundaryState {
    return {error};
  }

  componentDidCatch(error: Error): void {
    if (WEBGL_CONTEXT_ERROR_RE.test(error?.message ?? '')) {
      console.error(error);
    }
  }

  render(): React.ReactNode {
    const {error} = this.state;
    if (error) {
      if (!WEBGL_CONTEXT_ERROR_RE.test(error.message ?? '')) {
        throw error;
      }
      return <WebGlUnavailableFallback />;
    }
    return this.props.children;
  }
}

/** Main 3D Game Canvas component. */
export function Game({
  runId,
  gameState,
  setGameState,
  exitChat,
  gameStateRef,
  externalInputRef,
  isPaused,
  onHudSync,
  onLoadProgress,
  onSceneReady,
  guideAnchorRef,
  onFirstPlayerAction,
}: {
  runId: number;
  gameState: GameState;
  setGameState: React.Dispatch<React.SetStateAction<GameState>>;
  exitChat: (payload: Record<string, unknown>) => Promise<void>;
  gameStateRef: MutableRefObject<GameState>;
  externalInputRef?: MutableRefObject<InputSnapshot>;
  isPaused: boolean;
  onHudSync: (hud: RoundHudState) => void;
  onLoadProgress?: (progress: number, statusText: string) => void;
  onSceneReady?: () => void;
  guideAnchorRef?: MutableRefObject<GuideAnchorState>;
  onFirstPlayerAction?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useInput(containerRef, {
    enabled: !isPaused && gameState.status === 'PLAYING',
    externalInputRef,
  });
  const [webGlAvailable, setWebGlAvailable] = useState(canCreateWebGLContext);

  useEffect(() => {
    if (!webGlAvailable) {
      onLoadProgress?.(100, '渲染环境初始化完成');
      onSceneReady?.();
    }
  }, [webGlAvailable, onLoadProgress, onSceneReady]);

  const createGlRenderer = useCallback(
    (canvas: HTMLCanvasElement) => {
      try {
        const renderer = new THREE.WebGLRenderer({
          canvas,
          powerPreference: 'high-performance',
          antialias: true,
          alpha: true,
        });
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.22;
        return renderer;
      } catch (err) {
        console.error(err);
        setWebGlAvailable(false);
        return new Promise<never>(() => {});
      }
    },
    [],
  );

  return (
    <div ref={containerRef} className="w-full h-full canvas-wrapper touch-none">
      {webGlAvailable ? (
        <CanvasErrorBoundary>
          <Canvas
            shadows
            dpr={CANVAS_DPR}
            camera={CANVAS_CAMERA_DEFAULTS}
            gl={createGlRenderer}
            scene={SCENE_DEFAULT_PROPS}
            className="w-full h-full block">
            <Suspense fallback={null}>
              <CameraSetup />

              {/* Inlined 3-Point Lighting Rig */}
              <ambientLight
                color={getConfig('ambientColor')}
                intensity={getConfig('ambientIntensity')}
              />
              <SunLight />
              <directionalLight
                position={[-10, 14, -8]}
                intensity={1.15}
                color="#cce2fa"
              />
              <hemisphereLight
                color={getConfig('hemiSkyColor')}
                groundColor={getConfig('hemiGroundColor')}
                intensity={getConfig('hemiIntensity')}
              />

              <Physics
                gravity={PHYSICS_GRAVITY}
                timeStep="vary"
                paused={isPaused}>
                <Scene
                  runId={runId}
                  gameState={gameState}
                  setGameState={setGameState}
                  inputRef={inputRef}
                  exitChat={exitChat}
                  gameStateRef={gameStateRef}
                  isPaused={isPaused}
                  onHudSync={onHudSync}
                  onLoadProgress={onLoadProgress}
                  onSceneReady={onSceneReady}
                  guideAnchorRef={guideAnchorRef}
                  onFirstPlayerAction={onFirstPlayerAction}
                />
              </Physics>

              <EffectComposer>
                <Bloom
                  luminanceThreshold={1.05}
                  luminanceSmoothing={0.85}
                  intensity={0.42}
                  mipmapBlur
                />
              </EffectComposer>
            </Suspense>
          </Canvas>
        </CanvasErrorBoundary>
      ) : (
        <WebGlUnavailableFallback />
      )}
    </div>
  );
}
