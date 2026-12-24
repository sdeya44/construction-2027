import { readFileSync } from 'node:fs';
import { loadKernel } from '../src/geometry/kernel';

await loadKernel(readFileSync('node_modules/manifold-3d/manifold.wasm'));
