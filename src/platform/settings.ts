// Settings and the API key live in this browser only (localStorage). The key is sent nowhere but to Google.
export type Provider = 'gemini'

export interface Settings {
  models: { geminiText: string; geminiImage: string }
  cameraId: string
  micId: string
  mirror: boolean
  onboarded: boolean
  /** without a camera: 'mouse' = look at the cursor, 'auto' = act on its own, 'off' = still */
  idleMode: 'mouse' | 'auto' | 'off'
  frame: 'full' | 'bust' | 'face'
  rightsOk: boolean
  /** UI language; '' = follow the browser */
  lang: '' | 'ja' | 'en'
  /** stage backdrop for capture: transparent checker, green screen, paper, dark */
  backdrop: 'paper' | 'checker' | 'green' | 'ink'
  // kept for the shared views of the desktop app
  analysisProvider: 'gemini'
  imageProvider: 'gemini'
  outputPort: number
  globalHotkeys: boolean
}

export const defaultSettings: Settings = {
  models: { geminiText: 'gemini-3.5-flash', geminiImage: 'gemini-nano-banana-3' },
  cameraId: '',
  micId: '',
  mirror: true,
  onboarded: false,
  idleMode: 'mouse',
  frame: 'full',
  rightsOk: false,
  lang: '',
  backdrop: 'paper',
  analysisProvider: 'gemini',
  imageProvider: 'gemini',
  outputPort: 0,
  globalHotkeys: false
}

const SK = 'liven.settings'
const KK = 'liven.keys'

export function loadSettings(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(SK) || '{}')
    return { ...defaultSettings, ...raw, models: { ...defaultSettings.models, ...(raw.models ?? {}) } }
  } catch {
    return { ...defaultSettings }
  }
}

export function saveSettings(s: Settings) {
  localStorage.setItem(SK, JSON.stringify(s))
}

function readKeys(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(KK) || '{}')
  } catch {
    return {}
  }
}

export function getKey(p: Provider): string {
  return readKeys()[p] || ''
}

export function setKey(p: Provider, key: string) {
  const k = readKeys()
  if (key) k[p] = key.trim()
  else delete k[p]
  localStorage.setItem(KK, JSON.stringify(k))
}

export function keyStatus() {
  const out: Record<string, { set: boolean; hint: string }> = {}
  for (const p of ['gemini', 'anthropic', 'openai']) {
    const k = p === 'gemini' ? getKey('gemini') : ''
    out[p] = { set: !!k, hint: k ? `${k.slice(0, 4)}…${k.slice(-4)}` : '' }
  }
  return out
}
