import { csvReplies, STATES, REVIEW, NEXT, OPEN_IT } from '../trackers.mjs';

// GitLab's export: https://docs.gitlab.com/user/project/issues/csv_export
export default {
  id: 'csv', name: 'Any other tracker (CSV)', group: 'Trackers', accept: ['.csv'], guide: 'trackers',
  what: 'A CSV export with a status column, from GitLab, Azure DevOps, Asana, Notion, ClickUp or a sheet.',
  how: [NEXT, OPEN_IT],
  options: { status: { label: 'Status column', value: '', help: 'its heading, only if it isn\'t Status or State' }, ...STATES, review: REVIEW },
  read: csvReplies,
};
