import { useEffect, useRef, useState } from 'react';
import { EMOJI_CATEGORIES } from '../lib/emojis';
import { giphySearch } from '../lib/giphy';
import { giphyKey } from '../firebase';

/* Selector de emojis / GIFs / stickers, como el de Discord. */
export default function Picker({ tabs = ['emoji', 'gif', 'sticker'], initial = 'emoji', stickers = [], onEmoji, onGif, onSticker, onClose }) {
  const [tab, setTab] = useState(tabs.includes(initial) ? initial : tabs[0]);
  const box = useRef(null);

  useEffect(() => {
    const onDown = (e) => { if (box.current && !box.current.contains(e.target) && !e.target.closest('.picker-toggle')) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const labels = { emoji: 'Emojis', gif: 'GIFs', sticker: 'Stickers' };
  return (
    <div className="picker" ref={box}>
      {tabs.length > 1 && (
        <div className="picker-tabs">
          {tabs.map((t) => (
            <button key={t} className={t === tab ? 'active' : ''} onClick={() => setTab(t)}>{labels[t]}</button>
          ))}
        </div>
      )}
      {tab === 'emoji' && <EmojiTab onPick={onEmoji} />}
      {tab === 'gif' && <GiphyTab kind="gifs" onPick={onGif} />}
      {tab === 'sticker' && <StickerTab stickers={stickers} onPick={onSticker} />}
    </div>
  );
}

function EmojiTab({ onPick }) {
  const [cat, setCat] = useState(0);
  const recent = JSON.parse(localStorage.getItem('aulachat.recentEmojis') || '[]');
  const pick = (e) => {
    const next = [e, ...recent.filter((x) => x !== e)].slice(0, 16);
    try { localStorage.setItem('aulachat.recentEmojis', JSON.stringify(next)); } catch { /* nada */ }
    onPick(e);
  };
  return (
    <div className="picker-body">
      <div className="emoji-cats">
        {EMOJI_CATEGORIES.map((c, i) => (
          <button key={c.name} className={i === cat ? 'active' : ''} title={c.name} onClick={() => setCat(i)}>{c.icon}</button>
        ))}
      </div>
      <div className="picker-scroll">
        {recent.length > 0 && cat === 0 && (
          <>
            <div className="picker-label">Recientes</div>
            <div className="emoji-grid">{recent.map((e) => <button key={`r${e}`} onClick={() => pick(e)}>{e}</button>)}</div>
          </>
        )}
        <div className="picker-label">{EMOJI_CATEGORIES[cat].name}</div>
        <div className="emoji-grid">
          {EMOJI_CATEGORIES[cat].list.map((e) => <button key={e} onClick={() => pick(e)}>{e}</button>)}
        </div>
      </div>
    </div>
  );
}

function GiphyTab({ kind, onPick, compact }) {
  const [q, setQ] = useState('');
  const [items, setItems] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!giphyKey) { setErr('Para buscar GIFs falta poner la clave de GIPHY en src/firebaseConfig.js.'); return undefined; }
    let alive = true;
    const t = setTimeout(() => {
      setErr('');
      giphySearch(kind, q).then((r) => alive && setItems(r)).catch((e) => alive && setErr(e.message));
    }, q ? 600 : 0);
    return () => { alive = false; clearTimeout(t); };
  }, [q, kind]);

  return (
    <div className={`picker-body ${compact ? 'compact' : ''}`}>
      <input className="picker-search" autoFocus={!compact} placeholder={kind === 'gifs' ? 'Buscar GIFs en GIPHY' : 'Buscar stickers en GIPHY'}
        value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="picker-scroll">
        {err && <p className="muted small-pad">{err}</p>}
        {!err && items === null && <p className="muted small-pad">Cargando…</p>}
        {!err && items?.length === 0 && <p className="muted small-pad">Nada por aquí.</p>}
        <div className="gif-grid">
          {items?.map((g) => (
            <button key={g.id} onClick={() => onPick(g)} title={g.title}>
              <img src={g.preview} alt={g.title} loading="lazy" />
            </button>
          ))}
        </div>
      </div>
      <div className="giphy-credit">Powered by GIPHY</div>
    </div>
  );
}

function StickerTab({ stickers, onPick }) {
  const [mode, setMode] = useState(stickers.length ? 'room' : 'giphy');
  return (
    <div className="picker-body">
      <div className="picker-subtabs">
        <button className={mode === 'room' ? 'active' : ''} onClick={() => setMode('room')}>De la sala ({stickers.length})</button>
        <button className={mode === 'giphy' ? 'active' : ''} onClick={() => setMode('giphy')}>GIPHY</button>
      </div>
      {mode === 'room' ? (
        <div className="picker-scroll">
          {stickers.length === 0 && (
            <p className="muted small-pad">Esta sala aún no tiene stickers propios. Quien tenga el permiso "Gestionar stickers" puede subirlos en ⚙ Ajustes de la sala.</p>
          )}
          <div className="sticker-grid">
            {stickers.map((s) => (
              <button key={s.id} onClick={() => onPick({ kind: 'room', id: s.id, name: s.name })} title={s.name}>
                <img src={s.data} alt={s.name} />
              </button>
            ))}
          </div>
        </div>
      ) : (
        <GiphyTab kind="stickers" compact onPick={(g) => onPick({ kind: 'giphy', url: g.url, w: g.w, h: g.h, name: g.title.slice(0, 60) })} />
      )}
    </div>
  );
}
