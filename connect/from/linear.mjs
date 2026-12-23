import { csvReplies, STATES, REVIEW, NEXT, OPEN_IT } from '../trackers.mjs';

// ID, Title, Description, Status, Completed and Canceled dates and more, but no comments: https://linear.app/docs/exporting-data
export default {
  id: 'linear', name: 'Linear', group: 'Trackers', accept: ['.csv'],
  what: 'Completed and canceled issues become the answers for the next round.',
  how: [NEXT, OPEN_IT],
  options: { ...STATES, review: REVIEW },
  read: csvReplies,
};
