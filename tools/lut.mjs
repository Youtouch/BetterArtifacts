// Color look-up tables for the lut panel, from a file on disk (config "data.luts"). The packing is in lut-pack.mjs.
import { readFileSync } from 'node:fs';
import { packCubeText } from './lut-pack.mjs';

export const packCube = (file) => packCubeText(readFileSync(file, 'utf8'));
