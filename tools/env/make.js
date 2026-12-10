// Runs in the page tools/make_env.mjs opens: HDR → prefiltered .env (Babylon's own format).
import { Engine } from '@babylonjs/core/Engines/engine'
import { Scene } from '@babylonjs/core/scene'
import { HDRCubeTexture } from '@babylonjs/core/Materials/Textures/hdrCubeTexture'
import { CreateEnvTextureAsync } from '@babylonjs/core/Misc/environmentTextureTools'
import '@babylonjs/core/Materials/Textures/Loaders/envTextureLoader'

window.makeEnv = async (url, size) => {
  const engine = new Engine(document.getElementById('c'), false)
  const scene = new Scene(engine)
  const hdr = new HDRCubeTexture(url, scene, size, false, true, false, true)
  await new Promise((resolve, reject) => {
    hdr.onLoadObservable.addOnce(resolve)
    setTimeout(() => reject(new Error('HDR load timed out')), 60000)
  })
  const buf = await CreateEnvTextureAsync(hdr, { imageType: 'image/webp', imageQuality: 0.85 })
  const bytes = new Uint8Array(buf)
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
