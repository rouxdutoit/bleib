<!-- SPDX-License-Identifier: Apache-2.0 -->
# bleib import v2

A bleib import file is UTF-8 JSON. Import it from a local file or paste it from the AI's Copy control. Write each fact as one short, first-person statement. Use `about` for identity and role, `preferences` for how to respond, and `memories` for other lasting details.

## What bleib reads

A file must be valid JSON with exactly the seven top-level fields shown below. The reader accepts versions 1 and 2, the three named AIs and the two named languages. All three groups must be arrays, and they may be empty. A file opened for a specific AI must name that AI. The UTF-8 input limit is 96 KiB. The total across the three lists is at most 200 entries in v2 and 1,000 in v1. A bad header, non-array group or excess total rejects the file.

In v2, each list can mix strings and objects with a string `text`. The reader skips other item shapes and ignores unknown object fields. It ignores `kind` in v2. In v1, the reader accepts the original strings and text objects and can also recover facts from nested lists and labelled values. It ignores v2 metadata in v1.

The reader normalizes statements and combines duplicate facts. A saved statement must be 2–500 UTF-16 code units after trimming and collapsing runs of spaces and tabs. Markup delimiters, control and format characters, braces, brackets, an unmatched double quote, and link forms such as `https://`, `www.`, `javascript:` and `data:text/html` are rejected in saved text. Reply headings and sign-offs do not become facts. Text the reader could not use may be shown for manual review.

For pasted replies, the last JSON candidate is used if it declares v2. A valid v2 candidate with a bad header or invalid groups fails validation. If the JSON is broken, paste can recover recognizable statements without v2 metadata. In a guided import, bleib looks for the completed reply to its prompt, extracts just the import object and checks that any named source matches the active AI. The v2 reader then validates it. An explicit empty guided reply is a result too.

## Version 2 item metadata

| Field | Value | Effect in bleib |
| --- | --- | --- |
| `hints` | Up to eight 2–32 character words or short phrases in English and German. Use letters, digits, spaces, hyphens and apostrophes. | A cue can help bleib offer the fact in a relevant draft. The review shows the hints and lets the person remove or restore them. |
| `source` | `told` for what the person said or `inferred` for a guess. | Inferred items start unticked. |
| `since` | A real calendar date or partial date as `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. The start of the period must be on or before the current UTC day. | The review shows the date. If the date is clearly newer than a saved fact in the same slot, the person can choose Replace. Partial dates compare their full periods. |
| `sensitive` | One of the codes in the schema. | A recognised code makes the item Private. Local sensitivity checks can also make an item Private. |

The reader ignores each invalid hint, folds case, removes duplicates and strips English and German stopwords. It ignores a hints array with more than eight elements and discards a cue shared by every retained fact when there is more than one. The maximum is 1,600 hints across the import. Invalid or unknown `source`, `since` and `sensitive` values are ignored individually.

bleib maps health and genetic cues to health, finance to finances, identity-document to credentials, children to relationships and precise-location to location. The other codes map to Private. This mapping contributes a privacy decision and keeps the fact in the category chosen locally.

All four fields are data for the local review and vault. Matching gives hints less weight than the memory's own words. Ordinary abstention rules and the existing sharing approval apply to any offer. A hint match alone requires the person's action. The vault and its backups keep the metadata with the memory. The text released to an AI and recorded in the receipt contains only the approved memory text.

## Schema for producers

Use this schema to write canonical v2 imports. The reader's normalization, byte and combined item limits and item-level recovery are described above. The schema describes well-formed items for interchange.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "bleib import v2",
  "type": "object",
  "additionalProperties": false,
  "required": ["format", "version", "source", "language", "about", "preferences", "memories"],
  "properties": {
    "format": { "const": "bleib-import" },
    "version": { "const": 2 },
    "source": { "enum": ["chatgpt", "claude", "gemini"] },
    "language": { "enum": ["en", "de"] },
    "about": { "$ref": "#/$defs/items" },
    "preferences": { "$ref": "#/$defs/items" },
    "memories": { "$ref": "#/$defs/items" }
  },
  "$defs": {
    "text": { "type": "string", "minLength": 2, "maxLength": 500, "pattern": "^[^<>]*$" },
    "items": {
      "type": "array",
      "maxItems": 200,
      "items": {
        "oneOf": [
          { "$ref": "#/$defs/text" },
          {
            "type": "object",
            "additionalProperties": false,
            "required": ["text"],
            "properties": {
              "text": { "$ref": "#/$defs/text" },
              "kind": { "type": "string", "pattern": "^[a-z][a-z.-]{0,39}$" },
              "hints": {
                "type": "array",
                "maxItems": 8,
                "items": { "type": "string", "minLength": 2, "maxLength": 32, "pattern": "^[\\p{L}\\p{Nd} '’-]+$" }
              },
              "source": { "enum": ["told", "inferred"] },
              "since": { "type": "string", "pattern": "^\\d{4}(?:-\\d{2}(?:-\\d{2})?)?$" },
              "sensitive": {
                "enum": [
                  "health", "finance", "identity-document", "sexual-life", "religion", "politics",
                  "ethnicity", "union", "biometric", "genetic", "criminal", "children", "precise-location"
                ]
              }
            }
          }
        ]
      }
    }
  }
}
```
