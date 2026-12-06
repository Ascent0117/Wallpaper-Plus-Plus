import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';

const SHELL_ICONS_REG = 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Icons';
const SYSTEM_BLANK_ICO_DIR = 'C:\\ProgramData\\Wallpaper++';
const SYSTEM_BLANK_ICO = path.join(SYSTEM_BLANK_ICO_DIR, 'blank.ico');

function execFileAsync(
  file: string,
  args: string[]
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    execFile(file, args, { windowsHide: true }, (err, stdout, stderr) => {
      const code =
        err && typeof (err as NodeJS.ErrnoException).code === 'number'
          ? Number((err as NodeJS.ErrnoException).code)
          : err
          ? 1
          : 0;
      resolve({ code, stdout: stdout || '', stderr: stderr || '' });
    });
  });
}

async function isExplorerRunning(): Promise<boolean> {
  const res = await execFileAsync('tasklist.exe', ['/FI', 'IMAGENAME eq explorer.exe', '/NH']);
  return /explorer\.exe/i.test(res.stdout);
}

export async function getShortcutArrowHidden(): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const res = await execFileAsync('reg.exe', ['query', SHELL_ICONS_REG, '/v', '29']);
  return res.code === 0 && /\b29\s+REG_SZ\s+\S+/i.test(res.stdout);
}

export async function setShortcutArrowHidden(
  hide: boolean,
  blankIcoSource: string
): Promise<{ ok: boolean; hidden: boolean; canceled?: boolean }> {
  if (process.platform !== 'win32') {
    return { ok: false, hidden: false };
  }

  const psScriptPath = path.join(os.tmpdir(), `wpp-shortcut-arrow-${Date.now()}.ps1`);
  const esc = (s: string) => s.replace(/'/g, "''");

  // Option A: stop explorer to rebuild icon cache, then let Windows AutoRestartShell
  // bring the desktop back without launching a duplicate File Explorer window.
  const lines = [
    `$regPath = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Shell Icons'`,
    hide ? `$dir = '${esc(SYSTEM_BLANK_ICO_DIR)}'` : '',
    hide ? `$icoDst = '${esc(SYSTEM_BLANK_ICO)}'` : '',
    hide ? `$icoSrc = '${esc(blankIcoSource)}'` : '',
    hide ? `New-Item -ItemType Directory -Path $dir -Force | Out-Null` : '',
    hide
      ? `if (Test-Path -LiteralPath $icoSrc) { Copy-Item -LiteralPath $icoSrc -Destination $icoDst -Force }`
      : '',
    hide ? `if (-not (Test-Path $regPath)) { New-Item -Path $regPath -Force | Out-Null }` : '',
    hide
      ? `Set-ItemProperty -Path $regPath -Name '29' -Value ($icoDst + ',0') -Type String`
      : `if (Test-Path $regPath) { Remove-ItemProperty -Path $regPath -Name '29' -ErrorAction SilentlyContinue }`,
    `Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue`,
    `$w = 0; while ((Get-Process -Name explorer -ErrorAction SilentlyContinue) -and $w -lt 15) { Start-Sleep -Milliseconds 100; $w++ }`,
    `Remove-Item -LiteralPath "$env:LOCALAPPDATA\\IconCache.db" -Force -ErrorAction SilentlyContinue`,
    `Get-ChildItem "$env:LOCALAPPDATA\\Microsoft\\Windows\\Explorer" -Filter 'iconcache*.db' -Force -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue`,
    `Get-ChildItem "$env:LOCALAPPDATA\\Microsoft\\Windows\\Explorer" -Filter 'thumbcache*.db' -Force -ErrorAction SilentlyContinue | Remove-Item -Force -ErrorAction SilentlyContinue`,
  ].filter(Boolean);

  fs.writeFileSync(psScriptPath, lines.join('\r\n') + '\r\n', 'utf8');

  try {
    const launcherCmd = `try { $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','${esc(psScriptPath)}' -PassThru -Wait; exit $p.ExitCode } catch { exit 1223 }`;
    const res = await execFileAsync('powershell.exe', [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-WindowStyle',
      'Hidden',
      '-Command',
      launcherCmd,
    ]);
    const hidden = await getShortcutArrowHidden();
    if (res.code === 1223) {
      return { ok: false, hidden, canceled: true };
    }

    // Safety net: wait up to 1.5s for Windows AutoRestartShell; only start explorer if it didn't auto-restart
    let running = false;
    for (let i = 0; i < 6; i++) {
      if (await isExplorerRunning()) {
        running = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!running) {
      const child = spawn('explorer.exe', [], { detached: true, stdio: 'ignore' });
      child.unref();
      await new Promise((r) => setTimeout(r, 400));
    }

    // Notify Windows shell to refresh icon cache immediately without opening Explorer windows
    await execFileAsync('ie4uinit.exe', ['-show']).catch(() => {});

    return { ok: hidden === hide, hidden };
  } finally {
    try {
      if (fs.existsSync(psScriptPath)) fs.unlinkSync(psScriptPath);
    } catch {
      // Ignore cleanup error
    }
  }
}
