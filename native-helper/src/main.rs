#![windows_subsystem = "windows"]

mod desktop;
mod hooks;

use std::io::{self, BufRead, Write};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy)]
struct LinkConfig {
    link_desktop: bool,
    link_taskbar: bool,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "cmd", rename_all = "snake_case")]
enum Command {
    GetState,
    SetDesktop {
        hide: bool,
    },
    SetTaskbar {
        hide: bool,
    },
    ToggleLinked {
        link_desktop: bool,
        link_taskbar: bool,
    },
    SetConfig {
        desktop_dblclick: bool,
        ctrl_dbltap: bool,
        link_desktop: bool,
        link_taskbar: bool,
    },
    SetAppHwnd {
        hwnd: isize,
    },
    Quit,
}

#[derive(Debug, Serialize)]
struct OutEvent {
    event: &'static str,
    desktop_hidden: bool,
    taskbar_hidden: bool,
    source: &'static str,
}

#[derive(Debug, Serialize)]
struct WinSnapEvent {
    event: &'static str,
    dir: &'static str,
}

fn emit_win_snap(out_lock: &Mutex<()>, dir: &'static str) {
    let payload = WinSnapEvent {
        event: "win_snap",
        dir,
    };
    if let Ok(line) = serde_json::to_string(&payload) {
        let _g = out_lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut stdout = io::stdout().lock();
        let _ = writeln!(stdout, "{line}");
        let _ = stdout.flush();
    }
}

fn emit(
    out_lock: &Mutex<()>,
    event: &'static str,
    desktop_hidden: bool,
    taskbar_hidden: bool,
    source: &'static str,
) {
    let payload = OutEvent {
        event,
        desktop_hidden,
        taskbar_hidden,
        source,
    };
    if let Ok(line) = serde_json::to_string(&payload) {
        let _g = out_lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut stdout = io::stdout().lock();
        let _ = writeln!(stdout, "{line}");
        let _ = stdout.flush();
    }
}

fn main() {
    let out_lock = Arc::new(Mutex::new(()));
    let link_cfg = Arc::new(Mutex::new(LinkConfig {
        link_desktop: true,
        link_taskbar: true,
    }));

    // Start native Win32 WH_MOUSE_LL + WH_KEYBOARD_LL hook thread
    let out_hook = Arc::clone(&out_lock);
    let out_snap = Arc::clone(&out_lock);
    let link_hook = Arc::clone(&link_cfg);
    hooks::start_hooks(
        move |source| {
            let cfg = *link_hook.lock().unwrap_or_else(|e| e.into_inner());
            let (d, t) = desktop::toggle_linked(cfg.link_desktop, cfg.link_taskbar);
            emit(&out_hook, "visibility_changed", d, t, source);
        },
        move |dir| {
            emit_win_snap(&out_snap, dir);
        },
    );

    // Emit initial OS visibility state
    emit(
        &out_lock,
        "ready",
        desktop::is_desktop_icons_hidden(),
        desktop::is_taskbar_hidden(),
        "ready",
    );

    // Read JSON line commands from parent Electron process; exit cleanly on stdin EOF
    let stdin = io::stdin();
    for line_res in stdin.lock().lines() {
        let Ok(line) = line_res else {
            break;
        };
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let Ok(cmd) = serde_json::from_str::<Command>(trimmed) else {
            continue;
        };

        match cmd {
            Command::GetState => {
                emit(
                    &out_lock,
                    "state",
                    desktop::is_desktop_icons_hidden(),
                    desktop::is_taskbar_hidden(),
                    "state",
                );
            }
            Command::SetDesktop { hide } => {
                let d = desktop::set_desktop_icons_hidden(hide);
                let t = desktop::is_taskbar_hidden();
                emit(&out_lock, "visibility_changed", d, t, "manual");
            }
            Command::SetTaskbar { hide } => {
                let t = desktop::set_taskbar_hidden(hide);
                let d = desktop::is_desktop_icons_hidden();
                emit(&out_lock, "visibility_changed", d, t, "manual");
            }
            Command::ToggleLinked {
                link_desktop,
                link_taskbar,
            } => {
                let (d, t) = desktop::toggle_linked(link_desktop, link_taskbar);
                emit(&out_lock, "visibility_changed", d, t, "manual");
            }
            Command::SetConfig {
                desktop_dblclick,
                ctrl_dbltap,
                link_desktop,
                link_taskbar,
            } => {
                hooks::set_triggers(desktop_dblclick, ctrl_dbltap);
                if let Ok(mut guard) = link_cfg.lock() {
                    guard.link_desktop = link_desktop;
                    guard.link_taskbar = link_taskbar;
                }
            }
            Command::SetAppHwnd { hwnd } => {
                hooks::set_app_hwnd(hwnd);
            }
            Command::Quit => {
                break;
            }
        }
    }

    std::process::exit(0);
}
