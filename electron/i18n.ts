import { AppLocale, LanguageSetting } from './types';

export interface MainI18nStrings {
  showWindow: string;
  toggleHide: string;
  desktopIcons: string;
  taskbar: string;
  quit: string;
  updateAvailableTitle: (version: string) => string;
  updateAvailableBody: string;
}

export function resolveSystemLocale(raw?: string): AppLocale {
  const lang = (raw || 'en').toLowerCase().replace('_', '-');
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
  systemLocaleRaw: string
): AppLocale {
  if (setting && setting !== 'system') {
    return setting;
  }
  return resolveSystemLocale(systemLocaleRaw);
}

const MAIN_STRINGS: Record<AppLocale, MainI18nStrings> = {
  'zh-CN': {
    showWindow: '显示窗口',
    toggleHide: '切换隐藏桌面',
    desktopIcons: '桌面图标',
    taskbar: '任务栏',
    quit: '退出',
    updateAvailableTitle: (v) => `Wallpaper++ v${v} 新版本可用`,
    updateAvailableBody: '点击立即静默下载并更新到最新版本。',
  },
  'zh-TW': {
    showWindow: '顯示視窗',
    toggleHide: '切換隱藏桌面',
    desktopIcons: '桌面圖示',
    taskbar: '工作列',
    quit: '結束',
    updateAvailableTitle: (v) => `Wallpaper++ v${v} 新版本可用`,
    updateAvailableBody: '點擊立即靜默下載並更新至最新版本。',
  },
  en: {
    showWindow: 'Show Window',
    toggleHide: 'Toggle Hide',
    desktopIcons: 'Desktop Icons',
    taskbar: 'Taskbar',
    quit: 'Quit',
    updateAvailableTitle: (v) => `Wallpaper++ v${v} Available`,
    updateAvailableBody: 'Click to download and install the latest update silently.',
  },
  ja: {
    showWindow: 'ウィンドウを表示',
    toggleHide: 'デスクトップ表示切替',
    desktopIcons: 'デスクトップアイコン',
    taskbar: 'タスクバー',
    quit: '終了',
    updateAvailableTitle: (v) => `Wallpaper++ v${v} が利用可能`,
    updateAvailableBody: 'クリックして最新バージョンをバックグラウンド更新します。',
  },
  ko: {
    showWindow: '창 표시',
    toggleHide: '바탕화면 숨기기 전환',
    desktopIcons: '바탕화면 아이콘',
    taskbar: '작업 표시줄',
    quit: '종료',
    updateAvailableTitle: (v) => `Wallpaper++ v${v} 새 버전 사용 가능`,
    updateAvailableBody: '클릭하여 최신 버전으로 자동 업데이트하세요.',
  },
  ru: {
    showWindow: 'Показать окно',
    toggleHide: 'Скрыть/показать рабочий стол',
    desktopIcons: 'Значки рабочего стола',
    taskbar: 'Панель задач',
    quit: 'Выход',
    updateAvailableTitle: (v) => `Доступна версия Wallpaper++ v${v}`,
    updateAvailableBody: 'Нажмите, чтобы тихо скачать и установить обновление.',
  },
  es: {
    showWindow: 'Mostrar ventana',
    toggleHide: 'Ocultar/mostrar escritorio',
    desktopIcons: 'Iconos del escritorio',
    taskbar: 'Barra de tareas',
    quit: 'Salir',
    updateAvailableTitle: (v) => `Wallpaper++ v${v} disponible`,
    updateAvailableBody: 'Haz clic para descargar e instalar la actualización automáticamente.',
  },
};

export function getMainStrings(locale: AppLocale): MainI18nStrings {
  return MAIN_STRINGS[locale] || MAIN_STRINGS.en;
}
