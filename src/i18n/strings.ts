import { PresetId } from '../types';

export type Locale = 'zh' | 'en';

export interface Messages {
  videos: string;
  images: string;
  theme: string;
  back: string;
  appearance: string;
  auto: string;
  light: string;
  dark: string;
  presets: string;
  desktop: string;
  material: string;
  windowMaterial: string;
  uiMaterial: string;
  windowTransitions: string;
  matOff: string;
  matClear: string;
  matBlur: string;
  uiMatOff: string;
  uiMatGlass: string;
  uiMatBlur: string;
  low: string;
  medium: string;
  high: string;
  general: string;
  autoStart: string;
  startupOff: string;
  startupNormal: string;
  startupScheduled: string;
  silentStart: string;
  closeToTray: string;
  desktopIcons: string;
  taskbar: string;
  hideShortcutArrow: string;
  restoreShortcutArrow: string;
  shortcutArrowConfirmDesc: string;
  confirmContinue: string;
  onboardingStepShortcutArrow: string;
  onboardingDescShortcutArrow: string;
  dblDesktop: string;
  dblCtrl: string;
  hotkey: string;
  hotkeyNone: string;
  hotkeyPress: string;
  hotkeyConflict: string;
  linkTarget: string;
  chipIcons: string;
  chipTaskbar: string;
  onboardingWelcome: string;
  onboardingStart: string;
  onboardingSkip: string;
  onboardingNext: string;
  onboardingPrev: string;
  onboardingFinish: string;
  onboardingStepAppearance: string;
  onboardingStepPresets: string;
  onboardingStepMedia: string;
  onboardingStepDesktop: string;
  onboardingStepDblDesktop: string;
  onboardingDescDblDesktop: string;
  onboardingStepDblCtrl: string;
  onboardingDescDblCtrl: string;
  onboardingStepHotkey: string;
  onboardingDescHotkey: string;
  onboardingStepDblEsc: string;
  onboardingDescDblEsc: string;
  onboardingStepAutoStart: string;
  onboardingDescAutoStart: string;
  onboardingTryHint: string;
  onboardingTriedDone: string;
  onboardingEnable: string;
  onboardingNoThanks: string;
  onboardingStepSecurity: string;
  onboardingPasscodeSet: string;
  onboardingPasscodeDone: string;
  tourTabsTitle: string;
  tourTabsDesc: string;
  tourSearchTitle: string;
  tourSearchDesc: string;
  tourFilterTitle: string;
  tourFilterDesc: string;
  tourRefreshTitle: string;
  tourRefreshDesc: string;
  tourSettingsTitle: string;
  tourSettingsDesc: string;
  tourCardTitle: string;
  tourCardDesc: string;
  tourDone: string;
  loopSingle: string;
  loopList: string;
  playbackRate: string;
  speedingUp: string;
  pinWindow: string;
  unpinWindow: string;
  miniPlayer: string;
  exitMiniPlayer: string;
  autoHideOnLeave: string;
  closeWindow: string;
  previousItem: string;
  nextItem: string;
  play: string;
  pause: string;
  mute: string;
  unmute: string;
  fullscreen: string;
  contentFilter: string;
  filterAll: string;
  filterSafe: string;
  filterAdult: string;
  folders: string;
  addFolder: string;
  refresh: string;
  emptyVideos: string;
  emptyImages: string;
  noResults: string;
  search: string;
  clear: string;
  cancel: string;
  passcode: string;
  passcodeOff: string;
  passcodePin: string;
  passcodePattern: string;
  passcodeChange: string;
  lockTrigger: string;
  lockOnWindow: string;
  lockOnApp: string;
  passcodeEnter: string;
  passcodeNew: string;
  passcodeConfirm: string;
  passcodeVerify: string;
  passcodeMismatch: string;
  passcodeWrong: string;
  passcodeTooShort: string;
  sort: string;
  filter: string;
  showHidden: string;
  hiddenBadge: string;
  unhideItem: string;
  unhideSelected: string;
  unhiddenToastPrefix: string;
  playlist: string;
  sortAsc: string;
  sortDesc: string;
  sortRecent: string;
  sortName: string;
  sortDate: string;
  selectAll: string;
  deselectAll: string;
  selectedPrefix: string;
  selectedSuffix: string;
  exportSelected: string;
  exportedPrefix: string;
  hideItem: string;
  hideSelected: string;
  hiddenToastPrefix: string;
  hiddenItems: string;
  manageHidden: string;
  hiddenEmpty: string;
  restoreItem: string;
  restoreAll: string;
  restoredAllToast: string;
  details: string;
  saveAs: string;
  savedSuccess: string;
  applyInWe: string;
  appliedInWe: string;
  weNotInstalled: string;
  openInSteam: string;
  openInExplorer: string;
  detailSectionFile: string;
  detailSectionMedia: string;
  detailSectionProject: string;
  detailLabels: Record<string, string>;
  workshop: string;
  presetNames: Record<PresetId, string>;
  checkUpdate: string;
  autoUpdate: string;
  updateChecking: string;
  updateUpToDate: string;
  updateNewVersion: string;
  updateDownloading: string;
  updateReady: string;
  updateReadyToast: string;
  updateDeferredToast: string;
  updateInstalling: string;
  updateFailed: string;
  updateDownloadFailed: string;
  updateRetry: string;
  feedback: string;
  feedbackOpen: string;
  feedbackBug: string;
  feedbackFeature: string;
  feedbackExp: string;
  feedbackTitlePh: string;
  feedbackBodyPh: string;
  feedbackSubmit: string;
  feedbackCopy: string;
  feedbackOpened: string;
  feedbackCopied: string;
}

const ZH: Messages = {
  videos: '视频',
  images: '预览图',
  theme: '设置',
  back: '返回',
  appearance: '外观',
  auto: '自动',
  light: '浅色',
  dark: '深色',
  presets: '预设',
  desktop: '桌面',
  material: '材质',
  windowMaterial: '窗口材质',
  uiMaterial: '应用内材质',
  windowTransitions: '窗口动画',
  matOff: '关闭',
  matClear: '云母',
  matBlur: '亚克力',
  uiMatOff: '关闭',
  uiMatGlass: '玻璃',
  uiMatBlur: '模糊',
  low: '低',
  medium: '中',
  high: '高',
  general: '常规',
  autoStart: '开机启动',
  startupOff: '关闭',
  startupNormal: '普通',
  startupScheduled: '计划任务',
  silentStart: '静默启动',
  closeToTray: '托盘驻留',
  desktopIcons: '桌面图标',
  taskbar: '任务栏',
  hideShortcutArrow: '隐藏桌面角标',
  restoreShortcutArrow: '恢复桌面角标',
  shortcutArrowConfirmDesc:
    '此操作需要管理员授权，并会短暂刷新文件资源管理器（当前已打开的文件夹窗口将会被关闭），是否继续？',
  confirmContinue: '继续',
  onboardingStepShortcutArrow: '隐藏桌面角标',
  onboardingDescShortcutArrow:
    '去除 Windows 桌面快捷方式左下角的小箭头，让桌面图标更清爽（需管理员授权并短暂刷新桌面）。',
  dblDesktop: '双击桌面',
  dblCtrl: '双击 Ctrl',
  hotkey: '快捷键',
  hotkeyNone: '未设置',
  hotkeyPress: '请按键...',
  hotkeyConflict: '已被占用',
  linkTarget: '联动',
  chipIcons: '图标',
  chipTaskbar: '任务栏',
  onboardingWelcome: '欢迎使用 Wallpaper++',
  onboardingStart: '开始设置',
  onboardingSkip: '跳过',
  onboardingNext: '下一步',
  onboardingPrev: '上一步',
  onboardingFinish: '进入应用',
  onboardingStepAppearance: '外观与材质',
  onboardingStepPresets: '主题配色',
  onboardingStepMedia: '媒体与分级',
  onboardingStepDesktop: '桌面与自启',
  onboardingStepDblDesktop: '双击桌面',
  onboardingDescDblDesktop: '双击桌面空白处，即可平滑隐藏或恢复桌面图标与任务栏。',
  onboardingStepDblCtrl: '双击 Ctrl',
  onboardingDescDblCtrl: '在任意界面快速连按两次 Ctrl，即可一键隐匿或恢复桌面。',
  onboardingStepHotkey: '自定义快捷键',
  onboardingDescHotkey: '设置一组顺手的全局快捷键，随时一键隐藏或恢复桌面。',
  onboardingStepDblEsc: '双击 ESC 快速退出',
  onboardingDescDblEsc:
    '在任意界面（包括全屏播放视频时）快速连按两次 ESC 键，即可立即关闭窗口；单击 ESC 仍用于退出全屏或返回上一级，互不冲突。',
  onboardingStepAutoStart: '开机自启',
  onboardingDescAutoStart: '开启后，桌面隐匿与快捷键将在每次开机时于后台静默就绪，无需手动启动。',
  onboardingTryHint: '现在试试看',
  onboardingTriedDone: '已体验',
  onboardingEnable: '开启',
  onboardingNoThanks: '不用了',
  onboardingStepSecurity: '隐私密码',
  onboardingPasscodeSet: '设置密码',
  onboardingPasscodeDone: '已开启',
  tourTabsTitle: '视频与预览图切换',
  tourTabsDesc: '在这里一键切换浏览本地动态壁纸视频或静态预览图。',
  tourSearchTitle: '快速搜索',
  tourSearchDesc: '点击展开搜索框，按名称实时过滤你想找的壁纸与视频。',
  tourFilterTitle: '筛选与排序',
  tourFilterDesc: '调整排序方式、内容分级，也可随时打开「显示已隐藏」找回隐藏项。',
  tourRefreshTitle: '重新扫描目录',
  tourRefreshDesc: '新增了创意工坊壁纸或本地文件时，点这里即可立刻刷新列表。',
  tourSettingsTitle: '设置与个性化',
  tourSettingsDesc: '主题配色、透明/模糊材质、桌面隐匿、隐藏项管理与自动更新都在这里。',
  tourCardTitle: '壁纸卡片操作',
  tourCardDesc: '左键点击立即播放，右键可查看详情、另存或隐藏，从空白处拖拽可框选批量操作。',
  tourDone: '开始使用',
  loopSingle: '单集循环',
  loopList: '列表循环',
  playbackRate: '倍速',
  speedingUp: '倍速中',
  pinWindow: '窗口置顶',
  unpinWindow: '取消置顶',
  miniPlayer: '小窗播放',
  exitMiniPlayer: '返回大窗',
  autoHideOnLeave: '移开隐藏',
  closeWindow: '关闭窗口',
  previousItem: '上一个',
  nextItem: '下一个',
  play: '播放',
  pause: '暂停',
  mute: '静音',
  unmute: '取消静音',
  fullscreen: '全屏',
  contentFilter: '分级',
  filterAll: '全部',
  filterSafe: '常规',
  filterAdult: '成人',
  folders: '目录',
  addFolder: '添加',
  refresh: '刷新',
  emptyVideos: '暂无视频',
  emptyImages: '暂无预览图',
  noResults: '无匹配结果',
  search: '搜索',
  clear: '清除',
  cancel: '取消',
  passcode: '密码',
  passcodeOff: '关闭',
  passcodePin: '数字',
  passcodePattern: '图形',
  passcodeChange: '修改',
  lockTrigger: '验证时机',
  lockOnWindow: '关闭窗口',
  lockOnApp: '退出程序',
  passcodeEnter: '输入密码',
  passcodeNew: '设置密码',
  passcodeConfirm: '确认密码',
  passcodeVerify: '验证密码',
  passcodeMismatch: '两次不一致',
  passcodeWrong: '密码错误',
  passcodeTooShort: '至少连接 4 点',
  sort: '排序',
  filter: '筛选',
  showHidden: '显示已隐藏',
  hiddenBadge: '已隐藏',
  unhideItem: '取消隐藏',
  unhideSelected: '批量取消隐藏',
  unhiddenToastPrefix: '已取消隐藏',
  playlist: '播放列表',
  sortAsc: '正序',
  sortDesc: '倒序',
  sortRecent: '最近观看',
  sortName: '文件名称',
  sortDate: '文件日期',
  selectAll: '全选',
  deselectAll: '取消全选',
  selectedPrefix: '已选',
  selectedSuffix: '项',
  exportSelected: '批量导出',
  exportedPrefix: '已导出',
  hideItem: '隐藏',
  hideSelected: '批量隐藏',
  hiddenToastPrefix: '已隐藏',
  hiddenItems: '已隐藏项目',
  manageHidden: '管理',
  hiddenEmpty: '暂无已隐藏的视频或预览图',
  restoreItem: '恢复',
  restoreAll: '全部恢复',
  restoredAllToast: '已恢复全部隐藏项',
  details: '详情',
  saveAs: '另存为',
  savedSuccess: '已保存',
  applyInWe: '应用到 Wallpaper Engine',
  appliedInWe: '已应用到 Wallpaper Engine',
  weNotInstalled: '未检测到 Wallpaper Engine',
  openInSteam: '在 Steam 创意工坊查看',
  openInExplorer: '在资源管理器中打开',
  detailSectionFile: '文件信息',
  detailSectionMedia: '媒体信息',
  detailSectionProject: 'Wallpaper 信息',
  detailLabels: {
    fileName: '文件名',
    format: '格式',
    fileSize: '大小',
    createdAt: '创建时间',
    modifiedAt: '修改时间',
    resolution: '分辨率',
    duration: '时长',
    fps: '帧率',
    videoCodec: '视频编码',
    audioCodec: '音频编码',
    bitrate: '平均码率',
    mediaCreatedAt: '媒体创建时间',
    takenAt: '拍摄时间',
    camera: '拍摄设备',
    exposureInfo: '曝光参数',
    software: '制作软件',
    projectTitle: '壁纸标题',
    projectType: '壁纸类型',
    contentRating: '内容分级',
    tags: '标签',
    workshopId: '创意工坊 ID',
    visibility: '可见性',
    version: '版本',
    description: '简介',
  },
  workshop: '创意工坊',
  presetNames: {
    azure: '晴空',
    graphite: '石墨',
    sage: '松烟',
    apricot: '暖杏',
    iris: '暮紫',
    rose: '绯樱',
  },
  checkUpdate: '检查更新',
  autoUpdate: '自动更新',
  updateChecking: '检查中…',
  updateUpToDate: '已是最新',
  updateNewVersion: '新版本',
  updateDownloading: '下载中',
  updateReady: '立即更新',
  updateReadyToast: '新版本已就绪，即将静默更新…',
  updateDeferredToast: '新版本已下载，退出播放后自动更新',
  updateInstalling: '静默更新中…',
  updateFailed: '检查失败',
  updateDownloadFailed: '更新失败',
  updateRetry: '重试',
  feedback: '意见与反馈',
  feedbackOpen: '去反馈',
  feedbackBug: '问题反馈',
  feedbackFeature: '功能建议',
  feedbackExp: '体验优化',
  feedbackTitlePh: '简短标题 *',
  feedbackBodyPh: '请描述你遇到的问题、复现步骤或功能建议… *',
  feedbackSubmit: '提交到 GitHub Issues',
  feedbackCopy: '复制内容',
  feedbackOpened: '已打开 GitHub 反馈页面',
  feedbackCopied: '已复制到剪贴板',
};

const EN: Messages = {
  videos: 'Videos',
  images: 'Previews',
  theme: 'Settings',
  back: 'Back',
  appearance: 'Appearance',
  auto: 'Auto',
  light: 'Light',
  dark: 'Dark',
  presets: 'Presets',
  desktop: 'Desktop',
  material: 'Material',
  windowMaterial: 'Window Material',
  uiMaterial: 'In-App Material',
  windowTransitions: 'Window Animations',
  matOff: 'Off',
  matClear: 'Mica',
  matBlur: 'Acrylic',
  uiMatOff: 'Off',
  uiMatGlass: 'Glass',
  uiMatBlur: 'Blur',
  low: 'Low',
  medium: 'Mid',
  high: 'High',
  general: 'General',
  autoStart: 'Auto Start',
  startupOff: 'Off',
  startupNormal: 'Normal',
  startupScheduled: 'Task',
  silentStart: 'Silent Start',
  closeToTray: 'Tray',
  desktopIcons: 'Desktop Icons',
  taskbar: 'Taskbar',
  hideShortcutArrow: 'Hide Shortcut Arrow',
  restoreShortcutArrow: 'Restore Shortcut Arrow',
  shortcutArrowConfirmDesc:
    'This requires Administrator permission and will briefly restart File Explorer (open folder windows will be closed). Continue?',
  confirmContinue: 'Continue',
  onboardingStepShortcutArrow: 'Hide Shortcut Arrow',
  onboardingDescShortcutArrow:
    'Remove the small shortcut arrow overlay on Windows desktop icons for a cleaner look (requires UAC and briefly refreshes Explorer).',
  dblDesktop: 'Desktop ×2',
  dblCtrl: 'Ctrl ×2',
  hotkey: 'Hotkey',
  hotkeyNone: 'None',
  hotkeyPress: 'Press...',
  hotkeyConflict: 'In Use',
  linkTarget: 'Link',
  chipIcons: 'Icons',
  chipTaskbar: 'Taskbar',
  onboardingWelcome: 'Welcome to Wallpaper++',
  onboardingStart: 'Get Started',
  onboardingSkip: 'Skip',
  onboardingNext: 'Next',
  onboardingPrev: 'Back',
  onboardingFinish: 'Enter App',
  onboardingStepAppearance: 'Appearance',
  onboardingStepPresets: 'Theme Colors',
  onboardingStepMedia: 'Media & Rating',
  onboardingStepDesktop: 'Desktop & Auto Start',
  onboardingStepDblDesktop: 'Double-Click Desktop',
  onboardingDescDblDesktop:
    'Double-click an empty spot on your desktop to smoothly hide or restore icons and taskbar.',
  onboardingStepDblCtrl: 'Double-Tap Ctrl',
  onboardingDescDblCtrl:
    'Press Ctrl twice quickly from anywhere to hide or restore your desktop.',
  onboardingStepHotkey: 'Custom Hotkey',
  onboardingDescHotkey:
    'Set a convenient global shortcut to toggle desktop visibility anytime.',
  onboardingStepDblEsc: 'Double-Tap ESC to Close',
  onboardingDescDblEsc:
    'Press ESC twice quickly from anywhere (including fullscreen video) to close the window immediately; a single ESC still exits fullscreen or goes back.',
  onboardingStepAutoStart: 'Auto Start',
  onboardingDescAutoStart:
    'Start silently in the background on login so desktop hiding and shortcuts are always ready.',
  onboardingTryHint: 'Try it now',
  onboardingTriedDone: 'Nice!',
  onboardingEnable: 'Enable',
  onboardingNoThanks: 'No Thanks',
  onboardingStepSecurity: 'Passcode',
  onboardingPasscodeSet: 'Set Passcode',
  onboardingPasscodeDone: 'Enabled',
  tourTabsTitle: 'Videos & Previews',
  tourTabsDesc: 'Switch between your local wallpaper videos and preview images anytime.',
  tourSearchTitle: 'Quick Search',
  tourSearchDesc: 'Click to expand search and filter your media library by name in real time.',
  tourFilterTitle: 'Filter & Sort',
  tourFilterDesc: 'Change sorting, content rating, or toggle Show Hidden to view hidden items.',
  tourRefreshTitle: 'Rescan Library',
  tourRefreshDesc: 'Click here to refresh whenever you subscribe to new Workshop items or add files.',
  tourSettingsTitle: 'Settings & Personalization',
  tourSettingsDesc: 'Customize themes, transparent/blur material, desktop hiding, hidden items, and updates.',
  tourCardTitle: 'Media Cards',
  tourCardDesc: 'Click to play, right-click for details or hide, or drag from empty space to box-select.',
  tourDone: 'Got It',
  loopSingle: 'Repeat One',
  loopList: 'Repeat All',
  playbackRate: 'Speed',
  speedingUp: 'Speeding',
  pinWindow: 'Always on Top',
  unpinWindow: 'Unpin Window',
  miniPlayer: 'Mini Player',
  exitMiniPlayer: 'Exit Mini Player',
  autoHideOnLeave: 'Hide on Leave',
  closeWindow: 'Close Window',
  previousItem: 'Previous',
  nextItem: 'Next',
  play: 'Play',
  pause: 'Pause',
  mute: 'Mute',
  unmute: 'Unmute',
  fullscreen: 'Fullscreen',
  contentFilter: 'Rating',
  filterAll: 'All',
  filterSafe: 'Safe',
  filterAdult: 'Mature',
  folders: 'Folders',
  addFolder: 'Add',
  refresh: 'Scan',
  emptyVideos: 'No Videos',
  emptyImages: 'No Previews',
  noResults: 'No Matches',
  search: 'Search',
  clear: 'Clear',
  cancel: 'Cancel',
  passcode: 'Passcode',
  passcodeOff: 'Off',
  passcodePin: 'PIN',
  passcodePattern: 'Pattern',
  passcodeChange: 'Change',
  lockTrigger: 'Require On',
  lockOnWindow: 'Window Close',
  lockOnApp: 'App Quit',
  passcodeEnter: 'Enter Passcode',
  passcodeNew: 'New Passcode',
  passcodeConfirm: 'Confirm',
  passcodeVerify: 'Verify',
  passcodeMismatch: 'Mismatch',
  passcodeWrong: 'Incorrect',
  passcodeTooShort: 'Min 4 Dots',
  sort: 'Sort',
  filter: 'Filter',
  showHidden: 'Show Hidden',
  hiddenBadge: 'Hidden',
  unhideItem: 'Unhide',
  unhideSelected: 'Unhide',
  unhiddenToastPrefix: 'Unhidden',
  playlist: 'Playlist',
  sortAsc: 'Ascending',
  sortDesc: 'Descending',
  sortRecent: 'Recent',
  sortName: 'Name',
  sortDate: 'Date',
  selectAll: 'Select All',
  deselectAll: 'Deselect All',
  selectedPrefix: 'Selected',
  selectedSuffix: '',
  exportSelected: 'Export',
  exportedPrefix: 'Exported',
  hideItem: 'Hide',
  hideSelected: 'Hide',
  hiddenToastPrefix: 'Hidden',
  hiddenItems: 'Hidden Items',
  manageHidden: 'Manage',
  hiddenEmpty: 'No hidden videos or previews',
  restoreItem: 'Restore',
  restoreAll: 'Restore All',
  restoredAllToast: 'Restored all hidden items',
  details: 'Details',
  saveAs: 'Save As',
  savedSuccess: 'Saved',
  applyInWe: 'Apply in Wallpaper Engine',
  appliedInWe: 'Applied in Wallpaper Engine',
  weNotInstalled: 'Wallpaper Engine not found',
  openInSteam: 'View in Steam Workshop',
  openInExplorer: 'Show in Explorer',
  detailSectionFile: 'File',
  detailSectionMedia: 'Media',
  detailSectionProject: 'Wallpaper Project',
  detailLabels: {
    fileName: 'File Name',
    format: 'Format',
    fileSize: 'Size',
    createdAt: 'Created',
    modifiedAt: 'Modified',
    resolution: 'Resolution',
    duration: 'Duration',
    fps: 'Frame Rate',
    videoCodec: 'Video Codec',
    audioCodec: 'Audio Codec',
    bitrate: 'Bitrate',
    mediaCreatedAt: 'Media Created',
    takenAt: 'Date Taken',
    camera: 'Camera',
    exposureInfo: 'Exposure',
    software: 'Software',
    projectTitle: 'Title',
    projectType: 'Type',
    contentRating: 'Rating',
    tags: 'Tags',
    workshopId: 'Workshop ID',
    visibility: 'Visibility',
    version: 'Version',
    description: 'Description',
  },
  workshop: 'Workshop',
  presetNames: {
    azure: 'Azure',
    graphite: 'Graphite',
    sage: 'Sage',
    apricot: 'Apricot',
    iris: 'Iris',
    rose: 'Rose',
  },
  checkUpdate: 'Check for Updates',
  autoUpdate: 'Auto Update',
  updateChecking: 'Checking…',
  updateUpToDate: 'Up to date',
  updateNewVersion: 'New Version',
  updateDownloading: 'Downloading',
  updateReady: 'Restart to Update',
  updateReadyToast: 'Update ready, restarting silently…',
  updateDeferredToast: 'Update downloaded; will install after playback',
  updateInstalling: 'Updating silently…',
  updateFailed: 'Check failed',
  updateDownloadFailed: 'Update failed',
  updateRetry: 'Retry',
  feedback: 'Feedback & Suggestions',
  feedbackOpen: 'Send Feedback',
  feedbackBug: 'Bug Report',
  feedbackFeature: 'Feature Idea',
  feedbackExp: 'Experience',
  feedbackTitlePh: 'Short title *',
  feedbackBodyPh: 'Describe the issue, steps to reproduce, or your suggestion… *',
  feedbackSubmit: 'Submit to GitHub Issues',
  feedbackCopy: 'Copy Markdown',
  feedbackOpened: 'Opened GitHub Issues',
  feedbackCopied: 'Copied to clipboard',
};

export function resolveLocale(raw?: string): Locale {
  const lang = (raw || navigator.language || 'en').toLowerCase();
  return lang.startsWith('zh') ? 'zh' : 'en';
}

export function getMessages(locale: Locale): Messages {
  return locale === 'zh' ? ZH : EN;
}
