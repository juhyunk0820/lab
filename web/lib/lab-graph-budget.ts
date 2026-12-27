/** Limits what visitors together can spend. Counted in memory, so a restart starts a new day. */
export class AskBudget {
  private recent: number[] = [];
  private running = 0;
  private limits: { perMinute: number; perDay: number; together: number };
  constructor(limits = { perMinute: 10, perDay: 200, together: 3 }) { this.limits = limits; }

  /** How much of each limit is in use now. The day is the last 24 hours, not a calendar day. */
  usage(now = Date.now()) {
    const recent = this.recent.filter(at => at > now - 86_400_000);
    return { minute: recent.filter(at => at > now - 60_000).length, day: recent.length, together: this.running, limits: { ...this.limits } };
  }

  /** Returns a function to call when the question is finished, or null when it has to wait. */
  enter(now = Date.now()): (() => void) | null {
    this.recent = this.recent.filter(at => at > now - 86_400_000);
    const lastMinute = this.recent.filter(at => at > now - 60_000).length;
    if (this.running >= this.limits.together || lastMinute >= this.limits.perMinute || this.recent.length >= this.limits.perDay) return null;
    this.recent.push(now);
    this.running++;
    let open = true;
    return () => { if (open) { open = false; this.running--; } };
  }
}
