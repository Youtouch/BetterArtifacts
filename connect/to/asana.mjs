import { csvText } from '../notes.mjs';
import { trackerNotes, mergedSay, accounts, textBody, ownLabels, PRIORITY, PEOPLE } from '../trackers.mjs';

// Name must come first and an assignee is an e-mail address; columns it doesn't know become custom fields, or go to the
// description on a free plan. https://help.asana.com/s/article/preparing-data-for-csv-import
export default {
  id: 'asana', name: 'Asana', group: 'Trackers', ext: 'csv', takes: 'notes',
  what: 'Tasks with name, description, assignee, priority and labels, for the CSV importer.',
  how: ['Open the project, the arrow beside its name, Import, CSV, and pick the file.', 'Check the columns in the preview: Priority and Labels become custom fields, or part of the description on a free plan.', 'Finish the import; the tasks are in the project.'],
  options: { people: { ...PEOPLE, help: 'for assigned notes, their e-mail in Asana: Mia=mia@example.com' } },
  notes: trackerNotes,
  write({ docs, notes, options }) {
    const at = accounts(options.people), mail = (x) => [at(x.assignee), x.assignee].find((s) => /^\S+@\S+$/.test(s || '')) || '';
    const say = mergedSay(docs);
    if (notes.some((x) => x.assignee && !mail(x))) say.push('Asana finds people by e-mail only: name them under "Who is who" (--people "Mia=mia@example.com"). Until then who a note is for is in its description.');
    return { text: csvText([['Name', 'Description', 'Assignee', 'Priority', 'Labels'], ...notes.map((x) => [x.title, textBody(x), mail(x), PRIORITY[x.priority] || '', ownLabels(x).join(',')])]), say };
  },
};
