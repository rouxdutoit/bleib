import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';

function mockReply(response, model) {
  const usage = { input_tokens: 20, output_tokens: 0 };
  const message = { id: 'msg_bleib_fixture', type: 'message', role: 'assistant', model, content: [], stop_reason: null, stop_sequence: null, usage };
  response.setHeader('Content-Type', 'text/event-stream');
  const event = (type, detail = {}) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...detail })}\n\n`);
  event('message_start', { message });
  event('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
  event('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Offline fixture.' } });
  event('content_block_stop', { index: 0 });
  event('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 3 } });
  event('message_stop');
  response.end();
}

// Run the installed client with a fake API key, disposable settings and a loopback model fixture.
export async function checkClaudeInstructions(binary, cwd, root, entry, expected) {
  let sawRules = false;
  let sawConnector = false;
  let sawPending = false;
  const api = createServer(async (request, response) => {
    const parts = [];
    for await (const piece of request) parts.push(piece);
    const model = 'claude-sonnet-4-6';
    if (!request.url?.startsWith('/v1/messages')) { response.writeHead(404); response.end(); return; }
    const body = JSON.parse(Buffer.concat(parts));
    // Claude Code can include connector instructions in a system reminder within messages.
    const instructions = JSON.stringify([body.system, body.messages]);
    sawRules ||= instructions.includes('- ' + expected);
    sawConnector ||= instructions.includes('Call bleib_status first');
    sawPending ||= instructions.includes('Working rules are waiting for approval');
    if (body.stream) mockReply(response, model);
    else response.end(JSON.stringify({ id: 'msg_bleib_fixture', type: 'message', role: 'assistant', model,
      stop_reason: 'end_turn', usage: { input_tokens: 20, output_tokens: 3 }, content: [{ type: 'text', text: 'Offline fixture.' }] }));
  });
  api.listen(Number(process.env.BLEIB_MCP_API_PORT ?? 65450), '127.0.0.1');
  await once(api, 'listening');
  try {
    const debug = join(root, 'claude-acceptance.log');
    const child = spawn(binary, ['--print', '--model', 'claude-sonnet-4-6', '--no-session-persistence',
      '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose',
      '--debug-file', debug, '--strict-mcp-config', '--mcp-config', JSON.stringify({ mcpServers: { bleib: entry } })], {
      cwd, timeout: 20_000, stdio: ['pipe', 'pipe', 'ignore'], env: {
        PATH: process.env.PATH, TMPDIR: root, CLAUDE_CONFIG_DIR: join(root, 'claude-acceptance'), XDG_CONFIG_HOME: root,
        DISABLE_TELEMETRY: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
        ANTHROPIC_BASE_URL: 'http://127.0.0.1:' + api.address().port, ANTHROPIC_API_KEY: 'sk-ant-api03-bleib-offline-fixture',
        HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1', NO_PROXY: '127.0.0.1',
      },
    });
    const exited = once(child, 'exit');
    const send = content => child.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content } }) + '\n');
    const lines = createInterface({ input: child.stdout });
    let turns = 0;
    try {
      send('Say hello.');
      for await (const line of lines) {
        if (JSON.parse(line).type !== 'result') continue;
        turns++;
        if (sawRules || turns === 2) child.stdin.end();
        else {
          // Claude Code can start a noninteractive request while its MCP client is still connecting.
          await delay(600);
          send('Say hello again.');
        }
      }
      assert.equal((await exited)[0], 0);
      assert.ok(turns > 0);
    } finally {
      lines.close();
      if (child.exitCode === null) child.kill();
    }
    const details = sawRules ? '' : (await readFile(debug, 'utf8').catch(() => ''))
      .split('\n').filter(line => /MCP server "bleib"/u.test(line)).slice(-8).join('\n');
    assert.equal(sawRules, true, `Claude Code model request received working rules (connector=${sawConnector}, awaiting approval=${sawPending})\n${details}`);
  } finally {
    api.closeAllConnections();
    await new Promise(resolve => api.close(resolve));
  }
}
