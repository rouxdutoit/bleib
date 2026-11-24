import { randomBytes, randomUUID } from 'node:crypto';
import { readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { secret, UserError } from './domain.js';

const lifetime = 60_000;
const filename = /^\.owner-open-[0-9a-f-]{36}\.html$/;
type Ticket = { path?: string; expires: number; timer: NodeJS.Timeout };
export type BrowserCode = { url: string; code: string };

export async function clearAbandonedHandoffs(home: string) {
  const files = (await readdir(home)).filter(name => filename.test(name));
  await Promise.all(files.map(name => rm(join(home, name), { force: true })));
}

export class OwnerHandoff {
  private tickets = new Map<string, Ticket>();

  constructor(private home: string, private origin: string, private now: () => number) {}

  private remember(token: string, path?: string) {
    if (this.tickets.size >= 16) throw new UserError('Too many browser windows are opening. Try again in a minute.');
    const pending = { path, expires: this.now() + lifetime,
      timer: setTimeout(() => { void this.take(token); }, lifetime).unref() };
    this.tickets.set(token, pending);
    return pending;
  }

  issueCode(): BrowserCode {
    const token = randomBytes(8).toString('hex').toUpperCase();
    this.remember(token);
    return { url: this.origin + '/open', code: token.replace(/(.{4})(?!$)/g, '$1-') };
  }

  async issue() {
    const token = secret();
    const path = join(this.home, `.owner-open-${randomUUID()}.html`);
    const pending = this.remember(token, path);
    const url = this.origin + '/open#' + token;
    try {
      await writeFile(path, `<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">
<title>bleib</title><a href="${url}">Open bleib</a><script>location.replace(${JSON.stringify(url)})</script>\n`, { mode: 0o600, flag: 'wx' });
    } catch (error) {
      clearTimeout(pending.timer);
      this.tickets.delete(token);
      throw error;
    }
    if (this.tickets.get(token) !== pending) {
      await this.remove(path);
      throw new UserError('Open the wallet again.');
    }
    return pathToFileURL(path).href;
  }

  async take(token: string) {
    const ticket = this.tickets.get(token);
    if (!ticket) return false;
    this.tickets.delete(token);
    clearTimeout(ticket.timer);
    if (ticket.path) await this.remove(ticket.path);
    return ticket.expires > this.now();
  }

  clear() {
    for (const token of this.tickets.keys()) void this.take(token);
  }

  private async remove(path: string) {
    await rm(path, { force: true }).catch(() => {});
  }
}
