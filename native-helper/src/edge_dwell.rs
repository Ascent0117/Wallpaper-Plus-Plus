use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
use windows_sys::Win32::Graphics::Dwm::DwmExtendFrameIntoClientArea;
use windows_sys::Win32::UI::Controls::MARGINS;
use windows_sys::Win32::UI::Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, IsIconic, KillTimer, LoadCursorW, SetCursor, SetTimer, HTBOTTOM, HTBOTTOMLEFT,
    HTBOTTOMRIGHT, HTCLIENT, HTLEFT, HTRIGHT, HTTOP, HTTOPLEFT, HTTOPRIGHT, IDC_SIZENESW,
    IDC_SIZENS, IDC_SIZENWSE, IDC_SIZEWE, SWP_FRAMECHANGED, SWP_NOSIZE, WINDOWPOS,
    WM_DWMCOMPOSITIONCHANGED, WM_ENTERSIZEMOVE, WM_EXITSIZEMOVE, WM_NCDESTROY, WM_NCHITTEST,
    WM_NCMOUSELEAVE, WM_TIMER, WM_WINDOWPOSCHANGED,
};

const WM_MOUSELEAVE: u32 = 0x02A3;

#[link(name = "kernel32")]
extern "system" {
    fn GetTickCount64() -> u64;
}

const SUBCLASS_ID: usize = 0x5750_5045; // "WPPE"
const DWELL_TIMER_ID: usize = 0x5750_5054; // "WPPT"

static EDGE_START_MS: AtomicU64 = AtomicU64::new(0);
static EDGE_READY: AtomicBool = AtomicBool::new(false);
static IN_SIZEMOVE: AtomicBool = AtomicBool::new(false);
static KEEP_GLASS_FRAME: AtomicBool = AtomicBool::new(false);

#[inline]
unsafe fn extend_glass_if_needed(hwnd: HWND) {
    if KEEP_GLASS_FRAME.load(Ordering::Relaxed) && IsIconic(hwnd) == 0 {
        let margins = MARGINS {
            cxLeftWidth: -1,
            cxRightWidth: -1,
            cyTopHeight: -1,
            cyBottomHeight: -1,
        };
        DwmExtendFrameIntoClientArea(hwnd, &margins);
    }
}

#[inline]
fn is_resize_ht(ht: LRESULT) -> bool {
    matches!(
        ht as u32,
        HTLEFT
            | HTRIGHT
            | HTTOP
            | HTTOPLEFT
            | HTTOPRIGHT
            | HTBOTTOM
            | HTBOTTOMLEFT
            | HTBOTTOMRIGHT
    )
}

#[inline]
fn cursor_for_ht(ht: LRESULT) -> *const u16 {
    match ht as u32 {
        HTLEFT | HTRIGHT => IDC_SIZEWE,
        HTTOP | HTBOTTOM => IDC_SIZENS,
        HTTOPLEFT | HTBOTTOMRIGHT => IDC_SIZENWSE,
        HTTOPRIGHT | HTBOTTOMLEFT => IDC_SIZENESW,
        _ => std::ptr::null(),
    }
}

#[inline]
fn make_lparam_point(x: i32, y: i32) -> LPARAM {
    ((y as u16 as usize) << 16 | (x as u16 as usize)) as LPARAM
}

unsafe fn reset_dwell(hwnd: HWND) {
    if EDGE_START_MS.swap(0, Ordering::Relaxed) != 0 || EDGE_READY.swap(false, Ordering::Relaxed) {
        KillTimer(hwnd, DWELL_TIMER_ID);
    }
}

unsafe extern "system" fn edge_dwell_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _uid_subclass: usize,
    ref_data: usize,
) -> LRESULT {
    let dwell_ms = if ref_data == 0 { 240 } else { ref_data as u64 };

    match msg {
        WM_ENTERSIZEMOVE => {
            IN_SIZEMOVE.store(true, Ordering::Relaxed);
            KillTimer(hwnd, DWELL_TIMER_ID);
            DefSubclassProc(hwnd, msg, wparam, lparam)
        }
        WM_EXITSIZEMOVE => {
            IN_SIZEMOVE.store(false, Ordering::Relaxed);
            reset_dwell(hwnd);
            let res = DefSubclassProc(hwnd, msg, wparam, lparam);
            extend_glass_if_needed(hwnd);
            res
        }
        WM_WINDOWPOSCHANGED => {
            let res = DefSubclassProc(hwnd, msg, wparam, lparam);
            if KEEP_GLASS_FRAME.load(Ordering::Relaxed)
                && !IN_SIZEMOVE.load(Ordering::Relaxed)
                && lparam != 0
            {
                let wp = &*(lparam as *const WINDOWPOS);
                if (wp.flags & SWP_NOSIZE) == 0 || (wp.flags & SWP_FRAMECHANGED) != 0 {
                    extend_glass_if_needed(hwnd);
                }
            }
            res
        }
        WM_DWMCOMPOSITIONCHANGED => {
            let res = DefSubclassProc(hwnd, msg, wparam, lparam);
            extend_glass_if_needed(hwnd);
            res
        }
        WM_MOUSELEAVE | WM_NCMOUSELEAVE => {
            if !IN_SIZEMOVE.load(Ordering::Relaxed) {
                reset_dwell(hwnd);
            }
            DefSubclassProc(hwnd, msg, wparam, lparam)
        }
        WM_TIMER if wparam == DWELL_TIMER_ID => {
            KillTimer(hwnd, DWELL_TIMER_ID);
            if !IN_SIZEMOVE.load(Ordering::Relaxed) && EDGE_START_MS.load(Ordering::Relaxed) != 0 {
                let mut pt = POINT { x: 0, y: 0 };
                if GetCursorPos(&mut pt) != 0 {
                    let ht = DefSubclassProc(
                        hwnd,
                        WM_NCHITTEST,
                        0,
                        make_lparam_point(pt.x, pt.y),
                    );
                    if is_resize_ht(ht) {
                        EDGE_READY.store(true, Ordering::Relaxed);
                        let cur_id = cursor_for_ht(ht);
                        if !cur_id.is_null() {
                            let hcur = LoadCursorW(std::ptr::null_mut(), cur_id);
                            if !hcur.is_null() {
                                SetCursor(hcur);
                            }
                        }
                    } else {
                        EDGE_START_MS.store(0, Ordering::Relaxed);
                        EDGE_READY.store(false, Ordering::Relaxed);
                    }
                }
            }
            0
        }
        WM_NCHITTEST => {
            let ht = DefSubclassProc(hwnd, msg, wparam, lparam);
            if IN_SIZEMOVE.load(Ordering::Relaxed) {
                return ht;
            }
            if !is_resize_ht(ht) {
                reset_dwell(hwnd);
                return ht;
            }
            if EDGE_READY.load(Ordering::Relaxed) {
                return ht;
            }
            let now = GetTickCount64();
            let start = EDGE_START_MS.load(Ordering::Relaxed);
            if start == 0 {
                EDGE_START_MS.store(now, Ordering::Relaxed);
                SetTimer(hwnd, DWELL_TIMER_ID, dwell_ms as u32, None);
                return HTCLIENT as LRESULT;
            }
            if now.saturating_sub(start) >= dwell_ms {
                EDGE_READY.store(true, Ordering::Relaxed);
                KillTimer(hwnd, DWELL_TIMER_ID);
                return ht;
            }
            HTCLIENT as LRESULT
        }
        WM_NCDESTROY => {
            KillTimer(hwnd, DWELL_TIMER_ID);
            EDGE_START_MS.store(0, Ordering::Relaxed);
            EDGE_READY.store(false, Ordering::Relaxed);
            IN_SIZEMOVE.store(false, Ordering::Relaxed);
            KEEP_GLASS_FRAME.store(false, Ordering::Relaxed);
            RemoveWindowSubclass(hwnd, Some(edge_dwell_proc), SUBCLASS_ID);
            DefSubclassProc(hwnd, msg, wparam, lparam)
        }
        _ => DefSubclassProc(hwnd, msg, wparam, lparam),
    }
}

#[no_mangle]
pub extern "C" fn set_keep_glass_frame(enabled: i32) {
    KEEP_GLASS_FRAME.store(enabled != 0, Ordering::Relaxed);
}

#[no_mangle]
pub extern "C" fn install_edge_dwell(hwnd_raw: usize, dwell_ms: u32) -> i32 {
    if hwnd_raw == 0 {
        return 0;
    }
    unsafe {
        let hwnd = hwnd_raw as HWND;
        EDGE_START_MS.store(0, Ordering::Relaxed);
        EDGE_READY.store(false, Ordering::Relaxed);
        IN_SIZEMOVE.store(false, Ordering::Relaxed);
        SetWindowSubclass(hwnd, Some(edge_dwell_proc), SUBCLASS_ID, dwell_ms as usize)
    }
}

#[no_mangle]
pub extern "C" fn remove_edge_dwell(hwnd_raw: usize) -> i32 {
    if hwnd_raw == 0 {
        return 0;
    }
    unsafe {
        let hwnd = hwnd_raw as HWND;
        reset_dwell(hwnd);
        IN_SIZEMOVE.store(false, Ordering::Relaxed);
        RemoveWindowSubclass(hwnd, Some(edge_dwell_proc), SUBCLASS_ID)
    }
}
