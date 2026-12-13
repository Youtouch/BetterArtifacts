#!/usr/bin/env node
// BetterArtifacts CLI. Output is terse on purpose: agents read it.

import fs from 'node:fs';
import path from 'node:path';
import { Store } from '../src/server/store.js';
import { validateProposal, digest, applyFeedback } from '../src/server/proposals.js';

const HELP = `ba: live knobs, variant proposals and compact feedback for games

  ba dev [dir] [--port 5177] [--host 127.0.0.1]   serve the game + Studio at /__ba/
  ba knobs                                        list knobs, one line each
  ba propose <file.json | ->                      validate and add a proposal
  ba feedback [--peek] [--all] [--json]           print new verdicts (marks them read)
  ba wait [--timeout 900]                         block until a verdict arrives, then print it
  ba apply <feedback-id> [--variant B]            write the pick + tweaks into ba.tuning.json
  ba status                                       one-line summary

Options: --dir <game folder> (default: current folder)`;

function parse(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      if (v !== undefined) args[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith('--')) args[k] = argv[++i];
      else args[k] = true;
    } else args._.push(a);
  }
  return args;
}

function fmtVal(v) {
  return typeof v === 'string' ? v : JSON.stringify(v);
}

function knobLine(id, k, tuned) {
  let range = '';
  if (k.type === 'number' && (k.min != null || k.max != null)) range = ` [${k.min ?? ''}..${k.max ?? ''}]`;
  if (k.type === 'choice' && k.options) range = ` [${k.options.join('|')}]`;
  const t = tuned !== undefined && tuned !== k.default ? ` tuned=${fmtVal(tuned)}` : '';
  return `${id} ${k.type} ${fmtVal(k.default)}${t}${range}${k.note ? ` # ${k.note}` : ''}`;
}

function readInput(src) {
  if (!src) throw new Error('usage: ba propose <file.json | ->');
  return JSON.parse(src === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(src, 'utf8'));
}

async function main() {
  const args = parse(process.argv.slice(2));
  const cmd = args._[0];
  const dir = path.resolve(args.dir || (cmd === 'dev' && args._[1]) || '.');
  const store = new Store(dir);

  switch (cmd) {
    case 'dev': {
      const { createDevServer } = await import('../src/server/dev-server.js');
      const dev = createDevServer({ root: dir, log: (m) => console.log(`[ba] ${m}`) });
      const port = Number(args.port || process.env.BA_PORT || 5177);
      const host = args.host || '127.0.0.1';
      await dev.listen(port, host);
      const base = `http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`;
      console.log(`[ba] game    ${base}/`);
      console.log(`[ba] studio  ${base}/__ba/`);
      console.log(`[ba] folder  ${dir}`);
      return;
    }
    case 'knobs': {
      const { knobs = {} } = store.registry();
      const tuning = store.tuning();
      const ids = Object.keys(knobs);
      if (!ids.length) return console.log('no knobs yet: run `ba dev` and open the game once');
      for (const id of ids) console.log(knobLine(id, knobs[id], tuning[id]));
      return;
    }
    case 'propose': {
      const input = readInput(args._[1]);
      const { proposal, errors, warnings } = validateProposal(input, store);
      for (const w of warnings) console.log(`warn ${w}`);
      if (errors.length) {
        for (const e of errors) console.log(`error ${e}`);
        process.exitCode = 1;
        return;
      }
      const existed = !!store.proposal(proposal.id);
      store.saveProposal(proposal);
      if (existed && store.feedback(proposal.id)) {
        // A new round of the same question: keep the old verdict out of the inbox.
        store.markConsumed([proposal.id]);
      }
      console.log(`ok ${proposal.id} (${proposal.variants.length} variants, ${proposal.mode}${proposal.blind ? ', blind' : ''})${existed ? ' replaced' : ''}`);
      return;
    }
    case 'feedback': {
      const list = args.all ? store.feedbackList() : store.unconsumed();
      if (!list.length) return console.log('no new feedback');
      if (args.json) console.log(JSON.stringify(list, null, 2));
      else for (const fb of list) console.log(digest(fb));
      if (!args.peek) store.markConsumed(list.map((f) => f.id));
      return;
    }
    case 'wait': {
      const timeout = Number(args.timeout || 900) * 1000;
      const start = Date.now();
      while (Date.now() - start < timeout) {
        const list = store.unconsumed();
        if (list.length) {
          for (const fb of list) console.log(digest(fb));
          store.markConsumed(list.map((f) => f.id));
          return;
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      console.log('timeout: no feedback yet');
      process.exitCode = 2;
      return;
    }
    case 'apply': {
      const id = args._[1];
      if (!id) throw new Error('usage: ba apply <feedback-id> [--variant B]');
      const { changed } = applyFeedback(store, id, typeof args.variant === 'string' ? args.variant : undefined);
      const keys = Object.keys(changed);
      console.log(keys.length ? `tuned ${keys.map((k) => `${k}=${fmtVal(changed[k])}`).join(' ')}` : 'no change');
      return;
    }
    case 'status': {
      const reg = store.registry().knobs || {};
      const props = store.proposals();
      const fb = store.feedbackList();
      const answered = new Set(fb.filter((f) => f.proposal).map((f) => f.proposal));
      const open = props.filter((p) => !answered.has(p.id)).map((p) => p.id);
      console.log(
        `${Object.keys(reg).length} knobs | ${Object.keys(store.tuning()).length} tuned | ` +
          `${props.length} proposals (${open.length} open${open.length ? `: ${open.join(', ')}` : ''}) | ` +
          `${store.unconsumed().length} new feedback`,
      );
      return;
    }
    case undefined:
    case 'help':
    case '--help':
      console.log(HELP);
      return;
    default:
      console.log(`unknown command "${cmd}"\n\n${HELP}`);
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`error ${err.message}`);
  process.exitCode = 1;
});
