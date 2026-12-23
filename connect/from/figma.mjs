import { commentsFeedback, figmaLink } from '../figma-notes.mjs';

export default {
  id: 'figma', name: 'Figma', group: 'Design', accept: ['.json'],
  what: 'A file\'s open comments as review notes an agent can read, from the JSON Figma\'s API returns.',
  how: ['Add the comments file: what GET /v1/files/<key>/comments returns, saved as .json.', 'Add what GET /v1/files/<key>/nodes?ids=… returns too, for the names of the frames and layers.', 'Give the saved .txt to your agent, or the .feedback.json to any app under Notes out.'],
  options: {
    link: { label: 'Link to the file', value: '', help: 'optional, for links back to each frame' },
    resolved: { label: 'Resolved comments', value: 'leave out', choices: ['leave out', 'include'] },
  },
  read({ files, options }) {
    let comments = null, nodes = null, name = '';
    for (const f of files) {
      let d;
      try { d = JSON.parse(f.text.replace(/^\uFEFF/, '')); } catch { throw new Error(`${f.name}: not JSON. Save the API's answer as it is`); }
      if (d?.err || d?.error === true) throw new Error(`${f.name}: Figma answered with an error: ${d.err || d.message}`);
      if (Array.isArray(d) || Array.isArray(d?.comments)) comments = [...(comments || []), ...(Array.isArray(d) ? d : d.comments)];
      else if (d?.nodes || d?.document) { nodes = { name: d.name, nodes: { ...nodes?.nodes, ...(d.nodes || { [d.document.id]: d }) } }; name = d.name || name; }
      else throw new Error(`${f.name}: neither Figma's comments nor its nodes`);
    }
    if (!comments) throw new Error('no comments file here: save what GET /v1/files/<key>/comments returns');
    const r = commentsFeedback({ comments, nodes, name, link: options.link ? figmaLink(options.link) : null, resolved: options.resolved === 'include' });
    if (!r.count) throw new Error(r.resolved ? `every comment here is resolved (${r.resolved}); choose to include them if you want them` : 'no comments in this file');
    return {
      files: [{ name: `${r.doc.review}.feedback.json`, text: JSON.stringify(r.doc, null, 1) + '\n' }, { name: `${r.doc.review}.txt`, text: r.doc.digest + '\n' }],
      say: [`${r.count} comment${r.count === 1 ? '' : 's'}.`, ...(nodes ? [] : ['Without the nodes file, frames go by their ids and layers have no names.'])],
    };
  },
};
