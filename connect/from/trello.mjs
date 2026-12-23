import { jsonOf, repliesFrom, splitReplies, stateWord, STATES, REVIEW, NEXT, OPEN_IT } from '../trackers.mjs';

// A board's JSON export, which every plan has: https://support.atlassian.com/trello/docs/exporting-data-from-trello/
export default {
  id: 'trello', name: 'Trello', group: 'Trackers', accept: ['.json'],
  what: 'Cards marked complete, or in a list called Done, become the answers for the next round.',
  how: [NEXT, OPEN_IT],
  options: { done: { ...STATES.done, label: 'Lists that mean done', help: 'only if yours isn\'t Done; commas between' }, wontdo: { ...STATES.wontdo, label: 'Lists that mean won\'t do', help: 'only if yours isn\'t Won\'t do or Canceled' }, review: REVIEW },
  read({ files, options }) {
    const { given, rest } = splitReplies(files);
    return repliesFrom(rest.flatMap((f) => {
      const b = jsonOf(f);
      if (!Array.isArray(b.cards) || !Array.isArray(b.lists)) throw new Error(`${f.name} is not a Trello board: in Trello, the board's menu > Print, export, and share > Export as JSON`);
      const list = new Map(b.lists.map((l) => [l.id, l.name])), said = new Map();
      for (const a of [...(b.actions || [])].filter((a) => a.type === 'commentCard').sort((a, c) => String(a.date).localeCompare(String(c.date)))) said.set(a.data?.card?.id, a.data?.text || '');
      return b.cards.map((c) => {
        const word = stateWord(list.get(c.idList), options);
        return { id: c.shortUrl || c.idShort ? `card ${c.idShort ?? c.shortUrl}` : '', text: `${c.name}\n${c.desc || ''}`, state: word === 'wontdo' ? 'wontdo' : c.dueComplete || word === 'done' ? 'done' : 'open', said: said.get(c.id) || '' };
      });
    }), { given, review: options.review });
  },
};
