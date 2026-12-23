import { csvReplies, STATES, REVIEW, NEXT, OPEN_IT } from '../trackers.mjs';

// Export > CSV (all fields): Status, Status Category, Resolution, and one Comment column per comment, oldest first.
// https://support.atlassian.com/automation/kb/how-to-export-issues-from-jira-cloud-in-csv-format/
export default {
  id: 'jira', name: 'Jira', group: 'Trackers', accept: ['.csv'],
  what: 'Done and won\'t-do work items become the answers for the next round, with their last comment.',
  how: [NEXT, OPEN_IT],
  options: { ...STATES, review: REVIEW },
  read: csvReplies,
};
