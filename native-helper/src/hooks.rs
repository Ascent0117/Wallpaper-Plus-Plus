use std::ptr::null_mut;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use windows_sys::Win32::Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Controls::LVM_GETSELECTEDCOUNT;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    GetDoubleClickTime, VK_LCONTROL, VK_RCONTROL,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetClassNameW, GetMessageW, GetParent, GetSystemMetrics,
    SendMessageW, SetWindowsHookExW, TranslateMessage, WindowFromPoint, KBDLLHOOKSTRUCT, MSG,
    MSLLHOOKSTRUCT, SM_CXDOUBLECLK, SM_CYDOUBLECLK, WH_KEYBOARD_LL, WH_MOUSE_LL, WM_KEYDOWN,
    WM_KEYUP, WM_LBUTTONUP, WM_SYSKEYDOWN, WM_SYSKEYUP,
};

type TriggerCallback = Arc<dyn Fn(&'static str) + Send + Sync + 'static>;

static DESKTOP_DBLCLICK_ENABLED: AtomicBool = AtomicBool::new(true);
static CTRL_DBLTAP_ENABLED: AtomicBool = AtomicBool::new(true);
static ON_TRIGGER: OnceLock<TriggerCallback> = OnceLock::new();

#[derive(Default)]
struct MouseState {
    last_click_time: Option<Instant>,
    last_click_pt: Option<(i32, i32)>,
}

#[derive(Default)]
struct KeyboardState {
    ctrl_down: bool,
    ctrl_down_time: Option<Instant>,
    other_key_during_ctrl: bool,
    last_clean_tap: Option<Instant>,
}

static MOUSE_STATE: OnceLock<Mutex<MouseState>> = OnceLock::new();
static KEYBOARD_STATE: OnceLock<Mutex<KeyboardState>> = OnceLock::new();

pub fn set_triggers(desktop_dblclick: bool, ctrl_dbltap: bool) {
    DESKTOP_DBLCLICK_ENABLED.store(desktop_dblclick, Ordering::Relaxed);
    CTRL_DBLTAP_ENABLED.store(ctrl_dbltap, Ordering::Relaxed);
}

fn fire_trigger(source: &'static str) {
    if let Some(cb) = ON_TRIGGER.get() {
        let cb = Arc::clone(cb);
        thread::spawn(move || {
            cb(source);
        });
    }
}

fn get_class_name(hwnd: HWND) -> String {
    if hwnd.is_null() {
        return String::new();
    }
    let mut buf = [0u16; 128];
    let len = unsafe { GetClassNameW(hwnd, buf.as_mut_ptr(), buf.len() as i32) };
    if len > 0 {
        String::from_utf16_lossy(&buf[..len as usize])
    } else {
        String::new()
    }
}

/// Returns true ONLY when the clicked point is on empty desktop space (not on any desktop icon
/// and not on any application window).
fn is_empty_desktop_point(pt: POINT) -> bool {
    unsafe {
        let hwnd = WindowFromPoint(pt);
        if hwnd.is_null() {
            return false;
        }
        let cls = get_class_name(hwnd);
        if cls == "SysListView32" {
            let parent = GetParent(hwnd);
            if get_class_name(parent) != "SHELLDLL_DefView" {
                return false;
            }
            // If user clicked a desktop icon, Explorer selects it immediately on mousedown;
            // clicking empty desktop space leaves 0 items selected.
            let selected = SendMessageW(hwnd, LVM_GETSELECTEDCOUNT, 0, 0);
            return selected == 0;
        }
        if cls == "SHELLDLL_DefView" {
            return true;
        }
        if cls == "WorkerW" || cls == "Progman" {
            // Confirm it's the desktop host layer (not an unrelated WorkerW)
            return true;
        }
        false
    }
}

unsafe extern "system" fn mouse_hook_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 && DESKTOP_DBLCLICK_ENABLED.load(Ordering::Relaxed) {
        if wparam as u32 == WM_LBUTTONUP {
            let info = &*(lparam as *const MSLLHOOKSTRUCT);
            let pt = info.pt;
            if is_empty_desktop_point(pt) {
                let now = Instant::now();
                let dbl_ms = (GetDoubleClickTime() as u64).clamp(250, 550);
                let max_dx = GetSystemMetrics(SM_CXDOUBLECLK).max(6);
                let max_dy = GetSystemMetrics(SM_CYDOUBLECLK).max(6);

                let state_lock = MOUSE_STATE.get_or_init(|| Mutex::new(MouseState::default()));
                if let Ok(mut st) = state_lock.lock() {
                    let is_dbl = match (st.last_click_time, st.last_click_pt) {
                        (Some(prev_t), Some((px, py))) => {
                            now.duration_since(prev_t) <= Duration::from_millis(dbl_ms)
                                && (pt.x - px).abs() <= max_dx
                                && (pt.y - py).abs() <= max_dy
                        }
                        _ => false,
                    };
                    if is_dbl {
                        st.last_click_time = None;
                        st.last_click_pt = None;
                        drop(st);
                        fire_trigger("desktop_dblclick");
                    } else {
                        st.last_click_time = Some(now);
                        st.last_click_pt = Some((pt.x, pt.y));
                    }
                }
            } else {
                let state_lock = MOUSE_STATE.get_or_init(|| Mutex::new(MouseState::default()));
                if let Ok(mut st) = state_lock.lock() {
                    st.last_click_time = None;
                    st.last_click_pt = None;
                }
            }
        }
    }
    CallNextHookEx(null_mut(), code, wparam, lparam)
}

unsafe extern "system" fn keyboard_hook_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 && CTRL_DBLTAP_ENABLED.load(Ordering::Relaxed) {
        let info = &*(lparam as *const KBDLLHOOKSTRUCT);
        let vk = info.vkCode as u16;
        let is_ctrl = vk == VK_LCONTROL || vk == VK_RCONTROL;
        let msg = wparam as u32;

        let state_lock = KEYBOARD_STATE.get_or_init(|| Mutex::new(KeyboardState::default()));
        if let Ok(mut st) = state_lock.lock() {
            match msg {
                WM_KEYDOWN | WM_SYSKEYDOWN => {
                    if is_ctrl {
                        if !st.ctrl_down {
                            st.ctrl_down = true;
                            st.ctrl_down_time = Some(Instant::now());
                            st.other_key_during_ctrl = false;
                        }
                    } else {
                        // Any non-Ctrl key cancels Ctrl tap combos (Ctrl+C, Ctrl+V, etc.)
                        if st.ctrl_down {
                            st.other_key_during_ctrl = true;
                        }
                        st.last_clean_tap = None;
                    }
                }
                WM_KEYUP | WM_SYSKEYUP => {
                    if is_ctrl && st.ctrl_down {
                        let now = Instant::now();
                        let short_press = st
                            .ctrl_down_time
                            .map(|t| now.duration_since(t) <= Duration::from_millis(320))
                            .unwrap_or(false);
                        let clean = !st.other_key_during_ctrl && short_press;

                        st.ctrl_down = false;
                        st.ctrl_down_time = None;
                        st.other_key_during_ctrl = false;

                        if clean {
                            let is_dbl = st
                                .last_clean_tap
                                .map(|prev| now.duration_since(prev) <= Duration::from_millis(380))
                                .unwrap_or(false);
                            if is_dbl {
                                st.last_clean_tap = None;
                                drop(st);
                                fire_trigger("ctrl_dbltap");
                            } else {
                                st.last_clean_tap = Some(now);
                            }
                        } else {
                            st.last_clean_tap = None;
                        }
                    }
                }
                _ => {}
            }
        }
    }
    CallNextHookEx(null_mut(), code, wparam, lparam)
}

pub fn start_hooks<F>(on_trigger: F)
where
    F: Fn(&'static str) + Send + Sync + 'static,
{
    let _ = ON_TRIGGER.set(Arc::new(on_trigger));

    thread::spawn(|| unsafe {
        let hmod = GetModuleHandleW(null_mut());
        let _mouse = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_hook_proc), hmod, 0);
        let _kbd = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_hook_proc), hmod, 0);

        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, null_mut(), 0, 0) > 0 {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    });
}
