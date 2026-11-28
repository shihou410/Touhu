import {useFrame} from '@react-three/fiber';
import {CuboidCollider, RigidBody} from '@react-three/rapier';
import React, {useEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {getConfig, THEME} from './constants';
import {createSeededRandom, tempEuler, tempMatrix, tempQuat, tempVec3} from './utils';

// Module-scope scratch objects to avoid per-frame allocations in useFrame.
const petalScale = new THREE.Vector3(1, 1, 1);
const DRIFT_PETAL_PALETTE = [
  '#ff85a1',
  '#ffb3c6',
  '#ffd6e0',
  '#fff0f5',
  '#ffa69e',
  '#ffccd5',
] as const;

/** Shared sculpted curved blossom petal geometry with natural notch and cupped arch. */
export function createBlossomPetalGeometry(sizeScale = 1): THREE.BufferGeometry {
  const s = sizeScale;
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.042 * s);
  shape.bezierCurveTo(0.036 * s, -0.025 * s, 0.046 * s, 0.022 * s, 0.018 * s, 0.044 * s);
  shape.quadraticCurveTo(0, 0.035 * s, 0, 0.032 * s);
  shape.quadraticCurveTo(0, 0.035 * s, -0.018 * s, 0.044 * s);
  shape.bezierCurveTo(-0.046 * s, 0.022 * s, -0.036 * s, -0.025 * s, 0, -0.042 * s);

  const geo = new THREE.ShapeGeometry(shape, 10);
  geo.rotateX(-Math.PI / 2);
  const posAttr = geo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const pz = posAttr.getZ(i);
    const cupY = (px * px * 5.2 - pz * pz * 2.4) / Math.max(0.1, s);
    posAttr.setY(i, cupY);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Detailed procedural Pitch-Pot arrow (投壶雅矢) authored facing -Z. */
export function ArrowVisual({
  glow = false,
  fletchingColor = '#faf4e6',
}: {
  glow?: boolean;
  fletchingColor?: string;
}) {
  const {tipGeo, shaftGeo, fletchGeo, stripeGeo} = useMemo(() => {
    // 1. Sculpted ceremonial bronze Pitch-Pot arrowhead (leaf-blade finial + flared collar)
    // Lathe Y maps to -Z via rotation={[-Math.PI / 2, 0, 0]}
    const tipPts = [
      new THREE.Vector2(0.0, 0.395),
      new THREE.Vector2(0.008, 0.386),
      new THREE.Vector2(0.022, 0.352),
      new THREE.Vector2(0.025, 0.326),
      new THREE.Vector2(0.015, 0.304),
      new THREE.Vector2(0.021, 0.29),
      new THREE.Vector2(0.015, 0.274),
      new THREE.Vector2(0.0, 0.274),
    ];
    const tGeo = new THREE.LatheGeometry(tipPts, 16);

    // 2. Gently tapered lacquered rosewood shaft (z: -0.274 .. +0.296)
    const sGeo = new THREE.CylinderGeometry(0.0115, 0.0135, 0.57, 12);

    // 3. Swept classical feather vane silhouette (extruded thin wing in local +Y/+Z)
    const fShape = new THREE.Shape();
    fShape.moveTo(0.0, 0.011);
    fShape.quadraticCurveTo(0.032, 0.038, 0.078, 0.052);
    fShape.quadraticCurveTo(0.112, 0.054, 0.128, 0.042);
    fShape.lineTo(0.132, 0.012);
    fShape.closePath();
    const fGeo = new THREE.ExtrudeGeometry(fShape, {
      depth: 0.0032,
      bevelEnabled: false,
      curveSegments: 8,
    });
    fGeo.translate(0, 0, -0.0016);
    // Rotate so shape X runs along +Z (toward tail) and shape Y radiates outward (+Y)
    fGeo.rotateY(-Math.PI / 2);

    // 4. Crimson accent feather root stripe
    const stShape = new THREE.Shape();
    stShape.moveTo(0.004, 0.011);
    stShape.quadraticCurveTo(0.024, 0.027, 0.044, 0.032);
    stShape.lineTo(0.034, 0.011);
    stShape.closePath();
    const stGeo = new THREE.ExtrudeGeometry(stShape, {
      depth: 0.0038,
      bevelEnabled: false,
      curveSegments: 6,
    });
    stGeo.translate(0, 0, -0.0019);
    stGeo.rotateY(-Math.PI / 2);

    return {tipGeo: tGeo, shaftGeo: sGeo, fletchGeo: fGeo, stripeGeo: stGeo};
  }, []);

  useEffect(() => {
    return () => {
      tipGeo.dispose();
      shaftGeo.dispose();
      fletchGeo.dispose();
      stripeGeo.dispose();
    };
  }, [tipGeo, shaftGeo, fletchGeo, stripeGeo]);

  return (
    <group>
      {/* Sculpted Bronze Ceremonial Arrowhead at -Z */}
      <mesh geometry={tipGeo} rotation={[-Math.PI / 2, 0, 0]} castShadow>
        <meshStandardMaterial
          color="#e4bb62"
          metalness={0.86}
          roughness={0.22}
          emissive={glow ? '#d9a441' : '#000000'}
          emissiveIntensity={glow ? 0.22 : 0}
        />
      </mesh>
      {/* Gold Ferrule Accent Ring */}
      <mesh position={[0, 0, -0.272]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.0155, 0.0035, 8, 16]} />
        <meshStandardMaterial color="#f0ca72" metalness={0.9} roughness={0.18} />
      </mesh>

      {/* Lacquered Rosewood Shaft */}
      <mesh
        geometry={shaftGeo}
        position={[0, 0, 0.011]}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow>
        <meshPhysicalMaterial
          color="#96281c"
          roughness={0.34}
          metalness={0.04}
          clearcoat={0.65}
          clearcoatRoughness={0.2}
        />
      </mesh>

      {/* Gilded Cresting Rings along Shaft */}
      <mesh position={[0, 0, -0.175]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0135, 0.0135, 0.018, 12]} />
        <meshStandardMaterial color="#dfb65c" metalness={0.85} roughness={0.22} />
      </mesh>
      <mesh position={[0, 0, 0.145]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0145, 0.0145, 0.022, 12]} />
        <meshStandardMaterial color="#2b120e" roughness={0.5} />
      </mesh>
      <mesh position={[0, 0, 0.132]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.0145, 0.0028, 8, 16]} />
        <meshStandardMaterial color="#e0b85c" metalness={0.85} roughness={0.22} />
      </mesh>

      {/* Tail Silk Whipping & Carved Horn/Ivory Nock at +Z */}
      <mesh position={[0, 0, 0.285]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.0155, 0.014, 0.026, 12]} />
        <meshStandardMaterial color="#d9ae54" metalness={0.82} roughness={0.26} />
      </mesh>
      <mesh position={[0, 0, 0.305]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.013, 0.0165, 0.022, 12]} />
        <meshStandardMaterial color="#f2ead7" roughness={0.35} />
      </mesh>

      {/* 3 Swept Feather Fletchings at +Z */}
      {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((angle, idx) => (
        <group key={idx} position={[0, 0, 0.15]} rotation={[0, 0, angle + 0.18]}>
          <mesh geometry={fletchGeo} castShadow>
            <meshStandardMaterial
              color={fletchingColor}
              roughness={0.62}
              emissive={glow ? '#fff5dc' : '#000000'}
              emissiveIntensity={glow ? 0.08 : 0}
            />
          </mesh>
          <mesh geometry={stripeGeo}>
            <meshStandardMaterial color="#c43828" roughness={0.55} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function createProceduralTexture(
  generator: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  size = 512,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    generator(ctx, size, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeatX, repeatY);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Painted sky dome & misty mountain silhouette backdrop for rich horizon depth. */
function SkyAndMountains({bgColor}: {bgColor: string}) {
  const skyTex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 512;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, '#3a6a9c');
      grad.addColorStop(0.36, '#6598c9');
      grad.addColorStop(0.66, '#9ac1df');
      grad.addColorStop(0.86, '#ebd2ae');
      grad.addColorStop(1, bgColor);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 16, 512);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [bgColor]);

  const hazeTex = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 256;
    const ctx = c.getContext('2d');
    if (ctx) {
      const gr = ctx.createLinearGradient(0, 256, 0, 0);
      const col = new THREE.Color('#8fb2cf');
      const r = Math.round(col.r * 255);
      const g = Math.round(col.g * 255);
      const b = Math.round(col.b * 255);
      gr.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.85)`);
      gr.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.22)`);
      gr.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
      ctx.fillStyle = gr;
      ctx.fillRect(0, 0, 16, 256);
    }
    return new THREE.CanvasTexture(c);
  }, []);

  // Layered Ink-Wash Mountain Peaks along -X and -Z/+Z distant horizon
  const mountains = useMemo(() => {
    const rng = createSeededRandom(55123);
    const peaks: Array<{
      pos: [number, number, number];
      rad: number;
      h: number;
      rotY: number;
      color: string;
    }> = [];
    // Distant ink-slate peaks
    for (let i = 0; i < 11; i++) {
      const z = -28 + i * 5.6 + (rng() - 0.5) * 2.0;
      const x = -28 - rng() * 10;
      peaks.push({
        pos: [x, 0, z],
        rad: 7.0 + rng() * 4.5,
        h: 7.5 + rng() * 6.5,
        rotY: rng() * Math.PI,
        color: '#537082',
      });
    }
    // Mid-distant pine-ink hills
    for (let i = 0; i < 10; i++) {
      const z = -22 + i * 5.0 + (rng() - 0.5) * 1.8;
      const x = -17 - rng() * 6;
      peaks.push({
        pos: [x, 0, z],
        rad: 4.5 + rng() * 3.0,
        h: 4.2 + rng() * 3.5,
        rotY: rng() * Math.PI,
        color: '#3c5a52',
      });
    }
    return peaks;
  }, []);

  useEffect(() => {
    return () => {
      skyTex.dispose();
      hazeTex.dispose();
    };
  }, [skyTex, hazeTex]);

  return (
    <group>
      {/* Painted Gradient Sky Dome */}
      <mesh>
        <sphereGeometry args={[72, 32, 20]} />
        <meshBasicMaterial map={skyTex} side={THREE.BackSide} fog={false} />
      </mesh>
      {/* Warm Atmospheric Horizon Mist Band */}
      <mesh position={[0, 7, 0]}>
        <cylinderGeometry args={[52, 52, 18, 48, 1, true]} />
        <meshBasicMaterial
          map={hazeTex}
          transparent
          side={THREE.DoubleSide}
          fog={false}
          depthWrite={false}
        />
      </mesh>
      {/* Ink-Wash Layered Distant Mountains */}
      {mountains.map((m, idx) => (
        <mesh
          key={idx}
          position={[m.pos[0], m.h * 0.42 - 0.5, m.pos[2]]}
          rotation={[0, m.rotY, 0]}
          scale={[0.85, 1, 1.35]}>
          <coneGeometry args={[m.rad, m.h, 7]} />
          <meshStandardMaterial color={m.color} roughness={0.98} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Tileable procedural water ripple normal map for natural flowing pond reflections. */
function createWaterNormalTexture(): THREE.DataTexture {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const twoPi = Math.PI * 2;

  const sampleHeight = (u: number, v: number) => {
    const a = u * twoPi;
    const b = v * twoPi;
    return (
      Math.sin(a * 2 + b * 3) * 0.34 +
      Math.cos(a * 3 - b * 2) * 0.28 +
      Math.sin(a * 5 + b * 5 + 1.1) * 0.18 +
      Math.cos(a * 1 - b * 6 + 0.6) * 0.2
    );
  };

  const eps = 1 / size;
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const hL = sampleHeight(u - eps, v);
      const hR = sampleHeight(u + eps, v);
      const hD = sampleHeight(u, v - eps);
      const hU = sampleHeight(u, v + eps);

      const dx = ((hR - hL) / (2 * eps)) * strength * 0.035;
      const dy = ((hU - hD) / (2 * eps)) * strength * 0.035;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((nx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((ny / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((nz / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.4, 15.6);
  tex.needsUpdate = true;
  return tex;
}

/** Tileable soft jade-water caustic & current shimmer texture. */
function createWaterFlowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#144c47';
    ctx.fillRect(0, 0, size, size);

    const twoPi = Math.PI * 2;
    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const w1 = Math.sin(u * twoPi * 2 + v * twoPi * 4);
        const w2 = Math.cos(u * twoPi * 3 - v * twoPi * 3 + 0.8);
        const w3 = Math.sin(u * twoPi * 5 + v * twoPi * 6);
        const caustic = Math.max(0, (w1 * 0.45 + w2 * 0.35 + w3 * 0.2) * 0.5 + 0.35);
        const shimmer = Math.pow(caustic, 2.2);
        const idx = (y * size + x) * 4;
        d[idx] = Math.min(255, Math.round(18 + shimmer * 32));
        d[idx + 1] = Math.min(255, Math.round(72 + shimmer * 54));
        d[idx + 2] = Math.min(255, Math.round(67 + shimmer * 46));
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2.2, 14.2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Gently swaying palace silk lantern hung beneath eaves. */
function HangingLantern({
  position,
  phase = 0,
  isPaused,
}: {
  position: [number, number, number];
  phase?: number;
  isPaused: boolean;
}) {
  const ref = useRef<THREE.Group>(null);

  useFrame(({clock}) => {
    if (isPaused || !ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.rotation.x = Math.sin(t * 1.45 + phase) * 0.055;
    ref.current.rotation.z = Math.cos(t * 1.15 + phase) * 0.035;
  });

  return (
    <group position={position}>
      <group ref={ref}>
        {/* Hanging Cord */}
        <mesh position={[0, -0.14, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.28, 6]} />
          <meshStandardMaterial color="#24100b" roughness={0.8} />
        </mesh>
        {/* Top & Bottom Gold Caps */}
        <mesh position={[0, -0.28, 0]}>
          <cylinderGeometry args={[0.075, 0.09, 0.04, 12]} />
          <meshStandardMaterial color="#d8a848" metalness={0.85} roughness={0.22} />
        </mesh>
        <mesh position={[0, -0.58, 0]}>
          <cylinderGeometry args={[0.09, 0.07, 0.04, 12]} />
          <meshStandardMaterial color="#d8a848" metalness={0.85} roughness={0.22} />
        </mesh>
        {/* Glowing Crimson Silk Body */}
        <mesh position={[0, -0.43, 0]} scale={[1, 1.18, 1]}>
          <sphereGeometry args={[0.14, 14, 12]} />
          <meshStandardMaterial
            color="#b51e14"
            emissive="#ff511c"
            emissiveIntensity={0.85}
            roughness={0.42}
          />
        </mesh>
        {/* Red Silk Tassel */}
        <mesh position={[0, -0.7, 0]}>
          <coneGeometry args={[0.035, 0.22, 8]} />
          <meshStandardMaterial color="#8f1810" roughness={0.65} />
        </mesh>
        <pointLight
          color="#ff7b3b"
          intensity={2.6}
          distance={4.8}
          decay={1.6}
          position={[0, -0.43, 0.1]}
          castShadow={false}
        />
      </group>
    </group>
  );
}

/** Classical carved weathered bluestone garden lantern with serene warm rice-paper glow. */
function StoneLantern({position}: {position: [number, number, number]}) {
  return (
    <group position={position}>
      {/* Stepped Weathered Limestone Plinth */}
      <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.56, 0.24, 0.56]} />
        <meshStandardMaterial color="#686e67" roughness={0.84} metalness={0.05} />
      </mesh>
      {/* Tapered Bluestone Pillar */}
      <mesh position={[0, 0.62, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.13, 0.18, 0.78, 8]} />
        <meshStandardMaterial color="#787f77" roughness={0.8} metalness={0.05} />
      </mesh>
      {/* Carved Lotus Pedestal Tray */}
      <mesh position={[0, 1.06, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.46, 0.1, 0.46]} />
        <meshStandardMaterial color="#616760" roughness={0.84} metalness={0.05} />
      </mesh>
      {/* Warm Ivory Rice-Paper Lantern Core (gentle daylight-harmonious amber glow) */}
      <mesh position={[0, 1.29, 0]}>
        <boxGeometry args={[0.25, 0.34, 0.25]} />
        <meshStandardMaterial
          color="#f7ecd4"
          emissive="#efc172"
          emissiveIntensity={0.34}
          roughness={0.55}
        />
      </mesh>
      {[
        [-0.13, -0.13],
        [0.13, -0.13],
        [-0.13, 0.13],
        [0.13, 0.13],
      ].map(([px, pz], idx) => (
        <mesh key={idx} position={[px, 1.29, pz]} castShadow>
          <boxGeometry args={[0.055, 0.36, 0.055]} />
          <meshStandardMaterial color="#59605a" roughness={0.86} />
        </mesh>
      ))}
      {/* Moss-Patina Bluestone Pagoda Roof */}
      <mesh position={[0, 1.6, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.45, 0.3, 4]} />
        <meshStandardMaterial color="#4e5650" roughness={0.78} metalness={0.06} />
      </mesh>
      {/* Warm Bronze-Moss Finial Knob */}
      <mesh position={[0, 1.81, 0]} castShadow>
        <sphereGeometry args={[0.07, 10, 10]} />
        <meshStandardMaterial color="#8f856b" roughness={0.62} metalness={0.18} />
      </mesh>
      <pointLight
        color="#ffe2b0"
        intensity={1.15}
        distance={3.8}
        decay={1.8}
        position={[0, 1.32, 0]}
        castShadow={false}
      />
    </group>
  );
}

/** Ornamental Flowering Peach / Plum Blossom Tree framing the courtyard. */
function BlossomTree({
  position,
  scale = 1,
  blossomTint = '#d86985',
  withStoneBed = false,
}: {
  position: [number, number, number];
  scale?: number;
  blossomTint?: string;
  withStoneBed?: boolean;
}) {
  const clusters: Array<{pos: [number, number, number]; r: number; tint: string}> = [
    {pos: [0.35, 3.15, 0.25], r: 0.92, tint: blossomTint},
    {pos: [-0.45, 2.85, -0.35], r: 0.85, tint: '#e3839b'},
    {pos: [0.75, 2.65, -0.45], r: 0.78, tint: '#ba4b69'},
    {pos: [-0.25, 3.45, 0.45], r: 0.75, tint: '#eba0b3'},
    {pos: [0.15, 2.55, 0.75], r: 0.72, tint: blossomTint},
  ];

  return (
    <group position={position} scale={scale}>
      {withStoneBed && (
        <group>
          <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.56, 0.62, 0.16, 8]} />
            <meshStandardMaterial color="#585f5b" roughness={0.82} metalness={0.06} />
          </mesh>
          <mesh position={[0, 0.165, 0]} receiveShadow>
            <cylinderGeometry args={[0.46, 0.48, 0.03, 8]} />
            <meshStandardMaterial color="#2a3323" roughness={0.94} />
          </mesh>
        </group>
      )}
      {/* Gnarled Dark Trunk */}
      <mesh position={[0, 0.9, 0]} rotation={[0.06, 0, -0.08]} castShadow receiveShadow>
        <cylinderGeometry args={[0.16, 0.26, 1.85, 8]} />
        <meshStandardMaterial color="#2b1913" roughness={0.9} />
      </mesh>
      <mesh position={[0.24, 2.05, 0.14]} rotation={[0.22, 0, -0.42]} castShadow>
        <cylinderGeometry args={[0.09, 0.15, 1.35, 7]} />
        <meshStandardMaterial color="#2b1913" roughness={0.9} />
      </mesh>
      <mesh position={[-0.25, 1.95, -0.18]} rotation={[-0.25, 0, 0.48]} castShadow>
        <cylinderGeometry args={[0.08, 0.13, 1.25, 7]} />
        <meshStandardMaterial color="#2b1913" roughness={0.9} />
      </mesh>
      {/* Blossom Canopy Clusters */}
      {clusters.map((c, idx) => (
        <mesh key={idx} position={c.pos} castShadow receiveShadow>
          <dodecahedronGeometry args={[c.r, 1]} />
          <meshStandardMaterial color={c.tint} roughness={0.74} flatShading />
        </mesh>
      ))}
    </group>
  );
}

/** Procedural Classical Chinese Landscape & Plum-Blossom Painting Texture (青绿山水雅画). */
function createCourtyardPaintingTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;

    // 1. Aged silk brocade scroll paper base (宣纸底色)
    const paperGrad = ctx.createLinearGradient(0, 0, 0, h);
    paperGrad.addColorStop(0, '#efe3c6');
    paperGrad.addColorStop(0.45, '#e8d7b2');
    paperGrad.addColorStop(1, '#dec99d');
    ctx.fillStyle = paperGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle paper fiber grain
    const rng = createSeededRandom(7351);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle =
        i % 2 === 0 ? 'rgba(130, 102, 65, 0.06)' : 'rgba(255, 250, 235, 0.09)';
      ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 3, 1.5);
    }

    // 2. Warm crimson morning sun
    const sunGrad = ctx.createRadialGradient(780, 145, 10, 780, 145, 62);
    sunGrad.addColorStop(0, '#d94832');
    sunGrad.addColorStop(0.62, '#d94832');
    sunGrad.addColorStop(0.68, 'rgba(217, 72, 50, 0.25)');
    sunGrad.addColorStop(1, 'rgba(217, 72, 50, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(780, 145, 62, 0, Math.PI * 2);
    ctx.fill();

    // 3. Distant layered ink-wash & mineral-jade mountain peaks (青绿重峦)
    const drawMountainLayer = (
      points: Array<[number, number]>,
      topCol: string,
      botCol: string,
    ) => {
      const mGrad = ctx.createLinearGradient(0, 110, 0, h * 0.78);
      mGrad.addColorStop(0, topCol);
      mGrad.addColorStop(1, botCol);
      ctx.fillStyle = mGrad;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.8);
      for (const [px, py] of points) {
        ctx.lineTo(px, py);
      }
      ctx.lineTo(w, h * 0.8);
      ctx.closePath();
      ctx.fill();
    };

    // Far misty slate peaks
    drawMountainLayer(
      [
        [0, 320],
        [120, 220],
        [240, 275],
        [390, 145],
        [520, 250],
        [670, 175],
        [810, 240],
        [930, 185],
        [1024, 245],
      ],
      'rgba(78, 104, 110, 0.62)',
      'rgba(228, 212, 178, 0.12)',
    );

    // Mid-distance emerald-indigo peaks
    drawMountainLayer(
      [
        [0, 410],
        [95, 290],
        [210, 345],
        [330, 235],
        [455, 340],
        [600, 260],
        [740, 365],
        [890, 265],
        [1024, 335],
      ],
      'rgba(45, 92, 86, 0.82)',
      'rgba(220, 204, 168, 0.18)',
    );

    // Soft valley cloud mist bands
    for (let i = 0; i < 4; i++) {
      const cy = 285 + i * 48;
      const mist = ctx.createLinearGradient(0, cy - 22, 0, cy + 28);
      mist.addColorStop(0, 'rgba(242, 230, 202, 0)');
      mist.addColorStop(0.5, 'rgba(242, 230, 202, 0.55)');
      mist.addColorStop(1, 'rgba(242, 230, 202, 0)');
      ctx.fillStyle = mist;
      ctx.fillRect(0, cy - 22, w, 50);
    }

    // 4. Winding tranquil river & distant silhouette skiff
    ctx.fillStyle = 'rgba(130, 162, 158, 0.36)';
    ctx.beginPath();
    ctx.moveTo(0, 470);
    ctx.bezierCurveTo(280, 425, 620, 520, 1024, 455);
    ctx.lineTo(1024, 575);
    ctx.bezierCurveTo(640, 610, 280, 525, 0, 570);
    ctx.closePath();
    ctx.fill();

    // Small scholar boat on the water
    ctx.fillStyle = '#2d2219';
    ctx.beginPath();
    ctx.moveTo(640, 512);
    ctx.quadraticCurveTo(672, 524, 704, 510);
    ctx.lineTo(695, 505);
    ctx.lineTo(650, 506);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(668, 495, 16, 11);

    // 5. Foreground dark rocky promontory (right & left lower corners)
    ctx.fillStyle = '#332d26';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, 445);
    ctx.quadraticCurveTo(110, 425, 220, 495);
    ctx.quadraticCurveTo(285, 535, 340, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#3c342b';
    ctx.beginPath();
    ctx.moveTo(w, h);
    ctx.lineTo(w, 485);
    ctx.quadraticCurveTo(910, 465, 830, 535);
    ctx.lineTo(755, h);
    ctx.closePath();
    ctx.fill();

    // 6. Gnarled Ink-Wash Pine & Red Plum Blossom Branch Sweeping Across Foreground Left
    ctx.strokeStyle = '#261812';
    ctx.lineCap = 'round';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(60, 530);
    ctx.bezierCurveTo(125, 420, 195, 330, 315, 235);
    ctx.stroke();

    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(190, 355);
    ctx.quadraticCurveTo(295, 325, 415, 295);
    ctx.stroke();

    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(265, 280);
    ctx.quadraticCurveTo(335, 200, 435, 168);
    ctx.stroke();

    // Crimson & peach plum blossoms along branches
    const blossomSpots: Array<[number, number, number]> = [
      [285, 255, 13],
      [318, 228, 15],
      [348, 205, 12],
      [392, 182, 14],
      [435, 168, 12],
      [345, 310, 14],
      [388, 298, 13],
      [420, 292, 11],
      [252, 295, 12],
      [215, 342, 11],
      [312, 195, 10],
      [370, 240, 10],
    ];
    for (const [bx, by, br] of blossomSpots) {
      for (let p = 0; p < 5; p++) {
        const ang = (p / 5) * Math.PI * 2;
        ctx.fillStyle = p % 2 === 0 ? '#c93b44' : '#e87686';
        ctx.beginPath();
        ctx.arc(
          bx + Math.cos(ang) * br * 0.65,
          by + Math.sin(ang) * br * 0.65,
          br * 0.55,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      ctx.fillStyle = '#f2c95c';
      ctx.beginPath();
      ctx.arc(bx, by, br * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Pair of soaring white cranes near the sun
    const drawCrane = (cx: number, cy: number, s: number) => {
      ctx.strokeStyle = '#2b241d';
      ctx.lineWidth = 3 * s;
      ctx.beginPath();
      ctx.moveTo(cx - 22 * s, cy + 4 * s);
      ctx.quadraticCurveTo(cx - 10 * s, cy - 12 * s, cx, cy);
      ctx.quadraticCurveTo(cx + 12 * s, cy - 14 * s, cx + 24 * s, cy + 2 * s);
      ctx.stroke();
    };
    drawCrane(665, 148, 1.0);
    drawCrane(715, 178, 0.8);

    // 8. Vertical Poetic Calligraphy Inscription & Red Seal Stamp
    ctx.fillStyle = '#241a14';
    ctx.font = `700 34px ${THEME.titleFontFamily}`;
    ctx.textAlign = 'center';
    const chars = ['雅', '韵', '清', '风'];
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, 940, 95 + idx * 42);
    });

    // Vermilion artist seal
    ctx.fillStyle = '#b5281c';
    ctx.fillRect(926, 262, 28, 28);
    ctx.strokeStyle = '#efe3c6';
    ctx.lineWidth = 2;
    ctx.strokeRect(930, 266, 20, 20);

    // Crisp inner gold-ink frame line
    ctx.strokeStyle = '#8a6932';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, w - 28, h - 28);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Classical Red-Lacquer & Gold Calligraphy Couplet Plaque (楹联) flanking the wall painting. */
function createCoupletTexture(chars: string[]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 640;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#4f120d');
    grad.addColorStop(0.5, '#661811');
    grad.addColorStop(1, '#440e0a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = '#d4a348';
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = '#f5d47d';
    ctx.font = `900 62px ${THEME.titleFontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const startY = 86;
    const stepY = (h - 172) / Math.max(1, chars.length - 1);
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, w * 0.5, startY + idx * stepY);
    });
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Procedural ink-bamboo silk screen texture for the solid Moon-Frame Relief on the right wall. */
function createMoonReliefTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, 24, w * 0.5, h * 0.5, w * 0.52);
    bgGrad.addColorStop(0, '#f5ebd2');
    bgGrad.addColorStop(0.65, '#e8d7b2');
    bgGrad.addColorStop(1, '#d3bc8d');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle warm sun halo
    const sun = ctx.createRadialGradient(w * 0.68, h * 0.3, 8, w * 0.68, h * 0.3, 64);
    sun.addColorStop(0, 'rgba(208, 72, 48, 0.72)');
    sun.addColorStop(0.55, 'rgba(208, 72, 48, 0.42)');
    sun.addColorStop(1, 'rgba(208, 72, 48, 0)');
    ctx.fillStyle = sun;
    ctx.beginPath();
    ctx.arc(w * 0.68, h * 0.3, 64, 0, Math.PI * 2);
    ctx.fill();

    // Ink-wash bamboo stalks & leaves
    ctx.strokeStyle = '#2c3d2c';
    ctx.lineCap = 'round';
    const stalks = [
      {x0: 168, y0: 490, x1: 210, y1: 70, w: 10},
      {x0: 215, y0: 495, x1: 278, y1: 105, w: 8},
      {x0: 132, y0: 495, x1: 148, y1: 155, w: 7},
    ];
    for (const s of stalks) {
      ctx.lineWidth = s.w;
      ctx.beginPath();
      ctx.moveTo(s.x0, s.y0);
      ctx.quadraticCurveTo((s.x0 + s.x1) * 0.5 + 14, (s.y0 + s.y1) * 0.5, s.x1, s.y1);
      ctx.stroke();
    }

    ctx.fillStyle = '#253827';
    const leafSpots: Array<[number, number, number]> = [
      [205, 130, -0.4],
      [228, 165, 0.45],
      [182, 205, -0.6],
      [268, 170, 0.35],
      [290, 225, 0.6],
      [148, 220, -0.5],
      [162, 275, -0.35],
      [242, 275, 0.5],
    ];
    for (const [lx, ly, ang] of leafSpots) {
      for (let k = -1; k <= 1; k++) {
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(ang + k * 0.34);
        ctx.beginPath();
        ctx.ellipse(24, 0, 26, 6.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // Crimson seal stamp
    ctx.fillStyle = '#b5281c';
    ctx.fillRect(360, 345, 24, 24);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Solid Circular Carved Rosewood Moon-Frame Screen mounted flush against the right wing wall. */
function MoonLatticeRelief({
  position,
  woodTex,
}: {
  position: [number, number, number];
  woodTex: THREE.CanvasTexture;
}) {
  const artTex = useMemo(() => createMoonReliefTexture(), []);

  useEffect(() => {
    return () => {
      artTex.dispose();
    };
  }, [artTex]);

  return (
    <group position={position}>
      {/* Solid Circular Rosewood Backing Disc */}
      <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.08, 1.12, 0.07, 36]} />
        <meshStandardMaterial map={woodTex} color="#48160f" roughness={0.4} metalness={0.08} />
      </mesh>
      {/* Inner Silk Ink-Bamboo Medallion Facing +Z */}
      <mesh position={[0, 0, 0.038]}>
        <circleGeometry args={[0.94, 36]} />
        <meshStandardMaterial map={artTex} roughness={0.62} />
      </mesh>
      {/* Outer Carved Rosewood Ring & Gilded Brass Inner Rim */}
      <mesh position={[0, 0, 0.045]} castShadow>
        <torusGeometry args={[1.0, 0.075, 12, 40]} />
        <meshStandardMaterial map={woodTex} color="#521910" roughness={0.38} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0, 0.052]}>
        <torusGeometry args={[0.92, 0.022, 10, 36]} />
        <meshStandardMaterial color="#d9ae54" metalness={0.86} roughness={0.22} />
      </mesh>
      {/* Delicate Traditional Window-Lattice Fretwork Bars Across the Screen */}
      {[-0.46, 0, 0.46].map((offset, idx) => {
        const chordLen = Math.sqrt(Math.max(0.1, 0.9 * 0.9 - offset * offset)) * 2;
        return (
          <group key={idx}>
            <mesh position={[offset, 0, 0.048]} castShadow>
              <boxGeometry args={[0.028, chordLen, 0.024]} />
              <meshStandardMaterial color="#3c110b" roughness={0.44} />
            </mesh>
            <mesh position={[0, offset, 0.048]} castShadow>
              <boxGeometry args={[chordLen, 0.028, 0.024]} />
              <meshStandardMaterial color="#3c110b" roughness={0.44} />
            </mesh>
          </group>
        );
      })}
      {/* Carved Rosewood & Gold Side Medallion Brackets */}
      {[-1.34, 1.34].map((ox, idx) => (
        <group key={idx} position={[ox, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[0.24, 1.24, 0.055]} />
            <meshStandardMaterial map={woodTex} color="#48160f" roughness={0.42} />
          </mesh>
          <mesh position={[0, 0, 0.032]}>
            <boxGeometry args={[0.16, 1.12, 0.015]} />
            <meshStandardMaterial color="#c9963a" metalness={0.76} roughness={0.28} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Pair of vertical calligraphy couplet boards flanking the central wall painting. */
function WallCalligraphyCouplets({woodTex}: {woodTex: THREE.CanvasTexture}) {
  const rightTex = useMemo(
    () => createCoupletTexture(['清', '风', '拂', '槛', '花', '香', '满']),
    [],
  );
  const leftTex = useMemo(
    () => createCoupletTexture(['雅', '矢', '穿', '云', '鹤', '影', '长']),
    [],
  );

  useEffect(() => {
    return () => {
      rightTex.dispose();
      leftTex.dispose();
    };
  }, [rightTex, leftTex]);

  return (
    <group>
      {[
        {z: -3.02, tex: rightTex},
        {z: 1.42, tex: leftTex},
      ].map((item, idx) => (
        <group key={idx} position={[0.21, 2.28, item.z]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.06, 1.96, 0.44]} />
            <meshStandardMaterial
              map={woodTex}
              color="#3d110b"
              roughness={0.42}
              metalness={0.08}
            />
          </mesh>
          <mesh position={[0.032, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <planeGeometry args={[0.38, 1.86]} />
            <meshStandardMaterial map={item.tex} roughness={0.48} metalness={0.12} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Framed Classical Chinese Courtyard Wall Painting mounted prominently on the back wall. */
function CourtyardWallPainting({woodTex}: {woodTex: THREE.CanvasTexture}) {
  const artTex = useMemo(() => createCourtyardPaintingTexture(), []);

  useEffect(() => {
    return () => {
      artTex.dispose();
    };
  }, [artTex]);

  return (
    <group position={[0.21, 2.28, -0.8]}>
      {/* Outer Carved Rosewood Scroll Frame */}
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.08, 2.24, 3.68]} />
        <meshStandardMaterial
          map={woodTex}
          color="#48160f"
          roughness={0.38}
          metalness={0.08}
        />
      </mesh>
      {/* Celadon-Gold Silk Brocade Matting (绫绢装裱) */}
      <mesh position={[0.025, 0, 0]} receiveShadow>
        <boxGeometry args={[0.04, 2.04, 3.44]} />
        <meshStandardMaterial color="#cbb78b" roughness={0.78} />
      </mesh>
      {/* Inner Gilded Trim Molding */}
      <mesh position={[0.032, 0, 0]}>
        <boxGeometry args={[0.035, 1.82, 3.02]} />
        <meshStandardMaterial color="#b98a36" metalness={0.72} roughness={0.28} />
      </mesh>
      {/* Painted Silk Canvas Facing +X toward the Camera */}
      <mesh position={[0.052, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[2.94, 1.74]} />
        <meshStandardMaterial map={artTex} roughness={0.62} metalness={0.02} />
      </mesh>
      {/* Gilded Brass Corner Frame Plaques */}
      {[
        [1.04, -1.76],
        [1.04, 1.76],
        [-1.04, -1.76],
        [-1.04, 1.76],
      ].map(([py, pz], idx) => (
        <mesh key={idx} position={[0.045, py, pz]}>
          <boxGeometry args={[0.02, 0.14, 0.14]} />
          <meshStandardMaterial color="#dfb65c" metalness={0.86} roughness={0.22} />
        </mesh>
      ))}
    </group>
  );
}

/** Classical High-Walled Enclosed Jiangnan Courtyard & Cloister facing the side-view camera (-X). */
function CourtyardCloister({
  plasterTex,
  woodTex,
  isPaused,
}: {
  plasterTex: THREE.CanvasTexture;
  woodTex: THREE.CanvasTexture;
  isPaused: boolean;
}) {
  // Extended leftward (+Z) to z = +14.2 so left wall shadow stays well clear of the throwing area
  const pillarZs = [-8.2, -5.8, -3.4, 1.8, 4.2, 6.6, 9.0, 11.4, 13.4];

  return (
    <group position={[-5.45, 0, 0]}>
      {/* Stone Corridor Plinth (z: -9.8 .. +14.6, center = 2.4, len = 24.4) */}
      <mesh position={[0.1, 0.16, 2.4]} receiveShadow castShadow>
        <boxGeometry args={[1.45, 0.32, 24.4]} />
        <meshStandardMaterial color="#424845" roughness={0.84} metalness={0.08} />
      </mesh>

      {/* Solid High Lime-Plaster Courtyard Back Wall (Zero doors, zero windows, blocks outside view completely) */}
      <mesh position={[0, 4.6, 2.4]} castShadow receiveShadow>
        <boxGeometry args={[0.42, 9.2, 24.8]} />
        <meshStandardMaterial map={plasterTex} color="#cbbda7" roughness={0.92} />
      </mesh>

      {/* Dark Stone Base Wainscot Molding along Back Wall */}
      <mesh position={[0.12, 0.56, 2.4]} receiveShadow>
        <boxGeometry args={[0.24, 0.6, 24.6]} />
        <meshStandardMaterial color="#363c3a" roughness={0.84} metalness={0.08} />
      </mesh>

      {/* Horizontal Carved Rosewood Stringcourse Beam above Cloister Roof */}
      <mesh position={[0.18, 4.72, 2.4]} castShadow>
        <boxGeometry args={[0.16, 0.22, 24.6]} />
        <meshStandardMaterial map={woodTex} color="#4d1811" roughness={0.44} />
      </mesh>

      {/* Top Dark-Slate Wall Coping Ridge along Back Wall (y = 9.28) */}
      <mesh position={[0.08, 9.28, 2.4]} castShadow>
        <boxGeometry args={[0.78, 0.32, 25.0]} />
        <meshStandardMaterial color="#1b2024" roughness={0.7} metalness={0.12} />
      </mesh>

      {/* Centerpiece Classical Framed Landscape Painting Mounted on the Solid Wall */}
      <CourtyardWallPainting woodTex={woodTex} />
      <WallCalligraphyCouplets woodTex={woodTex} />

      {/* Three Gilded Brass Wall Pegs for Stowed Peach-Blossom Wreaths */}
      {[
        {y: 2.52 + 0.268, z: 3.68},
        {y: 2.82 + 0.268, z: 3.0},
        {y: 2.52 + 0.268, z: 2.32},
      ].map((peg, idx) => (
        <group key={`wreath_peg_${idx}`} position={[0.21, peg.y, peg.z]}>
          {/* Rosewood wall rosette */}
          <mesh position={[0.01, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.044, 0.052, 0.02, 12]} />
            <meshStandardMaterial map={woodTex} color="#48160f" roughness={0.4} />
          </mesh>
          {/* Brass horizontal peg */}
          <mesh position={[0.058, 0, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.011, 0.013, 0.095, 10]} />
            <meshStandardMaterial color="#dfb660" metalness={0.86} roughness={0.22} />
          </mesh>
          {/* Upturned brass finial tip */}
          <mesh position={[0.104, 0.014, 0]} castShadow>
            <sphereGeometry args={[0.017, 10, 10]} />
            <meshStandardMaterial color="#e8c36c" metalness={0.9} roughness={0.2} />
          </mesh>
        </group>
      ))}

      {/* Lacquered Oxblood-Rosewood Corridor Columns & Gold Bases */}
      {pillarZs.map((pz, idx) => (
        <group key={idx} position={[0.48, 0, pz]}>
          {/* Carved Stone Drum Base */}
          <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.15, 0.19, 0.16, 12]} />
            <meshStandardMaterial color="#4a504d" roughness={0.82} metalness={0.08} />
          </mesh>
          {/* Lacquered Rosewood Column */}
          <mesh position={[0, 2.1, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.105, 0.115, 3.3, 12]} />
            <meshStandardMaterial map={woodTex} color="#541710" roughness={0.36} metalness={0.08} />
          </mesh>
          {/* Decorative Upper Beam Bracket (雀替) */}
          <mesh position={[-0.22, 3.55, 0]} castShadow>
            <boxGeometry args={[0.48, 0.16, 0.12]} />
            <meshStandardMaterial color="#c9963a" metalness={0.68} roughness={0.3} />
          </mesh>
        </group>
      ))}

      {/* Continuous Sloped Dark-Slate Corridor Eaves Canopy */}
      <group position={[0.18, 3.92, 2.4]}>
        {/* Main Pitched Slate Eaves */}
        <mesh position={[0.2, 0.28, 0]} rotation={[0, 0, -0.34]} castShadow receiveShadow>
          <boxGeometry args={[2.25, 0.18, 24.4]} />
          <meshStandardMaterial color="#1b2024" roughness={0.68} metalness={0.14} />
        </mesh>
        {/* Decorative Eave Fascia Beam */}
        <mesh position={[1.18, -0.1, 0]} castShadow>
          <boxGeometry args={[0.14, 0.18, 24.4]} />
          <meshStandardMaterial map={woodTex} color="#44140d" roughness={0.42} metalness={0.08} />
        </mesh>
        {/* Upturned Corner Flying Eaves */}
        {[-12.15, 12.15].map((ez, idx) => (
          <mesh
            key={idx}
            position={[1.15, 0.02, ez]}
            rotation={[ez < 0 ? -0.25 : 0.25, 0, 0.22]}
            castShadow>
            <boxGeometry args={[0.62, 0.12, 0.55]} />
            <meshStandardMaterial color="#171c20" roughness={0.68} metalness={0.14} />
          </mesh>
        ))}
      </group>

      {/* Swaying Palace Lanterns Along the Eaves */}
      <HangingLantern position={[1.2, 3.74, -5.8]} phase={0.4} isPaused={isPaused} />
      <HangingLantern position={[1.2, 3.74, -2.3]} phase={1.8} isPaused={isPaused} />
      <HangingLantern position={[1.2, 3.74, 0.7]} phase={3.1} isPaused={isPaused} />
      <HangingLantern position={[1.2, 3.74, 4.2]} phase={4.6} isPaused={isPaused} />
      <HangingLantern position={[1.2, 3.74, 8.2]} phase={2.2} isPaused={isPaused} />
      <HangingLantern position={[1.2, 3.74, 11.8]} phase={5.4} isPaused={isPaused} />

      {/* Tall Right-Hand Courtyard Wing Wall at z = -9.6 (solid, no windows/doors, extends past camera X) */}
      <group position={[9.45, 0, -9.6]}>
        {/* Stone Corridor Plinth Returning Along the Right Wing Wall */}
        <mesh position={[-0.1, 0.16, 0.58]} receiveShadow castShadow>
          <boxGeometry args={[19.8, 0.32, 1.38]} />
          <meshStandardMaterial color="#424845" roughness={0.84} metalness={0.08} />
        </mesh>
        <mesh position={[0, 0.24, 0]} receiveShadow>
          <boxGeometry args={[20.2, 0.48, 0.56]} />
          <meshStandardMaterial color="#3f4542" roughness={0.84} />
        </mesh>
        <mesh position={[0, 0.56, 0.12]} receiveShadow>
          <boxGeometry args={[20.0, 0.6, 0.24]} />
          <meshStandardMaterial color="#363c3a" roughness={0.84} metalness={0.08} />
        </mesh>
        <mesh position={[0, 4.7, 0]} castShadow receiveShadow>
          <boxGeometry args={[20.2, 9.0, 0.44]} />
          <meshStandardMaterial map={plasterTex} color="#c6b9a5" roughness={0.92} />
        </mesh>
        <mesh position={[0, 4.72, 0.18]} castShadow>
          <boxGeometry args={[20.0, 0.22, 0.16]} />
          <meshStandardMaterial map={woodTex} color="#4d1811" roughness={0.44} />
        </mesh>
        <mesh position={[0, 9.28, 0]} castShadow>
          <boxGeometry args={[20.4, 0.34, 0.86]} />
          <meshStandardMaterial color="#1b2024" roughness={0.7} metalness={0.12} />
        </mesh>

        {/* Solid Carved Moon-Frame Screen Mounted on Right Wall (world x = +1.55) */}
        <MoonLatticeRelief position={[-2.45, 2.22, 0.25]} woodTex={woodTex} />

        {/* Returning Right-Wing Rosewood Columns & Gilded Brackets */}
        {[-6.8, -4.3, -0.6, 1.9, 4.6, 7.3].map((cx, idx) => (
          <group key={`rw_col_${idx}`} position={[cx, 0, 0.58]}>
            <mesh position={[0, 0.4, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.15, 0.19, 0.16, 12]} />
              <meshStandardMaterial color="#4a504d" roughness={0.82} metalness={0.08} />
            </mesh>
            <mesh position={[0, 2.1, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.105, 0.115, 3.3, 12]} />
              <meshStandardMaterial map={woodTex} color="#541710" roughness={0.36} metalness={0.08} />
            </mesh>
            <mesh position={[0, 3.55, -0.22]} castShadow>
              <boxGeometry args={[0.12, 0.16, 0.48]} />
              <meshStandardMaterial color="#c9963a" metalness={0.68} roughness={0.3} />
            </mesh>
          </group>
        ))}

        {/* Continuous Sloped Dark-Slate Right-Wing Eaves Canopy */}
        <group position={[-0.1, 3.92, 0.24]}>
          <mesh position={[0, 0.28, 0.2]} rotation={[0.34, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[19.8, 0.18, 2.25]} />
            <meshStandardMaterial color="#1b2024" roughness={0.68} metalness={0.14} />
          </mesh>
          <mesh position={[0, -0.1, 1.18]} castShadow>
            <boxGeometry args={[19.8, 0.18, 0.14]} />
            <meshStandardMaterial map={woodTex} color="#44140d" roughness={0.42} metalness={0.08} />
          </mesh>
        </group>

        {/* Swaying Palace Lanterns Along the Right-Wing Eaves */}
        <HangingLantern position={[-5.55, 3.74, 1.2]} phase={0.9} isPaused={isPaused} />
        <HangingLantern position={[-2.45, 3.74, 1.2]} phase={2.4} isPaused={isPaused} />
        <HangingLantern position={[0.65, 3.74, 1.2]} phase={3.8} isPaused={isPaused} />
        <HangingLantern position={[3.65, 3.74, 1.2]} phase={5.1} isPaused={isPaused} />
      </group>

      {/* Tall Left-Hand Courtyard Wing Wall extended further left to z = +14.2 (keeps shadow away from play area) */}
      <group position={[9.45, 0, 14.2]}>
        <mesh position={[0, 0.24, 0]} receiveShadow>
          <boxGeometry args={[20.2, 0.48, 0.56]} />
          <meshStandardMaterial color="#3f4542" roughness={0.84} />
        </mesh>
        <mesh position={[0, 4.7, 0]} castShadow receiveShadow>
          <boxGeometry args={[20.2, 9.0, 0.44]} />
          <meshStandardMaterial map={plasterTex} color="#c6b9a5" roughness={0.92} />
        </mesh>
        <mesh position={[0, 9.28, 0]} castShadow>
          <boxGeometry args={[20.4, 0.34, 0.86]} />
          <meshStandardMaterial color="#1b2024" roughness={0.7} metalness={0.12} />
        </mesh>
      </group>
    </group>
  );
}

/** Tranquil Jade Lotus Pond with flowing water ripples, floating lily pads, blossoms & golden koi. */
function LotusPond({isPaused}: {isPaused: boolean}) {
  const koiRefs = useRef<Array<THREE.Group | null>>([]);
  const padRefs = useRef<Array<THREE.Group | null>>([]);
  const rippleMeshRefs = useRef<Array<THREE.Mesh | null>>([]);
  const rippleMatRefs = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const waterGeoRef = useRef<THREE.PlaneGeometry>(null);

  const waterNormalTex = useMemo(() => createWaterNormalTexture(), []);
  const waterFlowTex = useMemo(() => createWaterFlowTexture(), []);
  const waterNormalScale = useMemo(() => new THREE.Vector2(0.72, 0.72), []);

  useEffect(() => {
    return () => {
      waterNormalTex.dispose();
      waterFlowTex.dispose();
    };
  }, [waterNormalTex, waterFlowTex]);

  const lilyPads = useMemo(() => {
    const rng = createSeededRandom(4421);
    const pads: Array<{
      pos: [number, number, number];
      r: number;
      rotY: number;
      hasFlower: boolean;
      flowerTint: string;
    }> = [];
    for (let i = 0; i < 22; i++) {
      const x = -1.7 - rng() * 2.55;
      const z = -7.6 + i * 0.96 + (rng() - 0.5) * 0.35;
      pads.push({
        pos: [x, 0.025, z],
        r: 0.22 + rng() * 0.14,
        rotY: rng() * Math.PI * 2,
        hasFlower: i % 3 === 0,
        flowerTint: i % 2 === 0 ? '#f8a5bd' : '#fff3f6',
      });
    }
    return pads;
  }, []);

  const rippleSpecs = useMemo(
    () => [
      {cx: -2.5, cz: -4.2, phase: 0.0, period: 3.0, koiIdx: 0},
      {cx: -3.2, cz: -0.6, phase: 0.8, period: 2.8, koiIdx: 1},
      {cx: -2.6, cz: 3.1, phase: 1.5, period: 3.2, koiIdx: 2},
      {cx: -3.3, cz: 7.4, phase: 2.1, period: 2.9, koiIdx: 3},
      {cx: -2.2, cz: -1.8, phase: 0.4, period: 3.6, koiIdx: -1},
      {cx: -3.6, cz: 1.5, phase: 1.7, period: 3.8, koiIdx: -1},
      {cx: -2.4, cz: 5.2, phase: 2.5, period: 3.5, koiIdx: -1},
      {cx: -3.5, cz: 9.2, phase: 1.1, period: 3.7, koiIdx: -1},
    ],
    [],
  );

  useFrame(({clock}, delta) => {
    if (isPaused) return;
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();

    // 1. Scroll tileable normal map & flow caustic texture for continuous water current
    waterNormalTex.offset.y -= dt * 0.068;
    waterNormalTex.offset.x += Math.sin(t * 0.45) * dt * 0.018;
    waterFlowTex.offset.y -= dt * 0.042;
    waterFlowTex.offset.x -= Math.cos(t * 0.38) * dt * 0.012;

    // 2. Gentle surface wave undulation on subdivided water mesh
    const wGeo = waterGeoRef.current;
    if (wGeo) {
      const posAttr = wGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        const lx = posAttr.getX(i);
        const ly = posAttr.getY(i);
        const wave =
          Math.sin(ly * 1.45 - t * 2.1 + lx * 1.8) * 0.0055 +
          Math.cos(ly * 2.6 + t * 1.6 - lx * 2.2) * 0.0035;
        posAttr.setZ(i, wave);
      }
      posAttr.needsUpdate = true;
    }

    // 3. Subtle floating bob on lily pads
    for (let i = 0; i < padRefs.current.length; i++) {
      const g = padRefs.current[i];
      if (!g) continue;
      const base = lilyPads[i].pos;
      g.position.y = base[1] + Math.sin(t * 1.55 + i * 0.9) * 0.0045;
      g.rotation.z = Math.sin(t * 1.2 + i * 1.3) * 0.025;
    }

    // 4. Animate koi swimming paths & expanding concentric water ripple rings
    koiRefs.current.forEach((g, idx) => {
      if (!g) return;
      const speed = 0.45 + idx * 0.12;
      const centerZ = -3.0 + idx * 3.8;
      const z = centerZ + Math.sin(t * speed + idx * 1.7) * 1.8;
      const x = -2.9 + Math.cos(t * speed * 0.8 + idx) * 0.75;
      const dz = Math.cos(t * speed + idx * 1.7) * 1.8 * speed;
      const dx = -Math.sin(t * speed * 0.8 + idx) * 0.75 * speed * 0.8;
      g.position.set(x, -0.022, z);
      g.rotation.y = Math.atan2(dx, dz);
    });

    for (let i = 0; i < rippleSpecs.length; i++) {
      const mesh = rippleMeshRefs.current[i];
      const mat = rippleMatRefs.current[i];
      if (!mesh || !mat) continue;
      const spec = rippleSpecs[i];
      const u = ((t + spec.phase) % spec.period) / spec.period;
      if (spec.koiIdx >= 0 && koiRefs.current[spec.koiIdx]) {
        const koi = koiRefs.current[spec.koiIdx]!;
        if (u < 0.06) {
          mesh.position.x = koi.position.x;
          mesh.position.z = koi.position.z;
        }
      }
      const s = 0.45 + u * 2.55;
      mesh.scale.set(s, s, 1);
      mat.opacity = Math.sin(u * Math.PI) * 0.3;
    }
  });

  return (
    <group>
      {/* Pond Basin Bed (z: -8.5 .. +13.7, center = 2.6, len = 22.2) */}
      <mesh position={[-3.0, -0.14, 2.6]} receiveShadow>
        <boxGeometry args={[3.4, 0.06, 22.2]} />
        <meshStandardMaterial color="#0b1d1b" roughness={0.95} />
      </mesh>
      {/* Shimmering Flowing & Rippling Jade-Teal Water Surface */}
      <mesh position={[-3.0, 0.006, 2.6]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry ref={waterGeoRef} args={[3.35, 22.1, 14, 60]} />
        <meshPhysicalMaterial
          color="#246e66"
          map={waterFlowTex}
          normalMap={waterNormalTex}
          normalScale={waterNormalScale}
          roughness={0.07}
          metalness={0.18}
          clearcoat={1.0}
          clearcoatRoughness={0.06}
          transparent
          opacity={0.82}
        />
      </mesh>
      {/* Concentric Expanding Water Ripples across the Pond Surface */}
      {rippleSpecs.map((spec, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            rippleMeshRefs.current[idx] = el;
          }}
          position={[spec.cx, 0.013, spec.cz]}
          rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.085, 0.104, 24]} />
          <meshBasicMaterial
            ref={(el) => {
              rippleMatRefs.current[idx] = el;
            }}
            color="#a7f3e4"
            transparent
            opacity={0.22}
            depthWrite={false}
          />
        </mesh>
      ))}
      {/* Carved Dark Bluestone Pond Curbs */}
      <mesh position={[-1.25, 0.06, 2.6]} castShadow receiveShadow>
        <boxGeometry args={[0.24, 0.18, 22.4]} />
        <meshStandardMaterial color="#585f5b" roughness={0.78} metalness={0.08} />
      </mesh>
      <mesh position={[-4.68, 0.06, 2.6]} castShadow receiveShadow>
        <boxGeometry args={[0.24, 0.18, 22.4]} />
        <meshStandardMaterial color="#585f5b" roughness={0.78} metalness={0.08} />
      </mesh>
      {/* Floating Lily Pads & Lotus Flowers */}
      {lilyPads.map((pad, idx) => (
        <group
          key={idx}
          ref={(el) => {
            padRefs.current[idx] = el;
          }}
          position={pad.pos}
          rotation={[0, pad.rotY, 0]}>
          <mesh receiveShadow>
            <cylinderGeometry args={[pad.r, pad.r, 0.012, 14, 1, false, 0, Math.PI * 1.82]} />
            <meshStandardMaterial color="#214f25" roughness={0.48} />
          </mesh>
          {pad.hasFlower && (
            <group position={[0, 0.04, 0]}>
              <mesh castShadow>
                <coneGeometry args={[0.085, 0.11, 7]} />
                <meshStandardMaterial
                  color={pad.flowerTint === '#f8a5bd' ? '#e66388' : '#f2dde2'}
                  roughness={0.48}
                />
              </mesh>
              <mesh position={[0, 0.03, 0]}>
                <sphereGeometry args={[0.032, 8, 8]} />
                <meshStandardMaterial color="#f5b82e" roughness={0.35} />
              </mesh>
            </group>
          )}
        </group>
      ))}
      {/* Golden Koi Fish Swimming Beneath Surface */}
      {[0, 1, 2, 3].map((idx) => (
        <group
          key={idx}
          ref={(el) => {
            koiRefs.current[idx] = el;
          }}
          position={[-2.9, -0.022, -3 + idx * 3.8]}>
          <mesh scale={[0.7, 0.5, 1.9]}>
            <sphereGeometry args={[0.065, 8, 8]} />
            <meshStandardMaterial
              color={idx % 2 === 1 ? '#f8f5ec' : '#e85826'}
              roughness={0.35}
            />
          </mesh>
          <mesh position={[0, 0, -0.13]} rotation={[Math.PI / 2, 0, 0]}>
            <coneGeometry args={[0.055, 0.09, 4]} />
            <meshStandardMaterial color="#f48438" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Ornate Carved Rosewood & Gilded Brass Quiver Stand (雕花红木箭箙架) next to the throwing mat. */
function ArrowQuiverStand({
  arrowsLeft,
  woodTex,
}: {
  arrowsLeft: number;
  woodTex: THREE.CanvasTexture;
}) {
  const visibleArrows = Math.max(0, Math.min(10, arrowsLeft));

  const barrelGeo = useMemo(() => {
    // Waisted hollow classical vessel profile (y: 0.09 .. 0.71)
    const pts = [
      new THREE.Vector2(0.0, 0.09),
      new THREE.Vector2(0.165, 0.09),
      new THREE.Vector2(0.175, 0.12),
      new THREE.Vector2(0.148, 0.17),
      new THREE.Vector2(0.155, 0.34),
      new THREE.Vector2(0.168, 0.52),
      new THREE.Vector2(0.158, 0.62),
      new THREE.Vector2(0.186, 0.69),
      new THREE.Vector2(0.174, 0.71),
      new THREE.Vector2(0.145, 0.68),
      new THREE.Vector2(0.132, 0.16),
      new THREE.Vector2(0.0, 0.16),
    ];
    return new THREE.LatheGeometry(pts, 16);
  }, []);

  useEffect(() => {
    return () => {
      barrelGeo.dispose();
    };
  }, [barrelGeo]);

  return (
    <group position={[-0.76, 0, 4.35]}>
      {/* Carved Octagonal Rosewood Foot Base */}
      <mesh position={[0, 0.032, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.25, 0.28, 0.064, 8]} />
        <meshStandardMaterial
          map={woodTex}
          color="#38100a"
          roughness={0.44}
          metalness={0.06}
        />
      </mesh>
      <mesh position={[0, 0.078, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.205, 0.235, 0.036, 8]} />
        <meshStandardMaterial color="#b98a38" metalness={0.78} roughness={0.28} />
      </mesh>

      {/* Sculpted Hollow Rosewood Quiver Barrel */}
      <mesh geometry={barrelGeo} castShadow receiveShadow>
        <meshPhysicalMaterial
          map={woodTex}
          color="#571a11"
          roughness={0.34}
          metalness={0.06}
          clearcoat={0.55}
          clearcoatRoughness={0.22}
        />
      </mesh>

      {/* Dark Hollow Interior Shadow Well */}
      <mesh position={[0, 0.42, 0]}>
        <cylinderGeometry args={[0.136, 0.128, 0.48, 16]} />
        <meshStandardMaterial color="#120806" roughness={0.96} />
      </mesh>

      {/* 4 Carved Frame Ribs & Brass Brackets */}
      {[0, Math.PI / 2, Math.PI, (Math.PI * 3) / 2].map((ang, idx) => (
        <group key={idx} rotation={[0, ang, 0]}>
          <mesh position={[0.175, 0.38, 0]} castShadow>
            <boxGeometry args={[0.024, 0.56, 0.032]} />
            <meshStandardMaterial color="#3c120c" roughness={0.42} />
          </mesh>
          <mesh position={[0.184, 0.24, 0]}>
            <boxGeometry args={[0.018, 0.048, 0.042]} />
            <meshStandardMaterial color="#dfb660" metalness={0.86} roughness={0.22} />
          </mesh>
          <mesh position={[0.184, 0.58, 0]}>
            <boxGeometry args={[0.018, 0.048, 0.042]} />
            <meshStandardMaterial color="#dfb660" metalness={0.86} roughness={0.22} />
          </mesh>
        </group>
      ))}

      {/* Gilded Hoop Bands & Lip Rim */}
      <mesh position={[0, 0.24, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.156, 0.012, 10, 24]} />
        <meshStandardMaterial color={THEME.bronzeGold} metalness={0.86} roughness={0.22} />
      </mesh>
      <mesh position={[0, 0.58, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.165, 0.013, 10, 24]} />
        <meshStandardMaterial color={THEME.bronzeGold} metalness={0.86} roughness={0.22} />
      </mesh>
      <mesh position={[0, 0.7, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.178, 0.016, 12, 28]} />
        <meshStandardMaterial color="#e5bd64" metalness={0.88} roughness={0.2} />
      </mesh>

      {/* Camera-Facing Brass Medallion Ring & Crimson Silk Tassel Pendant */}
      <group position={[0.182, 0.43, 0]}>
        <mesh rotation={[0, Math.PI / 2, 0]}>
          <cylinderGeometry args={[0.042, 0.042, 0.018, 12]} />
          <meshStandardMaterial color="#dfb660" metalness={0.88} roughness={0.22} />
        </mesh>
        <mesh position={[0.014, -0.025, 0]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.028, 0.006, 8, 16]} />
          <meshStandardMaterial color="#f0ca72" metalness={0.9} roughness={0.18} />
        </mesh>
        <mesh position={[0.016, -0.065, 0]}>
          <octahedronGeometry args={[0.016, 0]} />
          <meshStandardMaterial color="#38b288" roughness={0.22} metalness={0.15} />
        </mesh>
        <mesh position={[0.016, -0.145, 0]}>
          <coneGeometry args={[0.022, 0.14, 8]} />
          <meshStandardMaterial color="#b8241a" roughness={0.62} />
        </mesh>
      </group>

      {/* Spare Detailed Arrows Resting Inside the Hollow Quiver */}
      {Array.from({length: visibleArrows}, (_, idx) => {
        const ringIdx = idx < 2 ? 0 : 1;
        const ang =
          ringIdx === 0
            ? idx * Math.PI + 0.35
            : ((idx - 2) / Math.max(1, visibleArrows - 2)) * Math.PI * 2 + 0.2;
        const r = ringIdx === 0 ? 0.024 : 0.072;
        const tilt = ringIdx === 0 ? 0.04 : 0.11;
        return (
          <group
            key={idx}
            position={[Math.cos(ang) * r, 0.56 + (idx % 2) * 0.02, Math.sin(ang) * r]}
            rotation={[Math.sin(ang) * tilt, ang, -Math.cos(ang) * tilt]}>
            <group rotation={[-Math.PI / 2, 0, 0]}>
              <ArrowVisual />
            </group>
          </group>
        );
      })}
    </group>
  );
}

/** Drifting courtyard blossom petals responding to current breeze. */
function DriftingPetals({
  windRef,
  isPaused,
}: {
  windRef: React.MutableRefObject<number>;
  isPaused: boolean;
}) {
  const COUNT = 72;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const petalGeo = useMemo(() => createBlossomPetalGeometry(1.05), []);

  useEffect(() => {
    return () => {
      petalGeo.dispose();
    };
  }, [petalGeo]);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const col = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      col.set(DRIFT_PETAL_PALETTE[i % DRIFT_PETAL_PALETTE.length]);
      mesh.setColorAt(i, col);
    }
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }, []);

  const petals = useMemo(() => {
    const rng = createSeededRandom(88421);
    return Array.from({length: COUNT}, () => ({
      x: -5 + rng() * 8,
      y: 0.4 + rng() * 5.2,
      z: -8.5 + rng() * 20,
      speedY: 0.24 + rng() * 0.34,
      phase: rng() * Math.PI * 2,
      spin: (rng() - 0.5) * 2.4,
      scale: 0.72 + rng() * 0.68,
    }));
  }, []);

  useFrame(({clock}, delta) => {
    if (isPaused || !meshRef.current) return;
    const dt = Math.min(delta, 0.05);
    const t = clock.getElapsedTime();
    const wind = windRef.current;

    for (let i = 0; i < COUNT; i++) {
      const p = petals[i];
      p.y -= p.speedY * dt;
      p.z += (wind * 0.9 + Math.sin(t * 1.45 + p.phase) * 0.28) * dt;
      p.x += Math.cos(t * 1.05 + p.phase) * 0.16 * dt;

      if (p.y < 0.06) {
        p.y = 5.4;
        p.z = ((i * 2.37) % 20) - 8.5;
      }
      if (p.x < -4.7) p.x = 2.8;
      if (p.x > 3.2) p.x = -4.5;
      if (p.z > 13.0) p.z = -9.0;
      if (p.z < -9.0) p.z = 13.0;

      tempVec3.set(p.x, p.y, p.z);
      tempEuler.set(
        Math.sin(t * 1.6 + p.phase) * 0.65,
        p.phase + t * p.spin * 0.7,
        Math.cos(t * 1.3 + p.phase) * 0.55,
      );
      tempQuat.setFromEuler(tempEuler);
      petalScale.set(p.scale, p.scale, p.scale);
      tempMatrix.compose(tempVec3, tempQuat, petalScale);
      meshRef.current.setMatrixAt(i, tempMatrix);
    }
    meshRef.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      geometry={petalGeo}
      frustumCulled={false}
      args={[undefined, undefined, COUNT]}>
      <meshStandardMaterial
        roughness={0.48}
        metalness={0.04}
        side={THREE.DoubleSide}
      />
    </instancedMesh>
  );
}

/** Carved Rosewood Cloister Bench (美人靠/长凳) along the covered walkway. */
function CloisterBench({
  position,
  woodTex,
  rotationY = 0,
}: {
  position: [number, number, number];
  woodTex: THREE.CanvasTexture;
  rotationY?: number;
}) {
  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      {/* Seat Plank */}
      <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.46, 0.055, 1.68]} />
        <meshStandardMaterial map={woodTex} color="#571911" roughness={0.38} />
      </mesh>
      {/* Seat Apron Trim */}
      <mesh position={[0.21, 0.39, 0]} castShadow>
        <boxGeometry args={[0.03, 0.06, 1.56]} />
        <meshStandardMaterial color="#b88836" metalness={0.72} roughness={0.3} />
      </mesh>
      {/* 4 Legs & Stretchers */}
      {[-0.72, 0.72].map((lz, zi) =>
        [-0.17, 0.17].map((lx, xi) => (
          <mesh key={`${zi}_${xi}`} position={[lx, 0.22, lz]} castShadow>
            <boxGeometry args={[0.06, 0.42, 0.06]} />
            <meshStandardMaterial map={woodTex} color="#42120b" roughness={0.44} />
          </mesh>
        )),
      )}
      {[-0.72, 0.72].map((lz, idx) => (
        <mesh key={idx} position={[0, 0.14, lz]} castShadow>
          <boxGeometry args={[0.36, 0.04, 0.045]} />
          <meshStandardMaterial color="#42120b" roughness={0.45} />
        </mesh>
      ))}
      {/* Backrest Rail & Vertical Spindles */}
      <mesh position={[-0.2, 0.78, 0]} castShadow>
        <boxGeometry args={[0.05, 0.07, 1.72]} />
        <meshStandardMaterial map={woodTex} color="#571911" roughness={0.38} />
      </mesh>
      {[-0.72, -0.36, 0, 0.36, 0.72].map((sz, idx) => (
        <mesh key={idx} position={[-0.2, 0.61, sz]} castShadow>
          <boxGeometry args={[0.035, 0.32, 0.045]} />
          <meshStandardMaterial color="#4a150e" roughness={0.42} />
        </mesh>
      ))}
      {/* Silk Cushion Pad */}
      <mesh position={[0.02, 0.485, 0]} castShadow>
        <boxGeometry args={[0.36, 0.038, 1.28]} />
        <meshStandardMaterial color="#9e2a22" roughness={0.76} />
      </mesh>
    </group>
  );
}

/** Arched Carved Bluestone Garden Bridge spanning across the Jade Lotus Pond. */
function ArchedStoneBridge({position}: {position: [number, number, number]}) {
  const plankCount = 9;
  const halfSpan = 1.68;

  return (
    <group position={position}>
      {/* Curved Bridge Deck Planks */}
      {Array.from({length: plankCount}, (_, idx) => {
        const u = idx / (plankCount - 1) - 0.5;
        const bx = u * halfSpan * 2;
        const archY = Math.cos(u * Math.PI) * 0.44 + 0.12;
        const slope = -Math.sin(u * Math.PI) * 0.38;
        return (
          <mesh
            key={idx}
            position={[bx, archY, 0]}
            rotation={[0, 0, slope]}
            castShadow
            receiveShadow>
            <boxGeometry args={[0.45, 0.14, 1.28]} />
            <meshStandardMaterial color="#585f5b" roughness={0.82} metalness={0.06} />
          </mesh>
        );
      })}

      {/* Side Arch Beam Curbs & Carved Balustrade Posts */}
      {[-0.6, 0.6].map((rz, sideIdx) => (
        <group key={sideIdx}>
          {[-1.35, -0.68, 0, 0.68, 1.35].map((px, pIdx) => {
            const u = px / (halfSpan * 2);
            const postBaseY = Math.cos(u * Math.PI) * 0.44 + 0.14;
            return (
              <group key={pIdx} position={[px, postBaseY, rz]}>
                <mesh position={[0, 0.24, 0]} castShadow>
                  <boxGeometry args={[0.1, 0.48, 0.1]} />
                  <meshStandardMaterial color="#484e4b" roughness={0.82} />
                </mesh>
                <mesh position={[0, 0.53, 0]} castShadow>
                  <sphereGeometry args={[0.062, 10, 10]} />
                  <meshStandardMaterial color="#676f6b" roughness={0.72} />
                </mesh>
              </group>
            );
          })}
          {/* Curved Stone Handrail Segments */}
          {[-1.01, -0.34, 0.34, 1.01].map((rx, rIdx) => {
            const u = rx / (halfSpan * 2);
            const railY = Math.cos(u * Math.PI) * 0.44 + 0.54;
            const slope = -Math.sin(u * Math.PI) * 0.38;
            return (
              <mesh
                key={rIdx}
                position={[rx, railY, rz]}
                rotation={[0, 0, slope]}
                castShadow>
                <boxGeometry args={[0.72, 0.065, 0.075]} />
                <meshStandardMaterial color="#4c5350" roughness={0.8} />
              </mesh>
            );
          })}
        </group>
      ))}
    </group>
  );
}

/** Antique Bronze Tripod Incense Burner (三足铜香炉) with gentle rising smoke wisps. */
function BronzeIncenseBurner({
  position,
  isPaused,
}: {
  position: [number, number, number];
  isPaused: boolean;
}) {
  const wispsRef = useRef<Array<THREE.Mesh | null>>([]);
  const wispStates = useMemo(
    () =>
      Array.from({length: 6}, (_, idx) => ({
        phase: idx * 1.05,
        speed: 0.45 + (idx % 3) * 0.12,
      })),
    [],
  );

  useFrame(({clock}) => {
    if (isPaused) return;
    const t = clock.getElapsedTime();
    wispsRef.current.forEach((m, idx) => {
      if (!m) return;
      const st = wispStates[idx];
      const life = ((t * st.speed + st.phase) % 2.4) / 2.4;
      m.position.set(
        Math.sin(life * 5.2 + st.phase) * 0.06,
        1.04 + life * 0.92,
        Math.cos(life * 4.4 + st.phase) * 0.06,
      );
      const s = 0.7 + life * 1.6;
      m.scale.set(s, s, s);
      const mat = m.material;
      if (mat instanceof THREE.MeshStandardMaterial) {
        mat.opacity = Math.sin(life * Math.PI) * 0.32;
      }
    });
  });

  return (
    <group position={position}>
      {/* Carved Stone Drum Pedestal */}
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.32, 0.36, 0.12, 12]} />
        <meshStandardMaterial color="#3c423f" roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.23, 0.27, 0.48, 12]} />
        <meshStandardMaterial color="#4c534f" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.63, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.3, 0.26, 0.08, 12]} />
        <meshStandardMaterial color="#3c423f" roughness={0.82} />
      </mesh>

      {/* Three Bronze Tripod Legs */}
      {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((ang, idx) => (
        <mesh
          key={idx}
          position={[Math.cos(ang) * 0.14, 0.74, Math.sin(ang) * 0.14]}
          castShadow>
          <cylinderGeometry args={[0.028, 0.02, 0.16, 8]} />
          <meshStandardMaterial color="#8f6b2e" metalness={0.82} roughness={0.32} />
        </mesh>
      ))}

      {/* Bronze Censer Belly & Rim */}
      <mesh position={[0, 0.87, 0]} castShadow>
        <sphereGeometry args={[0.18, 16, 12]} />
        <meshStandardMaterial color="#7d5d28" metalness={0.84} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.99, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.155, 0.024, 10, 22]} />
        <meshStandardMaterial color="#c9973e" metalness={0.88} roughness={0.24} />
      </mesh>
      {/* Twin Side Loop Handles */}
      {[-0.19, 0.19].map((hz, idx) => (
        <mesh key={idx} position={[0, 0.94, hz]} rotation={[0, Math.PI / 2, 0]}>
          <torusGeometry args={[0.055, 0.015, 8, 16]} />
          <meshStandardMaterial color="#b98934" metalness={0.85} roughness={0.28} />
        </mesh>
      ))}
      {/* Glowing Ember Ash & Incense Sticks */}
      <mesh position={[0, 0.98, 0]}>
        <cylinderGeometry args={[0.13, 0.13, 0.02, 14]} />
        <meshStandardMaterial color="#59504a" roughness={0.95} />
      </mesh>
      {[-0.02, 0, 0.02].map((oz, idx) => (
        <mesh key={idx} position={[0, 1.07, oz]} rotation={[oz * 1.5, 0, (idx - 1) * 0.08]}>
          <cylinderGeometry args={[0.004, 0.004, 0.18, 6]} />
          <meshStandardMaterial color="#a63022" emissive="#ff5c26" emissiveIntensity={0.35} />
        </mesh>
      ))}

      {/* Gently Rising Incense Smoke Wisps */}
      {wispStates.map((_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            wispsRef.current[idx] = el;
          }}
          position={[0, 1.1, 0]}>
          <sphereGeometry args={[0.05, 8, 8]} />
          <meshStandardMaterial
            color="#f2efe9"
            transparent
            opacity={0.2}
            roughness={1}
            depthWrite={false}
          />
        </mesh>
      ))}
    </group>
  );
}

/** Glazed Blue-and-White Porcelain Planter with Flowering Shrubs / Lotus Leaves. */
function CeramicPlanter({
  position,
  variant = 'chrysanthemum',
  scale = 1,
}: {
  position: [number, number, number];
  variant?: 'chrysanthemum' | 'lotus_vat';
  scale?: number;
}) {
  return (
    <group position={position} scale={scale}>
      {/* Wooden Ring Stand */}
      <mesh position={[0, 0.035, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.24, 0.27, 0.07, 12]} />
        <meshStandardMaterial color="#42140d" roughness={0.48} />
      </mesh>
      {/* Porcelain Pot Body */}
      <mesh position={[0, 0.25, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.28, 0.21, 0.38, 16]} />
        <meshPhysicalMaterial
          color={variant === 'lotus_vat' ? '#e6eef7' : '#d9e7f5'}
          roughness={0.2}
          clearcoat={0.85}
        />
      </mesh>
      {/* Blue Cobalt Rim Bands */}
      <mesh position={[0, 0.43, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.28, 0.022, 10, 24]} />
        <meshStandardMaterial color="#24539c" roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.26, 0]}>
        <cylinderGeometry args={[0.265, 0.255, 0.06, 16]} />
        <meshStandardMaterial color="#2a5fb0" roughness={0.28} />
      </mesh>

      {variant === 'lotus_vat' ? (
        <group>
          <mesh position={[0, 0.41, 0]}>
            <cylinderGeometry args={[0.25, 0.25, 0.02, 16]} />
            <meshStandardMaterial color="#184742" roughness={0.1} metalness={0.15} />
          </mesh>
          {/* Standing Lotus Leaves & Blooms */}
          {[
            [0.06, 0.58, 0.05, 0.14],
            [-0.1, 0.64, -0.06, 0.16],
            [0.08, 0.54, -0.1, 0.12],
          ].map(([lx, ly, lz, lr], idx) => (
            <group key={idx}>
              <mesh position={[lx * 0.7, (ly + 0.4) * 0.5, lz * 0.7]}>
                <cylinderGeometry args={[0.008, 0.01, ly - 0.38, 6]} />
                <meshStandardMaterial color="#2d632c" roughness={0.5} />
              </mesh>
              <mesh position={[lx, ly, lz]} rotation={[0.2 * (idx - 1), idx, 0.15]} castShadow>
                <cylinderGeometry args={[lr, lr * 0.9, 0.015, 12]} />
                <meshStandardMaterial color="#2b6b30" roughness={0.46} />
              </mesh>
            </group>
          ))}
          <mesh position={[-0.02, 0.72, 0.03]} castShadow>
            <coneGeometry args={[0.075, 0.11, 7]} />
            <meshStandardMaterial color="#f07898" roughness={0.42} />
          </mesh>
        </group>
      ) : (
        <group>
          {/* Lush Foliage Mound */}
          <mesh position={[0, 0.5, 0]} castShadow>
            <dodecahedronGeometry args={[0.24, 1]} />
            <meshStandardMaterial color="#2a5724" roughness={0.78} flatShading />
          </mesh>
          {/* Golden & Crimson Chrysanthemum Blossoms */}
          {[
            [0.08, 0.68, 0.08, '#f5b82e'],
            [-0.1, 0.64, 0.06, '#e04f3d'],
            [0.04, 0.72, -0.08, '#f7cb4d'],
            [-0.08, 0.62, -0.08, '#f5b82e'],
            [0.14, 0.58, -0.02, '#e04f3d'],
          ].map(([bx, by, bz, col], idx) => (
            <mesh key={idx} position={[bx as number, by as number, bz as number]} castShadow>
              <dodecahedronGeometry args={[0.055, 0]} />
              <meshStandardMaterial color={col as string} roughness={0.5} flatShading />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

/** Classical Rosewood Garden Tea Table, Stone Drum Stools & Celadon Tea Set. */
function GardenTeaSet({
  position,
  woodTex,
}: {
  position: [number, number, number];
  woodTex: THREE.CanvasTexture;
}) {
  return (
    <group position={position}>
      {/* Round Rosewood Tea Table */}
      <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.28, 0.34, 0.08, 12]} />
        <meshStandardMaterial map={woodTex} color="#42140d" roughness={0.46} />
      </mesh>
      <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.14, 0.18, 0.58, 12]} />
        <meshStandardMaterial map={woodTex} color="#521910" roughness={0.42} />
      </mesh>
      <mesh position={[0, 0.68, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.56, 0.54, 0.065, 20]} />
        <meshPhysicalMaterial
          map={woodTex}
          color="#631f14"
          roughness={0.32}
          clearcoat={0.65}
        />
      </mesh>
      <mesh position={[0, 0.71, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.54, 0.014, 8, 28]} />
        <meshStandardMaterial color="#cfa144" metalness={0.82} roughness={0.26} />
      </mesh>

      {/* Celadon Tray, Teapot & Two Tea Cups */}
      <mesh position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.24, 0.22, 0.02, 16]} />
        <meshStandardMaterial color="#36110b" roughness={0.45} />
      </mesh>
      <mesh position={[-0.04, 0.79, -0.02]} castShadow>
        <sphereGeometry args={[0.075, 12, 10]} />
        <meshPhysicalMaterial color="#8fb8a6" roughness={0.18} clearcoat={0.85} />
      </mesh>
      <mesh position={[-0.04, 0.87, -0.02]}>
        <sphereGeometry args={[0.025, 8, 8]} />
        <meshStandardMaterial color="#7da695" roughness={0.22} />
      </mesh>
      <mesh position={[0.09, 0.755, 0.06]} castShadow>
        <cylinderGeometry args={[0.032, 0.022, 0.042, 10]} />
        <meshPhysicalMaterial color="#8fb8a6" roughness={0.18} clearcoat={0.85} />
      </mesh>
      <mesh position={[0.06, 0.755, -0.08]} castShadow>
        <cylinderGeometry args={[0.032, 0.022, 0.042, 10]} />
        <meshPhysicalMaterial color="#8fb8a6" roughness={0.18} clearcoat={0.85} />
      </mesh>

      {/* Two Carved Celadon-Stone Drum Stools (鼓凳) */}
      {[
        [-0.78, 0.25],
        [0.72, -0.35],
      ].map(([sx, sz], idx) => (
        <group key={idx} position={[sx, 0, sz]}>
          <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.19, 0.2, 0.44, 14]} />
            <meshStandardMaterial color="#59625d" roughness={0.68} />
          </mesh>
          <mesh position={[0, 0.445, 0]} castShadow>
            <cylinderGeometry args={[0.21, 0.21, 0.03, 14]} />
            <meshStandardMaterial color="#8f241b" roughness={0.65} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Graceful Courtyard Butterflies fluttering gently above the lotus pond & blossoms. */
function GardenButterflies({isPaused}: {isPaused: boolean}) {
  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const leftWings = useRef<Array<THREE.Mesh | null>>([]);
  const rightWings = useRef<Array<THREE.Mesh | null>>([]);

  const butterflies = useMemo(
    () => [
      {cx: -2.4, cy: 0.95, cz: -2.8, rx: 0.65, rz: 1.1, speed: 0.9, phase: 0.2, color: '#ffe074'},
      {cx: -3.2, cy: 1.25, cz: 1.4, rx: 0.55, rz: 0.9, speed: 1.1, phase: 1.8, color: '#ff96b8'},
      {cx: -3.4, cy: 2.35, cz: -5.8, rx: 0.75, rz: 0.85, speed: 0.8, phase: 3.3, color: '#aee8ff'},
      {cx: -3.4, cy: 2.25, cz: 9.2, rx: 0.7, rz: 0.9, speed: 0.95, phase: 4.9, color: '#ffd166'},
    ],
    [],
  );

  useFrame(({clock}) => {
    if (isPaused) return;
    const t = clock.getElapsedTime();
    butterflies.forEach((b, idx) => {
      const g = groupRefs.current[idx];
      if (!g) return;
      const ang = t * b.speed + b.phase;
      const nx = b.cx + Math.cos(ang) * b.rx;
      const ny = b.cy + Math.sin(ang * 2.1) * 0.24;
      const nz = b.cz + Math.sin(ang * 1.3) * b.rz;
      const dx = -Math.sin(ang) * b.rx * b.speed;
      const dz = Math.cos(ang * 1.3) * b.rz * b.speed * 1.3;
      g.position.set(nx, ny, nz);
      g.rotation.y = Math.atan2(dx, dz);

      const flap = Math.sin(t * 16 + b.phase) * 0.82;
      if (leftWings.current[idx]) leftWings.current[idx]!.rotation.z = flap;
      if (rightWings.current[idx]) rightWings.current[idx]!.rotation.z = -flap;
    });
  });

  return (
    <group>
      {butterflies.map((b, idx) => (
        <group
          key={idx}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
          position={[b.cx, b.cy, b.cz]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.006, 0.006, 0.06, 6]} />
            <meshStandardMaterial color="#241a16" roughness={0.6} />
          </mesh>
          <mesh
            ref={(el) => {
              leftWings.current[idx] = el;
            }}
            position={[-0.025, 0, 0]}
            rotation={[0, 0, 0.2]}>
            <planeGeometry args={[0.055, 0.075]} />
            <meshStandardMaterial
              color={b.color}
              roughness={0.4}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh
            ref={(el) => {
              rightWings.current[idx] = el;
            }}
            position={[0.025, 0, 0]}
            rotation={[0, 0, -0.2]}>
            <planeGeometry args={[0.055, 0.075]} />
            <meshStandardMaterial
              color={b.color}
              roughness={0.4}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Segmented Emerald Bamboo Grove & Taihu Scholar Rock Bed (翠竹太湖石景) for courtyard corners. */
function BambooGroveBed({
  position,
  isPaused,
}: {
  position: [number, number, number];
  isPaused: boolean;
}) {
  const stalksRef = useRef<Array<THREE.Group | null>>([]);
  const bambooSpecs = useMemo(
    () => [
      {x: -0.58, z: -0.22, h: 3.15, r: 0.046, leanX: -0.05, leanZ: 0.04, phase: 0.2, tint: '#467a3b'},
      {x: -0.34, z: 0.18, h: 2.65, r: 0.04, leanX: 0.04, leanZ: 0.06, phase: 1.1, tint: '#3c6b33'},
      {x: -0.1, z: -0.28, h: 3.48, r: 0.05, leanX: 0.02, leanZ: -0.04, phase: 2.0, tint: '#4f8642'},
      {x: 0.14, z: 0.12, h: 2.88, r: 0.042, leanX: -0.03, leanZ: 0.05, phase: 2.9, tint: '#3e7235'},
      {x: 0.36, z: -0.14, h: 3.28, r: 0.047, leanX: 0.06, leanZ: 0.02, phase: 3.7, tint: '#568e47'},
      {x: 0.58, z: 0.16, h: 2.42, r: 0.038, leanX: 0.07, leanZ: -0.03, phase: 4.5, tint: '#427538'},
      {x: 0.02, z: 0.28, h: 2.25, r: 0.036, leanX: -0.02, leanZ: 0.07, phase: 5.2, tint: '#5a944a'},
    ],
    [],
  );

  useFrame(({clock}) => {
    if (isPaused) return;
    const t = clock.getElapsedTime();
    for (let i = 0; i < bambooSpecs.length; i++) {
      const g = stalksRef.current[i];
      if (!g) continue;
      const spec = bambooSpecs[i];
      g.rotation.z = spec.leanX + Math.sin(t * 1.35 + spec.phase) * 0.024;
      g.rotation.x = spec.leanZ + Math.cos(t * 1.1 + spec.phase) * 0.018;
    }
  });

  return (
    <group position={position}>
      {/* Carved Bluestone Rectangular Garden Bed Curb */}
      <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.95, 0.18, 1.18]} />
        <meshStandardMaterial color="#585f5b" roughness={0.82} metalness={0.06} />
      </mesh>
      <mesh position={[0, 0.16, 0]} receiveShadow>
        <boxGeometry args={[1.72, 0.08, 0.96]} />
        <meshStandardMaterial color="#2a3323" roughness={0.94} />
      </mesh>

      {/* Taihu Scholar Rocks Nestled at Base of Bamboo */}
      <mesh position={[-0.48, 0.38, 0.16]} rotation={[0.2, 0.8, 0.1]} scale={[0.42, 0.56, 0.36]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.7, 0]} />
        <meshStandardMaterial color="#424844" roughness={0.82} flatShading />
      </mesh>
      <mesh position={[0.48, 0.32, 0.2]} rotation={[0.1, 2.1, -0.2]} scale={[0.34, 0.42, 0.3]} castShadow receiveShadow>
        <icosahedronGeometry args={[0.68, 0]} />
        <meshStandardMaterial color="#4d544f" roughness={0.8} flatShading />
      </mesh>

      {/* Swaying Segmented Jade Bamboo Culms & Foliage Clusters */}
      {bambooSpecs.map((b, idx) => {
        const nodes = [0.22, 0.44, 0.66, 0.86];
        return (
          <group
            key={idx}
            ref={(el) => {
              stalksRef.current[idx] = el;
            }}
            position={[b.x, 0.18, b.z]}
            rotation={[b.leanZ, 0, b.leanX]}>
            <mesh position={[0, b.h * 0.5, 0]} castShadow>
              <cylinderGeometry args={[b.r * 0.78, b.r, b.h, 8]} />
              <meshStandardMaterial color={b.tint} roughness={0.48} />
            </mesh>
            {nodes.map((frac, nIdx) => (
              <mesh key={nIdx} position={[0, b.h * frac, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[b.r * 0.92, 0.008, 6, 12]} />
                <meshStandardMaterial color="#2a4d22" roughness={0.62} />
              </mesh>
            ))}
            {/* Layered Emerald Bamboo Foliage Tuft */}
            {[
              [0, b.h * 0.72, 0.06, 0.24],
              [0.14, b.h * 0.85, -0.05, 0.28],
              [-0.12, b.h * 0.96, 0.04, 0.31],
            ].map(([fx, fy, fz, fr], fIdx) => (
              <mesh
                key={fIdx}
                position={[fx, fy, fz]}
                scale={[1.25, 0.68, 1.1]}
                castShadow>
                <dodecahedronGeometry args={[fr, 0]} />
                <meshStandardMaterial
                  color={fIdx === 2 ? '#59964a' : '#3d7033'}
                  roughness={0.74}
                  flatShading
                />
              </mesh>
            ))}
          </group>
        );
      })}
    </group>
  );
}

/** Carved Bluestone Garden Water Basin (石莲水钵) with floating lotus blossom. */
function StoneLotusBasin({position}: {position: [number, number, number]}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.3, 0.36, 0.12, 12]} />
        <meshStandardMaterial color="#585f5b" roughness={0.82} />
      </mesh>
      <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.16, 0.2, 0.28, 12]} />
        <meshStandardMaterial color="#676f6a" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.42, 0.28, 0.22, 16]} />
        <meshStandardMaterial color="#606763" roughness={0.76} />
      </mesh>
      <mesh position={[0, 0.56, 0]}>
        <cylinderGeometry args={[0.36, 0.36, 0.03, 16]} />
        <meshStandardMaterial color="#184e48" roughness={0.12} metalness={0.18} />
      </mesh>
      <mesh position={[0.08, 0.58, -0.05]} rotation={[0.08, 0.5, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.014, 12]} />
        <meshStandardMaterial color="#29662d" roughness={0.48} />
      </mesh>
      <mesh position={[-0.08, 0.62, 0.06]} castShadow>
        <coneGeometry args={[0.068, 0.1, 7]} />
        <meshStandardMaterial color="#f285a2" roughness={0.44} />
      </mesh>
    </group>
  );
}

/** Complete procedural classical Chinese lotus & blossom courtyard environment. */
export function CourtyardEnvironment({
  arrowsLeft,
  windRef,
  isPaused,
}: {
  arrowsLeft: number;
  windRef: React.MutableRefObject<number>;
  isPaused: boolean;
}) {
  const bgColor = getConfig('backgroundColor');

  const stoneTex = useMemo(
    () =>
      createProceduralTexture(
        (ctx, w, h) => {
          ctx.fillStyle = '#474e4b';
          ctx.fillRect(0, 0, w, h);
          const rng = createSeededRandom(101);
          for (let i = 0; i < 6500; i++) {
            const x = rng() * w;
            const y = rng() * h;
            const shade = rng() > 0.5 ? '#575f5b' : '#363c39';
            ctx.fillStyle = shade;
            ctx.fillRect(x, y, 2, 2);
          }
          const rows = 6;
          const cols = 6;
          const rh = h / rows;
          const rw = w / cols;
          ctx.strokeStyle = '#212624';
          ctx.lineWidth = 5;
          for (let r = 0; r <= rows; r++) {
            ctx.beginPath();
            ctx.moveTo(0, r * rh);
            ctx.lineTo(w, r * rh);
            ctx.stroke();
          }
          for (let r = 0; r < rows; r++) {
            const offset = (r % 2) * (rw * 0.5);
            for (let c = 0; c <= cols + 1; c++) {
              const x = c * rw - offset;
              ctx.beginPath();
              ctx.moveTo(x, r * rh);
              ctx.lineTo(x, (r + 1) * rh);
              ctx.stroke();
            }
          }
        },
        512,
        4,
        6,
      ),
    [],
  );

  const grassTex = useMemo(
    () =>
      createProceduralTexture(
        (ctx, w, h) => {
          ctx.fillStyle = '#273f1e';
          ctx.fillRect(0, 0, w, h);
          const rng = createSeededRandom(202);
          for (let i = 0; i < 8500; i++) {
            const x = rng() * w;
            const y = rng() * h;
            const r = rng();
            ctx.fillStyle = r < 0.4 ? '#314f25' : r < 0.8 ? '#1d3116' : '#3d5f2c';
            ctx.fillRect(x, y, 2, 2);
          }
        },
        512,
        18,
        18,
      ),
    [],
  );

  const woodTex = useMemo(
    () =>
      createProceduralTexture(
        (ctx, w, h) => {
          ctx.fillStyle = '#3d130d';
          ctx.fillRect(0, 0, w, h);
          const rng = createSeededRandom(303);
          for (let y = 0; y < h; y += 3) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(18,4,2,0.38)' : 'rgba(98,32,20,0.22)';
            ctx.fillRect(0, y, w, 2);
          }
        },
        256,
        2,
        2,
      ),
    [],
  );

  const plasterTex = useMemo(
    () =>
      createProceduralTexture(
        (ctx, w, h) => {
          ctx.fillStyle = '#c9beaa';
          ctx.fillRect(0, 0, w, h);
          const rng = createSeededRandom(404);
          for (let i = 0; i < 4000; i++) {
            ctx.fillStyle = rng() > 0.5 ? 'rgba(155,142,122,0.34)' : 'rgba(218,208,192,0.28)';
            ctx.fillRect(rng() * w, rng() * h, 3, 3);
          }
        },
        256,
        3,
        2,
      ),
    [],
  );

  // Rolling outer garden terrain beyond the courtyard
  const terrainGeo = useMemo(() => {
    const geom = new THREE.PlaneGeometry(130, 130, 42, 42);
    const pos = geom.attributes.position;
    const rng = createSeededRandom(909);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getY(i);
      const inCourtyard = x > -6.5 && x < 14.5 && z > -11 && z < 15.5;
      let y = -0.22;
      if (!inCourtyard) {
        const dist = Math.hypot(x, z);
        const hill =
          Math.sin(x * 0.14) * Math.cos(z * 0.12) * 1.3 +
          Math.sin(x * 0.27 + z * 0.19) * 0.55 +
          (rng() - 0.5) * 0.08;
        y = 0.05 + Math.abs(hill);
        if (dist > 44) {
          const t = (dist - 44) / 20;
          y -= t * t * 5.0;
        }
      }
      pos.setZ(i, y);
    }
    geom.computeVertexNormals();
    return geom;
  }, []);

  // Seeded Taihu garden rocks & shrubs inside the enclosed courtyard corners
  const propsData = useMemo(() => {
    const rng = createSeededRandom(202611);
    const greens = ['#284d21', '#325c28', '#1e3d18', '#3b692e'];

    const rocks: Array<{
      pos: [number, number, number];
      scale: number;
      rotY: number;
    }> = [
      {pos: [-4.5, 0, -4.4], scale: 0.58, rotY: 0.6},
      {pos: [-4.3, 0, -3.7], scale: 0.4, rotY: 1.9},
      {pos: [-4.5, 0, 2.7], scale: 0.62, rotY: 2.3},
      {pos: [-4.2, 0, 3.3], scale: 0.42, rotY: 0.9},
      {pos: [-1.7, 0, -6.4], scale: 0.48, rotY: 1.2},
      {pos: [-1.7, 0, 5.2], scale: 0.5, rotY: 2.8},
      {pos: [-4.4, 0, 9.6], scale: 0.54, rotY: 1.6},
    ];

    const shrubs: Array<{
      pos: [number, number, number];
      scale: number;
      tint: string;
    }> = [];
    for (let i = 0; i < 8; i++) {
      const rightCorner = i < 3;
      const x = -4.75 + rng() * 0.3;
      const z = rightCorner ? -8.4 + i * 1.1 : 6.5 + (i - 3) * 1.45;
      shrubs.push({
        pos: [x, 0, z],
        scale: 0.52 + rng() * 0.3,
        tint: greens[Math.floor(rng() * greens.length)],
      });
    }

    return {rocks, shrubs};
  }, []);

  useEffect(() => {
    return () => {
      stoneTex.dispose();
      grassTex.dispose();
      woodTex.dispose();
      plasterTex.dispose();
      terrainGeo.dispose();
    };
  }, [stoneTex, grassTex, woodTex, plasterTex, terrainGeo]);

  return (
    <group>
      <fog attach="fog" args={[bgColor, 32, 85]} />
      <SkyAndMountains bgColor={bgColor} />

      {/* Undulating outer garden ground */}
      <mesh
        geometry={terrainGeo}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow>
        <meshStandardMaterial map={grassTex} roughness={0.9} />
      </mesh>

      {/* Main Courtyard Stone Walkway & Perimeter Physics Walls */}
      <RigidBody type="fixed" friction={0.85} restitution={0.2}>
        <CuboidCollider args={[14, 0.5, 18]} position={[2, -0.5, 2.2]} />
        {/* Central Stone Runner Strip Collider (top at y = 0.016) */}
        <CuboidCollider args={[0.825, 0.008, 7.6]} position={[0, 0.008, 1.4]} />
        {/* Throwing Mat Collider (top at y = 0.067) */}
        <CuboidCollider args={[0.825, 0.0335, 0.575]} position={[0, 0.0335, 3.6]} />
        {/* Pond Curb Collider (top at y = 0.15) */}
        <CuboidCollider args={[0.12, 0.09, 11.2]} position={[-1.25, 0.06, 2.6]} />
        <CuboidCollider args={[0.5, 4, 18]} position={[-9.2, 4, 2.2]} />
        <CuboidCollider args={[0.5, 4, 18]} position={[9.2, 4, 2.2]} />
        <CuboidCollider args={[14, 4, 0.5]} position={[2, 4, -9.6]} />
        <CuboidCollider args={[14, 4, 0.5]} position={[2, 4, 14.2]} />

        {/* Courtyard Flagstone Terrace Platform (x: -1.3 .. +13.7, z: -9.8 .. +14.2) */}
        <mesh position={[6.2, -0.15, 2.2]} receiveShadow>
          <boxGeometry args={[15.0, 0.3, 24.0]} />
          <meshStandardMaterial map={stoneTex} roughness={0.76} metalness={0.08} />
        </mesh>

        {/* Central Carved Stone Runner Strip along Gameplay Axis */}
        <mesh position={[0, 0.008, 1.4]} receiveShadow>
          <boxGeometry args={[1.65, 0.016, 15.2]} />
          <meshStandardMaterial color="#363c3a" roughness={0.7} metalness={0.1} />
        </mesh>

        {/* Crimson & Gold Brocade Throwing Mat (席位) */}
        <mesh position={[0, 0.03, 3.6]} receiveShadow castShadow>
          <boxGeometry args={[1.65, 0.06, 1.15]} />
          <meshStandardMaterial map={woodTex} color="#541610" roughness={0.42} metalness={0.08} />
        </mesh>
        <mesh position={[0, 0.062, 3.6]} receiveShadow>
          <boxGeometry args={[1.45, 0.01, 0.95]} />
          <meshStandardMaterial color="#b8842c" roughness={0.32} metalness={0.55} />
        </mesh>
      </RigidBody>

      {/* Tranquil Jade Lotus Pond Flanking the Stone Walkway */}
      <LotusPond isPaused={isPaused} />

      {/* Arched Carved Bluestone Garden Bridge Across the Lotus Pond */}
      <ArchedStoneBridge position={[-3.0, 0, 6.4]} />

      {/* Open-Air Jiangnan Cloister, Wall Painting & Hanging Lanterns */}
      <CourtyardCloister
        plasterTex={plasterTex}
        woodTex={woodTex}
        isPaused={isPaused}
      />

      {/* Cloister Rosewood Benches along the Covered Corridor */}
      <CloisterBench position={[-4.9, 0.32, -4.6]} woodTex={woodTex} />
      <CloisterBench position={[-4.9, 0.32, 3.0]} woodTex={woodTex} />
      <CloisterBench position={[-4.9, 0.32, 8.8]} woodTex={woodTex} />
      {/* Right-Wing Cloister Bench Beneath the Moon-Frame Relief */}
      <CloisterBench
        position={[1.55, 0.32, -8.88]}
        woodTex={woodTex}
        rotationY={-Math.PI / 2}
      />

      {/* Antique Bronze Tripod Incense Burner Centered Below the Wall Painting */}
      <BronzeIncenseBurner position={[-4.72, 0.32, -0.8]} isPaused={isPaused} />

      {/* Glazed Blue-and-White Porcelain Planters & Lotus Vats */}
      <CeramicPlanter position={[-4.85, 0.32, -3.55]} variant="chrysanthemum" scale={0.95} />
      <CeramicPlanter position={[-4.85, 0.32, 1.95]} variant="chrysanthemum" scale={0.95} />
      <CeramicPlanter position={[-4.85, 0.32, 10.6]} variant="lotus_vat" scale={1.05} />
      <CeramicPlanter position={[1.72, 0, -6.4]} variant="lotus_vat" scale={1.08} />
      <CeramicPlanter position={[4.85, 0, -5.65]} variant="chrysanthemum" scale={1.02} />
      <CeramicPlanter position={[-1.55, 0.32, -8.92]} variant="chrysanthemum" scale={0.92} />
      <CeramicPlanter position={[1.72, 0, 8.6]} variant="chrysanthemum" scale={1.0} />

      {/* Right-Side Jade Bamboo & Taihu Rock Garden Bed + Stone Lotus Basin */}
      <BambooGroveBed position={[2.25, 0, -7.55]} isPaused={isPaused} />
      <StoneLotusBasin position={[3.05, 0, -6.32]} />

      {/* Rosewood Garden Tea Table, Stone Drum Stools & Celadon Tea Set */}
      <GardenTeaSet position={[2.25, 0, 7.15]} woodTex={woodTex} />

      {/* Flowering Peach/Blossom Trees Framing Left & Right Courtyard Corners (clear of cloister eaves) */}
      <BlossomTree position={[-2.55, 0, 10.6]} scale={0.95} blossomTint="#d86985" withStoneBed />
      <BlossomTree position={[-2.55, 0, -6.55]} scale={0.96} blossomTint="#c75474" withStoneBed />
      <BlossomTree position={[4.45, 0, -6.72]} scale={0.92} blossomTint="#e07793" withStoneBed />

      {/* Carved Stone Lanterns Beside the Lotus Pond & Right Bamboo Bed */}
      <StoneLantern position={[-1.65, 0, -5.2]} />
      <StoneLantern position={[-4.35, 0, -2.5]} />
      <StoneLantern position={[-4.35, 0, 1.1]} />
      <StoneLantern position={[-1.65, 0, 5.1]} />
      <StoneLantern position={[-4.35, 0, 7.6]} />
      <StoneLantern position={[0.85, 0, -7.65]} />

      {/* Spare Arrow Quiver Stand */}
      <ArrowQuiverStand arrowsLeft={arrowsLeft} woodTex={woodTex} />

      {/* Ornamental Taihu Garden Rocks */}
      {propsData.rocks.map((r, idx) => (
        <mesh
          key={idx}
          position={[r.pos[0], r.scale * 0.42, r.pos[2]]}
          rotation={[0.2, r.rotY, 0.1]}
          scale={r.scale}
          castShadow
          receiveShadow>
          <icosahedronGeometry args={[0.85, 0]} />
          <meshStandardMaterial color="#3b413e" roughness={0.8} metalness={0.08} flatShading />
        </mesh>
      ))}

      {/* Outer Garden Shrubs */}
      {propsData.shrubs.map((s, idx) => (
        <group key={idx} position={s.pos} scale={s.scale}>
          <mesh position={[0, 0.35, 0]} castShadow receiveShadow>
            <sphereGeometry args={[0.55, 8, 8]} />
            <meshStandardMaterial color={s.tint} roughness={0.88} flatShading />
          </mesh>
          <mesh position={[0.35, 0.25, 0.18]} scale={0.72} castShadow>
            <sphereGeometry args={[0.55, 8, 8]} />
            <meshStandardMaterial color={s.tint} roughness={0.88} flatShading />
          </mesh>
        </group>
      ))}

      {/* Drifting Blossom Petals & Fluttering Garden Butterflies */}
      <DriftingPetals windRef={windRef} isPaused={isPaused} />
      <GardenButterflies isPaused={isPaused} />
    </group>
  );
}
