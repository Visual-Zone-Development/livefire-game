#!/usr/bin/env node
// Builds a one-file level editor page from an editor input: { config, level } (see
// ../references/config.md). Run from anywhere:
//   node <skill-dir>/editor/build.mjs editor-input.json out/level-editor.html
// It checks the input first and says what is wrong, so a bad config never becomes a blank page.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const SHAPES = ['tiles', 'blocks', 'objects', 'paths']

/** Problems with an editor input, as sentences; empty when it is fine. */
export function checkInput(input) {
  const out = [], c = input?.config, lv = input?.level
  if (!c || !lv) return ['The input needs a "config" and a "level".']
  if (!SHAPES.includes(c.shape)) out.push(`config.shape must be one of ${SHAPES.join(', ')} (got ${JSON.stringify(c.shape)}).`)
  if (!c.title) out.push('config.title is missing.')
  const b = c.bounds
  if (!b || ![b.x0, b.y0, b.x1, b.y1].every(Number.isFinite) || b.x1 <= b.x0 || b.y1 <= b.y0) out.push('config.bounds needs x0 < x1 and y0 < y1.')
  if (!Array.isArray(c.kinds) || !c.kinds.length) out.push('config.kinds is empty.')
  const ids = new Set()
  for (const k of c.kinds ?? []) {
    if (!k.id) out.push('Every kind needs an id.')
    if (ids.has(k.id)) out.push(`Kind "${k.id}" is listed twice.`)
    ids.add(k.id)
    if (!k.colour && !k.image) out.push(`Kind "${k.id}" needs a colour (or an image).`)
    if (k.tile && (typeof k.char !== 'string' || k.char.length !== 1)) out.push(`Tile kind "${k.id}" needs a one-character char.`)
  }
  if (c.mirror && !['x', 'y'].includes(c.mirror)) out.push('config.mirror is "x", "y" or left out.')
  for (const v of c.views ?? []) if (![0, 90, 180, 270, undefined].includes(v.rotate)) out.push(`View "${v.id}" rotates by 0, 90, 180 or 270.`)
  for (const it of lv.items ?? []) if (!ids.has(it.kind)) out.push(`An item has kind "${it.kind}", which config.kinds doesn't list.`)
  for (const p of lv.paths ?? []) if (!ids.has(p.kind)) out.push(`A path has kind "${p.kind}", which config.kinds doesn't list.`)
  if (c.shape === 'tiles') {
    if (!Array.isArray(lv.rows)) out.push('A tiles level needs "rows": one string per row, top to bottom.')
    const chars = new Set((c.kinds ?? []).filter((k) => k.tile).map((k) => k.char).concat(c.emptyChar ?? '.'))
    const bad = new Set([...(lv.rows ?? []).join('')].filter((ch) => !chars.has(ch)))
    if (bad.size) out.push(`The rows use ${[...bad].map((ch) => JSON.stringify(ch)).join(', ')}, which no tile kind has as its char.`)
    const j = c.rules?.jump
    if (j && !(j.up > 0 && j.across > 0 && ids.has(j.start))) out.push('rules.jump needs up, across and a start kind that config.kinds lists.')
  }
  return out
}

/** The page's HTML for an editor input. */
export function buildPage(input) {
  const page = readFileSync(resolve(HERE, 'page.html'), 'utf8')
  const js = ['reach.js', ...SHAPES.map((s) => s + '.js'), 'core.js'].map((f) => readFileSync(resolve(HERE, f), 'utf8')).join('\n')
  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
  return page
    .replace('__TITLE__', () => esc(input.config.title))
    .replace('__DATA__', () => JSON.stringify(input).replace(/</g, '\\u003c'))
    .replace('__SCRIPT__', () => js)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [from, to] = process.argv.slice(2)
  if (!from || !to) { console.error('usage: node build.mjs editor-input.json out.html'); process.exit(2) }
  const input = JSON.parse(readFileSync(from, 'utf8'))
  const problems = checkInput(input)
  if (problems.length) { console.error(problems.map((p) => '- ' + p).join('\n')); process.exit(1) }
  mkdirSync(dirname(resolve(to)), { recursive: true })
  const html = buildPage(input)
  writeFileSync(to, html)
  console.log(`wrote ${to} (${Math.round(html.length / 1024)} KB)`)
}
