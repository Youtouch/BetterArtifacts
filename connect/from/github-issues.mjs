import { jsonOf, repliesFrom, splitReplies, REVIEW, NEXT, OPEN_IT } from '../trackers.mjs';

// What `gh issue list --json …` writes, or the same issues from GitHub's API.
const bot = (c) => /\[bot\]$|^(github-actions|stale|dependabot|renovate)$/i.test(c.author?.login || c.user?.login || '');
export default {
  id: 'github-issues', name: 'GitHub issues', group: 'Trackers', accept: ['.json'], guide: 'github',
  what: 'Closed issues become the answers for the next round: done, won\'t do, or a question.',
  how: [NEXT, OPEN_IT],
  options: { review: REVIEW },
  read({ files, options }) {
    const { given, rest } = splitReplies(files);
    const list = rest.flatMap((f) => { const d = jsonOf(f); return Array.isArray(d) ? d.flat() : [d]; }).filter((x) => x && !x.pull_request);
    if (!list.some((x) => typeof x.body === 'string')) throw new Error(list.length ? 'these issues came without their text. Export them with: gh issue list --state all --limit 1000 --json number,title,body,state,stateReason,labels,comments,url' : 'no issues in this file. gh lists only open ones unless you add --state all');
    return repliesFrom(list.map((x) => {
      const why = String(x.stateReason ?? x.state_reason ?? '').toLowerCase(), closed = /^closed$/i.test(x.state), pr = x.closedByPullRequestsReferences?.at?.(-1)?.number;
      const said = Array.isArray(x.comments) ? x.comments.filter((c) => !bot(c) && !c.isMinimized && String(c.body || '').trim()).pop()?.body : '';
      return { id: `#${x.number}`, text: `${x.title}\n${x.body || ''}`, state: !closed ? 'open' : /not_planned|duplicate/.test(why) ? 'wontdo' : 'done', said: said || '', ...(pr ? { how: ` by #${pr}` } : {}) };
    }), { given, review: options.review });
  },
};
