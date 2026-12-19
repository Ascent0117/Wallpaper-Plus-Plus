# Wallpaper++

[中文](#简介) | [English](#overview) | [🌐 官方网站 / Website](https://wallpaper-plus-plus.pages.dev)

---

## 简介

**Wallpaper++** 是一款采用极简液态玻璃设计风格的 Windows 桌面媒体浏览与播放工具，专为 Steam Wallpaper Engine 创意工坊（AppID `431960`）视频壁纸、预览图及本地媒体文件夹打造，同时内置原生桌面图标与任务栏平滑隐匿工具。

### 核心特性
- **创意工坊与本地媒体管理**：自动发现 Steam 创意工坊（`431960`）中的标准视频壁纸与预览图（不解包专有 `.pkg` 文件），支持添加任意本地文件夹、实时名称搜索、分级筛选（常规 / 成人）、多维排序（最近观看 / 文件名称 / 文件日期），以及步进自适应列数与贝塞尔曲线变速重排动画。
- **纯离线开源字幕与 7 语种全球化**：内置 100% 开源本地 AI 语音识别与翻译引擎（Whisper + Silero VAD + Qwen2.5，Vulkan GPU 加速），安装包内置轻量档、检测到独显 ≥4GB 自动推荐并支持国内魔搭 ModelScope / HuggingFace 双通道一键下载高精度档无缝热切；依托 Windows Media Foundation 原生流式提取音轨（数小时大视频 <15MB 内存全量识别）、支持设置内开启「后台闲时自动生成字幕」、0ms 缓存复用及原片删除自动清理；应用、托盘与官网均完整支持简体中文、繁体中文、English、日本語、한국어、Русский、Español 7 种语言。
- **高能波形播放、小窗画中画与置顶**：底部胶囊集成与进度条 60fps 逐像素同步的**高能音频波形**（按视频平均音量智能推算高能起伏，兼容大体积与静音视频）、7 档弹出式倍速（0.5x–3x，含 4K60 硬解防卡顿兜底）、长按画面或右键交错双箭头「倍速中」动画、方向键 ±3s 精准定位与 4x 快退，底部控制栏、播放列表与字幕支持窗口/全屏自适应缩放；右上角提供极简扁平详情、**窗口置顶**与**小窗播放（画中画）**，小窗默认置顶并支持「移开隐藏」（隐藏任务栏图标、完全隐匿鼠标穿透并自动暂停，移回原地满尺寸无缩放瞬时续播）。
- **卡片右键、隐藏与批量导出**：右键查看 `project.json` 与 MP4 / EXIF 媒体元信息（无空字段）、另存为、直接应用到 Wallpaper Engine、跳转 Steam 创意工坊、隐藏项目或打开所在文件夹；长按或空白处拖拽进入多选模式，支持触碰即选框选、`Ctrl+A`、`Ctrl/Shift` 点选、批量隐藏与批量导出。
- **原生窗口体验、桌面隐匿与角标清理**：由独立静态编译的 Rust Win32 引擎与原生边缘停留缩放 DLL（`wpp-edge-dwell.dll`）驱动，兼顾 Win10/11 原生贴靠分屏、240ms 边缘停留防误触缩放与 0 延迟 Win11 玻璃边距保持；支持 220ms 无闪烁渐隐隐藏/恢复桌面图标与多屏任务栏（双击桌面空白、双击 `Ctrl` 或自定义快捷键），并内置重启防黑块的桌面快捷方式角标清理。
- **双材质体系、隐私锁与自动更新**：内置 6 套配色主题、可打断径向扩散换色动效、浅/深色自适应、独立调节**窗口材质**（Windows 11 原生关闭 / 云母 / 亚克力）与**应用内材质**（关闭 / 玻璃 / 模糊）、6 位数字 / 9 点图形隐私锁、全屏单按与双击 ESC 防误触退出、官方双线自动切换更新，以及托盘极低内存驻留与首次启动互动引导。

### 安装步骤

#### 方式一：直接下载发布版（推荐）
前往 [Wallpaper++ 官方网站](https://wallpaper-plus-plus.pages.dev) 或本仓库的 **[Releases](https://github.com/Ascent0117/Wallpaper-Plus-Plus/releases/latest)** 页面下载最新版（Windows 10 / 11 x64）：
- **安装版（Setup，推荐日常秒开）**：下载最新版 `Setup` 安装包 — 支持自定义安装路径、自动创建桌面/开始菜单快捷方式及应用内一键静默更新。
- **便携版（Portable，免安装单文件）**：下载最新版 `Portable` 便携版 — 拷贝即用。

#### 方式二：从源码构建
环境要求：**Windows 10 / 11 (x64)**、**Node.js 20+**、**Rust Toolchain (Cargo)**（用于编译 `native-helper`）。

```bash
# 1. 安装前端与 Electron 依赖
npm install

# 2. 编译原生 Win32 桌面辅助程序并输出至 build/wpp-desktop-helper.exe
npm run build:helper

# 3. 编译渲染进程与 Electron 主进程
npm run build
```

### 运行与打包方式

```bash
# 本地启动应用（自动编译后启动 Electron）
npm start

# 仅启动 Vite 渲染层开发服务器
npm run dev:renderer

# 同时打包便携版 (Portable) 与安装版 (Setup) 到 release/
npm run pack:all

# 单独打包便携版或安装版
npm run pack:portable
npm run pack:setup
```

### 目录结构说明

```text
Wallpaper++/
├── build/                    # 打包静态资源（icon.ico / icon.png / blank.ico；辅助程序编译后输出至此）
├── electron/                 # Electron 主进程代码
│   ├── main.ts               # 应用生命周期、托盘低内存驻留、全局快捷键、IPC 处理器
│   ├── preload.ts            # 安全的 contextBridge IPC 暴露层
│   ├── steamScanner.ts       # Steam 创意工坊 (431960) 与本地媒体目录扫描
│   ├── mediaMetadata.ts      # 零依赖 MP4 / EXIF / project.json 元数据解析器
│   ├── mediaEnergy.ts        # MP4 音频/帧能量快速解析器（高能波形兜底引擎）
│   ├── windowEffects.ts      # Win11 原生云母/亚克力材质、原生最大化/还原与边缘停留 DLL 桥接
│   ├── desktopBridge.ts      # 与 Rust 原生辅助程序的 JSON 行协议桥接
│   ├── shortcutArrow.ts      # Windows 桌面快捷方式角标隐藏/恢复与图标缓存重建
│   ├── startupManager.ts     # 开机启动管理（注册表普通启动 / 计划任务开机启动）
│   ├── updater.ts            # 应用内自动更新引擎（官方双线测速自动切换与 SHA-256 校验）
│   └── settingsStore.ts      # 本地持久化配置与密码哈希存储
├── native-helper/            # Rust 原生 Win32 桌面隐匿辅助程序 + 边缘停留缩放 / 玻璃边距保活 DLL
│   ├── Cargo.toml
│   └── src/                  # main.rs / desktop.rs / hooks.rs / edge_dwell.rs
├── scripts/
│   └── afterPack.cjs         # 打包后通过 rcedit 嵌入统一图标与 PE 版本元数据
├── src/                      # React + TypeScript 渲染层前端
│   ├── App.tsx               # 应用状态管理与路由切换
│   ├── components/           # TitleBar / Card3D / CapsuleTabs / JellyToggle / OnboardingView 等
│   ├── pages/                # HomePage / PlayerPage / ThemePage
│   ├── utils/                # audioWaveform.ts（高能音频音量波形分析）
│   ├── theme/                # 主题预设与径向扩散换色实现
│   ├── i18n/                 # 中英文语言包
│   └── styles/               # tokens / global / controls / pages / lock 样式表
├── electron-builder.yml      # 便携版与 NSIS 安装版打包配置
├── package.json              # 项目依赖与脚本定义
├── vite.config.ts            # Vite 构建配置
├── LICENSE                   # MIT 开源协议
└── README.md                 # 项目说明文档
```

### 免责声明与安全说明
- **非官方独立工具**：本项目为独立的第三方开源软件，与 **Wallpaper Engine**（Kristjan Skutta）及 **Steam**（Valve Corporation）无任何官方隶属、合作或背书关系，文中提及的相关产品名称与商标均归各自所有者所有。
- **本地媒体与版权说明**：本软件仅用于浏览、播放与管理用户本机已合法获取的标准视频与图片文件，不提供、不托管也不分发任何第三方壁纸资源，亦不解包或破解任何专有加密格式（如 `.pkg`）。「另存为 / 批量导出」功能仅供个人合法备份使用，请尊重壁纸原作者版权并遵守当地法律法规。
- **未签名与安全软件提示**：由于个人开源项目未购买商业代码签名证书，且桌面隐匿功能使用了标准 Windows 全局键鼠钩子（`wpp-desktop-helper.exe`），首次运行可能触发 Windows SmartScreen“未知发布者”或杀毒软件误报。本项目全部源码公开透明，你也可以按照上方步骤自行从源码编译。

### 作者与开源协议
- 作者：**[Ascent0117](https://github.com/Ascent0117)**
- 开源协议：本项目源代码基于 [MIT License](./LICENSE) 开源发布。预编译发行版通过动态链接随附 `libmpv-2.dll`（源自 [shinchiro/mpv-winbuild-cmake](https://github.com/shinchiro/mpv-winbuild-cmake) 默认 GPL 构建，含 [mpv](https://github.com/mpv-player/mpv) / [FFmpeg](https://ffmpeg.org/)），相关组件版权与对应源码遵循 GPL/LGPL 协议。

---

## Overview

**Wallpaper++** is a minimal, glassmorphic Windows desktop video & preview-image viewer built for Steam Wallpaper Engine Workshop (`431960`) items and local media folders, paired with a native low-overhead desktop icon & taskbar fade-hide utility.

### Highlights
- **Workshop & Local Media Browser**: Automatically discovers standard videos and preview images from Steam Workshop (`431960`) without unpacking proprietary `.pkg` archives, plus custom folders, live search, content rating filters (Safe / Mature), multi-mode sorting (Recent / Name / Date), and step-responsive grid with curved Bezier FLIP reflow animations.
- **High-Energy Waveform Player, Mini-Window & Pin**: Bottom capsule with a flush **High-Energy Audio Waveform** scaled relative to each video's average loudness (with instant MP4 frame-energy fallback for huge/silent files), pop-up 7-step speed menu (0.5x–3x, plus silent 4K60 D3D11 stall fallback), alternating-chevron hold-to-boost HUD, ±3s tap / 4x hold rewind, flat top-right Details / **Always-on-Top** / **Mini-Window (PiP)** controls, and Mini-Window **Hide on Leave** (hides taskbar icon, full click-through invisibility + auto-pause, instant zero-zoom resume on hover).
- **Context Menu, Hide & Batch Export**: Right-click for rich `project.json` + MP4/EXIF details (hiding empty fields), Save As, Apply in Wallpaper Engine, Open in Steam Workshop, Hide/Restore items, or Show in Explorer; drag or long-press for multi-select with touch-to-select marquee box, `Ctrl+A`, `Ctrl/Shift` selection, batch hide, and batch export.
- **Native Window Feel, Desktop Hide & Shortcut Arrow Removal**: Powered by statically compiled Rust Win32 helpers (`wpp-desktop-helper.exe` + `wpp-edge-dwell.dll`) for native Win10/11 Snap, 240ms edge-dwell resize guard, zero-lag Win11 glass-margin preservation, 220ms flicker-free fade-hide of desktop icons and multi-monitor taskbars, and reboot-proof Windows shortcut arrow hiding.
- **Dual Materials, Privacy & Auto Updates**: 6 theme presets with interruptible radial wave transitions, Light/Dark/System appearance, independent **Window Material** (Windows 11 native Off / Mica / Acrylic) & **In-App Material** (Off / Glass / Blur), 6-digit PIN & 9-dot Pattern lock, conflict-free fullscreen & double-ESC exit, dual-channel auto-switching updates, interactive onboarding, and zero-renderer tray hibernation.

### Installation

#### Option 1: Prebuilt Binaries (Recommended)
Download the latest release from the [Official Website](https://wallpaper-plus-plus.pages.dev) or the **[Releases](https://github.com/Ascent0117/Wallpaper-Plus-Plus/releases/latest)** page (Windows 10 / 11 x64):
- **Installer (`Setup`, Recommended)**: Download the latest `Setup` installer — customizable install directory, Desktop & Start Menu shortcuts, and silent in-app updates.
- **Portable (`Portable`)**: Download the latest `Portable` executable — single standalone file, ready to run anywhere.

#### Option 2: Build from Source
Prerequisites: **Windows 10 / 11 (x64)**, **Node.js 20+**, and **Rust (Cargo)** for `native-helper`.

```bash
# 1. Install dependencies
npm install

# 2. Build the native Win32 desktop helper into build/wpp-desktop-helper.exe
npm run build:helper

# 3. Build renderer & Electron main process
npm run build
```

### Running & Packaging

```bash
# Build and launch locally
npm start

# Start Vite renderer dev server only
npm run dev:renderer

# Package both Portable and NSIS Setup installers into release/
npm run pack:all
```

### Disclaimer & Security Notice
- **Unofficial Third-Party Project**: Wallpaper++ is an independent open-source utility and is not affiliated with, endorsed by, or sponsored by **Wallpaper Engine** (Kristjan Skutta) or **Steam** (Valve Corporation). All trademarks belong to their respective owners.
- **Local Media & Copyright**: This software only reads and previews standard media files already stored locally on the user's device. It does not host, provide, or distribute any third-party wallpaper assets, nor does it unpack or bypass any proprietary formats (such as `.pkg`). Export features are intended strictly for personal lawful backup; please respect original creators' copyrights and applicable local laws.
- **Unsigned Binaries**: Because prebuilt releases are not signed with a commercial EV code-signing certificate and include a standard Win32 input hook (`wpp-desktop-helper.exe`) for desktop hide triggers, Windows SmartScreen or antivirus tools may show an unknown-publisher warning. All source code is open for inspection and self-building.

### Author & License
- Author: **[Ascent0117](https://github.com/Ascent0117)**
- License: Source code is distributed under the [MIT License](./LICENSE). Prebuilt Windows releases dynamically load `libmpv-2.dll` from [shinchiro/mpv-winbuild-cmake](https://github.com/shinchiro/mpv-winbuild-cmake) (default GPL build bundling [mpv](https://github.com/mpv-player/mpv) / [FFmpeg](https://ffmpeg.org/)); those third-party binaries remain subject to their respective GPL/LGPL licenses and corresponding source repositories.
