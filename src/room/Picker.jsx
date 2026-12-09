import { useEffect, useRef, useState } from 'react';
import { EMOJI_CATEGORIES } from '../lib/emojis';
import { giphySearch } from '../lib/giphy';
import { giphyKey } from '../firebase';
import { isFav, toggleFav, useFavorites } from '../lib/favorites';

// Miniatura con estrella para guardar en favoritos
function FavItem({ type, item, img, title, onPick, className = '' }) {
  const favs = useFavorites();
  const on = isFav(favs, type, item);
  return (
    <div className={`fav-item ${className}`}>
      <button className="fav-pick" onClick={() => onPick()} title={title}>
        <img src={img} alt={title} loading="lazy" />
      </button>
      <button className={`fav-star ${on ? 'on' : ''}`} title={on ? 'Quitar de favoritos' : 'Añadir a favoritos'}
        onClick={(e) => { e.stopPropagation(); toggleFav(type, item); }}>{on ? '★' : '☆'}</button>
    </div>
  );
}

/* Selector de emojis / GIFs / stickers, como el de Discord. */
export default function Picker({ tabs = ['emoji', 'gif', 'sticker'], initial = 'emoji', stickers = [], roomId = '', onEmoji, onGif, onSticker, onClose }) {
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
      {tab === 'sticker' && <StickerTab stickers={stickers} roomId={roomId} onPick={onSticker} />}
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

function GiphyTab({ kind, onPick, compact, showFavs = true }) {
  const favs = useFavorites();
  const favList = kind === 'gifs' ? favs.gifs : favs.stickers.filter((x) => x.kind === 'giphy');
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
        {showFavs && !q && favList.length > 0 && (
          <>
            <div className="picker-label">⭐ Favoritos</div>
            <div className="gif-grid">
              {favList.map((g) => (kind === 'gifs'
                ? <FavItem key={g.url} type="gifs" item={g} img={g.preview || g.url} title={g.title} onPick={() => onPick(g)} />
                : <FavItem key={g.url} type="stickers" item={g} img={g.preview || g.url} title={g.name} onPick={() => onPick({ ...g, title: g.name || '' })} />))}
            </div>
            <div className="picker-label">{kind === 'gifs' ? 'Tendencias' : 'Stickers populares'}</div>
          </>
        )}
        {err && <p className="muted small-pad">{err}</p>}
        {!err && items === null && <p className="muted small-pad">Cargando…</p>}
        {!err && items?.length === 0 && <p className="muted small-pad">Nada por aquí.</p>}
        <div className="gif-grid">
          {items?.map((g) => (kind === 'gifs' ? (
            <FavItem key={g.id} type="gifs" item={{ url: g.url, w: g.w, h: g.h, title: g.title.slice(0, 80), preview: g.preview }}
              img={g.preview} title={g.title} onPick={() => onPick(g)} />
          ) : (
            <FavItem key={g.id} type="stickers" item={{ kind: 'giphy', url: g.url, w: g.w, h: g.h, name: g.title.slice(0, 60), preview: g.preview }}
              img={g.preview} title={g.title} onPick={() => onPick(g)} />
          )))}
        </div>
      </div>
      <div className="giphy-credit">Powered by GIPHY</div>
    </div>
  );
}

function StickerTab({ stickers, roomId, onPick }) {
  const favs = useFavorites();
  // favoritos: los de GIPHY sirven en cualquier sitio; los de una sala, solo en esa sala
  const favList = favs.stickers.filter((x) => x.kind === 'giphy' || (x.kind === 'room' && x.roomId === roomId && stickers.some((s) => s.id === x.id)));
  const [mode, setMode] = useState(favList.length ? 'favs' : stickers.length ? 'room' : 'giphy');
  const roomItem = (s) => ({ kind: 'room', roomId, id: s.id, name: s.name });
  const stickerImg = (x) => (x.kind === 'room' ? stickers.find((s) => s.id === x.id)?.data : x.preview || x.url);
  const send = (x) => onPick(x.kind === 'room'
    ? { kind: 'room', id: x.id, name: x.name }
    : { kind: 'giphy', url: x.url, w: x.w, h: x.h, name: x.name || '' });
  return (
    <div className="picker-body">
      <div className="picker-subtabs">
        <button className={mode === 'favs' ? 'active' : ''} onClick={() => setMode('favs')}>⭐ Favoritos ({favList.length})</button>
        {roomId !== 'dm' && <button className={mode === 'room' ? 'active' : ''} onClick={() => setMode('room')}>De la sala ({stickers.length})</button>}
        <button className={mode === 'giphy' ? 'active' : ''} onClick={() => setMode('giphy')}>GIPHY</button>
      </div>
      {mode === 'favs' && (
        <div className="picker-scroll">
          {favList.length === 0 && <p className="muted small-pad">Aún no tienes stickers favoritos. Pasa el ratón por uno y pulsa ☆.</p>}
          <div className="sticker-grid">
            {favList.map((x) => (
              <FavItem key={x.kind === 'room' ? x.id : x.url} type="stickers" item={x} img={stickerImg(x)} title={x.name} onPick={() => send(x)} />
            ))}
          </div>
        </div>
      )}
      {mode === 'room' && (
        <div className="picker-scroll">
          {stickers.length === 0 && (
            <p className="muted small-pad">Esta sala aún no tiene stickers propios. Quien tenga el permiso "Gestionar stickers" puede subirlos en ⚙ Ajustes de la sala.</p>
          )}
          <div className="sticker-grid">
            {stickers.map((s) => (
              <FavItem key={s.id} type="stickers" item={roomItem(s)} img={s.data} title={s.name} onPick={() => send(roomItem(s))} />
            ))}
          </div>
        </div>
      )}
      {mode === 'giphy' && (
        <GiphyTab kind="stickers" compact showFavs={false} onPick={(g) => onPick({ kind: 'giphy', url: g.url, w: g.w, h: g.h, name: g.title.slice(0, 60) })} />
      )}
    </div>
  );
}
