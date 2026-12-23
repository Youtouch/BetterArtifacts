// Reading files as people's tools leave them: Notepad and PowerShell on Windows put a mark (a BOM) in front of the
// text, or write it as UTF-16, and JSON.parse stops at both.
import { readFileSync } from 'node:fs';

export function readText(file) {
  const b = readFileSync(file);
  if (b[0] === 0xff && b[1] === 0xfe) return b.toString('utf16le', 2);
  if (b[0] === 0xfe && b[1] === 0xff) return Buffer.from(b.subarray(2, b.length - (b.length % 2))).swap16().toString('utf16le');
  return b.toString('utf8').replace(/^\uFEFF/, '');
}

// A folder's name as a review id: a-z, 0-9 and -. One with no such letter (体力バー) still gets an id of its own, so two
// reviews don't share their drafts and feedback files.
export function idFrom(name, fallback) {
  const id = String(name).toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '');
  return id || (name ? `${fallback}-${[...String(name)].map((c) => c.codePointAt(0).toString(36)).join('').slice(0, 24)}` : fallback);
}
