const firstPerson = /^(?:(?:i (?:prefer|like|love|avoid|always choose)|my favou?rite (?:\p{L}+ ){1,3}is|ich (?:bevorzuge|mag|meide)|am liebsten (?:esse|trinke|reise) ich) [\p{L}\p{N}][\p{L}\p{N} ,’'–-]{2,96}|i(?: am|['’]m) (?:a )?(?:vegetarian|vegan)|ich (?:bin|esse) (?:vegetarier(?:in)?|veganer(?:in)?|vegetarisch|vegan))[.!]?$/iu;
const transient = /\b(today|tonight|this time|right now|for now|in this (?:example|story|chat)|if|unless|heute|diesmal|gerade|wenn|falls)\b/iu;
const sensitive = /\b(passwords?|passphrases?|tokens?|secrets?|api keys?|seed phrases?|recovery codes?|passw(?:ort|örter)|kennw(?:ort|örter)|geheimnisse?|pin|diagnosis|diagnose|medication|medikamente|salary|gehalt)\b/iu;

const incomplete = /\b(?:a|an|the|to|with|and|or|for|und|mit|für|oder|den|der|die|das)[.!]?$/iu;

export function detectPreference(value: string): string | undefined {
  const note = value.trim();
  if (note.length > 125 || !firstPerson.test(note) || transient.test(note) || sensitive.test(note) || incomplete.test(note)) return;
  return note;
}
