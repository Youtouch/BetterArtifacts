// Generates the example game's placeholder sprites and sound effects (no external tools needed).
// Usage: node scripts/make-example-assets.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples', 'jumper', 'assets');
fs.mkdirSync(out, { recursive: true });

function wav(file, seconds, fn, rate = 22050) {
  const n = Math.floor(seconds * rate);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const { f, a, shape } = fn(t / seconds);
    phase += (2 * Math.PI * f) / rate;
    const s = shape === 'square' ? Math.sign(Math.sin(phase)) * 0.6 : shape === 'tri' ? (2 / Math.PI) * Math.asin(Math.sin(phase)) : Math.sin(phase);
    buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, s * a)) * 32767 * 0.7), 44 + i * 2);
  }
  fs.writeFileSync(path.join(out, file), buf);
}

const env = (u, attack = 0.03) => (u < attack ? u / attack : Math.pow(1 - (u - attack) / (1 - attack), 2));
wav('jump.wav', 0.18, (u) => ({ f: 320 + 520 * u, a: env(u), shape: 'tri' }));
wav('jump_soft.wav', 0.24, (u) => ({ f: 260 + 220 * Math.sqrt(u), a: env(u, 0.12) * 0.8, shape: 'sine' }));
wav('jump_retro.wav', 0.16, (u) => ({ f: 180 + 900 * u * u, a: env(u), shape: 'square' }));
wav('coin.wav', 0.22, (u) => ({ f: u < 0.35 ? 988 : 1319, a: env(u, 0.01), shape: 'square' }));

const svg = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">${body}</svg>\n`;
fs.writeFileSync(path.join(out, 'hero.svg'), svg(
  '<rect x="4" y="6" width="24" height="22" rx="3" fill="#ffcc33"/><rect x="9" y="12" width="4" height="5" fill="#1b2030"/><rect x="19" y="12" width="4" height="5" fill="#1b2030"/><rect x="11" y="21" width="10" height="2" fill="#1b2030"/>',
));
fs.writeFileSync(path.join(out, 'hero_round.svg'), svg(
  '<circle cx="16" cy="17" r="13" fill="#7ce0b0"/><circle cx="11" cy="15" r="2.5" fill="#10261c"/><circle cx="21" cy="15" r="2.5" fill="#10261c"/><path d="M11 21 Q16 25 21 21" stroke="#10261c" stroke-width="2" fill="none"/>',
));
fs.writeFileSync(path.join(out, 'hero_robot.svg'), svg(
  '<rect x="15" y="1" width="2" height="5" fill="#c9d1e0"/><circle cx="16" cy="2" r="2" fill="#ff5c7a"/><rect x="5" y="6" width="22" height="16" fill="#c9d1e0"/><rect x="8" y="10" width="16" height="6" fill="#1b2030"/><rect x="10" y="12" width="3" height="2" fill="#7aa2ff"/><rect x="19" y="12" width="3" height="2" fill="#7aa2ff"/><rect x="8" y="22" width="16" height="8" fill="#9aa4b8"/>',
));
console.log(`assets written to ${out}`);
