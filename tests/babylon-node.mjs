// Lets a test import the game's render modules in Node: they import Babylon by deep paths without the
// file ending (@babylonjs/core/Meshes/transformNode), which Vite resolves and Node doesn't. Register it
// with `register('./babylon-node.mjs', import.meta.url)` before importing them.
export async function resolve(specifier, context, next) {
  if (specifier.startsWith('@babylonjs/') && !specifier.endsWith('.js')) {
    try {
      return await next(`${specifier}.js`, context)
    } catch {
      return next(`${specifier}/index.js`, context)
    }
  }
  return next(specifier, context)
}
