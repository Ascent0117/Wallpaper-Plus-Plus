import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { AppLocale } from './types';
import { LocalSubtitleEngine } from './subtitleEngine';

interface StoredTitleIndex {
  version: number;
  locales: Partial<Record<AppLocale, Record<string, string>>>;
}

const INDEX_VERSION = 1;
const MAX_ENTRIES_PER_LOCALE = 6000;
const BATCH_SIZE = 8;
const INITIAL_DELAY_MS = 3500;
const INTER_BATCH_DELAY_MS = 220;

const RE_CJK = /[\u3400-\u9fff]/;
const RE_KANA = /[\u3040-\u30ff]/;
const RE_HANGUL = /[\uac00-\ud7af]/;
const RE_CYRILLIC = /[\u0400-\u04ff]/;
const RE_TECH_NOISE =
  /\b(?:4k|8k|2k|1080p|1440p|2160p|hd|uhd|fhd|qhd|hdr|sdr|60fps|30fps|120fps|144fps|fps|mp4|webm|mkv|gif|png|jpg|jpeg|bgm|ost|amv|mad|cg|pc|vr|ui|rgb|led|we|v\d+(?:\.\d+)*)\b/gi;

export function normalizeTitleKey(raw: string): string {
  return raw.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Decides whether a wallpaper title should be translated by the local offline model
 * into `targetLocale` (skipping titles already purely in `targetLocale` or non-linguistic tags).
 */
export function titleNeedsOfflineTranslation(rawTitle: string, targetLocale: AppLocale): boolean {
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  if (cleaned.length < 2) return false;

  const content = cleaned.replace(RE_TECH_NOISE, ' ').replace(/\s+/g, ' ').trim();
  if (content.length < 2) return false;

  const hasCjk = RE_CJK.test(content);
  const hasKana = RE_KANA.test(content);
  const hasHangul = RE_HANGUL.test(content);
  const hasCyrillic = RE_CYRILLIC.test(content);
  const hasLatinWord = /[a-zA-Z\u00c0-\u024f]{3,}/.test(content);

  if (!hasCjk && !hasKana && !hasHangul && !hasCyrillic && !hasLatinWord) {
    return false;
  }

  switch (targetLocale) {
    case 'zh-CN':
    case 'zh-TW':
      // Already pure Chinese (no Kana, Hangul, Cyrillic, or 3+ letter Latin words)
      return hasKana || hasHangul || hasCyrillic || hasLatinWord;
    case 'en':
      // Already pure ASCII English (no CJK, Kana, Hangul, Cyrillic, or accented non-English letters)
      return hasCjk || hasKana || hasHangul || hasCyrillic || /[\u00c0-\u024f]/.test(content);
    case 'ja':
      // Already contains Japanese Kana without other foreign scripts
      if (hasKana && !hasHangul && !hasCyrillic && !hasLatinWord) return false;
      return hasLatinWord || hasHangul || hasCyrillic || hasCjk;
    case 'ko':
      // Already pure Korean Hangul
      if (hasHangul && !hasCjk && !hasKana && !hasCyrillic && !hasLatinWord) return false;
      return hasCjk || hasKana || hasCyrillic || hasLatinWord;
    case 'ru':
      // Already pure Russian Cyrillic
      if (hasCyrillic && !hasCjk && !hasKana && !hasHangul && !hasLatinWord) return false;
      return hasCjk || hasKana || hasHangul || hasLatinWord;
    case 'es':
      // Spanish shares Latin script with English, so translate foreign scripts and Latin titles
      return hasCjk || hasKana || hasHangul || hasCyrillic || hasLatinWord;
    default:
      return false;
  }
}

export class TitleTranslationIndex {
  private readonly subtitleEngine: LocalSubtitleEngine;
  private store: StoredTitleIndex | null = null;
  private activeRunId = 0;
  private startTimer: NodeJS.Timeout | null = null;
  private running = false;
  private updateListeners = new Set<(locale: AppLocale, entries: Record<string, string>) => void>();

  constructor(subtitleEngine: LocalSubtitleEngine) {
    this.subtitleEngine = subtitleEngine;
  }

  private getFilePath(): string {
    return path.join(app.getPath('userData'), 'title-translation-index.json');
  }

  private loadStore(): StoredTitleIndex {
    if (this.store) return this.store;
    const fp = this.getFilePath();
    try {
      if (fs.existsSync(fp)) {
        const parsed = JSON.parse(fs.readFileSync(fp, 'utf8')) as Partial<StoredTitleIndex>;
        if (parsed && parsed.version === INDEX_VERSION && parsed.locales && typeof parsed.locales === 'object') {
          this.store = {
            version: INDEX_VERSION,
            locales: parsed.locales,
          };
          return this.store;
        }
      }
    } catch {
      // Ignore corrupt cache and rebuild cleanly
    }
    this.store = { version: INDEX_VERSION, locales: {} };
    return this.store;
  }

  private saveStore(): void {
    if (!this.store) return;
    const fp = this.getFilePath();
    try {
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      const tmp = `${fp}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.store), 'utf8');
      fs.renameSync(tmp, fp);
    } catch {
      try {
        fs.writeFileSync(fp, JSON.stringify(this.store), 'utf8');
      } catch {
        // Non-fatal
      }
    }
  }

  public onUpdate(cb: (locale: AppLocale, entries: Record<string, string>) => void): () => void {
    this.updateListeners.add(cb);
    return () => {
      this.updateListeners.delete(cb);
    };
  }

  private emitUpdate(locale: AppLocale, entries: Record<string, string>): void {
    for (const cb of this.updateListeners) {
      try {
        cb(locale, entries);
      } catch {
        // Ignore listener errors
      }
    }
  }

  public getMapForLocale(locale: AppLocale): Record<string, string> {
    const store = this.loadStore();
    return { ...(store.locales[locale] || {}) };
  }

  public getCacheStats(): { count: number; totalBytes: number } {
    const fp = this.getFilePath();
    if (!fs.existsSync(fp)) return { count: 0, totalBytes: 0 };
    try {
      const st = fs.statSync(fp);
      if (!st.isFile() || st.size === 0) return { count: 0, totalBytes: 0 };
      const store = this.loadStore();
      let entries = 0;
      for (const map of Object.values(store.locales)) {
        if (!map) continue;
        for (const v of Object.values(map)) {
          if (v) entries++;
        }
      }
      if (entries === 0) return { count: 0, totalBytes: 0 };
      return { count: 1, totalBytes: st.size };
    } catch {
      return { count: 0, totalBytes: 0 };
    }
  }

  public clear(): { removed: number; freedBytes: number } {
    this.stop();
    this.store = { version: INDEX_VERSION, locales: {} };
    let removed = 0;
    let freedBytes = 0;
    try {
      const fp = this.getFilePath();
      if (fs.existsSync(fp)) {
        try {
          const st = fs.statSync(fp);
          if (st.isFile()) freedBytes = st.size;
        } catch {
          // Ignore
        }
        fs.unlinkSync(fp);
        removed = 1;
      }
    } catch {
      // Ignore
    }
    return { removed, freedBytes };
  }

  public stop(): void {
    this.activeRunId++;
    if (this.startTimer) {
      clearTimeout(this.startTimer);
      this.startTimer = null;
    }
  }

  /**
   * Schedules silent background offline translation of uncached foreign wallpaper titles
   * into the active UI language (`locale`). Safe to call repeatedly on rescan or language change.
   */
  public syncLibrary(
    rawTitles: string[],
    locale: AppLocale,
    isPaused?: () => boolean
  ): void {
    this.stop();
    if (!this.subtitleEngine.isTranslatorAvailable()) return;

    const store = this.loadStore();
    const localeMap = store.locales[locale] || (store.locales[locale] = {});

    // Collect unique uncached titles that need translation into the active UI language
    const pendingByKey = new Map<string, string>();
    for (const raw of rawTitles) {
      const cleaned = (raw || '').replace(/\s+/g, ' ').trim();
      if (!cleaned) continue;
      const key = normalizeTitleKey(cleaned);
      if (!key || localeMap[key] !== undefined || pendingByKey.has(key)) continue;
      if (!titleNeedsOfflineTranslation(cleaned, locale)) continue;
      pendingByKey.set(key, cleaned);
    }

    if (pendingByKey.size === 0) return;

    const runId = ++this.activeRunId;
    const queue = Array.from(pendingByKey.entries());

    this.startTimer = setTimeout(() => {
      this.startTimer = null;
      void this.processQueue(runId, locale, queue, isPaused);
    }, INITIAL_DELAY_MS);
  }

  private async processQueue(
    runId: number,
    locale: AppLocale,
    queue: Array<[string, string]>,
    isPaused?: () => boolean
  ): Promise<void> {
    if (this.running) {
      // Wait briefly if a previous batch is still finishing up
      let waited = 0;
      while (this.running && waited < 10000) {
        if (this.activeRunId !== runId) return;
        await new Promise((r) => setTimeout(r, 250));
        waited += 250;
      }
    }
    if (this.activeRunId !== runId) return;

    this.running = true;
    try {
      const store = this.loadStore();
      const localeMap = store.locales[locale] || (store.locales[locale] = {});

      let cursor = 0;
      while (cursor < queue.length && this.activeRunId === runId) {
        // Yield politely while foreground subtitle generation or user playback tasks run
        while (isPaused?.() && this.activeRunId === runId) {
          await new Promise((r) => setTimeout(r, 1200));
        }
        if (this.activeRunId !== runId) break;

        const slice = queue.slice(cursor, cursor + BATCH_SIZE);
        cursor += slice.length;

        const batchInputs = slice.map(([, title]) => title);
        const translated = await this.subtitleEngine.translateTitlesBatch(batchInputs, locale);
        if (this.activeRunId !== runId) break;

        const delta: Record<string, string> = {};
        let changed = false;
        for (let i = 0; i < slice.length; i++) {
          const [key, orig] = slice[i];
          const tr = (translated[i] || '').trim();
          if (tr && normalizeTitleKey(tr) !== key && tr !== orig) {
            localeMap[key] = tr;
            delta[key] = tr;
            changed = true;
          } else {
            // Store empty sentinel so untranslatable titles (e.g. brand codes) aren't re-queried every launch
            localeMap[key] = '';
            changed = true;
          }
        }

        if (changed) {
          // Enforce memory/disk cap smoothly
          const keys = Object.keys(localeMap);
          if (keys.length > MAX_ENTRIES_PER_LOCALE) {
            const dropCount = keys.length - MAX_ENTRIES_PER_LOCALE;
            for (let i = 0; i < dropCount; i++) {
              delete localeMap[keys[i]];
            }
          }
          this.saveStore();
          if (Object.keys(delta).length > 0) {
            this.emitUpdate(locale, delta);
          }
        }

        if (cursor < queue.length && this.activeRunId === runId) {
          await new Promise((r) => setTimeout(r, INTER_BATCH_DELAY_MS));
        }
      }
    } finally {
      this.running = false;
    }
  }
}
