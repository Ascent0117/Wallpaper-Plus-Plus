import { MaterialLevel, MaterialMode, PresetId } from '../types';

export interface PresetPalette {
  accent: string;
  accentRgb: string;
  accentSoft: string;
  bgRgb: [number, number, number];
  surfaceRgb: [number, number, number];
  surfaceElevatedRgb: [number, number, number];
  glowA: string;
  glowB: string;
  swatchGradient: string;
}

export interface ThemePreset {
  id: PresetId;
  light: PresetPalette;
  dark: PresetPalette;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'azure',
    light: {
      accent: '#007AFF',
      accentRgb: '0, 122, 255',
      accentSoft: 'rgba(0, 122, 255, 0.14)',
      bgRgb: [244, 246, 251],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(0, 122, 255, 0.14)',
      glowB: 'rgba(90, 200, 250, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #389BFF 0%, #007AFF 55%, #5AC8FA 100%)',
    },
    dark: {
      accent: '#0A84FF',
      accentRgb: '10, 132, 255',
      accentSoft: 'rgba(10, 132, 255, 0.22)',
      bgRgb: [20, 22, 28],
      surfaceRgb: [32, 35, 44],
      surfaceElevatedRgb: [44, 48, 60],
      glowA: 'rgba(10, 132, 255, 0.20)',
      glowB: 'rgba(64, 156, 255, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #1E5CB8 0%, #0A84FF 55%, #64D2FF 100%)',
    },
  },
  {
    id: 'graphite',
    light: {
      accent: '#54565E',
      accentRgb: '84, 86, 94',
      accentSoft: 'rgba(84, 86, 94, 0.14)',
      bgRgb: [243, 243, 245],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(120, 124, 136, 0.12)',
      glowB: 'rgba(174, 174, 182, 0.14)',
      swatchGradient: 'linear-gradient(135deg, #7C7E87 0%, #54565E 55%, #A3A6B0 100%)',
    },
    dark: {
      accent: '#A8ABB5',
      accentRgb: '168, 171, 181',
      accentSoft: 'rgba(168, 171, 181, 0.20)',
      bgRgb: [22, 22, 24],
      surfaceRgb: [34, 34, 38],
      surfaceElevatedRgb: [46, 46, 52],
      glowA: 'rgba(160, 164, 176, 0.14)',
      glowB: 'rgba(96, 98, 108, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #4B4D54 0%, #82858F 55%, #C4C7D0 100%)',
    },
  },
  {
    id: 'sage',
    light: {
      accent: '#1F8A70',
      accentRgb: '31, 138, 112',
      accentSoft: 'rgba(31, 138, 112, 0.14)',
      bgRgb: [242, 248, 246],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(31, 138, 112, 0.14)',
      glowB: 'rgba(82, 196, 165, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #34B395 0%, #1F8A70 55%, #73D6BA 100%)',
    },
    dark: {
      accent: '#30C49A',
      accentRgb: '48, 196, 154',
      accentSoft: 'rgba(48, 196, 154, 0.22)',
      bgRgb: [18, 25, 24],
      surfaceRgb: [28, 38, 36],
      surfaceElevatedRgb: [38, 52, 49],
      glowA: 'rgba(48, 196, 154, 0.18)',
      glowB: 'rgba(31, 138, 112, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #176654 0%, #30C49A 55%, #84E6CA 100%)',
    },
  },
  {
    id: 'apricot',
    light: {
      accent: '#D96B27',
      accentRgb: '217, 107, 39',
      accentSoft: 'rgba(217, 107, 39, 0.14)',
      bgRgb: [251, 246, 241],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(217, 107, 39, 0.14)',
      glowB: 'rgba(245, 172, 92, 0.14)',
      swatchGradient: 'linear-gradient(135deg, #F2934C 0%, #D96B27 55%, #F8BE7D 100%)',
    },
    dark: {
      accent: '#FF9F43',
      accentRgb: '255, 159, 67',
      accentSoft: 'rgba(255, 159, 67, 0.22)',
      bgRgb: [27, 22, 19],
      surfaceRgb: [40, 33, 29],
      surfaceElevatedRgb: [53, 44, 38],
      glowA: 'rgba(255, 159, 67, 0.18)',
      glowB: 'rgba(217, 107, 39, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #A34E1A 0%, #FF9F43 55%, #FFD099 100%)',
    },
  },
  {
    id: 'iris',
    light: {
      accent: '#5856D6',
      accentRgb: '88, 86, 214',
      accentSoft: 'rgba(88, 86, 214, 0.14)',
      bgRgb: [245, 244, 252],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(88, 86, 214, 0.14)',
      glowB: 'rgba(154, 134, 255, 0.13)',
      swatchGradient: 'linear-gradient(135deg, #7C7AF0 0%, #5856D6 55%, #AF9EFF 100%)',
    },
    dark: {
      accent: '#7D7AFF',
      accentRgb: '125, 122, 255',
      accentSoft: 'rgba(125, 122, 255, 0.22)',
      bgRgb: [21, 20, 30],
      surfaceRgb: [33, 32, 46],
      surfaceElevatedRgb: [45, 44, 62],
      glowA: 'rgba(125, 122, 255, 0.20)',
      glowB: 'rgba(168, 122, 255, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #4340A8 0%, #7D7AFF 55%, #BDB9FF 100%)',
    },
  },
  {
    id: 'rose',
    light: {
      accent: '#D93B62',
      accentRgb: '217, 59, 98',
      accentSoft: 'rgba(217, 59, 98, 0.14)',
      bgRgb: [251, 244, 247],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(217, 59, 98, 0.13)',
      glowB: 'rgba(255, 132, 165, 0.14)',
      swatchGradient: 'linear-gradient(135deg, #F06284 0%, #D93B62 55%, #FF9EB5 100%)',
    },
    dark: {
      accent: '#FF5C82',
      accentRgb: '255, 92, 130',
      accentSoft: 'rgba(255, 92, 130, 0.22)',
      bgRgb: [28, 20, 24],
      surfaceRgb: [42, 31, 37],
      surfaceElevatedRgb: [56, 42, 49],
      glowA: 'rgba(255, 92, 130, 0.18)',
      glowB: 'rgba(217, 59, 98, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #9C2645 0%, #FF5C82 55%, #FFA8BC 100%)',
    },
  },
];

export function getPreset(id: PresetId): ThemePreset {
  return THEME_PRESETS.find((p) => p.id === id) || THEME_PRESETS[0];
}

export interface MaterialMetrics {
  bgAlpha: number;
  surfaceAlpha: number;
  elevatedAlpha: number;
  controlAlpha: number;
  blurPx: number;
  glowOpacity: number;
}

export function getMaterialMetrics(
  mode: MaterialMode,
  level: MaterialLevel,
  isDark: boolean
): MaterialMetrics {
  if (mode === 'off') {
    return {
      bgAlpha: 1,
      surfaceAlpha: 1,
      elevatedAlpha: 1,
      controlAlpha: isDark ? 0.92 : 0.94,
      blurPx: 0,
      glowOpacity: 1,
    };
  }

  if (mode === 'transparent') {
    const map: Record<MaterialLevel, MaterialMetrics> = {
      low: {
        bgAlpha: isDark ? 0.56 : 0.16,
        surfaceAlpha: isDark ? 0.68 : 0.64,
        elevatedAlpha: isDark ? 0.84 : 0.84,
        controlAlpha: isDark ? 0.72 : 0.72,
        blurPx: 0,
        glowOpacity: isDark ? 0.28 : 0.06,
      },
      medium: {
        bgAlpha: isDark ? 0.34 : 0.08,
        surfaceAlpha: isDark ? 0.56 : 0.52,
        elevatedAlpha: isDark ? 0.76 : 0.76,
        controlAlpha: isDark ? 0.62 : 0.62,
        blurPx: 0,
        glowOpacity: isDark ? 0.16 : 0.03,
      },
      high: {
        bgAlpha: isDark ? 0.14 : 0.02,
        surfaceAlpha: isDark ? 0.44 : 0.42,
        elevatedAlpha: isDark ? 0.66 : 0.68,
        controlAlpha: isDark ? 0.52 : 0.52,
        blurPx: 0,
        glowOpacity: isDark ? 0.06 : 0,
      },
    };
    return map[level];
  }

  // mode === 'blur': real Windows Acrylic blur + internal frosted glass diffusion
  const blurMap: Record<MaterialLevel, MaterialMetrics> = {
    low: {
      bgAlpha: isDark ? 0.52 : 0.44,
      surfaceAlpha: isDark ? 0.68 : 0.66,
      elevatedAlpha: isDark ? 0.80 : 0.78,
      controlAlpha: isDark ? 0.68 : 0.72,
      blurPx: 10,
      glowOpacity: isDark ? 0.50 : 0.38,
    },
    medium: {
      bgAlpha: isDark ? 0.40 : 0.30,
      surfaceAlpha: isDark ? 0.58 : 0.56,
      elevatedAlpha: isDark ? 0.72 : 0.70,
      controlAlpha: isDark ? 0.60 : 0.64,
      blurPx: 22,
      glowOpacity: isDark ? 0.36 : 0.24,
    },
    high: {
      bgAlpha: isDark ? 0.28 : 0.18,
      surfaceAlpha: isDark ? 0.48 : 0.46,
      elevatedAlpha: isDark ? 0.64 : 0.60,
      controlAlpha: isDark ? 0.52 : 0.54,
      blurPx: 36,
      glowOpacity: isDark ? 0.24 : 0.14,
    },
  };
  return blurMap[level];
}
