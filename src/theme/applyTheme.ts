import { MaterialLevel, MaterialMode, PresetId } from '../types';
import { getMaterialMetrics, getPreset } from './presets';

export interface ThemeApplyParams {
  presetId: PresetId;
  isDark: boolean;
  materialMode: MaterialMode;
  materialLevel: MaterialLevel;
}

const THEME_VAR_NAMES = [
  '--accent',
  '--accent-rgb',
  '--accent-soft',
  '--bg-window',
  '--bg-surface',
  '--bg-elevated',
  '--bg-control',
  '--glass-blur',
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
  const { presetId, isDark, materialMode, materialLevel } = params;
  const preset = getPreset(presetId);
  const palette = isDark ? preset.dark : preset.light;
  const metrics = getMaterialMetrics(materialMode, materialLevel, isDark);

  const root = document.documentElement;
  root.dataset.theme = isDark ? 'dark' : 'light';
  root.dataset.material = materialMode;
  root.dataset.materialLevel = materialLevel;
  root.dataset.preset = presetId;

  const [br, bg, bb] = palette.bgRgb;
  const [sr, sg, sb] = palette.surfaceRgb;
  const [er, eg, eb] = palette.surfaceElevatedRgb;

  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--accent-rgb', palette.accentRgb);
  root.style.setProperty('--accent-soft', palette.accentSoft);
  root.style.setProperty('--bg-window', `rgba(${br}, ${bg}, ${bb}, ${metrics.bgAlpha})`);
  root.style.setProperty('--bg-surface', `rgba(${sr}, ${sg}, ${sb}, ${metrics.surfaceAlpha})`);
  root.style.setProperty(
    '--bg-elevated',
    `rgba(${er}, ${eg}, ${eb}, ${metrics.elevatedAlpha})`
  );
  root.style.setProperty(
    '--bg-control',
    `rgba(${sr}, ${sg}, ${sb}, ${metrics.controlAlpha})`
  );
  root.style.setProperty('--glass-blur', `${metrics.blurPx}px`);
  root.style.setProperty('--glow-a', palette.glowA);
  root.style.setProperty('--glow-b', palette.glowB);
  root.style.setProperty('--glow-opacity', String(metrics.glowOpacity));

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

/**
 * Runs a 100% non-blocking, instantly interruptible circular radial wave from
 * the clicked card/button across the entire window.
 * Because both layers use CSS mask-image (never clipping pointer events) and
 * share a single animated @property --reveal-r, clicking another card or toggle
 * mid-animation immediately starts a fresh wave with zero wait and exact material
 * fidelity (Off / Transparent / Blur).
 */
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

  // Immediately interrupt any in-progress wave so rapid clicking is 0ms instantaneous
  cleanupActiveWave();

  const root = document.documentElement;
  const computed = window.getComputedStyle(root);

  // Create a frozen visual clone of the current shell preserving exact scroll & colors
  const overlay = document.createElement('div');
  overlay.className = 'wpp-wave-overlay';
  overlay.dataset.theme = root.dataset.theme || 'light';
  overlay.dataset.material = root.dataset.material || 'blur';
  overlay.dataset.materialLevel = root.dataset.materialLevel || 'medium';

  for (const name of THEME_VAR_NAMES) {
    const val = computed.getPropertyValue(name);
    if (val) overlay.style.setProperty(name, val);
  }

  const clonedShell = shell.cloneNode(true) as HTMLElement;
  clonedShell.classList.remove('is-wave-active');
  // Strip IDs to avoid duplicate SVG gradient / DOM IDs while animating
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

  // Commit the new theme synchronously to the live interactive shell
  shell.classList.add('is-wave-active');
  commitUpdate();

  // Single frame-locked animation on <html> inherited by both live shell and old overlay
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
