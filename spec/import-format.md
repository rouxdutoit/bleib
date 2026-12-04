<!-- SPDX-License-Identifier: Apache-2.0 -->
# bleib import v1

A bleib import file is UTF-8 JSON. It can be opened locally from a file or pasted from an AI's own Copy control. Keep each fact in a short first-person sentence. Sections describe the content. A kind hint is informational and has no effect on privacy or sharing.

The local reader accepts at most 96 KiB and 200 entries across all sections. Item text must be 2–500 characters after trimming. It rejects markup, URLs, and Unicode control and format characters. If a chat response includes several fenced code blocks, the last is the candidate. Structured validation errors reject that candidate. If JSON syntax is missing or broken, the reader can recover tagged lines and recognizable first-person statements. An empty result prompts a retry.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "title": "bleib import v1",
  "type": "object",
  "additionalProperties": false,
  "required": ["format", "version", "source", "language", "about", "preferences", "memories"],
  "properties": {
    "format": { "const": "bleib-import" },
    "version": { "const": 1 },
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
              "kind": { "type": "string", "pattern": "^[a-z][a-z.-]{0,39}$" }
            }
          }
        ]
      }
    }
  }
}
```
