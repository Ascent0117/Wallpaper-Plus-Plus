use std::mem::size_of;
use std::ptr::null_mut;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::Graphics::Dwm::DwmFlush;
use windows_sys::Win32::UI::Shell::{
    SHAppBarMessage, SHGetSetSettings, ABM_GETSTATE, ABM_SETSTATE, ABS_AUTOHIDE, APPBARDATA,
    SHELLSTATEA, SSF_HIDEICONS,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    FindWindowExW, FindWindowW, GetWindowLongPtrW, IsWindowVisible, SendMessageW,
    SetLayeredWindowAttributes, SetWindowLongPtrW, GWL_EXSTYLE, LWA_ALPHA, WM_COMMAND,
    WS_EX_LAYERED,
};

const TOGGLE_DESKTOP_ICONS_CMD: usize = 0x7402;
const FADE_DURATION_MS: u64 = 220;
const FRAME_INTERVAL_MS: u64 = 12;

static DESKTOP_LOCK: Mutex<()> = Mutex::new(());
static TASKBAR_LOCK: Mutex<()> = Mutex::new(());
static IS_TRANSITIONING: AtomicBool = AtomicBool::new(false);

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

pub fn find_desktop_windows() -> Option<(HWND, HWND)> {
    unsafe {
        let progman_cls = wide("Progman");
        let defview_cls = wide("SHELLDLL_DefView");
        let listview_cls = wide("SysListView32");
        let workerw_cls = wide("WorkerW");

        let progman = FindWindowW(progman_cls.as_ptr(), null_mut());
        if !progman.is_null() {
            let defview = FindWindowExW(progman, null_mut(), defview_cls.as_ptr(), null_mut());
            if !defview.is_null() {
                let listview =
                    FindWindowExW(defview, null_mut(), listview_cls.as_ptr(), null_mut());
                if !listview.is_null() {
                    return Some((defview, listview));
                }
            }
        }

        let mut workerw: HWND = null_mut();
        loop {
            workerw = FindWindowExW(null_mut(), workerw, workerw_cls.as_ptr(), null_mut());
            if workerw.is_null() {
                break;
            }
            let defview = FindWindowExW(workerw, null_mut(), defview_cls.as_ptr(), null_mut());
            if !defview.is_null() {
                let listview =
                    FindWindowExW(defview, null_mut(), listview_cls.as_ptr(), null_mut());
                if !listview.is_null() {
                    return Some((defview, listview));
                }
            }
        }
        None
    }
}

pub fn find_all_taskbars() -> Vec<HWND> {
    let mut list = Vec::new();
    unsafe {
        let primary_cls = wide("Shell_TrayWnd");
        let primary = FindWindowW(primary_cls.as_ptr(), null_mut());
        if !primary.is_null() {
            list.push(primary);
        }
        let sec_cls = wide("Shell_SecondaryTrayWnd");
        let mut sec: HWND = null_mut();
        loop {
            sec = FindWindowExW(null_mut(), sec, sec_cls.as_ptr(), null_mut());
            if sec.is_null() {
                break;
            }
            list.push(sec);
        }
    }
    list
}

pub fn is_desktop_icons_hidden() -> bool {
    unsafe {
        let mut state: SHELLSTATEA = std::mem::zeroed();
        SHGetSetSettings(&mut state, SSF_HIDEICONS, 0);
        if let Some((_, listview)) = find_desktop_windows() {
            return IsWindowVisible(listview) == 0;
        }
        (state._bitfield1 & (1 << 11)) != 0
    }
}

pub fn is_taskbar_hidden() -> bool {
    unsafe {
        let mut abd: APPBARDATA = std::mem::zeroed();
        abd.cbSize = size_of::<APPBARDATA>() as u32;
        let state = SHAppBarMessage(ABM_GETSTATE, &mut abd);
        (state & (ABS_AUTOHIDE as usize)) != 0
    }
}

fn ensure_layered_with_alpha(hwnd: HWND, initial_alpha: u8) -> bool {
    unsafe {
        let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
        let had_layered = (ex & (WS_EX_LAYERED as isize)) != 0;
        if !had_layered {
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | (WS_EX_LAYERED as isize));
        }
        SetLayeredWindowAttributes(hwnd, 0, initial_alpha, LWA_ALPHA);
        had_layered
    }
}

fn clear_layered(hwnd: HWND, had_layered: bool, set_opaque_first: bool) {
    unsafe {
        if set_opaque_first {
            SetLayeredWindowAttributes(hwnd, 0, 255, LWA_ALPHA);
        }
        if !had_layered {
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex & !(WS_EX_LAYERED as isize));
        }
    }
}

fn ease_out_cubic(t: f32) -> f32 {
    let inv = 1.0 - t;
    1.0 - inv * inv * inv
}

fn fade_windows(hwnds: &[HWND], from_alpha: u8, to_alpha: u8, duration_ms: u64) {
    if hwnds.is_empty() {
        return;
    }
    let start = Instant::now();
    let total = Duration::from_millis(duration_ms);
    loop {
        let elapsed = start.elapsed();
        let raw_t = (elapsed.as_secs_f32() / total.as_secs_f32()).min(1.0);
        let eased = ease_out_cubic(raw_t);
        let alpha = (from_alpha as f32 + (to_alpha as f32 - from_alpha as f32) * eased)
            .round()
            .clamp(0.0, 255.0) as u8;
        unsafe {
            for &hwnd in hwnds {
                SetLayeredWindowAttributes(hwnd, 0, alpha, LWA_ALPHA);
            }
        }
        if raw_t >= 1.0 {
            break;
        }
        thread::sleep(Duration::from_millis(FRAME_INTERVAL_MS));
    }
}

/// Set desktop icons hidden (`true`) or visible (`false`) via native Windows Shell command
/// with flicker-free alpha fade in/out.
pub fn set_desktop_icons_hidden(hide: bool) -> bool {
    let _guard = match DESKTOP_LOCK.lock() {
        Ok(g) => g,
        Err(e) => e.into_inner(),
    };

    let currently_hidden = is_desktop_icons_hidden();
    if currently_hidden == hide {
        return hide;
    }

    let Some((defview, listview)) = find_desktop_windows() else {
        return currently_hidden;
    };

    unsafe {
        if hide {
            // 1. Add WS_EX_LAYERED at 255 in a single uninterrupted sequence
            let had_layered = ensure_layered_with_alpha(listview, 255);
            // 2. Smoothly fade icons out to alpha = 0
            fade_windows(&[listview], 255, 0, FADE_DURATION_MS);
            let _ = DwmFlush();
            // 3. Invoke native Windows Shell "Show desktop icons" toggle while alpha = 0
            SendMessageW(defview, WM_COMMAND, TOGGLE_DESKTOP_ICONS_CMD, 0);
            // 4. Wait until Explorer actually hides SysListView32 and DWM commits the frame
            for _ in 0..30 {
                if IsWindowVisible(listview) == 0 {
                    break;
                }
                thread::sleep(Duration::from_millis(5));
            }
            let _ = DwmFlush();
            // 5. Remove temporary WS_EX_LAYERED WITHOUT setting alpha back to 255 (prevents flash!)
            clear_layered(listview, had_layered, false);
        } else {
            // 1. Pre-set alpha = 0 BEFORE Explorer makes SysListView32 visible
            let had_layered = ensure_layered_with_alpha(listview, 0);
            // 2. Invoke native Windows Shell toggle while alpha = 0
            SendMessageW(defview, WM_COMMAND, TOGGLE_DESKTOP_ICONS_CMD, 0);
            for _ in 0..30 {
                if IsWindowVisible(listview) != 0 {
                    break;
                }
                thread::sleep(Duration::from_millis(5));
            }
            let _ = DwmFlush();
            // 3. Smoothly fade icons in from 0 to 255
            fade_windows(&[listview], 0, 255, FADE_DURATION_MS);
            let _ = DwmFlush();
            // 4. Restore normal window style at full opacity
            clear_layered(listview, had_layered, true);
        }
    }

    is_desktop_icons_hidden()
}

/// Set taskbar auto-hide (`true`) or always-visible (`false`) via `SHAppBarMessage`
/// (`ABS_AUTOHIDE`) across all monitors, with flicker-free fade in/out.
pub fn set_taskbar_hidden(hide: bool) -> bool {
    let _guard = match TASKBAR_LOCK.lock() {
        Ok(g) => g,
        Err(e) => e.into_inner(),
    };

    let currently_hidden = is_taskbar_hidden();
    if currently_hidden == hide {
        return hide;
    }

    let taskbars = find_all_taskbars();

    unsafe {
        let mut abd: APPBARDATA = std::mem::zeroed();
        abd.cbSize = size_of::<APPBARDATA>() as u32;
        if let Some(&primary) = taskbars.first() {
            abd.hWnd = primary;
        }

        if hide {
            let had_flags: Vec<bool> = taskbars
                .iter()
                .map(|&h| ensure_layered_with_alpha(h, 255))
                .collect();
            fade_windows(&taskbars, 255, 0, FADE_DURATION_MS);
            let _ = DwmFlush();
            abd.lParam = ABS_AUTOHIDE as isize;
            SHAppBarMessage(ABM_SETSTATE, &mut abd);
            thread::sleep(Duration::from_millis(180));
            let _ = DwmFlush();
            for (&h, &had) in taskbars.iter().zip(had_flags.iter()) {
                clear_layered(h, had, true);
            }
        } else {
            let had_flags: Vec<bool> = taskbars
                .iter()
                .map(|&h| ensure_layered_with_alpha(h, 0))
                .collect();
            abd.lParam = 0;
            SHAppBarMessage(ABM_SETSTATE, &mut abd);
            let _ = DwmFlush();
            fade_windows(&taskbars, 0, 255, FADE_DURATION_MS);
            let _ = DwmFlush();
            for (&h, &had) in taskbars.iter().zip(had_flags.iter()) {
                clear_layered(h, had, true);
            }
        }
    }

    is_taskbar_hidden()
}

pub fn toggle_linked(link_desktop: bool, link_taskbar: bool) -> (bool, bool) {
    if !link_desktop && !link_taskbar {
        return (is_desktop_icons_hidden(), is_taskbar_hidden());
    }
    if IS_TRANSITIONING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return (is_desktop_icons_hidden(), is_taskbar_hidden());
    }

    let d_hidden = is_desktop_icons_hidden();
    let t_hidden = is_taskbar_hidden();
    let target_hide = (link_desktop && !d_hidden) || (link_taskbar && !t_hidden);

    let d_handle = if link_desktop {
        Some(thread::spawn(move || set_desktop_icons_hidden(target_hide)))
    } else {
        None
    };

    let t_handle = if link_taskbar {
        Some(thread::spawn(move || set_taskbar_hidden(target_hide)))
    } else {
        None
    };

    let new_d = d_handle.and_then(|h| h.join().ok()).unwrap_or(d_hidden);
    let new_t = t_handle.and_then(|h| h.join().ok()).unwrap_or(t_hidden);

    IS_TRANSITIONING.store(false, Ordering::SeqCst);
    (new_d, new_t)
}
