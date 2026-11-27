import { memoryCategory } from '../../wallet/src/memory-assistance';
import type { Kind } from '../../wallet/src/domain';
import { factLabel } from './fact-labels';
import { kindSymbol } from './owner-controls';

// A like reads as its object, as the site shows "Aisle seat": "I love anchovies" becomes "Anchovies".
// A dislike or anything longer keeps the person's own sentence, so nothing is lost or turned around.
const like = /^(?:i (?:really )?(?:like|love|enjoy|prefer)|ich (?:mag|liebe|esse gern|bevorzuge)) (?!(?:kein\p{L}*|nicht|no|not|nothing) )((?:[\p{L}-]+ ?){1,3})[.!]?$/iu;

// The pill for a memory saved in your own bleib: the memory itself with its category's symbol, never the category.
export function memoryLabel(note: string, kind: string | undefined, language: 'en' | 'de') {
  const category = memoryCategory({ kind: (kind ?? 'private') as Kind, title: note });
  const known = factLabel(note, kind, language, true);
  const object = known.text === note && note.trim().match(like)?.[1]?.trim();
  const text = object ? object.charAt(0).toLocaleUpperCase(language) + object.slice(1) : known.text;
  return { text, symbol: kindSymbol(category) };
}
