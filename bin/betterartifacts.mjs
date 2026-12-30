#!/usr/bin/env node
// One command for everything in BetterArtifacts. Without a checkout: npx github:Youtouch/BetterArtifacts <command>.
// Each command runs the tool in tools/ that does the work; see README.md and docs/ for what each one does.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ME } from '../tools/say.mjs';
import { isTextJob } from '../tools/text-review.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tool = (f) => join(root, f);
let [cmd, ...args] = process.argv.slice(2);
if (cmd === 'help' && args.length) { cmd = args[0]; args = ['--help']; } // help compare
const REVIEW = ['read', 'new', 'capture', 'next', 'merge', 'split', 'issues', 'apply', 'wait', 'doctor', 'ask'];
const FORMAT = ['validate', 'migrate', 'summary'];
const HELP = `betterartifacts ${JSON.parse(readFileSync(tool('package.json'), 'utf8')).version}: review pages for game work made with an AI agent

  show <files...> --out <folder>                 2 to 9 clips, pictures, sounds or models side by side
  build <review.json | page.html> <out-folder>   build one review page (one HTML file)
  look <page.html | folder>                      a picture of a built page, and any text that is cut off
  check <page.html>                              check a page before building
  lock <page.html> [out.html]                    encrypt a page; it opens with a passphrase
  shots [folder] [--git main]                    what a visual test runner or a branch changed, to accept or reject
  shots apply <feedback.json> --review <folder>  the accepted pictures into the runner's reference folder
  pr <feedback.json | review folder>             a review as a pull request comment, with its pictures (never posts)
  choose <folder> --out <folder> [--limit 15]    many pictures to choose from: keep, maybe or no on each
  compare <before> <after> --out <folder>        two folders of pictures, or a Playwright test-results folder: accept or reject what changed
  document <file.md...> --out <folder>           Markdown or text to comment on, strike and rewrite; apply writes the edits in
  document <v1.pdf> [<v2.pdf>] --out <folder>    a document page by page, or its versions side by side
  pages <a.html> <b.html>... --out <folder>      working web pages or prototypes side by side, with notes on them
  accept <review.json> <feedback.json> [--dry]   accepted pictures replace the old files
  session <pages...> [--out f] [--title t]       several pages in one file, one send for all
  split <name.session.json> [folder]             a session file back into one feedback file per page
  new <folder> [export.json] [--from config]     start a review.json
  read <feedback.json | folder>                  what came back: the decision, their words, the values, the next command
  next <review.json> <feedback.json | folder>    start the next round and a reply skeleton
  merge <folder | files>                         merge several reviewers' feedback
  issues <feedback.json> [--format md|csv|github]  turn feedback into issues
  file-issues <feedback.json> --repo owner/name  make GitHub issues of the notes with gh (asks first)
  connect                                        the apps notes can go to and come from
  export <feedback.json> --to <app>              notes for Premiere, Resolve, a tracker… (connect lists them)
  import <app> <files...>                        what another app wrote, into a review
  figma comments | review | send                 Figma comments for an agent, frames as a review, notes back
  audio desk | build | notes | wwise             mixes, stems, dialogue takes, picture sync and Wwise
  apply <feedback.json> [--dry] [--skip name]    write the pick into JSON, CSS, theme, token and Godot files, or their edits into a text
  capture | wait | doctor | ask                  engine bridges (see docs/ENGINES.md)
  validate <file | folder>                       check Review Format files against the schemas
  migrate <file>                                 add the format version to older files
  summary <file>                                 what a reader gets out of a file (conformance)
  conformance [-- <reader command>]              run the conformance suite against a reader
  setup [agent...] [--dry] [--remove]            make it work in Claude Code, Cursor, Codex, Gemini, Copilot…
  serve | site | mcp                             local server, examples gallery, optional MCP server
  where                                          the folder this copy is in
  help <command>                                 every option of one command

https://github.com/Youtouch/BetterArtifacts`;

/* The commands whose tool would take --help for a file or a folder, or start and wait. The others answer it themselves. */
const FORMATS = `${ME} validate <file.json | folder>...     are these Review Format files right? Says what isn't; exit code 1 when something is wrong
       ${ME} migrate <file.json>... [--dry]          adds the format version to older files, in place
       ${ME} summary <file.json>                     what a reader gets out of one file, as one line of JSON`;
const OWN = {
  lock: `${ME} lock <page.html> [out.html] [--passphrase-file file]
Encrypts a page; it opens in the browser with the passphrase. Without a file the passphrase comes from BA_PASSPHRASE, or is asked for.`,
  session: `${ME} session <page.html | review.json> <page.html | review.json>... [--out session.html] [--title t]
Several pages in one file, gone through one after another, with one Send. "split" takes the file it saves apart again.`,
  serve: `${ME} serve <folder of built pages, or one page's folder> [--db ReviewKit/db] [--port 4417]
Serves the pages on this computer only, at http://localhost:4417/, until it is stopped. Send saves <db>/feedback/<review>-r<round>-local.json, and
the page shows answers from <db>/agent/<review>.json. A page also works without it, opened as a file.`,
  site: `${ME} site [out folder]
Builds this kit's own examples and add-ons into one folder with a gallery (site/ in this copy when left out).`,
  mcp: `${ME} mcp [--root <folder>]... [--write]
The MCP server a coding agent starts by itself; it talks over standard input and output. "setup" writes it into an agent's settings.
  --root    where feedback files are looked for (the folder it starts in); more than one is fine, the first is the project
  --write   it may also build pages and write replies, inside the first folder only`,
  hook: `${ME} hook
Started by Claude Code, not by people: "setup claude --hook" adds it. It waits for a Send and tells the session.`,
  conformance: `${ME} conformance [-- <reader command>]
Runs the Review Format's test files against a reader (ours when none is given): the command gets one file and prints one line of JSON.`,
  validate: FORMATS, migrate: FORMATS, summary: FORMATS,
};

let argv;
if (OWN[cmd] && args.slice(0, args.includes('--') ? args.indexOf('--') : undefined).some((a) => a === '--help' || a === '-h')) { console.log(`usage: ${OWN[cmd]}`); process.exit(0); }
if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') { console.log(HELP); process.exit(cmd ? 0 : 2); }
else if (cmd === '--version' || cmd === '-v') { console.log(JSON.parse(readFileSync(tool('package.json'), 'utf8')).version); process.exit(0); }
else if (cmd === 'build') argv = [tool(/\.html?$/i.test(args[0] || '') ? 'tools/build.mjs' : 'tools/review.mjs'), ...args];
else if (cmd === 'check') argv = [tool('tools/check.mjs'), ...args];
else if (cmd === 'lock') argv = [tool('tools/lock.mjs'), ...args];
else if (cmd === 'document' && isTextJob(args)) argv = [tool('tools/text-review.mjs'), ...args];
else if (['choose', 'compare', 'document', 'accept'].includes(cmd)) argv = [tool('tools/set.mjs'), cmd, ...args];
else if (cmd === 'show' || cmd === 'look') argv = [tool(`tools/${cmd}.mjs`), ...args];
else if (cmd === 'pages') argv = [tool('tools/pages.mjs'), ...args];
else if (cmd === 'session') argv = [tool('tools/session.mjs'), ...args];
else if (cmd === 'shots' || cmd === 'pr') argv = [tool(`tools/${cmd}.mjs`), ...args];
else if (cmd === 'connect') argv = [tool('tools/connect.mjs'), ...args];
else if (cmd === 'export' || cmd === 'import') argv = [tool('tools/connect.mjs'), cmd, ...args];
else if (cmd === 'figma') argv = [tool('tools/figma.mjs'), ...args];
else if (cmd === 'audio') argv = [tool('tools/audio.mjs'), ...args];
else if (cmd === 'file-issues') argv = [tool('tools/issues-github.mjs'), ...args];
else if (REVIEW.includes(cmd)) argv = [tool('tools/review.mjs'), cmd, ...args];
else if (FORMAT.includes(cmd)) argv = [tool('tools/format.mjs'), cmd, ...args];
else if (cmd === 'conformance') argv = [tool('conformance/run.mjs'), ...args];
else if (cmd === 'where') { console.log(resolve(root)); process.exit(0); }
else if (['serve', 'site', 'mcp', 'setup', 'hook'].includes(cmd)) argv = [tool(`tools/${cmd}.mjs`), ...args];
else { console.error(`unknown command "${cmd}"\n\n${HELP}`); process.exit(2); }
const r = spawnSync(process.execPath, argv, { stdio: 'inherit' });
process.exit(r.status ?? 1);
