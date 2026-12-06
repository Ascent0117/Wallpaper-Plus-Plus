import { execFileSync } from 'node:child_process';
import { app } from 'electron';
import { AutoStartState } from './types';

const RUN_REG_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const RUN_REG_VALUE = 'Wallpaper++';
const TASK_NAME = 'WallpaperPlusPlusAutoStart';

function resolveExecutablePath(): string {
  return process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
}

function buildLaunchCommand(silentStart: boolean): string {
  const exe = resolveExecutablePath();
  return silentStart ? `"${exe}" --silent` : `"${exe}"`;
}

function queryRegistryCommand(): string | null {
  try {
    const out = execFileSync('reg.exe', ['query', RUN_REG_KEY, '/v', RUN_REG_VALUE], {
      encoding: 'utf8',
      timeout: 2500,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const match = out.match(/Wallpaper\+\+\s+REG_\w+\s+(.+)/);
    return match?.[1]?.trim() || null;
  } catch {
    return null;
  }
}

function setRegistryEntry(enable: boolean, silentStart: boolean): void {
  try {
    if (enable) {
      const cmd = buildLaunchCommand(silentStart);
      execFileSync(
        'reg.exe',
        ['add', RUN_REG_KEY, '/v', RUN_REG_VALUE, '/t', 'REG_SZ', '/d', cmd, '/f'],
        {
          encoding: 'utf8',
          timeout: 2500,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'ignore'],
        }
      );
    } else {
      execFileSync('reg.exe', ['delete', RUN_REG_KEY, '/v', RUN_REG_VALUE, '/f'], {
        encoding: 'utf8',
        timeout: 2500,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    }
  } catch {
    // Entry may already be absent on delete
  }
}

function queryScheduledTask(): { exists: boolean; silentStart: boolean } {
  try {
    const out = execFileSync('schtasks.exe', ['/Query', '/TN', TASK_NAME, '/FO', 'LIST', '/V'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return {
      exists: true,
      silentStart: out.includes('--silent'),
    };
  } catch {
    return { exists: false, silentStart: false };
  }
}

function runSchtasksElevated(params: string): boolean {
  try {
    // Use PowerShell Start-Process -Verb RunAs -WindowStyle Hidden -Wait for clean UAC prompt
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Start-Process -FilePath 'schtasks.exe' -ArgumentList '${params.replace(/'/g, "''")}' -Verb RunAs -WindowStyle Hidden -Wait`,
      ],
      {
        encoding: 'utf8',
        timeout: 30000,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    );
    return true;
  } catch {
    return false;
  }
}

function deleteScheduledTask(): void {
  if (!queryScheduledTask().exists) return;
  try {
    execFileSync('schtasks.exe', ['/Delete', '/TN', TASK_NAME, '/F'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (!queryScheduledTask().exists) return;
  } catch {
    // Needs UAC elevation
  }
  runSchtasksElevated(`/Delete /TN ${TASK_NAME} /F`);
}

function createScheduledTask(silentStart: boolean): void {
  const cmd = buildLaunchCommand(silentStart);
  // Use /RL LIMITED (Medium Integrity) so Windows UIPI NEVER blocks desktop shortcut
  // clicks (Medium Integrity) from waking up a silent-booted tray instance!
  try {
    execFileSync(
      'schtasks.exe',
      ['/Create', '/TN', TASK_NAME, '/TR', cmd, '/SC', 'ONLOGON', '/RL', 'LIMITED', '/F'],
      {
        encoding: 'utf8',
        timeout: 3000,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    );
    if (queryScheduledTask().exists) return;
  } catch {
    // Existing elevated task may require UAC to overwrite once
  }
  const escaped = cmd.replace(/"/g, '\\"');
  runSchtasksElevated(`/Create /TN ${TASK_NAME} /TR "${escaped}" /SC ONLOGON /RL LIMITED /F`);
}

/**
 * Automatically downgrades legacy /RL HIGHEST tasks (from <= v1.2.4) to /RL LIMITED
 * when possible without popping an unexpected UAC prompt, so reboot/logout shortcut launches
 * are never blocked by Windows UIPI.
 */
export function migrateElevatedScheduledTaskIfNeeded(): void {
  if (process.platform !== 'win32') return;
  try {
    const xml = execFileSync('schtasks.exe', ['/Query', '/TN', TASK_NAME, '/XML'], {
      encoding: 'utf8',
      timeout: 3000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    if (!/HighestAvailable/i.test(xml)) return;
    const silentStart = xml.includes('--silent');
    const cmd = buildLaunchCommand(silentStart);
    execFileSync(
      'schtasks.exe',
      ['/Create', '/TN', TASK_NAME, '/TR', cmd, '/SC', 'ONLOGON', '/RL', 'LIMITED', '/F'],
      {
        encoding: 'utf8',
        timeout: 3000,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    );
  } catch {
    // Non-fatal: cross-integrity .wake watcher still guarantees shortcut launch works
  }
}

export function getAutoStartState(): AutoStartState {
  if (process.platform !== 'win32') {
    const s = app.getLoginItemSettings();
    return { mode: s.openAtLogin ? 'normal' : 'off', silentStart: false };
  }

  const task = queryScheduledTask();
  if (task.exists) {
    return { mode: 'scheduled', silentStart: task.silentStart };
  }

  const regCmd = queryRegistryCommand();
  if (regCmd) {
    return { mode: 'normal', silentStart: regCmd.includes('--silent') };
  }

  return { mode: 'off', silentStart: false };
}

export function setAutoStartState(next: AutoStartState): AutoStartState {
  const mode = next.mode;
  const silentStart = mode === 'off' ? false : Boolean(next.silentStart);

  if (process.platform !== 'win32') {
    app.setLoginItemSettings({ openAtLogin: mode !== 'off' });
    return { mode: mode === 'off' ? 'off' : 'normal', silentStart: false };
  }

  if (mode === 'off') {
    setRegistryEntry(false, false);
    deleteScheduledTask();
  } else if (mode === 'normal') {
    deleteScheduledTask();
    setRegistryEntry(true, silentStart);
  } else if (mode === 'scheduled') {
    setRegistryEntry(false, false);
    createScheduledTask(silentStart);
  }

  return getAutoStartState();
}
