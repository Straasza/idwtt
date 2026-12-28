/**
 * Background-tab-safe Web Worker ticker.
 *
 * Browsers throttle `window.setInterval` in background tabs to 1/min or 1/s,
 * which breaks idle/incremental games. Running the interval inside an inline
 * Blob Web Worker avoids throttling with zero external script files.
 */
export class BackgroundTicker {
  private worker: Worker | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private intervalMs = 1000;

  constructor(private readonly onTick: () => void) {}

  start(ticksPerSecond: number): void {
    this.stop();
    const tps = Math.max(0.2, Math.min(20, ticksPerSecond));
    this.intervalMs = Math.round(1000 / tps);

    try {
      const code = `
        let timer = null;
        self.onmessage = (e) => {
          if (e.data.cmd === 'start') {
            if (timer) clearInterval(timer);
            timer = setInterval(() => self.postMessage('tick'), e.data.ms);
          } else if (e.data.cmd === 'stop') {
            if (timer) clearInterval(timer);
            timer = null;
          }
        };
      `;
      const blob = new Blob([code], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      this.worker = new Worker(url);
      URL.revokeObjectURL(url);
      this.worker.onmessage = () => this.onTick();
      this.worker.postMessage({ cmd: "start", ms: this.intervalMs });
    } catch {
      this.fallbackTimer = globalThis.setInterval(() => this.onTick(), this.intervalMs);
    }
  }

  stop(): void {
    if (this.worker) {
      this.worker.postMessage({ cmd: "stop" });
      this.worker.terminate();
      this.worker = null;
    }
    if (this.fallbackTimer !== null) {
      globalThis.clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }
}
