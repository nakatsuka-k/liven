import { useEffect, useRef, useState } from 'react'
import sampleArt from '../assets/sample.webp'
import { importMbtk, openModel, refreshList } from '../modelio'
import { useApp } from '../store'
import { Icon, Logo, timeAgo, useDismiss } from '../ui'
import { getLang, onLang, setLang, type Lang } from '../i18n'
import { b64ToBlob } from '../platform/ai'

export const REPO = 'https://github.com/nakatsuka-k/liven'

export function TopBar({ children, className = '' }: { children?: React.ReactNode; className?: string }) {
  return <header className={`topbar ${className}`}>{children}</header>
}

export function Brand({ onClick }: { onClick?: () => void }) {
  return (
    <button className="brand" onClick={onClick ?? (() => useApp.getState().set({ view: 'home' }))} aria-label="Liven">
      <Logo size={26} />
      <span>Liven</span>
    </button>
  )
}

/** 日本語 ⇄ English, right in the top bar. */
export function LangButton() {
  const [l, setL] = useState(getLang())
  useEffect(() => onLang(setL) as () => void, [])
  return (
    <button
      className="btn ghost langbtn"
      data-notr
      title={l === 'ja' ? 'English' : '日本語'}
      onClick={async () => {
        const next: Lang = l === 'ja' ? 'en' : 'ja'
        setLang(next)
        document.documentElement.lang = next
        const r = await window.mb.settings.set({ lang: next })
        if (r.settings) useApp.getState().set({ settings: r.settings })
      }}
    >
      <Icon name="globe" size={15} /> {l === 'ja' ? 'EN' : 'JA'}
    </button>
  )
}

/** One key (Google Gemini) runs everything. */
export function KeyChips() {
  const { keys, set } = useApp()
  if (!keys) return null
  const ok = keys.gemini?.set
  return (
    <button className={`chip keychip ${ok ? 'ok' : 'need'}`} onClick={() => set({ settingsOpen: 'keys' })} title="AIキーの設定">
      <span className={`dot ${ok ? 'ok' : ''}`} />
      {ok ? 'Gemini 接続済み' : 'AIキーを設定'}
    </button>
  )
}

export async function startFromBytes(name: string, bytes: Uint8Array) {
  const s = useApp.getState()
  if (name.toLowerCase().endsWith('.mbtk')) {
    try {
      const id = await importMbtk(bytes)
      await openModel(id)
    } catch (e) {
      s.notify((e as Error).message, true)
    }
    return
  }
  const type = name.toLowerCase().endsWith('.png') ? 'image/png' : name.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/jpeg'
  s.set({ createFile: { blob: new Blob([bytes as BlobPart], { type }), name }, view: 'create' })
}

// scripted visual checks open an illustration through here
;(window as unknown as { __mabataki: object }).__mabataki = {
  ...(window as unknown as { __mabataki: object }).__mabataki,
  open: (name: string, b64: string) => startFromBytes(name, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))
}

function RowMenu({ id, onClose }: { id: string; onClose: () => void }) {
  const ref = useDismiss(true, onClose)
  const { notify } = useApp()
  return (
    <div className="menu" ref={ref} style={{ right: 8, top: 40 }}>
      <button
        className="danger"
        onClick={async (e) => {
          e.stopPropagation()
          if (!confirm('このアバターを削除しますか？元に戻せません。')) return
          await window.mb.models.remove(id)
          await refreshList()
          notify('削除しました')
          onClose()
        }}
      >
        <Icon name="trash" size={14} /> 削除
      </button>
    </div>
  )
}

const IDEAS = [
  '銀髪ツインテールの元気な女の子、紺のセーラー服、赤いリボン',
  '黒髪ロングのゴシックロリータの少女、フリルの黒いドレス、赤い瞳',
  'ピンク髪のネコ耳の女の子、オーバーサイズのパーカー、ヘッドホン',
  '青い短髪のクールな少年、白いシャツに黒いネクタイ、片耳ピアス',
  '金髪ボブのサイバーパンクな女の子、光るラインのジャケット、ゴーグルを額に',
  'ふわふわ茶髪の魔法使いの女の子、大きな三角帽子、星のついたローブ',
  'キツネ耳としっぽの巫女、白と赤の巫女装束、長い白髪'
]
const STYLES = ['アニメ塗り', 'やわらかい厚塗り', 'ちびキャラ（2頭身）', 'パステルカラー', 'くっきり線画']

function Maker() {
  const { keys, set, notify } = useApp()
  const [tab, setTab] = useState<'upload' | 'describe'>('upload')
  const [over, setOver] = useState(false)
  const [desc, setDesc] = useState('')
  const [style, setStyle] = useState(STYLES[0])
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ url: string; blob: Blob } | null>(null)
  const t0 = useRef(0)
  const [, tick] = useState(0)
  const hasKey = !!keys?.gemini?.set

  useEffect(() => {
    if (!busy) return
    const t = setInterval(() => tick((x) => x + 1), 250)
    return () => clearInterval(t)
  }, [busy])

  const pick = async () => {
    const r = await window.mb.dialog.openImage()
    if (r) startFromBytes(r.name, new Uint8Array(r.bytes))
  }

  const generate = async () => {
    if (!hasKey) return set({ settingsOpen: 'keys' })
    const text = desc.trim() || IDEAS[0]
    setBusy(true)
    t0.current = performance.now()
    try {
      const r = await window.mb.generateCharacter(`${text}。画風: ${style}`)
      const blob = b64ToBlob(r.data, r.mime)
      setResult({ blob, url: URL.createObjectURL(blob) })
    } catch (e) {
      notify('描けませんでした：' + (e as Error).message, true)
    } finally {
      setBusy(false)
    }
  }

  const drop = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      setOver(true)
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false)
    },
    onDrop: async (e: React.DragEvent) => {
      e.preventDefault()
      setOver(false)
      const f = e.dataTransfer.files[0]
      if (f) startFromBytes(f.name, new Uint8Array(await f.arrayBuffer()))
    }
  }

  return (
    <div className="maker">
      <div className="maker-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'upload'} className={tab === 'upload' ? 'on' : ''} onClick={() => setTab('upload')}>
          <Icon name="image" size={16} /> 絵から
        </button>
        <button role="tab" aria-selected={tab === 'describe'} className={tab === 'describe' ? 'on' : ''} onClick={() => setTab('describe')}>
          <Icon name="wand" size={16} /> ことばから
        </button>
      </div>

      {tab === 'upload' && (
        <div className={`dropzone ${over ? 'over' : ''}`} onClick={pick} {...drop} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && pick()}>
          <div className="dz-inner">
            <span className="dz-icon">
              <Icon name="upload" size={26} stroke={1.6} />
            </span>
            <strong>立ち絵をドロップ</strong>
            <span>またはクリックして選ぶ（PNG・JPG・WebP）</span>
            <span className="dz-keys">
              <span className="kbd">{navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl'}</span>
              <span className="kbd">V</span> で貼り付けも
            </span>
          </div>
        </div>
      )}

      {tab === 'describe' && !result && (
        <div className="describe">
          <div className="describe-box">
            <textarea
              className="input"
              rows={4}
              maxLength={600}
              placeholder={IDEAS[0]}
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && generate()}
            />
            <button className="btn ghost dice" title="アイデアをもらう" onClick={() => setDesc(IDEAS[Math.floor(Math.random() * IDEAS.length)])}>
              <Icon name="dice" size={16} /> おまかせ
            </button>
          </div>
          <div className="chips-row" role="radiogroup" aria-label="画風">
            {STYLES.map((s) => (
              <button key={s} role="radio" aria-checked={style === s} className={`chip ${style === s ? 'on' : ''}`} onClick={() => setStyle(s)}>
                {s}
              </button>
            ))}
          </div>
          <button className="btn primary lg block" disabled={busy} onClick={generate}>
            {busy ? (
              <>
                <span className="spinner" /> 描いています… <span className="mono">{((performance.now() - t0.current) / 1000).toFixed(0)}s</span>
              </>
            ) : (
              <>
                <Icon name="spark" size={16} /> {hasKey ? '透過の立ち絵を描く' : 'AIキーを設定して描く'}
              </>
            )}
          </button>
          <p className="fine">Nano Banana 3 が背景なしの立ち絵を1枚描きます（約15秒・1回あたり約5円）。</p>
        </div>
      )}

      {tab === 'describe' && result && (
        <div className="gen-result">
          <div className="checker gen-art">
            <img src={result.url} alt="" />
          </div>
          <div className="gen-actions">
            <button className="btn lg" onClick={() => setResult(null)}>
              <Icon name="refresh" size={15} /> 描き直す
            </button>
            <button className="btn lg" onClick={() => window.mb.download('liven-character.png', result.blob)}>
              <Icon name="download" size={15} /> PNG
            </button>
            <button className="btn primary lg grow" onClick={async () => startFromBytes('character.png', new Uint8Array(await result.blob.arrayBuffer()))}>
              <Icon name="motion" size={16} /> この子を動かす
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function Home() {
  const { models, set, notify } = useApp()
  const [menu, setMenu] = useState<string | null>(null)

  const sample = async () => {
    try {
      const bytes = await window.mb.sample()
      const id = await importMbtk(new Uint8Array(bytes))
      await openModel(id)
    } catch (e) {
      notify('サンプルを開けませんでした：' + (e as Error).message, true)
    }
  }

  // an illustration can also be pasted (⌘V / Ctrl+V) anywhere on the page
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'))
      if (!f) return
      e.preventDefault()
      startFromBytes(f.name || 'pasted.png', new Uint8Array(await f.arrayBuffer()))
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  return (
    <div className="home">
      <TopBar>
        <Brand />
        <div className="spacer" />
        <a className="btn ghost hide-sm" href={REPO} target="_blank" rel="noopener noreferrer">
          <Icon name="github" size={15} /> GitHub
        </a>
        <KeyChips />
        <LangButton />
        <button className="btn ghost icon" title="設定" aria-label="設定" onClick={() => set({ settingsOpen: true })}>
          <Icon name="gear" />
        </button>
      </TopBar>
      <main className="home-scroll">
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">
              <span className="pulse" /> Nano Banana 3 で、透明なレイヤーを直接描く
            </span>
            <h1>
              一枚の絵が、
              <br />
              <em>動き出す。</em>
            </h1>
            <p className="lead">立ち絵を入れるか、ひとことで描くだけ。髪・顔・目・口を透明なレイヤーに分けて、揺れ・まばたき・口パクまで自動で組み立てます。インストール不要、ブラウザだけで配信まで。</p>
            <ul className="hero-points">
              <li>
                <Icon name="layersStack" size={16} /> 約2分で 20〜30 レイヤー
              </li>
              <li>
                <Icon name="camera" size={16} /> カメラとマイクで動く
              </li>
              <li>
                <Icon name="lock" size={16} /> 絵とキーはこのブラウザの中だけ
              </li>
            </ul>
          </div>
          <Maker />
        </section>

        <section className="shelf">
          <header>
            <h2>
              あなたのアバター{models.length > 0 && <span className="count mono">{models.length}</span>}
            </h2>
            <button className="btn ghost" onClick={sample}>
              <Icon name="play" size={13} /> サンプルを開く
            </button>
          </header>
          <div className="model-grid">
            {models.length === 0 && (
              <button className="sample-card" onClick={sample}>
                <div className="art checker">
                  <img src={sampleArt} alt="" draggable={false} />
                </div>
                <div className="body">
                  <b>まずはサンプルで</b>
                  <span>キーが無くても、すぐ動かせます</span>
                  <span className="btn primary">
                    <Icon name="play" size={14} /> サンプルを開く
                  </span>
                </div>
              </button>
            )}
            {models.map((m) => (
              <div key={m.id} className="model-card" onClick={() => openModel(m.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && openModel(m.id)}>
                <div className="thumb checker" style={{ backgroundImage: m.thumbnail ? `url("${m.thumbnail}")` : undefined }} />
                <div className="info">
                  <div className="name" title={m.name}>
                    {m.name}
                  </div>
                  <div className="meta">
                    {m.layers} レイヤー · {timeAgo(m.updatedAt)}
                  </div>
                </div>
                <button
                  className="btn ghost icon more"
                  title="その他"
                  aria-label="その他"
                  onClick={(e) => {
                    e.stopPropagation()
                    setMenu(m.id)
                  }}
                >
                  <Icon name="more" />
                </button>
                {menu === m.id && <RowMenu id={m.id} onClose={() => setMenu(null)} />}
              </div>
            ))}
          </div>
        </section>

        <section className="how">
          <h2>しくみ</h2>
          <ol className="how-steps">
            <li>
              <span className="n">1</span>
              <b>絵を読む</b>
              <span>顔・目・口の位置と髪の長さを読み取ります。</span>
            </li>
            <li>
              <span className="n">2</span>
              <b>透明なパーツを描く</b>
              <span>Nano Banana 3 が前髪・横髪・後ろ髪・髪なしの顔・体・腕を1枚ずつ、背景なしで描き直します。隠れていた所も描かれるので、首を振っても穴があきません。</span>
            </li>
            <li>
              <span className="n">3</span>
              <b>重ねて動かす</b>
              <span>元の絵に位置と色を合わせ、髪は房ごとに分けて振り子に。目閉じ・口の開き・瞳・表情の差分もつけて組み立てます。</span>
            </li>
            <li>
              <span className="n">4</span>
              <b>配信に出す</b>
              <span>カメラで顔、マイクで口。別ウィンドウの「ステージ」を OBS のウィンドウキャプチャで取り込めます。</span>
            </li>
          </ol>
        </section>

        <section className="feature-grid">
          {(
            [
              ['wand', 'ことばから立ち絵', '絵が無くても、ひとことで背景透過の立ち絵を描いてそのまま動かせます。'],
              ['layersStack', '透明なレイヤー', 'グリーンバックの切り抜きではなく、AIが最初から透明に描くのでフチに色が残りません。'],
              ['camera', 'カメラとマイク', '顔の向き・まばたき・視線。声の母音「あいうえお」で口の形も変わります。'],
              ['refresh', 'パーツ単位で描き直し', '合わないパーツだけ選んで描き直し。表情もことばで追加できます。'],
              ['download', 'PSD・PNG・動画', 'レイヤー分けPSD（Live2D の下ごしらえに）、今の姿のPNG、動きの録画を書き出し。'],
              ['live', 'OBS にそのまま', 'グリーンバックのステージ窓。マウスを目で追う・おまかせで勝手に演じるモードも。']
            ] as const
          ).map(([icon, t, d]) => (
            <div key={t} className="feature">
              <span className="ficon">
                <Icon name={icon} size={18} />
              </span>
              <b>{t}</b>
              <span>{d}</span>
            </div>
          ))}
        </section>

        <footer className="site-foot">
          <span>
            <Logo size={18} /> Liven — MIT License
          </span>
          <span className="links">
            <a href={REPO} target="_blank" rel="noopener noreferrer">
              GitHub
            </a>
            <a href="https://mabataki-bps.pages.dev" target="_blank" rel="noopener noreferrer">
              デスクトップ版（Mabataki）
            </a>
            <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">
              Gemini APIキー
            </a>
          </span>
          <span className="fine">絵とAPIキーはこのブラウザに保存され、AIの処理のために Google にだけ送られます。自分で描いた絵か、使ってよい絵だけを入れてください。</span>
        </footer>
      </main>
    </div>
  )
}
