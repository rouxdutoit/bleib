import { readFile } from 'node:fs/promises';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { encodeLinkCode, groupLinkCode, linkCodeCheckSymbol, parseLinkCode } from '../../src/sync/link-code.js';

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const checks = alphabet + '*~$=U';
const displayForm = /^(?:[0-9A-HJKMNP-TV-Z]{5}-){4}[0-9A-HJKMNP-TV-Z]{6}[0-9A-HJKMNP-TV-Z*~$=U]$/u;
const knownClaim = Uint8Array.from({ length: 16 }, (_, index) => index ? 61 : 1);
const knownCode = '017MY-KTF9X-7MYKT-F9X7M-YKTF9XR';
const toNumber = (claim: Uint8Array) => claim.reduce((value, byte) => value * 256n + BigInt(byte), 0n);
const claimOf = (n: number) => Uint8Array.from({ length: 16 }, (_, index) => (n >> (8 * (index % 4))) & 255);

function expectClaim(text: string, claim: Uint8Array) {
  const parsed = parseLinkCode(text);
  expect(parsed.ok).toBe(true);
  if (parsed.ok) expect([...parsed.claim]).toEqual([...claim]);
}
const rejects = (text: string) => expect(parseLinkCode(text)).toEqual({ ok: false, error: 'LINK_CODE' });
// Builds a code from 26 data digits with its correct modulo-37 check symbol, whatever its range.
function withCheck(digits: string) {
  const value = [...digits].reduce((sum, digit) => sum * 32n + BigInt(alphabet.indexOf(digit)), 0n);
  return digits + checks.charAt(Number(value % 37n));
}
function claimWithCheck(symbol: string) {
  for (let n = 1; ; n++) if (linkCodeCheckSymbol(claimOf(n)) === symbol) return claimOf(n);
}

describe('link code', () => {
  it('encodes the reviewed known answer and parses it back', () => {
    expect(encodeLinkCode(knownClaim)).toBe(knownCode);
    expectClaim(knownCode, knownClaim);
  });

  it('round trips random claims through the grouped display form', () => {
    for (let run = 0; run < 500; run++) {
      const claim = crypto.getRandomValues(new Uint8Array(16));
      const code = encodeLinkCode(claim);
      expect(code).toMatch(displayForm);
      expect(code.at(-1)).toBe(linkCodeCheckSymbol(claim));
      expect(code.at(-1)).toBe(checks.charAt(Number(toNumber(claim) % 37n)));
      expectClaim(code, claim);
      expectClaim(code.replaceAll('-', ''), claim);
      expectClaim(code.toLowerCase(), claim);
    }
  });

  it('covers the whole 128-bit range and rejects the first value above it', () => {
    const zero = new Uint8Array(16);
    const top = new Uint8Array(16).fill(255);
    expect(encodeLinkCode(zero)).toBe('00000-00000-00000-00000-0000000');
    expect(encodeLinkCode(top)).toBe(groupLinkCode(withCheck('7' + 'Z'.repeat(25))));
    expectClaim(encodeLinkCode(top), top);
    rejects(withCheck('8' + '0'.repeat(25)));
    rejects(withCheck('Z'.repeat(26)));
  });

  it('groups 5/5/5/5/6 with the check symbol on the last group', () => {
    const ungrouped = encodeLinkCode(knownClaim).replaceAll('-', '');
    expect(groupLinkCode(ungrouped)).toBe(knownCode);
    expect(knownCode.split('-').map(group => group.length)).toEqual([5, 5, 5, 5, 7]);
    expect(groupLinkCode(knownCode)).toBe(knownCode);
  });

  it('maps I and L to 1 and O to 0, including in the check symbol', () => {
    expectClaim('oi7my-ktf9x-7mykt-f9x7m-yktf9xr', knownClaim);
    expectClaim('OL7MY-KTF9X-7MYKT-F9X7M-YKTF9XR', knownClaim);
    for (const [symbol, confusables] of [['1', 'IiLl'], ['0', 'Oo']] as const) {
      const claim = claimWithCheck(symbol);
      const code = encodeLinkCode(claim);
      for (const confusable of confusables) expectClaim(code.slice(0, -1) + confusable, claim);
    }
  });

  it('accepts every extended check symbol in either case', () => {
    for (const symbol of '*~$=U') {
      const claim = claimWithCheck(symbol);
      expectClaim(encodeLinkCode(claim), claim);
      if (symbol === 'U') expectClaim(encodeLinkCode(claim).toLowerCase(), claim);
    }
  });

  it('detects every single-symbol substitution through the check symbol', () => {
    const code = knownCode.replaceAll('-', '');
    for (let index = 0; index < 27; index++) {
      for (const symbol of index < 26 ? alphabet : checks) {
        if (symbol === code[index]) continue;
        rejects(code.slice(0, index) + symbol + code.slice(index + 1));
      }
    }
  });

  it('rejects every malformed form', () => {
    const ungrouped = knownCode.replaceAll('-', '');
    for (const text of [
      '', ungrouped.slice(0, 26), ungrouped + '0', knownCode.slice(0, -1), knownCode + '0',
      ' ' + knownCode, knownCode + ' ', knownCode + '\n', knownCode.replaceAll('-', ' '), knownCode.replaceAll('-', '_'),
      '017MYK-TF9X-7MYKT-F9X7M-YKTF9XR', '017M-YKTF9X-7MYKT-F9X7M-YKTF9XR', '017MY-KTF9X7-MYKT-F9X7M-YKTF9XR',
      '017MY-KTF9X-7MYKT-F9X7M-YKTF9-XR', '-017MY-KTF9X-7MYKT-F9X7M-YKTF9X', '017MY--KTF9X7MYKT-F9X7M-YKTF9XR',
      '017MY-KTF9X-7MYKTF9X7M-YKTF9XR', 'U17MY-KTF9X-7MYKT-F9X7M-YKTF9XR', '*17MY-KTF9X-7MYKT-F9X7M-YKTF9XR',
      '０17MY-KTF9X-7MYKT-F9X7M-YKTF9XR', 'Ü17MY-KTF9X-7MYKT-F9X7M-YKTF9XR', '017MY‐KTF9X‐7MYKT‐F9X7M‐YKTF9XR',
      knownCode.slice(0, -1) + '#', knownCode.slice(0, -1) + 'u7',
    ]) rejects(text);
    for (const value of [undefined, null, 17, ['0'], { code: knownCode }]) rejects(value as unknown as string);
  });

  it('refuses to encode anything but a 16-byte claim', () => {
    for (const claim of [new Uint8Array(15), new Uint8Array(17), [...knownClaim]]) {
      expect(() => encodeLinkCode(claim as Uint8Array)).toThrow(RangeError);
      expect(() => linkCodeCheckSymbol(claim as Uint8Array)).toThrow(RangeError);
    }
  });

  it('has no imports, so Hosted can import it alone', async () => {
    const path = new URL('../../src/sync/link-code.ts', import.meta.url);
    const source = ts.createSourceFile('link-code.ts', await readFile(path, 'utf8'), ts.ScriptTarget.Latest, true);
    const found: string[] = [];
    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) || ts.isImportEqualsDeclaration(node) ||
          (ts.isExportDeclaration(node) && node.moduleSpecifier) ||
          (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
            (ts.isIdentifier(node.expression) && node.expression.text === 'require'))) ||
          ts.isImportTypeNode(node)) found.push(node.getText(source));
      ts.forEachChild(node, visit);
    };
    visit(source);
    expect(found).toEqual([]);
    expect(source.statements.length).toBeGreaterThan(0);
  });
});
