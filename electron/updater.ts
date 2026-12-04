import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { app, net, Notification, shell } from 'electron';
import { UpdateState } from './types';

const UPDATE_MANIFEST_URL = 'https://wallpaper-plus-plus.pages.dev/version.json';
const PERIODIC_CHECK_MS = 4 * 60 * 60 * 1000; // 4 hours

interface RemoteVersionManifest {
  version: string;
  releaseDate?: string;
  releaseNotes?: string;
  setupUrl?: string;
  portableUrl?: string;
  releasePageUrl?: string;
  sha256?: {
    setup?: string;
    portable?: string;
  };
}

export function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

export class AppUpdater {
  private state: UpdateState;
  private manifest: RemoteVersionManifest | null = null;
  private listeners = new Set<(state: UpdateState) => void>();
  private notifiedVersion: string | null = null;
  private timer: NodeJS.Timeout | null = null;
  private getAutoUpdate: () => boolean;
  private onBeforeInstallQuit: () => void;
  private getIconPath: () => string;

  constructor(opts: {
    getAutoUpdate: () => boolean;
    onBeforeInstallQuit: () => void;
    getIconPath: () => string;
  }) {
    this.getAutoUpdate = opts.getAutoUpdate;
    this.onBeforeInstallQuit = opts.onBeforeInstallQuit;
    this.getIconPath = opts.getIconPath;
    this.state = {
      status: 'idle',
      currentVersion: app.getVersion(),
      latestVersion: null,
      releaseNotes: null,
      progress: 0,
      error: null,
    };
  }

  public getState(): UpdateState {
    return { ...this.state };
  }

  public onStatusChanged(cb: (state: UpdateState) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private setState(patch: Partial<UpdateState>): void {
    this.state = { ...this.state, ...patch };
    const snap = this.getState();
    for (const cb of this.listeners) {
      try {
        cb(snap);
      } catch {
        // Ignore renderer teardown races
      }
    }
  }

  public startAutoCheckSchedule(): void {
    if (this.timer) clearInterval(this.timer);
    // Initial background check 6s after startup so boot stays instantaneous
    setTimeout(() => {
      void this.checkForUpdates({ background: true });
    }, 6000);
    this.timer = setInterval(() => {
      void this.checkForUpdates({ background: true });
    }, PERIODIC_CHECK_MS);
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async checkForUpdates(opts?: { background?: boolean }): Promise<UpdateState> {
    if (this.state.status === 'checking' || this.state.status === 'downloading' || this.state.status === 'installing') {
      return this.getState();
    }

    const isBackground = Boolean(opts?.background);
    if (!isBackground) {
      this.setState({ status: 'checking', error: null, progress: 0 });
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const url = `${UPDATE_MANIFEST_URL}?t=${Date.now()}`;
      const res = await net.fetch(url, {
        signal: controller.signal,
        headers: { 'Cache-Control': 'no-cache' },
      });
      clearTimeout(timeout);

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      const data = (await res.json()) as RemoteVersionManifest;
      if (!data || typeof data.version !== 'string' || !data.version.trim()) {
        throw new Error('Invalid version manifest');
      }

      this.manifest = data;
      const latest = data.version.replace(/^v/i, '').trim();
      const current = app.getVersion().replace(/^v/i, '').trim();

      if (compareVersions(latest, current) > 0) {
        this.setState({
          status: 'available',
          currentVersion: current,
          latestVersion: latest,
          releaseNotes: data.releaseNotes || null,
          error: null,
          progress: 0,
        });

        if (this.getAutoUpdate()) {
          // Auto-update enabled: download & silently update without user intervention
          void this.downloadAndInstall();
        } else if (this.notifiedVersion !== latest) {
          this.notifiedVersion = latest;
          this.showWindowsUpdateNotification(latest, data.releaseNotes);
        }
      } else {
        this.setState({
          status: 'up-to-date',
          currentVersion: current,
          latestVersion: latest,
          releaseNotes: data.releaseNotes || null,
          error: null,
          progress: 0,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!isBackground) {
        this.setState({ status: 'error', error: msg });
      }
    }

    return this.getState();
  }

  private showWindowsUpdateNotification(latestVersion: string, releaseNotes?: string): void {
    if (!Notification.isSupported()) return;
    const isZh = (app.getLocale() || '').toLowerCase().startsWith('zh');
    const title = isZh
      ? `Wallpaper++ v${latestVersion} 新版本可用`
      : `Wallpaper++ v${latestVersion} Available`;
    const body = isZh
      ? (releaseNotes ? `${releaseNotes}\n点击立即静默更新` : '点击通知即可立即静默更新软件')
      : (releaseNotes ? `${releaseNotes}\nClick to silently update now` : 'Click to silently update now');

    const iconPath = this.getIconPath();
    const notif = new Notification({
      title,
      body,
      icon: fs.existsSync(iconPath) ? iconPath : undefined,
      silent: false,
    });
    notif.on('click', () => {
      void this.downloadAndInstall();
    });
    notif.show();
  }

  public async downloadAndInstall(): Promise<{ ok: boolean; error?: string }> {
    if (this.state.status === 'downloading' || this.state.status === 'installing') {
      return { ok: true };
    }

    if (!this.manifest) {
      await this.checkForUpdates({ background: false });
    }
    if (!this.manifest) {
      return { ok: false, error: 'No update manifest available' };
    }

    const portableExe = process.env.PORTABLE_EXECUTABLE_FILE || '';
    const isPortable = Boolean(portableExe && fs.existsSync(portableExe));
    const downloadUrl = isPortable
      ? this.manifest.portableUrl || this.manifest.setupUrl
      : this.manifest.setupUrl || this.manifest.portableUrl;
    const expectedSha256 = isPortable
      ? this.manifest.sha256?.portable
      : this.manifest.sha256?.setup;

    if (!downloadUrl) {
      if (this.manifest.releasePageUrl) {
        void shell.openExternal(this.manifest.releasePageUrl);
      }
      return { ok: false, error: 'Missing download URL' };
    }

    // In unpackaged dev mode, never overwrite electron.exe; open release page instead
    if (!app.isPackaged) {
      if (this.manifest.releasePageUrl) {
        void shell.openExternal(this.manifest.releasePageUrl);
      }
      this.setState({ status: 'available', progress: 0 });
      return { ok: false, error: 'Silent update is only available in packaged builds' };
    }

    this.setState({ status: 'downloading', progress: 0, error: null });

    const tmpFile = path.join(
      os.tmpdir(),
      `Wallpaper++-Update-${this.manifest.version.replace(/[^0-9A-Za-z.-]/g, '')}-${Date.now()}.exe`
    );

    try {
      const res = await net.fetch(downloadUrl, { redirect: 'follow' });
      if (!res.ok || !res.body) {
        throw new Error(`Download failed: HTTP ${res.status}`);
      }

      const total = parseInt(res.headers.get('content-length') || '0', 10) || 0;
      const hash = crypto.createHash('sha256');
      const out = fs.createWriteStream(tmpFile);
      const reader = res.body.getReader();

      let received = 0;
      let lastReported = -1;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const buf = Buffer.from(value);
        hash.update(buf);
        out.write(buf);
        received += buf.length;

        if (total > 0) {
          const pct = Math.min(99, Math.floor((received / total) * 100));
          if (pct !== lastReported) {
            lastReported = pct;
            this.setState({ progress: pct });
          }
        }
      }

      await new Promise<void>((resolve, reject) => {
        out.on('finish', resolve);
        out.on('error', reject);
        out.end();
      });

      const actualHash = hash.digest('hex').toLowerCase();
      if (expectedSha256 && expectedSha256.trim().toLowerCase() !== actualHash) {
        try { fs.unlinkSync(tmpFile); } catch {}
        throw new Error('SHA-256 verification failed');
      }

      this.setState({ status: 'installing', progress: 100 });

      if (isPortable) {
        this.launchPortableSilentSwap(tmpFile, portableExe);
      } else {
        this.launchNsisSilentUpgrade(tmpFile);
      }

      this.onBeforeInstallQuit();
      setTimeout(() => {
        app.quit();
      }, 280);

      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {}
      this.setState({ status: 'error', error: msg, progress: 0 });
      return { ok: false, error: msg };
    }
  }

  /**
   * Portable silent self-replace: waits for current process to exit, atomically
   * replaces the portable .exe in place, and relaunches it with zero installer UI.
   */
  private launchPortableSilentSwap(downloadedExe: string, targetExe: string): void {
    const psScriptPath = path.join(os.tmpdir(), `wpp-swap-${Date.now()}.ps1`);
    const esc = (p: string) => p.replace(/'/g, "''");
    const script = [
      `$pidToWait = ${process.pid}`,
      `$src = '${esc(downloadedExe)}'`,
      `$dst = '${esc(targetExe)}'`,
      `for ($i = 0; $i -lt 120; $i++) {`,
      `  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }`,
      `  Start-Sleep -Milliseconds 250`,
      `}`,
      `Start-Sleep -Milliseconds 300`,
      `for ($j = 0; $j -lt 20; $j++) {`,
      `  try {`,
      `    Move-Item -LiteralPath $src -Destination $dst -Force -ErrorAction Stop`,
      `    break`,
      `  } catch {`,
      `    Start-Sleep -Milliseconds 300`,
      `  }`,
      `}`,
      `Start-Process -FilePath $dst`,
      `Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue`,
    ].join('\r\n');

    fs.writeFileSync(psScriptPath, script, 'utf8');
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', psScriptPath],
      { detached: true, stdio: 'ignore', windowsHide: true }
    );
    child.unref();
  }

  /**
   * NSIS installed silent upgrade: invokes the downloaded NSIS package with `/S`
   * (zero wizard UI) after current app exits, then relaunches the upgraded app.
   */
  private launchNsisSilentUpgrade(setupExe: string): void {
    const appExe = process.execPath;
    const psScriptPath = path.join(os.tmpdir(), `wpp-upgrade-${Date.now()}.ps1`);
    const esc = (p: string) => p.replace(/'/g, "''");
    const script = [
      `$pidToWait = ${process.pid}`,
      `$setup = '${esc(setupExe)}'`,
      `$appExe = '${esc(appExe)}'`,
      `for ($i = 0; $i -lt 120; $i++) {`,
      `  if (-not (Get-Process -Id $pidToWait -ErrorAction SilentlyContinue)) { break }`,
      `  Start-Sleep -Milliseconds 250`,
      `}`,
      `Start-Sleep -Milliseconds 300`,
      `$proc = Start-Process -FilePath $setup -ArgumentList '/S' -WindowStyle Hidden -PassThru -Wait`,
      `if (Test-Path -LiteralPath $appExe) {`,
      `  Start-Process -FilePath $appExe`,
      `}`,
      `Remove-Item -LiteralPath $setup -Force -ErrorAction SilentlyContinue`,
      `Remove-Item -LiteralPath $MyInvocation.MyCommand.Path -Force -ErrorAction SilentlyContinue`,
    ].join('\r\n');

    fs.writeFileSync(psScriptPath, script, 'utf8');
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', psScriptPath],
      { detached: true, stdio: 'ignore', windowsHide: true }
    );
    child.unref();
  }
}
