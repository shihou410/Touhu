import {MusicTrack} from './utils/helper';

/** Default miss allowance in endless pitch-pot mode. */
export const ENDLESS_MAX_LIVES = 5;

/** Thematic palette and typography tokens for the classical courtyard UI. */
export const THEME = {
  backgroundColor: '#d6e9f5',
  primaryColor: '#d4a24c',
  accentRed: '#c23b2b',
  jadeGreen: '#2d7a5e',
  inkDark: '#1c1411',
  parchment: '#f7f0e0',
  bronzeBase: '#8b6331',
  bronzeGold: '#cfa24e',
  lacquerWood: '#5c1e16',
  stoneLight: '#8e938f',
  stoneDark: '#5b615d',
  bambooGreen: '#4f7d3a',
  fontFamily: '"Ma Shan Zheng", "Noto Serif SC", "KaiTi", serif',
  titleFontFamily: '"Ma Shan Zheng", "Noto Serif SC", "KaiTi", serif',
  borderRadius: '0.75rem',
  buttonPadding: '0.75rem 1.5rem',
} as const;

/** Game configuration schema. */
export const CONFIG = {
  // --- Game ---
  title: {
    value: '庭院投壶',
    type: 'string',
    label: 'Game Title',
    group: 'Game',
  },
  baseCanvasWidth: {
    value: 1280,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'Game',
  },
  baseCanvasHeight: {
    value: 720,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'Game',
  },

  // --- Camera ---
  fov: {
    value: 45,
    type: 'number',
    label: 'Field of View',
    group: 'Camera',
    min: 35,
    max: 80,
    step: 1,
  },
  cameraX: {
    value: 8.0,
    type: 'number',
    label: 'Camera X',
    group: 'Camera',
  },
  cameraY: {
    value: 2.95,
    type: 'number',
    label: 'Camera Y',
    group: 'Camera',
  },
  cameraZ: {
    value: 1.85,
    type: 'number',
    label: 'Camera Z',
    group: 'Camera',
  },

  // --- Visuals ---
  backgroundColor: {
    value: '#6d99bf',
    type: 'color',
    label: 'Background Color',
    group: 'Visuals',
  },
  primaryColor: {
    value: '#d4a24c',
    type: 'color',
    label: 'Primary Color',
    group: 'Visuals',
  },
  fontFamily: {
    value: '"Ma Shan Zheng", "Noto Serif SC", "KaiTi", serif',
    type: 'string',
    label: 'Font Family',
    group: 'Visuals',
  },
  ambientColor: {
    value: '#9eb6d4',
    type: 'color',
    label: 'Ambient Light Color',
    group: 'Visuals',
  },
  ambientIntensity: {
    value: 2.4,
    type: 'number',
    label: 'Ambient Intensity',
    group: 'Visuals',
    min: 1.5,
    max: 5,
    step: 0.1,
  },
  sunColor: {
    value: '#ffe4b8',
    type: 'color',
    label: 'Sun Color',
    group: 'Visuals',
  },
  sunIntensity: {
    value: 6.8,
    type: 'number',
    label: 'Sun Intensity',
    group: 'Visuals',
    min: 3.0,
    max: 10,
    step: 0.1,
  },
  hemiSkyColor: {
    value: '#a8d2f7',
    type: 'color',
    label: 'Hemisphere Sky Color',
    group: 'Visuals',
  },
  hemiGroundColor: {
    value: '#785a43',
    type: 'color',
    label: 'Hemisphere Ground Color',
    group: 'Visuals',
  },
  hemiIntensity: {
    value: 1.35,
    type: 'number',
    label: 'Hemisphere Intensity',
    group: 'Visuals',
    min: 0,
    max: 2,
    step: 0.1,
  },

  // --- Physics ---
  gravity: {
    value: -9.81,
    type: 'number',
    label: 'Gravity',
    group: 'Physics',
    min: -20,
    max: -4,
    step: 0.5,
  },
  minThrowPower: {
    value: 2.2,
    type: 'number',
    label: 'Min Throw Speed',
    group: 'Physics',
    min: 1.5,
    max: 6,
    step: 0.2,
  },
  maxThrowPower: {
    value: 12.2,
    type: 'number',
    label: 'Max Throw Speed',
    group: 'Physics',
    min: 8,
    max: 16,
    step: 0.2,
  },
  chargeSpeed: {
    value: 0.85,
    type: 'number',
    label: 'Charge Speed',
    group: 'Physics',
    min: 0.4,
    max: 1.6,
    step: 0.05,
  },
  aimSensitivity: {
    value: 1.0,
    type: 'number',
    label: 'Aim Sensitivity',
    group: 'Physics',
    min: 0.4,
    max: 2.0,
    step: 0.1,
  },

  // --- Rules ---
  maxMissLives: {
    value: 5,
    type: 'number',
    label: 'Max Miss Allowance',
    group: 'Rules',
    min: 3,
    max: 10,
    step: 1,
  },
  mainPotScore: {
    value: 100,
    type: 'number',
    label: 'Main Mouth Score',
    group: 'Rules',
    min: 50,
    max: 200,
    step: 10,
  },
  earPotScore: {
    value: 250,
    type: 'number',
    label: 'Ear Ring Score',
    group: 'Rules',
    min: 150,
    max: 500,
    step: 25,
  },
  showTrajectoryGuide: {
    value: true,
    type: 'boolean',
    label: 'Show Aim Trajectory Guide',
    group: 'Rules',
  },

  // --- System ---
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'System',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'System',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'System',
  },

  // --- Audio ---
  backgroundMusicUrl: {
    value:
      'https://storage.googleapis.com/assets-gen-playground/musiclibrary/zen_garden.mp3',
    type: 'string',
    label: 'Background Music URL',
    group: 'Audio',
  },
  defaultMusicVolume: {
    value: 0.22,
    type: 'number',
    label: 'Default Music Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
  defaultSfxVolume: {
    value: 0.95,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      // Cast is necessary because Object.entries() types keys as generic strings
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

/** Optional presets for the game. */
export const PRESETS = {};

/** Dynamic wave difficulty parameters for Endless Pitch-Pot. */
export function getEndlessWaveSpec(wave: number): {
  moveAmplitude: number;
  moveSpeed: number;
  yAmplitude: number;
  ySpeed: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
} {
  if (wave <= 1) {
    return {
      moveAmplitude: 0,
      moveSpeed: 0,
      yAmplitude: 0,
      ySpeed: 0,
      minY: 0,
      maxY: 0,
      minZ: -1.2,
      maxZ: -1.2,
    };
  }
  if (wave === 2) {
    return {
      moveAmplitude: 0,
      moveSpeed: 0,
      yAmplitude: 0,
      ySpeed: 0,
      minY: 0.05,
      maxY: 0.38,
      minZ: -2.5,
      maxZ: -1.6,
    };
  }
  if (wave === 3) {
    return {
      moveAmplitude: 0.4,
      moveSpeed: 0.78,
      yAmplitude: 0,
      ySpeed: 0,
      minY: 0.1,
      maxY: 0.48,
      minZ: -2.75,
      maxZ: -1.45,
    };
  }
  // Wave 4+: Vertical oscillation (高低起伏) + escalating horizontal speed
  const tier = wave - 3;
  const yAmplitude = Math.min(0.52, 0.22 + (tier - 1) * 0.055);
  const ySpeed = Math.min(1.88, 0.88 + (tier - 1) * 0.15);
  return {
    moveAmplitude: Math.min(0.95, 0.46 + tier * 0.075),
    moveSpeed: Math.min(2.28, 0.96 + tier * 0.19),
    yAmplitude,
    ySpeed,
    minY: yAmplitude + 0.04,
    maxY: yAmplitude + 0.4,
    minZ: Math.max(-3.55, -2.75 - tier * 0.12),
    maxZ: -1.4,
  };
}

/** Background music tracks available for the game to use. */
export const AVAILABLE_MUSIC_TRACKS: readonly MusicTrack[] = [
  {
    name: 'zen_garden',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/zen_garden.mp3',
    description:
      'Tranquil koto, bamboo flute and bells. Use this for calm, meditative or zen puzzle games.',
  },
  {
    name: 'verdant_bloom',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/verdant_bloom.mp3',
    description:
      'A relaxing, nature-inspired track with a calm and peaceful atmosphere.',
  },
  {
    name: 'meadow_morning',
    url: 'https://storage.googleapis.com/assets-gen-playground/musiclibrary/meadow_morning.mp3',
    description:
      'Cozy acoustic folk with guitar, ukulele and glockenspiel.',
  },
];
