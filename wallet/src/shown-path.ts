import { homedir } from 'node:os';
import { sep } from 'node:path';

// A path the way people read it in a message: ~ for their home folder.
export function shownPath(path: string, home = homedir()) {
  if (path === home) return '~';
  return path.startsWith(home + sep) ? '~' + path.slice(home.length) : path;
}
