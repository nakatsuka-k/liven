// The desktop app talked to its main process through `window.mb`. In the browser the same surface is provided
// here: models in IndexedDB, AI calls straight to Google, files through download / file picker, and the stage
// window fed over a BroadcastChannel.
import * as ai from './ai'
import { idb } from './idb'
import { getKey, keyStatus, loadSettings, saveSettings, setKey, type Settings } from './settings'

export const VERSION = '0.1.0'
const live = new BroadcastChannel('liven-live')
let onAir: string | null = null
let stageWin: Window | null = null
let lastPose = ''
const pointer = { x: 0, y: 0 }
window.addEventListener('pointermove', (e) => {
  pointer.x = e.clientX
  pointer.y = e.clientY
})
// a stage window that opens late asks for the model and the latest pose
live.onmessage = (e) => {
  if (e.data?.type === 'hello') {
    live.postMessage({ type: 'model', id: onAir })
    if (lastPose) live.postMessage({ type: 'raw', raw: lastPose })
  }
}

const fileKey = (id: string, rel: string) => `${id}/${rel.replace(/^\/+/, '').replace(/\.\./g, '')}`

export async function readFile(id: string, rel: string) {
  return idb.get(fileKey(id, rel))
}

async function listModels() {
  const keys = await idb.keys()
  const ids = [...new Set(keys.filter((k) => k.endsWith('/model.json')).map((k) => k.split('/')[0]))]
  const out = []
  for (const id of ids) {
    try {
      const m = JSON.parse(await (await readFile(id, 'model.json'))!.text())
      const thumb = await readFile(id, 'thumb.png')
      out.push({ id, name: m.name, updatedAt: m.updatedAt ?? 0, thumbnail: thumb ? URL.createObjectURL(thumb) : undefined, layers: m.layers?.length ?? 0 })
    } catch {}
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt)
}

function download(name: string, bytes: Uint8Array | Blob, mime = 'application/octet-stream') {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type: mime })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000)
  return name
}

function pickFile(accept: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  return new Promise((resolve) => {
    const inp = document.createElement('input')
    inp.type = 'file'
    inp.accept = accept
    inp.onchange = async () => {
      const f = inp.files?.[0]
      resolve(f ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null)
    }
    inp.oncancel = () => resolve(null)
    inp.click()
  })
}

export function openStage(id: string, bg = 'green') {
  onAir = id
  const url = `${import.meta.env.BASE_URL}stage.html?model=${encodeURIComponent(id)}&bg=${encodeURIComponent(bg)}`
  if (stageWin && !stageWin.closed) {
    stageWin.location.href = url
    stageWin.focus()
  } else stageWin = window.open(url, 'liven-stage', 'popup,width=720,height=960')
  return !!stageWin
}

const api = {
  settings: {
    get: async () => ({ settings: loadSettings(), keys: keyStatus(), platform: 'web', version: VERSION }),
    set: async (patch: Partial<Settings>) => {
      const prev = loadSettings()
      const next = { ...prev, ...patch, models: { ...prev.models, ...(patch.models ?? {}) } }
      saveSettings(next)
      return { ok: true, settings: next }
    }
  },
  keys: {
    set: async (_p: string, key: string) => {
      setKey('gemini', key)
      return keyStatus()
    },
    test: async (_p: string) => ai.testKey()
  },
  ai: {
    analyze: (b64: string, mime: string) => ai.analyze(b64, mime),
    edit: (b64: string, mime: string, kind: string, expr?: string, aspect?: string, extra?: string[]) => ai.edit(b64, mime, kind, expr, aspect, extra),
    assist: (req: string, rig: string, layers: string) => ai.assist(req, rig, layers)
  },
  models: {
    list: listModels,
    read: async (id: string) => {
      const b = await readFile(id, 'model.json')
      if (!b) throw new Error('model not found')
      return JSON.parse(await b.text())
    },
    write: async (id: string, json: string, files: Record<string, Uint8Array>) => {
      const entries: [string, Blob][] = Object.entries(files).map(([rel, bytes]) => [fileKey(id, rel), new Blob([bytes as BlobPart])])
      entries.push([fileKey(id, 'model.json'), new Blob([json], { type: 'application/json' })])
      await idb.putMany(entries)
      if (onAir === id) live.postMessage({ type: 'model', id })
      return true
    },
    remove: async (id: string) => idb.removePrefix(`${id}/`)
  },
  dialog: {
    openImage: () => pickFile('image/png,image/jpeg,image/webp,.mbtk,.zip'),
    save: async (name: string, bytes: Uint8Array, ext: string) =>
      download(name, bytes, ext === 'png' ? 'image/png' : ext === 'psd' ? 'image/vnd.adobe.photoshop' : 'application/octet-stream')
  },
  live: {
    status: async () => ({ port: 0, clients: stageWin && !stageWin.closed ? 1 : 0, onAir, overlay: !!stageWin && !stageWin.closed }),
    setModel: async (id: string | null) => {
      onAir = id
      live.postMessage({ type: 'model', id })
      return true
    },
    pose: (msg: string) => {
      lastPose = msg
      live.postMessage({ type: 'raw', raw: msg })
    },
    openOverlay: async (id: string) => openStage(id, loadSettings().backdrop === 'green' ? 'green' : 'transparent'),
    closeOverlay: async () => {
      stageWin?.close()
      stageWin = null
    }
  },
  media: {
    askCamera: async () => true,
    askMic: async () => true
  },
  sample: async () => new Uint8Array(await (await fetch(`${import.meta.env.BASE_URL}sample.mbtk`)).arrayBuffer()),
  // the pointer relative to the stage (the window centre, a little above), like the desktop cursor
  cursor: async () => ({ x: pointer.x - innerWidth / 2, y: pointer.y - innerHeight * 0.35, w: innerWidth, h: innerHeight }),
  openExternal: async (url: string) => {
    if (/^https?:\/\//.test(url)) window.open(url, '_blank', 'noopener,noreferrer')
  },
  on: (channel: 'hotkey' | 'pose' | 'overlay:closed', fn: (...args: unknown[]) => void) => {
    if (channel !== 'pose') return () => {}
    const h = (e: MessageEvent) => e.data?.type === 'raw' && fn(e.data.raw)
    live.addEventListener('message', h)
    return () => live.removeEventListener('message', h)
  },
  platform: 'web',
  hasKey: () => !!getKey('gemini'),
  // Nano Banana 3 extras used by the web UI
  generateCharacter: ai.generateCharacter,
  removeBackground: ai.removeBackground,
  download
}

export type MbApi = typeof api
;(window as unknown as { mb: MbApi }).mb = api

// files of a stored model are addressed as mbfile://models/<id>/<path> by the shared code
const realFetch = window.fetch.bind(window)
window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (url.startsWith('mbfile://models/')) {
    const [id, ...rest] = decodeURIComponent(url.slice('mbfile://models/'.length).split('?')[0]).split('/')
    const b = await readFile(id, rest.join('/'))
    return b ? new Response(b) : new Response('not found', { status: 404 })
  }
  return realFetch(input, init)
}) as typeof fetch
