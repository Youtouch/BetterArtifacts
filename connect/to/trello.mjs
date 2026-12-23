import { trackerNotes, mergedSay, oneLineNote } from '../trackers.mjs';

// Trello imports no files; text pasted into a new card makes a card per line (https://support.atlassian.com/trello/docs/importing-data-into-trello/),
// with the line as its title and nothing in its description. So the line holds all of the note.
export default {
  id: 'trello', name: 'Trello', group: 'Trackers', ext: 'txt', takes: 'notes',
  what: 'One line per note, to paste into a list: Trello makes a card from each line.',
  how: ['Open the file, select all and copy.', 'In Trello, press Add a card in the list you want and paste.', 'Choose to make a card per line. Trello can\'t import descriptions or labels from a file, so each line has everything in it.'],
  notes: trackerNotes,
  write({ docs, notes }) {
    return { text: `${notes.map(oneLineNote).join('\n')}\n`, say: mergedSay(docs) };
  },
};
