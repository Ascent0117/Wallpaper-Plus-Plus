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
const OFFICIAL_RELAY_BASE = 'https://wallpaper-plus-plus.pages.dev/dl';
const PERIODIC_CHECK_MS = 4 * 60 * 60 * 1000; // 4 hours
const GRACE_RESTART_DELAY_MS = 2500;
const CONCURRENT_CHUNKS = 6;
const MIN_CHUNKED_BYTES = 8 * 1024 * 1024;
const MIN_VALID_EXE_BYTES = 15 * 1024 * 1024;
const CHUNK_MAX_RETRIES = 2;
const PROBE_BYTES = 65536; // 64KB real throughput probe weeds out header-only stalling mirrors
const PROBE_TIMEOUT_MS = 5500;
const CONNECT_TIMEOUT_MS = 8000;
const STALL_TIMEOUT_MS = 9000;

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
  private activeDownloadCtrl: AbortController | null = null;
  private downloadCanceled = false;
  private activePartFile: string | null = null;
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
    this.downloadCanceled = true;
    this.activeDownloadCtrl?.abort();
    this.activeDownloadCtrl = null;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public cancelDownload(): UpdateState {
    if (this.state.status !== 'downloading') {
      return this.getState();
    }
    this.downloadCanceled = true;
    this.cancelGraceTimer();
    this.activeDownloadCtrl?.abort();
    this.activeDownloadCtrl = null;
    if (this.activePartFile) {
      try {
        if (fs.existsSync(this.activePartFile)) fs.unlinkSync(this.activePartFile);
      } catch {}
      this.activePartFile = null;
    }
    this.setState({
      status: this.release ? 'available' : 'idle',
      progress: 0,
      error: null,
    });
    return this.getState();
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
      const timeout = setTimeout(() => controller.abort(), 7000);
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
      const timeout = setTimeout(() => controller.abort(), 7000);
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
    const timeout = setTimeout(() => controller.abort(), 12000);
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
      sha256?: { setup?: string; portable?: string };
    };
    const ver = (manifest.version || '').replace(/^v/i, '').trim();
    if (!ver) {
      throw new Error('Unable to resolve latest release version');
    }
    const cleanHex = (v?: string) =>
      typeof v === 'string' && /^[a-fA-F0-9]{64}$/.test(v.trim()) ? v.trim().toLowerCase() : undefined;
    return {
      version: ver,
      releaseNotes: manifest.releaseNotes,
      setupUrl: manifest.setupUrl,
      portableUrl: manifest.portableUrl,
      releasePageUrl: manifest.releasePageUrl || GITHUB_LATEST_WEB,
      sha256: manifest.sha256
        ? {
            setup: cleanHex(manifest.sha256.setup),
            portable: cleanHex(manifest.sha256.portable),
          }
        : undefined,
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
        } else if (isBackground && this.notifiedVersion !== latest) {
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

    this.downloadCanceled = false;
    this.activePartFile = partFile;
    const masterCtrl = new AbortController();
    this.activeDownloadCtrl = masterCtrl;
    this.setState({ status: 'downloading', progress: 0, error: null });

    const cleanupPart = () => {
      try {
        if (fs.existsSync(partFile)) fs.unlinkSync(partFile);
      } catch {}
    };

    try {
      const ua = `Wallpaper++/${app.getVersion()}`;
      let lastErr: unknown = null;
      let downloadedOk = false;

      // Up to 2 rounds: if user toggles/switches proxy mid-download, Round 2 reloads proxy & re-races routes
      for (let round = 0; round < 2 && !downloadedOk; round++) {
        if (this.downloadCanceled || masterCtrl.signal.aborted) break;
        await session.defaultSession.forceReloadProxyConfig().catch(() => {});
        const rawCandidates = await this.buildDownloadCandidates(downloadUrl, masterCtrl.signal);
        if (this.downloadCanceled || masterCtrl.signal.aborted) break;

        const ordered = await this.raceDownloadCandidates(rawCandidates, ua, masterCtrl.signal);
        for (const candidate of ordered) {
          if (this.downloadCanceled || masterCtrl.signal.aborted) break;
          try {
            cleanupPart();
            this.setState({ progress: 0 });
            await this.downloadFileMultiPart(candidate, partFile, ua, masterCtrl.signal);

            if (this.downloadCanceled || masterCtrl.signal.aborted) break;
            await this.verifyDownloadedExecutable(partFile, expectedSha256);
            downloadedOk = true;
            break;
          } catch (err) {
            if (this.downloadCanceled || masterCtrl.signal.aborted) break;
            lastErr = err;
            cleanupPart();
            // Reload proxy before trying the next candidate in case user toggled Clash/v2rayN mid-download
            await session.defaultSession.forceReloadProxyConfig().catch(() => {});
          }
        }

        if (!downloadedOk && round === 0 && !this.downloadCanceled && !masterCtrl.signal.aborted) {
          await this.abortableSleep(500, masterCtrl.signal).catch(() => {});
        }
      }

      if (this.downloadCanceled || masterCtrl.signal.aborted) {
        cleanupPart();
        this.activeDownloadCtrl = null;
        this.activePartFile = null;
        this.setState({
          status: this.release ? 'available' : 'idle',
          progress: 0,
          error: null,
        });
        return { ok: false, error: 'Canceled' };
      }

      if (!downloadedOk) {
        throw lastErr instanceof Error ? lastErr : new Error('All download sources failed');
      }

      // Atomically commit verified installer to deterministic cache path
      try {
        if (fs.existsSync(cachedFile)) fs.unlinkSync(cachedFile);
      } catch {}
      fs.renameSync(partFile, cachedFile);
      this.activeDownloadCtrl = null;
      this.activePartFile = null;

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
      cleanupPart();
      this.activeDownloadCtrl = null;
      this.activePartFile = null;
      if (this.downloadCanceled || masterCtrl.signal.aborted) {
        this.setState({
          status: this.release ? 'available' : 'idle',
          progress: 0,
          error: null,
        });
        return { ok: false, error: 'Canceled' };
      }
      const msg = err instanceof Error ? err.message : String(err);
      this.setState({ status: 'error', error: msg, progress: 0 });
      return { ok: false, error: msg };
    }
  }

  private async verifyDownloadedExecutable(
    filePath: string,
    expectedSha256?: string
  ): Promise<void> {
    const stat = await fs.promises.stat(filePath);
    if (stat.size < MIN_VALID_EXE_BYTES) {
      throw new Error(`Installer file too small (${stat.size} bytes)`);
    }
    const fh = await fs.promises.open(filePath, 'r');
    try {
      const magic = Buffer.alloc(2);
      await fh.read(magic, 0, 2, 0);
      if (magic[0] !== 0x4d || magic[1] !== 0x5a) {
        throw new Error('Invalid Windows PE executable header');
      }
    } finally {
      await fh.close().catch(() => {});
    }
    if (expectedSha256) {
      const actualHash = await computeFileSha256(filePath);
      if (expectedSha256.trim().toLowerCase() !== actualHash) {
        throw new Error('SHA-256 verification failed');
      }
    }
  }

  private abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(new Error('Aborted'));
        return;
      }
      const onAbort = () => {
        clearTimeout(t);
        reject(new Error('Aborted'));
      };
      const t = setTimeout(() => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      }, ms);
      signal.addEventListener('abort', onAbort, { once: true });
    });
  }

  /**
   * Builds ordered official download URL candidates (zero third-party community mirrors):
   * - Always pairs official GitHub Direct AND our dedicated Cloudflare Pages `/dl/` relay so
   *   parallel 64KB racing picks whichever is faster, and 9s stall failover seamlessly switches
   *   between them (even when the user toggles a proxy mid-download).
   * - Still honors optional hot-pushed `mirrorPrefixes` from pages.dev/version.json if ever needed.
   */
  private async buildDownloadCandidates(
    rawUrl: string,
    parentSignal: AbortSignal
  ): Promise<string[]> {
    const githubMatch = new RegExp(
      `^https://github\\.com/${REPO_OWNER}/${REPO_NAME}/releases/download/(v[0-9]+(?:\\.[0-9]+)*)/([^/?#]+)$`,
      'i'
    ).exec(rawUrl);
    const relayMatch =
      /^https:\/\/wallpaper-plus-plus\.pages\.dev\/dl\/(v[0-9]+(?:\.[0-9]+)*)\/([^/?#]+)$/i.exec(
        rawUrl
      );
    const matched = githubMatch || relayMatch;
    if (!matched) {
      return [rawUrl];
    }

    const tag = matched[1];
    const fileName = matched[2];
    const githubDirectUrl = `https://github.com/${REPO_OWNER}/${REPO_NAME}/releases/download/${tag}/${fileName}`;
    const officialRelayUrl = `${OFFICIAL_RELAY_BASE}/${tag}/${fileName}`;

    const extraUrls: string[] = [];
    try {
      const ctrl = new AbortController();
      const onParentAbort = () => ctrl.abort();
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
      const t = setTimeout(() => ctrl.abort(), 3000);
      try {
        const res = await net.fetch(FALLBACK_MANIFEST_URL, {
          signal: ctrl.signal,
          headers: { 'User-Agent': `Wallpaper++/${app.getVersion()}` },
        });
        if (res.ok) {
          const data = (await res.json()) as { mirrorPrefixes?: unknown };
          if (Array.isArray(data?.mirrorPrefixes)) {
            for (const raw of data.mirrorPrefixes) {
              if (typeof raw === 'string' && /^https:\/\/[a-z0-9.-]+/i.test(raw.trim())) {
                const norm = raw.trim().replace(/\/+$/, '') + '/';
                extraUrls.push(`${norm}${githubDirectUrl}`);
              }
            }
          }
        }
      } finally {
        clearTimeout(t);
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    } catch {
      // Ignore hot-config fetch errors
    }

    return Array.from(new Set([githubDirectUrl, officialRelayUrl, ...extraUrls]));
  }

  private async raceDownloadCandidates(
    candidates: string[],
    ua: string,
    parentSignal: AbortSignal
  ): Promise<Array<{ url: string; totalBytes: number; supportsRange: boolean }>> {
    interface ProbedRoute {
      url: string;
      resolvedUrl: string;
      totalBytes: number;
      supportsRange: boolean;
      scoreBytesPerSec: number;
    }

    const probeOne = async (rawUrl: string): Promise<ProbedRoute | null> => {
      const ctrl = new AbortController();
      const onParentAbort = () => ctrl.abort();
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
      const timer = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
      const started = Date.now();
      try {
        const res = await net.fetch(rawUrl, {
          redirect: 'follow',
          signal: ctrl.signal,
          headers: { 'User-Agent': ua, Range: `bytes=0-${PROBE_BYTES - 1}` },
        });
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('text/html') || (res.status !== 206 && res.status !== 200)) {
          void res.body?.cancel().catch(() => {});
          return null;
        }
        let totalBytes = 0;
        let supportsRange = false;
        if (res.status === 206) {
          const cr = res.headers.get('content-range') || '';
          const m = /\/(\d+)$/.exec(cr);
          if (m) {
            totalBytes = parseInt(m[1], 10) || 0;
            supportsRange = totalBytes >= MIN_CHUNKED_BYTES;
          }
        } else {
          totalBytes = parseInt(res.headers.get('content-length') || '0', 10) || 0;
        }
        if (totalBytes > 0 && totalBytes < MIN_VALID_EXE_BYTES) {
          void res.body?.cancel().catch(() => {});
          return null;
        }
        // Read up to 64KB to verify 'MZ' PE magic AND real body throughput (rejects routes that hang after headers)
        let bytesRead = 0;
        if (res.body) {
          const reader = res.body.getReader();
          const magic = new Uint8Array(2);
          let magicCount = 0;
          try {
            while (bytesRead < PROBE_BYTES) {
              const { done, value } = await reader.read();
              if (done || !value) break;
              if (magicCount < 2) {
                const take = Math.min(2 - magicCount, value.length);
                for (let i = 0; i < take; i++) {
                  magic[magicCount + i] = value[i];
                }
                magicCount += take;
              }
              bytesRead += value.length;
            }
          } finally {
            void reader.cancel().catch(() => {});
          }
          if (magicCount < 2 || magic[0] !== 0x4d || magic[1] !== 0x5a || bytesRead < 16384) {
            return null;
          }
        }
        const elapsedSec = Math.max(0.05, (Date.now() - started) / 1000);
        return {
          url: rawUrl,
          resolvedUrl: res.url || rawUrl,
          totalBytes,
          supportsRange,
          scoreBytesPerSec: bytesRead / elapsedSec,
        };
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    };

    const winners: ProbedRoute[] = [];
    const settled = await new Promise<ProbedRoute[]>((resolve) => {
      let remaining = candidates.length;
      let graceTimer: NodeJS.Timeout | null = null;
      let finished = false;

      const finish = () => {
        if (finished) return;
        finished = true;
        if (graceTimer) clearTimeout(graceTimer);
        parentSignal.removeEventListener('abort', onAbort);
        resolve(winners);
      };

      const onAbort = () => finish();
      parentSignal.addEventListener('abort', onAbort, { once: true });

      if (remaining === 0) {
        finish();
        return;
      }

      for (const c of candidates) {
        void probeOne(c).then((res) => {
          remaining--;
          if (res) {
            winners.push(res);
            // Wait up to 900ms after first 64KB winner so higher-throughput routes can overtake slow low-TTFB mirrors
            if (!graceTimer && remaining > 0) {
              graceTimer = setTimeout(finish, 900);
            }
          }
          if (remaining <= 0) {
            finish();
          }
        });
      }
    });

    settled.sort((a, b) => b.scoreBytesPerSec - a.scoreBytesPerSec);
    const seen = new Set<string>();
    const ordered: Array<{ url: string; totalBytes: number; supportsRange: boolean }> = [];
    for (const w of settled) {
      seen.add(w.url);
      ordered.push({
        url: w.resolvedUrl,
        totalBytes: w.totalBytes,
        supportsRange: w.supportsRange,
      });
    }
    for (const raw of candidates) {
      if (!seen.has(raw)) {
        ordered.push({ url: raw, totalBytes: 0, supportsRange: false });
      }
    }
    return ordered;
  }

  private async readChunkWithStallTimeout(
    reader: {
      read: () => Promise<{ done: boolean; value?: Uint8Array }>;
      cancel: () => Promise<void>;
    },
    timeoutMs: number,
    signal: AbortSignal
  ): Promise<{ done: boolean; value?: Uint8Array }> {
    if (signal.aborted) {
      void reader.cancel().catch(() => {});
      throw new Error('Download aborted');
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener('abort', onAbort);
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        void reader.cancel().catch(() => {});
        reject(new Error('Download aborted'));
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        void reader.cancel().catch(() => {});
        reject(new Error('Download stalled'));
      }, timeoutMs);
      signal.addEventListener('abort', onAbort, { once: true });
      reader.read().then(
        (res) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(res);
        },
        (err) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        }
      );
    });
  }

  /**
   * Concurrent multi-connection HTTP Range downloader (6 parallel chunks with stall watchdog & resume retry).
   * Seamlessly falls back to single-stream download if server does not support Range requests.
   */
  private async downloadFileMultiPart(
    candidate: { url: string; totalBytes: number; supportsRange: boolean },
    partFile: string,
    ua: string,
    parentSignal: AbortSignal
  ): Promise<void> {
    let resolvedUrl = candidate.url;
    let totalBytes = candidate.totalBytes;
    let supportsRange = candidate.supportsRange;

    if (!supportsRange || totalBytes <= 0) {
      const probeCtrl = new AbortController();
      const onParentAbort = () => probeCtrl.abort();
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
      const probeTimeout = setTimeout(() => probeCtrl.abort(), CONNECT_TIMEOUT_MS);
      try {
        const probeRes = await net.fetch(resolvedUrl, {
          redirect: 'follow',
          signal: probeCtrl.signal,
          headers: { 'User-Agent': ua, Range: 'bytes=0-0' },
        });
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
      } finally {
        clearTimeout(probeTimeout);
        parentSignal.removeEventListener('abort', onParentAbort);
      }
    }

    if (parentSignal.aborted) throw new Error('Download aborted');

    if (!supportsRange || totalBytes <= 0) {
      await this.downloadFileSingleStream(resolvedUrl, partFile, ua, parentSignal);
      return;
    }

    // Route-scoped abort controller: if any chunk stalls permanently, abort all sibling chunks immediately
    const routeCtrl = new AbortController();
    const onParentAbort = () => routeCtrl.abort();
    parentSignal.addEventListener('abort', onParentAbort, { once: true });

    const fh = await fs.promises.open(partFile, 'w');
    let lastActivityAt = Date.now();
    // Global route stall watchdog: if total progress across all chunks stops for STALL_TIMEOUT_MS, switch route
    const routeWatchdog = setInterval(() => {
      if (Date.now() - lastActivityAt > STALL_TIMEOUT_MS) {
        routeCtrl.abort();
      }
    }, 1500);

    try {
      await fh.truncate(totalBytes);
      const chunkCount = CONCURRENT_CHUNKS;
      const chunkSize = Math.ceil(totalBytes / chunkCount);
      let received = 0;
      let lastReported = -1;

      const reportProgress = (delta: number) => {
        lastActivityAt = Date.now();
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
          if (routeCtrl.signal.aborted) throw new Error('Route aborted');
          const reqCtrl = new AbortController();
          const onRouteAbort = () => reqCtrl.abort();
          routeCtrl.signal.addEventListener('abort', onRouteAbort, { once: true });
          const connectTimer = setTimeout(() => reqCtrl.abort(), CONNECT_TIMEOUT_MS);
          try {
            const res = await net.fetch(resolvedUrl, {
              redirect: 'follow',
              signal: reqCtrl.signal,
              headers: {
                'User-Agent': ua,
                Range: `bytes=${cursor}-${rangeEnd}`,
              },
            });
            clearTimeout(connectTimer);
            if (res.status !== 206 || !res.body) {
              void res.body?.cancel().catch(() => {});
              throw new Error(`Chunk HTTP ${res.status}`);
            }
            const reader = res.body.getReader();
            while (true) {
              const { done, value } = await this.readChunkWithStallTimeout(
                reader,
                STALL_TIMEOUT_MS,
                reqCtrl.signal
              );
              if (done || !value) break;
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
            clearTimeout(connectTimer);
            if (routeCtrl.signal.aborted || attempt >= CHUNK_MAX_RETRIES) {
              routeCtrl.abort();
              throw err;
            }
            await this.abortableSleep(450 * (attempt + 1), routeCtrl.signal);
          } finally {
            routeCtrl.signal.removeEventListener('abort', onRouteAbort);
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
      clearInterval(routeWatchdog);
      parentSignal.removeEventListener('abort', onParentAbort);
      await fh.close().catch(() => {});
    }
  }

  private async downloadFileSingleStream(
    downloadUrl: string,
    partFile: string,
    ua: string,
    parentSignal: AbortSignal
  ): Promise<void> {
    const reqCtrl = new AbortController();
    const onParentAbort = () => reqCtrl.abort();
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
    const connectTimer = setTimeout(() => reqCtrl.abort(), CONNECT_TIMEOUT_MS);

    let out: fs.WriteStream | null = null;
    try {
      const res = await net.fetch(downloadUrl, {
        redirect: 'follow',
        signal: reqCtrl.signal,
        headers: { 'User-Agent': ua },
      });
      clearTimeout(connectTimer);

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !res.body || ct.includes('text/html')) {
        void res.body?.cancel().catch(() => {});
        throw new Error(`Download failed: HTTP ${res.status}`);
      }

      const total = parseInt(res.headers.get('content-length') || '0', 10) || 0;
      out = fs.createWriteStream(partFile);
      const reader = res.body.getReader();

      let received = 0;
      let lastReported = -1;

      while (true) {
        const { done, value } = await this.readChunkWithStallTimeout(
          reader,
          STALL_TIMEOUT_MS,
          reqCtrl.signal
        );
        if (done || !value) break;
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

      const streamToFinish = out;
      await new Promise<void>((resolve, reject) => {
        streamToFinish.on('finish', resolve);
        streamToFinish.on('error', reject);
        streamToFinish.end();
      });
      out = null;
    } finally {
      clearTimeout(connectTimer);
      parentSignal.removeEventListener('abort', onParentAbort);
      if (out) {
        try {
          out.destroy();
        } catch {}
      }
    }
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
