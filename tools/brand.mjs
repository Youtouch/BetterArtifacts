// The compact Take B drawing has extra clearance inside the loop at tab and header sizes.
// Embed it so downloaded tools work without a server or a neighbouring image file.
import { readFileSync } from 'node:fs';

const mark = readFileSync(new URL('./front/mark.svg', import.meta.url), 'utf8').trim();
export const favicon = `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(mark)}">`;
export const brandMark = mark.replace('<svg ', '<svg aria-hidden="true" ');

export function brandPage(template) {
  return template.replace('<!--FAVICON-->', favicon).replace('<!--MARK-->', brandMark);
}
