// Moves settings saved by older versions to where this one keeps them. Pure, so tests can run it.

/**
 * Graphics was Livefire's own `graphics` setting until runtime 51, whose Settings has `quality`
 * (it starts on Low on a device the launcher calls slow, such as a TV box). Low was always a
 * player's pick, so it carries over; High was the saved default, so it gives way to the device's.
 */
export function moveGraphicsToQuality(data) {
  if (!('graphics' in data)) return
  if (data.graphics === 'low') data.quality = 'low'
  delete data.graphics
}
