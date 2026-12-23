import { csvText } from '../notes.mjs';
import { trackerNotes, mergedSay, accounts, mdBody, PEOPLE } from '../trackers.mjs';

// GitLab imports a title and a description and nothing else; quick actions, each on its own line of the description, do the
// rest. https://docs.gitlab.com/user/project/issues/csv_import and https://docs.gitlab.com/user/project/quick_actions
const quoted = (s) => (/^[\w\-?.&@]+$/.test(s) ? s : `"${s.replace(/"/g, '')}"`);
export default {
  id: 'gitlab', name: 'GitLab', group: 'Trackers', ext: 'csv', takes: 'notes',
  what: 'Issues with a title, a description and their labels, for GitLab\'s CSV import.',
  how: ['In the project, make the labels you want to keep (Manage > Labels): GitLab only sets labels that exist.', 'On the project\'s Issues page: Actions (the three dots, top right) > Import CSV, pick the file, Import issues. With no issues yet, Import CSV is in the middle of that page.', 'GitLab makes the issues in the background and mails you when it is done.'],
  options: { people: { ...PEOPLE, help: 'for assigned notes, their GitLab user name: Mia=mia.dev' } },
  notes: trackerNotes,
  write({ docs, notes, options }) {
    const at = accounts(options.people), all = [...new Set(notes.flatMap((x) => x.labels))];
    return {
      text: csvText([['title', 'description'], ...notes.map((x) => {
        const who = at(x.assignee).replace(/^@/, '');
        return [x.title, [mdBody(x, { gap: '\n\n', labels: x.labels }), '', `/label ${x.labels.map((l) => `~${quoted(l)}`).join(' ')}`, ...(who ? [`/assign @${who}`] : [])].join('\n')];
      })]),
      say: [`Labels used: ${all.join(', ')}.`, ...mergedSay(docs)],
    };
  },
};
