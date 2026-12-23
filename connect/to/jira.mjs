import { jiraCsv } from '../notes.mjs';
import { trackerNotes, mergedSay, accounts, textBody, ownLabels, PEOPLE } from '../trackers.mjs';

export default {
  id: 'jira', name: 'Jira', group: 'Trackers', ext: 'csv', takes: 'notes',
  what: 'Work items with summary, type, priority, description and labels, for Jira\'s CSV import.',
  how: ['In Jira, run any search so the list of work items opens, then the ••• menu (More options) > Import issues from CSV. An admin can also use Settings > System > External System Import.', 'Pick the file and the space.', 'Map the columns to the fields with the same names, then Validate and Begin import. Every Labels column goes to Labels.'],
  options: { people: { ...PEOPLE, help: 'for assigned notes, their e-mail in Jira: Mia=mia@studio.com' } },
  notes: trackerNotes,
  write({ docs, notes, options }) {
    const at = accounts(options.people), say = mergedSay(docs);
    if (notes.length > 250) say.push('Jira takes 250 work items at a time from someone who isn\'t an admin.');
    return { text: jiraCsv(notes.map((x) => ({ ...x, body: textBody(x), labels: ownLabels(x), assignee: '', account: at(x.assignee) }))), say };
  },
};
