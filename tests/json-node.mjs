// Lets a test import modules that import JSON the way Vite does (core/maps.js), which Node wants marked.
// Register it with `register('./json-node.mjs', import.meta.url)` before importing them.
import { readFile } from 'node:fs/promises'

export async function load(url, context, next) {
  if (!url.endsWith('.json')) return next(url, context)
  return { format: 'module', shortCircuit: true, source: `export default ${await readFile(new URL(url), 'utf8')}` }
}
