import * as z from 'zod';
import { askSchema, proposeSchema } from './request-schema.js';
import { base64url, sha256 } from './primitives.js';
import { ruleFileLimit, rulesDeliveryLimit, ruleScope } from './working-rules.js';
import { learningDraftLimit } from './rule-learning.js';

export const mcpHost = 'dev.bleib.mcp';
export const pilotChromeId = 'nnipflgljfkimiemoooapbdcldpidiep';
export type McpBrowser = 'chrome' | 'edge' | 'firefox';
export const mcpClients = {
  'claude-desktop': 'Claude Desktop', 'claude-code': 'Claude Code',
  codex: 'Codex CLI', cursor: 'Cursor', gemini: 'Gemini CLI',
} as const;
export const mcpClientSchema = z.enum(Object.keys(mcpClients) as (keyof typeof mcpClients)[]);
export type McpClient = z.infer<typeof mcpClientSchema>;
export const codingClients = ['claude-code', 'codex', 'cursor', 'gemini'] as const;
export const codingClient = z.enum(codingClients);
export type CodingClient = z.infer<typeof codingClient>;

const keySchema = z.base64url().length(43);
export const connectionCode = z.string().max(80).transform(text => text.trim().split(':'))
  .pipe(z.tuple([z.literal('bleib'), mcpClientSchema, keySchema]));

export const mcpRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('status') }),
  z.strictObject({ action: z.literal('ask'), input: askSchema.refine(input => new Set(input.kinds).size <= 2 &&
    !/[\p{Cc}\p{Cf}]/u.test(input.question ?? '')) }),
  z.strictObject({ action: z.literal('propose'), input: proposeSchema }),
  z.strictObject({ action: z.literal('working-rules'), mode: z.enum(['session', 'sync', 'remove']),
    projects: z.array(z.string().regex(/^[0-9a-f]{64}$/u)).max(4), project: z.string().max(100).regex(/^[^\p{Cc}\p{Cf}<>]*$/u).optional(),
    operation: z.uuid().optional() }),
  z.strictObject({ action: z.literal('working-rules-import'), name: z.string().max(120), text: z.string().max(ruleFileLimit), project: ruleScope.optional() }),
  z.strictObject({ action: z.literal('working-rule-hook-status') }),
  z.strictObject({ action: z.literal('working-rule-observation'), draft: z.string().min(1).max(learningDraftLimit), session: z.string().regex(/^[a-f0-9]{64}$/u) }),
]);
export type McpRequest = z.infer<typeof mcpRequest>;

const updateId = z.uuid();
export const nativeRuleUpdate = z.strictObject({ type: z.literal('working-rule-file'), id: updateId,
  client: codingClient, content: z.string().max(rulesDeliveryLimit) });
// Hosts that also keep the bleib-rules skill announce it before `working-rule-file-ready`. Extensions that do not
// know the frame ignore it and keep sending `working-rule-file`; older hosts never receive `working-rule-files`.
export const nativeSkillReady = z.strictObject({ type: z.literal('working-rule-private-skills-ready') });
export const nativeRuleFiles = nativeRuleUpdate.extend({ type: z.literal('working-rule-files'), skill: z.string().max(rulesDeliveryLimit) });
export const nativeRuleStatus = z.union([
  z.strictObject({ type: z.literal('working-rule-file-ready') }),
  z.strictObject({ type: z.literal('working-rule-file-done'), id: updateId, outcome: z.enum(['written', 'unchanged', 'failed']) }),
]);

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
