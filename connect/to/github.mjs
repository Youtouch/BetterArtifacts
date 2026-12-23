import { trackerNotes, mergedSay, accounts, mdBody, PEOPLE } from '../trackers.mjs';

export default {
  id: 'github', name: 'GitHub', group: 'Trackers', ext: 'json', takes: 'notes',
  what: 'A file of issues: title, body and labels, each with a hidden reference so the answers find their way back.',
  how: ['To make the issues: npx github:Youtouch/BetterArtifacts file-issues <feedback file> --repo owner/name. It shows the list, asks, and never files a note twice.', 'GitHub has no import for issue files, so this file is for a script or an AI agent: each entry is what "create an issue" takes in GitHub\'s API.'],
  options: { people: { ...PEOPLE, help: 'for assigned notes, their GitHub name: Mia=mia-dev' } },
  notes: trackerNotes,
  write({ docs, notes, options }) {
    const at = accounts(options.people);
    return { text: `${JSON.stringify(notes.map((x) => { const who = at(x.assignee).replace(/^@/, ''); return { title: x.title, body: mdBody(x), labels: x.labels, ...(who ? { assignees: [who] } : {}) }; }), null, 1)}\n`, say: mergedSay(docs) };
  },
};
