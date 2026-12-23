// Every value on the review page, in one place: the page (page.mjs) and the lab pictures both read this file.
export const LOOP = 8;
export const MOMENTS = [{ t: 1, label: 'Title reads' }, { t: 4, label: 'The eye blinks' }, { t: 6.4, label: 'Letters melt' }];
const n = (group, label, min, max, step, hint, unit) => ({ type: 'number', label, min, max, step, group, hint, ...(unit ? { unit } : {}) });
const color = (label, hint) => ({ type: 'color', label, group: 'Color', hint });
const pick = (group, label, options, hint) => ({ type: 'select', label, options: Object.entries(options).map(([value, label]) => ({ value, label })), group, hint });
export const TOKENS = {
  poster: pick('Idea', 'Poster', { today: 'Last year', chrome: 'Liquid chrome', riso: 'Risograph', beam: 'Beam' }, 'Which of the four pictures is drawn. The other settings stay, so you can try these colors on another idea'),
  weight: n('Type', 'Title weight', -8, 14, 1, 'How heavy the big letters are', 'px'),
  size: n('Type', 'Title size', .7, 1.06, .02, '1 fills the width between the margins', '×'),
  tilt: n('Type', 'Title tilt', -15, 15, 1, 'Turns the whole title', 'deg'),
  small: n('Type', 'Small text', .8, 1.05, .05, 'Size of the dates and the acts', '×'),
  back: color('Background', 'The paper or the dark behind everything'),
  color1: color('First color', 'Letters (Last year), green lamp (Chrome), pink ink (Risograph), light at the left (Beam)'),
  color2: color('Second color', 'The disc (Last year), orange lamp (Chrome), blue ink (Risograph), light at the right (Beam)'),
  color3: color('Third color', 'Small text (Last year), violet lamp (Chrome), yellow ink (Risograph), the hottest light (Beam)'),
  frames: pick('Motion', 'Frames a second', { smooth: 'Smooth', 12: '12, like drawn film', 8: '8, like stop motion' }, 'Fewer frames look handmade'),
  move: n('Motion', 'Movement', 0, 1.5, .05, 'How far things travel. 0 is a printed poster'),
  melt: n('Motion', 'Melt', 0, 1.3, .05, 'How far the letters run at the end of the loop before they snap back'),
  drips: n('Motion', 'Drops', 0, 7, 1, 'Drops of metal that hang from the letters and fall (Chrome)'),
  angle: n('Light', 'Light angle', -180, 180, 2, 'Where the light comes from, or which way it travels', 'deg'),
  glow: n('Light', 'Glow', 0, 1.5, .05, 'How far bright parts spill into the dark, or the size of the halo'),
  haze: n('Light', 'Haze', 0, 1.5, .05, 'Smoke in the air that catches the light (Chrome and Beam)'),
  film: n('Light', 'Rainbow film', 0, 1, .05, 'Soap-bubble colors on the metal (Chrome)'),
  dots: n('Texture', 'Print dots', 0, 30, 1, 'Size of the dots of a printing screen. 0 is none', 'px'),
  shift: n('Texture', 'Ink slip', 0, 20, 1, 'How far the colors are printed out of line', 'px'),
  paper: n('Texture', 'Worn ink', 0, 1, .05, 'Specks and uneven ink, as from a real press'),
  grain: n('Texture', 'Grain', 0, .15, .01, 'Fine film grain over the picture'),
  sound: pick('Sound', 'Loop', { pulse: 'Soft pulse', metal: 'Metal and drops', press: 'Printing press', pad: 'Opening pad' }, 'The eight-second sound that plays with the poster'),
  volume: n('Sound', 'Volume', 0, 1, .05, 'Loudness of the loop'),
};
export const OPTIONS = {
  today: { poster: 'today', weight: 0, size: 1, tilt: 0, small: 1, back: '#2b35ff', color1: '#f4efe4', color2: '#f4efe4', color3: '#f4efe4', frames: 'smooth', move: 1, melt: 0, drips: 0, angle: 0, glow: 0, haze: 0, film: 0, dots: 0, shift: 0, paper: 0, grain: 0, sound: 'pulse', volume: .6 },
  a: { poster: 'chrome', weight: 0, size: 1, tilt: 0, small: 1, back: '#050507', color1: '#b6ff2e', color2: '#ff5a14', color3: '#5a2bff', frames: 'smooth', move: 1, melt: 1, drips: 5, angle: 0, glow: .5, haze: .5, film: .3, dots: 0, shift: 0, paper: 0, grain: .03, sound: 'metal', volume: .6 },
  b: { poster: 'riso', weight: 0, size: 1, tilt: 0, small: 1, back: '#f4ead6', color1: '#ff4fae', color2: '#2745b8', color3: '#ffe21a', frames: '8', move: 1, melt: 0, drips: 0, angle: -28, glow: .4, haze: 0, film: 0, dots: 13, shift: 6, paper: .7, grain: .03, sound: 'press', volume: .6 },
  c: { poster: 'beam', weight: 0, size: 1, tilt: 0, small: 1, back: '#040203', color1: '#ff3b12', color2: '#ff1257', color3: '#ffb866', frames: 'smooth', move: 1, melt: 0, drips: 0, angle: 0, glow: .5, haze: .6, film: 0, dots: 0, shift: 0, paper: 0, grain: .04, sound: 'pad', volume: .6 },
};
export const TEXTS = {
  today: { label: 'Last year', summary: 'Huge condensed type in two flat colors and one disc that sinks through it. Clear and cheap to print anywhere, but quiet on a busy street.' },
  a: { label: 'Liquid chrome', summary: 'The name poured in liquid metal: it snaps into shape, drips, then melts into a pool under colored lamps. The loudest of the four, but it needs screens, and in print it is only one still.' },
  b: { label: 'Risograph', summary: 'The O is an eye and a lighthouse, printed in three slipped inks. It reads the letters, blinks and stares back at 8 frames a second. Warm and handmade, and the only one that works by day on paper. It feels less like a night out.' },
  c: { label: 'Beam', summary: 'The name is cut through a wall and one lamp circles behind it, throwing the letters across a wet floor. Dark and cinematic. It depends on a bright screen and a dark street.' },
};
