// Stage window: a clean, chrome-free view of the avatar for OBS "Window Capture" (green screen or transparent
// checker removed by a chroma key). It reads the model from the same browser storage and follows the poses the
// studio tab streams over a BroadcastChannel; with no studio frames it plays its own idle animation.
import { Player } from '../engine/player'
import type { MbModel } from '../engine/types'
import { decodePose } from '../engine/posecodec'
import { idb } from '../platform/idb'

const q = new URLSearchParams(location.search)
const canvas = document.getElementById('c') as HTMLCanvasElement
const msg = document.getElementById('msg') as HTMLDivElement
const player = new Player(canvas, { fit: parseFloat(q.get('fit') ?? '0.92'), anchor: (q.get('anchor') as 'bottom' | 'center') ?? 'bottom' })
const qf = q.get('frame')
if (qf === 'bust' || qf === 'face') player.framing = qf
const BG: Record<string, string> = { green: '#00ff00', blue: '#0047ff', magenta: '#ff00ff', transparent: 'transparent', paper: '#f4f1ea', ink: '#141417' }
const bg = q.get('bg') ?? 'green'
document.body.style.background = BG[bg] ?? (bg.startsWith('#') ? bg : `#${bg}`)
const ja = navigator.language.toLowerCase().startsWith('ja')
let lastPose = 0
let currentId: string | null = null
const urls: string[] = []

function show(text: string) {
  msg.textContent = text
  msg.style.display = text ? 'block' : 'none'
}

async function loadModel(id: string | null) {
  if (!id) return show(ja ? 'スタジオでモデルを開くと、ここに出ます' : 'Open a model in the studio to show it here')
  currentId = id
  try {
    const m = JSON.parse(await (await idb.get(`${id}/model.json`))!.text()) as MbModel
    urls.splice(0).forEach((u) => URL.revokeObjectURL(u))
    const images: Record<string, string> = {}
    for (const [k, rel] of Object.entries(m.images)) {
      const b = await idb.get(`${id}/${rel}`)
      if (b) urls.push((images[k] = URL.createObjectURL(b)))
    }
    await player.load({ ...m, images })
    document.title = `${m.name} — Liven Stage`
    show('')
  } catch {
    show(ja ? 'モデルを読み込めませんでした' : 'Could not load the model')
  }
}

const ch = new BroadcastChannel('liven-live')
ch.onmessage = (e) => {
  const d = e.data
  if (d?.type === 'model') {
    if (d.id && d.id !== currentId) loadModel(d.id)
    else if (d.id) loadModel(d.id) // saved edits
  } else if (d?.type === 'raw') {
    const m = JSON.parse(d.raw)
    if (m.type !== 'pose') return
    player.externalPose = decodePose(m)
    if (!qf && (m.f === 'full' || m.f === 'bust' || m.f === 'face')) player.framing = m.f
    lastPose = performance.now()
  }
}
setInterval(() => {
  if (performance.now() - lastPose > 600) player.externalPose = null
}, 300)

document.getElementById('close')!.onclick = () => window.close()
document.getElementById('close')!.textContent = ja ? '閉じる' : 'Close'
loadModel(q.get('model'))
ch.postMessage({ type: 'hello' })
player.start()
