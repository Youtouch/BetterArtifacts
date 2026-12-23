import { csvText } from '../notes.mjs';
import { trackerNotes, mergedSay, htmlBody, ownLabels, shortRef } from '../trackers.mjs';

// https://learn.microsoft.com/azure/devops/boards/queries/import-work-items-from-csv : Work Item Type and Title are needed,
// long text is HTML, State and Assigned To aren't allowed on new items, 1,000 items a file.
const FIRST = { high: 1, medium: 2, low: 3 };
export default {
  id: 'azure-devops', name: 'Azure DevOps', group: 'Trackers', ext: 'csv', takes: 'notes',
  what: 'Work items with title, description, priority and tags, for Azure Boards\' CSV import.',
  how: ['Boards > Queries > Import work items, choose the file, Import.', 'Look over the list it shows, then Save items.'],
  options: {
    type: { label: 'Work item type', value: 'Task', help: 'Task is in every process; or Issue, User Story, Product Backlog Item' },
    bug: { label: 'Type for notes labeled bug', value: 'Task', help: 'Bug, unless your project uses the Basic process, which has none' },
  },
  notes: trackerNotes,
  write({ docs, notes, options }) {
    // a Bug shows its text under Repro Steps; everything else under Description
    const type = (x) => (x.labels.includes('bug') ? options.bug : options.type) || 'Task', steps = notes.some((x) => /^bug$/i.test(type(x)));
    const say = mergedSay(docs);
    if (notes.length > 1000) say.push('Azure Boards takes 1,000 work items a file: split this one.');
    if (notes.some((x) => x.assignee)) say.push('Azure Boards doesn\'t take Assigned To on new items; who a note is for is in its description.');
    return {
      text: csvText([['Work Item Type', 'Title', 'Description', ...(steps ? ['Repro Steps'] : []), 'Priority', 'Tags'], ...notes.map((x) => {
        const isBug = /^bug$/i.test(type(x)), body = htmlBody(x);
        // the reference is in the title too: its query export has the title but usually not the description
        return [type(x), `${x.title} [${shortRef(x)}]`, isBug ? '' : body, ...(steps ? [isBug ? body : ''] : []), FIRST[x.priority] || 2, ownLabels(x).map((l) => l.replace(/^@+/, '')).join('; ')];
      })]),
      say,
    };
  },
};
