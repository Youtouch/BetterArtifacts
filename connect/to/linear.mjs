import { csvText } from '../notes.mjs';
import { trackerNotes, mergedSay, accounts, textBody, ownLabels, PRIORITY, PEOPLE } from '../trackers.mjs';

// The columns Linear's own importer reads from its "Linear (CSV export)" choice: labels parted by ", ", the assignee by
// full name or e-mail. https://linear.app/docs/cli-importer and packages/import in github.com/linear/linear
export default {
  id: 'linear', name: 'Linear', group: 'Trackers', ext: 'csv', takes: 'notes',
  what: 'Issues with title, description, priority, labels and assignee, for Linear\'s own importer.',
  how: ['You need to be an admin of the workspace, and an API key from Settings > Security & access.', 'In a terminal: npx @linear/import, then "Linear (CSV export)" and this file.', 'Pick the team. To keep who each note is for, answer No to "assign these issues to yourself" and choose [Provided assignee].'],
  options: { people: PEOPLE },
  notes: trackerNotes,
  write({ docs, notes, options }) {
    const at = accounts(options.people);
    return { text: csvText([['Title', 'Description', 'Priority', 'Assignee', 'Labels'], ...notes.map((x) => [x.title, textBody(x, '\n\n'), PRIORITY[x.priority] || 'No priority', at(x.assignee) || x.assignee || '', ownLabels(x).join(', ')])]), say: mergedSay(docs) };
  },
};
