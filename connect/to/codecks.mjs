import { csvText } from '../notes.mjs';
import { trackerNotes, mergedSay, accounts, textBody, ownLabels, PRIORITY, PEOPLE } from '../trackers.mjs';

// Headings its importer finds by itself, tags parted by commas: https://manual.codecks.io/import/
export default {
  id: 'codecks', name: 'Codecks', group: 'Trackers', ext: 'csv', takes: 'notes',
  what: 'Cards with title, content, owner, priority and tags, for the CSV importer.',
  how: ['Organization Settings, CSV Importer at the bottom, and pick the file.', 'Choose the deck the cards go in.', 'Title, content, owner, priority and tags are matched already; say which of its three priorities High, Medium and Low are.'],
  options: { people: { ...PEOPLE, help: 'their user name, full name or e-mail in Codecks' } },
  notes: trackerNotes,
  write({ docs, notes, options }) {
    const at = accounts(options.people);
    return { text: csvText([['Title', 'Content', 'Owner', 'Priority', 'Tags'], ...notes.map((x) => [x.title, textBody(x), at(x.assignee) || x.assignee || '', PRIORITY[x.priority] || '', ownLabels(x).join(',')])]), say: mergedSay(docs) };
  },
};
