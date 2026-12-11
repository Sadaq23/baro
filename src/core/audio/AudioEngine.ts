export type EngineState = 'IDLE' | 'PLAYING_NATIVE' | 'RECORDING' | 'PLAYING_USER';

export interface DeliveryMetrics {
  durationSec: number;
  peakLevel: number;
  loudEnough: boolean;
  steadyPace: boolean;
}

export type AudioEngineEvent =
  | { type: 'state'; state: EngineState }
  | { type: 'level'; level: number }
  | { type: 'playbackProgress'; progress: number }
  | { type: 'recorded'; blob: Blob; mimeType: string; metrics: DeliveryMetrics };

class AudioEngineSingleton {
  private state: EngineState = 'IDLE';
  private listeners = new Set<(e: AudioEngineEvent) => void>();
  private player: HTMLAudioElement | null = null;
  private recorder: MediaRecorder | null = null;
  private micStream: MediaStream | null = null;
  private userBlobUrl: string | null = null;
  private lastUserBlob: Blob | null = null;
  private audioCtx: AudioContext | null = null;
  private meterTimer: number | null = null;
  private recordTimer: number | null = null;
  private visBound = false;

  private recordStartedAt = 0;
  private peakLevel = 0;
  private activeFrames = 0;
  private totalFrames = 0;

  private ensureVisibilityGuard() {
    if (this.visBound || typeof document === 'undefined') return;
    this.visBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.stopAll();
    });
  }

  private getPlayer(): HTMLAudioElement {
    if (!this.player) {
      this.player = new Audio();
      this.player.preload = 'auto';
    }
    return this.player;
  }

  private emit(ev: AudioEngineEvent) {
    for (const fn of this.listeners) fn(ev);
  }

  private setState(next: EngineState) {
    this.state = next;
    this.emit({ type: 'state', state: next });
  }

  public getState(): EngineState {
    return this.state;
  }

  public hasUserRecording(): boolean {
    return this.userBlobUrl !== null;
  }

  public getLastRecordingBlob(): Blob | null {
    return this.lastUserBlob;
  }

  public subscribe(fn: (e: AudioEngineEvent) => void): () => void {
    this.listeners.add(fn);
    fn({ type: 'state', state: this.state });
    return () => {
      this.listeners.delete(fn);
    };
  }

  public stopAll(): void {
    if (this.player) {
      this.player.pause();
      this.player.ontimeupdate = null;
      this.player.onended = null;
      this.player.onerror = null;
      this.emit({ type: 'playbackProgress', progress: 0 });
    }
    if (this.recordTimer) {
      clearTimeout(this.recordTimer);
      this.recordTimer = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // Ignore already stopped
      }
    }
    this.releaseMic();
    this.setState('IDLE');
  }

  private releaseMic(): void {
    if (this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    this.emit({ type: 'level', level: 0 });
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  public async playUrl(url: string, rate = 1.0): Promise<void> {
    this.ensureVisibilityGuard();
    this.stopAll();
    const audio = this.getPlayer();
    audio.src = url;
    audio.playbackRate = Math.min(1.5, Math.max(0.5, rate));
    (audio as unknown as { preservesPitch: boolean }).preservesPitch = true;

    this.setState('PLAYING_NATIVE');
    audio.ontimeupdate = () => {
      if (audio.duration > 0) {
        this.emit({ type: 'playbackProgress', progress: audio.currentTime / audio.duration });
      }
    };
    audio.onended = () => this.stopAll();
    audio.onerror = () => this.stopAll();
    await audio.play();
  }

  public async startRecording(maxMs = 12000): Promise<void> {
    this.ensureVisibilityGuard();
    this.stopAll();
    if (this.userBlobUrl) {
      URL.revokeObjectURL(this.userBlobUrl);
      this.userBlobUrl = null;
    }

    this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.recordStartedAt = Date.now();
    this.peakLevel = 0;
    this.activeFrames = 0;
    this.totalFrames = 0;

    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new Ctx();
      const source = this.audioCtx.createMediaStreamSource(this.micStream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      this.meterTimer = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = Math.min(100, Math.round((sum / data.length) * 1.8));
        this.totalFrames += 1;
        if (avg > this.peakLevel) this.peakLevel = avg;
        if (avg > 10) this.activeFrames += 1;
        this.emit({ type: 'level', level: avg });
      }, 65);
    } catch {
      // Safe fallback
    }

    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) =>
      MediaRecorder.isTypeSupported(m)
    );
    const chunks: BlobPart[] = [];
    this.recorder = mime
      ? new MediaRecorder(this.micStream, { mimeType: mime })
      : new MediaRecorder(this.micStream);

    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    this.recorder.onstop = () => {
      const finalMime = this.recorder?.mimeType || 'audio/webm';
      const blob = new Blob(chunks, { type: finalMime });
      this.lastUserBlob = blob;
      this.userBlobUrl = URL.createObjectURL(blob);

      const durationSec = Math.max(0.5, Number(((Date.now() - this.recordStartedAt) / 1000).toFixed(1)));
      const spokenRatio = this.totalFrames > 0 ? this.activeFrames / this.totalFrames : 1;
      const metrics: DeliveryMetrics = {
        durationSec,
        peakLevel: this.peakLevel,
        loudEnough: this.peakLevel === 0 || this.peakLevel >= 14,
        steadyPace: durationSec >= 1.0 && spokenRatio >= 0.25
      };

      this.releaseMic();
      this.setState('IDLE');
      this.emit({ type: 'recorded', blob, mimeType: finalMime, metrics });
    };

    this.recorder.start();
    this.setState('RECORDING');
    this.recordTimer = window.setTimeout(() => this.stopRecording(), maxMs);
  }

  public stopRecording(): void {
    if (this.recordTimer) {
      clearTimeout(this.recordTimer);
      this.recordTimer = null;
    }
    if (this.recorder && this.recorder.state === 'recording') {
      this.recorder.stop();
    } else {
      this.releaseMic();
      this.setState('IDLE');
    }
  }

  public async playUserRecording(): Promise<void> {
    if (!this.userBlobUrl) return;
    this.stopAll();
    const audio = this.getPlayer();
    audio.src = this.userBlobUrl;
    audio.playbackRate = 1.0;
    this.setState('PLAYING_USER');
    audio.onended = () => this.stopAll();
    audio.onerror = () => this.stopAll();
    await audio.play();
  }
}

export const audioEngine = new AudioEngineSingleton();
