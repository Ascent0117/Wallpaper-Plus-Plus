#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <dwmapi.h>
#include <d3d11.h>
#include <d3dcompiler.h>
#include <dxgi1_2.h>
#include <dcomp.h>
#include <GL/gl.h>
#include <wrl/client.h>

#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <mutex>
#include <string>
#include <thread>

#include "mpv/client.h"
#include "mpv/render.h"
#include "mpv/render_gl.h"

#pragma comment(lib, "user32.lib")
#pragma comment(lib, "gdi32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "dwmapi.lib")
#pragma comment(lib, "d3d11.lib")
#pragma comment(lib, "d3dcompiler.lib")
#pragma comment(lib, "dxgi.lib")
#pragma comment(lib, "dcomp.lib")
#pragma comment(lib, "opengl32.lib")

using Microsoft::WRL::ComPtr;

// Minimal GL / WGL interop typedefs (no external GLEW/GLAD needed)
#ifndef GL_RGBA8
#define GL_RGBA8 0x8058
#endif
#ifndef GL_FRAMEBUFFER
#define GL_FRAMEBUFFER 0x8D40
#endif
#ifndef GL_COLOR_ATTACHMENT0
#define GL_COLOR_ATTACHMENT0 0x8CE0
#endif
#ifndef GL_FRAMEBUFFER_COMPLETE
#define GL_FRAMEBUFFER_COMPLETE 0x8CD5
#endif
#ifndef WGL_ACCESS_WRITE_DISCARD_NV
#define WGL_ACCESS_WRITE_DISCARD_NV 0x00000002
#endif
#ifndef WGL_CONTEXT_MAJOR_VERSION_ARB
#define WGL_CONTEXT_MAJOR_VERSION_ARB 0x2091
#define WGL_CONTEXT_MINOR_VERSION_ARB 0x2092
#define WGL_CONTEXT_PROFILE_MASK_ARB 0x9126
#define WGL_CONTEXT_CORE_PROFILE_BIT_ARB 0x00000001
#endif

typedef HGLRC(WINAPI* PFNWGLCREATECONTEXTATTRIBSARB)(HDC, HGLRC, const int*);
typedef HANDLE(WINAPI* PFNWGLDXOPENDEVICENV)(void*);
typedef BOOL(WINAPI* PFNWGLDXCLOSEDEVICENV)(HANDLE);
typedef HANDLE(WINAPI* PFNWGLDXREGISTEROBJECTNV)(HANDLE, void*, GLuint, GLenum, GLenum);
typedef BOOL(WINAPI* PFNWGLDXUNREGISTEROBJECTNV)(HANDLE, HANDLE);
typedef BOOL(WINAPI* PFNWGLDXLOCKOBJECTSNV)(HANDLE, GLint, HANDLE*);
typedef BOOL(WINAPI* PFNWGLDXUNLOCKOBJECTSNV)(HANDLE, GLint, HANDLE*);
typedef void(APIENTRY* PFNGLGENFRAMEBUFFERS)(GLsizei, GLuint*);
typedef void(APIENTRY* PFNGLDELETEFRAMEBUFFERS)(GLsizei, const GLuint*);
typedef void(APIENTRY* PFNGLBINDFRAMEBUFFER)(GLenum, GLuint);
typedef void(APIENTRY* PFNGLFRAMEBUFFERTEXTURE2D)(GLenum, GLenum, GLenum, GLuint, GLint);
typedef GLenum(APIENTRY* PFNGLCHECKFRAMEBUFFERSTATUS)(GLenum);

// Dynamic libmpv-2.dll API table
struct MpvApi {
  HMODULE mod = nullptr;
  mpv_handle* (*create)() = nullptr;
  int (*initialize)(mpv_handle*) = nullptr;
  void (*terminate_destroy)(mpv_handle*) = nullptr;
  int (*set_option_string)(mpv_handle*, const char*, const char*) = nullptr;
  int (*set_property_string)(mpv_handle*, const char*, const char*) = nullptr;
  int (*set_property)(mpv_handle*, const char*, mpv_format, void*) = nullptr;
  int (*set_property_async)(mpv_handle*, uint64_t, const char*, mpv_format, void*) = nullptr;
  int (*get_property)(mpv_handle*, const char*, mpv_format, void*) = nullptr;
  int (*observe_property)(mpv_handle*, uint64_t, const char*, mpv_format) = nullptr;
  int (*command)(mpv_handle*, const char**) = nullptr;
  int (*command_async)(mpv_handle*, uint64_t, const char**) = nullptr;
  mpv_event* (*wait_event)(mpv_handle*, double) = nullptr;
  void (*wakeup)(mpv_handle*) = nullptr;
  void (*set_wakeup_callback)(mpv_handle*, void (*cb)(void*), void*) = nullptr;
  int (*render_context_create)(mpv_render_context**, mpv_handle*, mpv_render_param*) = nullptr;
  int (*render_context_render)(mpv_render_context*, mpv_render_param*) = nullptr;
  void (*render_context_free)(mpv_render_context*) = nullptr;
  void (*render_context_set_update_callback)(mpv_render_context*, mpv_render_update_fn, void*) = nullptr;
  uint64_t (*render_context_update)(mpv_render_context*) = nullptr;
};

static constexpr const wchar_t* HOST_CLASS_NAME = L"WppMediaEngineHost";
static constexpr const wchar_t* GL_CLASS_NAME = L"WppMpvGlCtx";
static constexpr int MAX_BLUR_SLOTS = 16;

struct BlurSlot {
  ComPtr<IDCompositionVisual2> visual;
  ComPtr<IDCompositionRectangleClip> clip;
  ComPtr<IDCompositionEffectGroup> opacityGroup;
  bool attached = false;
  float lastX = -1.0f, lastY = -1.0f, lastW = -1.0f, lastH = -1.0f, lastR = -1.0f, lastOp = -1.0f;
};

struct BlurRectInput {
  float x = 0.0f;
  float y = 0.0f;
  float w = 0.0f;
  float h = 0.0f;
  float r = 0.0f;
  float opacity = 0.0f;
};

struct alignas(16) BlurCBData {
  float stepX;
  float stepY;
  float sigma;
  float saturate;
};

static constexpr const char* BLUR_HLSL = R"(
Texture2D srcTex : register(t0);
SamplerState linClamp : register(s0);
cbuffer BlurCB : register(b0) {
  float stepX;
  float stepY;
  float sigma;
  float saturateAmt;
};
struct VSOut {
  float4 pos : SV_POSITION;
  float2 uv : TEXCOORD0;
};
VSOut vsFullscreen(uint vid : SV_VertexID) {
  float2 p = float2((vid == 1) ? 3.0 : -1.0, (vid == 2) ? -3.0 : 1.0);
  VSOut o;
  o.pos = float4(p, 0.0, 1.0);
  o.uv = float2((p.x + 1.0) * 0.5, (1.0 - p.y) * 0.5);
  return o;
}
float4 psBlur(VSOut input) : SV_TARGET {
  float s = max(sigma, 0.25);
  float inv2s2 = 1.0 / (2.0 * s * s);
  float2 dir = float2(stepX, stepY);
  float3 acc = srcTex.SampleLevel(linClamp, input.uv, 0).rgb;
  float wsum = 1.0;
  [unroll] for (int i = 1; i <= 8; i++) {
    float fi = float(i);
    float w = exp(-(fi * fi) * inv2s2);
    float2 off = dir * fi;
    acc += srcTex.SampleLevel(linClamp, input.uv + off, 0).rgb * w;
    acc += srcTex.SampleLevel(linClamp, input.uv - off, 0).rgb * w;
    wsum += w * 2.0;
  }
  float3 rgb = acc / wsum;
  if (abs(saturateAmt - 1.0) > 0.001) {
    float luma = dot(rgb, float3(0.2126, 0.7152, 0.0722));
    rgb = lerp(float3(luma, luma, luma), rgb, saturateAmt);
  }
  return float4(saturate(rgb), 1.0);
}
float4 psBlit(VSOut input) : SV_TARGET {
  float3 rgb = srcTex.SampleLevel(linClamp, input.uv, 0).rgb;
  return float4(saturate(rgb), 1.0);
}
)";

struct alignas(16) CornerCBData {
  float vpW;
  float vpH;
  float radius;
  float pad;
};

static constexpr const char* CORNER_HLSL = R"(
cbuffer CornerCB : register(b0) {
  float vpW;
  float vpH;
  float radius;
  float pad;
};
struct VSOut {
  float4 pos : SV_POSITION;
  float2 local : TEXCOORD0;
};
VSOut vsMain(uint vid : SV_VertexID) {
  uint corner = vid / 6;
  uint tri = vid % 6;
  float2 q = float2(0.0, 0.0);
  if (tri == 1 || tri == 4) q = float2(1.0, 0.0);
  else if (tri == 2 || tri == 3) q = float2(0.0, 1.0);
  else if (tri == 5) q = float2(1.0, 1.0);
  float sz = radius + 2.0;
  float x0 = (corner == 1 || corner == 3) ? (vpW - sz) : 0.0;
  float y0 = (corner == 2 || corner == 3) ? (vpH - sz) : 0.0;
  float px = x0 + q.x * sz;
  float py = y0 + q.y * sz;
  VSOut o;
  o.pos = float4((px / vpW) * 2.0 - 1.0, 1.0 - (py / vpH) * 2.0, 0.0, 1.0);
  o.local = float2(
    (corner == 1 || corner == 3) ? (vpW - px) : px,
    (corner == 2 || corner == 3) ? (vpH - py) : py
  );
  return o;
}
float4 psMain(VSOut input) : SV_TARGET {
  float cov = 0.0;
  float2 c = float2(radius, radius);
  [unroll] for (int sy = 0; sy < 4; sy++) {
    [unroll] for (int sx = 0; sx < 4; sx++) {
      float2 p = input.local + float2((sx + 0.5) * 0.25 - 0.5, (sy + 0.5) * 0.25 - 0.5);
      float inside = (p.x >= radius || p.y >= radius)
          ? 1.0
          : (length(c - p) <= radius ? 1.0 : 0.0);
      cov += inside;
    }
  }
  cov *= (1.0 / 16.0);
  return float4(0.0, 0.0, 0.0, cov);
}
)";

static HMODULE g_selfModule = nullptr;
static MpvApi g_mpvApi;
static bool g_mpvLoaded = false;
static bool g_mpvLoadTried = false;

static bool g_hostClassRegistered = false;
static bool g_glClassRegistered = false;
static HWND g_parentHwnd = nullptr;
static HWND g_videoHwnd = nullptr;
static int g_lastX = -1, g_lastY = -1, g_lastW = -1, g_lastH = -1, g_lastR = -1;
static int g_swapW = 0, g_swapH = 0;
static std::string g_lastError;

// Lock-free playback state updated by libmpv event observer on render thread
static std::atomic<double> g_curTime{0.0};
static std::atomic<double> g_duration{0.0};
static std::atomic<int> g_paused{1};
static std::atomic<int> g_ended{0};
static std::atomic<int> g_seeking{0};
static std::atomic<uint64_t> g_seekIssuedMs{0};
static std::atomic<int> g_loadedMeta{0};
static std::atomic<int> g_firstFrame{0};
static std::atomic<int> g_hasError{0};
static std::atomic<int> g_errorCode{0};
static std::atomic<int> g_videoW{0};
static std::atomic<int> g_videoH{0};

static std::atomic<bool> g_isDark{true};
static std::atomic<bool> g_videoVisible{false};
static std::atomic<bool> g_modalHidden{false};
static std::atomic<bool> g_stopThread{false};
static std::atomic<bool> g_themeDirty{false};
static std::atomic<bool> g_resizeDirty{false};
static std::atomic<int> g_targetW{1};
static std::atomic<int> g_targetH{1};
static std::atomic<int> g_dcompActive{0};
static std::atomic<float> g_cornerRadiusPx{0.0f};
static std::atomic<double> g_lastAppliedRate{1.0};
static std::atomic<float> g_blurStdDev{10.0f};
static std::atomic<float> g_blurSaturate{1.38f};
static std::atomic<bool> g_blurDirty{false};
static std::atomic<bool> g_blurStyleDirty{false};
static std::atomic<bool> g_blurNeedRedraw{false};
static std::atomic<bool> g_anyBlurActive{false};
static std::atomic<bool> g_rootClipDirty{false};
static std::mutex g_blurStateMutex;
static BlurRectInput g_pendingBlurRects[MAX_BLUR_SLOTS]{};
static int g_pendingBlurCount = 0;

static HANDLE g_frameEvent = nullptr;
static std::mutex g_renderMutex;
static std::mutex g_mpvMutex;
static std::thread g_renderThread;

static mpv_handle* g_mpv = nullptr;
static mpv_render_context* g_renderCtx = nullptr;
static std::atomic<bool> g_threadReady{false};
static std::atomic<bool> g_threadInitOk{false};

// D3D11 + DirectComposition
static ComPtr<ID3D11Device> g_d3dDevice;
static ComPtr<ID3D11DeviceContext> g_d3dContext;
static ComPtr<IDXGISwapChain1> g_swapChain;
static ComPtr<ID3D11RenderTargetView> g_rtv;
static ComPtr<IDXGISwapChain1> g_blurSwapChain;
static ComPtr<ID3D11RenderTargetView> g_blurSwapRtv;
static ComPtr<ID3D11Texture2D> g_interopTex;
static ComPtr<ID3D11ShaderResourceView> g_interopSrv;

// D3D11 1/4-res 2-pass separable Gaussian blur resources (zero DWM GaussianBlurEffect twitch!)
static int g_blurW = 0, g_blurH = 0;
static ComPtr<ID3D11Texture2D> g_blurTexA;
static ComPtr<ID3D11RenderTargetView> g_blurRtvA;
static ComPtr<ID3D11ShaderResourceView> g_blurSrvA;
static ComPtr<ID3D11Texture2D> g_blurTexB;
static ComPtr<ID3D11RenderTargetView> g_blurRtvB;
static ComPtr<ID3D11ShaderResourceView> g_blurSrvB;
static ComPtr<ID3D11VertexShader> g_blurVS;
static ComPtr<ID3D11PixelShader> g_blurPS;
static ComPtr<ID3D11PixelShader> g_blitPS;
static ComPtr<ID3D11Buffer> g_blurCB;
static ComPtr<ID3D11SamplerState> g_blurSampler;
static ComPtr<ID3D11RasterizerState> g_blurRaster;

static ComPtr<IDCompositionDevice2> g_dcompDevice2;
static ComPtr<IDCompositionDevice3> g_dcompDevice3;
static ComPtr<IDCompositionTarget> g_dcompTarget;
static ComPtr<IDCompositionVisual2> g_rootVisual;
static ComPtr<IDCompositionRectangleClip> g_rootClip;
static ComPtr<IDCompositionVisual2> g_videoVisual;
static ComPtr<IDCompositionVisual2> g_blurContainerVisual;
static BlurSlot g_blurSlots[MAX_BLUR_SLOTS];

// Corner AA shader
static ComPtr<ID3D11VertexShader> g_cornerVS;
static ComPtr<ID3D11PixelShader> g_cornerPS;
static ComPtr<ID3D11Buffer> g_cornerCB;
static ComPtr<ID3D11BlendState> g_cornerBlend;
static ComPtr<ID3D11RasterizerState> g_cornerRaster;

// WGL / OpenGL interop (exclusively owned by render thread)
static HWND g_glHwnd = nullptr;
static HDC g_glDc = nullptr;
static HGLRC g_glRc = nullptr;
static HANDLE g_dxDeviceHandle = nullptr;
static HANDLE g_dxTexHandle = nullptr;
static GLuint g_glTex = 0;
static GLuint g_glFbo = 0;
static int g_interopW = 0, g_interopH = 0;

static PFNWGLDXOPENDEVICENV p_wglDXOpenDeviceNV = nullptr;
static PFNWGLDXCLOSEDEVICENV p_wglDXCloseDeviceNV = nullptr;
static PFNWGLDXREGISTEROBJECTNV p_wglDXRegisterObjectNV = nullptr;
static PFNWGLDXUNREGISTEROBJECTNV p_wglDXUnregisterObjectNV = nullptr;
static PFNWGLDXLOCKOBJECTSNV p_wglDXLockObjectsNV = nullptr;
static PFNWGLDXUNLOCKOBJECTSNV p_wglDXUnlockObjectsNV = nullptr;
static PFNGLGENFRAMEBUFFERS p_glGenFramebuffers = nullptr;
static PFNGLDELETEFRAMEBUFFERS p_glDeleteFramebuffers = nullptr;
static PFNGLBINDFRAMEBUFFER p_glBindFramebuffer = nullptr;
static PFNGLFRAMEBUFFERTEXTURE2D p_glFramebufferTexture2D = nullptr;
static PFNGLCHECKFRAMEBUFFERSTATUS p_glCheckFramebufferStatus = nullptr;

BOOL APIENTRY DllMain(HMODULE hMod, DWORD reason, LPVOID) {
  if (reason == DLL_PROCESS_ATTACH) {
    g_selfModule = hMod;
    DisableThreadLibraryCalls(hMod);
  }
  return TRUE;
}

static void setLastError(const char* fmt, ...) {
  char buf[512];
  va_list ap;
  va_start(ap, fmt);
  vsnprintf(buf, sizeof(buf), fmt, ap);
  va_end(ap);
  g_lastError = buf;
}

static std::string wideToUtf8(const wchar_t* s) {
  if (!s || !s[0]) return {};
  int need = WideCharToMultiByte(CP_UTF8, 0, s, -1, nullptr, 0, nullptr, nullptr);
  if (need <= 1) return {};
  std::string out(static_cast<size_t>(need - 1), '\0');
  WideCharToMultiByte(CP_UTF8, 0, s, -1, &out[0], need, nullptr, nullptr);
  return out;
}

static bool loadMpvLibrary() {
  if (g_mpvLoadTried) return g_mpvLoaded;
  g_mpvLoadTried = true;

  wchar_t modPath[MAX_PATH * 2]{};
  GetModuleFileNameW(g_selfModule, modPath, MAX_PATH * 2 - 1);
  wchar_t* slash = wcsrchr(modPath, L'\\');
  if (slash) *(slash + 1) = L'\0';
  std::wstring dllPath = std::wstring(modPath) + L"libmpv-2.dll";

  HMODULE mod = LoadLibraryW(dllPath.c_str());
  if (!mod) {
    mod = LoadLibraryW(L"libmpv-2.dll");
  }
  if (!mod) {
    setLastError("Failed to load libmpv-2.dll (err=%lu)", GetLastError());
    return false;
  }

#define LOAD_MPV(name)                                                       \
  g_mpvApi.name = reinterpret_cast<decltype(g_mpvApi.name)>(                 \
      GetProcAddress(mod, "mpv_" #name));                                    \
  if (!g_mpvApi.name) {                                                      \
    setLastError("Missing export mpv_" #name);                               \
    FreeLibrary(mod);                                                        \
    return false;                                                            \
  }

  LOAD_MPV(create);
  LOAD_MPV(initialize);
  LOAD_MPV(terminate_destroy);
  LOAD_MPV(set_option_string);
  LOAD_MPV(set_property_string);
  LOAD_MPV(set_property);
  LOAD_MPV(set_property_async);
  LOAD_MPV(get_property);
  LOAD_MPV(observe_property);
  LOAD_MPV(command);
  LOAD_MPV(command_async);
  LOAD_MPV(wait_event);
  LOAD_MPV(wakeup);
  LOAD_MPV(set_wakeup_callback);
  LOAD_MPV(render_context_create);
  LOAD_MPV(render_context_render);
  LOAD_MPV(render_context_free);
  LOAD_MPV(render_context_set_update_callback);
  LOAD_MPV(render_context_update);
#undef LOAD_MPV

  g_mpvApi.mod = mod;
  g_mpvLoaded = true;
  return true;
}

static void* getGlProc(void*, const char* name) {
  void* p = reinterpret_cast<void*>(wglGetProcAddress(name));
  if (!p || p == reinterpret_cast<void*>(1) || p == reinterpret_cast<void*>(2) ||
      p == reinterpret_cast<void*>(3) || p == reinterpret_cast<void*>(-1)) {
    static HMODULE ogl = GetModuleHandleW(L"opengl32.dll");
    if (ogl) p = reinterpret_cast<void*>(GetProcAddress(ogl, name));
  }
  return p;
}

static void currentStageClearFloat(float rgba[4]) {
  if (g_isDark.load()) {
    rgba[0] = 5.0f / 255.0f;
    rgba[1] = 6.0f / 255.0f;
    rgba[2] = 8.0f / 255.0f;
    rgba[3] = 1.0f;
  } else {
    rgba[0] = 1.0f;
    rgba[1] = 1.0f;
    rgba[2] = 1.0f;
    rgba[3] = 1.0f;
  }
}

static bool initCornerMaskPipeline() {
  if (g_cornerVS && g_cornerPS && g_cornerCB && g_cornerBlend && g_cornerRaster) return true;
  if (!g_d3dDevice) return false;

  ComPtr<ID3DBlob> vsBlob, psBlob, errBlob;
  if (FAILED(D3DCompile(CORNER_HLSL, strlen(CORNER_HLSL), nullptr, nullptr, nullptr,
                        "vsMain", "vs_5_0", 0, 0, &vsBlob, &errBlob)))
    return false;
  if (FAILED(D3DCompile(CORNER_HLSL, strlen(CORNER_HLSL), nullptr, nullptr, nullptr,
                        "psMain", "ps_5_0", 0, 0, &psBlob, &errBlob)))
    return false;
  if (FAILED(g_d3dDevice->CreateVertexShader(vsBlob->GetBufferPointer(), vsBlob->GetBufferSize(),
                                             nullptr, &g_cornerVS)))
    return false;
  if (FAILED(g_d3dDevice->CreatePixelShader(psBlob->GetBufferPointer(), psBlob->GetBufferSize(),
                                            nullptr, &g_cornerPS)))
    return false;

  D3D11_BUFFER_DESC cbDesc{};
  cbDesc.ByteWidth = sizeof(CornerCBData);
  cbDesc.Usage = D3D11_USAGE_DEFAULT;
  cbDesc.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
  if (FAILED(g_d3dDevice->CreateBuffer(&cbDesc, nullptr, &g_cornerCB))) return false;

  D3D11_BLEND_DESC bDesc{};
  bDesc.RenderTarget[0].BlendEnable = TRUE;
  bDesc.RenderTarget[0].SrcBlend = D3D11_BLEND_ZERO;
  bDesc.RenderTarget[0].DestBlend = D3D11_BLEND_SRC_ALPHA;
  bDesc.RenderTarget[0].BlendOp = D3D11_BLEND_OP_ADD;
  bDesc.RenderTarget[0].SrcBlendAlpha = D3D11_BLEND_ZERO;
  bDesc.RenderTarget[0].DestBlendAlpha = D3D11_BLEND_SRC_ALPHA;
  bDesc.RenderTarget[0].BlendOpAlpha = D3D11_BLEND_OP_ADD;
  bDesc.RenderTarget[0].RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_ALL;
  if (FAILED(g_d3dDevice->CreateBlendState(&bDesc, &g_cornerBlend))) return false;

  D3D11_RASTERIZER_DESC rDesc{};
  rDesc.FillMode = D3D11_FILL_SOLID;
  rDesc.CullMode = D3D11_CULL_NONE;
  rDesc.DepthClipEnable = FALSE;
  if (FAILED(g_d3dDevice->CreateRasterizerState(&rDesc, &g_cornerRaster))) return false;
  return true;
}

static void releaseCornerMaskPipeline() {
  g_cornerRaster.Reset();
  g_cornerBlend.Reset();
  g_cornerCB.Reset();
  g_cornerPS.Reset();
  g_cornerVS.Reset();
}

static void applyRoundedCornerMaskLocked(ID3D11RenderTargetView* targetRtv = nullptr) {
  ID3D11RenderTargetView* rtv = targetRtv ? targetRtv : g_rtv.Get();
  float r = g_cornerRadiusPx.load();
  if (r <= 0.1f || !rtv || !g_d3dContext || g_swapW <= 0 || g_swapH <= 0) return;
  if (!initCornerMaskPipeline()) return;
  float maxR = static_cast<float>(std::min(g_swapW, g_swapH)) * 0.5f;
  if (r > maxR) r = maxR;

  CornerCBData cb{static_cast<float>(g_swapW), static_cast<float>(g_swapH), r, 0.0f};
  g_d3dContext->UpdateSubresource(g_cornerCB.Get(), 0, nullptr, &cb, 0, 0);

  D3D11_VIEWPORT vp{0.0f, 0.0f, static_cast<float>(g_swapW), static_cast<float>(g_swapH), 0.0f, 1.0f};
  g_d3dContext->OMSetRenderTargets(1, &rtv, nullptr);
  g_d3dContext->RSSetViewports(1, &vp);
  g_d3dContext->RSSetState(g_cornerRaster.Get());
  float bf[4]{0, 0, 0, 0};
  g_d3dContext->OMSetBlendState(g_cornerBlend.Get(), bf, 0xFFFFFFFF);
  g_d3dContext->IASetInputLayout(nullptr);
  g_d3dContext->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
  g_d3dContext->VSSetShader(g_cornerVS.Get(), nullptr, 0);
  g_d3dContext->VSSetConstantBuffers(0, 1, g_cornerCB.GetAddressOf());
  g_d3dContext->PSSetShader(g_cornerPS.Get(), nullptr, 0);
  g_d3dContext->PSSetConstantBuffers(0, 1, g_cornerCB.GetAddressOf());
  g_d3dContext->Draw(24, 0);
  ID3D11RenderTargetView* nullRtv = nullptr;
  g_d3dContext->OMSetRenderTargets(1, &nullRtv, nullptr);
  g_d3dContext->OMSetBlendState(nullptr, bf, 0xFFFFFFFF);
}

static bool initBlurPipelineLocked() {
  if (g_blurVS && g_blurPS && g_blitPS && g_blurCB && g_blurSampler && g_blurRaster) return true;
  if (!g_d3dDevice) return false;

  ComPtr<ID3DBlob> vsBlob, psBlurBlob, psBlitBlob, errBlob;
  if (FAILED(D3DCompile(BLUR_HLSL, strlen(BLUR_HLSL), nullptr, nullptr, nullptr,
                        "vsFullscreen", "vs_5_0", 0, 0, &vsBlob, &errBlob)))
    return false;
  if (FAILED(D3DCompile(BLUR_HLSL, strlen(BLUR_HLSL), nullptr, nullptr, nullptr,
                        "psBlur", "ps_5_0", 0, 0, &psBlurBlob, &errBlob)))
    return false;
  if (FAILED(D3DCompile(BLUR_HLSL, strlen(BLUR_HLSL), nullptr, nullptr, nullptr,
                        "psBlit", "ps_5_0", 0, 0, &psBlitBlob, &errBlob)))
    return false;
  if (FAILED(g_d3dDevice->CreateVertexShader(vsBlob->GetBufferPointer(), vsBlob->GetBufferSize(),
                                             nullptr, &g_blurVS)))
    return false;
  if (FAILED(g_d3dDevice->CreatePixelShader(psBlurBlob->GetBufferPointer(), psBlurBlob->GetBufferSize(),
                                            nullptr, &g_blurPS)))
    return false;
  if (FAILED(g_d3dDevice->CreatePixelShader(psBlitBlob->GetBufferPointer(), psBlitBlob->GetBufferSize(),
                                            nullptr, &g_blitPS)))
    return false;

  D3D11_BUFFER_DESC cbDesc{};
  cbDesc.ByteWidth = sizeof(BlurCBData);
  cbDesc.Usage = D3D11_USAGE_DEFAULT;
  cbDesc.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
  if (FAILED(g_d3dDevice->CreateBuffer(&cbDesc, nullptr, &g_blurCB))) return false;

  D3D11_SAMPLER_DESC sd{};
  sd.Filter = D3D11_FILTER_MIN_MAG_MIP_LINEAR;
  sd.AddressU = D3D11_TEXTURE_ADDRESS_CLAMP;
  sd.AddressV = D3D11_TEXTURE_ADDRESS_CLAMP;
  sd.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP;
  sd.ComparisonFunc = D3D11_COMPARISON_NEVER;
  sd.MaxLOD = D3D11_FLOAT32_MAX;
  if (FAILED(g_d3dDevice->CreateSamplerState(&sd, &g_blurSampler))) return false;

  D3D11_RASTERIZER_DESC rDesc{};
  rDesc.FillMode = D3D11_FILL_SOLID;
  rDesc.CullMode = D3D11_CULL_NONE;
  rDesc.DepthClipEnable = FALSE;
  if (FAILED(g_d3dDevice->CreateRasterizerState(&rDesc, &g_blurRaster))) return false;
  return true;
}

static void releaseBlurTargetsLocked() {
  g_blurSrvB.Reset();
  g_blurRtvB.Reset();
  g_blurTexB.Reset();
  g_blurSrvA.Reset();
  g_blurRtvA.Reset();
  g_blurTexA.Reset();
  g_blurW = 0;
  g_blurH = 0;
}

static void releaseBlurPipelineLocked() {
  releaseBlurTargetsLocked();
  g_blurRaster.Reset();
  g_blurSampler.Reset();
  g_blurCB.Reset();
  g_blitPS.Reset();
  g_blurPS.Reset();
  g_blurVS.Reset();
}

static bool ensureBlurTargetsLocked(int fullW, int fullH) {
  int bw = std::max(1, (fullW + 3) / 4);
  int bh = std::max(1, (fullH + 3) / 4);
  if (g_blurTexA && g_blurTexB && g_blurRtvA && g_blurRtvB && g_blurSrvA && g_blurSrvB &&
      g_blurW == bw && g_blurH == bh) {
    return true;
  }
  releaseBlurTargetsLocked();
  if (!g_d3dDevice) return false;

  D3D11_TEXTURE2D_DESC td{};
  td.Width = static_cast<UINT>(bw);
  td.Height = static_cast<UINT>(bh);
  td.MipLevels = 1;
  td.ArraySize = 1;
  td.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
  td.SampleDesc.Count = 1;
  td.Usage = D3D11_USAGE_DEFAULT;
  td.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;

  if (FAILED(g_d3dDevice->CreateTexture2D(&td, nullptr, &g_blurTexA)) ||
      FAILED(g_d3dDevice->CreateRenderTargetView(g_blurTexA.Get(), nullptr, &g_blurRtvA)) ||
      FAILED(g_d3dDevice->CreateShaderResourceView(g_blurTexA.Get(), nullptr, &g_blurSrvA)) ||
      FAILED(g_d3dDevice->CreateTexture2D(&td, nullptr, &g_blurTexB)) ||
      FAILED(g_d3dDevice->CreateRenderTargetView(g_blurTexB.Get(), nullptr, &g_blurRtvB)) ||
      FAILED(g_d3dDevice->CreateShaderResourceView(g_blurTexB.Get(), nullptr, &g_blurSrvB))) {
    releaseBlurTargetsLocked();
    return false;
  }
  g_blurW = bw;
  g_blurH = bh;
  return true;
}

static void renderBlurSwapChainLocked() {
  if (!g_d3dContext || !g_interopTex || !g_interopSrv || !g_blurSwapChain || g_swapW <= 0 || g_swapH <= 0) {
    return;
  }
  if (!initBlurPipelineLocked() || !ensureBlurTargetsLocked(g_swapW, g_swapH)) return;
  if (!g_blurSwapRtv) {
    ComPtr<ID3D11Texture2D> bBuf;
    if (FAILED(g_blurSwapChain->GetBuffer(0, IID_PPV_ARGS(&bBuf))) || !bBuf) return;
    if (FAILED(g_d3dDevice->CreateRenderTargetView(bBuf.Get(), nullptr, &g_blurSwapRtv)) || !g_blurSwapRtv) return;
  }

  float sigmaQ = std::max(0.5f, g_blurStdDev.load() * 0.25f);
  float sat = g_blurSaturate.load();
  // Step scales smoothly when sigmaQ > 2.8 so strong blurs stay silky without banding
  float stepMul = std::max(1.0f, sigmaQ / 2.8f);
  float invW = 1.0f / static_cast<float>(g_blurW);
  float invH = 1.0f / static_cast<float>(g_blurH);

  ID3D11ShaderResourceView* nullSrv = nullptr;
  ID3D11RenderTargetView* nullRtv = nullptr;
  float bf[4]{0, 0, 0, 0};
  g_d3dContext->OMSetBlendState(nullptr, bf, 0xFFFFFFFF);
  g_d3dContext->RSSetState(g_blurRaster.Get());
  g_d3dContext->IASetInputLayout(nullptr);
  g_d3dContext->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
  g_d3dContext->VSSetShader(g_blurVS.Get(), nullptr, 0);
  g_d3dContext->PSSetSamplers(0, 1, g_blurSampler.GetAddressOf());
  g_d3dContext->PSSetConstantBuffers(0, 1, g_blurCB.GetAddressOf());

  // Pass 1: Horizontal separable Gaussian blur (interopTex -> blurTexA @ 1/4 res)
  D3D11_VIEWPORT vpQ{0.0f, 0.0f, static_cast<float>(g_blurW), static_cast<float>(g_blurH), 0.0f, 1.0f};
  BlurCBData cbH{invW * stepMul, 0.0f, sigmaQ / stepMul, 1.0f};
  g_d3dContext->UpdateSubresource(g_blurCB.Get(), 0, nullptr, &cbH, 0, 0);
  ID3D11RenderTargetView* rtvA = g_blurRtvA.Get();
  g_d3dContext->OMSetRenderTargets(1, &rtvA, nullptr);
  g_d3dContext->RSSetViewports(1, &vpQ);
  g_d3dContext->PSSetShader(g_blurPS.Get(), nullptr, 0);
  g_d3dContext->PSSetShaderResources(0, 1, g_interopSrv.GetAddressOf());
  g_d3dContext->Draw(3, 0);
  g_d3dContext->PSSetShaderResources(0, 1, &nullSrv);
  g_d3dContext->OMSetRenderTargets(1, &nullRtv, nullptr);

  // Pass 2: Vertical separable Gaussian blur + saturation (blurTexA -> blurTexB @ 1/4 res)
  BlurCBData cbV{0.0f, invH * stepMul, sigmaQ / stepMul, sat};
  g_d3dContext->UpdateSubresource(g_blurCB.Get(), 0, nullptr, &cbV, 0, 0);
  ID3D11RenderTargetView* rtvB = g_blurRtvB.Get();
  g_d3dContext->OMSetRenderTargets(1, &rtvB, nullptr);
  g_d3dContext->PSSetShaderResources(0, 1, g_blurSrvA.GetAddressOf());
  g_d3dContext->Draw(3, 0);
  g_d3dContext->PSSetShaderResources(0, 1, &nullSrv);
  g_d3dContext->OMSetRenderTargets(1, &nullRtv, nullptr);

  // Pass 3: Linear CLAMP upsample blit -> g_blurSwapChain @ full res (exact 1:1 clip pixels)
  D3D11_VIEWPORT vpF{0.0f, 0.0f, static_cast<float>(g_swapW), static_cast<float>(g_swapH), 0.0f, 1.0f};
  ID3D11RenderTargetView* rtvOut = g_blurSwapRtv.Get();
  g_d3dContext->OMSetRenderTargets(1, &rtvOut, nullptr);
  g_d3dContext->RSSetViewports(1, &vpF);
  g_d3dContext->PSSetShader(g_blitPS.Get(), nullptr, 0);
  g_d3dContext->PSSetShaderResources(0, 1, g_blurSrvB.GetAddressOf());
  g_d3dContext->Draw(3, 0);
  g_d3dContext->PSSetShaderResources(0, 1, &nullSrv);
  g_d3dContext->OMSetRenderTargets(1, &nullRtv, nullptr);

  applyRoundedCornerMaskLocked(g_blurSwapRtv.Get());
  g_blurSwapChain->Present(0, 0);
}

static LRESULT CALLBACK hostWndProc(HWND hwnd, UINT msg, WPARAM wParam, LPARAM lParam) {
  switch (msg) {
    case WM_ERASEBKGND:
      return 1;
    case WM_PAINT:
      ValidateRect(hwnd, nullptr);
      return 0;
    case WM_NCHITTEST:
      return HTTRANSPARENT;
    default:
      return DefWindowProcW(hwnd, msg, wParam, lParam);
  }
}

static bool ensureClasses() {
  if (!g_hostClassRegistered) {
    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = hostWndProc;
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.lpszClassName = HOST_CLASS_NAME;
    wc.hbrBackground = nullptr;
    wc.style = CS_HREDRAW | CS_VREDRAW;
    if (!RegisterClassExW(&wc) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) {
      setLastError("RegisterClassExW(host) failed (%lu)", GetLastError());
      return false;
    }
    g_hostClassRegistered = true;
  }
  if (!g_glClassRegistered) {
    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.lpfnWndProc = DefWindowProcW;
    wc.hInstance = GetModuleHandleW(nullptr);
    wc.lpszClassName = GL_CLASS_NAME;
    wc.style = CS_OWNDC;
    if (!RegisterClassExW(&wc) && GetLastError() != ERROR_CLASS_ALREADY_EXISTS) {
      setLastError("RegisterClassExW(gl) failed (%lu)", GetLastError());
      return false;
    }
    g_glClassRegistered = true;
  }
  return true;
}

static void placeVideoInZOrder() {
  if (!g_parentHwnd || !g_videoHwnd || !IsWindow(g_videoHwnd)) return;
  HWND lowestChrome = nullptr;
  HWND bridgeHwnd = nullptr;
  for (HWND child = GetWindow(g_parentHwnd, GW_CHILD); child; child = GetWindow(child, GW_HWNDNEXT)) {
    if (child == g_videoHwnd) continue;
    wchar_t cls[128]{};
    GetClassNameW(child, cls, 127);
    if (wcsstr(cls, L"Chrome") != nullptr || wcsstr(cls, L"Intermediate D3D") != nullptr) {
      lowestChrome = child;
    } else if (wcsstr(cls, L"DesktopChildSiteBridge") != nullptr) {
      bridgeHwnd = child;
    }
  }
  if (lowestChrome) {
    if (GetWindow(lowestChrome, GW_HWNDNEXT) != g_videoHwnd) {
      SetWindowPos(g_videoHwnd, lowestChrome, 0, 0, 0, 0,
                   SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOSENDCHANGING);
    }
  } else {
    SetWindowPos(g_videoHwnd, HWND_BOTTOM, 0, 0, 0, 0,
                 SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOSENDCHANGING);
  }
  if (bridgeHwnd && GetWindow(bridgeHwnd, GW_HWNDNEXT) != nullptr) {
    SetWindowPos(bridgeHwnd, HWND_BOTTOM, 0, 0, 0, 0,
                 SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOSENDCHANGING);
  }
}

static bool initD3DAndDComp(HWND videoHwnd, int w, int h) {
  if (w < 1) w = 1;
  if (h < 1) h = 1;

  D3D_FEATURE_LEVEL levels[] = {
      D3D_FEATURE_LEVEL_11_1,
      D3D_FEATURE_LEVEL_11_0,
      D3D_FEATURE_LEVEL_10_1,
      D3D_FEATURE_LEVEL_10_0,
  };
  D3D_FEATURE_LEVEL chosen{};
  HRESULT hr = D3D11CreateDevice(
      nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr,
      D3D11_CREATE_DEVICE_BGRA_SUPPORT, levels, 4, D3D11_SDK_VERSION,
      &g_d3dDevice, &chosen, &g_d3dContext);
  if (FAILED(hr) || !g_d3dDevice) {
    setLastError("D3D11CreateDevice failed hr=0x%08X", static_cast<unsigned>(hr));
    return false;
  }
  ComPtr<ID3D10Multithread> mt;
  if (SUCCEEDED(g_d3dDevice.As(&mt)) && mt) {
    mt->SetMultithreadProtected(TRUE);
  }

  ComPtr<IDXGIDevice> dxgiDevice;
  ComPtr<IDXGIAdapter> adapter;
  ComPtr<IDXGIFactory2> factory;
  if (FAILED(g_d3dDevice.As(&dxgiDevice)) ||
      FAILED(dxgiDevice->GetAdapter(&adapter)) ||
      FAILED(adapter->GetParent(IID_PPV_ARGS(&factory)))) {
    setLastError("DXGI factory init failed");
    return false;
  }

  DXGI_SWAP_CHAIN_DESC1 desc{};
  desc.Width = static_cast<UINT>(w);
  desc.Height = static_cast<UINT>(h);
  desc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
  desc.SampleDesc.Count = 1;
  desc.BufferUsage = DXGI_USAGE_RENDER_TARGET_OUTPUT;
  desc.BufferCount = 3;
  desc.Scaling = DXGI_SCALING_STRETCH;
  desc.SwapEffect = DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL;
  desc.AlphaMode = DXGI_ALPHA_MODE_PREMULTIPLIED;
  hr = factory->CreateSwapChainForComposition(g_d3dDevice.Get(), &desc, nullptr, &g_swapChain);
  if (FAILED(hr) || !g_swapChain) {
    setLastError("CreateSwapChainForComposition failed hr=0x%08X", static_cast<unsigned>(hr));
    return false;
  }
  hr = factory->CreateSwapChainForComposition(g_d3dDevice.Get(), &desc, nullptr, &g_blurSwapChain);
  if (FAILED(hr) || !g_blurSwapChain) {
    setLastError("CreateSwapChainForComposition(blur) failed hr=0x%08X", static_cast<unsigned>(hr));
    return false;
  }
  g_swapW = w;
  g_swapH = h;

  ComPtr<IDCompositionDesktopDevice> desktopDev;
  hr = DCompositionCreateDevice3(dxgiDevice.Get(), IID_PPV_ARGS(&desktopDev));
  if (FAILED(hr) || !desktopDev ||
      FAILED(desktopDev.As(&g_dcompDevice3)) ||
      FAILED(g_dcompDevice3.As(&g_dcompDevice2))) {
    setLastError("DCompositionCreateDevice3 failed hr=0x%08X", static_cast<unsigned>(hr));
    return false;
  }

  if (FAILED(desktopDev->CreateTargetForHwnd(videoHwnd, TRUE, &g_dcompTarget)) ||
      FAILED(g_dcompDevice2->CreateVisual(&g_rootVisual)) ||
      FAILED(g_dcompDevice2->CreateVisual(&g_videoVisual)) ||
      FAILED(g_dcompDevice2->CreateVisual(&g_blurContainerVisual))) {
    setLastError("DComp visual tree init failed");
    return false;
  }

  g_videoVisual->SetContent(g_swapChain.Get());
  g_rootVisual->AddVisual(g_videoVisual.Get(), FALSE, nullptr);
  g_rootVisual->AddVisual(g_blurContainerVisual.Get(), TRUE, g_videoVisual.Get());
  if (SUCCEEDED(g_dcompDevice2->CreateRectangleClip(&g_rootClip)) && g_rootClip) {
    g_rootClip->SetLeft(0.0f);
    g_rootClip->SetTop(0.0f);
    g_rootClip->SetRight(static_cast<float>(w));
    g_rootClip->SetBottom(static_cast<float>(h));
    g_rootVisual->SetClip(g_rootClip.Get());
  }
  g_dcompTarget->SetRoot(g_rootVisual.Get());

  for (int i = 0; i < MAX_BLUR_SLOTS; i++) {
    g_blurSlots[i].visual.Reset();
    g_blurSlots[i].clip.Reset();
    g_blurSlots[i].opacityGroup.Reset();
    g_blurSlots[i].attached = false;
    g_blurSlots[i].lastX = g_blurSlots[i].lastY = g_blurSlots[i].lastW =
        g_blurSlots[i].lastH = g_blurSlots[i].lastR = g_blurSlots[i].lastOp = -1.0f;
  }

  g_dcompDevice2->Commit();
  g_dcompActive.store(1);
  return true;
}

static void releaseInteropTargetOnGlThread() {
  if (g_dxTexHandle && g_dxDeviceHandle && p_wglDXUnregisterObjectNV) {
    p_wglDXUnregisterObjectNV(g_dxDeviceHandle, g_dxTexHandle);
  }
  g_dxTexHandle = nullptr;
  if (g_glFbo && p_glDeleteFramebuffers) {
    p_glDeleteFramebuffers(1, &g_glFbo);
  }
  g_glFbo = 0;
  if (g_glTex) {
    glDeleteTextures(1, &g_glTex);
  }
  g_glTex = 0;
  g_interopSrv.Reset();
  g_interopTex.Reset();
  g_interopW = 0;
  g_interopH = 0;
}

static bool ensureInteropTargetOnGlThread(int w, int h) {
  if (w < 1) w = 1;
  if (h < 1) h = 1;
  if (g_dxTexHandle && g_interopTex && g_interopSrv && g_glFbo && g_interopW == w && g_interopH == h) {
    return true;
  }
  releaseInteropTargetOnGlThread();

  {
    std::lock_guard<std::mutex> lock(g_renderMutex);
    if (!g_d3dDevice || !g_swapChain) return false;
    if (g_swapW != w || g_swapH != h) {
      g_rtv.Reset();
      g_blurSwapRtv.Reset();
      if (SUCCEEDED(g_swapChain->ResizeBuffers(0, static_cast<UINT>(w), static_cast<UINT>(h),
                                               DXGI_FORMAT_B8G8R8A8_UNORM, 0))) {
        g_swapW = w;
        g_swapH = h;
      }
      if (g_blurSwapChain) {
        g_blurSwapChain->ResizeBuffers(0, static_cast<UINT>(w), static_cast<UINT>(h),
                                       DXGI_FORMAT_B8G8R8A8_UNORM, 0);
      }
      g_blurNeedRedraw.store(true);
    }

    D3D11_TEXTURE2D_DESC td{};
    td.Width = static_cast<UINT>(w);
    td.Height = static_cast<UINT>(h);
    td.MipLevels = 1;
    td.ArraySize = 1;
    td.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
    td.SampleDesc.Count = 1;
    td.Usage = D3D11_USAGE_DEFAULT;
    td.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
    if (FAILED(g_d3dDevice->CreateTexture2D(&td, nullptr, &g_interopTex)) || !g_interopTex) {
      return false;
    }
    if (FAILED(g_d3dDevice->CreateShaderResourceView(g_interopTex.Get(), nullptr, &g_interopSrv)) ||
        !g_interopSrv) {
      g_interopTex.Reset();
      return false;
    }
  }

  glGenTextures(1, &g_glTex);
  p_glGenFramebuffers(1, &g_glFbo);
  g_dxTexHandle = p_wglDXRegisterObjectNV(
      g_dxDeviceHandle, g_interopTex.Get(), g_glTex, GL_TEXTURE_2D, WGL_ACCESS_WRITE_DISCARD_NV);
  if (!g_dxTexHandle) {
    setLastError("wglDXRegisterObjectNV failed (err=%lu)", GetLastError());
    releaseInteropTargetOnGlThread();
    return false;
  }

  if (!p_wglDXLockObjectsNV(g_dxDeviceHandle, 1, &g_dxTexHandle)) {
    releaseInteropTargetOnGlThread();
    return false;
  }
  p_glBindFramebuffer(GL_FRAMEBUFFER, g_glFbo);
  p_glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, g_glTex, 0);
  GLenum status = p_glCheckFramebufferStatus(GL_FRAMEBUFFER);
  p_glBindFramebuffer(GL_FRAMEBUFFER, 0);
  p_wglDXUnlockObjectsNV(g_dxDeviceHandle, 1, &g_dxTexHandle);

  if (status != GL_FRAMEBUFFER_COMPLETE) {
    setLastError("GL FBO incomplete status=0x%X", static_cast<unsigned>(status));
    releaseInteropTargetOnGlThread();
    return false;
  }

  g_interopW = w;
  g_interopH = h;
  return true;
}

static bool initGlContextOnThread() {
  g_glHwnd = CreateWindowExW(0, GL_CLASS_NAME, L"", WS_POPUP, 0, 0, 1, 1,
                             nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
  if (!g_glHwnd) {
    setLastError("CreateWindowExW(gl) failed (%lu)", GetLastError());
    return false;
  }
  g_glDc = GetDC(g_glHwnd);
  if (!g_glDc) return false;

  PIXELFORMATDESCRIPTOR pfd{};
  pfd.nSize = sizeof(pfd);
  pfd.nVersion = 1;
  pfd.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER;
  pfd.iPixelType = PFD_TYPE_RGBA;
  pfd.cColorBits = 32;
  int pf = ChoosePixelFormat(g_glDc, &pfd);
  if (!pf || !SetPixelFormat(g_glDc, pf, &pfd)) {
    setLastError("SetPixelFormat failed (%lu)", GetLastError());
    return false;
  }

  HGLRC tempRc = wglCreateContext(g_glDc);
  if (!tempRc || !wglMakeCurrent(g_glDc, tempRc)) {
    setLastError("wglCreateContext failed (%lu)", GetLastError());
    return false;
  }

  auto pCreateAttribs = reinterpret_cast<PFNWGLCREATECONTEXTATTRIBSARB>(
      wglGetProcAddress("wglCreateContextAttribsARB"));
  if (pCreateAttribs) {
    const int attribs[] = {
        WGL_CONTEXT_MAJOR_VERSION_ARB, 3,
        WGL_CONTEXT_MINOR_VERSION_ARB, 3,
        WGL_CONTEXT_PROFILE_MASK_ARB, WGL_CONTEXT_CORE_PROFILE_BIT_ARB,
        0,
    };
    HGLRC coreRc = pCreateAttribs(g_glDc, nullptr, attribs);
    if (coreRc) {
      wglMakeCurrent(nullptr, nullptr);
      wglDeleteContext(tempRc);
      g_glRc = coreRc;
      wglMakeCurrent(g_glDc, g_glRc);
    } else {
      g_glRc = tempRc;
    }
  } else {
    g_glRc = tempRc;
  }

  p_wglDXOpenDeviceNV = reinterpret_cast<PFNWGLDXOPENDEVICENV>(getGlProc(nullptr, "wglDXOpenDeviceNV"));
  p_wglDXCloseDeviceNV = reinterpret_cast<PFNWGLDXCLOSEDEVICENV>(getGlProc(nullptr, "wglDXCloseDeviceNV"));
  p_wglDXRegisterObjectNV = reinterpret_cast<PFNWGLDXREGISTEROBJECTNV>(getGlProc(nullptr, "wglDXRegisterObjectNV"));
  p_wglDXUnregisterObjectNV = reinterpret_cast<PFNWGLDXUNREGISTEROBJECTNV>(getGlProc(nullptr, "wglDXUnregisterObjectNV"));
  p_wglDXLockObjectsNV = reinterpret_cast<PFNWGLDXLOCKOBJECTSNV>(getGlProc(nullptr, "wglDXLockObjectsNV"));
  p_wglDXUnlockObjectsNV = reinterpret_cast<PFNWGLDXUNLOCKOBJECTSNV>(getGlProc(nullptr, "wglDXUnlockObjectsNV"));
  p_glGenFramebuffers = reinterpret_cast<PFNGLGENFRAMEBUFFERS>(getGlProc(nullptr, "glGenFramebuffers"));
  p_glDeleteFramebuffers = reinterpret_cast<PFNGLDELETEFRAMEBUFFERS>(getGlProc(nullptr, "glDeleteFramebuffers"));
  p_glBindFramebuffer = reinterpret_cast<PFNGLBINDFRAMEBUFFER>(getGlProc(nullptr, "glBindFramebuffer"));
  p_glFramebufferTexture2D = reinterpret_cast<PFNGLFRAMEBUFFERTEXTURE2D>(getGlProc(nullptr, "glFramebufferTexture2D"));
  p_glCheckFramebufferStatus = reinterpret_cast<PFNGLCHECKFRAMEBUFFERSTATUS>(getGlProc(nullptr, "glCheckFramebufferStatus"));

  if (!p_wglDXOpenDeviceNV || !p_wglDXCloseDeviceNV || !p_wglDXRegisterObjectNV ||
      !p_wglDXUnregisterObjectNV || !p_wglDXLockObjectsNV || !p_wglDXUnlockObjectsNV ||
      !p_glGenFramebuffers || !p_glDeleteFramebuffers || !p_glBindFramebuffer ||
      !p_glFramebufferTexture2D || !p_glCheckFramebufferStatus) {
    setLastError("WGL_NV_DX_interop2 not available on this GPU");
    return false;
  }

  g_dxDeviceHandle = p_wglDXOpenDeviceNV(g_d3dDevice.Get());
  if (!g_dxDeviceHandle) {
    setLastError("wglDXOpenDeviceNV failed (err=%lu)", GetLastError());
    return false;
  }
  return true;
}

static void onMpvRenderUpdate(void*) {
  if (g_frameEvent) SetEvent(g_frameEvent);
}

static void onMpvWakeup(void*) {
  if (g_frameEvent) SetEvent(g_frameEvent);
}

static void applyThemeToMpv() {
  if (!g_mpv) return;
  const char* color = g_isDark.load() ? "#050608" : "#ffffff";
  g_mpvApi.set_property_string(g_mpv, "background-color", color);
}

static void presentClearFrameLocked() {
  if (!g_swapChain || !g_d3dContext) return;
  if (!g_rtv) {
    ComPtr<ID3D11Texture2D> backBuf;
    if (SUCCEEDED(g_swapChain->GetBuffer(0, IID_PPV_ARGS(&backBuf))) && backBuf) {
      g_d3dDevice->CreateRenderTargetView(backBuf.Get(), nullptr, &g_rtv);
    }
  }
  if (g_rtv) {
    float cc[4]{};
    currentStageClearFloat(cc);
    g_d3dContext->ClearRenderTargetView(g_rtv.Get(), cc);
    applyRoundedCornerMaskLocked();
    g_swapChain->Present(0, 0);
  }
}

static void pumpMpvEvents() {
  if (!g_mpv) return;
  while (true) {
    mpv_event* ev = g_mpvApi.wait_event(g_mpv, 0);
    if (!ev || ev->event_id == MPV_EVENT_NONE) break;
    switch (ev->event_id) {
      case MPV_EVENT_START_FILE:
        g_hasError.store(0);
        g_errorCode.store(0);
        g_ended.store(0);
        g_loadedMeta.store(0);
        g_firstFrame.store(0);
        break;
      case MPV_EVENT_FILE_LOADED: {
        double dur = 0.0;
        if (g_mpvApi.get_property(g_mpv, "duration", MPV_FORMAT_DOUBLE, &dur) >= 0 &&
            std::isfinite(dur) && dur > 0.0) {
          g_duration.store(dur);
        }
        int64_t vw = 0, vh = 0;
        if (g_mpvApi.get_property(g_mpv, "width", MPV_FORMAT_INT64, &vw) >= 0 && vw > 0) {
          g_videoW.store(static_cast<int>(vw));
        }
        if (g_mpvApi.get_property(g_mpv, "height", MPV_FORMAT_INT64, &vh) >= 0 && vh > 0) {
          g_videoH.store(static_cast<int>(vh));
        }
        g_loadedMeta.store(1);
        break;
      }
      case MPV_EVENT_SEEK:
        g_seeking.store(1);
        g_seekIssuedMs.store(GetTickCount64());
        break;
      case MPV_EVENT_PLAYBACK_RESTART:
        g_seeking.store(0);
        break;
      case MPV_EVENT_END_FILE: {
        auto* ef = static_cast<mpv_event_end_file*>(ev->data);
        if (ef && ef->reason == MPV_END_FILE_REASON_EOF) {
          g_ended.store(1);
          g_paused.store(1);
        } else if (ef && ef->reason == MPV_END_FILE_REASON_ERROR) {
          g_hasError.store(1);
          g_errorCode.store(ef->error);
        }
        break;
      }
      case MPV_EVENT_PROPERTY_CHANGE: {
        auto* prop = static_cast<mpv_event_property*>(ev->data);
        if (!prop || !prop->data) break;
        if (ev->reply_userdata == 1 && prop->format == MPV_FORMAT_DOUBLE) {
          double t = *static_cast<double*>(prop->data);
          // Ignore stale in-flight time-pos events while a seek is active (stops rewind progress bar bounce)
          bool holdForSeek = g_seeking.load() != 0 &&
                             (GetTickCount64() - g_seekIssuedMs.load()) < 650;
          if (!holdForSeek && std::isfinite(t) && t >= 0.0) g_curTime.store(t);
        } else if (ev->reply_userdata == 2 && prop->format == MPV_FORMAT_DOUBLE) {
          double d = *static_cast<double*>(prop->data);
          if (std::isfinite(d) && d > 0.0) g_duration.store(d);
        } else if (ev->reply_userdata == 3 && prop->format == MPV_FORMAT_FLAG) {
          g_paused.store(*static_cast<int*>(prop->data) ? 1 : 0);
        } else if (ev->reply_userdata == 4 && prop->format == MPV_FORMAT_FLAG) {
          int sk = *static_cast<int*>(prop->data) ? 1 : 0;
          g_seeking.store(sk);
          if (sk) g_seekIssuedMs.store(GetTickCount64());
        } else if (ev->reply_userdata == 5 && prop->format == MPV_FORMAT_INT64) {
          int64_t vw = *static_cast<int64_t*>(prop->data);
          if (vw > 0) g_videoW.store(static_cast<int>(vw));
        } else if (ev->reply_userdata == 6 && prop->format == MPV_FORMAT_INT64) {
          int64_t vh = *static_cast<int64_t*>(prop->data);
          if (vh > 0) g_videoH.store(static_cast<int>(vh));
        } else if (ev->reply_userdata == 7 && prop->format == MPV_FORMAT_FLAG) {
          g_ended.store(*static_cast<int*>(prop->data) ? 1 : 0);
        }
        break;
      }
      default:
        break;
    }
  }
}

static bool initMpvOnThread() {
  if (!loadMpvLibrary()) return false;
  g_mpv = g_mpvApi.create();
  if (!g_mpv) {
    setLastError("mpv_create failed");
    return false;
  }

  g_mpvApi.set_option_string(g_mpv, "terminal", "no");
  g_mpvApi.set_option_string(g_mpv, "msg-level", "all=no");
  g_mpvApi.set_option_string(g_mpv, "vo", "libmpv");
  g_mpvApi.set_option_string(g_mpv, "gpu-api", "opengl");
  g_mpvApi.set_option_string(g_mpv, "hwdec", "auto-safe");
  g_mpvApi.set_option_string(g_mpv, "hwdec-codecs", "all");
  g_mpvApi.set_option_string(g_mpv, "keep-open", "yes");
  g_mpvApi.set_option_string(g_mpv, "audio-pitch-correction", "yes");
  g_mpvApi.set_option_string(g_mpv, "af", "scaletempo2");
  g_mpvApi.set_option_string(g_mpv, "video-sync", "audio");
  g_mpvApi.set_option_string(g_mpv, "hr-seek", "no");
  g_mpvApi.set_option_string(g_mpv, "opengl-early-flush", "no");
  g_mpvApi.set_option_string(g_mpv, "fbo-format", "rgba8");
  g_mpvApi.set_option_string(g_mpv, "demuxer-max-bytes", "150MiB");
  g_mpvApi.set_option_string(g_mpv, "demuxer-max-back-bytes", "50MiB");
  g_mpvApi.set_option_string(g_mpv, "osc", "no");
  g_mpvApi.set_option_string(g_mpv, "osd-level", "0");
  g_mpvApi.set_option_string(g_mpv, "background-color", g_isDark.load() ? "#050608" : "#ffffff");

  if (g_mpvApi.initialize(g_mpv) < 0) {
    setLastError("mpv_initialize failed");
    return false;
  }

  g_mpvApi.set_wakeup_callback(g_mpv, onMpvWakeup, nullptr);
  g_mpvApi.observe_property(g_mpv, 1, "time-pos", MPV_FORMAT_DOUBLE);
  g_mpvApi.observe_property(g_mpv, 2, "duration", MPV_FORMAT_DOUBLE);
  g_mpvApi.observe_property(g_mpv, 3, "pause", MPV_FORMAT_FLAG);
  g_mpvApi.observe_property(g_mpv, 4, "seeking", MPV_FORMAT_FLAG);
  g_mpvApi.observe_property(g_mpv, 5, "width", MPV_FORMAT_INT64);
  g_mpvApi.observe_property(g_mpv, 6, "height", MPV_FORMAT_INT64);
  g_mpvApi.observe_property(g_mpv, 7, "eof-reached", MPV_FORMAT_FLAG);

  mpv_opengl_init_params glInit{};
  glInit.get_proc_address = getGlProc;
  glInit.get_proc_address_ctx = nullptr;
  mpv_render_param params[] = {
      {MPV_RENDER_PARAM_API_TYPE, const_cast<char*>(MPV_RENDER_API_TYPE_OPENGL)},
      {MPV_RENDER_PARAM_OPENGL_INIT_PARAMS, &glInit},
      {MPV_RENDER_PARAM_INVALID, nullptr},
  };
  if (g_mpvApi.render_context_create(&g_renderCtx, g_mpv, params) < 0 || !g_renderCtx) {
    setLastError("mpv_render_context_create failed");
    return false;
  }
  g_mpvApi.render_context_set_update_callback(g_renderCtx, onMpvRenderUpdate, nullptr);
  return true;
}

static void applyPendingDCompLocked() {
  if (!g_dcompDevice2 || !g_blurContainerVisual || !g_blurSwapChain) {
    return;
  }
  bool dirty = false;

  if (g_rootClipDirty.exchange(false) && g_rootClip) {
    int rw = std::max(1, g_targetW.load());
    int rh = std::max(1, g_targetH.load());
    g_rootClip->SetLeft(0.0f);
    g_rootClip->SetTop(0.0f);
    g_rootClip->SetRight(static_cast<float>(rw));
    g_rootClip->SetBottom(static_cast<float>(rh));
    dirty = true;
  }

  if (g_blurStyleDirty.exchange(false)) {
    g_blurNeedRedraw.store(true);
  }

  if (g_blurDirty.exchange(false)) {
    BlurRectInput snap[MAX_BLUR_SLOTS]{};
    int count = 0;
    {
      std::lock_guard<std::mutex> lock(g_blurStateMutex);
      count = g_pendingBlurCount;
      if (count > MAX_BLUR_SLOTS) count = MAX_BLUR_SLOTS;
      for (int i = 0; i < count; i++) snap[i] = g_pendingBlurRects[i];
    }

    IDCompositionVisual* prevAttached = nullptr;
    bool prevAny = g_anyBlurActive.load();
    bool anyActive = false;

    // Plain clipped visuals sampling g_blurSwapChain (pre-blurred in D3D11 HLSL with CLAMP edges).
    // ZERO IDCompositionGaussianBlurEffect nodes inside DWM -> permanently eliminates probabilistic DWM twitch!
    for (int i = 0; i < MAX_BLUR_SLOTS; i++) {
      BlurSlot& slot = g_blurSlots[i];
      bool active = false;
      float x = 0.0f, y = 0.0f, w = 0.0f, h = 0.0f, r = 0.0f, opacity = 0.0f;
      if (i < count) {
        x = std::floor(snap[i].x + 0.5f);
        y = std::floor(snap[i].y + 0.5f);
        w = std::floor(snap[i].w + 0.5f);
        h = std::floor(snap[i].h + 0.5f);
        r = std::floor(snap[i].r + 0.5f);
        opacity = snap[i].opacity;
        if (w >= 1.0f && h >= 1.0f && opacity > 0.01f) {
          if (r < 0.0f) r = 0.0f;
          float maxR = std::min(w, h) * 0.5f;
          if (r > maxR) r = maxR;
          if (opacity >= 0.985f) opacity = 1.0f;
          active = true;
        }
      }

      if (!active) {
        if (slot.attached && slot.visual) {
          g_blurContainerVisual->RemoveVisual(slot.visual.Get());
          slot.attached = false;
          dirty = true;
        }
        continue;
      }

      anyActive = true;

      if (!slot.visual) {
        if (FAILED(g_dcompDevice2->CreateVisual(&slot.visual)) || !slot.visual) continue;
        if (FAILED(g_dcompDevice2->CreateRectangleClip(&slot.clip)) || !slot.clip) {
          slot.visual.Reset();
          continue;
        }
        if (FAILED(g_dcompDevice2->CreateEffectGroup(&slot.opacityGroup)) || !slot.opacityGroup) {
          slot.clip.Reset();
          slot.visual.Reset();
          continue;
        }
        slot.opacityGroup->SetOpacity(opacity);
        slot.visual->SetContent(g_blurSwapChain.Get());
        slot.visual->SetClip(slot.clip.Get());
        slot.visual->SetEffect(slot.opacityGroup.Get());
        slot.lastOp = opacity;
      }

      if (slot.lastX != x || slot.lastY != y || slot.lastW != w || slot.lastH != h || slot.lastR != r) {
        slot.clip->SetLeft(x);
        slot.clip->SetTop(y);
        slot.clip->SetRight(x + w);
        slot.clip->SetBottom(y + h);
        slot.clip->SetTopLeftRadiusX(r);
        slot.clip->SetTopLeftRadiusY(r);
        slot.clip->SetTopRightRadiusX(r);
        slot.clip->SetTopRightRadiusY(r);
        slot.clip->SetBottomLeftRadiusX(r);
        slot.clip->SetBottomLeftRadiusY(r);
        slot.clip->SetBottomRightRadiusX(r);
        slot.clip->SetBottomRightRadiusY(r);
        slot.lastX = x; slot.lastY = y; slot.lastW = w; slot.lastH = h; slot.lastR = r;
        dirty = true;
      }

      if (std::fabs(slot.lastOp - opacity) > 0.008f) {
        slot.opacityGroup->SetOpacity(opacity);
        slot.lastOp = opacity;
        dirty = true;
      }

      if (!slot.attached) {
        g_blurContainerVisual->AddVisual(slot.visual.Get(), prevAttached != nullptr ? TRUE : FALSE, prevAttached);
        slot.attached = true;
        dirty = true;
      }
      prevAttached = slot.visual.Get();
    }

    g_anyBlurActive.store(anyActive);
    if (anyActive && !prevAny) {
      g_blurNeedRedraw.store(true);
    }
  }

  if (g_anyBlurActive.load() && g_blurNeedRedraw.exchange(false) && g_firstFrame.load()) {
    renderBlurSwapChainLocked();
  }

  if (dirty) g_dcompDevice2->Commit();
}

static void renderThreadProc() {
  bool ok = initGlContextOnThread() && initMpvOnThread();
  g_threadInitOk.store(ok);
  g_threadReady.store(true);
  if (!ok) {
    if (g_renderCtx) { g_mpvApi.render_context_free(g_renderCtx); g_renderCtx = nullptr; }
    if (g_mpv) { g_mpvApi.terminate_destroy(g_mpv); g_mpv = nullptr; }
    releaseInteropTargetOnGlThread();
    if (g_dxDeviceHandle && p_wglDXCloseDeviceNV) { p_wglDXCloseDeviceNV(g_dxDeviceHandle); g_dxDeviceHandle = nullptr; }
    if (g_glRc) { wglMakeCurrent(nullptr, nullptr); wglDeleteContext(g_glRc); g_glRc = nullptr; }
    if (g_glDc && g_glHwnd) { ReleaseDC(g_glHwnd, g_glDc); g_glDc = nullptr; }
    if (g_glHwnd) { DestroyWindow(g_glHwnd); g_glHwnd = nullptr; }
    return;
  }

  ensureInteropTargetOnGlThread(g_targetW.load(), g_targetH.load());
  {
    std::lock_guard<std::mutex> lock(g_renderMutex);
    presentClearFrameLocked();
  }

  while (!g_stopThread.load(std::memory_order_relaxed)) {
    WaitForSingleObject(g_frameEvent, 12);
    if (g_stopThread.load(std::memory_order_relaxed)) break;

    pumpMpvEvents();

    if (g_themeDirty.exchange(false)) {
      applyThemeToMpv();
      if (!g_firstFrame.load()) {
        std::lock_guard<std::mutex> lock(g_renderMutex);
        presentClearFrameLocked();
      }
    }

    bool needResize = g_resizeDirty.exchange(false);
    if (needResize) {
      ensureInteropTargetOnGlThread(g_targetW.load(), g_targetH.load());
    }

    if (!g_videoVisible.load(std::memory_order_relaxed)) {
      if (g_blurDirty.load(std::memory_order_relaxed) ||
          g_blurStyleDirty.load(std::memory_order_relaxed) ||
          g_rootClipDirty.load(std::memory_order_relaxed)) {
        std::lock_guard<std::mutex> lock(g_renderMutex);
        applyPendingDCompLocked();
      }
      continue;
    }

    bool renderedFrame = false;
    uint64_t updateFlags = g_mpvApi.render_context_update(g_renderCtx);
    if ((updateFlags & MPV_RENDER_UPDATE_FRAME) || (needResize && g_firstFrame.load())) {
      int rw = g_targetW.load();
      int rh = g_targetH.load();
      if (ensureInteropTargetOnGlThread(rw, rh) && g_dxTexHandle) {
        if (p_wglDXLockObjectsNV(g_dxDeviceHandle, 1, &g_dxTexHandle)) {
          mpv_opengl_fbo fbo{};
          fbo.fbo = static_cast<int>(g_glFbo);
          fbo.w = g_interopW;
          fbo.h = g_interopH;
          fbo.internal_format = GL_RGBA8;
          int flipY = 0;
          mpv_render_param rParams[] = {
              {MPV_RENDER_PARAM_OPENGL_FBO, &fbo},
              {MPV_RENDER_PARAM_FLIP_Y, &flipY},
              {MPV_RENDER_PARAM_INVALID, nullptr},
          };
          g_mpvApi.render_context_render(g_renderCtx, rParams);
          glFlush();
          p_wglDXUnlockObjectsNV(g_dxDeviceHandle, 1, &g_dxTexHandle);

          std::lock_guard<std::mutex> lock(g_renderMutex);
          if (g_swapChain && g_d3dContext && g_interopTex) {
            ComPtr<ID3D11Texture2D> backBuf;
            if (SUCCEEDED(g_swapChain->GetBuffer(0, IID_PPV_ARGS(&backBuf))) && backBuf) {
              if (!g_rtv) g_d3dDevice->CreateRenderTargetView(backBuf.Get(), nullptr, &g_rtv);
              g_d3dContext->CopyResource(backBuf.Get(), g_interopTex.Get());
              applyRoundedCornerMaskLocked();
              if (g_anyBlurActive.load(std::memory_order_relaxed)) {
                renderBlurSwapChainLocked();
                g_blurNeedRedraw.store(false);
              }
              g_swapChain->Present(0, 0);
              if (g_loadedMeta.load() && g_videoW.load() > 0) {
                g_firstFrame.store(1);
              }
            }
          }
          // Commit pending DComp blur/clip updates in lockstep with Present on this single thread
          applyPendingDCompLocked();
          renderedFrame = true;
        }
      }
    }

    if (!renderedFrame &&
        (g_blurDirty.load(std::memory_order_relaxed) ||
         g_blurStyleDirty.load(std::memory_order_relaxed) ||
         g_blurNeedRedraw.load(std::memory_order_relaxed) ||
         g_rootClipDirty.load(std::memory_order_relaxed))) {
      std::lock_guard<std::mutex> lock(g_renderMutex);
      applyPendingDCompLocked();
    }
  }

  if (g_renderCtx) {
    g_mpvApi.render_context_free(g_renderCtx);
    g_renderCtx = nullptr;
  }
  {
    std::lock_guard<std::mutex> lock(g_mpvMutex);
    if (g_mpv) {
      g_mpvApi.terminate_destroy(g_mpv);
      g_mpv = nullptr;
    }
  }
  releaseInteropTargetOnGlThread();
  if (g_dxDeviceHandle && p_wglDXCloseDeviceNV) {
    p_wglDXCloseDeviceNV(g_dxDeviceHandle);
    g_dxDeviceHandle = nullptr;
  }
  if (g_glRc) {
    wglMakeCurrent(nullptr, nullptr);
    wglDeleteContext(g_glRc);
    g_glRc = nullptr;
  }
  if (g_glDc && g_glHwnd) {
    ReleaseDC(g_glHwnd, g_glDc);
    g_glDc = nullptr;
  }
  if (g_glHwnd) {
    DestroyWindow(g_glHwnd);
    g_glHwnd = nullptr;
  }
}

static void releaseDCompPipeline() {
  for (int i = 0; i < MAX_BLUR_SLOTS; i++) {
    g_blurSlots[i].opacityGroup.Reset();
    g_blurSlots[i].clip.Reset();
    g_blurSlots[i].visual.Reset();
    g_blurSlots[i].attached = false;
    g_blurSlots[i].lastX = g_blurSlots[i].lastY = g_blurSlots[i].lastW =
        g_blurSlots[i].lastH = g_blurSlots[i].lastR = g_blurSlots[i].lastOp = -1.0f;
  }
  releaseBlurPipelineLocked();
  releaseCornerMaskPipeline();
  g_blurContainerVisual.Reset();
  g_videoVisual.Reset();
  g_rootClip.Reset();
  g_rootVisual.Reset();
  g_dcompTarget.Reset();
  g_dcompDevice3.Reset();
  g_dcompDevice2.Reset();
  g_blurSwapRtv.Reset();
  g_blurSwapChain.Reset();
  g_rtv.Reset();
  g_swapChain.Reset();
  g_interopSrv.Reset();
  g_d3dContext.Reset();
  g_d3dDevice.Reset();
  g_swapW = 0;
  g_swapH = 0;
  g_anyBlurActive.store(false);
  g_blurNeedRedraw.store(false);
  g_dcompActive.store(0);
}

static void destroyAll() {
  g_videoVisible.store(false);
  g_stopThread.store(true);
  if (g_frameEvent) SetEvent(g_frameEvent);
  if (g_renderThread.joinable()) {
    g_renderThread.join();
  }
  g_stopThread.store(false);
  g_threadReady.store(false);
  g_threadInitOk.store(false);

  {
    std::lock_guard<std::mutex> lock(g_renderMutex);
    releaseDCompPipeline();
  }
  if (g_videoHwnd && IsWindow(g_videoHwnd)) {
    DestroyWindow(g_videoHwnd);
  }
  g_videoHwnd = nullptr;
  g_parentHwnd = nullptr;
  g_lastX = g_lastY = g_lastW = g_lastH = g_lastR = -1;
}

extern "C" {

__declspec(dllexport) int __cdecl wpp_video_attach(uintptr_t parentHwndVal) {
  HWND parent = reinterpret_cast<HWND>(parentHwndVal);
  if (!parent || !IsWindow(parent)) {
    setLastError("Invalid parent HWND");
    return 0;
  }

  if (g_parentHwnd == parent && g_videoHwnd && IsWindow(g_videoHwnd) && g_mpv && g_threadInitOk.load()) {
    placeVideoInZOrder();
    return 1;
  }

  destroyAll();
  if (!ensureClasses()) return 0;

  if (!g_frameEvent) {
    g_frameEvent = CreateEventW(nullptr, FALSE, FALSE, nullptr);
  }

  RECT prc{};
  GetClientRect(parent, &prc);
  int pw = std::max(1, static_cast<int>(prc.right - prc.left));
  int ph = std::max(1, static_cast<int>(prc.bottom - prc.top));
  g_targetW.store(pw);
  g_targetH.store(ph);

  HWND vh = CreateWindowExW(
      WS_EX_NOACTIVATE | WS_EX_NOREDIRECTIONBITMAP, HOST_CLASS_NAME, L"",
      WS_CHILD | WS_CLIPSIBLINGS | WS_CLIPCHILDREN,
      0, 0, pw, ph, parent, nullptr, GetModuleHandleW(nullptr), nullptr);
  if (!vh) {
    setLastError("CreateWindowExW(host) failed (%lu)", GetLastError());
    return 0;
  }

  g_parentHwnd = parent;
  g_videoHwnd = vh;

  if (!initD3DAndDComp(vh, pw, ph)) {
    destroyAll();
    return 0;
  }

  g_stopThread.store(false);
  g_threadReady.store(false);
  g_threadInitOk.store(false);
  g_renderThread = std::thread(renderThreadProc);

  // Wait up to 4s for GL + libmpv initialization
  DWORD deadline = GetTickCount() + 4000;
  while (!g_threadReady.load() && static_cast<LONG>(GetTickCount() - deadline) < 0) {
    Sleep(5);
  }
  if (!g_threadInitOk.load()) {
    destroyAll();
    return 0;
  }

  placeVideoInZOrder();
  return 1;
}

__declspec(dllexport) int __cdecl wpp_video_is_dcomp_blur_active() {
  return g_dcompActive.load();
}

__declspec(dllexport) void __cdecl wpp_video_set_blur_style(double blurPx, double saturate) {
  float stdDev = static_cast<float>(blurPx * 0.5);
  if (!std::isfinite(stdDev) || stdDev < 0.0f) stdDev = 0.0f;
  if (stdDev > 40.0f) stdDev = 40.0f;
  float sat = static_cast<float>(saturate);
  if (!std::isfinite(sat) || sat < 0.0f) sat = 1.0f;
  if (sat > 2.5f) sat = 2.5f;
  g_blurStdDev.store(stdDev);
  g_blurSaturate.store(sat);
  g_blurStyleDirty.store(true);
  if (g_frameEvent) SetEvent(g_frameEvent);
}

__declspec(dllexport) void __cdecl wpp_video_set_blur_rects(const float* rects6, int count) {
  if (count < 0 || !rects6) count = 0;
  if (count > MAX_BLUR_SLOTS) count = MAX_BLUR_SLOTS;
  {
    std::lock_guard<std::mutex> lock(g_blurStateMutex);
    g_pendingBlurCount = count;
    for (int i = 0; i < count; i++) {
      g_pendingBlurRects[i].x = rects6[i * 6 + 0];
      g_pendingBlurRects[i].y = rects6[i * 6 + 1];
      g_pendingBlurRects[i].w = rects6[i * 6 + 2];
      g_pendingBlurRects[i].h = rects6[i * 6 + 3];
      g_pendingBlurRects[i].r = rects6[i * 6 + 4];
      g_pendingBlurRects[i].opacity = rects6[i * 6 + 5];
    }
    for (int i = count; i < MAX_BLUR_SLOTS; i++) {
      g_pendingBlurRects[i] = BlurRectInput{};
    }
  }
  g_blurDirty.store(true);
  if (g_frameEvent) SetEvent(g_frameEvent);
}

__declspec(dllexport) int __cdecl wpp_video_load(
    const wchar_t* filePath, int autoplay, int loop, double rate, double volume, int muted) {
  std::lock_guard<std::mutex> lock(g_mpvMutex);
  if (!g_mpv || !filePath || !filePath[0]) {
    setLastError("libmpv not attached or empty path");
    return 0;
  }

  std::string utf8 = wideToUtf8(filePath);
  if (utf8.empty()) {
    setLastError("Empty UTF-8 path");
    return 0;
  }

  g_hasError.store(0);
  g_errorCode.store(0);
  g_loadedMeta.store(0);
  g_firstFrame.store(0);
  g_ended.store(0);
  g_seeking.store(0);
  g_curTime.store(0.0);
  g_duration.store(0.0);
  g_videoW.store(0);
  g_videoH.store(0);

  // Use async property updates so switching away from heavy 1080p120/4K60 videos NEVER blocks Electron's main thread
  const char* loopStr = loop ? "inf" : "no";
  g_mpvApi.set_property_async(g_mpv, 0, "loop-file", MPV_FORMAT_STRING, &loopStr);
  double clampedVol = std::max(0.0, std::min(100.0, volume * 100.0));
  g_mpvApi.set_property_async(g_mpv, 0, "volume", MPV_FORMAT_DOUBLE, &clampedVol);
  int muteFlag = muted ? 1 : 0;
  g_mpvApi.set_property_async(g_mpv, 0, "mute", MPV_FORMAT_FLAG, &muteFlag);
  if (rate > 0.0) {
    g_lastAppliedRate.store(rate, std::memory_order_relaxed);
    g_mpvApi.set_property_async(g_mpv, 0, "speed", MPV_FORMAT_DOUBLE, &rate);
  }
  int pauseFlag = autoplay ? 0 : 1;
  g_mpvApi.set_property_async(g_mpv, 0, "pause", MPV_FORMAT_FLAG, &pauseFlag);
  g_paused.store(pauseFlag);

  const char* cmd[] = {"loadfile", utf8.c_str(), "replace", nullptr};
  int rc = g_mpvApi.command_async(g_mpv, 0, cmd);
  if (rc < 0) {
    setLastError("mpv loadfile failed (%d)", rc);
    return 0;
  }

  g_videoVisible.store(true);
  if (g_frameEvent) SetEvent(g_frameEvent);
  if (g_videoHwnd && IsWindow(g_videoHwnd) && !IsWindowVisible(g_videoHwnd)) {
    ShowWindow(g_videoHwnd, SW_SHOWNOACTIVATE);
    placeVideoInZOrder();
  }
  return 1;
}

__declspec(dllexport) void __cdecl wpp_video_set_theme(int isDark) {
  int next = isDark ? 1 : 0;
  g_isDark.store(next);
  g_themeDirty.store(true);
  if (g_frameEvent) SetEvent(g_frameEvent);
}

__declspec(dllexport) void __cdecl wpp_video_set_bounds(int x, int y, int w, int h, int radiusPx) {
  if (!g_videoHwnd || !IsWindow(g_videoHwnd)) return;
  if (w < 1) w = 1;
  if (h < 1) h = 1;
  if (radiusPx < 0) radiusPx = 0;

  bool sizeChanged = (w != g_lastW || h != g_lastH);
  bool posChanged = (x != g_lastX || y != g_lastY);
  if (posChanged || sizeChanged) {
    g_lastX = x; g_lastY = y; g_lastW = w; g_lastH = h;
    SetWindowPos(g_videoHwnd, nullptr, x, y, w, h,
                 SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOSENDCHANGING);
  }
  if (radiusPx != g_lastR || sizeChanged) {
    g_lastR = radiusPx;
    g_cornerRadiusPx.store(static_cast<float>(radiusPx));
    g_rootClipDirty.store(true);
    if (g_frameEvent) SetEvent(g_frameEvent);
  }
  if (sizeChanged) {
    g_targetW.store(w);
    g_targetH.store(h);
    g_resizeDirty.store(true);
    if (g_frameEvent) SetEvent(g_frameEvent);
  }

  g_videoVisible.store(true);
  if (!IsWindowVisible(g_videoHwnd) && !g_modalHidden.load()) {
    ShowWindow(g_videoHwnd, SW_SHOWNOACTIVATE);
  }
  if (!g_modalHidden.load()) {
    placeVideoInZOrder();
  }
}

// Temporarily hide/restore child HWND without stopping libmpv or losing position,
// so opening a modal lets Chromium blur the snapshot + titlebar + outer border as ONE seamless window.
__declspec(dllexport) void __cdecl wpp_video_set_hidden_for_modal(int hidden) {
  bool hide = (hidden != 0);
  g_modalHidden.store(hide);
  if (!g_videoHwnd || !IsWindow(g_videoHwnd)) return;
  if (hide) {
    ShowWindow(g_videoHwnd, SW_HIDE);
  } else if (g_videoVisible.load()) {
    ShowWindow(g_videoHwnd, SW_SHOWNOACTIVATE);
    placeVideoInZOrder();
  }
}

// Grab the current rendered frame downscaled to <= maxWidth as tightly-packed top-down opaque BGRA.
__declspec(dllexport) int __cdecl wpp_video_grab_frame_bgra(
    int maxWidth, int* outW, int* outH, unsigned char* outBuf, int outBufCap) {
  if (!outBuf || outBufCap <= 0 || !outW || !outH) return 0;
  *outW = 0;
  *outH = 0;

  std::lock_guard<std::mutex> lock(g_renderMutex);
  if (!g_d3dDevice || !g_d3dContext || !g_interopTex || !g_interopSrv || g_swapW <= 0 || g_swapH <= 0) {
    return 0;
  }
  if (!initBlurPipelineLocked()) return 0;

  int dw = g_swapW;
  int dh = g_swapH;
  if (maxWidth > 0 && dw > maxWidth) {
    dh = std::max(1, static_cast<int>(std::lround(static_cast<double>(dh) * maxWidth / dw)));
    dw = maxWidth;
  }
  int need = dw * dh * 4;
  if (need > outBufCap) return 0;

  D3D11_TEXTURE2D_DESC rtDesc{};
  rtDesc.Width = static_cast<UINT>(dw);
  rtDesc.Height = static_cast<UINT>(dh);
  rtDesc.MipLevels = 1;
  rtDesc.ArraySize = 1;
  rtDesc.Format = DXGI_FORMAT_B8G8R8A8_UNORM;
  rtDesc.SampleDesc.Count = 1;
  rtDesc.Usage = D3D11_USAGE_DEFAULT;
  rtDesc.BindFlags = D3D11_BIND_RENDER_TARGET;

  ComPtr<ID3D11Texture2D> rtTex;
  ComPtr<ID3D11RenderTargetView> rtView;
  if (FAILED(g_d3dDevice->CreateTexture2D(&rtDesc, nullptr, &rtTex)) ||
      FAILED(g_d3dDevice->CreateRenderTargetView(rtTex.Get(), nullptr, &rtView))) {
    return 0;
  }

  ID3D11ShaderResourceView* nullSrv = nullptr;
  ID3D11RenderTargetView* nullRtv = nullptr;
  D3D11_VIEWPORT vp{0.0f, 0.0f, static_cast<float>(dw), static_cast<float>(dh), 0.0f, 1.0f};
  float bf[4]{0, 0, 0, 0};
  g_d3dContext->OMSetBlendState(nullptr, bf, 0xFFFFFFFF);
  g_d3dContext->RSSetState(g_blurRaster.Get());
  g_d3dContext->IASetInputLayout(nullptr);
  g_d3dContext->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
  g_d3dContext->VSSetShader(g_blurVS.Get(), nullptr, 0);
  g_d3dContext->PSSetSamplers(0, 1, g_blurSampler.GetAddressOf());
  g_d3dContext->PSSetShader(g_blitPS.Get(), nullptr, 0);
  g_d3dContext->OMSetRenderTargets(1, rtView.GetAddressOf(), nullptr);
  g_d3dContext->RSSetViewports(1, &vp);
  g_d3dContext->PSSetShaderResources(0, 1, g_interopSrv.GetAddressOf());
  g_d3dContext->Draw(3, 0);
  g_d3dContext->PSSetShaderResources(0, 1, &nullSrv);
  g_d3dContext->OMSetRenderTargets(1, &nullRtv, nullptr);

  D3D11_TEXTURE2D_DESC stDesc = rtDesc;
  stDesc.Usage = D3D11_USAGE_STAGING;
  stDesc.BindFlags = 0;
  stDesc.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
  ComPtr<ID3D11Texture2D> staging;
  if (FAILED(g_d3dDevice->CreateTexture2D(&stDesc, nullptr, &staging))) return 0;

  g_d3dContext->CopyResource(staging.Get(), rtTex.Get());
  D3D11_MAPPED_SUBRESOURCE mapped{};
  if (FAILED(g_d3dContext->Map(staging.Get(), 0, D3D11_MAP_READ, 0, &mapped))) return 0;

  const uint8_t* srcBase = static_cast<const uint8_t*>(mapped.pData);
  const size_t rowBytes = static_cast<size_t>(dw) * 4;
  for (int y = 0; y < dh; y++) {
    const uint8_t* sRow = srcBase + static_cast<size_t>(y) * mapped.RowPitch;
    uint8_t* dRow = outBuf + static_cast<size_t>(y) * rowBytes;
    memcpy(dRow, sRow, rowBytes);
    for (int x = 0; x < dw; x++) dRow[x * 4 + 3] = 255;
  }
  g_d3dContext->Unmap(staging.Get(), 0);

  *outW = dw;
  *outH = dh;
  return need;
}

__declspec(dllexport) void __cdecl wpp_video_hide() {
  g_modalHidden.store(false);
  g_videoVisible.store(false);
  g_firstFrame.store(0);
  g_loadedMeta.store(0);
  g_videoW.store(0);
  g_videoH.store(0);
  g_curTime.store(0.0);
  g_duration.store(0.0);
  g_seeking.store(0);
  {
    std::lock_guard<std::mutex> lock(g_blurStateMutex);
    g_pendingBlurCount = 0;
    for (int i = 0; i < MAX_BLUR_SLOTS; i++) g_pendingBlurRects[i] = BlurRectInput{};
  }
  g_blurDirty.store(false);
  {
    std::lock_guard<std::mutex> lock(g_mpvMutex);
    if (g_mpv) {
      int p = 1;
      g_mpvApi.set_property_async(g_mpv, 0, "pause", MPV_FORMAT_FLAG, &p);
      const char* stopCmd[] = {"stop", nullptr};
      g_mpvApi.command_async(g_mpv, 0, stopCmd);
    }
  }
  {
    std::lock_guard<std::mutex> lock(g_renderMutex);
    presentClearFrameLocked();
    if (g_blurContainerVisual && g_dcompDevice2) {
      bool dirty = false;
      for (int i = 0; i < MAX_BLUR_SLOTS; i++) {
        if (g_blurSlots[i].attached && g_blurSlots[i].visual) {
          g_blurContainerVisual->RemoveVisual(g_blurSlots[i].visual.Get());
          g_blurSlots[i].attached = false;
          dirty = true;
        }
      }
      if (dirty) g_dcompDevice2->Commit();
    }
  }
  g_paused.store(1);
  if (g_videoHwnd && IsWindow(g_videoHwnd)) {
    ShowWindow(g_videoHwnd, SW_HIDE);
  }
}

__declspec(dllexport) void __cdecl wpp_video_play() {
  if (!g_mpv) return;
  int p = 0;
  g_paused.store(0);
  g_ended.store(0);
  g_mpvApi.set_property_async(g_mpv, 0, "pause", MPV_FORMAT_FLAG, &p);
}

__declspec(dllexport) void __cdecl wpp_video_pause() {
  if (!g_mpv) return;
  int p = 1;
  g_paused.store(1);
  g_mpvApi.set_property_async(g_mpv, 0, "pause", MPV_FORMAT_FLAG, &p);
}

__declspec(dllexport) void __cdecl wpp_video_seek(double timeSec) {
  if (!g_mpv) return;
  if (!std::isfinite(timeSec) || timeSec < 0.0) timeSec = 0.0;
  double dur = g_duration.load();
  if (dur > 0.0 && timeSec > dur) timeSec = dur;
  g_seeking.store(1);
  g_seekIssuedMs.store(GetTickCount64());
  g_curTime.store(timeSec);
  char buf[64]{};
  snprintf(buf, sizeof(buf), "%.3f", timeSec);
  // Use exact seek so single-click +3s / -3s jumps precisely instead of snapping to 2s GOP keyframes
  const char* cmd[] = {"seek", buf, "absolute+exact", nullptr};
  g_mpvApi.command_async(g_mpv, 0, cmd);
}

__declspec(dllexport) void __cdecl wpp_video_set_rate(double rate) {
  if (!g_mpv || !std::isfinite(rate) || rate <= 0.0) return;
  double prev = g_lastAppliedRate.load(std::memory_order_relaxed);
  if (std::fabs(rate - prev) < 0.001) return;
  g_lastAppliedRate.store(rate, std::memory_order_relaxed);
  g_mpvApi.set_property_async(g_mpv, 0, "speed", MPV_FORMAT_DOUBLE, &rate);
}

__declspec(dllexport) void __cdecl wpp_video_set_volume(double volume, int muted) {
  if (!g_mpv) return;
  double clampedVol = std::max(0.0, std::min(100.0, volume * 100.0));
  int muteFlag = muted ? 1 : 0;
  g_mpvApi.set_property_async(g_mpv, 0, "volume", MPV_FORMAT_DOUBLE, &clampedVol);
  g_mpvApi.set_property_async(g_mpv, 0, "mute", MPV_FORMAT_FLAG, &muteFlag);
}

__declspec(dllexport) void __cdecl wpp_video_set_loop(int loop) {
  if (!g_mpv) return;
  g_mpvApi.set_property_string(g_mpv, "loop-file", loop ? "inf" : "no");
}

__declspec(dllexport) void __cdecl wpp_video_get_state(
    double* outCurrentTime,
    double* outDuration,
    int* outFlags,
    int* outWidth,
    int* outHeight,
    int* outErrorCode) {
  int flags = (g_paused.load() ? 1 : 0) |
              (g_ended.load() ? 2 : 0) |
              (g_seeking.load() ? 4 : 0) |
              (g_loadedMeta.load() ? 8 : 0) |
              (g_firstFrame.load() ? 16 : 0) |
              (g_hasError.load() ? 32 : 0);
  if (outCurrentTime) *outCurrentTime = g_curTime.load();
  if (outDuration) *outDuration = g_duration.load();
  if (outFlags) *outFlags = flags;
  if (outWidth) *outWidth = g_videoW.load();
  if (outHeight) *outHeight = g_videoH.load();
  if (outErrorCode) *outErrorCode = g_errorCode.load();
}

__declspec(dllexport) const char* __cdecl wpp_video_get_last_error() {
  return g_lastError.c_str();
}

__declspec(dllexport) void __cdecl wpp_video_destroy() {
  destroyAll();
}

}  // extern "C"
