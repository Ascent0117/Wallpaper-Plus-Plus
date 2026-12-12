import { LANGUAGE_OPTIONS, LanguageSetting, Locale, Messages } from './types';
import { ZH_CN } from './locales/zh-CN';
import { ZH_TW } from './locales/zh-TW';
import { EN } from './locales/en';
import { JA } from './locales/ja';
import { KO } from './locales/ko';
import { RU } from './locales/ru';
import { ES } from './locales/es';

export type { Locale, LanguageSetting, Messages };
export { LANGUAGE_OPTIONS };

const LOCALE_MAP: Record<Locale, Messages> = {
  'zh-CN': ZH_CN,
  'zh-TW': ZH_TW,
  en: EN,
  ja: JA,
  ko: KO,
  ru: RU,
  es: ES,
};

export function resolveLocale(raw?: string): Locale {
  const lang = (raw || navigator.language || 'en').toLowerCase().replace('_', '-');
  if (lang.startsWith('zh')) {
    if (lang.includes('tw') || lang.includes('hk') || lang.includes('mo') || lang.includes('hant')) {
      return 'zh-TW';
    }
    return 'zh-CN';
  }
  if (lang.startsWith('ja')) return 'ja';
  if (lang.startsWith('ko')) return 'ko';
  if (lang.startsWith('ru')) return 'ru';
  if (lang.startsWith('es')) return 'es';
  return 'en';
}

export function resolveEffectiveLocale(
  setting: LanguageSetting | undefined,
  systemLocaleRaw?: string
): Locale {
  if (setting && setting !== 'system' && setting in LOCALE_MAP) {
    return setting;
  }
  return resolveLocale(systemLocaleRaw);
}

export function getMessages(locale: Locale): Messages {
  return LOCALE_MAP[locale] || EN;
}
