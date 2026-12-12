import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { app } from 'electron';
import { AppSettings, LockMode, LockStatus, StoredLockConfig } from './types';

const DEFAULT_SETTINGS: AppSettings = {
  appearanceMode: 'system',
  language: 'system',
  translationLanguage: 'system',
  subtitleMode: 'off',
  subtitleSourceLang: 'auto',
  subtitleModelTier: 'auto',
  backgroundSubtitleGen: false,
  presetId: 'azure',
  materialMode: 'blur',
  materialLevel: 'medium',
  uiMaterialMode: 'blur',
  uiMaterialLevel: 'medium',
  windowTransitions: true,
  customFolders: [],
  loopMode: 'single',
  playbackRate: 1,
  volume: 0.85,
  muted: false,
  contentFilter: 'all',
  closeToTray: true,
  autoUpdate: true,
  onboardingCompleted: false,
  lockTrigger: 'app',
  sortBy: 'recent',
  sortOrder: 'asc',
  recentViews: {},
  hiddenIds: [],
  desktopControl: {
    triggerDesktopDblClick: true,
    triggerCtrlDblTap: true,
    linkDesktopIcons: true,
    linkTaskbar: true,
    hotkey: '',
  },
};

function getSettingsPath(): string {
  return path.join(app.getPath('userData'), 'settings.json');
}

export function loadSettings(): AppSettings {
  try {
    const file = getSettingsPath();
    if (!fs.existsSync(file)) return { ...DEFAULT_SETTINGS, desktopControl: { ...DEFAULT_SETTINGS.desktopControl } };
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      customFolders: Array.isArray(parsed?.customFolders) ? parsed.customFolders : [],
      recentViews:
        parsed?.recentViews && typeof parsed.recentViews === 'object' ? parsed.recentViews : {},
      hiddenIds: Array.isArray(parsed?.hiddenIds) ? parsed.hiddenIds : [],
      desktopControl: {
        ...DEFAULT_SETTINGS.desktopControl,
        ...(parsed?.desktopControl || {}),
      },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, desktopControl: { ...DEFAULT_SETTINGS.desktopControl } };
  }
}

export function saveSettings(partial: Partial<AppSettings>): AppSettings {
  const current = loadSettings();
  const next: AppSettings = {
    ...current,
    ...partial,
    desktopControl: {
      ...current.desktopControl,
      ...(partial.desktopControl || {}),
    },
  };
  if (!('lock' in partial)) {
    next.lock = current.lock;
  }
  try {
    const file = getSettingsPath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(next, null, 2), 'utf8');
  } catch (err) {
    console.warn('[Settings] Failed to persist settings:', err);
  }
  return next;
}

export function getPublicSettings(): Omit<AppSettings, 'lock'> {
  const { lock: _ignored, ...rest } = loadSettings();
  return rest;
}

export function recordRecentView(itemId: string): Record<string, number> {
  const current = loadSettings();
  const next: Record<string, number> = { ...(current.recentViews || {}), [itemId]: Date.now() };
  const entries = Object.entries(next);
  if (entries.length > 400) {
    entries.sort((a, b) => b[1] - a[1]);
    const trimmed = Object.fromEntries(entries.slice(0, 400));
    saveSettings({ recentViews: trimmed });
    return trimmed;
  }
  saveSettings({ recentViews: next });
  return next;
}

function hashSecret(secret: string, salt: string): string {
  return crypto.scryptSync(secret, salt, 32).toString('hex');
}

export function getLockStatus(): LockStatus {
  const lock = loadSettings().lock;
  if (lock?.enabled && lock.hash && lock.salt) {
    return {
      enabled: true,
      mode: lock.mode === 'pattern' ? 'pattern' : 'pin',
    };
  }
  return { enabled: false, mode: 'pin' };
}

export function setLockSecret(mode: LockMode, secret: string): LockStatus {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = hashSecret(secret, salt);
  const lock: StoredLockConfig = { enabled: true, mode, salt, hash };
  saveSettings({ lock });
  return { enabled: true, mode };
}

export function verifyLockSecret(secret: string): boolean {
  const lock = loadSettings().lock;
  if (!lock?.enabled || !lock.salt || !lock.hash) return true;
  try {
    const computed = Buffer.from(hashSecret(secret, lock.salt), 'hex');
    const stored = Buffer.from(lock.hash, 'hex');
    if (computed.length !== stored.length) return false;
    return crypto.timingSafeEqual(computed, stored);
  } catch {
    return false;
  }
}

export function clearLockSecret(secret: string): { ok: boolean; status: LockStatus } {
  if (!verifyLockSecret(secret)) {
    return { ok: false, status: getLockStatus() };
  }
  saveSettings({ lock: undefined });
  return { ok: true, status: { enabled: false, mode: 'pin' } };
}
