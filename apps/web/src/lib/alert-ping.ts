export function playAlertPing(severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO' = 'HIGH'): void {
  if (typeof window === 'undefined') return;

  if (severity === 'CRITICAL' && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate([140, 60, 140]);
    } catch {
      // Vibration optional on unsupported devices
    }
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    function chime(startOffset: number, freqHz: number, durationSec: number, gainPeak: number) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = severity === 'CRITICAL' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freqHz, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + durationSec + 0.02);
    }

    if (severity === 'CRITICAL') {
      chime(0, 880, 0.16, 0.18);
      chime(0.18, 1046.5, 0.22, 0.2);
      chime(0.45, 880, 0.16, 0.16);
      chime(0.63, 1174.66, 0.26, 0.2);
    } else {
      chime(0, 740, 0.16, 0.14);
      chime(0.19, 987.77, 0.22, 0.16);
    }

    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 1200);
  } catch {
    // Ignore autoplay restriction until user interacts with UI
  }
}
