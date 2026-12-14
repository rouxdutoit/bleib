// Extension pages forbid eval. Zod probes for it with `new Function` while it builds its first object schema, and Firefox
// logs that blocked probe as a CSP error. Jitless parsing skips the probe; import this before anything that builds a schema.
import { config } from 'zod';

config({ jitless: true });
