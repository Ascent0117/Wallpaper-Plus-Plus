#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <commctrl.h>
#include <dwmapi.h>
#include <appmodel.h>

#include <cstdio>
#include <cstdint>
#include <string>
#include <unordered_map>

#include <winrt/Windows.Foundation.h>
#include <winrt/Windows.Graphics.h>
#include <winrt/Microsoft.UI.h>
#include <winrt/Microsoft.UI.Dispatching.h>
#include <winrt/Microsoft.UI.Composition.h>
#include <winrt/Microsoft.UI.Content.h>
#include <winrt/Microsoft.UI.Composition.SystemBackdrops.h>

#pragma comment(lib, "windowsapp.lib")
#pragma comment(lib, "dwmapi.lib")
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "comctl32.lib")
#pragma comment(lib, "onecoreuap.lib")

namespace MUD = winrt::Microsoft::UI::Dispatching;
namespace MUC = winrt::Microsoft::UI::Composition;
namespace MUCT = winrt::Microsoft::UI::Content;
namespace MUCSB = winrt::Microsoft::UI::Composition::SystemBackdrops;

static constexpr UINT_PTR BACKDROP_SUBCLASS_ID = 0x57505042; // "WPPB"

struct WindowBackdropEntry {
  MUC::ContainerVisual rootVisual{ nullptr };
  MUCT::ContentIsland island{ nullptr };
  MUCT::DesktopChildSiteBridge bridge{ nullptr };
  MUCSB::SystemBackdropConfiguration config{ nullptr };
  MUCSB::DesktopAcrylicController acrylic{ nullptr };
  MUCSB::MicaController mica{ nullptr };
  HWND bridgeHwnd = nullptr;
  int lastW = 0;
  int lastH = 0;
  int curMode = 0;
  bool subclassInstalled = false;
};

static std::string g_lastDetail;
static bool g_depTried = false;
static bool g_depReady = false;
static PWSTR g_depId = nullptr;
static PACKAGEDEPENDENCY_CONTEXT g_depCtx = nullptr;
static MUD::DispatcherQueueController g_dqc{ nullptr };
static MUD::DispatcherQueue g_dq{ nullptr };
static MUC::Compositor g_compositor{ nullptr };
static std::unordered_map<HWND, WindowBackdropEntry> g_windows;

static void setDetail(const char* fmt, ...) {
  char buf[512];
  va_list ap;
  va_start(ap, fmt);
  vsnprintf(buf, sizeof(buf), fmt, ap);
  va_end(ap);
  g_lastDetail = buf;
}

static bool ensurePackageDep() {
  if (g_depReady) return true;
  if (g_depTried) return false;
  g_depTried = true;

  struct RuntimeCandidate {
    const wchar_t* family;
    UINT16 minMajor;
  };
  const RuntimeCandidate candidates[] = {
      { L"Microsoft.WindowsAppRuntime.1.7_8wekyb3d8bbwe", 7000 },
      { L"Microsoft.WindowsAppRuntime.1.8_8wekyb3d8bbwe", 8000 },
      { L"Microsoft.WindowsAppRuntime.1.6_8wekyb3d8bbwe", 6000 },
  };

  HRESULT lastHr = E_FAIL;
  for (const auto& c : candidates) {
    PACKAGE_VERSION minVer{};
    minVer.Major = c.minMajor;
    PWSTR depId = nullptr;
    HRESULT hr = TryCreatePackageDependency(
        nullptr,
        c.family,
        minVer,
        PackageDependencyProcessorArchitectures_X64,
        PackageDependencyLifetimeKind_Process,
        nullptr,
        CreatePackageDependencyOptions_None,
        &depId);
    if (SUCCEEDED(hr) && depId) {
      PWSTR fullName = nullptr;
      hr = AddPackageDependency(
          depId,
          0,
          AddPackageDependencyOptions_None,
          &g_depCtx,
          &fullName);
      if (fullName) HeapFree(GetProcessHeap(), 0, fullName);
      if (SUCCEEDED(hr)) {
        g_depId = depId;
        HMODULE hWar = LoadLibraryW(L"Microsoft.WindowsAppRuntime.dll");
        if (hWar) {
          using EnsureFn = HRESULT (WINAPI*)();
          auto fn = reinterpret_cast<EnsureFn>(
              GetProcAddress(hWar, "WindowsAppRuntime_EnsureIsLoaded"));
          if (fn) fn();
        }
        g_depReady = true;
        return true;
      }
      HeapFree(GetProcessHeap(), 0, depId);
    }
    lastHr = hr;
  }

  setDetail("WindowsAppRuntime 1.6-1.8 not installed (hr=0x%08X)", (unsigned)lastHr);
  return false;
}

static bool ensureDispatcherAndCompositor() {
  if (!g_dq) {
    g_dq = MUD::DispatcherQueue::GetForCurrentThread();
    if (!g_dq) {
      g_dqc = MUD::DispatcherQueueController::CreateOnCurrentThread();
      g_dq = g_dqc.DispatcherQueue();
    }
  }
  if (!g_compositor) {
    g_compositor = MUC::Compositor();
  }
  return g_dq != nullptr && g_compositor != nullptr;
}

static void clearEntryControllers(WindowBackdropEntry& entry) {
  if (entry.acrylic) {
    try { entry.acrylic.RemoveAllSystemBackdropTargets(); } catch (...) {}
    try { entry.acrylic.Close(); } catch (...) {}
    entry.acrylic = nullptr;
  }
  if (entry.mica) {
    try { entry.mica.RemoveAllSystemBackdropTargets(); } catch (...) {}
    try { entry.mica.Close(); } catch (...) {}
    entry.mica = nullptr;
  }
  entry.curMode = 0;
}

static void ensureBridgeBehindSiblings(WindowBackdropEntry& entry) {
  if (!entry.bridgeHwnd || !IsWindow(entry.bridgeHwnd)) return;
  // Only push bridgeHwnd to HWND_BOTTOM if another sibling child window (e.g. Chromium's
  // Intermediate D3D Window created/re-attached asynchronously on startup) currently sits behind it.
  if (GetWindow(entry.bridgeHwnd, GW_HWNDNEXT) != nullptr) {
    SetWindowPos(
        entry.bridgeHwnd,
        HWND_BOTTOM,
        0,
        0,
        0,
        0,
        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOSENDCHANGING);
  }
}

struct MonitorMaxExtent {
  int maxW = 0;
  int maxH = 0;
};

static BOOL CALLBACK enumMonitorExtentProc(HMONITOR hMon, HDC, LPRECT, LPARAM lParam) {
  auto* out = reinterpret_cast<MonitorMaxExtent*>(lParam);
  MONITORINFO mi{};
  mi.cbSize = sizeof(mi);
  if (GetMonitorInfoW(hMon, &mi)) {
    int w = mi.rcMonitor.right - mi.rcMonitor.left;
    int h = mi.rcMonitor.bottom - mi.rcMonitor.top;
    if (w > out->maxW) out->maxW = w;
    if (h > out->maxH) out->maxH = h;
  }
  return TRUE;
}

static void getFullBackingExtent(HWND hwnd, int& outW, int& outH) {
  MonitorMaxExtent ext{};
  EnumDisplayMonitors(nullptr, nullptr, enumMonitorExtentProc, reinterpret_cast<LPARAM>(&ext));

  if (hwnd && IsWindow(hwnd)) {
    RECT rc{};
    if (GetClientRect(hwnd, &rc)) {
      int cw = rc.right - rc.left;
      int ch = rc.bottom - rc.top;
      if (cw > ext.maxW) ext.maxW = cw;
      if (ch > ext.maxH) ext.maxH = ch;
    }
  }

  if (ext.maxW <= 0) ext.maxW = GetSystemMetrics(SM_CXSCREEN);
  if (ext.maxH <= 0) ext.maxH = GetSystemMetrics(SM_CYSCREEN);
  if (ext.maxW < 1920) ext.maxW = 1920;
  if (ext.maxH < 1080) ext.maxH = 1080;

  // Add a small +32px safety pad for maximized invisible frame margins, capped at 8K.
  int paddedW = ext.maxW + 32;
  int paddedH = ext.maxH + 32;
  outW = paddedW > 7680 ? 7680 : paddedW;
  outH = paddedH > 4320 ? 4320 : paddedH;
}

static void applyBridgeDimensions(WindowBackdropEntry& entry, int w, int h, bool forceMoveBottom) {
  if (!entry.bridge || w <= 0 || h <= 0) return;
  // Never shrink the child backdrop bridge — DWM hardware-clips WS_CHILD strictly to parent HWND.
  // Keeping it permanently pre-sized to the full monitor extent means Maximize / Snap / Restore /
  // Drag perform ZERO SetWindowPos, ZERO MoveAndResize, and ZERO DirectComposition reallocation!
  if (w > entry.lastW || h > entry.lastH) {
    int nextW = w > entry.lastW ? w : entry.lastW;
    int nextH = h > entry.lastH ? h : entry.lastH;
    entry.lastW = nextW;
    entry.lastH = nextH;
    if (entry.bridgeHwnd && IsWindow(entry.bridgeHwnd)) {
      SetWindowPos(
          entry.bridgeHwnd,
          HWND_BOTTOM,
          0,
          0,
          nextW,
          nextH,
          SWP_NOACTIVATE | SWP_NOSENDCHANGING);
    }
    try {
      entry.bridge.MoveAndResize({ 0, 0, nextW, nextH });
    } catch (...) {}
  }
  if (forceMoveBottom) {
    try {
      entry.bridge.MoveInZOrderAtBottom();
    } catch (...) {}
  }
  ensureBridgeBehindSiblings(entry);
}

static void syncBridgeSize(WindowBackdropEntry& entry, HWND hwnd, bool forceMoveBottom) {
  if (!entry.bridge || !hwnd || !IsWindow(hwnd) || IsIconic(hwnd)) return;
  int targetW = 0;
  int targetH = 0;
  if (entry.lastW <= 0 || entry.lastH <= 0) {
    getFullBackingExtent(hwnd, targetW, targetH);
    applyBridgeDimensions(entry, targetW, targetH, forceMoveBottom);
    return;
  }
  RECT rc{};
  if (GetClientRect(hwnd, &rc)) {
    int cw = rc.right - rc.left;
    int ch = rc.bottom - rc.top;
    if (cw > entry.lastW || ch > entry.lastH) {
      getFullBackingExtent(hwnd, targetW, targetH);
      applyBridgeDimensions(entry, targetW, targetH, forceMoveBottom);
      return;
    }
  }
  if (forceMoveBottom) {
    try {
      entry.bridge.MoveInZOrderAtBottom();
    } catch (...) {}
  }
  ensureBridgeBehindSiblings(entry);
}

static LRESULT CALLBACK backdropSubclassProc(
    HWND hwnd,
    UINT msg,
    WPARAM wParam,
    LPARAM lParam,
    UINT_PTR uIdSubclass,
    DWORD_PTR /*dwRefData*/) {
  switch (msg) {
    case WM_DISPLAYCHANGE: {
      LRESULT res = DefSubclassProc(hwnd, msg, wParam, lParam);
      auto it = g_windows.find(hwnd);
      if (it != g_windows.end() && it->second.bridge) {
        int targetW = 0;
        int targetH = 0;
        getFullBackingExtent(hwnd, targetW, targetH);
        applyBridgeDimensions(it->second, targetW, targetH, false);
      }
      return res;
    }
    case WM_WINDOWPOSCHANGED: {
      LRESULT res = DefSubclassProc(hwnd, msg, wParam, lParam);
      if (lParam != 0) {
        auto* wp = reinterpret_cast<WINDOWPOS*>(lParam);
        if ((wp->flags & SWP_NOSIZE) == 0 || (wp->flags & SWP_FRAMECHANGED) != 0) {
          auto it = g_windows.find(hwnd);
          if (it != g_windows.end() && it->second.bridge) {
            syncBridgeSize(it->second, hwnd, false);
          }
        }
      }
      return res;
    }
    case WM_NCDESTROY: {
      auto it = g_windows.find(hwnd);
      if (it != g_windows.end()) {
        it->second.subclassInstalled = false;
      }
      RemoveWindowSubclass(hwnd, backdropSubclassProc, uIdSubclass);
      return DefSubclassProc(hwnd, msg, wParam, lParam);
    }
    default:
      return DefSubclassProc(hwnd, msg, wParam, lParam);
  }
}

static void destroyEntry(HWND hwnd, WindowBackdropEntry& entry) {
  if (entry.subclassInstalled && hwnd && IsWindow(hwnd)) {
    RemoveWindowSubclass(hwnd, backdropSubclassProc, BACKDROP_SUBCLASS_ID);
    entry.subclassInstalled = false;
  }
  clearEntryControllers(entry);
  entry.config = nullptr;
  if (entry.bridge) {
    try { entry.bridge.Close(); } catch (...) {}
    entry.bridge = nullptr;
  }
  if (entry.island) {
    try { entry.island.Close(); } catch (...) {}
    entry.island = nullptr;
  }
  entry.rootVisual = nullptr;
  entry.bridgeHwnd = nullptr;
  entry.lastW = 0;
  entry.lastH = 0;
}

static bool ensureWindowEntry(HWND hwnd, WindowBackdropEntry*& outEntry) {
  auto it = g_windows.find(hwnd);
  if (it != g_windows.end() && it->second.bridge && it->second.island) {
    outEntry = &it->second;
    return true;
  }

  WindowBackdropEntry& entry = g_windows[hwnd];
  destroyEntry(hwnd, entry);

  entry.rootVisual = g_compositor.CreateContainerVisual();
  entry.island = MUCT::ContentIsland::Create(entry.rootVisual);
  entry.island.IsHitTestVisibleWhenTransparent(false);

  entry.bridge = MUCT::DesktopChildSiteBridge::Create(
      g_compositor, winrt::Microsoft::UI::WindowId{ reinterpret_cast<uint64_t>(hwnd) });
  entry.bridge.ResizePolicy(MUCT::ContentSizePolicy::ResizeContentToParentWindow);
  entry.bridge.Connect(entry.island);
  entry.bridge.Disable();
  entry.bridge.Show();

  HWND bridgeHwnd = reinterpret_cast<HWND>(entry.bridge.WindowId().Value);
  entry.bridgeHwnd = bridgeHwnd;
  if (bridgeHwnd && IsWindow(bridgeHwnd)) {
    LONG_PTR ex = GetWindowLongPtrW(bridgeHwnd, GWL_EXSTYLE);
    SetWindowLongPtrW(bridgeHwnd, GWL_EXSTYLE, ex | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE);
  }
  if (SetWindowSubclass(hwnd, backdropSubclassProc, BACKDROP_SUBCLASS_ID, 0)) {
    entry.subclassInstalled = true;
  }
  // Place strictly behind Chromium's child render HWND ONCE at creation (and re-verify only if occluded)
  syncBridgeSize(entry, hwnd, true);
  outEntry = &entry;
  return true;
}

extern "C" {

__declspec(dllexport) int __cdecl is_wasdk_backdrop_available() {
  try {
    if (!ensurePackageDep()) return 0;
    bool ok = MUCSB::DesktopAcrylicController::IsSupported() ||
              MUCSB::MicaController::IsSupported();
    if (!ok) {
      setDetail("SystemBackdrop controllers not supported on this OS");
      return 0;
    }
    return 1;
  } catch (winrt::hresult_error const& e) {
    std::string msg = winrt::to_string(e.message());
    setDetail("Availability check WinRT error hr=0x%08X: %s", (unsigned)(HRESULT)e.code(), msg.c_str());
    return 0;
  } catch (...) {
    setDetail("Availability check failed");
    return 0;
  }
}

__declspec(dllexport) int __cdecl apply_wasdk_backdrop(
    uintptr_t hwndVal,
    int mode,
    int is_dark,
    int is_input_active) {
  try {
    HWND hwnd = reinterpret_cast<HWND>(hwndVal);
    if (!hwnd || !IsWindow(hwnd)) {
      setDetail("Invalid HWND");
      return 0;
    }

    if (mode == 0) {
      auto it = g_windows.find(hwnd);
      if (it != g_windows.end()) {
        destroyEntry(hwnd, it->second);
        g_windows.erase(it);
      }
      setDetail("Off");
      return 1;
    }

    if (!ensurePackageDep()) return 0;
    if (!ensureDispatcherAndCompositor()) return 0;

    BOOL useHostBackdrop = TRUE;
    DwmSetWindowAttribute(hwnd, DWMWA_USE_HOSTBACKDROPBRUSH, &useHostBackdrop, sizeof(useHostBackdrop));

    WindowBackdropEntry* entry = nullptr;
    if (!ensureWindowEntry(hwnd, entry) || !entry) return 0;

    if (!entry->config) {
      entry->config = MUCSB::SystemBackdropConfiguration();
    }
    entry->config.Theme(is_dark ? MUCSB::SystemBackdropTheme::Dark : MUCSB::SystemBackdropTheme::Light);
    entry->config.IsInputActive(is_input_active != 0);

    bool added = true;
    bool curIsAcrylic = (entry->curMode == 1 || entry->curMode == 2);
    bool newIsAcrylic = (mode == 1 || mode == 2);

    if (entry->curMode != mode) {
      if (curIsAcrylic && newIsAcrylic && entry->acrylic) {
        entry->acrylic.Kind(mode == 2 ? MUCSB::DesktopAcrylicKind::Thin : MUCSB::DesktopAcrylicKind::Base);
      } else if (!curIsAcrylic && !newIsAcrylic && entry->mica && entry->curMode != 0) {
        entry->mica.Kind(mode == 4 ? MUCSB::MicaKind::BaseAlt : MUCSB::MicaKind::Base);
      } else {
        clearEntryControllers(*entry);
        if (newIsAcrylic) {
          if (!MUCSB::DesktopAcrylicController::IsSupported()) {
            setDetail("DesktopAcrylicController::IsSupported() == false");
            return 0;
          }
          entry->acrylic = MUCSB::DesktopAcrylicController();
          entry->acrylic.Kind(mode == 2 ? MUCSB::DesktopAcrylicKind::Thin : MUCSB::DesktopAcrylicKind::Base);
          entry->acrylic.SetSystemBackdropConfiguration(entry->config);
          added = entry->acrylic.AddSystemBackdropTarget(entry->island);
        } else {
          if (!MUCSB::MicaController::IsSupported()) {
            setDetail("MicaController::IsSupported() == false");
            return 0;
          }
          entry->mica = MUCSB::MicaController();
          entry->mica.Kind(mode == 4 ? MUCSB::MicaKind::BaseAlt : MUCSB::MicaKind::Base);
          entry->mica.SetSystemBackdropConfiguration(entry->config);
          added = entry->mica.AddSystemBackdropTarget(entry->island);
        }
      }
      entry->curMode = mode;
    }

    ensureBridgeBehindSiblings(*entry);
    setDetail("mode=%d dark=%d active=%d ok=%d", mode, is_dark, is_input_active, added ? 1 : 0);
    return added ? 1 : 0;
  } catch (winrt::hresult_error const& e) {
    std::string msg = winrt::to_string(e.message());
    setDetail("WinRT error hr=0x%08X: %s", (unsigned)(HRESULT)e.code(), msg.c_str());
    return 0;
  } catch (std::exception const& e) {
    setDetail("std::exception: %s", e.what());
    return 0;
  } catch (...) {
    setDetail("Unknown C++ exception");
    return 0;
  }
}

__declspec(dllexport) void __cdecl resize_wasdk_backdrop(uintptr_t hwndVal) {
  HWND hwnd = reinterpret_cast<HWND>(hwndVal);
  auto it = g_windows.find(hwnd);
  if (it != g_windows.end()) {
    syncBridgeSize(it->second, hwnd, false);
  }
}

__declspec(dllexport) void __cdecl destroy_wasdk_backdrop(uintptr_t hwndVal) {
  HWND hwnd = reinterpret_cast<HWND>(hwndVal);
  auto it = g_windows.find(hwnd);
  if (it != g_windows.end()) {
    destroyEntry(hwnd, it->second);
    g_windows.erase(it);
  }
}

__declspec(dllexport) const char* __cdecl get_last_detail() {
  return g_lastDetail.c_str();
}

__declspec(dllexport) void __cdecl shutdown_wasdk_backdrop() {
  for (auto& kv : g_windows) {
    destroyEntry(kv.first, kv.second);
  }
  g_windows.clear();
  g_compositor = nullptr;
  g_dq = nullptr;
  if (g_depCtx) {
    RemovePackageDependency(g_depCtx);
    g_depCtx = nullptr;
  }
  if (g_depId) {
    HeapFree(GetProcessHeap(), 0, g_depId);
    g_depId = nullptr;
  }
  g_depReady = false;
  g_depTried = false;
}

} // extern "C"
