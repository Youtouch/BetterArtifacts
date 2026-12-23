import { csvText } from '../notes.mjs';
import { trackerNotes, mergedSay, accounts, textBody, ownLabels, PEOPLE } from '../trackers.mjs';

// Priority is a number (1 urgent, 2 high, 3 normal, 4 low), several tags are parted by a comma and no space.
// https://help.clickup.com/hc/en-us/articles/6310876671255-Supported-fields-for-data-file-imports
const LEVEL = { high: 2, medium: 3, low: 4 };
export default {
  id: 'clickup', name: 'ClickUp', group: 'Trackers', ext: 'csv', takes: 'notes',
  what: 'Tasks with name, description, priority, tags and assignee, for the spreadsheet importer.',
  how: ['Settings > Imports / Exports > Import items > Spreadsheet, and choose the List.', 'Leave the delimiter on Comma and pick the file.', 'Match each column to the field with the same name, look over the review step, then Import into ClickUp.'],
  options: { people: { ...PEOPLE, help: 'for assigned notes, their e-mail in ClickUp: Mia=mia@example.com' } },
  notes: trackerNotes,
  write({ docs, notes, options }) {
    const at = accounts(options.people);
    return { text: csvText([['Task Name', 'Description', 'Priority', 'Tags', 'Task assignee'], ...notes.map((x) => [x.title, textBody(x), LEVEL[x.priority] || '', ownLabels(x).join(','), at(x.assignee) || x.assignee || ''])]), say: mergedSay(docs) };
  },
};
