import { csvText } from '../notes.mjs';
import { trackerNotes, mergedSay, accounts, textBody, ownLabels, shortRef, PRIORITY, PEOPLE } from '../trackers.mjs';

// Any CSV with a heading row becomes a database, a row to a page: https://www.notion.com/help/import-data-into-notion
export default {
  id: 'notion', name: 'Notion', group: 'Trackers', ext: 'csv', takes: 'notes',
  what: 'A database with one row per note: status, priority, labels, who it is for, and where it is in the project.',
  how: ['Settings > Import > CSV (or type /csv on a page), and pick the file.', 'To add to a database you have: its ••• menu > Merge with CSV. The columns need the same names.', 'Turn Status and Priority into Select and Labels into Multi-select if you want to filter by them.'],
  options: { people: { ...PEOPLE, help: 'how you write them in Notion' } },
  notes: trackerNotes,
  write({ docs, notes, options }) {
    const at = accounts(options.people);
    return { text: csvText([['Name', 'Status', 'Priority', 'Labels', 'For', 'From', 'Option', 'Part', 'Where in the project', 'Description', 'Review reference'],
      ...notes.map((x) => [x.title, 'Not started', PRIORITY[x.priority] || '', ownLabels(x).join(', '), at(x.assignee) || x.assignee || '', x.by || '', x.label || '', x.part || '', x.where || '', x.lines.join('\n'), `[${shortRef(x)}]`])]), say: mergedSay(docs) };
  },
};
