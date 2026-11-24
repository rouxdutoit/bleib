import { realpath } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BrowserAuth } from './browser-auth.js';
import { equal, kindSchema, kinds, labels, secret, UserError } from './domain.js';
import { body, redirect, text, typeIs } from './http.js';
import type { Destination, Grant, Receipt } from './domain.js';
import { maxMemoryBytes } from './memory.js';
import { OwnerHandoff } from './owner-handoff.js';
import { describeRule } from './policy.js';
import { css } from './ui-style.js';
import { proposalTitle, type Wallet } from './wallet.js';

const escape = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);


function page(res: ServerResponse, title: string, fragment: string, status = 200, alert = false) {
  res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)} · bleib</title>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header><div><a class="brand" href="/">bleib</a>
<nav aria-label="Wallet"><ul role="list">
<li><a href="/entries">Notes</a></li>
<li><a href="/approvals">Requests</a></li>
<li><a href="/grants">Access</a></li>
<li><a href="/rules">Rules</a></li>
<li><a href="/receipts">Receipts</a></li>
<li><a href="/proposals">Suggestions</a></li>
<li><a href="/extension-connect">Browser Extension</a></li>
<li><a href="/connections">Connect Tools</a></li>
<li><a href="/recovery">Recovery</a></li>
</ul></nav>
</div></header>
<main id="main" tabindex="-1">${alert ? `<section class="approval-alert" aria-labelledby="approval-title">
<h1 id="approval-title">${escape(title)}</h1>${fragment}</section>` : `<h1>${escape(title)}</h1>${fragment}`}</main>
</body>
</html>`);
}

const validId = '[0-9a-f-]{36}';
const approvalRoute = new RegExp(`^/approvals/(${validId})$`);
const entryRoute = new RegExp(`^/entries/(${validId})$`);
const proposalRoute = new RegExp(`^/proposals/(${validId})$`);
const receiptRoute = new RegExp(`^/receipts/(${validId})$`);
const sessionLife = 30 * 60 * 1000;
interface Session { valid: boolean; csrf: string; owner: boolean; handoff: boolean; expires: number; connection?: string }
function place(value: string) {
  if (value === 'local') return 'On this device';
  return value.startsWith('provider:') ? 'Agent provider' : 'Third party';
}

const detail = (label: string, value: string) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`;
const destinationDetails = (destination: Destination, basis = 'declared', host?: string) => [
  detail('Destination', `${place(destination.value)} (${basis})`),
  ...(host || destination.proxy ? [detail('Host', host ?? new URL(destination.proxy!.origin).host)] : []),
  detail('Provider', destination.provider ?? '—'),
  detail('Model', destination.model ?? '—'),
].join('');

const optionsForKind = (selected: string) => kinds.map(kind =>
  `<option value="${kind}" ${kind === selected ? 'selected' : ''}>${escape(labels[kind])}</option>`).join('');

const field = (session: Session) => `<input type="hidden" name="csrf" value="${session.csrf}">`;

const browserCodeForm = `<script defer src="/open.js"></script>
<form class="card" method="post"><label for="browser-code">One-time browser code</label>
<input id="browser-code" name="code" type="password" autocomplete="off" maxlength="32" required>
<button class="primary">Open Wallet</button></form><p><a href="/">Unlock with your passphrase</a></p>`;

export class Browser {
  private sessions = new Map<string, Session>();
  private handoff: OwnerHandoff;
  private auth: BrowserAuth;
  private lockVersion = 0;
  private cookieName: string;
  private connections = new Map<string, { expires: number; credential?: string }>();

  constructor(private wallet: Wallet, private origin: string, private now = Date.now) {
    this.cookieName = `bleib_session_${new URL(origin).port}`;
    this.handoff = new OwnerHandoff(wallet.home, origin, now);
    this.auth = new BrowserAuth(now);
  }

  openFromCli(browserCode = false) {
    return browserCode ? this.handoff.issueCode() : this.handoff.issue();
  }

  beginConnection() {
    for (const [key, value] of this.connections) if (value.expires <= this.now()) this.connections.delete(key);
    if (this.connections.size >= 16) throw new UserError('Finish an open browser connection first.');
    const request = secret();
    this.connections.set(request, { expires: this.now() + 10 * 60_000 });
    return { state: 'connect', request, url: `${this.origin}/extension-connect#${request}` };
  }

  takeConnection(request: string) {
    const connection = this.connections.get(request);
    if (!connection || connection.expires <= this.now()) return { state: 'expired' };
    if (!connection.credential) return { state: 'waiting' };
    this.connections.delete(request);
    return { state: 'paired', credential: connection.credential };
  }

  clear() {
    this.lockVersion++;
    for (const session of this.sessions.values()) session.valid = false;
    this.sessions.clear();
    this.handoff.clear();
    this.connections.clear();
  }

  private authorized(session: Session) {
    if (session.expires <= this.now()) session.valid = false;
    return session.valid;
  }

  private getSession(req: IncomingMessage) {
    const cookie = req.headers.cookie?.split(';').map(value => value.trim()).find(value =>
      value.startsWith(`${this.cookieName}=`))?.slice(this.cookieName.length + 1);
    const session = cookie && this.sessions.get(cookie);
    if (!session || !this.authorized(session)) return undefined;
    return session;
  }

  private createSession(res: ServerResponse, owner: boolean, handoff = false) {
    for (const [id, session] of this.sessions) {
      if (session.expires <= this.now()) this.sessions.delete(id);
    }
    if (this.sessions.size >= 128) {
      const guest = [...this.sessions].find(([, session]) => !session.owner && !session.handoff);
      if (guest) this.sessions.delete(guest[0]);
      else throw new UserError('Close an unused browser session and try again.');
    }
    const id = secret();
    const session: Session = { valid: true, csrf: secret(), owner, handoff, expires: this.now() + sessionLife };
    this.sessions.set(id, session);
    res.setHeader('Set-Cookie', `${this.cookieName}=${id}; Path=/; HttpOnly; SameSite=Strict`);
    return session;
  }

  private async redeemHandoff(req: IncomingMessage, res: ServerResponse) {
    if (req.headers.origin !== this.origin || !typeIs(req, 'application/x-www-form-urlencoded') ||
        req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') {
      return text(res, 403, 'This request was blocked.');
    }
    const form = new URLSearchParams(await body(req, 128));
    const code = form.get('code')?.replace(/[ -]/g, '').toUpperCase();
    const ticket = code === undefined ? form.get('ticket') : /^[0-9A-F]{16}$/.test(code) ? code : null;
    const version = this.lockVersion;
    if (ticket && await this.handoff.take(ticket)) {
      const { unlocked } = await this.wallet.ownerStatus();
      if (version === this.lockVersion) {
        this.createSession(res, unlocked, true);
        res.setHeader('Referrer-Policy', 'no-referrer');
        return redirect(res, '/');
      }
    }
    if (code !== undefined) return page(res, 'Open bleib',
      '<p role="alert">Open bleib again to get a new browser code.</p>' + browserCodeForm, 400);
    res.setHeader('Referrer-Policy', 'no-referrer');
    return redirect(res, '/');
  }

  async handle(req: IncomingMessage, res: ServerResponse, path: string) {
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; script-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader('Referrer-Policy', 'strict-origin');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (req.method === 'GET' && path === '/connection.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      return res.end(`const token = location.hash.slice(1); history.replaceState(null, '', location.pathname);
if (/^[A-Za-z0-9_-]{43}$/.test(token)) {
 const form = document.createElement('form'); form.method = 'POST';
 for (const [name, value] of Object.entries({csrf: document.querySelector('[name="csrf"]').value, action: 'bind-connection', request: token})) {
  const input = document.createElement('input'); input.type = 'hidden'; input.name = name; input.value = value; form.append(input);
 }
 document.body.append(form); form.submit();
}`);
    }
    if (req.method === 'GET' && path === '/style.css') {
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
      return res.end(css);
    }
    if (req.method !== 'GET' && req.method !== 'POST') return text(res, 405, 'Method not allowed.');

    if (path === '/open') return req.method === 'GET' ? page(res, 'Open bleib', browserCodeForm) : this.redeemHandoff(req, res);
    if (req.method === 'GET' && path === '/open.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      return res.end(`const ticket = location.hash.slice(1); history.replaceState(null, '', location.pathname);
if (/^[A-Za-z0-9_-]{43}$/.test(ticket)) {
  const form = document.createElement('form'); form.method = 'POST';
  const token = document.createElement('input'); token.type = 'hidden'; token.name = 'ticket'; token.value = ticket;
  form.append(token); document.body.append(form); form.submit();
}`);
    }

    const query = new URL(req.url ?? '/', this.origin).searchParams;
    const approvalId = approvalRoute.exec(path)?.[1];
    const entryId = entryRoute.exec(path)?.[1];
    const receiptId = receiptRoute.exec(path)?.[1];
    const proposalId = proposalRoute.exec(path)?.[1];
    const exportPath = path === '/receipts/export';
    if (!['/', '/approvals', '/entries', '/grants', '/receipts', '/proposals', '/rules', '/extension-connect', '/connections', '/recovery'].includes(path) &&
        !approvalId && !entryId && !receiptId && !proposalId && !exportPath) {
      return page(res, 'Page not found', '<p>Choose a page from the menu.</p>', 404);
    }

    try {
      if (req.method === 'POST') {
        if (req.headers.origin !== this.origin || !typeIs(req, 'application/x-www-form-urlencoded')) {
          return text(res, 403, 'This request was blocked.');
        }
        const form = new URLSearchParams(await body(req, 6 * maxMemoryBytes + 8192));
        const session = this.getSession(req);
        if (!session || !equal(form.get('csrf') ?? '', session.csrf)) return text(res, 403, 'This request was blocked.');
        if (path === '/extension-connect' && form.get('action') === 'bind-connection') {
          const request = form.get('request') ?? '';
          const pending = this.connections.get(request);
          if (!pending || pending.expires <= this.now() || pending.credential) return text(res, 403, 'Open a new browser connection.');
          session.connection = request;
          return redirect(res, '/extension-connect');
        }
        if (form.get('action') === 'system-unlock') return text(res, 403, 'Open the desktop wallet to use system unlock.');
        if (form.get('action') === 'unlock') {
          const connections = new Map(this.connections);
          const passphrase = form.get('passphrase') ?? '';
          await this.auth.unlock(session, session.owner || session.handoff, () => this.wallet.unlock(passphrase));
          this.connections = connections;
          this.createSession(res, true).connection = session.connection;
          return redirect(res, req.url ?? path);
        }
        if (!session.owner) return text(res, 403, 'Unlock the wallet first.');
        if (path === '/recovery' && form.get('action') === 'export-recovery') {
          const kit = await this.auth.verify(session, () =>
            this.wallet.exportRecovery(form.get('passphrase') ?? '', () => this.authorized(session)));
          res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8',
            'Content-Disposition': 'attachment; filename="bleib-recovery.txt"', 'Referrer-Policy': 'no-referrer' });
          return res.end(kit);
        }
        if (path === '/connections' && form.get('action') === 'connect-tool') {
          await this.wallet.connectClient(form.get('client') ?? '', form.get('digest') ?? '',
            form.get('destination') ?? '', await realpath(process.argv[1]!), () => this.authorized(session));
          return redirect(res, '/connections');
        }
        if (path === '/extension-connect' && form.get('action') === 'approve-browser') {
          const token = session.connection ?? '';
          if (form.get('connection') !== token) return text(res, 403, 'This connection changed.');
          const connection = this.connections.get(token);
          if (!connection || connection.expires <= this.now() || connection.credential) throw new UserError('Open the connection from your browser again.');
          const code = await this.wallet.pairBrowser(() => this.authorized(session));
          connection.credential = (await this.wallet.redeemBrowser(code)).credential;
          session.connection = undefined;
          return page(res, 'Browser connected', '<p>You can return to bleib in your browser.</p>');
        }
        if (path === '/extension-connect' && form.get('action') === 'pair-browser') {
          const code = await this.wallet.pairBrowser(() => this.authorized(session));
          return page(res, 'Pair your browser', `<section class="card">
<p>Copy this one-use code into the bleib extension within 10 minutes.</p><pre>${code}</pre></section>`);
        }
        if (approvalId && form.get('action') === 'approve') {
          const choice = form.get('choice');
          if (choice !== 'once' && choice !== 'introduce' && choice !== 'no') throw new UserError('Choose a decision.');
          await this.wallet.approve(approvalId, choice, form.get('confirmed') === 'yes', () => this.authorized(session));
          return redirect(res, '/approvals');
        }
        if (entryId && form.get('action') === 'edit') {
          const kind = kindSchema.safeParse(form.get('kind'));
          if (!kind.success) throw new UserError('Choose a kind of information.');
          await this.wallet.edit(entryId, Number(form.get('version')), {
            kind: kind.data, title: form.get('title') ?? '', body: (form.get('body') ?? '').replaceAll('\r\n', '\n'),
            sensitive: form.get('sensitive') === 'yes',
            ...(form.has('sharing-setting') ? { ownerOnly: form.get('share') !== 'yes' } : {}),
          }, () => this.authorized(session));
          return redirect(res, path);
        }
        if (path === '/proposals' && form.get('action') === 'keep-all') {
          await this.wallet.keepAllProposals(() => this.authorized(session));
          return redirect(res, '/proposals');
        }
        if (path === '/proposals' && form.get('action') === 'paste') {
          const app = form.get('app');
          if (app !== 'ChatGPT' && app !== 'Claude' && app !== 'Gemini') throw new UserError('Choose where you copied the memory.');
          await this.wallet.pasteMemory(app, form.get('memory') ?? '', () => this.authorized(session));
          return redirect(res, '/proposals');
        }
        if (proposalId) {
          const choice = form.get('action');
          if (choice !== 'save' && choice !== 'dismiss' && choice !== 'save-edit') return text(res, 405, 'Method not allowed.');
          let edit;
          if (choice === 'save-edit') {
            const kind = kindSchema.safeParse(form.get('kind'));
            if (!kind.success) throw new UserError('Choose a kind of information.');
            edit = { kind: kind.data, title: form.get('title') ?? '', content: (form.get('content') ?? '').replaceAll('\r\n', '\n') };
          }
          await this.wallet.decideProposal(proposalId, choice === 'dismiss' ? 'dismiss' : 'save', edit, () => this.authorized(session), form.get('share') === 'yes');
          return redirect(res, '/proposals');
        }
        if (path === '/rules') {
          const action = form.get('action');
          const rule = form.get('rule') ?? '';
          if (action === 'preview-rule') {
            const preview = await this.wallet.previewRule(rule, () => this.authorized(session));
            return page(res, 'Save this rule?', `<section class="card"><p>${escape(describeRule(preview.policy))}</p>
<form method="post">${field(session)}<input type="hidden" name="rule" value="${escape(preview.text)}">
<input type="hidden" name="fingerprint" value="${preview.fingerprint}">
<button class="primary" name="action" value="save-rule">Save Rule</button> <a class="action-link" href="/rules">Cancel</a></form></section>`);
          }
          if (action === 'save-rule') await this.wallet.saveRule(rule, form.get('fingerprint') ?? '', () => this.authorized(session));
          else if (action === 'remove-rule') await this.wallet.removeRule(form.get('id') ?? '', () => this.authorized(session));
          else return text(res, 405, 'Method not allowed.');
          return redirect(res, '/rules');
        }
        if (path === '/approvals' && form.get('action') === 'dismiss-destinations') {
          await this.wallet.clearDestinationAlerts(() => this.authorized(session));
          return redirect(res, '/approvals');
        }
        if (path === '/grants' && form.get('action') === 'private-kinds') {
          await this.wallet.markPrivateKinds(form.getAll('kind'), () => this.authorized(session));
          return redirect(res, '/grants');
        }
        if (path === '/grants' && form.get('action') === 'revoke') {
          await this.wallet.revoke(form.get('target') ?? '', () => this.authorized(session));
          return redirect(res, '/grants');
        }
        if (path === '/' && form.get('action') === 'lock') {
          await this.wallet.lock(() => this.authorized(session));
          return redirect(res, '/');
        }
        return text(res, 405, 'Method not allowed.');
      }

      let session = this.getSession(req);
      if (!session?.owner || !(await this.wallet.ownerStatus()).unlocked) {
        session = !session || session.owner ? this.createSession(res, false) : session;
        return page(res, 'Unlock your wallet', `<form class="card" method="post">${field(session)}
${path === '/extension-connect' ? '<script defer src="/connection.js"></script>' : ''}<input type="hidden" name="action" value="unlock"><label for="passphrase">Passphrase</label>
<input id="passphrase" name="passphrase" type="password" autocomplete="current-password" required><button class="primary">Unlock</button></form>
`);
      }

      if (path === '/' || path === '/entries' || entryId) return await this.notes(res, session, entryId, path === '/');
      if (path === '/recovery') return page(res, 'Recovery', `<form class="card" method="post">${field(session)}
<p>Enter your passphrase for each recovery export and save it outside this device.</p>
<label>Passphrase<input name="passphrase" type="password" autocomplete="current-password" required></label>
<button class="primary" name="action" value="export-recovery">Export Recovery Kit</button></form>`);
      if (path === '/connections') {
        const tools = await this.wallet.installedClients(() => this.authorized(session));
        return page(res, 'Connect your AI tools', tools.length ? tools.map(tool =>
          `<form class="card" method="post">${field(session)}<h2>${escape(tool.name)}</h2><p>${escape(tool.path)}</p>
<input type="hidden" name="client" value="${tool.client}"><input type="hidden" name="digest" value="${tool.digest}">
<label>Destination<input name="destination" value="provider:${tool.client === 'cursor' ? 'Cursor' : tool.client.startsWith('claude') ? 'Anthropic' : 'Configured AI'}" required></label>
<p>Confirm the provider your tool uses before connecting. Other configuration entries are preserved.</p>
<button class="primary" name="action" value="connect-tool">Connect ${escape(tool.name)}</button></form>`).join('')
          : '<p>No supported tool configuration was found in your home directory.</p>');
      }
      if (path === '/extension-connect' && session.connection) {
        const pending = this.connections.get(session.connection);
        if (!pending || pending.expires <= this.now()) { session.connection = undefined; return redirect(res, '/extension-connect'); }
        return page(res, 'Connect your browser?', `<script defer src="/connection.js"></script><form class="card" method="post">${field(session)}
<input type="hidden" name="connection" value="${escape(session.connection)}"><p>bleib saves ordinary facts locally and shares relevant excerpts after you introduce each AI. Sensitive facts need your approval.</p>
<button class="primary" name="action" value="approve-browser">Connect Browser</button></form>`);
      }
      if (path === '/extension-connect') return page(res, 'Pair your browser', `<script defer src="/connection.js"></script><form class="card" method="post">
${field(session)}<p>Connect the bleib extension to this wallet. Sharing decisions stay in your wallet.</p>
<button class="primary" name="action" value="pair-browser">Create Pairing Code</button></form>`);
      if (path === '/rules') return await this.rules(res, session);
      if (path === '/grants') return await this.access(res, session);
      if (exportPath) {
        const value = await this.wallet.exportReceipts(query.get('id') ?? undefined, () => this.authorized(session));
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="bleib-receipts.json"',
        });
        return res.end(JSON.stringify(value, null, 2));
      }
      if (path === '/receipts' || receiptId) return await this.receipts(res, session, query, receiptId);
      if (path === '/proposals' || proposalId) { await this.wallet.markReviewSeen(() => this.authorized(session)); return await this.proposals(res, session, proposalId); }
      return await this.approvals(res, session, approvalId);
    } catch (error) {
      if (error instanceof UserError) return page(res, 'Could not complete that step',
        `<p class="notice" role="alert">${escape(error.message)}</p><p><a class="action-link" href="${path}">Try Again</a></p>`, 400);
      throw error;
    }
  }

  private async notes(res: ServerResponse, session: Session, id?: string, home = false) {
    if (!id) {
      const entries = await this.wallet.entries(() => this.authorized(session));
      const alerts = home ? await this.wallet.destinationAlerts(() => this.authorized(session)) : [];
      const list = entries.length ? `<ul class="group" role="list">${entries.map(entry =>
        `<li><a class="row" href="/entries/${entry.id}"><strong>${escape(entry.title)}</strong><span class="secondary">
${escape(labels[entry.kind])}${entry.ownerOnly ? ' · Only you' : ''}</span></a></li>`).join('')}</ul>`
        : '<p>There are no notes yet. Import a workspace in the terminal to get started.</p>';
      const notice = alerts.length ? '<p class="notice"><a class="action-link" href="/approvals">Review blocked sharing</a></p>' : '';
      return page(res, 'Your notes', `${notice}${list}${home ? `<form action="/" method="post">${field(session)}
<button name="action" value="lock">Lock Wallet</button></form>` : ''}`);
    }
    const entry = await this.wallet.entry(id, () => this.authorized(session));
    return page(res, 'Edit note', `<form class="card" method="post">${field(session)}
<input type="hidden" name="version" value="${entry.version}">
<label for="title">Title</label><input id="title" name="title" required maxlength="120" value="${escape(entry.title)}">
<label for="kind">Kind of information</label><select id="kind" name="kind">${optionsForKind(entry.kind)}</select>
<label for="note">Note</label><textarea name="body" id="note" rows="12">${'\n' + escape(entry.body)}</textarea>
<label class="check"><input type="checkbox" name="sensitive" value="yes" ${entry.sensitive ? 'checked' : ''}> Treat as sensitive</label>
<input type="hidden" name="sharing-setting" value="yes">
<label class="check"><input type="checkbox" name="share" value="yes" ${entry.ownerOnly ? '' : 'checked'}> Share when an agent has permission</label>
<button class="primary" name="action" value="edit">Save Note</button></form>`);
  }

  private async approvals(res: ServerResponse, session: Session, id?: string) {
    const pending = await this.wallet.approvals(() => this.authorized(session));
    if (!id) {
      const alerts = await this.wallet.destinationAlerts(() => this.authorized(session));
      const notice = alerts.length ? `<section class="notice"><h2>Sharing blocked</h2>
${alerts.map(item => `<p>bleib blocked ${escape(item.name)} because its model destination differed from the pairing.</p>`).join('')}
<form method="post">${field(session)}<button name="action" value="dismiss-destinations">Dismiss</button></form></section>` : '';
      return page(res, 'Sharing requests', notice + (pending.length ?
        `<ul class="group" role="list">${pending.map(item => `<li><a class="row" href="/approvals/${item.id}">${escape(item.agentName)} · ${escape(item.ask.purpose)}</a></li>`).join('')}</ul>`
        : '<p>No requests are waiting.</p>'));
    }
    const approval = pending.find(item => item.id === id);
    if (!approval) return page(res, 'Request unavailable', '<p>This request has expired or already has a decision.</p>', 404);
    const sensitive = approval.needed.some(kind => approval.sensitiveKinds.includes(kind));
    return page(res, `Share with ${approval.agentName}?`, `
<dl>${destinationDetails(approval.destination)}${detail('Purpose', approval.ask.purpose)}
${detail('Information', approval.needed.map(kind => labels[kind]).join(', '))}</dl>
${approval.skipped?.length ? '<p>Some notes were omitted because they could contain instructions or exceed the fact limits.</p>' : ''}
<h2>What would be shared</h2>${approval.content ? `<pre>${escape(approval.content)}</pre>` : '<p>No matching excerpt.</p>'}
<form method="post">${field(session)}<input type="hidden" name="action" value="approve">
${sensitive ? '<p>This includes sensitive information, so bleib asks for this request.</p>' : '<p>Allow Once shares this request only; automatic sharing needs your separate choice.</p>'}
<div class="actions">
<button class="primary" name="choice" value="once">Allow Once</button>
${sensitive ? '' : `<button name="choice" value="introduce">Share everyday preferences with ${escape(approval.agentName)} automatically</button>`}
<button class="destructive" name="choice" value="no">Don't Allow</button>
</div></form>`, 200, true);
  }

  private async access(res: ServerResponse, session: Session) {
    const { agents, grants } = await this.wallet.grants(() => this.authorized(session));
    const revoke = (id: string, label: string) => `<form method="post">${field(session)}
<input type="hidden" name="target" value="${id}"><button class="destructive" name="action" value="revoke">${label}</button></form>`;
    const privateKinds = await this.wallet.privateKinds(() => this.authorized(session));
    const privacy = `<form class="card" method="post">${field(session)}<h2>Always ask about these kinds</h2>
${kinds.map(kind => `<label class="check"><input type="checkbox" name="kind" value="${kind}" ${privateKinds.includes(kind) ? 'checked' : ''}>${escape(labels[kind])}</label>`).join('')}
<button name="action" value="private-kinds">Save Privacy Choices</button></form>`;
    const duration: Record<Grant['duration'], string> = { once: 'One request', always: 'Ongoing', automatic: 'Automatic minimum', denied: 'Denied' };
    return page(res, 'Agent access', privacy + (agents.length ? agents.map(agent =>
      `<section><h2>${escape(agent.name)}</h2><ul class="group" role="list"><li class="cell">
<dl>${destinationDetails(agent.destination)}${detail('Agent ID', agent.id)}</dl>${revoke(agent.id, 'Revoke Agent')}</li>
${grants.filter(grant => grant.agentId === agent.id).map(grant =>
    `<li class="cell"><h3>${escape(labels[grant.kind])}</h3>
<p class="secondary">${duration[grant.duration]}${grant.duration === 'denied' && grant.purpose ? ` · ${escape(grant.purpose)}` : ''}</p>
<dl>${detail('Permission ID', grant.id)}</dl>
${revoke(grant.id, grant.duration === 'denied' ? 'Remove Denial' : 'Revoke Permission')}</li>`).join('')}</ul></section>`).join('')
      : '<p>No agents are connected.</p>'));
  }

  private async rules(res: ServerResponse, session: Session) {
    const rules = await this.wallet.rules(() => this.authorized(session));
    return page(res, 'Sharing rules', `<form class="card" method="post">${field(session)}
<label for="rule">Write a rule in your own words</label>
<input id="rule" name="rule" placeholder="Never share health with hosted models" maxlength="240" required>
<button name="action" value="preview-rule">Review Rule</button></form>
${rules.length ? `<ul class="group" role="list">${rules.map(rule => `<li class="cell">
<p><strong>${escape(rule.text)}</strong></p><p class="secondary">${escape(describeRule(rule.policy))}</p>
<form method="post">${field(session)}<input type="hidden" name="id" value="${rule.id}">
<button name="action" value="remove-rule" aria-label="Remove rule: ${escape(rule.text)}">Remove</button></form></li>`).join('')}</ul>` : ''}`);
  }

  private async receipts(res: ServerResponse, session: Session, query: URLSearchParams, id?: string) {
    if (!id) {
      const { receipts, report } = await this.wallet.timeline(() => this.authorized(session));
      const agent = query.get('agent') ?? '';
      const kind = kindSchema.safeParse(query.get('kind')).data;
      const agents = new Map(receipts.map(receipt => [receipt.agent_id, receipt.agent]));
      const visible = receipts.filter(receipt =>
        (!agent || receipt.agent_id === agent) && (!kind || receipt.kinds.includes(kind)));
      const changes = await this.wallet.memoryChanges(() => this.authorized(session));
      const maintenance = changes.length ? `<section class="card"><h2>Memory changes</h2><ul>${changes.slice(0, 30).map(event =>
        `<li>${escape(event.action)} · ${escape(event.time)} · <a href="/entries/${event.entry.id}">${escape(event.title)}</a>${event.previous ? ` · replaces <a href="/entries/${event.previous.id}">${escape(event.previousTitle)}</a>` : ''}</li>`).join('')}</ul></section>` : '';
      return page(res, 'What your AI saw', `<section class="widget" aria-labelledby="week">
<h2 id="week">This week</h2><div class="widget-count">${report.facts} <span>${report.facts === 1 ? 'fact shared' : 'facts shared'}</span></div>
<p class="secondary">${escape(report.summary)} ${escape(report.reassurance)}</p></section>
<form class="filters" method="get">
<div><label for="filter-agent">Agent</label><select id="filter-agent" name="agent"><option value="">All agents</option>
${[...agents].map(([id, name]) => `<option value="${escape(id)}" ${agent === id ? 'selected' : ''}>${escape(name)}</option>`).join('')}</select></div>
<div><label for="filter-kind">Kind</label><select id="filter-kind" name="kind"><option value="">All kinds</option>
${kinds.map(item => `<option value="${item}" ${item === kind ? 'selected' : ''}>${escape(labels[item])}</option>`).join('')}</select></div>
<button>Filter</button></form>
<h2>Timeline</h2><p><a class="action-link" href="/receipts/export">Export Receipts</a></p>
${visible.length ? `<ul class="group" role="list">${visible.map(receipt =>
  `<li><a class="row receipt-row" href="/receipts/${receipt.receipt_id}"><strong>${escape(receipt.agent)}</strong>
<span>${escape(receipt.purpose)}</span><span class="secondary">${escape(receipt.kinds.map(item => labels[item]).join(', '))} · ${receipt.destination_basis}</span>
<time datetime="${receipt.time}">${escape(new Date(receipt.time).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' }))}</time>
</a></li>`).join('')}</ul>` : '<p>No matching receipts.</p>'}${maintenance}`);
    }
    const [receipt] = await this.wallet.receipts(id, () => this.authorized(session)) as [Receipt];
    return page(res, 'Sharing receipt', `<section class="card"><dl>${detail('Agent', receipt.agent)}
${destinationDetails({ ...receipt, value: receipt.destination }, receipt.destination_basis, receipt.destination_host)}${detail('Purpose', receipt.purpose)}
${detail('Information', receipt.kinds.map(kind => labels[kind]).join(', '))}
${detail('Time (UTC)', receipt.time)}${detail('Receipt ID', receipt.receipt_id)}
${detail('Content fingerprint (SHA-256)', receipt.content_digest)}
${receipt.outbound_digest ? detail('Model request fingerprint (SHA-256)', receipt.outbound_digest) : ''}</dl>
${receipt.skipped?.length ? `<p>${receipt.skipped.length} ${receipt.skipped.length === 1 ? 'note was' : 'notes were'} omitted because the text was unsafe or exceeded the fact limits.</p>` : ''}
<h2>Exactly what was shared</h2>${receipt.content ? `<pre>${escape(receipt.content)}</pre>` : '<p>Nothing was shared.</p>'}</section>`);
  }

  private captureSharing(item: { browserCapture?: true }) {
    return item.browserCapture ? '<label class="check"><input type="checkbox" name="share" value="yes"> Make available for sharing</label>' : '';
  }

  private async proposals(res: ServerResponse, session: Session, id?: string) {
    const proposals = await this.wallet.proposals(() => this.authorized(session));
    if (id) {
      const item = proposals.find(proposal => proposal.id === id);
      if (!item) return page(res, 'Suggestion unavailable', '<p>This suggestion has already been reviewed.</p>', 404);
      return page(res, 'Edit suggestion', `<form class="card" method="post">${field(session)}
<p class="secondary">${escape(item.agent)} · ${escape(item.reason)}</p>
<label for="title">Title</label><input id="title" name="title" value="${escape(proposalTitle(item))}" maxlength="120" required>
<label for="kind">Kind of information</label><select id="kind" name="kind">${optionsForKind(item.kind)}</select>
<label for="content">Note</label><textarea id="content" name="content" rows="8" required>${'\n' + escape(item.content)}</textarea>
${this.captureSharing(item)}
<div class="actions"><button class="primary" name="action" value="save-edit">Save</button>
<a class="action-link" href="/proposals">Cancel</a></div></form>`);
    }
    return page(res, 'Suggested notes', `<form class="card" method="post">${field(session)}
<h2>Paste memory</h2><label for="app">Copied from</label><select id="app" name="app"><option>ChatGPT</option><option>Claude</option><option>Gemini</option></select>
<label for="memory">Memory text</label><textarea id="memory" name="memory" rows="4" required></textarea>
<button name="action" value="paste">Add to Review</button></form>
<h2>Review queue</h2>
${proposals.length ? `<form class="card" method="post">${field(session)}<p>bleib learned ${proposals.length} things. Sensitive and uncertain notes stay private.</p><button class="primary" name="action" value="keep-all">Keep All</button></form>` : ''}
${proposals.length ? `<p>Saved suggestions are private unless you choose to make a note available for sharing.</p>
<ul class="group" role="list">${proposals.map(item =>
      `<li class="cell"><h3>${escape(labels[item.kind])} · ${escape(item.agent)}</h3>
<p class="secondary">${escape(item.reason)}</p><pre>${escape(item.content)}</pre>
<div class="actions"><form action="/proposals/${item.id}" method="post">${field(session)}
${this.captureSharing(item)}
<button class="primary" name="action" value="save">Save</button><a class="action-link"
href="/proposals/${item.id}">Edit</a><button name="action" value="dismiss">Not Now</button></form></div></li>`).join('')}</ul>`
      : '<p>There are no suggestions to review.</p>'}`);
  }
}
