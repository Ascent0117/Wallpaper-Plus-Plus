import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { app, net, Notification, session, shell } from 'electron';
import { UpdateState } from './types';

const REPO_OWNER = 'Ascent0117';
const REPO_NAME = 'Wallpaper-Plus-Plus';
const GITHUB_LATEST_API = `https://api.github.com/repos/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const GITHUB_LATEST_WEB = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/latest`;
const FALLBACK_MANIFEST_URL = 'https://wallpaper-plus-plus.pages.dev/version.json';
const DEFAULT_MIRROR_PREFIXES = [
  'https://ghfast.top/',
  'https://gh-proxy.com/',
  'https://hk.gh-proxy.com/',
];
const PERIODIC_CHECK_MS = 4 * 60 * 60 * 1000; // 4 hours
const GRACE_RESTART_DELAY_MS = 2500;
const CONCURRENT_CHUNKS = 6;
const MIN_CHUNKED_BYTES = 8 * 1024 * 1024;
const CHUNK_MAX_RETRIES = 3;

interface ResolvedRelease {
  version: string;
  releaseNotes?: string;
  setupUrl?: string;
  portableUrl?: string;
  releasePageUrl: string;
  sha256?: {
    setup?: string;
    portable?: string;
  };
}

interface PendingInstall {
  version: string;
  filePath: string;
  isPortable: boolean;
  portableTargetExe: string;
}

interface GitHubAsset {
  name?: string;
  browser_download_url?: string;
  digest?: string; // GitHub native format: "sha256:<64-hex>"
}

interface GitHubReleaseResponse {
  tag_name?: string;
  body?: string;
  html_url?: string;
  assets?: GitHubAsset[];
}

function parseSha256Digest(digest?: string): string | undefined {
  if (!digest || typeof digest !== 'string') return undefined;
  const m = /^sha256:([a-fA-F0-9]{64})$/.exec(digest.trim());
  return m ? m[1].toLowerCase() : undefined;
}

async function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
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
  private release: ResolvedRelease | null = null;
  private pendingInstall: PendingInstall | null = null;
  private installSpawned = false;
  private viewingMedia = false;
  private graceTimer: NodeJS.Timeout | null = null;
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

  private cancelGraceTimer(): void {
    if (this.graceTimer) {
      clearTimeout(this.graceTimer);
      this.graceTimer = null;
    }
  }

  public setViewingMedia(viewing: boolean): void {
    const next = Boolean(viewing);
    if (this.viewingMedia === next) return;
    this.viewingMedia = next;

    if (next) {
      // User started watching video/image: abort any pending countdown restart immediately
      this.cancelGraceTimer();
    } else if (this.pendingInstall && this.state.status === 'ready' && this.getAutoUpdate()) {
      // User finished watching media and left Player: gracefully apply cached update
      this.scheduleInstallWithGrace(false);
    }
  }

  /**
   * Called from app before-quit: if a verified update is already downloaded and waiting,
   * trigger the silent upgrade helper right as the user exits naturally.
   */
  public applyPendingOnQuit(): void {
    if (!this.pendingInstall || this.installSpawned) return;
    if (!fs.existsSync(this.pendingInstall.filePath)) return;
    this.cancelGraceTimer();
    this.spawnSilentInstaller(this.pendingInstall, false);
  }

  public startAutoCheckSchedule(): void {
    if (this.timer) clearInterval(this.timer);
    if (process.argv.includes('--updated')) {
      this.cleanupStaleCachedUpdates();
    }
    setTimeout(() => {
      void this.checkForUpdates({ background: true });
    }, 6000);
    this.timer = setInterval(() => {
      void this.checkForUpdates({ background: true });
    }, PERIODIC_CHECK_MS);
  }

  public stop(): void {
    this.cancelGraceTimer();
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private cleanupStaleCachedUpdates(keepFileName?: string): void {
    try {
      const tmpDir = os.tmpdir();
      const entries = fs.readdirSync(tmpDir);
      for (const name of entries) {
        if (!name.startsWith('Wallpaper++-Update-')) continue;
        if (keepFileName && name === keepFileName) continue;
        if (name.endsWith('.exe') || name.endsWith('.exe.part')) {
          try {
            fs.unlinkSync(path.join(tmpDir, name));
          } catch {
            // Ignore locked files
          }
        }
      }
    } catch {
      // Ignore temp dir read failures
    }
  }

  /**
   * Proxy-resilient update check:
   * 0) Reload system proxy config so toggling Clash/v2rayN after app boot works immediately
   * 1) Primary: GitHub Releases Latest API (returns tag, notes, assets, and native sha256 digest)
   * 2) Fallback 1: GitHub /releases/latest GET redirect:manual (reads Location header; zero rate-limit & proxy-friendly)
   * 3) Fallback 2: Official static manifest (pages.dev/version.json) if GitHub is unreachable under current proxy
   */
  private async fetchLatestReleaseFromGitHub(): Promise<ResolvedRelease> {
    await session.defaultSession.forceReloadProxyConfig().catch(() => {});

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await net.fetch(GITHUB_LATEST_API, {
        signal: controller.signal,
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': `Wallpaper++/${app.getVersion()}`,
          'Cache-Control': 'no-cache',
        },
      });
      clearTimeout(timeout);

      if (res.ok) {
        const data = (await res.json()) as GitHubReleaseResponse;
        const rawTag = (data.tag_name || '').trim();
        const ver = rawTag.replace(/^v/i, '');
        if (ver) {
          const assets = Array.isArray(data.assets) ? data.assets : [];
          const setupAsset = assets.find((a) => /setup\.exe$/i.test(a.name || ''));
          const portableAsset = assets.find((a) => /portable\.exe$/i.test(a.name || ''));
          const firstLineNote = (data.body || '')
            .split(/\r?\n/)
            .map((l) => l.replace(/^[#*\-\s]+/, '').trim())
            .find((l) => l.length > 0 && !/^更新日志|^更新内容/i.test(l));

          return {
            version: ver,
            releaseNotes: firstLineNote || undefined,
            setupUrl: setupAsset?.browser_download_url,
            portableUrl: portableAsset?.browser_download_url,
            releasePageUrl: data.html_url || GITHUB_LATEST_WEB,
            sha256: {
              setup: parseSha256Digest(setupAsset?.digest),
              portable: parseSha256Digest(portableAsset?.digest),
            },
          };
        }
      }
    } catch {
      // Fall through to rate-limit-free GitHub web redirect
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 15000);
      const res = await net.fetch(GITHUB_LATEST_WEB, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': `Wallpaper++/${app.getVersion()}`,
        },
      });
      clearTimeout(timeout);
      void res.body?.cancel().catch(() => {});

      const targetUrl = res.headers.get('location') || res.url || '';
      const match = /\/releases\/tag\/(v?[0-9]+(?:\.[0-9]+)*)/i.exec(targetUrl);
      if (match) {
        const tag = match[1];
        const ver = tag.replace(/^v/i, '');
        const baseDl = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/${tag}`;
        return {
          version: ver,
          setupUrl: `${baseDl}/Wallpaper++-${ver}-Setup.exe`,
          portableUrl: `${baseDl}/Wallpaper++-${ver}-Portable.exe`,
          releasePageUrl: targetUrl.startsWith('http')
            ? targetUrl
            : `https://github.com${targetUrl}`,
        };
      }
    } catch {
      // Fall through to static manifest fallback
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const res = await net.fetch(FALLBACK_MANIFEST_URL, {
      signal: controller.signal,
      headers: {
        'User-Agent': `Wallpaper++/${app.getVersion()}`,
        'Cache-Control': 'no-cache',
      },
    });
    clearTimeout(timeout);

    if (!res.ok) {
      throw new Error(`Update check failed: HTTP ${res.status}`);
    }

    const manifest = (await res.json()) as {
      version?: string;
      releaseNotes?: string;
      setupUrl?: string;
      portableUrl?: string;
      releasePageUrl?: string;
    };
    const ver = (manifest.version || '').replace(/^v/i, '').trim();
    if (!ver) {
      throw new Error('Unable to resolve latest release version');
    }
    return {
      version: ver,
      releaseNotes: manifest.releaseNotes,
      setupUrl: manifest.setupUrl,
      portableUrl: manifest.portableUrl,
      releasePageUrl: manifest.releasePageUrl || GITHUB_LATEST_WEB,
    };
  }

  public async checkForUpdates(opts?: { background?: boolean }): Promise<UpdateState> {
    if (
      this.state.status === 'checking' ||
      this.state.status === 'downloading' ||
      this.state.status === 'installing'
    ) {
      return this.getState();
    }

    // If an update is already downloaded and ready, don't re-trigger duplicate downloads
    if (
      this.state.status === 'ready' &&
      this.pendingInstall &&
      fs.existsSync(this.pendingInstall.filePath)
    ) {
      return this.getState();
    }

    const isBackground = Boolean(opts?.background);
    if (!isBackground) {
      this.setState({ status: 'checking', error: null, progress: 0 });
    }

    try {
      const data = await this.fetchLatestReleaseFromGitHub();
      this.release = data;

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
          void this.downloadAndInstall({ manual: false });
        } else if (this.notifiedVersion !== latest) {
          this.notifiedVersion = latest;
          this.showWindowsUpdateNotification(latest, data.releaseNotes);
        }
      } else {
        this.cleanupStaleCachedUpdates();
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
      ? releaseNotes
        ? `${releaseNotes}\n点击立即静默更新`
        : '点击通知即可立即静默更新软件'
      : releaseNotes
      ? `${releaseNotes}\nClick to silently update now`
      : 'Click to silently update now';

    const iconPath = this.getIconPath();
    const notif = new Notification({
      title,
      body,
      icon: fs.existsSync(iconPath) ? iconPath : undefined,
      silent: false,
    });
    notif.on('click', () => {
      void this.downloadAndInstall({ manual: true });
    });
    notif.show();
  }

  public async downloadAndInstall(opts?: { manual?: boolean }): Promise<{ ok: boolean; error?: string }> {
    const isManual = opts?.manual !== false;

    if (this.state.status === 'downloading' || this.state.status === 'installing') {
      return { ok: true };
    }

    // If already downloaded & verified, apply directly without re-downloading!
    if (this.pendingInstall && fs.existsSync(this.pendingInstall.filePath)) {
      this.scheduleInstallWithGrace(isManual);
      return { ok: true };
    }

    if (!this.release) {
      await this.checkForUpdates({ background: false });
    }
    if (!this.release) {
      return { ok: false, error: 'No release information available' };
    }

    const portableExe = process.env.PORTABLE_EXECUTABLE_FILE || '';
    const isPortable = Boolean(portableExe && fs.existsSync(portableExe));
    const downloadUrl = isPortable
      ? this.release.portableUrl || this.release.setupUrl
      : this.release.setupUrl || this.release.portableUrl;
    const expectedSha256 = isPortable
      ? this.release.sha256?.portable
      : this.release.sha256?.setup;

    if (!downloadUrl) {
      void shell.openExternal(this.release.releasePageUrl);
      return { ok: false, error: 'Missing download URL' };
    }

    if (!app.isPackaged) {
      void shell.openExternal(this.release.releasePageUrl);
      this.setState({ status: 'available', progress: 0 });
      return { ok: false, error: 'Silent update is only available in packaged builds' };
    }

    const safeVer = this.release.version.replace(/[^0-9A-Za-z.-]/g, '');
    const fileName = `Wallpaper++-Update-${safeVer}-${isPortable ? 'portable' : 'setup'}.exe`;
    const cachedFile = path.join(os.tmpdir(), fileName);
    const partFile = `${cachedFile}.part`;

    // Clean up older version installers while keeping current version's cached installer
    this.cleanupStaleCachedUpdates(fileName);

    // Dedupe: reuse existing verified installer in %TEMP% without downloading a second copy!
    if (fs.existsSync(cachedFile)) {
      try {
        const stat = fs.statSync(cachedFile);
        if (stat.size > 10 * 1024 * 1024) {
          let valid = true;
          if (expectedSha256) {
            const existingHash = await computeFileSha256(cachedFile);
            valid = existingHash === expectedSha256.trim().toLowerCase();
          }
          if (valid) {
            this.pendingInstall = {
              version: this.release.version,
              filePath: cachedFile,
              isPortable,
              portableTargetExe: portableExe,
            };
            this.setState({ status: 'ready', progress: 100, error: null });
            this.scheduleInstallWithGrace(isManual);
            return { ok: true };
          }
        }
      } catch {
        // Fall through and re-download cleanly
      }
      try { fs.unlinkSync(cachedFile); } catch {}
    }

    this.setState({ status: 'downloading', progress: 0, error: null });

    try {
      await session.defaultSession.forceReloadProxyConfig().catch(() => {});
      const candidates = await this.buildDownloadCandidates(downloadUrl, Boolean(expectedSha256));
      let lastErr: unknown = null;
      let downloadedOk = false;

      for (const candidateUrl of candidates) {
        try {
          try {
            if (fs.existsSync(partFile)) fs.unlinkSync(partFile);
          } catch {}
          this.setState({ progress: 0 });
          await this.downloadFileMultiPart(candidateUrl, partFile);

          if (expectedSha256) {
            const actualHash = await computeFileSha256(partFile);
            if (expectedSha256.trim().toLowerCase() !== actualHash) {
              try { fs.unlinkSync(partFile); } catch {}
              throw new Error('SHA-256 verification failed');
            }
          }
          downloadedOk = true;
          break;
        } catch (err) {
          lastErr = err;
          try {
            if (fs.existsSync(partFile)) fs.unlinkSync(partFile);
          } catch {}
        }
      }

      if (!downloadedOk) {
        throw lastErr instanceof Error ? lastErr : new Error('All download sources failed');
      }

      // Atomically commit verified installer to deterministic cache path
      try {
        if (fs.existsSync(cachedFile)) fs.unlinkSync(cachedFile);
      } catch {}
      fs.renameSync(partFile, cachedFile);

      this.pendingInstall = {
        version: this.release.version,
        filePath: cachedFile,
        isPortable,
        portableTargetExe: portableExe,
      };

      this.setState({ status: 'ready', progress: 100, error: null });
      this.scheduleInstallWithGrace(isManual);
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      try {
        if (fs.existsSync(partFile)) fs.unlinkSync(partFile);
      } catch {}
      this.setState({ status: 'error', error: msg, progress: 0 });
      return { ok: false, error: msg };
    }
  }

  /**
   * Builds ordered download URL candidates:
   * - Only uses community GitHub mirror prefixes when an official GitHub SHA-256 digest is available
   *   (guarantees 100% cryptographic integrity even over third-party mirrors).
   * - Hot-loads optional `mirrorPrefixes` from pages.dev/version.json (3.5s cap) before built-in defaults.
   * - Always keeps the official GitHub direct URL as the final fallback.
   */
  private async buildDownloadCandidates(
    officialUrl: string,
    hasOfficialSha256: boolean
  ): Promise<string[]> {
    if (!hasOfficialSha256 || !/^https:\/\/github\.com\//i.test(officialUrl)) {
      return [officialUrl];
    }

    const remotePrefixes: string[] = [];
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3500);
      const res = await net.fetch(FALLBACK_MANIFEST_URL, {
        signal: ctrl.signal,
        headers: { 'User-Agent': `Wallpaper++/${app.getVersion()}` },
      });
      clearTimeout(t);
      if (res.ok) {
        const data = (await res.json()) as { mirrorPrefixes?: unknown };
        if (Array.isArray(data?.mirrorPrefixes)) {
          for (const raw of data.mirrorPrefixes) {
            if (typeof raw === 'string' && /^https:\/\/[a-z0-9.-]+/i.test(raw.trim())) {
              const norm = raw.trim().replace(/\/+$/, '') + '/';
              remotePrefixes.push(norm);
            }
          }
        }
      }
    } catch {
      // Ignore hot-config fetch errors and use built-in defaults
    }

    const mergedPrefixes = Array.from(new Set([...remotePrefixes, ...DEFAULT_MIRROR_PREFIXES]));
    return [...mergedPrefixes.map((p) => `${p}${officialUrl}`), officialUrl];
  }

  /**
   * Concurrent multi-connection HTTP Range downloader (6 parallel chunks with per-chunk resume retry).
   * Seamlessly falls back to single-stream download if server does not support Range requests.
   */
  private async downloadFileMultiPart(downloadUrl: string, partFile: string): Promise<void> {
    const ua = `Wallpaper++/${app.getVersion()}`;
    let resolvedUrl = downloadUrl;
    let totalBytes = 0;
    let supportsRange = false;

    try {
      const probeCtrl = new AbortController();
      const probeTimeout = setTimeout(() => probeCtrl.abort(), 15000);
      const probeRes = await net.fetch(downloadUrl, {
        redirect: 'follow',
        signal: probeCtrl.signal,
        headers: { 'User-Agent': ua, Range: 'bytes=0-0' },
      });
      clearTimeout(probeTimeout);
      if (probeRes.url) resolvedUrl = probeRes.url;
      if (probeRes.status === 206) {
        const cr = probeRes.headers.get('content-range') || '';
        const m = /\/(\d+)$/.exec(cr);
        if (m) {
          totalBytes = parseInt(m[1], 10) || 0;
          supportsRange = totalBytes >= MIN_CHUNKED_BYTES;
        }
      }
      void probeRes.body?.cancel().catch(() => {});
    } catch {
      supportsRange = false;
    }

    if (!supportsRange || totalBytes <= 0) {
      await this.downloadFileSingleStream(resolvedUrl, partFile);
      return;
    }

    const fh = await fs.promises.open(partFile, 'w');
    try {
      await fh.truncate(totalBytes);
      const chunkCount = CONCURRENT_CHUNKS;
      const chunkSize = Math.ceil(totalBytes / chunkCount);
      let received = 0;
      let lastReported = -1;

      const reportProgress = (delta: number) => {
        received += delta;
        const pct = Math.min(99, Math.floor((received / totalBytes) * 100));
        if (pct !== lastReported) {
          lastReported = pct;
          this.setState({ progress: pct });
        }
      };

      const downloadRange = async (rangeStart: number, rangeEnd: number): Promise<void> => {
        let cursor = rangeStart;
        for (let attempt = 0; attempt <= CHUNK_MAX_RETRIES; attempt++) {
          try {
            const res = await net.fetch(resolvedUrl, {
              redirect: 'follow',
              headers: {
                'User-Agent': ua,
                Range: `bytes=${cursor}-${rangeEnd}`,
              },
            });
            if (res.status !== 206 || !res.body) {
              throw new Error(`Chunk HTTP ${res.status}`);
            }
            const reader = res.body.getReader();
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              const buf = Buffer.from(value);
              const remaining = rangeEnd - cursor + 1;
              const writeLen = Math.min(buf.length, remaining);
              if (writeLen > 0) {
                await fh.write(buf, 0, writeLen, cursor);
                cursor += writeLen;
                reportProgress(writeLen);
              }
              if (cursor > rangeEnd) {
                void reader.cancel().catch(() => {});
                break;
              }
            }
            if (cursor > rangeEnd) return;
            throw new Error('Chunk truncated before end');
          } catch (err) {
            if (attempt >= CHUNK_MAX_RETRIES) throw err;
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
          }
        }
      };

      const tasks: Promise<void>[] = [];
      for (let i = 0; i < chunkCount; i++) {
        const start = i * chunkSize;
        if (start >= totalBytes) break;
        const end = Math.min(totalBytes - 1, start + chunkSize - 1);
        tasks.push(downloadRange(start, end));
      }

      await Promise.all(tasks);
    } finally {
      await fh.close().catch(() => {});
    }
  }

  private async downloadFileSingleStream(downloadUrl: string, partFile: string): Promise<void> {
    const res = await net.fetch(downloadUrl, {
      redirect: 'follow',
      headers: { 'User-Agent': `Wallpaper++/${app.getVersion()}` },
    });
    if (!res.ok || !res.body) {
      throw new Error(`Download failed: HTTP ${res.status}`);
    }

    const total = parseInt(res.headers.get('content-length') || '0', 10) || 0;
    const out = fs.createWriteStream(partFile);
    const reader = res.body.getReader();

    let received = 0;
    let lastReported = -1;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const buf = Buffer.from(value);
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
  }

  private scheduleInstallWithGrace(isManual: boolean): void {
    if (!this.pendingInstall || this.installSpawned) return;
    this.cancelGraceTimer();

    // Never interrupt while user is actively watching a video or viewing an image
    if (!isManual && this.viewingMedia) {
      this.setState({ status: 'ready', progress: 100 });
      return;
    }

    const delayMs = isManual ? 300 : GRACE_RESTART_DELAY_MS;
    this.graceTimer = setTimeout(() => {
      this.graceTimer = null;
      if (!this.pendingInstall || this.installSpawned) return;
      if (!isManual && this.viewingMedia) {
        // User entered Player during the grace window; defer cleanly
        this.setState({ status: 'ready', progress: 100 });
        return;
      }
      this.setState({ status: 'installing', progress: 100 });
      this.spawnSilentInstaller(this.pendingInstall, true);
      this.onBeforeInstallQuit();
      setTimeout(() => {
        app.quit();
      }, 220);
    }, delayMs);
  }

  private spawnSilentInstaller(pending: PendingInstall, relaunchAfter: boolean): void {
    if (this.installSpawned) return;
    this.installSpawned = true;

    if (pending.isPortable) {
      this.launchPortableSilentSwap(pending.filePath, pending.portableTargetExe, relaunchAfter);
    } else {
      this.launchNsisSilentUpgrade(pending.filePath, relaunchAfter);
    }
  }

  /**
   * Portable silent swap via minimal cmd batch (zero PowerShell / zero VBS to avoid AV false positives).
   */
  private launchPortableSilentSwap(
    downloadedExe: string,
    targetExe: string,
    relaunchAfter: boolean
  ): void {
    const batPath = path.join(os.tmpdir(), `wpp-swap-${Date.now()}.cmd`);
    const lines = [
      '@echo off',
      'setlocal',
      `set "SRC=${downloadedExe}"`,
      `set "DST=${targetExe}"`,
      'for /L %%i in (1,1,40) do (',
      '  move /Y "%SRC%" "%DST%" >nul 2>&1 && goto done',
      '  ping -n 2 127.0.0.1 >nul',
      ')',
      ':done',
      relaunchAfter ? 'start "" "%DST%" --updated' : '',
      'del /F /Q "%~f0" >nul 2>&1',
    ].filter(Boolean);

    fs.writeFileSync(batPath, lines.join('\r\n') + '\r\n', 'utf8');
    const comspec = process.env.ComSpec || 'cmd.exe';
    const child = spawn(comspec, ['/d', '/c', batPath], {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
  }

  /**
   * Native NSIS silent upgrade (same mechanism as official electron-updater):
   * Spawns Setup.exe directly with `--updated /S [--force-run]` — ZERO PowerShell, ZERO VBS, ZERO cmd.
   * NSIS natively waits for the running app to exit, reads InstallLocation from registry, upgrades in place,
   * and relaunches `Wallpaper++.exe --updated` (which then cleans up the cached %TEMP% installer).
   */
  private launchNsisSilentUpgrade(setupExe: string, relaunchAfter: boolean): void {
    const args = ['--updated', '/S'];
    if (relaunchAfter) {
      args.push('--force-run');
    }
    const child = spawn(setupExe, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
  }
}
