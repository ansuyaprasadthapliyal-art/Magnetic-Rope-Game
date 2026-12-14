import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/**
 * Zero-asset procedural Web Audio SFX + Haptic feedback helper.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  public muted = false;
  public hapticsEnabled = true;

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  playDrop(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.08);

    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  playSnap(clusterCount = 2): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Sharp metallic click + resonant ring
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 620 + Math.min(clusterCount, 6) * 80;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.14);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  playVictory(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const now = ctx.currentTime + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.28);
    });
  }
}

export const soundEngine = new SoundEngine();

export function triggerHaptic(kind: 'LIGHT' | 'SNAP' | 'WIN'): void {
  if (!soundEngine.hapticsEnabled) return;
  try {
    if (kind === 'LIGHT') {
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => navigator.vibrate?.(12));
    } else if (kind === 'SNAP') {
      void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => navigator.vibrate?.([25, 30, 45]));
    } else if (kind === 'WIN') {
      void Haptics.notification({ type: NotificationType.Success }).catch(() =>
        navigator.vibrate?.([30, 40, 30, 40, 80])
      );
    }
  } catch {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      if (kind === 'LIGHT') navigator.vibrate(12);
      else if (kind === 'SNAP') navigator.vibrate([25, 30, 45]);
      else if (kind === 'WIN') navigator.vibrate([30, 40, 30, 40, 80]);
    }
  }
}
