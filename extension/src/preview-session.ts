// A cleared preview must never be recreated by an older reply.
export class PreviewSession {
  private revision = 0;
  ticket?: string;

  clear() {
    this.ticket = undefined;
    return ++this.revision;
  }

  current(revision: number, visible: boolean, expires = Infinity, now = Date.now()) {
    return revision === this.revision && visible && expires > now;
  }
}
