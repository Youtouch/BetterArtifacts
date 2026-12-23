import { writePsd } from '../psd.mjs';
import { notesByPerson, noteGroups, picturesApart } from '../layers.mjs';
import { reviewPictures } from '../review-page.mjs';
import { strokeFont } from '../draw.mjs';
import { fileSlug } from '../values.mjs';

export default {
  id: 'psd', name: 'Photoshop, Krita, Procreate and others (.psd)', group: 'Art', ext: 'psd', takes: 'notes', all: true,
  what: 'Notes and drawings as layers over the picture, a group for each person.',
  how: ['Open the .psd: Photoshop, Krita, Procreate, Clip Studio Paint, Affinity and GIMP all read it.', 'Each note is a layer named with its words. Hide or delete it when it\'s done.', 'Working in your own file? Drag the group with the notes onto it.'],
  extra: { id: 'picture', label: 'The review page or the picture', accept: '.html,.htm,image/*', help: 'The page brings every option\'s picture and the exact spots. Without either, the notes come on a clear background.' },
  options: { words: { label: 'Words on the picture', value: 'yes', choices: ['yes', 'no'], help: 'they are in the layers\' names either way' } },
  prepare: reviewPictures,
  write({ docs, option, options = {}, ready = {} }) {
    docs = docs.map(picturesApart);
    const d = docs[0], many = docs.some((x) => x.set), stageOf = (id) => docs.map((x) => x.options?.[id]?.stage).find(Boolean) || stage, stage = d.stage || [1280, 720], font = ready.font || strokeFont, say = [...(ready.say || [])], unsaid = [];
    const all = [...new Set(docs.flatMap((x) => Object.keys(x.options || {})))], label = (id) => docs.map((x) => x.options?.[id]?.label).find(Boolean) || id;
    if (option && !all.includes(option)) throw new Error(`no option "${option}" here; there is ${all.join(', ')}`);
    const picks = docs.map((x) => x.pick).filter(Boolean), pick = picks[0];
    // the options that have notes, the pick first; the round's own words go with the first one only
    const noted = all.filter((id) => (!option || id === option) && notesByPerson(docs, id, { overall: false }).length).sort((a, b) => (b === pick) - (a === pick));
    if (!noted.length) { const id = option || pick || all[0]; if (id == null || !notesByPerson(docs, id).length) throw new Error('no notes here to draw'); noted.push(id); }
    const shots = noted.map((id) => ready.pictures?.[id] || ready.any || null), found = shots.filter(Boolean);
    const big = [0, 1].map((k) => Math.max(...noted.map((id) => stageOf(id)[k])));
    // as big as the biggest picture; with none, the page's own size, doubled when that is small, so the words are sharp
    const zoom = found.length ? 0 : Math.max(...big) < 1600 && Math.max(...big) > 400 ? 2 : 1;
    const W = found.length ? Math.max(...found.map((x) => x.image.width)) : Math.round(big[0] * zoom), H = found.length ? Math.max(...found.map((x) => x.image.height)) : Math.round(big[1] * zoom);
    let small = false;
    const made = noted.map((id, i) => {
      const s = shots[i], im = s?.image, ox = im ? Math.floor((W - im.width) / 2) : 0, oy = im ? Math.floor((H - im.height) / 2) : 0;
      const k = s ? im.width / s.rect[2] : zoom || Math.min(W / stageOf(id)[0], H / stageOf(id)[1]), [rx, ry] = s ? s.rect : [0, 0];
      const g = noteGroups(notesByPerson(docs, id, { overall: i === 0 }), { W, H, font, scale: k, map: (x, y) => [ox + (x - rx) * k, oy + (y - ry) * k], text: options.words !== 'no' });
      unsaid.push(...g.unsaid); small ||= g.small;
      return { id, layers: [...(im ? [{ name: label(id), x: ox, y: oy, width: im.width, height: im.height, data: im.data }] : []), ...g.groups] };
    });
    const layers = made.length === 1 ? made[0].layers : made.map(({ id, layers: l }, i) => ({ name: `${many ? '' : `${id}: `}${label(id)}${id === pick ? ' (picked)' : ''}`, children: l, hidden: i > 0, open: i === 0 })).reverse();
    if (made.length > 1) say.push(`${made.length} ${many ? 'pictures' : 'options'} have notes: each is a group, and only ${label(noted[0])} is showing.`);
    if (!found.length) { if (!ready.say?.length) say.push('No picture came with it, so the notes are on a clear background. Add the review page or the picture to have it under them.'); }
    else if (shots.some((x) => !x)) say.push(`No picture for ${noted.filter((_, i) => !shots[i]).map(label).join(', ')}.`);
    if (small) say.push('The picture is too small to write on, so the words are in the layers\' names only.');
    if (unsaid.length && options.words !== 'no') say.push(`${unsaid.join(', ')}: these words are in the layers' names only, since the command line draws Latin letters. The connections page draws every language.`);
    return { file: `${fileSlug(d.review)}-r${d.round ?? 1}${option ? `-${option}` : ''}-notes.psd`, bytes: writePsd({ width: W, height: H, layers }), say };
  },
};
