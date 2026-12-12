import { MaterialLevel, MaterialMode, PresetId, UiMaterialMode } from '../types';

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
      bgRgb: [245, 247, 251],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(0, 122, 255, 0.13)',
      glowB: 'rgba(90, 200, 250, 0.11)',
      swatchGradient: 'linear-gradient(135deg, #389BFF 0%, #007AFF 55%, #5AC8FA 100%)',
    },
    dark: {
      accent: '#0A84FF',
      accentRgb: '10, 132, 255',
      accentSoft: 'rgba(10, 132, 255, 0.22)',
      bgRgb: [15, 17, 22],
      surfaceRgb: [26, 29, 36],
      surfaceElevatedRgb: [36, 40, 50],
      glowA: 'rgba(10, 132, 255, 0.18)',
      glowB: 'rgba(64, 156, 255, 0.11)',
      swatchGradient: 'linear-gradient(135deg, #1E5CB8 0%, #0A84FF 55%, #64D2FF 100%)',
    },
  },
  {
    id: 'graphite',
    light: {
      accent: '#54565E',
      accentRgb: '84, 86, 94',
      accentSoft: 'rgba(84, 86, 94, 0.14)',
      bgRgb: [245, 245, 247],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(120, 124, 136, 0.11)',
      glowB: 'rgba(174, 174, 182, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #7C7E87 0%, #54565E 55%, #A3A6B0 100%)',
    },
    dark: {
      accent: '#A8ABB5',
      accentRgb: '168, 171, 181',
      accentSoft: 'rgba(168, 171, 181, 0.20)',
      bgRgb: [16, 16, 18],
      surfaceRgb: [27, 27, 30],
      surfaceElevatedRgb: [38, 38, 43],
      glowA: 'rgba(160, 164, 176, 0.13)',
      glowB: 'rgba(96, 98, 108, 0.10)',
      swatchGradient: 'linear-gradient(135deg, #4B4D54 0%, #82858F 55%, #C4C7D0 100%)',
    },
  },
  {
    id: 'sage',
    light: {
      accent: '#1F8A70',
      accentRgb: '31, 138, 112',
      accentSoft: 'rgba(31, 138, 112, 0.14)',
      bgRgb: [243, 248, 246],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(31, 138, 112, 0.13)',
      glowB: 'rgba(82, 196, 165, 0.11)',
      swatchGradient: 'linear-gradient(135deg, #34B395 0%, #1F8A70 55%, #73D6BA 100%)',
    },
    dark: {
      accent: '#30C49A',
      accentRgb: '48, 196, 154',
      accentSoft: 'rgba(48, 196, 154, 0.22)',
      bgRgb: [14, 19, 18],
      surfaceRgb: [24, 32, 30],
      surfaceElevatedRgb: [34, 45, 42],
      glowA: 'rgba(48, 196, 154, 0.16)',
      glowB: 'rgba(31, 138, 112, 0.11)',
      swatchGradient: 'linear-gradient(135deg, #176654 0%, #30C49A 55%, #84E6CA 100%)',
    },
  },
  {
    id: 'apricot',
    light: {
      accent: '#D96B27',
      accentRgb: '217, 107, 39',
      accentSoft: 'rgba(217, 107, 39, 0.14)',
      bgRgb: [251, 246, 242],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(217, 107, 39, 0.13)',
      glowB: 'rgba(245, 172, 92, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #F2934C 0%, #D96B27 55%, #F8BE7D 100%)',
    },
    dark: {
      accent: '#FF9F43',
      accentRgb: '255, 159, 67',
      accentSoft: 'rgba(255, 159, 67, 0.22)',
      bgRgb: [20, 16, 14],
      surfaceRgb: [32, 27, 24],
      surfaceElevatedRgb: [44, 37, 33],
      glowA: 'rgba(255, 159, 67, 0.16)',
      glowB: 'rgba(217, 107, 39, 0.11)',
      swatchGradient: 'linear-gradient(135deg, #A34E1A 0%, #FF9F43 55%, #FFD099 100%)',
    },
  },
  {
    id: 'iris',
    light: {
      accent: '#5856D6',
      accentRgb: '88, 86, 214',
      accentSoft: 'rgba(88, 86, 214, 0.14)',
      bgRgb: [246, 245, 252],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(88, 86, 214, 0.13)',
      glowB: 'rgba(154, 134, 255, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #7C7AF0 0%, #5856D6 55%, #AF9EFF 100%)',
    },
    dark: {
      accent: '#7D7AFF',
      accentRgb: '125, 122, 255',
      accentSoft: 'rgba(125, 122, 255, 0.22)',
      bgRgb: [16, 15, 23],
      surfaceRgb: [27, 26, 38],
      surfaceElevatedRgb: [38, 37, 52],
      glowA: 'rgba(125, 122, 255, 0.18)',
      glowB: 'rgba(168, 122, 255, 0.11)',
      swatchGradient: 'linear-gradient(135deg, #4340A8 0%, #7D7AFF 55%, #BDB9FF 100%)',
    },
  },
  {
    id: 'rose',
    light: {
      accent: '#D93B62',
      accentRgb: '217, 59, 98',
      accentSoft: 'rgba(217, 59, 98, 0.14)',
      bgRgb: [251, 245, 247],
      surfaceRgb: [255, 255, 255],
      surfaceElevatedRgb: [255, 255, 255],
      glowA: 'rgba(217, 59, 98, 0.12)',
      glowB: 'rgba(255, 132, 165, 0.12)',
      swatchGradient: 'linear-gradient(135deg, #F06284 0%, #D93B62 55%, #FF9EB5 100%)',
    },
    dark: {
      accent: '#FF5C82',
      accentRgb: '255, 92, 130',
      accentSoft: 'rgba(255, 92, 130, 0.22)',
      bgRgb: [21, 15, 18],
      surfaceRgb: [34, 25, 30],
      surfaceElevatedRgb: [46, 34, 41],
      glowA: 'rgba(255, 92, 130, 0.16)',
      glowB: 'rgba(217, 59, 98, 0.11)',
      swatchGradient: 'linear-gradient(135deg, #9C2645 0%, #FF5C82 55%, #FFA8BC 100%)',
    },
  },
];

export function getPreset(id: PresetId): ThemePreset {
  return THEME_PRESETS.find((p) => p.id === id) || THEME_PRESETS[0];
}

export interface WindowMaterialMetrics {
  bgAlpha: number;
  bgBlurredAlpha: number;
  glowOpacity: number;
}

export function getWindowMaterialMetrics(
  mode: MaterialMode,
  level: MaterialLevel,
  isDark: boolean,
  supportsNativeMaterial = true
): WindowMaterialMetrics {
  if (mode === 'off' || !supportsNativeMaterial) {
    return {
      bgAlpha: 1,
      bgBlurredAlpha: 1,
      glowOpacity: 0.9,
    };
  }

  if (mode === 'transparent') {
    // Official Windows 11 Mica backdrop
    const map: Record<MaterialLevel, WindowMaterialMetrics> = {
      low: {
        bgAlpha: isDark ? 0.66 : 0.62,
        bgBlurredAlpha: isDark ? 0.92 : 0.80,
        glowOpacity: isDark ? 0.34 : 0.20,
      },
      medium: {
        bgAlpha: isDark ? 0.50 : 0.44,
        bgBlurredAlpha: isDark ? 0.90 : 0.78,
        glowOpacity: isDark ? 0.24 : 0.14,
      },
      high: {
        bgAlpha: isDark ? 0.34 : 0.26,
        bgBlurredAlpha: isDark ? 0.88 : 0.76,
        glowOpacity: isDark ? 0.14 : 0.08,
      },
    };
    return map[level];
  }

  // Official Windows 11 Acrylic backdrop
  const blurMap: Record<MaterialLevel, WindowMaterialMetrics> = {
    low: {
      bgAlpha: isDark ? 0.68 : 0.66,
      bgBlurredAlpha: isDark ? 0.92 : 0.82,
      glowOpacity: isDark ? 0.36 : 0.22,
    },
    medium: {
      bgAlpha: isDark ? 0.52 : 0.48,
      bgBlurredAlpha: isDark ? 0.90 : 0.78,
      glowOpacity: isDark ? 0.26 : 0.16,
    },
    high: {
      bgAlpha: isDark ? 0.36 : 0.30,
      bgBlurredAlpha: isDark ? 0.88 : 0.76,
      glowOpacity: isDark ? 0.16 : 0.10,
    },
  };
  return blurMap[level];
}

export interface UiMaterialMetrics {
  surfaceAlpha: number;
  elevatedAlpha: number;
  controlAlpha: number;
  pillTrackAlpha: number;
  pillThumbAlpha: number;
  blurPx: number;
  floatingBlurPx: number;
  backdropBlurPx: number;
  saturate: number;
  glassSheen: string;
  hairlineHighlight: string;
  borderSubtle: string;
  borderStrong: string;
}

export function getUiMaterialMetrics(
  mode: UiMaterialMode,
  level: MaterialLevel,
  isDark: boolean
): UiMaterialMetrics {
  if (mode === 'off') {
    return {
      surfaceAlpha: 1,
      elevatedAlpha: 1,
      controlAlpha: 1,
      pillTrackAlpha: 1,
      pillThumbAlpha: 1,
      blurPx: 0,
      floatingBlurPx: 0,
      backdropBlurPx: 0,
      saturate: 1,
      glassSheen: 'none',
      hairlineHighlight: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.7)',
      borderSubtle: isDark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(18, 20, 24, 0.09)',
      borderStrong: isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(18, 20, 24, 0.16)',
    };
  }

  if (mode === 'glass') {
    // Clear translucent glass + crisp specular highlight rim, ZERO blur
    const sheen = isDark
      ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.02) 46%, rgba(255, 255, 255, 0.06) 100%)'
      : 'linear-gradient(135deg, rgba(255, 255, 255, 0.56) 0%, rgba(255, 255, 255, 0.08) 48%, rgba(255, 255, 255, 0.30) 100%)';
    const highlight = isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.95)';
    const borderSubtle = isDark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.65)';
    const borderStrong = isDark ? 'rgba(255, 255, 255, 0.26)' : 'rgba(18, 20, 24, 0.16)';

    const map: Record<MaterialLevel, UiMaterialMetrics> = {
      low: {
        surfaceAlpha: isDark ? 0.64 : 0.70,
        elevatedAlpha: isDark ? 0.72 : 0.78,
        controlAlpha: isDark ? 0.50 : 0.58,
        pillTrackAlpha: isDark ? 0.34 : 0.44,
        pillThumbAlpha: isDark ? 0.62 : 0.74,
        blurPx: 0,
        floatingBlurPx: 0,
        backdropBlurPx: 0,
        saturate: 1,
        glassSheen: sheen,
        hairlineHighlight: highlight,
        borderSubtle,
        borderStrong,
      },
      medium: {
        surfaceAlpha: isDark ? 0.46 : 0.52,
        elevatedAlpha: isDark ? 0.54 : 0.60,
        controlAlpha: isDark ? 0.34 : 0.42,
        pillTrackAlpha: isDark ? 0.22 : 0.30,
        pillThumbAlpha: isDark ? 0.48 : 0.60,
        blurPx: 0,
        floatingBlurPx: 0,
        backdropBlurPx: 0,
        saturate: 1,
        glassSheen: sheen,
        hairlineHighlight: highlight,
        borderSubtle,
        borderStrong,
      },
      high: {
        surfaceAlpha: isDark ? 0.28 : 0.34,
        elevatedAlpha: isDark ? 0.38 : 0.44,
        controlAlpha: isDark ? 0.20 : 0.26,
        pillTrackAlpha: isDark ? 0.14 : 0.20,
        pillThumbAlpha: isDark ? 0.34 : 0.46,
        blurPx: 0,
        floatingBlurPx: 0,
        backdropBlurPx: 0,
        saturate: 1,
        glassSheen: sheen,
        hairlineHighlight: highlight,
        borderSubtle,
        borderStrong,
      },
    };
    return map[level];
  }

  // mode === 'blur': Translucent frosted glass + real CSS Gaussian blur
  const blurSheen = isDark
    ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.06) 0%, transparent 45%)'
    : 'linear-gradient(180deg, rgba(255, 255, 255, 0.42) 0%, transparent 45%)';
  const blurHighlight = isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.82)';
  const blurBorderSubtle = isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(18, 20, 24, 0.09)';
  const blurBorderStrong = isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(18, 20, 24, 0.15)';

  const blurMap: Record<MaterialLevel, UiMaterialMetrics> = {
    low: {
      surfaceAlpha: isDark ? 0.70 : 0.74,
      elevatedAlpha: isDark ? 0.76 : 0.80,
      controlAlpha: isDark ? 0.56 : 0.62,
      pillTrackAlpha: isDark ? 0.38 : 0.46,
      pillThumbAlpha: isDark ? 0.66 : 0.78,
      blurPx: 10,
      floatingBlurPx: 14,
      backdropBlurPx: 6,
      saturate: 1.35,
      glassSheen: blurSheen,
      hairlineHighlight: blurHighlight,
      borderSubtle: blurBorderSubtle,
      borderStrong: blurBorderStrong,
    },
    medium: {
      surfaceAlpha: isDark ? 0.54 : 0.60,
      elevatedAlpha: isDark ? 0.62 : 0.68,
      controlAlpha: isDark ? 0.40 : 0.48,
      pillTrackAlpha: isDark ? 0.26 : 0.34,
      pillThumbAlpha: isDark ? 0.52 : 0.64,
      blurPx: 18,
      floatingBlurPx: 24,
      backdropBlurPx: 10,
      saturate: 1.5,
      glassSheen: blurSheen,
      hairlineHighlight: blurHighlight,
      borderSubtle: blurBorderSubtle,
      borderStrong: blurBorderStrong,
    },
    high: {
      surfaceAlpha: isDark ? 0.40 : 0.46,
      elevatedAlpha: isDark ? 0.48 : 0.56,
      controlAlpha: isDark ? 0.26 : 0.34,
      pillTrackAlpha: isDark ? 0.16 : 0.22,
      pillThumbAlpha: isDark ? 0.38 : 0.50,
      blurPx: 26,
      floatingBlurPx: 32,
      backdropBlurPx: 14,
      saturate: 1.65,
      glassSheen: blurSheen,
      hairlineHighlight: blurHighlight,
      borderSubtle: blurBorderSubtle,
      borderStrong: blurBorderStrong,
    },
  };
  return blurMap[level];
}
