import { MaterialLevel, MaterialMode, PresetId, UiMaterialMode } from '../types';
import { getPreset, getUiMaterialMetrics, getWindowMaterialMetrics } from './presets';

export interface ThemeApplyParams {
  presetId: PresetId;
  isDark: boolean;
  materialMode: MaterialMode;
  materialLevel: MaterialLevel;
  uiMaterialMode: UiMaterialMode;
  uiMaterialLevel: MaterialLevel;
  supportsNativeMaterial?: boolean;
}

const THEME_VAR_NAMES = [
  '--accent',
  '--accent-rgb',
  '--accent-soft',
  '--bg-window',
  '--bg-window-blurred',
  '--bg-surface',
  '--bg-elevated',
  '--bg-control',
  '--bg-pill-thumb',
  '--glass-blur',
  '--glass-blur-floating',
  '--modal-backdrop-blur',
  '--glass-saturate',
  '--ui-glass-sheen',
  '--glow-a',
  '--glow-b',
  '--glow-opacity',
  '--text-primary',
  '--text-secondary',
  '--text-tertiary',
  '--border-subtle',
  '--border-strong',
  '--hairline-highlight',
  '--pill-track',
  '--toggle-off',
  '--shadow-card',
  '--shadow-floating',
  '--scrim-hover',
  '--scrim-active',
  '--bg-stage',
] as const;

export function applyThemeCssVars(params: ThemeApplyParams): [number, number, number] {
  const {
    presetId,
    isDark,
    materialMode,
    materialLevel,
    uiMaterialMode,
    uiMaterialLevel,
    supportsNativeMaterial = true,
  } = params;
  const preset = getPreset(presetId);
  const palette = isDark ? preset.dark : preset.light;
  const winMetrics = getWindowMaterialMetrics(
    materialMode,
    materialLevel,
    isDark,
    supportsNativeMaterial
  );
  const uiMetrics = getUiMaterialMetrics(uiMaterialMode, uiMaterialLevel, isDark);

  const root = document.documentElement;
  root.dataset.theme = isDark ? 'dark' : 'light';
  root.dataset.material = materialMode;
  root.dataset.materialLevel = materialLevel;
  root.dataset.uiMaterial = uiMaterialMode;
  root.dataset.uiMaterialLevel = uiMaterialLevel;
  root.dataset.preset = presetId;

  const [br, bg, bb] = palette.bgRgb;
  const [sr, sg, sb] = palette.surfaceRgb;
  const [er, eg, eb] = palette.surfaceElevatedRgb;

  // Pill track tint harmonizes with preset surface in Off/Glass/Blur modes
  const trackRgb: [number, number, number] = isDark
    ? [Math.min(255, sr + 8), Math.min(255, sg + 8), Math.min(255, sb + 10)]
    : [Math.max(0, br - 10), Math.max(0, bg - 10), Math.max(0, bb - 10)];

  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--accent-rgb', palette.accentRgb);
  root.style.setProperty('--accent-soft', palette.accentSoft);
  root.style.setProperty('--bg-window', `rgba(${br}, ${bg}, ${bb}, ${winMetrics.bgAlpha})`);
  root.style.setProperty(
    '--bg-window-blurred',
    `rgba(${br}, ${bg}, ${bb}, ${winMetrics.bgBlurredAlpha})`
  );
  root.style.setProperty('--bg-surface', `rgba(${sr}, ${sg}, ${sb}, ${uiMetrics.surfaceAlpha})`);
  root.style.setProperty(
    '--bg-elevated',
    `rgba(${er}, ${eg}, ${eb}, ${uiMetrics.elevatedAlpha})`
  );
  root.style.setProperty(
    '--bg-control',
    `rgba(${sr}, ${sg}, ${sb}, ${uiMetrics.controlAlpha})`
  );
  root.style.setProperty(
    '--pill-track',
    `rgba(${trackRgb[0]}, ${trackRgb[1]}, ${trackRgb[2]}, ${uiMetrics.pillTrackAlpha})`
  );
  root.style.setProperty(
    '--bg-pill-thumb',
    `rgba(${er}, ${eg}, ${eb}, ${uiMetrics.pillThumbAlpha})`
  );
  root.style.setProperty('--glass-blur', `${uiMetrics.blurPx}px`);
  root.style.setProperty('--glass-blur-floating', `${uiMetrics.floatingBlurPx}px`);
  root.style.setProperty('--modal-backdrop-blur', `${uiMetrics.backdropBlurPx}px`);
  root.style.setProperty('--glass-saturate', String(uiMetrics.saturate));
  root.style.setProperty('--ui-glass-sheen', uiMetrics.glassSheen);
  root.style.setProperty('--hairline-highlight', uiMetrics.hairlineHighlight);
  root.style.setProperty('--border-subtle', uiMetrics.borderSubtle);
  root.style.setProperty('--border-strong', uiMetrics.borderStrong);
  root.style.setProperty('--glow-a', palette.glowA);
  root.style.setProperty('--glow-b', palette.glowB);
  root.style.setProperty('--glow-opacity', String(winMetrics.glowOpacity));

  return palette.bgRgb;
}

interface ActiveWave {
  overlay: HTMLDivElement;
  anim: Animation;
  shell: HTMLElement;
}

let activeWave: ActiveWave | null = null;

function cleanupActiveWave(): void {
  if (!activeWave) return;
  const { overlay, anim, shell } = activeWave;
  activeWave = null;
  try {
    anim.cancel();
  } catch {
    // Ignore
  }
  shell.classList.remove('is-wave-active');
  overlay.remove();
}

export function runRadialThemeTransition(
  origin: { x: number; y: number } | null,
  commitUpdate: () => void
): void {
  const shell = document.querySelector<HTMLElement>('.app-shell');
  if (!origin || !shell) {
    cleanupActiveWave();
    commitUpdate();
    return;
  }

  cleanupActiveWave();

  const root = document.documentElement;
  const computed = window.getComputedStyle(root);

  const overlay = document.createElement('div');
  overlay.className = 'wpp-wave-overlay';
  overlay.dataset.theme = root.dataset.theme || 'light';
  overlay.dataset.material = root.dataset.material || 'blur';
  overlay.dataset.materialLevel = root.dataset.materialLevel || 'medium';
  overlay.dataset.uiMaterial = root.dataset.uiMaterial || 'blur';
  overlay.dataset.uiMaterialLevel = root.dataset.uiMaterialLevel || 'medium';

  for (const name of THEME_VAR_NAMES) {
    const val = computed.getPropertyValue(name);
    if (val) overlay.style.setProperty(name, val);
  }

  const clonedShell = shell.cloneNode(true) as HTMLElement;
  clonedShell.classList.remove('is-wave-active');
  clonedShell.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));

  const liveScroll = shell.querySelector<HTMLElement>('.scroll-area, .onboarding-shell');
  const clonedScroll = clonedShell.querySelector<HTMLElement>('.scroll-area, .onboarding-shell');
  const savedScrollTop = liveScroll ? liveScroll.scrollTop : 0;

  overlay.appendChild(clonedShell);
  document.body.appendChild(overlay);
  if (clonedScroll) {
    clonedScroll.scrollTop = savedScrollTop;
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const maxR = Math.ceil(
    Math.hypot(Math.max(origin.x, vw - origin.x), Math.max(origin.y, vh - origin.y))
  );

  root.style.setProperty('--reveal-x', `${Math.round(origin.x)}px`);
  root.style.setProperty('--reveal-y', `${Math.round(origin.y)}px`);
  root.style.setProperty('--reveal-r', '0px');

  shell.classList.add('is-wave-active');
  commitUpdate();

  const anim = root.animate(
    [{ '--reveal-r': '0px' }, { '--reveal-r': `${maxR}px` }] as Keyframe[],
    {
      duration: 460,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      fill: 'forwards',
    }
  );

  const wave: ActiveWave = { overlay, anim, shell };
  activeWave = wave;

  anim.onfinish = () => {
    if (activeWave === wave) {
      cleanupActiveWave();
    }
  };
}
