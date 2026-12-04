# bleib import v2

A bleib import file is UTF-8 JSON. Import it from a local file or paste it from the AI's Copy control. Write each fact as one short, first-person statement. Use `about` for identity and role, `preferences` for how to respond, and `memories` for other lasting details.

The reader accepts v1 and v2. A v2 import can hold up to 200 items across the three lists, within the same 96 KiB byte limit. Item text must be 2–500 characters after trimming. The reader rejects markup, URLs, and Unicode control and format characters in item text. For a v2 answer in a chat reply, use the last fenced JSON candidate. Broken JSON can be read as tagged lines or recognizable first-person statements without v2 metadata. An empty result prompts a retry.

Each list may mix plain strings and item objects. The optional `kind` is informational. An item object can also contain these optional fields.

| Field | Value | Effect in bleib |
| --- | --- | --- |
| `hints` | Up to eight 2–32 character words or short phrases in English and German. Use letters, digits, spaces, hyphens and apostrophes. | A cue can help bleib offer the fact in a relevant draft. The review shows the hints and lets the person remove or restore them. |
| `source` | `told` for what the person said or `inferred` for a guess. | Inferred items start unticked. |
| `since` | A real calendar date or partial date as `YYYY`, `YYYY-MM` or `YYYY-MM-DD`. The start of the period must be on or before the current UTC day. | The review shows the date. If the date is clearly newer than a saved fact in the same slot, the person can choose Replace. Partial dates compare their full periods. |
| `sensitive` | One of the codes in the schema. | A recognised code makes the item Private. Local sensitivity checks can also make an item Private. |

The reader ignores each invalid hint, folds case, removes duplicates and strips English and German stopwords. It ignores a hints array with more than eight elements and discards a cue repeated on every item of a multi-item import. The maximum is 1,600 hints across the import. Invalid or unknown `source`, `since` and `sensitive` values are ignored individually.

bleib maps health and genetic cues to health, finance to finances, identity-document to credentials, children to relationships and precise-location to location. The other codes map to Private. This mapping contributes a privacy decision and keeps the fact in the category chosen locally.

All four fields are data for the local review and vault. Matching gives hints less weight than the memory's own words. Ordinary abstention rules and the existing sharing approval apply to any offer. A hint match alone requires the person's action. The vault and its backups keep the metadata with the memory. The text released to an AI and recorded in the receipt contains only the approved memory text.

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
