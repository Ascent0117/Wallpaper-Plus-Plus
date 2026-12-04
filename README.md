# Wallpaper++

[中文](#简介) | [English](#overview)

---

## 简介

**Wallpaper++** 是一款采用 Apple 极简液态玻璃设计风格的 Windows 桌面媒体浏览与播放工具，专为 Steam Wallpaper Engine 创意工坊（AppID `431960`）视频壁纸、预览图及本地媒体文件夹打造，同时内置原生桌面图标与任务栏平滑隐匿工具。

### 核心特性
- **创意工坊与本地媒体管理**：自动发现 Steam 创意工坊（`431960`）中的标准视频壁纸与预览图（不解包专有 `.pkg` 文件），支持添加任意本地文件夹、实时名称搜索、分级筛选（常规 / 成人）与多维排序（最近观看 / 文件名称 / 文件日期）。
- **丝滑播放与互动控制**：支持 0.5x–3x 播放倍速（含 4K60 硬解死锁自动平滑兜底）、长按 5x 快进/快退、画面拖拽定位、全屏自动隐藏光标与底部热区智能显隐控制栏。
- **卡片右键与批量导出**：右键查看 `project.json` 与 MP4 / EXIF 媒体元信息（无空字段）、另存为、直接应用到 Wallpaper Engine、跳转 Steam 创意工坊或打开所在文件夹；长按进入多选模式，支持框选、`Ctrl+A`、`Ctrl/Shift` 点选与批量导出。
- **原生桌面隐匿工具**：由独立静态编译的 Rust Win32 辅助程序驱动，支持 220ms 无闪烁渐隐隐藏/恢复桌面图标与多屏任务栏，支持双击桌面空白处、双击 `Ctrl` 与自定义全局快捷键。
- **主题材质与隐私锁**：内置 6 套配色主题、可打断径向扩散换色动效、浅/深色自适应、关闭/透明/高斯模糊原生窗口材质、6 位数字 / 9 点图形隐私锁，以及托盘极低内存驻留与首次启动互动引导。

### 安装步骤

#### 方式一：直接下载发布版（推荐）
前往本仓库的 **Releases** 页面下载任一版本（Windows 10 / 11 x64）：
- **安装版（推荐日常秒开）**：`Wallpaper++-1.0.0-Setup.exe` — 支持自定义安装路径并自动创建桌面/开始菜单快捷方式。
- **便携版（免安装单文件）**：`Wallpaper++-1.0.0-Portable.exe` — 拷贝即用。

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
├── build/                    # 打包静态资源（icon.ico / icon.png；编译出的辅助程序不入库）
├── electron/                 # Electron 主进程代码
│   ├── main.ts               # 应用生命周期、托盘低内存驻留、全局快捷键、IPC 处理器
│   ├── preload.ts            # 安全的 contextBridge IPC 暴露层
│   ├── steamScanner.ts       # Steam 创意工坊 (431960) 与本地媒体目录扫描
│   ├── mediaMetadata.ts      # 零依赖 MP4 / EXIF / project.json 元数据解析器
│   ├── windowEffects.ts      # Win10 / Win11 原生圆角与透明/亚克力模糊材质
│   ├── desktopBridge.ts      # 与 Rust 原生辅助程序的 JSON 行协议桥接
│   ├── startupManager.ts     # 开机启动管理（注册表普通启动 / 计划任务提权启动）
│   └── settingsStore.ts      # 本地持久化配置与密码哈希存储
├── native-helper/            # Rust 编写的轻量级 Win32 桌面隐匿与低级钩子辅助程序
│   ├── Cargo.toml
│   └── src/                  # main.rs / desktop.rs / hooks.rs
├── scripts/
│   └── afterPack.cjs         # 打包后通过 rcedit 嵌入统一图标与 PE 版本元数据
├── src/                      # React + TypeScript 渲染层前端
│   ├── App.tsx               # 应用状态管理与路由切换
│   ├── components/           # TitleBar / Card3D / CapsuleTabs / JellyToggle / OnboardingView 等
│   ├── pages/                # HomePage / PlayerPage / ThemePage
│   ├── theme/                # 主题预设与径向扩散换色实现
│   ├── i18n/                 # 中英文语言包
│   └── styles/               # tokens / global / controls / pages / lock 样式表
├── electron-builder.yml      # 便携版与 NSIS 安装版打包配置
├── package.json              # 项目依赖与脚本定义
├── vite.config.ts            # Vite 构建配置
├── LICENSE                   # MIT 开源协议
└── README.md                 # 项目说明文档
```

---

## Overview

**Wallpaper++** is a minimal, Apple-style Windows desktop video & preview-image viewer built for Steam Wallpaper Engine Workshop (`431960`) items and local media folders, paired with a native low-overhead desktop icon & taskbar fade-hide utility.

### Highlights
- **Workshop & Local Media Browser**: Automatically discovers standard videos and preview images from Steam Workshop (`431960`) without unpacking proprietary `.pkg` archives, plus custom folders, live search, content rating filters (Safe / Mature), and multi-mode sorting (Recent / Name / Date).
- **Smooth Video & Image Player**: 0.5x–3x playback speed (with automatic smooth fallback if D3D11 hardware decoding stalls on silent 4K60 streams), 5x hold-to-seek, drag scrubbing, fullscreen idle cursor auto-hide, and bottom-proximity control capsule.
- **Context Menu & Multi-Select Export**: Right-click for rich `project.json` + MP4/EXIF details (hiding empty fields), Save As, Apply in Wallpaper Engine, Open in Steam Workshop, or Show in Explorer; long-press for multi-select with marquee box drag, `Ctrl+A`, `Ctrl/Shift` selection, and batch export.
- **Native Desktop Hide Utility**: Powered by a statically linked Rust Win32 helper for 220ms flicker-free fade-hide of desktop icons and multi-monitor taskbars via double-click empty desktop, double-tap `Ctrl`, or custom global hotkey.
- **Themes, Privacy & Low-Memory Tray**: 6 theme presets with interruptible radial wave transitions, Light/Dark/System appearance, Off/Transparent/Acrylic Blur window materials, 6-digit PIN & 9-dot Pattern lock, interactive onboarding, and zero-renderer tray hibernation.

### Installation

#### Option 1: Prebuilt Binaries (Recommended)
Download from the repository **Releases** page (Windows 10 / 11 x64):
- **Installer (Instant Launch)**: `Wallpaper++-1.0.0-Setup.exe` — customizable install directory with Desktop & Start Menu shortcuts.
- **Portable**: `Wallpaper++-1.0.0-Portable.exe` — single standalone executable.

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

### License
Distributed under the [MIT License](./LICENSE).
