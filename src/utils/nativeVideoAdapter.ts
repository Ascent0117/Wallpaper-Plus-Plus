/**
 * Lightweight HTMLVideoElement-compatible adapter backed by Windows Media Foundation
 * (build/wpp-media-engine.dll). Lets PlayerPage reuse 100% of its gesture, scrubbing,
 * subtitle, mini-window, and keyboard logic while delegating decoding & D3D11 SwapChain
 * presentation directly to Windows' native media engine (zero Chromium BeginFrame drops).
 */
export interface NativeVideoCallbacks {
  onLoadedMetadata?: (duration: number) => void;
  onFirstFrame?: () => void;
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onSeeked?: () => void;
  onError?: (code: number) => void;
}

export class NativeVideoAdapter {
  private lastCt = 0;
  private lastPollTs = performance.now();
  private _duration = 0;
  private _paused = true;
  private _seeking = false;
  private _ended = false;
  private _volume = 1;
  private _muted = false;
  private _rate = 1;
  private _loop = false;
  private _readyState = 0;
  private _loadedMetaFired = false;
  private _firstFrameFired = false;
  private _errorFired = false;
  private pollTimer: number | null = null;
  private seekGraceUntil = 0;
  private pauseGraceUntil = 0;
  private disposed = false;
  private cbs: NativeVideoCallbacks;

  public readonly buffered = {
    length: 0,
    start: () => 0,
    end: () => 0,
  };

  constructor(callbacks: NativeVideoCallbacks) {
    this.cbs = callbacks;
  }

  public setCallbacks(callbacks: NativeVideoCallbacks): void {
    this.cbs = callbacks;
  }

  public get currentTime(): number {
    if (this._paused || this._seeking || this._ended) {
      return this.lastCt;
    }
    const elapsed = Math.max(0, (performance.now() - this.lastPollTs) / 1000);
    const est = this.lastCt + elapsed * this._rate;
    if (this._duration > 0) {
      return this._loop ? est % this._duration : Math.min(this._duration, est);
    }
    return est;
  }

  public set currentTime(val: number) {
    const safe = Number.isFinite(val) && val >= 0 ? val : 0;
    const clamped = this._duration > 0 ? Math.min(this._duration, safe) : safe;
    this.lastCt = clamped;
    this.lastPollTs = performance.now();
    this._seeking = true;
    this._ended = false;
    this.seekGraceUntil = performance.now() + 450;
    void window.wpp?.nativeVideo?.seek(clamped);
  }

  public get duration(): number {
    return this._duration;
  }

  public get paused(): boolean {
    return this._paused;
  }

  public get seeking(): boolean {
    return this._seeking;
  }

  public get ended(): boolean {
    return this._ended;
  }

  public get readyState(): number {
    return this._readyState;
  }

  public get volume(): number {
    return this._volume;
  }

  public set volume(v: number) {
    const next = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1));
    if (Math.abs(next - this._volume) < 0.001) return;
    this._volume = next;
    void window.wpp?.nativeVideo?.setVolume({ volume: this._volume, muted: this._muted });
  }

  public get muted(): boolean {
    return this._muted;
  }

  public set muted(m: boolean) {
    const next = Boolean(m);
    if (next === this._muted) return;
    this._muted = next;
    void window.wpp?.nativeVideo?.setVolume({ volume: this._volume, muted: this._muted });
  }

  public get playbackRate(): number {
    return this._rate;
  }

  public set playbackRate(r: number) {
    const next = Number.isFinite(r) && r > 0 ? r : 1;
    if (Math.abs(next - this._rate) < 0.001) return;
    this.lastCt = this.currentTime;
    this.lastPollTs = performance.now();
    this._rate = next;
    void window.wpp?.nativeVideo?.setRate(next);
  }

  public setLoop(loop: boolean): void {
    const next = Boolean(loop);
    if (next === this._loop) return;
    this._loop = next;
    void window.wpp?.nativeVideo?.setLoop(next);
  }

  public play(): Promise<void> {
    this.lastCt = this.currentTime;
    this.lastPollTs = performance.now();
    this._paused = false;
    this._ended = false;
    this.pauseGraceUntil = performance.now() + 260;
    this.cbs.onPlay?.();
    void window.wpp?.nativeVideo?.play();
    return Promise.resolve();
  }

  public pause(): void {
    this.lastCt = this.currentTime;
    this.lastPollTs = performance.now();
    this._paused = true;
    this.pauseGraceUntil = performance.now() + 260;
    this.cbs.onPause?.();
    void window.wpp?.nativeVideo?.pause();
  }

  public resetForNewLoad(opts: {
    autoplay: boolean;
    loop: boolean;
    rate: number;
    volume: number;
    muted: boolean;
  }): void {
    this.lastCt = 0;
    this.lastPollTs = performance.now();
    this._duration = 0;
    this._paused = !opts.autoplay;
    this._seeking = false;
    this._ended = false;
    this._volume = opts.volume;
    this._muted = opts.muted;
    this._rate = opts.rate;
    this._loop = opts.loop;
    this._readyState = 0;
    this._loadedMetaFired = false;
    this._firstFrameFired = false;
    this._errorFired = false;
    this.seekGraceUntil = 0;
    this.pauseGraceUntil = performance.now() + 450;
  }

  public startPolling(): void {
    this.stopPolling();
    this.disposed = false;
    const poll = async () => {
      if (this.disposed) return;
      const st = await window.wpp?.nativeVideo?.getState();
      if (this.disposed) return;
      if (st) {
        const now = performance.now();
        if (st.hasError && !this._errorFired) {
          this._errorFired = true;
          this.cbs.onError?.(st.errorCode || 1);
          return;
        }
        if (st.duration > 0) {
          this._duration = st.duration;
        }
        if ((st.loadedMeta || st.firstFrame || st.duration > 0) && !this._loadedMetaFired) {
          this._loadedMetaFired = true;
          this._readyState = 4;
          this.cbs.onLoadedMetadata?.(this._duration);
        }
        if (
          (st.firstFrame || (st.loadedMeta && st.width > 0 && st.currentTime > 0.02)) &&
          !this._firstFrameFired
        ) {
          this._firstFrameFired = true;
          this.cbs.onFirstFrame?.();
        }

        const wasSeeking = this._seeking;
        if (now >= this.seekGraceUntil) {
          this._seeking = st.seeking;
          this.lastCt = st.currentTime;
          this.lastPollTs = now;
        } else if (!st.seeking && Math.abs(st.currentTime - this.lastCt) < 0.8) {
          this._seeking = false;
          this.lastCt = st.currentTime;
          this.lastPollTs = now;
        }
        if (wasSeeking && !this._seeking) {
          this.cbs.onSeeked?.();
        }

        if (now >= this.pauseGraceUntil) {
          const prevPaused = this._paused;
          this._paused = st.paused;
          if (prevPaused && !st.paused) this.cbs.onPlay?.();
          else if (!prevPaused && st.paused) this.cbs.onPause?.();
        }

        if (st.ended && !this._ended) {
          this._ended = true;
          if (!this._loop) {
            this._paused = true;
            this.cbs.onEnded?.();
          }
        } else if (!st.ended) {
          this._ended = false;
        }
      }
      if (!this.disposed) {
        this.pollTimer = window.setTimeout(() => {
          void poll();
        }, 50);
      }
    };
    void poll();
  }

  public stopPolling(): void {
    this.disposed = true;
    if (this.pollTimer !== null) {
      window.clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
