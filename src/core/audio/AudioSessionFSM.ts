export type AudioState = 'IDLE' | 'PLAYING_NATIVE' | 'RECORDING' | 'PLAYING_USER';

export interface DeliveryMetrics {
  durationSec: number;
  peakLevel: number; // 0..100
  loudEnough: boolean;
  steadyPace: boolean;
}

export class AudioSessionFSM {
  public state: AudioState = 'IDLE';
  public onLevelChange: ((level: number) => void) | null = null;
  public onDeliveryMeasured: ((metrics: DeliveryMetrics) => void) | null = null;

  private audioEl: HTMLAudioElement | null = null;
  private recorder: MediaRecorder | null = null;
  private micStream: MediaStream | null = null;
  private userBlobUrl: string | null = null;
  private recordTimer: number | null = null;
  private meterTimer: number | null = null;
  private audioCtx: AudioContext | null = null;
  private onStateChange: (s: AudioState) => void;

  private recordStartedAt = 0;
  private peakLevel = 0;
  private activeFrames = 0;
  private totalFrames = 0;

  constructor(onStateChange: (s: AudioState) => void) {
    this.onStateChange = onStateChange;
  }

  private setState(next: AudioState) {
    this.state = next;
    this.onStateChange(next);
  }

  public stopAll(): void {
    if (this.audioEl) {
      this.audioEl.pause();
      this.audioEl.src = '';
      this.audioEl = null;
    }
    if (this.recordTimer) {
      clearTimeout(this.recordTimer);
      this.recordTimer = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
    this.releaseMic();
    this.setState('IDLE');
  }

  private releaseMic(): void {
    if (this.meterTimer) {
      clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
    this.onLevelChange?.(0);
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
  }

  public async playNative(url: string, rate: 1.0 | 0.75 = 1.0): Promise<void> {
    this.stopAll();
    const audio = new Audio(url);
    audio.playbackRate = rate;
    (audio as unknown as { preservesPitch: boolean }).preservesPitch = true;
    this.audioEl = audio;
    this.setState('PLAYING_NATIVE');

    audio.onended = () => this.stopAll();
    audio.onerror = () => this.stopAll();
    await audio.play();
  }

  public async startRecording(maxMs = 12000): Promise<void> {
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

    // Live Web Audio volume meter (100% offline, zero API)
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
        this.onLevelChange?.(avg);
      }, 65);
    } catch {
      // Safe fallback if AudioContext unavailable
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
      const blob = new Blob(chunks, { type: this.recorder?.mimeType || 'audio/webm' });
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
      this.onDeliveryMeasured?.(metrics);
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
    const audio = new Audio(this.userBlobUrl);
    this.audioEl = audio;
    this.setState('PLAYING_USER');
    audio.onended = () => this.stopAll();
    await audio.play();
  }

  public hasUserRecording(): boolean {
    return this.userBlobUrl !== null;
  }

  public dispose(): void {
    this.stopAll();
    if (this.userBlobUrl) {
      URL.revokeObjectURL(this.userBlobUrl);
      this.userBlobUrl = null;
    }
  }
}
