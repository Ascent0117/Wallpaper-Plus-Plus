/* ==========================================================================
 * Wallpaper++ Official Website — Authentic UI Engine & WebGL2 Liquid Shader
 * ========================================================================== */

(() => {
  'use strict';

  const REPO_OWNER = 'Ascent0117';
  const REPO_NAME = 'Wallpaper-Plus-Plus';
  const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
  // 可选：如后续部署 Cloudflare Workers 免登录反馈接口，填入接口 URL 即可自动切换为页面直提
  const FEEDBACK_WORKER_URL = '';

  /* ==================== 1. REAL WALLPAPER++ 6 PRESETS & MATERIAL ENGINE ==================== */
  const PRESETS = {
    azure: {
      nameZh: '晴空',
      nameEn: 'Azure',
      light: {
        accent: '#007AFF', rgb: '0, 122, 255', soft: 'rgba(0, 122, 255, 0.14)',
        glowA: 'rgba(0, 122, 255, 0.14)', glowB: 'rgba(90, 200, 250, 0.12)',
        swatch: 'linear-gradient(135deg, #389BFF 0%, #007AFF 55%, #5AC8FA 100%)',
        shaderA: [0.0, 0.48, 1.0], shaderB: [0.35, 0.78, 0.98],
      },
      dark: {
        accent: '#0A84FF', rgb: '10, 132, 255', soft: 'rgba(10, 132, 255, 0.22)',
        glowA: 'rgba(10, 132, 255, 0.20)', glowB: 'rgba(64, 156, 255, 0.12)',
        swatch: 'linear-gradient(135deg, #1E5CB8 0%, #0A84FF 55%, #64D2FF 100%)',
        shaderA: [0.04, 0.52, 1.0], shaderB: [0.32, 0.82, 1.0],
      },
    },
    graphite: {
      nameZh: '石墨',
      nameEn: 'Graphite',
      light: {
        accent: '#54565E', rgb: '84, 86, 94', soft: 'rgba(84, 86, 94, 0.14)',
        glowA: 'rgba(120, 124, 136, 0.12)', glowB: 'rgba(174, 174, 182, 0.14)',
        swatch: 'linear-gradient(135deg, #7C7E87 0%, #54565E 55%, #A3A6B0 100%)',
        shaderA: [0.42, 0.44, 0.50], shaderB: [0.68, 0.70, 0.76],
      },
      dark: {
        accent: '#A8ABB5', rgb: '168, 171, 181', soft: 'rgba(168, 171, 181, 0.20)',
        glowA: 'rgba(160, 164, 176, 0.14)', glowB: 'rgba(96, 98, 108, 0.12)',
        swatch: 'linear-gradient(135deg, #4B4D54 0%, #82858F 55%, #C4C7D0 100%)',
        shaderA: [0.56, 0.58, 0.65], shaderB: [0.36, 0.39, 0.46],
      },
    },
    sage: {
      nameZh: '松烟',
      nameEn: 'Sage',
      light: {
        accent: '#1F8A70', rgb: '31, 138, 112', soft: 'rgba(31, 138, 112, 0.14)',
        glowA: 'rgba(31, 138, 112, 0.14)', glowB: 'rgba(82, 196, 165, 0.12)',
        swatch: 'linear-gradient(135deg, #34B395 0%, #1F8A70 55%, #73D6BA 100%)',
        shaderA: [0.12, 0.54, 0.44], shaderB: [0.38, 0.82, 0.69],
      },
      dark: {
        accent: '#30C49A', rgb: '48, 196, 154', soft: 'rgba(48, 196, 154, 0.22)',
        glowA: 'rgba(48, 196, 154, 0.18)', glowB: 'rgba(31, 138, 112, 0.12)',
        swatch: 'linear-gradient(135deg, #176654 0%, #30C49A 55%, #84E6CA 100%)',
        shaderA: [0.18, 0.77, 0.60], shaderB: [0.10, 0.46, 0.42],
      },
    },
    apricot: {
      nameZh: '暖杏',
      nameEn: 'Apricot',
      light: {
        accent: '#D96B27', rgb: '217, 107, 39', soft: 'rgba(217, 107, 39, 0.14)',
        glowA: 'rgba(217, 107, 39, 0.14)', glowB: 'rgba(245, 172, 92, 0.14)',
        swatch: 'linear-gradient(135deg, #F2934C 0%, #D96B27 55%, #F8BE7D 100%)',
        shaderA: [0.85, 0.42, 0.15], shaderB: [0.96, 0.68, 0.36],
      },
      dark: {
        accent: '#FF9F43', rgb: '255, 159, 67', soft: 'rgba(255, 159, 67, 0.22)',
        glowA: 'rgba(255, 159, 67, 0.18)', glowB: 'rgba(217, 107, 39, 0.12)',
        swatch: 'linear-gradient(135deg, #A34E1A 0%, #FF9F43 55%, #FFD099 100%)',
        shaderA: [1.0, 0.62, 0.26], shaderB: [0.82, 0.36, 0.18],
      },
    },
    iris: {
      nameZh: '暮紫',
      nameEn: 'Iris',
      light: {
        accent: '#5856D6', rgb: '88, 86, 214', soft: 'rgba(88, 86, 214, 0.14)',
        glowA: 'rgba(88, 86, 214, 0.14)', glowB: 'rgba(154, 134, 255, 0.13)',
        swatch: 'linear-gradient(135deg, #7C7AF0 0%, #5856D6 55%, #AF9EFF 100%)',
        shaderA: [0.35, 0.34, 0.84], shaderB: [0.64, 0.54, 1.0],
      },
      dark: {
        accent: '#7D7AFF', rgb: '125, 122, 255', soft: 'rgba(125, 122, 255, 0.22)',
        glowA: 'rgba(125, 122, 255, 0.20)', glowB: 'rgba(168, 122, 255, 0.12)',
        swatch: 'linear-gradient(135deg, #4340A8 0%, #7D7AFF 55%, #BDB9FF 100%)',
        shaderA: [0.49, 0.48, 1.0], shaderB: [0.72, 0.46, 0.98],
      },
    },
    rose: {
      nameZh: '绯樱',
      nameEn: 'Rose',
      light: {
        accent: '#D93B62', rgb: '217, 59, 98', soft: 'rgba(217, 59, 98, 0.14)',
        glowA: 'rgba(217, 59, 98, 0.13)', glowB: 'rgba(255, 132, 165, 0.14)',
        swatch: 'linear-gradient(135deg, #F06284 0%, #D93B62 55%, #FF9EB5 100%)',
        shaderA: [0.85, 0.23, 0.38], shaderB: [1.0, 0.52, 0.65],
      },
      dark: {
        accent: '#FF5C82', rgb: '255, 92, 130', soft: 'rgba(255, 92, 130, 0.22)',
        glowA: 'rgba(255, 92, 130, 0.18)', glowB: 'rgba(217, 59, 98, 0.12)',
        swatch: 'linear-gradient(135deg, #9C2645 0%, #FF5C82 55%, #FFA8BC 100%)',
        shaderA: [1.0, 0.36, 0.51], shaderB: [0.76, 0.18, 0.42],
      },
    },
  };

  const systemDarkQuery = window.matchMedia('(prefers-color-scheme: dark)');
  let appearanceMode = 'system'; // 'system' | 'light' | 'dark'
  let resolvedDark = systemDarkQuery.matches;
  let currentPreset = 'azure';
  let winMaterialMode = 'acrylic'; // 'off' | 'mica' | 'acrylic'
  let materialMode = 'blur';   // 'off' | 'transparent' (glass) | 'blur'
  let materialLevel = 'medium'; // 'low' | 'medium' | 'high'
  const WPP_I18N = window.WPP_I18N || { locales: [], presets: {}, ui: {}, placeholders: {}, messages: {} };

  function resolveInitialLang() {
    const raw = (navigator.language || 'zh-CN').toLowerCase();
    if (raw.startsWith('zh')) {
      return raw.includes('tw') || raw.includes('hk') || raw.includes('mo') || raw.includes('hant')
        ? 'zh-TW'
        : 'zh-CN';
    }
    if (raw.startsWith('ja')) return 'ja';
    if (raw.startsWith('ko')) return 'ko';
    if (raw.startsWith('ru')) return 'ru';
    if (raw.startsWith('es')) return 'es';
    if (raw.startsWith('en')) return 'en';
    return 'zh-CN';
  }

  let currentLang = resolveInitialLang();
  let latestReleaseVer = '1.3.3';

  function getUiStr(key) {
    const pack = WPP_I18N.ui?.[currentLang] || WPP_I18N.ui?.['zh-CN'] || {};
    return pack[key] || WPP_I18N.ui?.en?.[key] || '';
  }

  function getPresetName(id) {
    const pack = WPP_I18N.presets?.[currentLang] || WPP_I18N.presets?.['zh-CN'] || {};
    return pack[id] || (PRESETS[id] ? (currentLang.startsWith('zh') ? PRESETS[id].nameZh : PRESETS[id].nameEn) : id);
  }

  const shaderColors = {
    curA: resolvedDark ? [0.04, 0.52, 1.0] : [0.0, 0.48, 1.0],
    curB: resolvedDark ? [0.32, 0.82, 1.0] : [0.35, 0.78, 0.98],
    tgtA: resolvedDark ? [0.04, 0.52, 1.0] : [0.0, 0.48, 1.0],
    tgtB: resolvedDark ? [0.32, 0.82, 1.0] : [0.35, 0.78, 0.98],
    curLight: resolvedDark ? 0.0 : 1.0,
    tgtLight: resolvedDark ? 0.0 : 1.0,
  };

  const root = document.documentElement;
  const themeWaveEl = document.getElementById('theme-wave');

  function detectPlatform() {
    const ua = navigator.userAgent || '';
    const isCoarseMobile = window.matchMedia('(pointer: coarse)').matches && window.innerWidth <= 900;
    if (/iPhone|iPad|iPod|Android|Mobile|HarmonyOS|MicroMessenger|Phone/i.test(ua) || isCoarseMobile) {
      return 'mobile';
    }
    return 'desktop';
  }

  function applyPlatformUI() {
    root.dataset.platform = detectPlatform();
  }

  function resolveThemeDark(mode) {
    if (mode === 'system') return systemDarkQuery.matches;
    return mode === 'dark';
  }

  function triggerRadialWave(x, y) {
    if (!themeWaveEl) return;
    themeWaveEl.style.setProperty('--wave-x', `${x}px`);
    themeWaveEl.style.setProperty('--wave-y', `${y}px`);
    themeWaveEl.classList.remove('animating');
    void themeWaveEl.offsetWidth;
    themeWaveEl.classList.add('animating');
  }

  function applyMaterial() {
    // 1. In-App UI Material (关闭 / 玻璃 / 模糊) -> controls cards, panels, pills, popovers, dropdowns
    let surfaceAlpha = 0.54;
    let elevatedAlpha = 0.64;
    let blurPx = 22;
    let saturatePct = 155;
    let glassSheen = 'none';

    if (materialMode === 'off') {
      surfaceAlpha = 1.0;
      elevatedAlpha = 1.0;
      blurPx = 0;
      saturatePct = 100;
      glassSheen = 'none';
    } else if (materialMode === 'transparent') {
      // 玻璃 (Glass): crystal-clear translucent glass with diagonal specular highlight & ZERO blur
      const map = resolvedDark
        ? { low: [0.64, 0.72], medium: [0.46, 0.54], high: [0.28, 0.38] }
        : { low: [0.70, 0.78], medium: [0.52, 0.60], high: [0.34, 0.44] };
      [surfaceAlpha, elevatedAlpha] = map[materialLevel] || map.medium;
      blurPx = 0;
      saturatePct = 100;
      glassSheen = resolvedDark
        ? 'linear-gradient(135deg, rgba(255, 255, 255, 0.13) 0%, rgba(255, 255, 255, 0.02) 46%, rgba(255, 255, 255, 0.06) 100%)'
        : 'linear-gradient(135deg, rgba(255, 255, 255, 0.62) 0%, rgba(255, 255, 255, 0.10) 48%, rgba(255, 255, 255, 0.32) 100%)';
    } else {
      // 模糊 (Blur): frosted Gaussian blur + subtle top sheen
      const map = resolvedDark
        ? { low: [0.70, 0.78, 12, 135], medium: [0.54, 0.64, 22, 155], high: [0.40, 0.50, 34, 175] }
        : { low: [0.74, 0.82, 12, 135], medium: [0.60, 0.68, 22, 155], high: [0.46, 0.56, 34, 175] };
      [surfaceAlpha, elevatedAlpha, blurPx, saturatePct] = map[materialLevel] || map.medium;
      glassSheen = resolvedDark
        ? 'linear-gradient(180deg, rgba(255, 255, 255, 0.06) 0%, transparent 45%)'
        : 'linear-gradient(180deg, rgba(255, 255, 255, 0.44) 0%, transparent 45%)';
    }

    // 2. Window Material (关闭 / 云母 / 亚克力) -> controls outer .app-window frame independently
    let winAlpha = 0.56;
    let winBlurPx = 28;
    let winSaturatePct = 185;
    if (winMaterialMode === 'off') {
      winAlpha = 1.0;
      winBlurPx = 0;
      winSaturatePct = 100;
    } else if (winMaterialMode === 'mica') {
      winAlpha = resolvedDark ? 0.84 : 0.88;
      winBlurPx = 42;
      winSaturatePct = 135;
    } else {
      winAlpha = resolvedDark ? 0.54 : 0.58;
      winBlurPx = 26;
      winSaturatePct = 185;
    }

    root.setAttribute('data-win-material', winMaterialMode);
    root.setAttribute('data-material', materialMode);
    root.setAttribute('data-material-level', materialLevel);
    root.style.setProperty('--surface-alpha', String(surfaceAlpha));
    root.style.setProperty('--elevated-alpha', String(elevatedAlpha));
    root.style.setProperty('--glass-blur', `${blurPx}px`);
    root.style.setProperty('--glass-saturate', `${saturatePct}%`);
    root.style.setProperty('--glass-sheen', glassSheen);
    root.style.setProperty('--win-alpha', String(winAlpha));
    root.style.setProperty('--win-blur', `${winBlurPx}px`);
    root.style.setProperty('--win-saturate', `${winSaturatePct}%`);

    // Sync real ThemePage material collapse UI
    const collapse = document.getElementById('material-level-collapse');
    const levelLabel = document.getElementById('material-level-label');
    collapse?.classList.toggle('is-open', materialMode !== 'off');
    if (levelLabel) {
      if (materialMode === 'transparent') {
        levelLabel.textContent = getUiStr('glass') || '玻璃';
      } else {
        levelLabel.textContent = getUiStr('blur') || '模糊';
      }
    }

    document.querySelectorAll('[data-win-mat]').forEach((btn) => {
      const active = btn.dataset.winMat === winMaterialMode;
      btn.classList.toggle('active', active);
      btn.classList.toggle('app-capsule-btn--solid', active);
    });
    document.querySelectorAll('[data-mat-mode]').forEach((btn) => {
      const active = btn.dataset.matMode === materialMode;
      btn.classList.toggle('active', active);
      btn.classList.toggle('app-capsule-btn--solid', active);
    });
    document.querySelectorAll('[data-mat-level]').forEach((btn) => {
      const active = btn.dataset.matLevel === materialLevel;
      btn.classList.toggle('active', active);
      btn.classList.toggle('app-capsule-btn--solid', active);
    });
  }

  function commitThemeVisuals(presetId, nextAppearance, snapShader) {
    currentPreset = PRESETS[presetId] ? presetId : 'azure';
    appearanceMode = nextAppearance || appearanceMode;
    resolvedDark = resolveThemeDark(appearanceMode);

    const modeKey = resolvedDark ? 'dark' : 'light';
    const pal = PRESETS[currentPreset][modeKey];

    root.setAttribute('data-theme', modeKey);
    root.setAttribute('data-preset', currentPreset);
    root.style.setProperty('--accent', pal.accent);
    root.style.setProperty('--accent-rgb', pal.rgb);
    root.style.setProperty('--accent-soft', pal.soft);
    root.style.setProperty('--glow-a', pal.glowA);
    root.style.setProperty('--glow-b', pal.glowB);

    shaderColors.tgtA = [...pal.shaderA];
    shaderColors.tgtB = [...pal.shaderB];
    shaderColors.tgtLight = resolvedDark ? 0.0 : 1.0;

    if (snapShader) {
      shaderColors.curA = [...pal.shaderA];
      shaderColors.curB = [...pal.shaderB];
      shaderColors.curLight = shaderColors.tgtLight;
      window.__wppRenderShaderNow?.();
    }

    // Sync real preset cards
    document.querySelectorAll('.real-preset-card').forEach((card) => {
      const id = card.dataset.presetId;
      card.classList.toggle('is-selected', id === currentPreset);
      const preview = card.querySelector('.preset-preview');
      if (preview && PRESETS[id]) {
        preview.style.background = PRESETS[id][modeKey].swatch;
      }
      const nameEl = card.querySelector('.preset-card-name');
      if (nameEl && PRESETS[id]) {
        nameEl.textContent = getPresetName(id);
      }
    });

    // Sync Appearance CapsuleTabs & Moon/Sun row icon
    document.querySelectorAll('[data-appearance]').forEach((btn) => {
      const active = btn.dataset.appearance === appearanceMode;
      btn.classList.toggle('active', active);
      btn.classList.toggle('app-capsule-btn--solid', active);
    });
    const appIcon = document.getElementById('appearance-row-icon');
    if (appIcon) {
      appIcon.innerHTML = resolvedDark
        ? '<path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"/>'
        : '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>';
    }

    applyMaterial();
  }

  let activeViewTransition = null;

  function applyTheme(presetId, nextAppearance, origin) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!origin || reduced) {
      commitThemeVisuals(presetId, nextAppearance, false);
      return;
    }

    // Use real GPU circular View Transition wave so Light/Dark & Preset colors genuinely sweep across the whole page!
    if (typeof document.startViewTransition === 'function') {
      try {
        activeViewTransition?.skipTransition?.();
      } catch {
        // Ignore
      }

      const x = Math.round(origin.x);
      const y = Math.round(origin.y);
      const maxR = Math.ceil(
        Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
      );

      const vt = document.startViewTransition(() => {
        commitThemeVisuals(presetId, nextAppearance, true);
      });
      activeViewTransition = vt;

      vt.ready.then(() => {
        root.animate(
          {
            clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxR}px at ${x}px ${y}px)`],
          },
          {
            duration: 620,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      }).catch(() => {});

      vt.finished.finally(() => {
        if (activeViewTransition === vt) activeViewTransition = null;
      });
      return;
    }

    // Fallback for browsers without View Transitions API
    commitThemeVisuals(presetId, nextAppearance, false);
    triggerRadialWave(origin.x, origin.y);
  }

  function buildRealPresetGrid() {
    const grid = document.getElementById('real-preset-grid');
    if (!grid) return;
    grid.innerHTML = '';

    const modeKey = resolvedDark ? 'dark' : 'light';
    Object.entries(PRESETS).forEach(([id, preset]) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'real-preset-card' + (id === currentPreset ? ' is-selected' : '');
      card.dataset.presetId = id;
      card.innerHTML = `
        <div class="preset-preview" style="background:${preset[modeKey].swatch}">
          <div class="preset-preview-dots"><span></span><span></span><span></span></div>
          <div class="preset-preview-bar"></div>
        </div>
        <div class="preset-card-footer">
          <span class="preset-card-name">${getPresetName(id)}</span>
          <span class="preset-check">✓</span>
        </div>
      `;

      card.addEventListener('click', () => {
        const rect = card.getBoundingClientRect();
        applyTheme(id, appearanceMode, {
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        });
      });

      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const x = (e.clientX - r.left) / r.width - 0.5;
        const y = (e.clientY - r.top) / r.height - 0.5;
        card.style.transform = `perspective(520px) rotateX(${(-y * 10).toFixed(1)}deg) rotateY(${(x * 10).toFixed(1)}deg) translateY(-2px)`;
      });
      card.addEventListener('pointerleave', () => {
        card.style.transform = '';
      });

      grid.appendChild(card);
    });
  }

  document.querySelectorAll('[data-appearance]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      applyTheme(currentPreset, btn.dataset.appearance, { x: e.clientX, y: e.clientY });
    });
  });

  document.getElementById('toggle-win-transitions')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    const next = !btn.classList.contains('is-on');
    btn.classList.toggle('is-on', next);
    btn.setAttribute('aria-checked', String(next));
  });

  document.querySelectorAll('[data-win-mat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      winMaterialMode = btn.dataset.winMat || 'acrylic';
      applyMaterial();
    });
  });

  document.querySelectorAll('[data-mat-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      materialMode = btn.dataset.matMode || 'blur';
      applyMaterial();
    });
  });

  document.querySelectorAll('[data-mat-level]').forEach((btn) => {
    btn.addEventListener('click', () => {
      materialLevel = btn.dataset.matLevel || 'medium';
      applyMaterial();
    });
  });

  systemDarkQuery.addEventListener('change', () => {
    if (appearanceMode === 'system') applyTheme(currentPreset, 'system');
  });

  /* ==================== 2. SMART NAVBAR (NO DUPLICATE CONTROLS IN VIEWPORT) ==================== */
  function initSmartNavbar() {
    const navbar = document.getElementById('navbar');
    const heroCta = document.getElementById('hero-cta-sentinel');
    const downloadSec = document.getElementById('download');
    if (!navbar || !heroCta) return;

    let heroVisible = true;
    let downloadVisible = false;

    function syncNavVisibility() {
      const glideTarget = window.__wppNavGlideTarget || null;
      const keepOpenDuringNavGlide =
        Boolean(glideTarget) && glideTarget !== 'top' && glideTarget !== 'download';
      const isDesktop = window.innerWidth >= 769 && window.innerHeight >= 600;
      const pastHero = isDesktop && typeof window.__wppGetShowcaseY === 'function'
        ? window.scrollY >= Math.max(70, window.__wppGetShowcaseY() * 0.55)
        : (!heroVisible && window.scrollY > 120);
      const dlRect = downloadSec ? downloadSec.getBoundingClientRect() : null;
      const dlInView = Boolean(
        dlRect &&
          dlRect.height > 0 &&
          dlRect.top < window.innerHeight * 0.92 &&
          dlRect.bottom > window.innerHeight * 0.08
      );
      const show = keepOpenDuringNavGlide ? true : (pastHero && !dlInView);
      navbar.classList.toggle('is-visible', show);
      navbar.setAttribute('aria-hidden', String(!show));
    }

    window.__wppSyncNavVisibility = syncNavVisibility;

    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.target === heroCta) heroVisible = entry.isIntersecting;
          if (entry.target === downloadSec) downloadVisible = entry.isIntersecting;
        });
        syncNavVisibility();
      },
      { threshold: 0.08 }
    );

    io.observe(heroCta);
    if (downloadSec) io.observe(downloadSec);
    window.addEventListener('scroll', syncNavVisibility, { passive: true });
    syncNavVisibility();
  }

  /* ==================== 3. WEBGL2 LIQUID GLASS SHADER ==================== */
  function initLiquidShader() {
    const canvas = document.getElementById('liquid-canvas');
    if (!canvas) return;
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' })
      || canvas.getContext('webgl', { antialias: false, alpha: false });
    if (!gl) return;

    const vsSource = `
      attribute vec2 a_pos;
      void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
    `;

    const fsSource = `
      precision mediump float;
      uniform vec2 u_res;
      uniform float u_time;
      uniform vec2 u_mouse;
      uniform float u_scroll;
      uniform vec3 u_colA;
      uniform vec3 u_colB;
      uniform float u_light;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          v += a * noise(p);
          p = rot * p * 1.95 + vec2(1.7, 2.3);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_res.xy;
        vec2 p = (gl_FragCoord.xy - 0.5 * u_res.xy) / min(u_res.x, u_res.y);

        float t = u_time * 0.13;
        p += (u_mouse - 0.5) * 0.16;
        p.y -= u_scroll * 0.30;

        vec2 q = vec2(fbm(p * 1.3 + vec2(t, t * 0.6)), fbm(p * 1.3 + vec2(-t * 0.5, t * 0.8)));
        float f = fbm(p * 1.65 + 1.4 * q + vec2(t * 0.35, -t * 0.25));

        float ribbon = smoothstep(0.34, 0.78, f);
        float caustic = pow(clamp(sin(f * 6.0 + p.x * 1.6 - t * 1.8) * 0.5 + 0.5, 0.0, 1.0), 4.8);

        vec3 darkBase = vec3(0.028, 0.036, 0.056);
        vec3 lightBase = vec3(0.955, 0.966, 0.988);
        vec3 base = mix(darkBase, lightBase, u_light);

        vec3 tint = mix(u_colA, u_colB, clamp(q.x * 1.2, 0.0, 1.0));
        vec3 col = mix(base, tint, ribbon * mix(0.24, 0.10, u_light));
        col += tint * caustic * mix(0.15, 0.08, u_light);

        float vig = 1.0 - smoothstep(0.45, 1.38, length(uv - 0.5) * 1.35);
        col = mix(base, col, mix(0.68, 1.0, vig));
        gl_FragColor = vec4(col, 1.0);
      }
    `;

    function compile(type, src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return gl.getShaderParameter(sh, gl.COMPILE_STATUS) ? sh : null;
    }

    const vs = compile(gl.VERTEX_SHADER, vsSource);
    const fs = compile(gl.FRAGMENT_SHADER, fsSource);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;

    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(prog, 'a_pos');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, 'u_res');
    const uTime = gl.getUniformLocation(prog, 'u_time');
    const uMouse = gl.getUniformLocation(prog, 'u_mouse');
    const uScroll = gl.getUniformLocation(prog, 'u_scroll');
    const uColA = gl.getUniformLocation(prog, 'u_colA');
    const uColB = gl.getUniformLocation(prog, 'u_colB');
    const uLight = gl.getUniformLocation(prog, 'u_light');

    const pointer = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    window.addEventListener('pointermove', (e) => {
      pointer.tx = e.clientX / Math.max(1, window.innerWidth);
      pointer.ty = 1.0 - e.clientY / Math.max(1, window.innerHeight);
    }, { passive: true });

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.35);
      canvas.width = Math.floor(window.innerWidth * dpr * 0.62);
      canvas.height = Math.floor(window.innerHeight * dpr * 0.62);
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    resize();
    window.addEventListener('resize', resize, { passive: true });

    const start = performance.now();
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lastTime = 0;

    function drawFrame(now) {
      const t = reducedMotion ? 1.4 : (now - start) * 0.001;
      lastTime = now;
      pointer.x += (pointer.tx - pointer.x) * 0.05;
      pointer.y += (pointer.ty - pointer.y) * 0.05;

      for (let i = 0; i < 3; i++) {
        shaderColors.curA[i] += (shaderColors.tgtA[i] - shaderColors.curA[i]) * 0.06;
        shaderColors.curB[i] += (shaderColors.tgtB[i] - shaderColors.curB[i]) * 0.06;
      }
      shaderColors.curLight += (shaderColors.tgtLight - shaderColors.curLight) * 0.08;

      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, t);
      gl.uniform2f(uMouse, pointer.x, pointer.y);
      gl.uniform1f(uScroll, window.scrollY / maxScroll);
      gl.uniform3fv(uColA, shaderColors.curA);
      gl.uniform3fv(uColB, shaderColors.curB);
      gl.uniform1f(uLight, shaderColors.curLight);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }

    // Allows instant synchronous redraw inside View Transition capture for seamless wave sweep
    window.__wppRenderShaderNow = () => drawFrame(lastTime || performance.now());

    function frame(now) {
      drawFrame(now);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ==================== 4. HERO 3D DISPLAY & AUTHENTIC HOME GRID ==================== */
  const MOCK_ITEMS = [
    { id: '1', kind: 'video', title: 'Aurora Horizon', art: 'art-aurora', recent: 1, date: 6, adult: false },
    { id: '2', kind: 'video', title: 'Neon Rain Tokyo', art: 'art-cyber', recent: 2, date: 5, adult: false },
    { id: '3', kind: 'video', title: 'Liquid Tide Calm', art: 'art-ocean', recent: 3, date: 3, adult: false },
    { id: '4', kind: 'video', title: 'Sakura Dusk Breeze', art: 'art-sakura', recent: 4, date: 4, adult: true },
    { id: '5', kind: 'video', title: 'Midnight Prism', art: 'art-prism', recent: 5, date: 2, adult: true },
    { id: '6', kind: 'video', title: 'Alpine Dawn Mist', art: 'art-alpine', recent: 6, date: 1, adult: false },
    { id: '7', kind: 'image', title: 'Glacier Glass 5K', art: 'art-alpine', recent: 1, date: 6, adult: false },
    { id: '8', kind: 'image', title: 'Cyber Alley Still', art: 'art-cyber', recent: 2, date: 4, adult: false },
    { id: '9', kind: 'image', title: 'Polaris Light', art: 'art-aurora', recent: 3, date: 5, adult: false },
    { id: '10', kind: 'image', title: 'Sakura Reflection', art: 'art-sakura', recent: 4, date: 3, adult: true },
    { id: '11', kind: 'image', title: 'Deep Sea Glass', art: 'art-ocean', recent: 5, date: 2, adult: false },
    { id: '12', kind: 'image', title: 'Refracted Spectrum', art: 'art-prism', recent: 6, date: 1, adult: true },
  ];

  function initHero3DAndHomeMockup() {
    const stageWrap = document.getElementById('hero-stage-wrap');
    const stage3d = document.getElementById('hero-stage-3d');
    const glare = document.getElementById('display-glare');
    const heroIcon = document.getElementById('hero-icon-3d');

    let hoverRx = 0;
    let hoverRy = 0;

    const heroCopy = document.querySelector('.hero-copy');

    function getShowcaseCenterScrollY() {
      if (!stageWrap) return window.innerHeight * 0.60;
      const rect = stageWrap.getBoundingClientRect();
      const docTop = rect.top + window.scrollY;
      const navClearance = 78;
      const availH = window.innerHeight - navClearance;
      const centeredTopOffset = Math.max(0, (availH - rect.height) / 2);
      return Math.max(0, docTop - navClearance - centeredTopOffset);
    }

    // Expose exact vertical-center scroll target for Page 2 (#showcase)
    window.__wppGetShowcaseY = getShowcaseCenterScrollY;

    function updateStage() {
      if (!stage3d || !stageWrap) return;
      const targetY = getShowcaseCenterScrollY();
      const t = Math.min(1, Math.max(0, window.scrollY / Math.max(1, targetY)));
      const baseRx = (1 - t) * 5.5;
      const rx = baseRx + hoverRx;
      const ry = hoverRy;

      // Clear transform to 'none' when resting flat so Chromium renders razor-sharp native subpixel text!
      if (Math.abs(rx) < 0.08 && Math.abs(ry) < 0.08) {
        stage3d.style.transform = 'none';
      } else {
        stage3d.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      }

      // Smoothly fade Hero copy out completely before top navbar appears on Page 2
      if (heroCopy && window.innerWidth >= 769 && window.innerHeight >= 600) {
        const fade = Math.max(0, 1 - t * 1.9);
        heroCopy.style.opacity = fade.toFixed(3);
        heroCopy.style.pointerEvents = fade < 0.05 ? 'none' : '';
        heroCopy.style.transform = `translate3d(0, ${(-t * 28).toFixed(1)}px, 0)`;
      } else if (heroCopy) {
        heroCopy.style.opacity = '';
        heroCopy.style.pointerEvents = '';
        heroCopy.style.transform = '';
      }
    }

    if (stageWrap && stage3d) {
      window.addEventListener('resize', updateStage, { passive: true });
      stageWrap.addEventListener('pointermove', (e) => {
        const rect = stageWrap.getBoundingClientRect();
        const nx = (e.clientX - rect.left) / rect.width - 0.5;
        const ny = (e.clientY - rect.top) / rect.height - 0.5;
        hoverRy = nx * 6.5;
        hoverRx = -ny * 4.5;
        if (glare) {
          glare.style.setProperty('--glare-x', `${(nx + 0.5) * 100}%`);
          glare.style.setProperty('--glare-y', `${(ny + 0.5) * 100}%`);
        }
        updateStage();
      });
      stageWrap.addEventListener('pointerleave', () => {
        hoverRx = 0;
        hoverRy = 0;
        updateStage();
      });
      window.addEventListener('scroll', updateStage, { passive: true });
      updateStage();
    }

    if (heroIcon) {
      window.addEventListener('pointermove', (e) => {
        if (window.scrollY > 360) return;
        const nx = (e.clientX / window.innerWidth - 0.5) * 16;
        const ny = (e.clientY / window.innerHeight - 0.5) * -16;
        heroIcon.style.transform = `perspective(500px) rotateX(${ny.toFixed(1)}deg) rotateY(${nx.toFixed(1)}deg)`;
      }, { passive: true });
    }

    // Authentic HomePage State
    let activeMediaTab = 'video';
    let sortBy = 'recent';
    let sortOrder = 'asc';
    let showSafe = true;
    let showAdult = true;
    let query = '';

    const grid = document.getElementById('mock-home-grid');
    const mediaTabs = document.querySelectorAll('[data-media-tab]');
    const tabThumb = document.getElementById('home-tab-thumb');

    function syncMediaThumb(activeBtn) {
      if (!tabThumb || !activeBtn) return;
      tabThumb.style.width = `${activeBtn.offsetWidth}px`;
      tabThumb.style.transform = `translateX(${activeBtn.offsetLeft - 3}px)`;
    }

    function renderHomeGrid() {
      if (!grid) return;
      let list = MOCK_ITEMS.filter((item) => item.kind === activeMediaTab);
      list = list.filter((item) => (item.adult ? showAdult : showSafe));
      if (query) {
        const q = query.toLowerCase();
        list = list.filter((item) => item.title.toLowerCase().includes(q));
      }

      list.sort((a, b) => {
        let cmp = 0;
        if (sortBy === 'recent') cmp = a.recent - b.recent;
        else if (sortBy === 'name') cmp = a.title.localeCompare(b.title);
        else cmp = b.date - a.date;
        return sortOrder === 'asc' ? cmp : -cmp;
      });

      const iconSvg = activeMediaTab === 'video'
        ? '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="2.18"/><line x1="7" y1="2" x2="7" y2="22"/><line x1="17" y1="2" x2="17" y2="22"/><line x1="2" y1="12" x2="22" y2="12"/></svg>'
        : '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>';

      grid.innerHTML = '';
      list.slice(0, 6).forEach((item) => {
        const card = document.createElement('div');
        card.className = 'media-card';
        card.innerHTML = `
          <div class="media-thumb-wrap ${item.art}">
            ${item.kind === 'video' ? '<div class="media-play-circle"><svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" style="margin-left:2px"><polygon points="5 3 19 12 5 21 5 3"/></svg></div>' : ''}
          </div>
          <div class="media-card-footer">
            ${iconSvg}
            <span class="media-card-title">${item.title}</span>
          </div>
        `;
        card.addEventListener('pointermove', (e) => {
          const r = card.getBoundingClientRect();
          const x = (e.clientX - r.left) / r.width - 0.5;
          const y = (e.clientY - r.top) / r.height - 0.5;
          card.style.transform = `perspective(420px) rotateX(${(-y * 10).toFixed(1)}deg) rotateY(${(x * 10).toFixed(1)}deg)`;
        });
        card.addEventListener('pointerleave', () => { card.style.transform = ''; });
        card.addEventListener('click', () => {
          const titleEl = document.querySelector('.app-player-title');
          if (titleEl) titleEl.textContent = item.title;
          document.getElementById('player')?.scrollIntoView({ behavior: 'smooth' });
        });
        grid.appendChild(card);
      });
    }

    mediaTabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMediaTab = btn.dataset.mediaTab || 'video';
        mediaTabs.forEach((b) => b.classList.toggle('active', b === btn));
        syncMediaThumb(btn);
        renderHomeGrid();
      });
    });

    // Search Pill
    const searchPill = document.getElementById('mock-search-pill');
    const searchBtn = document.getElementById('mock-search-btn');
    const searchInput = document.getElementById('mock-search-input');
    searchBtn?.addEventListener('click', () => {
      searchPill?.classList.add('is-open');
      searchInput?.focus();
    });
    searchInput?.addEventListener('input', () => {
      query = searchInput.value.trim();
      renderHomeGrid();
    });
    searchInput?.addEventListener('blur', () => {
      if (!searchInput.value.trim()) searchPill?.classList.remove('is-open');
    });

    // Sort Popover (with 280ms hover delay matching real TitleBar.tsx!)
    const sortWrap = document.getElementById('mock-sort-wrap');
    const sortBtn = document.getElementById('mock-sort-btn');
    const sortPop = document.getElementById('mock-sort-popover');
    let openTimer = null;
    let closeTimer = null;

    function setSortOpen(v) {
      sortPop?.classList.toggle('is-open', v);
      sortBtn?.classList.toggle('is-active', v);
    }

    sortWrap?.addEventListener('mouseenter', () => {
      clearTimeout(closeTimer);
      if (!sortPop?.classList.contains('is-open')) {
        openTimer = setTimeout(() => setSortOpen(true), 280);
      }
    });
    sortWrap?.addEventListener('mouseleave', () => {
      clearTimeout(openTimer);
      closeTimer = setTimeout(() => setSortOpen(false), 180);
    });
    sortBtn?.addEventListener('click', () => {
      clearTimeout(openTimer);
      clearTimeout(closeTimer);
      setSortOpen(!sortPop?.classList.contains('is-open'));
    });

    sortPop?.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.sortOrder) {
        sortOrder = btn.dataset.sortOrder;
        sortPop.querySelectorAll('[data-sort-order]').forEach((b) => b.classList.toggle('is-selected', b.dataset.sortOrder === sortOrder));
      } else if (btn.dataset.sortBy) {
        sortBy = btn.dataset.sortBy;
        sortPop.querySelectorAll('[data-sort-by]').forEach((b) => b.classList.toggle('is-selected', b.dataset.sortBy === sortBy));
      } else if (btn.dataset.filterToggle === 'safe') {
        if (showSafe && !showAdult) { showSafe = false; showAdult = true; }
        else showSafe = !showSafe;
        sortPop.querySelector('[data-filter-toggle="safe"]')?.classList.toggle('is-selected', showSafe);
        sortPop.querySelector('[data-filter-toggle="adult"]')?.classList.toggle('is-selected', showAdult);
      } else if (btn.dataset.filterToggle === 'adult') {
        if (showAdult && !showSafe) { showAdult = false; showSafe = true; }
        else showAdult = !showAdult;
        sortPop.querySelector('[data-filter-toggle="safe"]')?.classList.toggle('is-selected', showSafe);
        sortPop.querySelector('[data-filter-toggle="adult"]')?.classList.toggle('is-selected', showAdult);
      }
      renderHomeGrid();
    });

    // Refresh spin
    const refreshBtn = document.getElementById('mock-refresh-btn');
    refreshBtn?.addEventListener('click', () => {
      const svg = refreshBtn.querySelector('svg');
      if (!svg) return;
      svg.style.transition = 'transform 600ms var(--ease-apple)';
      svg.style.transform = 'rotate(360deg)';
      setTimeout(() => {
        svg.style.transition = 'none';
        svg.style.transform = 'none';
      }, 620);
    });

    renderHomeGrid();
    requestAnimationFrame(() => syncMediaThumb(document.querySelector('[data-media-tab].active')));
    window.addEventListener('resize', () => syncMediaThumb(document.querySelector('[data-media-tab].active')));
  }

  /* ==================== 5. 1:1 PLAYER PAGE CAPSULE ENGINE ==================== */
  function initPlayerDemo() {
    const canvas = document.getElementById('player-wave-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const playBtn = document.getElementById('player-play-btn');
    const iconPause = document.getElementById('play-icon-pause');
    const iconPlay = document.getElementById('play-icon-play');
    const rateWrap = document.getElementById('player-rate-wrap');
    const rateBtn = document.getElementById('player-rate-btn');
    const rateOpts = Array.from(document.querySelectorAll('.real-rate-opt'));
    const pinBtn = document.getElementById('player-pin-btn');
    const miniBtn = document.getElementById('player-mini-btn');
    const detailsBtn = document.getElementById('player-details-btn');
    const track = document.getElementById('player-track');
    const fill = document.getElementById('player-progress-fill');
    const thumb = document.getElementById('player-progress-thumb');
    const waveClipRect = document.getElementById('demo-wave-clip-rect');
    const curTimeEl = document.getElementById('player-time-cur');
    const statusPill = document.getElementById('player-status-pill');
    const boostChevrons = document.getElementById('player-boost-chevrons');
    const statusText = document.getElementById('player-status-text');
    const ccWrap = document.getElementById('player-cc-wrap');
    const ccBtn = document.getElementById('player-cc-btn');
    const ccRegenBtn = document.getElementById('player-cc-regen');
    const ccProgressEl = document.getElementById('player-cc-progress');
    const ccTransRow = document.getElementById('player-cc-trans-row');
    const ccAsrPct = document.getElementById('player-cc-asr-pct');
    const ccAsrFill = document.getElementById('player-cc-asr-fill');
    const ccTransPct = document.getElementById('player-cc-trans-pct');
    const ccTransFill = document.getElementById('player-cc-trans-fill');
    const ccLangSection = document.getElementById('player-cc-lang-section');
    const ccLangChips = Array.from(document.querySelectorAll('.real-cc-lang-chip'));
    const ccOpts = Array.from(document.querySelectorAll('.real-cc-opt'));
    const subOverlay = document.getElementById('player-subtitle-overlay');
    const subPrimaryEl = document.getElementById('player-sub-primary');
    const subSecondaryEl = document.getElementById('player-sub-secondary');

    const DEMO_CUES = [
      {
        start: 0,
        end: 11,
        orig: '真夜中の地平線を、静かなオーロラが流れていく。',
        trans: {
          'zh-CN': '午夜的地平线上，极光正悄然流淌。',
          'zh-TW': '午夜的地平線上，極光正悄然流淌。',
          en: 'Across the midnight horizon, the aurora quietly flows.',
          ja: 'Across the midnight horizon, the aurora quietly flows.',
          ko: '한밤중 지평선 위로 오로라가 고요히 흐릅니다.',
          ru: 'Над полуночным горизонтом тихо струится сияние.',
          es: 'Sobre el horizonte de medianoche, la aurora fluye en silencio.',
        },
      },
      {
        start: 11,
        end: 21,
        orig: 'Whisper と Qwen2.5 が、すべてオフラインで字幕を生成。',
        trans: {
          'zh-CN': 'Whisper 与 Qwen2.5 纯离线本地识别并翻译双语字幕。',
          'zh-TW': 'Whisper 與 Qwen2.5 純離線本地辨識並翻譯雙語字幕。',
          en: 'Whisper & Qwen2.5 recognize and translate subtitles 100% offline.',
          ja: 'Whisper & Qwen2.5 recognize and translate subtitles 100% offline.',
          ko: 'Whisper와 Qwen2.5가 100% 오프라인으로 자막을 인식하고 번역합니다.',
          ru: 'Whisper и Qwen2.5 распознают и переводят субтитры полностью офлайн.',
          es: 'Whisper y Qwen2.5 reconocen y traducen subtítulos 100% sin conexión.',
        },
      },
      {
        start: 21,
        end: 32,
        orig: '高精細モデルと軽量モデルを GPU に合わせて自動切替。',
        trans: {
          'zh-CN': '高精度与轻量双档模型按显卡自适应切换，闲时后台自动生成。',
          'zh-TW': '高精度與輕量雙檔模型依顯卡自適應切換，閒時背景自動產生。',
          en: 'Auto-switches Quality & Fast models to your GPU, plus idle batch gen.',
          ja: 'Auto-switches Quality & Fast models to your GPU, plus idle batch gen.',
          ko: 'GPU에 맞춰 고정밀·경량 모델을 자동 전환하고 유휴 시 일괄 생성합니다.',
          ru: 'Автовыбор точной или лёгкой модели под GPU и фоновая генерация в простое.',
          es: 'Cambia entre modelo preciso y ligero según tu GPU y genera en reposo.',
        },
      },
      {
        start: 32,
        end: 43,
        orig: 'キャッシュは秒で読み込み、元の動画が消えたら自動整理。',
        trans: {
          'zh-CN': '整片结果缓存秒开复用，视频删除时临时字幕也会自动清理。',
          'zh-TW': '整片結果快取秒開複用，影片刪除時暫存字幕也會自動清理。',
          en: 'Instant cached reuse — and auto-cleans if the source video is deleted.',
          ja: 'Instant cached reuse — and auto-cleans if the source video is deleted.',
          ko: '캐시로 즉시 재사용하며 원본 영상이 삭제되면 자동으로 정리됩니다.',
          ru: 'Мгновенная загрузка из кеша и автоочистка при удалении исходного видео.',
          es: 'Reutilización instantánea en caché y limpieza automática al borrar el video.',
        },
      },
    ];

    const RATES = [3, 2, 1.5, 1.25, 1, 0.75, 0.5];
    let currentRate = 1;
    let ratePinned = false;
    let rateSuppressed = false;
    let subMode = 'bilingual';
    let lastActiveSubMode = 'bilingual';
    let subSourceLang = 'auto';
    let ccRegenTimer = null;
    let ccPinned = false;
    let ccSuppressed = false;
    let lastCueRenderKey = '';
    let playing = true;
    let isPinned = false;
    let canvasHoldSpeed = 0; // 0 | 2 | 3 (long-press video area -> shows ▶▶ 倍速中)
    let phase = 0;
    let progress = 0.28;
    let hudTimer = null;
    let canvasPressTimer = null;
    let canvasHoldTriggered = false;

    // Real Wallpaper++ long-press screen rule: 2x normally; 3x when rate is 2x; 2x when rate is 3x
    function getCanvasHoldSpeed() {
      return currentRate === 2 ? 3 : 2;
    }

    function showStatus(text, isBoost = false) {
      if (!statusPill || !statusText) return;
      clearTimeout(hudTimer);
      statusText.textContent = text;
      if (boostChevrons) boostChevrons.style.display = isBoost ? 'inline-flex' : 'none';
      statusPill.classList.add('is-visible');
      if (!isBoost) {
        hudTimer = setTimeout(() => statusPill.classList.remove('is-visible'), 1100);
      }
    }

    function hideBoostStatus() {
      if (!statusPill) return;
      if (boostChevrons) boostChevrons.style.display = 'none';
      statusPill.classList.remove('is-visible');
    }

    function togglePlay() {
      playing = !playing;
      if (iconPause) iconPause.style.display = playing ? 'block' : 'none';
      if (iconPlay) iconPlay.style.display = playing ? 'none' : 'block';
    }

    // Long-press on video canvas itself -> 2x/3x with ▶▶ 倍速中 HUD; quick click -> play/pause
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      canvasHoldTriggered = false;
      clearTimeout(canvasPressTimer);
      canvasPressTimer = setTimeout(() => {
        canvasHoldTriggered = true;
        canvasHoldSpeed = getCanvasHoldSpeed();
        showStatus(currentLang === 'en' ? 'Boosting' : '倍速中', true);
      }, 180);
    });

    function endCanvasHold(isClickRelease) {
      clearTimeout(canvasPressTimer);
      if (canvasHoldTriggered) {
        canvasHoldTriggered = false;
        canvasHoldSpeed = 0;
        hideBoostStatus();
      } else if (isClickRelease) {
        togglePlay();
      }
    }

    canvas.addEventListener('pointerup', () => endCanvasHold(true));
    canvas.addEventListener('pointerleave', () => endCanvasHold(false));
    canvas.addEventListener('pointercancel', () => endCanvasHold(false));
    window.addEventListener('pointerup', () => {
      if (canvasHoldTriggered) endCanvasHold(false);
    });

    pinBtn?.addEventListener('click', () => {
      isPinned = !isPinned;
      pinBtn.classList.toggle('is-pinned', isPinned);
      showStatus(
        isPinned
          ? (currentLang === 'en' ? 'Pinned on Top' : '已置顶窗口')
          : (currentLang === 'en' ? 'Unpinned' : '已取消置顶')
      );
    });

    miniBtn?.addEventListener('click', () => {
      showStatus(currentLang === 'en' ? 'Mini-Window · Auto-Hide on Leave' : '小窗画中画 · 支持移开自动隐藏');
    });

    detailsBtn?.addEventListener('click', () => {
      showStatus(currentLang === 'en' ? '4K 60fps · Workshop Metadata' : '4K 60fps · 创意工坊完整元数据');
    });

    function syncRatePopoverUI() {
      rateWrap?.classList.toggle('is-open', ratePinned);
      rateWrap?.classList.toggle('is-suppressed', rateSuppressed);
      rateOpts.forEach((opt) => {
        opt.classList.toggle('is-active', Math.abs(parseFloat(opt.dataset.rate || '1') - currentRate) < 0.01);
      });
    }

    rateWrap?.addEventListener('mouseleave', () => {
      rateSuppressed = false;
      syncRatePopoverUI();
    });

    rateBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ratePinned || !rateSuppressed) {
        ratePinned = false;
        rateSuppressed = true;
      } else {
        rateSuppressed = false;
        ratePinned = true;
      }
      syncRatePopoverUI();
    });

    rateOpts.forEach((opt) => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const r = parseFloat(opt.dataset.rate || '1');
        if (RATES.includes(r)) {
          currentRate = r;
          ratePinned = false;
          rateSuppressed = true;
          syncRatePopoverUI();
          showStatus(`${r}x`);
        }
      });
    });

    window.addEventListener('pointerdown', (e) => {
      if (ratePinned && rateWrap && !rateWrap.contains(e.target)) {
        ratePinned = false;
        syncRatePopoverUI();
      }
      if (ccPinned && ccWrap && !ccWrap.contains(e.target)) {
        ccPinned = false;
        syncCcPopoverUI();
      }
    });

    function syncCcPopoverUI() {
      const active = subMode !== 'off';
      const needTrans = subMode === 'bilingual' || subMode === 'translated';
      ccWrap?.classList.toggle('is-open', ccPinned);
      ccWrap?.classList.toggle('is-suppressed', ccSuppressed);
      ccBtn?.classList.toggle('real-cap-accent', active);
      ccBtn?.setAttribute('aria-pressed', String(active));
      if (ccRegenBtn) ccRegenBtn.style.display = active ? 'inline-flex' : 'none';
      if (ccProgressEl) ccProgressEl.style.display = active ? 'flex' : 'none';
      if (ccTransRow) ccTransRow.style.display = needTrans ? 'flex' : 'none';
      if (ccLangSection) ccLangSection.style.display = active ? 'flex' : 'none';
      ccOpts.forEach((opt) => {
        opt.classList.toggle('is-active', opt.dataset.subMode === subMode);
      });
      ccLangChips.forEach((chip) => {
        chip.classList.toggle('is-active', chip.dataset.subLang === subSourceLang);
      });
      lastCueRenderKey = '';
    }

    function runDemoCcRegen() {
      if (ccRegenTimer) {
        clearInterval(ccRegenTimer);
        ccRegenTimer = null;
      }
      let step = 0;
      ccRegenBtn?.classList.add('is-spinning');
      const applyPct = (asr, trans) => {
        if (ccAsrPct) ccAsrPct.textContent = `${asr}%`;
        if (ccAsrFill) ccAsrFill.style.width = `${asr}%`;
        if (ccTransPct) ccTransPct.textContent = `${trans}%`;
        if (ccTransFill) ccTransFill.style.width = `${trans}%`;
      };
      applyPct(8, 0);
      ccRegenTimer = setInterval(() => {
        step += 1;
        const asr = Math.min(100, step * 18);
        const trans = Math.min(100, Math.max(0, (step - 2) * 20));
        applyPct(asr, trans);
        if (asr >= 100 && trans >= 100) {
          clearInterval(ccRegenTimer);
          ccRegenTimer = null;
          ccRegenBtn?.classList.remove('is-spinning');
        }
      }, 150);
    }

    ccRegenBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      runDemoCcRegen();
    });

    ccLangChips.forEach((chip) => {
      chip.addEventListener('click', (e) => {
        e.stopPropagation();
        subSourceLang = chip.dataset.subLang || 'auto';
        syncCcPopoverUI();
      });
    });

    function updateSubtitleOverlay(sec) {
      if (!subOverlay || !subPrimaryEl || !subSecondaryEl) return;
      if (subMode === 'off') {
        subOverlay.classList.add('is-hidden');
        return;
      }
      const cue = DEMO_CUES.find((c) => sec >= c.start && sec < c.end) || DEMO_CUES[0];
      const key = `${subMode}|${currentLang}|${cue.start}`;
      if (key === lastCueRenderKey) return;
      lastCueRenderKey = key;
      const transText = cue.trans[currentLang] || cue.trans.en;
      subOverlay.classList.remove('is-hidden');
      if (subMode === 'original') {
        subPrimaryEl.textContent = cue.orig;
        subSecondaryEl.textContent = '';
        subSecondaryEl.style.display = 'none';
      } else if (subMode === 'translated') {
        subPrimaryEl.textContent = transText;
        subSecondaryEl.textContent = '';
        subSecondaryEl.style.display = 'none';
      } else {
        subPrimaryEl.textContent = transText;
        subSecondaryEl.textContent = cue.orig;
        subSecondaryEl.style.display = 'block';
      }
    }

    ccWrap?.addEventListener('mouseleave', () => {
      ccSuppressed = false;
      syncCcPopoverUI();
    });

    ccBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (subMode !== 'off') {
        lastActiveSubMode = subMode;
        subMode = 'off';
      } else {
        subMode = lastActiveSubMode || 'bilingual';
      }
      ccPinned = false;
      syncCcPopoverUI();
      updateSubtitleOverlay(progress * 42);
    });

    ccOpts.forEach((opt) => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        const mode = opt.dataset.subMode || 'bilingual';
        if (mode !== 'off') lastActiveSubMode = mode;
        subMode = mode;
        ccPinned = false;
        ccSuppressed = true;
        syncCcPopoverUI();
        updateSubtitleOverlay(progress * 42);
      });
    });

    syncCcPopoverUI();

    playBtn?.addEventListener('click', togglePlay);

    track?.addEventListener('click', (e) => {
      const r = track.getBoundingClientRect();
      progress = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    });

    let last = performance.now();
    function render(now) {
      const dt = Math.min(0.05, (now - last) * 0.001);
      last = now;

      const eff = canvasHoldSpeed !== 0 ? canvasHoldSpeed : (playing ? currentRate : 0);
      if (eff !== 0) {
        phase += dt * eff * 1.4;
        progress = (progress + dt * eff * 0.024 + 1) % 1;
      }

      const pct = (progress * 100).toFixed(2);
      if (fill) fill.style.width = `${pct}%`;
      if (thumb) thumb.style.left = `${pct}%`;
      if (waveClipRect) waveClipRect.setAttribute('width', String((progress * 1000).toFixed(1)));
      if (curTimeEl) {
        const secs = Math.floor(progress * 42);
        curTimeEl.textContent = `00:${String(secs).padStart(2, '0')}`;
      }
      updateSubtitleOverlay(progress * 42);

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Sync video canvas mood with Light/Dark appearance AND Material transparency
      const stageAlphaVal = parseFloat(getComputedStyle(root).getPropertyValue('--stage-alpha')) || 0.7;
      const washAlpha = materialMode === 'off' ? 1.0 : Math.min(0.92, stageAlphaVal * 0.85);
      const bg = ctx.createLinearGradient(0, 0, w, h);
      if (resolvedDark) {
        bg.addColorStop(0, `rgba(7, 12, 26, ${washAlpha.toFixed(3)})`);
        bg.addColorStop(0.55, `rgba(12, 24, 48, ${washAlpha.toFixed(3)})`);
        bg.addColorStop(1, `rgba(18, 16, 44, ${washAlpha.toFixed(3)})`);
      } else {
        bg.addColorStop(0, `rgba(244, 248, 255, ${washAlpha.toFixed(3)})`);
        bg.addColorStop(0.52, `rgba(234, 242, 254, ${washAlpha.toFixed(3)})`);
        bg.addColorStop(1, `rgba(242, 238, 255, ${washAlpha.toFixed(3)})`);
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const rgb = getComputedStyle(root).getPropertyValue('--accent-rgb').trim() || '10, 132, 255';
      const ribbons = resolvedDark
        ? [
            { amp: 52, freq: 0.0055, yBase: h * 0.45, speed: 1.0, alpha: 0.44, color: `rgba(${rgb},` },
            { amp: 66, freq: 0.0042, yBase: h * 0.55, speed: -0.75, alpha: 0.34, color: 'rgba(100, 210, 255,' },
            { amp: 42, freq: 0.0076, yBase: h * 0.50, speed: 1.3, alpha: 0.28, color: 'rgba(168, 122, 255,' },
          ]
        : [
            { amp: 52, freq: 0.0055, yBase: h * 0.45, speed: 1.0, alpha: 0.34, color: `rgba(${rgb},` },
            { amp: 66, freq: 0.0042, yBase: h * 0.55, speed: -0.75, alpha: 0.28, color: 'rgba(56, 189, 248,' },
            { amp: 42, freq: 0.0076, yBase: h * 0.50, speed: 1.3, alpha: 0.24, color: 'rgba(139, 92, 246,' },
          ];

      ribbons.forEach((rb, idx) => {
        ctx.beginPath();
        ctx.moveTo(0, h);
        const step = 12;
        for (let x = 0; x <= w; x += step) {
          const y = rb.yBase
            + Math.sin(x * rb.freq + phase * rb.speed + idx * 1.8) * rb.amp
            + Math.cos(x * rb.freq * 0.52 - phase * rb.speed * 0.65) * (rb.amp * 0.45);
          ctx.lineTo(x, y);
        }
        // Always close the ribbon cleanly at exact right edge x = w (prevents diagonal notch!)
        const endY = rb.yBase
          + Math.sin(w * rb.freq + phase * rb.speed + idx * 1.8) * rb.amp
          + Math.cos(w * rb.freq * 0.52 - phase * rb.speed * 0.65) * (rb.amp * 0.45);
        ctx.lineTo(w, endY);
        ctx.lineTo(w, h);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, rb.yBase - rb.amp, 0, h);
        grad.addColorStop(0, `${rb.color} ${rb.alpha})`);
        grad.addColorStop(0.65, `${rb.color} ${resolvedDark ? '0.08' : '0.10'})`);
        grad.addColorStop(1, `${rb.color} 0)`);
        ctx.fillStyle = grad;
        ctx.fill();
      });

      requestAnimationFrame(render);
    }
    requestAnimationFrame(render);
  }

  /* ==================== 6. 1:1 DESKTOP TAB + 3D ISOMETRIC MODEL ==================== */
  function initDesktopStudio() {
    const stack = document.getElementById('iso-stack');
    const stage = document.getElementById('iso-stage');
    const iconsLayer = document.getElementById('iso-layer-icons');
    const taskbarLayer = document.getElementById('iso-layer-taskbar');
    const iconsToggle = document.getElementById('toggle-desk-icons');
    const taskbarToggle = document.getElementById('toggle-desk-taskbar');
    const shortcutArrowToggle = document.getElementById('toggle-shortcut-arrow');
    const dblDesktopToggle = document.getElementById('toggle-dbl-desktop');
    const dblCtrlToggle = document.getElementById('toggle-dbl-ctrl');
    const rowDblDesktop = document.getElementById('row-dbl-desktop');
    const rowDblCtrl = document.getElementById('row-dbl-ctrl');
    const rowHotkey = document.getElementById('row-hotkey');
    const hotkeyBox = document.getElementById('hotkey-box');
    const hotkeyBtn = document.getElementById('hotkey-btn');
    const hotkeyClear = document.getElementById('hotkey-clear');
    const explodeBtn = document.getElementById('iso-toggle-explode');

    let iconsShown = true;
    let taskbarShown = true;
    let shortcutArrowHidden = false;
    let dblDesktopEnabled = true;
    let dblCtrlEnabled = true;
    let linkIcons = true;
    let linkTaskbar = true;
    let isExploded = true;
    let lastCtrlTapAt = 0;

    // Real HotkeyRecorder state (default: unset!)
    let boundHotkey = null; // { ctrl, alt, shift, meta, code, label } | null
    let recordingHotkey = false;

    const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta']);
    const CODE_LABEL_MAP = {
      Space: 'Space', Tab: 'Tab', Backquote: '`', Minus: '-', Equal: '=',
      BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';',
      Quote: "'", Comma: ',', Period: '.', Slash: '/',
      ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
      Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
      Insert: 'Insert', Delete: 'Delete',
    };

    function resolveKeyToken(e) {
      if (/^Key([A-Z])$/.test(e.code)) return e.code.slice(3);
      if (/^Digit([0-9])$/.test(e.code)) return e.code.slice(5);
      if (/^F([1-9]|1[0-2])$/.test(e.code)) return e.code;
      return CODE_LABEL_MAP[e.code] || null;
    }

    function syncHotkeyUI() {
      if (!hotkeyBox || !hotkeyBtn) return;
      const hasVal = Boolean(boundHotkey);
      hotkeyBox.classList.toggle('is-recording', recordingHotkey);
      hotkeyBox.classList.toggle('has-value', hasVal && !recordingHotkey);
      if (hotkeyClear) hotkeyClear.hidden = !hasVal || recordingHotkey;

      if (recordingHotkey) {
        hotkeyBtn.textContent = currentLang === 'en' ? 'Press...' : '请按键...';
      } else if (hasVal) {
        hotkeyBtn.textContent = boundHotkey.label;
      } else {
        hotkeyBtn.textContent = currentLang === 'en' ? 'None' : '未设置';
      }
    }

    hotkeyBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      recordingHotkey = !recordingHotkey;
      syncHotkeyUI();
    });

    hotkeyClear?.addEventListener('click', (e) => {
      e.stopPropagation();
      boundHotkey = null;
      recordingHotkey = false;
      syncHotkeyUI();
    });

    window.addEventListener('pointerdown', (e) => {
      if (recordingHotkey && hotkeyBox && !hotkeyBox.contains(e.target)) {
        recordingHotkey = false;
        syncHotkeyUI();
      }
    }, true);

    // Expose re-sync for language switch
    window.__wppSyncHotkeyLabel = syncHotkeyUI;
    syncHotkeyUI();

    function syncDesktopUI() {
      iconsLayer?.classList.toggle('desktop-hidden', !iconsShown);
      iconsLayer?.classList.toggle('is-arrows-hidden', shortcutArrowHidden);
      taskbarLayer?.classList.toggle('desktop-hidden', !taskbarShown);
      iconsToggle?.classList.toggle('is-on', iconsShown);
      iconsToggle?.setAttribute('aria-checked', String(iconsShown));
      taskbarToggle?.classList.toggle('is-on', taskbarShown);
      taskbarToggle?.setAttribute('aria-checked', String(taskbarShown));
      shortcutArrowToggle?.classList.toggle('is-on', shortcutArrowHidden);
      shortcutArrowToggle?.setAttribute('aria-checked', String(shortcutArrowHidden));
    }

    function flashRow(rowEl) {
      if (!rowEl) return;
      rowEl.classList.add('is-triggered');
      setTimeout(() => rowEl.classList.remove('is-triggered'), 420);
    }

    function triggerLinkedHide(rowEl) {
      if (!linkIcons && !linkTaskbar) return;
      const anyVisible = (linkIcons && iconsShown) || (linkTaskbar && taskbarShown);
      if (linkIcons) iconsShown = !anyVisible;
      if (linkTaskbar) taskbarShown = !anyVisible;
      syncDesktopUI();
      flashRow(rowEl);
    }

    iconsToggle?.addEventListener('click', () => {
      iconsShown = !iconsShown;
      syncDesktopUI();
    });

    taskbarToggle?.addEventListener('click', () => {
      taskbarShown = !taskbarShown;
      syncDesktopUI();
    });

    shortcutArrowToggle?.addEventListener('click', () => {
      shortcutArrowHidden = !shortcutArrowHidden;
      syncDesktopUI();
    });

    dblDesktopToggle?.addEventListener('click', () => {
      dblDesktopEnabled = !dblDesktopEnabled;
      dblDesktopToggle.classList.toggle('is-on', dblDesktopEnabled);
      dblDesktopToggle.setAttribute('aria-checked', String(dblDesktopEnabled));
    });

    dblCtrlToggle?.addEventListener('click', () => {
      dblCtrlEnabled = !dblCtrlEnabled;
      dblCtrlToggle.classList.toggle('is-on', dblCtrlEnabled);
      dblCtrlToggle.setAttribute('aria-checked', String(dblCtrlEnabled));
    });

    document.querySelectorAll('[data-link-chip]').forEach((chip) => {
      chip.addEventListener('click', () => {
        if (chip.dataset.linkChip === 'icons') {
          linkIcons = !linkIcons;
          chip.classList.toggle('is-active', linkIcons);
        } else {
          linkTaskbar = !linkTaskbar;
          chip.classList.toggle('is-active', linkTaskbar);
        }
      });
    });

    // Real Double-Click Desktop trigger (gated by dblDesktopEnabled switch)
    stage?.addEventListener('dblclick', () => {
      if (!dblDesktopEnabled) return;
      triggerLinkedHide(rowDblDesktop);
    });

    // Real Keyboard Hotkey Recorder + Double-Tap Ctrl trigger + Bound Hotkey trigger
    window.addEventListener('keydown', (e) => {
      // 1. Hotkey Recording mode takes priority
      if (recordingHotkey) {
        e.preventDefault();
        e.stopPropagation();

        if (e.key === 'Escape') {
          recordingHotkey = false;
          syncHotkeyUI();
          return;
        }
        if ((e.key === 'Backspace' || e.key === 'Delete') && !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
          boundHotkey = null;
          recordingHotkey = false;
          syncHotkeyUI();
          return;
        }
        if (MODIFIER_KEYS.has(e.key)) return;

        const token = resolveKeyToken(e);
        if (!token) return;
        const isFn = /^F([1-9]|1[0-2])$/.test(token);
        const mods = [];
        if (e.ctrlKey) mods.push('Ctrl');
        if (e.altKey) mods.push('Alt');
        if (e.shiftKey) mods.push('Shift');
        if (e.metaKey) mods.push('Win');
        if (mods.length === 0 && !isFn) return;

        boundHotkey = {
          ctrl: e.ctrlKey,
          alt: e.altKey,
          shift: e.shiftKey,
          meta: e.metaKey,
          code: e.code,
          label: [...mods, token].join(' + '),
        };
        recordingHotkey = false;
        syncHotkeyUI();
        return;
      }

      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      // 2. Match user-recorded custom hotkey
      if (
        boundHotkey &&
        !e.repeat &&
        e.code === boundHotkey.code &&
        e.ctrlKey === boundHotkey.ctrl &&
        e.altKey === boundHotkey.alt &&
        e.shiftKey === boundHotkey.shift &&
        e.metaKey === boundHotkey.meta
      ) {
        e.preventDefault();
        lastCtrlTapAt = 0;
        triggerLinkedHide(rowHotkey);
        return;
      }

      // 3. Double-tap Ctrl (gated by dblCtrlEnabled switch)
      if (e.key === 'Control' && !e.repeat && !e.altKey && !e.shiftKey && !e.metaKey) {
        if (!dblCtrlEnabled) {
          lastCtrlTapAt = 0;
          return;
        }
        const now = performance.now();
        if (now - lastCtrlTapAt > 40 && now - lastCtrlTapAt < 420) {
          lastCtrlTapAt = 0;
          triggerLinkedHide(rowDblCtrl);
        } else {
          lastCtrlTapAt = now;
        }
      } else {
        lastCtrlTapAt = 0;
      }
    }, true);

    explodeBtn?.addEventListener('click', () => {
      isExploded = !isExploded;
      stack?.classList.toggle('exploded', isExploded);
    });

    stage?.addEventListener('pointermove', (e) => {
      if (!isExploded || !stack) return;
      const r = stage.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      stack.style.transform = `rotateX(${(52 - ny * 11).toFixed(1)}deg) rotateZ(${(-28 + nx * 15).toFixed(1)}deg)`;
    });

    stage?.addEventListener('pointerleave', () => {
      if (stack) stack.style.transform = '';
    });
  }

  /* ==================== 7. GITHUB LIVE STAR COUNT ==================== */
  async function fetchGitHubStars() {
    const els = document.querySelectorAll('[data-star-count]');
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (!res.ok) throw new Error('API unavailable');
      const data = await res.json();
      const count = typeof data.stargazers_count === 'number' ? data.stargazers_count : 0;
      els.forEach((el) => { el.textContent = String(count); });
    } catch {
      els.forEach((el) => { el.textContent = '★'; });
    }
  }

  /* ==================== 8. FEEDBACK FORM & CUSTOM LIQUID GLASS DROPDOWNS ==================== */
  function initFeedbackForm() {
    const form = document.getElementById('feedback-form');
    const typeBtns = document.querySelectorAll('[data-fb-type]');
    const titleInput = document.getElementById('fb-title');
    const bodyInput = document.getElementById('fb-body');
    const ddVersion = document.getElementById('dd-version');
    const ddOs = document.getElementById('dd-os');
    const copyBtn = document.getElementById('fb-copy-btn');
    const toast = document.getElementById('fb-toast');

    let selectedType = 'bug';

    // Custom Liquid Glass Dropdown interactions
    const allDropdowns = [ddVersion, ddOs].filter(Boolean);
    function closeAllDropdowns(except) {
      allDropdowns.forEach((dd) => {
        if (dd !== except) {
          dd.classList.remove('is-open');
          dd.querySelector('.glass-dd-trigger')?.setAttribute('aria-expanded', 'false');
        }
      });
    }

    allDropdowns.forEach((dd) => {
      const trigger = dd.querySelector('.glass-dd-trigger');
      const textEl = dd.querySelector('.glass-dd-text');
      trigger?.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = !dd.classList.contains('is-open');
        closeAllDropdowns(dd);
        dd.classList.toggle('is-open', willOpen);
        trigger.setAttribute('aria-expanded', String(willOpen));
      });

      dd.querySelectorAll('.glass-dd-item').forEach((item) => {
        item.addEventListener('click', (e) => {
          e.stopPropagation();
          dd.dataset.value = item.dataset.optValue || '';
          if (textEl) textEl.textContent = item.querySelector('span')?.textContent || '';
          dd.querySelectorAll('.glass-dd-item').forEach((i) => i.classList.toggle('is-selected', i === item));
          closeAllDropdowns(null);
        });
      });
    });

    window.addEventListener('click', () => closeAllDropdowns(null));
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllDropdowns(null);
    });

    typeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedType = btn.dataset.fbType || 'bug';
        typeBtns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.classList.toggle('app-capsule-btn--solid', active);
        });
      });
    });

    // Auto-grow feedback textarea up to 260px, then scroll cleanly via wheel with hidden scrollbar
    if (bodyInput) {
      const syncBodyHeight = () => {
        bodyInput.style.height = 'auto';
        const nextH = Math.min(Math.max(bodyInput.scrollHeight, 112), 260);
        bodyInput.style.height = `${nextH}px`;
      };
      bodyInput.addEventListener('input', syncBodyHeight);
      syncBodyHeight();
    }

    function buildPayload() {
      const map = {
        bug: { prefix: '[Bug]', label: 'bug', name: '报告 Bug' },
        feature: { prefix: '[Feature]', label: 'enhancement', name: '功能建议' },
        experience: { prefix: '[Feedback]', label: 'feedback', name: '体验反馈' },
      };
      const meta = map[selectedType] || map.bug;
      const rawTitle = (titleInput?.value || '').trim();
      const rawBody = (bodyInput?.value || '').trim();
      const ver = ddVersion?.dataset.value || 'v1.3.3 (安装版 Setup)';
      const os = ddOs?.dataset.value || 'Windows 11 (x64)';

      return {
        fullTitle: `${meta.prefix} ${rawTitle}`,
        markdownBody: [
          `### 反馈类型 / Category`,
          meta.name,
          ``,
          `### 详细描述 / Description`,
          rawBody,
          ``,
          `### 环境 / Environment`,
          `- **版本**：${ver}`,
          `- **系统**：${os}`,
        ].join('\n'),
        label: meta.label,
        rawTitle,
        rawBody,
      };
    }

    function showToast(msg, isError = false) {
      if (!toast) return;
      toast.textContent = msg;
      toast.classList.toggle('error', isError);
    }

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const { fullTitle, markdownBody, label, rawTitle, rawBody } = buildPayload();
      if (!rawTitle || !rawBody) {
        showToast(getUiStr('fbFillRequired'), true);
        return;
      }

      if (FEEDBACK_WORKER_URL) {
        try {
          const res = await fetch(FEEDBACK_WORKER_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: fullTitle, body: markdownBody, labels: [label] }),
          });
          if (!res.ok) throw new Error('Failed');
          showToast(getUiStr('fbSubmitted'));
          form.reset();
          return;
        } catch {
          // Fallback to GitHub Issues URL
        }
      }

      const url = `${REPO_URL}/issues/new?title=${encodeURIComponent(fullTitle)}&body=${encodeURIComponent(markdownBody)}&labels=${encodeURIComponent(label)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
      showToast(getUiStr('fbOpenedIssue'));
    });

    copyBtn?.addEventListener('click', async () => {
      const { fullTitle, markdownBody, rawTitle, rawBody } = buildPayload();
      if (!rawTitle && !rawBody) {
        showToast(getUiStr('fbNothingToCopy'), true);
        return;
      }
      try {
        await navigator.clipboard.writeText(`# ${fullTitle}\n\n${markdownBody}`);
        showToast(getUiStr('fbCopied'));
      } catch {
        showToast(getUiStr('fbClipError'), true);
      }
    });
  }

  /* ==================== 9. SCROLL REVEAL & FULL-PAGE GLIDE ==================== */
  function initScrollEffects() {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('in-view');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    document.querySelectorAll('.reveal-up').forEach((el) => observer.observe(el));

    // ==================== SILKY FULL-PAGE GLIDE ENGINE & TOP NAV SLIDING THUMB ====================
    const dots = Array.from(document.querySelectorAll('#page-dots .page-dot'));
    const navLinks = Array.from(document.querySelectorAll('#nav-links a[data-nav-target]'));
    const navThumb = document.getElementById('nav-link-thumb');
    const allPages = Array.from(document.querySelectorAll('.snap-page'));
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let glideRaf = null;
    let isGliding = false;
    let glideTargetId = null;
    let prevWheelAbs = 0;
    let lastWheelAt = 0;
    let awaitingInertiaDecay = false;
    let currentNavTargetId = 'showcase';
    let lastActivePageId = 'top';
    let resizeSnapTimer = null;
    let isResizing = false;

    function syncNavThumb(activeId) {
      if (!navThumb) return;
      const targetId = activeId === 'top' ? 'showcase' : activeId;
      currentNavTargetId = targetId;
      const activeLink = navLinks.find(
        (a) => a.dataset.navTarget === targetId && getComputedStyle(a).display !== 'none'
      );
      navLinks.forEach((a) => a.classList.toggle('is-active', a === activeLink));
      if (activeLink && activeLink.offsetWidth > 0) {
        navThumb.style.width = `${activeLink.offsetWidth}px`;
        navThumb.style.transform = `translate3d(${activeLink.offsetLeft - 3}px, 0, 0)`;
        navThumb.classList.add('is-ready');
      } else {
        navThumb.classList.remove('is-ready');
      }
    }

    window.__wppSyncNavThumb = () => syncNavThumb(currentNavTargetId);
    window.addEventListener('resize', () => syncNavThumb(currentNavTargetId), { passive: true });

    function getVisiblePages() {
      return allPages.filter((p) => {
        const style = getComputedStyle(p);
        return style.display !== 'none' && p.offsetHeight > 0;
      });
    }

    function getPageTargetY(pageEl) {
      if (!pageEl) return 0;
      if (pageEl.id === 'top') return 0;
      if (pageEl.id === 'showcase' && typeof window.__wppGetShowcaseY === 'function' && isDesktopSnapEnabled()) {
        return window.__wppGetShowcaseY();
      }
      return pageEl.offsetTop;
    }

    function getCurrentPageIndex(pages) {
      const y = window.scrollY;
      let bestIdx = 0;
      let bestDist = Infinity;
      pages.forEach((p, idx) => {
        const d = Math.abs(getPageTargetY(p) - y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = idx;
        }
      });
      return bestIdx;
    }

    function syncActiveDot() {
      const pages = getVisiblePages();
      if (!pages.length) return;
      const activeId = glideTargetId || pages[getCurrentPageIndex(pages)].id;
      if (!isResizing) {
        lastActivePageId = activeId;
      }
      dots.forEach((d) => d.classList.toggle('is-active', d.dataset.target === activeId));
      syncNavThumb(activeId);
    }

    function glideToY(targetY, duration = 760, targetId = null) {
      if (glideRaf) cancelAnimationFrame(glideRaf);
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const clampedTarget = Math.min(maxScroll, Math.max(0, targetY));

      const clearGlideTarget = () => {
        glideTargetId = null;
        window.__wppNavGlideTarget = null;
      };

      if (reducedMotion) {
        clearGlideTarget();
        window.scrollTo(0, clampedTarget);
        syncActiveDot();
        window.__wppSyncNavVisibility?.();
        return;
      }

      const startY = window.scrollY;
      const dist = clampedTarget - startY;
      if (Math.abs(dist) < 2) {
        isGliding = false;
        clearGlideTarget();
        syncActiveDot();
        window.__wppSyncNavVisibility?.();
        return;
      }

      isGliding = true;
      glideTargetId = targetId;
      window.__wppNavGlideTarget = targetId;
      if (targetId) {
        syncActiveDot();
        window.__wppSyncNavVisibility?.();
      }
      const startTime = performance.now();

      function step(now) {
        const elapsed = now - startTime;
        const t = Math.min(1, elapsed / duration);
        // Snappy, silky Apple deceleration curve
        const eased = 1 - Math.pow(1 - t, 3.6);
        window.scrollTo(0, startY + dist * eased);
        if (t < 1) {
          glideRaf = requestAnimationFrame(step);
        } else {
          glideRaf = null;
          isGliding = false;
          clearGlideTarget();
          syncActiveDot();
          window.__wppSyncNavVisibility?.();
        }
      }

      glideRaf = requestAnimationFrame(step);
    }

    function glideToElement(el, lockNavTarget = false) {
      if (!el) return;
      glideToY(getPageTargetY(el), 560, lockNavTarget ? el.id : null);
    }

    function isDesktopSnapEnabled() {
      return window.innerWidth >= 769 && window.innerHeight >= 600 && !reducedMotion;
    }

    // Mouse Wheel & Trackpad Smooth Full-Page Glide (zero artificial pause; smart inertia vs intentional flick!)
    window.addEventListener('wheel', (e) => {
      if (!isDesktopSnapEnabled()) return;
      if (e.ctrlKey) return; // Allow browser pinch-zoom

      // Only let textarea/dropdown consume wheel when it can actually scroll in that direction;
      // otherwise keep full-page snap glide active (prevents losing snap when scrolling up on textarea!)
      const scrollBox = e.target && e.target.closest && e.target.closest('textarea, .glass-dd-menu');
      if (scrollBox) {
        const canScrollDown =
          e.deltaY > 0 && scrollBox.scrollTop + scrollBox.clientHeight < scrollBox.scrollHeight - 1;
        const canScrollUp = e.deltaY < 0 && scrollBox.scrollTop > 1;
        if (canScrollDown || canScrollUp) {
          return;
        }
      }

      e.preventDefault();

      const now = performance.now();
      const absDelta = Math.abs(e.deltaY);
      const dt = now - lastWheelAt;
      lastWheelAt = now;

      // Distinguish decaying trackpad/free-wheel inertia from a fresh deliberate scroll flick:
      // A fresh flick either arrives after >= 90ms gap, is a discrete wheel click (>= 90px),
      // or spikes significantly higher than the previous decaying tick.
      const isFreshIntent = dt >= 90 || absDelta >= 90 || absDelta > prevWheelAbs * 1.45;
      prevWheelAbs = absDelta;

      if (isGliding) {
        // Mark that ongoing stream is leftover from the triggered gesture
        awaitingInertiaDecay = true;
        return;
      }

      if (awaitingInertiaDecay) {
        if (!isFreshIntent) return; // Swallow decaying inertia tail only
        awaitingInertiaDecay = false;
      }

      if (absDelta < 14) return;

      const pages = getVisiblePages();
      if (!pages.length) return;
      const curIdx = getCurrentPageIndex(pages);
      const dir = e.deltaY > 0 ? 1 : -1;
      const nextIdx = Math.min(pages.length - 1, Math.max(0, curIdx + dir));

      if (nextIdx !== curIdx) {
        awaitingInertiaDecay = true;
        glideToElement(pages[nextIdx]);
      }
    }, { passive: false });

    // Keyboard PageDown / PageUp / ArrowDown / ArrowUp smooth full-page glide
    window.addEventListener('keydown', (e) => {
      if (!isDesktopSnapEnabled()) return;
      const tag = (e.target && e.target.tagName) || '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (document.getElementById('hotkey-box')?.classList.contains('is-recording')) return;

      if (e.key === 'PageDown' || e.key === 'ArrowDown') {
        e.preventDefault();
        const pages = getVisiblePages();
        const next = Math.min(pages.length - 1, getCurrentPageIndex(pages) + 1);
        glideToElement(pages[next]);
      } else if (e.key === 'PageUp' || e.key === 'ArrowUp') {
        e.preventDefault();
        const pages = getVisiblePages();
        const prev = Math.max(0, getCurrentPageIndex(pages) - 1);
        glideToElement(pages[prev]);
      }
    });

    // Right-Edge Dots & All Internal Anchor Links use the exact same silky glide
    dots.forEach((dot) => {
      dot.addEventListener('click', () => {
        glideToElement(document.getElementById(dot.dataset.target || ''));
      });
    });

    document.querySelectorAll('a[href^="#"]').forEach((link) => {
      link.addEventListener('click', (e) => {
        const id = (link.getAttribute('href') || '').slice(1);
        const target = id ? document.getElementById(id) : null;
        if (target) {
          e.preventDefault();
          const fromTopNav = Boolean(link.closest('#nav-links'));
          syncNavThumb(id);
          glideToElement(target, fromTopNav);
        }
      });
    });

    function recenterActivePageOnResize() {
      if (!isDesktopSnapEnabled() || isGliding) return;
      const targetEl = document.getElementById(lastActivePageId);
      if (!targetEl) return;
      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const targetY = Math.min(maxScroll, Math.max(0, getPageTargetY(targetEl)));
      if (Math.abs(window.scrollY - targetY) > 1) {
        window.scrollTo(0, targetY);
      }
      syncActiveDot();
      window.__wppSyncNavVisibility?.();
    }

    window.addEventListener(
      'resize',
      () => {
        isResizing = true;
        recenterActivePageOnResize();
        if (resizeSnapTimer) clearTimeout(resizeSnapTimer);
        resizeSnapTimer = setTimeout(() => {
          recenterActivePageOnResize();
          isResizing = false;
          resizeSnapTimer = null;
        }, 120);
      },
      { passive: true }
    );

    window.addEventListener('scroll', syncActiveDot, { passive: true });
    syncActiveDot();
  }

  /* ==================== 10. 7-LANGUAGE I18N (ZH-CN / ZH-TW / EN / JA / KO / RU / ES) ==================== */
  const I18N_ZH = {};
  const I18N_PH_ZH = {};

  function cacheDefaultZh() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      I18N_ZH[el.dataset.i18n] = el.innerHTML;
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      I18N_PH_ZH[el.dataset.i18nPlaceholder] = el.getAttribute('placeholder') || '';
    });
  }

  function applyLanguage(lang) {
    const supported = (WPP_I18N.locales || []).map((l) => l.code);
    currentLang = supported.includes(lang) ? lang : 'zh-CN';
    document.documentElement.lang = currentLang;

    const dict =
      currentLang === 'zh-CN'
        ? I18N_ZH
        : WPP_I18N.messages?.[currentLang] || WPP_I18N.messages?.en || I18N_ZH;
    const phDict =
      currentLang === 'zh-CN'
        ? I18N_PH_ZH
        : WPP_I18N.placeholders?.[currentLang] || WPP_I18N.placeholders?.en || I18N_PH_ZH;

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.dataset.i18n;
      if (key === 'dl.desc') {
        const tpl = getUiStr('dlDescTpl');
        if (tpl) {
          el.textContent = tpl.replace('{ver}', latestReleaseVer);
          return;
        }
      }
      if (dict[key] !== undefined) el.innerHTML = dict[key];
      else if (I18N_ZH[key] !== undefined) el.innerHTML = I18N_ZH[key];
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.dataset.i18nPlaceholder;
      if (phDict[key] !== undefined) el.setAttribute('placeholder', phDict[key]);
      else if (I18N_PH_ZH[key] !== undefined) el.setAttribute('placeholder', I18N_PH_ZH[key]);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.dataset.i18nTitle;
      const val = dict[key] !== undefined ? dict[key] : I18N_ZH[key];
      if (val !== undefined) {
        el.setAttribute('title', val);
        el.setAttribute('aria-label', val);
      }
    });

    const locMeta = (WPP_I18N.locales || []).find((l) => l.code === currentLang);
    const langLabel = document.getElementById('lang-toggle-label');
    if (langLabel && locMeta) langLabel.textContent = locMeta.short;
    document.querySelectorAll('#lang-menu .lang-option').forEach((btn) => {
      btn.classList.toggle('is-selected', btn.dataset.lang === currentLang);
    });

    applyTheme(currentPreset, appearanceMode);
    applyPlatformUI();
    window.__wppSyncHotkeyLabel?.();
    requestAnimationFrame(() => window.__wppSyncNavThumb?.());
  }

  (() => {
    const picker = document.getElementById('lang-picker');
    const toggle = document.getElementById('lang-toggle');
    if (!picker || !toggle) return;
    const setOpen = (open) => {
      picker.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    };
    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(!picker.classList.contains('is-open'));
    });
    picker.querySelectorAll('.lang-option').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        applyLanguage(btn.dataset.lang || 'zh-CN');
        setOpen(false);
      });
    });
    window.addEventListener('click', () => setOpen(false));
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') setOpen(false);
    });
  })();

  async function syncLatestRelease() {
    const heroDlBtn = document.getElementById('hero-dl-btn');
    const dlDescEl = document.getElementById('dl-desc');
    const setupLink = document.getElementById('dl-setup-link');
    const setupMeta = document.getElementById('dl-setup-meta');
    const portableLink = document.getElementById('dl-portable-link');
    const portableMeta = document.getElementById('dl-portable-meta');
    const ddVersion = document.getElementById('dd-version');

    let officialSetupUrl =
      setupLink?.getAttribute('href') ||
      `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/v1.3.3/Wallpaper++-1.3.3-Setup.exe`;
    let officialPortableUrl =
      portableLink?.getAttribute('href') ||
      `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/v1.3.3/Wallpaper++-1.3.3-Portable.exe`;
    let autoUseOfficial = null; // null = pending, false = GitHub direct, true = Official CF CDN
    let autoProbePromise = null;

    function toOfficialRelayUrl(rawUrl) {
      if (!rawUrl) return rawUrl;
      if (/^https:\/\/wallpaper-plus-plus\.pages\.dev\/dl\//i.test(rawUrl)) return rawUrl;
      const m = /\/releases\/download\/(v[0-9]+(?:\.[0-9]+)*)\/([^/?#]+)$/i.exec(rawUrl);
      if (!m) return rawUrl;
      return `https://wallpaper-plus-plus.pages.dev/dl/${m[1]}/${m[2]}`;
    }

    function toGithubDirectUrl(rawUrl) {
      if (!rawUrl) return rawUrl;
      if (/^https:\/\/github\.com\//i.test(rawUrl)) return rawUrl;
      const m = /\/dl\/(v[0-9]+(?:\.[0-9]+)*)\/([^/?#]+)$/i.exec(rawUrl);
      if (!m) return rawUrl;
      return `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/${m[1]}/${m[2]}`;
    }

    function buildDownloadUrl(rawUrl, useOfficialOverride) {
      if (!rawUrl) return rawUrl;
      const useOfficial =
        useOfficialOverride !== undefined ? useOfficialOverride : Boolean(autoUseOfficial);
      return useOfficial ? toOfficialRelayUrl(rawUrl) : toGithubDirectUrl(rawUrl);
    }

    function applyDownloadHrefs() {
      const setupHref = buildDownloadUrl(officialSetupUrl);
      const portableHref = buildDownloadUrl(officialPortableUrl);
      if (setupHref && heroDlBtn) heroDlBtn.href = setupHref;
      if (setupHref && setupLink) setupLink.href = setupHref;
      if (portableHref && portableLink) portableLink.href = portableHref;
    }

    // Silent auto-switch: GitHub Direct when reachable within 1.8s, otherwise Official CF CDN
    function detectAutoRoute() {
      if (autoProbePromise) return autoProbePromise;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1800);
      autoProbePromise = fetch(`https://github.com/favicon.ico?_=${Date.now()}`, {
        method: 'GET',
        mode: 'no-cors',
        cache: 'no-store',
        signal: ctrl.signal,
      })
        .then(() => {
          autoUseOfficial = false;
          applyDownloadHrefs();
          return false;
        })
        .catch(() => {
          autoUseOfficial = true;
          applyDownloadHrefs();
          return true;
        })
        .finally(() => clearTimeout(timer));
      return autoProbePromise;
    }

    [heroDlBtn, setupLink, portableLink].forEach((anchor) => {
      if (!anchor) return;
      anchor.addEventListener('click', (e) => {
        if (autoUseOfficial !== null) return;
        e.preventDefault();
        const labelEl = anchor.querySelector('span');
        const origText = labelEl ? labelEl.textContent : '';
        if (labelEl) labelEl.textContent = getUiStr('preparing') || '准备下载…';
        anchor.style.pointerEvents = 'none';
        detectAutoRoute().then((useOfficial) => {
          if (labelEl) labelEl.textContent = origText;
          anchor.style.pointerEvents = '';
          const rawUrl = anchor === portableLink ? officialPortableUrl : officialSetupUrl;
          const finalUrl = buildDownloadUrl(rawUrl, useOfficial);
          anchor.href = finalUrl;
          window.location.href = finalUrl;
        });
      });
    });

    applyDownloadHrefs();
    void detectAutoRoute();

    function applyReleaseData(info) {
      if (!info || !info.version) return;
      const ver = info.version.replace(/^v/i, '');
      latestReleaseVer = ver;
      if (dlDescEl) {
        const tpl = getUiStr('dlDescTpl');
        dlDescEl.textContent = tpl
          ? tpl.replace('{ver}', ver)
          : `当前最新版 v${ver} · 开源免费，支持 Windows 10 / 11（64 位）。`;
      }
      if (info.setupUrl) officialSetupUrl = info.setupUrl;
      if (info.portableUrl) officialPortableUrl = info.portableUrl;
      applyDownloadHrefs();
      if (setupMeta && info.setupName) {
        const sz = info.setupSizeMb ? ` · ${info.setupSizeMb} MB` : '';
        setupMeta.innerHTML = `<code>${info.setupName}</code>${sz}`;
      }
      if (portableMeta && info.portableName) {
        const sz = info.portableSizeMb ? ` · ${info.portableSizeMb} MB` : '';
        portableMeta.innerHTML = `<code>${info.portableName}</code>${sz}`;
      }
      if (ddVersion) {
        const items = ddVersion.querySelectorAll('.glass-dd-item');
        if (items[0]) {
          items[0].dataset.optValue = `v${ver} (安装版 Setup)`;
          const s = items[0].querySelector('span');
          if (s) s.textContent = `v${ver} 安装版`;
        }
        if (items[1]) {
          items[1].dataset.optValue = `v${ver} (便携版 Portable)`;
          const s = items[1].querySelector('span');
          if (s) s.textContent = `v${ver} 便携版`;
        }
        if (items[0]?.classList.contains('is-selected')) {
          ddVersion.dataset.value = `v${ver} (安装版 Setup)`;
          const trig = ddVersion.querySelector('.glass-dd-text');
          if (trig) trig.textContent = `v${ver} 安装版`;
        }
      }
    }

    // 1) Try GitHub Releases Latest API directly (always live even before version.json is updated)
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`, {
        headers: { Accept: 'application/vnd.github+json' },
      });
      if (res.ok) {
        const rel = await res.json();
        const assets = Array.isArray(rel.assets) ? rel.assets : [];
        const setupAsset = assets.find((a) => /setup\.exe$/i.test(a.name || ''));
        const portableAsset = assets.find((a) => /portable\.exe$/i.test(a.name || ''));
        if (rel.tag_name && (setupAsset || portableAsset)) {
          applyReleaseData({
            version: rel.tag_name,
            setupUrl: setupAsset?.browser_download_url,
            setupName: setupAsset?.name,
            setupSizeMb: setupAsset?.size ? (setupAsset.size / (1024 * 1024)).toFixed(2) : '',
            portableUrl: portableAsset?.browser_download_url,
            portableName: portableAsset?.name,
            portableSizeMb: portableAsset?.size ? (portableAsset.size / (1024 * 1024)).toFixed(2) : '',
          });
          return;
        }
      }
    } catch {
      // Fall through to same-origin version.json
    }

    // 2) Fallback: same-origin version.json on wallpaper-plus-plus.pages.dev
    try {
      const res = await fetch(`./version.json?t=${Date.now()}`);
      if (res.ok) {
        const data = await res.json();
        const ver = (data.version || '').replace(/^v/i, '');
        if (ver) {
          applyReleaseData({
            version: ver,
            setupUrl: data.setupUrl,
            setupName: `Wallpaper++-${ver}-Setup.exe`,
            portableUrl: data.portableUrl,
            portableName: `Wallpaper++-${ver}-Portable.exe`,
            mirrorPrefixes: Array.isArray(data.mirrorPrefixes) ? data.mirrorPrefixes : undefined,
          });
        }
      }
    } catch {
      // Keep static HTML fallback
    }
  }

  /* ==================== BOOT ==================== */
  cacheDefaultZh();
  applyPlatformUI();
  window.addEventListener('resize', applyPlatformUI, { passive: true });
  buildRealPresetGrid();
  commitThemeVisuals('azure', 'system', true);
  initSmartNavbar();
  initLiquidShader();
  initHero3DAndHomeMockup();
  initPlayerDemo();
  initDesktopStudio();
  initFeedbackForm();
  initScrollEffects();
  applyLanguage(currentLang);
  fetchGitHubStars();
  syncLatestRelease();
})();
