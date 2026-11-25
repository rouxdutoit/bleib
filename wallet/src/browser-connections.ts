import { randomUUID } from 'node:crypto';
import { secret, sha256, UserError } from './domain.js';
import type { Wallet } from './wallet.js';

interface Connection {
  caller: string;
  digest: string;
  expires: number;
  credential?: string;
  approving?: boolean;
}

export class BrowserConnections {
  private pending = new Map<string, Connection>();

  constructor(private now = Date.now) {}

  private prune() {
    for (const [id, item] of this.pending) if (item.expires <= this.now()) this.pending.delete(id);
  }

  begin(caller: string, previous?: string) {
    this.prune();
    if (previous && this.find(caller, previous)) return { state: 'connect', request: previous };
    if (this.pending.size >= 16) throw new UserError('Finish an open browser connection first.');
    const request = secret();
    this.pending.set(randomUUID(), { caller, digest: sha256(request), expires: this.now() + 10 * 60_000 });
    return { state: 'connect', request };
  }

  private find(caller: string, request: string) {
    const digest = sha256(request);
    return [...this.pending].find(([, item]) => item.caller === caller && item.digest === digest && item.expires > this.now());
  }

  take(caller: string, request: string) {
    const found = this.find(caller, request);
    if (!found) return { state: 'expired' };
    const [id, item] = found;
    if (!item.credential) return { state: 'waiting' };
    this.pending.delete(id);
    return { state: 'paired', credential: item.credential };
  }

  list() {
    this.prune();
    return [...this.pending].filter(([, item]) => !item.credential).map(([id, item]) => ({
      id, browser: item.caller === 'bleib@bleib.dev' ? 'Firefox' : 'Chrome', requestedAt: item.expires - 10 * 60_000,
    }));
  }

  async approve(wallet: Wallet, id: string) {
    const item = this.pending.get(id);
    if (!item || item.approving || item.credential || item.expires <= this.now()) {
      throw new UserError('Start the browser connection again.');
    }
    item.approving = true;
    try {
      item.credential = await wallet.connectBrowser(() => this.pending.get(id) === item && item.expires > this.now());
    } finally {
      item.approving = false;
    }
  }

  async decline(wallet: Wallet, id: string) {
    if (!(await wallet.ownerStatus()).unlocked) throw new UserError('Unlock your bleib to continue.');
    if (!this.pending.get(id)?.approving) this.pending.delete(id);
  }

  clear() { this.pending.clear(); }
}
