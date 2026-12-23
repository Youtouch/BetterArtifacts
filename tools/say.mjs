// What a tool prints for somebody to type next has to work as it stands.
import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** This tool's name on the command line: through npx it isn't installed, so "betterartifacts" alone would not be found. */
export const ME = /[\\/]_npx[\\/]/.test(import.meta.url) ? 'npx github:Youtouch/BetterArtifacts' : 'betterartifacts';
/** Where a guide is to be read: through npx there is no docs folder to look in. */
export const guide = (f) => `https://github.com/Youtouch/BetterArtifacts/blob/main/docs/${f}`;
/** A path as one word in a command. File names come from other people too: one must not end the command or start an option. */
export function word(p) {
  const s = String(p).split('\\').join('/').replace(/[\x00-\x1f\x7f\u2028\u2029]+/g, '?').replace(/^-/, './-');
  if (/^[\w./:-]+$/.test(s)) return s;
  return /["$`!]/.test(s) && process.platform !== 'win32' ? `'${s.replace(/'/g, "'\\''")}'` : `"${s.replace(/"/g, '\\"')}"`;
}
/** Whether a file is the one Node was started with, also through a linked folder (then Node gives the file's real path, and argv the link's). */
export function ran(url) { try { return url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } }
