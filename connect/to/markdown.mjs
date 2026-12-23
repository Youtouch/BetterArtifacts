import { issuesText } from '../notes.mjs';
import { trackerNotes, mergedSay, refLine } from '../trackers.mjs';

export default {
  id: 'markdown', name: 'Markdown', group: 'Trackers', ext: 'md', takes: 'notes', guide: 'trackers',
  what: 'A checklist anyone can read, for a wiki, a chat or an AI agent.',
  how: ['Paste it, or keep the file in your project.'],
  notes: trackerNotes,
  write({ docs, notes }) {
    const same = notes.every((x) => x.review === notes[0].review && x.round === notes[0].round);
    return { text: `${issuesText(notes.map((x) => ({ ...x, body: [...x.lines, refLine(x)].join('\n') })), 'md', same ? docs[0] : { title: 'several reviews' }).trimEnd()}\n`, say: mergedSay(docs) };
  },
};
