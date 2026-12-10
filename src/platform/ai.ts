// Browser port of the desktop app's AI calls. Everything goes straight from the browser to Google with the
// user's own key (Gemini API allows CORS); there is no server of ours in between.
import { partPrompt, type KeyColour } from '../ai-prompts'
import { getKey, loadSettings } from './settings'

const API = 'https://generativelanguage.googleapis.com/v1beta'
const KEEP = 'Change NOTHING else: identical pose, framing, crop, hair, clothes, colours, lineart, background and image size.'

export const IMAGE_PROMPTS: Record<string, string> = {
  partmap:
    'Turn this exact image into a flat colour-coded segmentation map for 2D rigging. Every shape must stay exactly where it is (same pose, framing and size). ' +
    'Fill each region with ONE flat solid colour, no shading, no gradients, no outlines: background = solid mid grey #808080; ' +
    'all hair (bangs, side locks, back hair) = magenta #FF00FF; face skin and ears = green #00FF00; neck skin = blue #0000FF; ' +
    'eye whites and irises = cyan #00FFFF; eyebrows = red #FF0000; mouth and lips = orange #FF8000; ' +
    'things worn on the head (ribbons, hairpins, hats, earrings, animal ears, horns) = purple #8000FF; ' +
    'clothing and body accessories = yellow #FFFF00; arms, hands and legs skin = white #FFFFFF.',
  // Face edits describe what moves and how far, never emotion words: emotion prompts come back exaggerated and
  // cartoon-like. Mouth rules (no teeth, never wider than the closed mouth, rounded upper lip, opens downward)
  // follow the face standards published with Keshin2D Unlimited (MIT).
  eyesClosed:
    'Edit this exact image: close both eyes. The upper eyelids come down to meet the lower lash line, leaving one soft curved lash line per eye ' +
    'at the height of the lower half of the open eye, with the same lash thickness, colour and eye width as now. ' +
    `Keep the eyebrows, mouth and everything else exactly the same. ${KEEP}`,
  eyesEmpty:
    'Edit this exact image: remove the irises and pupils from both eyes, so each eye opening is filled only with the white of the eye ' +
    '(with the same soft pale shadow under the upper eyelid as now). The eyelids, eyelashes, eye outline, eye shape and eye size stay ' +
    `exactly the same; the eyes stay open. Keep the eyebrows, mouth and everything else exactly the same. ${KEEP}`,
  mouthOpen:
    'Edit this exact image: open the mouth as when saying "ah". The mouth stays the same width as the closed mouth or narrower and keeps its position; ' +
    'the upper lip is a soft rounded arch, the jaw opens downward, the inside of the mouth is a light pink with a little tongue at the bottom. ' +
    `No teeth, no sharp mouth corners, no wide cartoon grin. Keep the eyes exactly as they are. ${KEEP}`,
  mouthHalf:
    'Edit this exact image: open the mouth slightly, about one third of a full "ah". Same width as the closed mouth, same position, ' +
    `rounded upper lip, light pink inside, no teeth. Keep the eyes exactly as they are. ${KEEP}`
}

export function expressionPrompt(expr: string) {
  return (
    `Edit this exact image: change ONLY these parts of the face: ${expr}. Keep the eye size, iris colour, lash style and the mouth position ` +
    'the same as now (natural changes in the same art style, not exaggerated or cartoon-like). Do not add shadows, dark rings or makeup ' +
    `around the eyes. No teeth. ${KEEP}`
  )
}

const ANALYSIS_PROMPT = `You are helping rig a 2D avatar from a single character illustration.
Look at the image and answer with ONLY a JSON object, no prose:
{
  "isCharacter": boolean,
  "facing": "front" | "left" | "right",
  "name": string,                     // a short cute name suggestion (LANG)
  "hairColor": "#rrggbb",
  "skinColor": "#rrggbb",
  "hairLength": "short" | "medium" | "long",
  "face": [ymin, xmin, ymax, xmax],   // face (forehead to chin) box, integers normalised 0-1000
  "eyeLeft": [ymin, xmin, ymax, xmax],  // the eye on the viewer's left
  "eyeRight": [ymin, xmin, ymax, xmax],
  "mouth": [ymin, xmin, ymax, xmax],
  "energy": number,                   // 0 calm .. 1 very lively
  "warning": string                   // empty, or a short note (LANG) if the image is hard to rig
}`

const ASSIST_PROMPT = `You tune a 2D avatar rig. The user writes a request in natural language.
Reply with ONLY JSON:
{
  "reply": string,          // one short friendly sentence (in the user's language) describing what you changed
  "rig": object,            // partial RigConfig to merge (only keys you change)
  "layers": [ { "id": string, "depth"?: number, "physics"?: { "stiffness"?: number, "damping"?: number, "amount"?: number } } ],
  "motion": string | null   // optionally one of: jump, hop, nod, shake, tilt, wiggle, surprise to preview
}
Ranges: head.yaw/pitch/parallax 0..2, head.roll degrees 0..30, body.sway 0..2, body.follow 0..1, breath.amount 0..2, breath.speed 0.3..2,
hair.stiffness/damping 0..1, hair.amount 0..2, hair.wind 0..1, bounce.height 0..2, bounce.squash 0..2, idle.motion 0..2, idle.blinkMin/blinkMax seconds, voiceHop 0..2.
Layer physics stiffness/damping 0..1, amount 0..2. Keep changes minimal and safe.`

const isJa = () => (document.documentElement.lang || navigator.language).toLowerCase().startsWith('ja')

function need() {
  const k = getKey('gemini')
  if (!k) throw new Error(isJa() ? 'Gemini の APIキーが未設定です。設定 → AIキー から入力してください。' : 'No Gemini API key yet. Add one in Settings → AI key.')
  return k
}

async function postJson(url: string, body: unknown, signal?: AbortSignal) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': need() },
    body: JSON.stringify(body),
    signal
  })
  const text = await res.text()
  if (!res.ok) {
    let msg = text.slice(0, 400)
    try {
      msg = JSON.parse(text).error?.message ?? msg
    } catch {}
    throw new Error(`${res.status}: ${msg}`)
  }
  return JSON.parse(text)
}

function parseJsonLoose(s: string) {
  const m = s.match(/\{[\s\S]*\}/)
  if (!m) throw new Error('No JSON in the AI reply')
  return JSON.parse(m[0])
}

async function geminiText(prompt: string, imageB64?: string, mime = 'image/png') {
  const s = loadSettings()
  const parts: unknown[] = []
  if (imageB64) parts.push({ inlineData: { mimeType: mime, data: imageB64 } })
  parts.push({ text: prompt })
  const j = await postJson(`${API}/models/${s.models.geminiText}:generateContent`, {
    contents: [{ parts }],
    generationConfig: { responseMimeType: 'application/json' }
  })
  return j.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? ''
}

export async function analyze(imageB64: string, mime: string) {
  return parseJsonLoose(await geminiText(ANALYSIS_PROMPT.replace(/LANG/g, isJa() ? 'Japanese' : 'English'), imageB64, mime))
}

export async function assist(request: string, rigJson: string, layersJson: string) {
  return parseJsonLoose(await geminiText(`${ASSIST_PROMPT}\n\nCurrent rig:\n${rigJson}\n\nLayers:\n${layersJson}\n\nRequest: ${request}`))
}

type ImgOut = { data: string; mime: string }

/** Collects every image block of an Interactions API reply, in order. */
function interactionImages(r: unknown): ImgOut[] {
  const out: ImgOut[] = []
  const walk = (o: unknown) => {
    if (Array.isArray(o)) o.forEach(walk)
    else if (o && typeof o === 'object') {
      const x = o as Record<string, unknown>
      if (x.type === 'image' && typeof x.data === 'string') out.push({ data: x.data, mime: (x.mime_type as string) || 'image/png' })
      for (const [k, v] of Object.entries(x)) if (k !== 'data') walk(v)
    }
  }
  walk(r)
  return out
}

/**
 * Nano Banana 3 through the Interactions API. `background: 'transparent'` returns true RGBA PNGs, so a part never
 * picks up the colour of a key backdrop at its edges.
 */
export async function interact(
  images: { data: string; mime: string }[],
  prompt: string,
  opts: { background?: 'transparent' | 'opaque' | 'auto'; aspectRatio?: string; imageSize?: '1K' | '2K'; thinking?: 'minimal' | 'medium' | 'high'; signal?: AbortSignal } = {}
): Promise<ImgOut[]> {
  const s = loadSettings()
  const input = images.length
    ? [...images.map((i) => ({ type: 'image', data: i.data, mime_type: i.mime })), { type: 'text', text: prompt }]
    : prompt
  const response_format: Record<string, unknown> = { type: 'image', mime_type: 'image/png', background: opts.background ?? 'transparent' }
  if (opts.aspectRatio) response_format.aspect_ratio = opts.aspectRatio
  if (opts.imageSize) response_format.image_size = opts.imageSize
  const body: Record<string, unknown> = { model: s.models.geminiImage, input, response_format }
  if (opts.thinking) body.generation_config = { thinking_level: opts.thinking }
  const r = await postJson(`${API}/interactions`, body, opts.signal)
  const imgs = interactionImages(r)
  if (!imgs.length) throw new Error(isJa() ? '画像が返ってきませんでした。別の絵で試すか、少し時間をおいてください。' : 'No image came back. Try another picture or wait a moment.')
  return imgs
}

/** Classic generateContent edit (opaque, same picture with a change): eyes closed, mouth open, part map... */
async function generateEdit(imageB64: string, mime: string, prompt: string, aspectRatio?: string, extra: string[] = []): Promise<ImgOut> {
  const s = loadSettings()
  const j = await postJson(`${API}/models/${s.models.geminiImage}:generateContent`, {
    contents: [
      {
        parts: [
          { inlineData: { mimeType: mime, data: imageB64 } },
          ...extra.map((data) => ({ inlineData: { mimeType: 'image/png', data } })),
          { text: prompt }
        ]
      }
    ],
    generationConfig: { responseModalities: ['IMAGE'], ...(aspectRatio ? { imageConfig: { aspectRatio } } : {}) }
  })
  const part = j.candidates?.[0]?.content?.parts?.find((p: { inlineData?: unknown }) => p.inlineData)
  if (!part) {
    const reason = j.candidates?.[0]?.finishReason ?? j.promptFeedback?.blockReason ?? 'unknown'
    throw new Error((isJa() ? '画像が返ってきませんでした' : 'No image came back') + `（${reason}）`)
  }
  return { data: part.inlineData.data, mime: part.inlineData.mimeType ?? 'image/png' }
}

const b64ToBlob = (b64: string, mime: string) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: mime })
async function blobToB64(b: Blob) {
  const buf = new Uint8Array(await b.arrayBuffer())
  let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return btoa(s)
}

/**
 * A transparent part laid on an exactly flat key colour. The layer builder was tuned on parts drawn over a key
 * backdrop; giving it a mathematically flat key with the model's own anti-aliased alpha in between keeps all of its
 * registration and clean-up steps, without the key-tinted fringe a drawn backdrop leaves.
 */
export async function flattenOnKey(img: ImgOut, key: KeyColour): Promise<ImgOut> {
  const bmp = await createImageBitmap(b64ToBlob(img.data, img.mime), { premultiplyAlpha: 'none' })
  const c = new OffscreenCanvas(bmp.width, bmp.height)
  const g = c.getContext('2d')!
  g.fillStyle = key === 'green' ? '#00ff00' : '#ff00ff'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bmp, 0, 0)
  return { data: await blobToB64(await c.convertToBlob({ type: 'image/png' })), mime: 'image/png' }
}

/** kind "part:<spec>" draws one part (expr carries the key colour); the rest are same-picture edits. */
export async function edit(b64: string, mime: string, kind: string, expr?: string, aspect?: string, extra?: string[]): Promise<ImgOut> {
  if (kind.startsWith('part:') && !kind.startsWith('part:torsoFill')) {
    const key = (expr ?? 'green') as KeyColour
    const [img] = await interact(
      [{ data: b64, mime }, ...(extra ?? []).map((data) => ({ data, mime: 'image/png' }))],
      partPrompt(kind.slice(5), 'clear'),
      { background: 'transparent', aspectRatio: aspect }
    )
    return flattenOnKey(img, key)
  }
  const prompt = kind === 'expression' ? expressionPrompt(expr ?? '') : kind.startsWith('part:') ? partPrompt(kind.slice(5), (expr ?? 'green') as KeyColour) : IMAGE_PROMPTS[kind]
  return generateEdit(b64, mime, prompt, aspect, extra)
}

/** One sentence -> a full-body character on a transparent background. */
export async function generateCharacter(description: string, opts: { aspectRatio?: string; signal?: AbortSignal } = {}) {
  const prompt =
    `${description}\n\nOne single character, full body or knees-up, standing, facing the viewer, centred with a little margin around, ` +
    'both eyes open and clearly visible, mouth closed and relaxed, arms relaxed at the sides, hair not covering the eyes. ' +
    'Clean 2D illustration with crisp lineart and cel shading, suitable for rigging as a VTuber model. Transparent background, no floor shadow, no text.'
  const [img] = await interact([], prompt, { background: 'transparent', aspectRatio: opts.aspectRatio ?? '3:4', imageSize: '2K', signal: opts.signal })
  return img
}

/** Cuts the character out of its background (true alpha from the model, nothing else changes). */
export async function removeBackground(b64: string, mime: string) {
  const [img] = await interact(
    [{ data: b64, mime }],
    'Remove the background of this image: keep the character exactly as it is (same pose, size, position, colours and lines, including hair strands and accessories) and make everything else fully transparent.',
    { background: 'transparent' }
  )
  return img
}

export async function testKey(): Promise<{ ok: boolean; message: string }> {
  try {
    const s = loadSettings()
    const res = await fetch(`${API}/models/${s.models.geminiImage}`, { headers: { 'x-goog-api-key': need() } })
    if (!res.ok) throw new Error(`${res.status}: ${(await res.text()).slice(0, 200)}`)
    return { ok: true, message: isJa() ? '接続できました' : 'Connected' }
  } catch (e) {
    return { ok: false, message: (e as Error).message }
  }
}

export { b64ToBlob, blobToB64 }
