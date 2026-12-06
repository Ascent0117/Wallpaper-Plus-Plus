import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { ChildProcess, spawn } from 'node:child_process';
import { DesktopControlConfig, DesktopTriggerSource, DesktopVisibilityState } from './types';

type VisibilityListener = (state: DesktopVisibilityState) => void;

export class DesktopBridge {
  private proc: ChildProcess | null = null;
  private state: DesktopVisibilityState = { desktopHidden: false, taskbarHidden: false };
  private eventSeq = 0;
  private listeners = new Set<VisibilityListener>();
  private lastConfig: DesktopControlConfig | null = null;

  private resolveHelperPath(): string | null {
    const raw = path.join(__dirname, '..', 'build', 'wpp-desktop-helper.exe');
    const unpacked = raw.replace('app.asar', 'app.asar.unpacked');
    if (fs.existsSync(unpacked)) return unpacked;
    if (fs.existsSync(raw)) return raw;
    return null;
  }

  public start(initialConfig: DesktopControlConfig): void {
    this.lastConfig = initialConfig;
    if (this.proc || process.platform !== 'win32') return;

    const helperPath = this.resolveHelperPath();
    if (!helperPath) {
      console.warn('[DesktopBridge] Helper executable not found');
      return;
    }

    try {
      const child = spawn(helperPath, [], {
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      this.proc = child;

      if (child.stdout) {
        const rl = readline.createInterface({ input: child.stdout });
        rl.on('line', (line) => {
          const trimmed = line.trim();
          if (!trimmed) return;
          try {
            const msg = JSON.parse(trimmed) as {
              event?: string;
              desktop_hidden?: boolean;
              taskbar_hidden?: boolean;
              source?: DesktopTriggerSource;
            };
            if (
              typeof msg.desktop_hidden === 'boolean' &&
              typeof msg.taskbar_hidden === 'boolean'
            ) {
              this.eventSeq += 1;
              this.state = {
                desktopHidden: msg.desktop_hidden,
                taskbarHidden: msg.taskbar_hidden,
                source: msg.source || 'state',
                seq: this.eventSeq,
              };
              for (const fn of this.listeners) {
                fn(this.state);
              }
            }
          } catch {
            // Ignore non-JSON lines
          }
        });
      }

      child.on('exit', () => {
        if (this.proc === child) {
          this.proc = null;
        }
      });

      this.syncConfig(initialConfig);
    } catch (err) {
      console.warn('[DesktopBridge] Failed to spawn helper:', err);
      this.proc = null;
    }
  }

  private send(obj: Record<string, unknown>): void {
    if (!this.proc?.stdin || this.proc.stdin.destroyed) return;
    try {
      this.proc.stdin.write(JSON.stringify(obj) + '\n');
    } catch {
      // Ignore broken pipe
    }
  }

  public onVisibilityChanged(listener: VisibilityListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public getState(): DesktopVisibilityState {
    return { ...this.state };
  }

  public requestSync(): void {
    this.send({ cmd: 'get_state' });
  }

  public syncConfig(cfg: DesktopControlConfig): void {
    this.lastConfig = cfg;
    this.send({
      cmd: 'set_config',
      desktop_dblclick: cfg.triggerDesktopDblClick,
      ctrl_dbltap: cfg.triggerCtrlDblTap,
      link_desktop: cfg.linkDesktopIcons,
      link_taskbar: cfg.linkTaskbar,
    });
  }

  public setDesktopHidden(hide: boolean): void {
    this.state = { ...this.state, desktopHidden: hide };
    this.send({ cmd: 'set_desktop', hide });
  }

  public setTaskbarHidden(hide: boolean): void {
    this.state = { ...this.state, taskbarHidden: hide };
    this.send({ cmd: 'set_taskbar', hide });
  }

  public toggleLinked(): void {
    const cfg = this.lastConfig ?? {
      triggerDesktopDblClick: true,
      triggerCtrlDblTap: true,
      linkDesktopIcons: true,
      linkTaskbar: true,
    };
    this.send({
      cmd: 'toggle_linked',
      link_desktop: cfg.linkDesktopIcons,
      link_taskbar: cfg.linkTaskbar,
    });
  }

  public shutdown(): void {
    if (!this.proc) return;
    const child = this.proc;
    this.proc = null;
    try {
      child.stdin?.write('{"cmd":"quit"}\n');
      child.stdin?.end();
    } catch {
      // Ignore
    }
    setTimeout(() => {
      try {
        if (!child.killed) child.kill();
      } catch {
        // Ignore
      }
    }, 300);
  }
}
