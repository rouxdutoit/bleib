import * as z from 'zod';
import { askSchema, proposeSchema } from './request-schema.js';
import { base64url, sha256 } from './primitives.js';

export const mcpHost = 'dev.bleib.mcp';
export const pilotChromeId = 'nnipflgljfkimiemoooapbdcldpidiep';
export type McpBrowser = 'chrome' | 'edge' | 'firefox';
export const mcpClients = {
  'claude-desktop': 'Claude Desktop', 'claude-code': 'Claude Code',
  codex: 'Codex CLI', cursor: 'Cursor', gemini: 'Gemini CLI',
} as const;
export const mcpClientSchema = z.enum(Object.keys(mcpClients) as (keyof typeof mcpClients)[]);
export type McpClient = z.infer<typeof mcpClientSchema>;

const keySchema = z.base64url().length(43);
export const connectionCode = z.string().max(80).transform(text => text.trim().split(':'))
  .pipe(z.tuple([z.literal('bleib'), mcpClientSchema, keySchema]));

export const mcpRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('status') }),
  z.strictObject({ action: z.literal('ask'), input: askSchema.refine(input => new Set(input.kinds).size <= 2 &&
    !/[\p{Cc}\p{Cf}]/u.test(input.question ?? '')) }),
  z.strictObject({ action: z.literal('propose'), input: proposeSchema }),
]);
export type McpRequest = z.infer<typeof mcpRequest>;

const nonceSchema = z.base64url().length(16);
const digest = z.string().regex(/^[0-9a-f]{64}$/u);
const sealed = z.strictObject({
  nonce: nonceSchema,
  data: z.base64url().min(22).max(65_000),
});
export type Sealed = z.infer<typeof sealed>;
export const mcpEnvelope = sealed.extend({ recipient: digest });
export type McpEnvelope = z.infer<typeof mcpEnvelope>;
export const mcpReply = z.union([sealed, z.strictObject({ state: z.enum(['locked', 'denied', 'unavailable']) })]);
export type McpReply = z.infer<typeof mcpReply>;
export const mcpPacket = z.strictObject({ expires: z.int(), request: mcpRequest });
export const packetLifetime = 30_000;

export const recipientId = (key: string) => sha256('bleib mcp key v1:' + key);

function bytes(text: string) {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), character => character.charCodeAt(0));
}

const encode = new TextEncoder();
const decode = new TextDecoder('utf-8', { fatal: true });
async function cipher(key: string, nonce: Uint8Array<ArrayBuffer>, recipient: string, requestNonce?: string) {
  const parameters = {
    name: 'AES-GCM', iv: nonce,
    additionalData: encode.encode(JSON.stringify(['bleib-mcp-v1', recipient, requestNonce ?? 'request'])),
  };
  const material = await crypto.subtle.importKey('raw', bytes(key), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return { parameters, material };
}

export async function sealMcp(value: unknown, key: string, recipient: string, requestNonce?: string): Promise<Sealed> {
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const { parameters, material } = await cipher(key, nonce, recipient, requestNonce);
  const data = await crypto.subtle.encrypt(parameters, material, encode.encode(JSON.stringify(value)));
  return { nonce: base64url(nonce), data: base64url(new Uint8Array(data)) };
}

export async function openMcp(value: Sealed, key: string, recipient: string, requestNonce?: string): Promise<unknown> {
  const { parameters, material } = await cipher(key, bytes(value.nonce), recipient, requestNonce);
  const data = await crypto.subtle.decrypt(parameters, material, bytes(value.data));
  return JSON.parse(decode.decode(data)) as unknown;
}
