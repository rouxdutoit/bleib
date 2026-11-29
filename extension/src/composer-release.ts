// Keep exact text in the worker until the original composer is ready to write.
const lifetime = 1000;

type Released = { content: string; receipt_id: string; automatic?: boolean };
type Target = { key: string; generation: number };
type Write = Released & Target & { expires: number };

export class ComposerReleases {
  private writes = new Map<string, Write>();
  private claimed = new Map<string, Omit<Write, 'content'>>();

  invalidate() {
    this.writes.clear();
    this.claimed.clear();
  }

  issue(target: Target, draft: Released, unlockUntil: number, now: number) {
    for (const [id, write] of this.writes) {
      if (write.expires <= now || write.generation !== target.generation) this.writes.delete(id);
    }
    const expires = Math.min(unlockUntil, now + lifetime);
    if (expires <= now) return;
    if (this.writes.size >= 32) this.writes.delete(this.writes.keys().next().value!);
    const id = crypto.randomUUID();
    this.writes.set(id, { ...draft, ...target, expires });
    return id;
  }

  claim(id: string, target: Target, now: number, stableAccount = false) {
    const write = this.writes.get(id);
    if (!write || write.key !== target.key) return;
    this.writes.delete(id);
    if (write.expires <= now || write.generation !== target.generation || write.automatic && !stableAccount) return;
    const { content, ...evidence } = write;
    for (const [claimedId, claim] of this.claimed) if (claim.expires <= now) this.claimed.delete(claimedId);
    if (this.claimed.size >= 32) this.claimed.delete(this.claimed.keys().next().value!);
    this.claimed.set(id, { ...evidence, expires: now + lifetime });
    return { state: 'released', content, receipt_id: write.receipt_id, writeUntil: write.expires };
  }

  inserted(id: string, target: Target, now: number) {
    const claim = this.claimed.get(id);
    if (!claim || claim.key !== target.key) return;
    this.claimed.delete(id);
    if (claim.generation === target.generation && claim.expires > now) return claim.receipt_id;
  }
}

export function writeInScope(original: string | undefined, current: string | undefined, deadline: number | undefined, now = Date.now()) {
  return original === current && deadline !== undefined && deadline > now;
}
