import { useEffect, useState } from 'react';
import { collection, deleteDoc, deleteField, doc, FieldPath, getDocs, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Avatar } from '../ui';
import { Attachment, ImageViewer, removeFile } from '../lib/files';
import { isImageUrl, Markdown, mentionsMe, youtubeId } from '../lib/markdown';
import { can } from '../lib/perms';
import { QUICK_REACTIONS } from '../lib/emojis';
import { fullDate, hhmm, toDate } from '../lib/util';
import { isFav, toggleFav, useFavorites } from '../lib/favorites';
import { PollView } from './Poll';
import { BattleCard } from '../games/BattleCard';
import { GameCard } from '../games/GameCard';
import { OpenFrontCard, useOpenFrontEnded } from '../games/OpenFront';

function FavWrap({ type, item, children }) {
  const favs = useFavorites();
  const on = isFav(favs, type, item);
  return (
    <span className="fav-wrap">
      {children}
      <button className={`fav-star ${on ? 'on' : ''}`} title={on ? 'Quitar de favoritos' : 'Añadir a favoritos'}
        onClick={(e) => { e.stopPropagation(); toggleFav(type, item); }}>{on ? '★' : '☆'}</button>
    </span>
  );
}

function ago(d) {
  if (!d) return '';
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return 'hace un momento';
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  return `el ${d.toLocaleDateString('es-ES')}`;
}

/* colPath: dónde está el mensaje (por defecto el canal; en un hilo, .../messages/{id}/thread)
   inThread: el mensaje está dentro de un hilo (sin fijar ni abrir otro hilo)
   onOpenThread: abrir el hilo de este mensaje */
export default function Message({ m, grouped, ctx, channel, colPath, inThread, onReply, onReactPicker, onOpenProfile, onOpenThread, onRemoved, highlighted, threadOpen }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(m.text);
  const [viewer, setViewer] = useState(null);
  const mine = m.uid === ctx.user.uid;
  const manage = can(ctx, 'manageMessages');
  const ref = doc(db, ...ctx.base, ...(colPath || ['channels', channel, 'messages']), m.id);
  const author = ctx.members[m.uid];
  const color = ctx.colorOf(m.uid, m.color);
  const topRole = ctx.rolesOf(m.uid)[0];
  // Partida de OpenFront terminada: el mensaje desaparece y quien la publicó lo borra
  const ofEnded = useOpenFrontEnded(m.game?.type === 'openfront' ? m.game.url : null);
  useEffect(() => {
    if (ofEnded && mine) deleteDoc(ref).then(() => onRemoved?.(m)).catch(() => {});
  }, [ofEnded]);
  async function toggleReaction(emoji) {
    const has = m.reactions?.[emoji]?.[ctx.user.uid];
    try { await updateDoc(ref, new FieldPath('reactions', emoji, ctx.user.uid), has ? deleteField() : true); }
    catch (e) { ctx.setErr(e.message); }
  }

  async function saveEdit() {
    const t = draft.trim();
    if (!t && !m.file && !m.gif && !m.sticker) return;
    if (t === m.text) { setEditing(false); return; }
    try { await updateDoc(ref, { text: t.slice(0, 1000), editedAt: serverTimestamp() }); setEditing(false); }
    catch (e) { ctx.setErr(e.message); }
  }

  async function remove() {
    if (!confirm(m.file ? '¿Borrar este mensaje y su archivo?' : '¿Borrar este mensaje?')) return;
    try {
      if (m.file) await removeFile(ctx.base, m.file).catch(() => {});
      // si tenía hilo, borrar también sus respuestas (las que se puedan)
      if (m.threadCount) {
        const th = await getDocs(collection(ref, 'thread')).catch(() => null);
        await Promise.all((th?.docs || []).map(async (d) => {
          if (d.data().file) await removeFile(ctx.base, d.data().file).catch(() => {});
          await deleteDoc(d.ref).catch(() => {});
        }));
      }
      await deleteDoc(ref);
      onRemoved?.(m);
    } catch (e) { ctx.setErr(e.message); }
  }

  async function togglePin() {
    try { await updateDoc(ref, { pinned: !m.pinned, pinnedAt: serverTimestamp() }); } catch (e) { ctx.setErr(e.message); }
  }

  const reactions = Object.entries(m.reactions || {})
    .map(([emoji, users]) => [emoji, Object.keys(users || {})])
    .filter(([, users]) => users.length > 0);

  const textIsImage = m.text && !m.text.includes(' ') && isImageUrl(m.text.trim());
  const sticker = m.sticker && (m.sticker.kind === 'room' ? ctx.stickers.find((s) => s.id === m.sticker.id) : m.sticker);
  const stickerSrc = sticker ? (sticker.data || sticker.url) : null;
  const mentioned = !mine && mentionsMe(m.text, ctx.profile.name);
  const openProfile = () => onOpenProfile(m.uid);
  if (ofEnded) return null;
  return (
    <div id={`msg-${m.id}`} className={`msg ${grouped ? 'grouped' : ''} ${mentioned ? 'mentioned' : ''} ${highlighted ? 'flash' : ''}`}>
      {m.reply && (
        <div className="reply-ref" onClick={() => ctx.jumpTo(m.reply.id)}>
          <span className="reply-line" />
          <span className="reply-name" style={{ color: ctx.colorOf(m.reply.uid, '') || undefined }}>@{m.reply.name}</span>
          <span className="reply-text">{m.reply.text || 'mensaje'}</span>
        </div>
      )}
      <div className="msg-row">
        {grouped ? (
          <span className="msg-time-side" title={fullDate(m.date)}>{hhmm(m.date)}</span>
        ) : (
          <Avatar name={m.name} color={m.color} src={author?.avatar} onClick={openProfile} />
        )}
        <div className="msg-body">
          {!grouped && (
            <div className="msg-head">
              <span className="msg-name" style={{ color }} onClick={openProfile}>{author?.name || m.name}</span>
              {ctx.ownerUid === m.uid && <span className="crown" title="Creador de la sala">👑</span>}
              {topRole && <span className="role-tag" style={{ borderColor: topRole.color || undefined, color: topRole.color || undefined }}>{topRole.name}</span>}
              <span className="msg-time" title={fullDate(m.date)}>{m.date ? `${m.date.toLocaleDateString('es-ES')} ${hhmm(m.date)}` : 'enviando…'}</span>
              {m.pinned && <span title="Mensaje fijado">📌</span>}
            </div>
          )}

          {editing ? (
            <div className="edit-box">
              <textarea autoFocus value={draft} maxLength={1000} onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); saveEdit(); }
                  if (e.key === 'Escape') { setEditing(false); setDraft(m.text); }
                }} />
              <div className="hint">Esc para <a onClick={() => { setEditing(false); setDraft(m.text); }}>cancelar</a> · Enter para <a onClick={saveEdit}>guardar</a></div>
            </div>
          ) : (
            m.text && (textIsImage ? (
              <img className="gif" src={m.text.trim()} alt="imagen" onClick={() => setViewer(m.text.trim())} />
            ) : (
              <div className="msg-text">
                <Markdown text={m.text} ctx={ctx.md} />
                {m.editedAt && <span className="edited" title={fullDate(m.editedAt.toDate?.())}> (editado)</span>}
              </div>
            ))
          )}

          {!editing && youtubeId(m.text) && (
            <iframe className="yt" src={`https://www.youtube-nocookie.com/embed/${youtubeId(m.text)}`} title="YouTube"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen loading="lazy" />
          )}
          {m.battle && <BattleCard ctx={ctx} battleId={m.battle.id} />}
          {m.game && (m.game.type === 'openfront'
            ? <OpenFrontCard ctx={ctx} game={m.game} hostName={m.name} />
            : <GameCard ctx={ctx} gameId={m.game.id} />)}
          {m.poll && <PollView m={m} msgRef={ref} ctx={ctx} canClose={mine || manage} />}
          {m.file && <Attachment base={ctx.base} file={m.file} />}
          {m.gif && (
            <FavWrap type="gifs" item={{ url: m.gif.url, w: m.gif.w, h: m.gif.h, title: m.gif.title || 'GIF', preview: m.gif.url }}>
              <img className="gif" src={m.gif.url} alt={m.gif.title || 'GIF'} loading="lazy"
                style={{ aspectRatio: m.gif.w && m.gif.h ? `${m.gif.w}/${m.gif.h}` : undefined }}
                onClick={() => setViewer(m.gif.url)} />
            </FavWrap>
          )}
          {m.sticker && (stickerSrc ? (
            <FavWrap type="stickers" item={m.sticker.kind === 'room'
              ? { kind: 'room', roomId: ctx.roomId, id: m.sticker.id, name: m.sticker.name || '' }
              : { kind: 'giphy', url: m.sticker.url, w: m.sticker.w, h: m.sticker.h, name: m.sticker.name || '', preview: m.sticker.url }}>
              <img className="sticker" src={stickerSrc} alt={m.sticker.name || 'sticker'} title={m.sticker.name} />
            </FavWrap>
          ) : <div className="muted">[sticker borrado]</div>)}

          {!inThread && m.threadCount > 0 && (
            <button className={`thread-sum ${threadOpen ? 'open' : ''}`} onClick={() => onOpenThread?.(m)}>
              <span className="thread-sum-icon">🧵</span>
              <b>{m.threadCount} {m.threadCount === 1 ? 'respuesta' : 'respuestas'}</b>
              <span className="muted">· última {ago(toDate(m.threadLast))}</span>
              <span className="thread-sum-go">Ver hilo ›</span>
            </button>
          )}

          {reactions.length > 0 && (
            <div className="reactions">
              {reactions.map(([emoji, users]) => (
                <button key={emoji} className={`reaction ${users.includes(ctx.user.uid) ? 'mine' : ''}`}
                  title={users.map((u) => ctx.members[u]?.name || 'alguien').join(', ')}
                  onClick={() => toggleReaction(emoji)}>
                  <span>{emoji}</span> {users.length}
                </button>
              ))}
              <button className="reaction add" onClick={() => onReactPicker((e) => toggleReaction(e))} title="Añadir reacción">＋</button>
            </div>
          )}
        </div>
      </div>

      {!editing && (
        <div className="msg-tools">
          {QUICK_REACTIONS.slice(0, 3).map((e) => (
            <button key={e} onClick={() => toggleReaction(e)} title={`Reaccionar ${e}`}>{e}</button>
          ))}
          <button className="picker-toggle" onClick={() => onReactPicker((e) => toggleReaction(e))} title="Más reacciones">😀＋</button>
          <button onClick={() => onReply(m)} title="Responder">↩️</button>
          {!inThread && onOpenThread && <button onClick={() => onOpenThread(m)} title={m.threadCount ? 'Abrir hilo' : 'Crear hilo'}>🧵</button>}
          {mine && !m.poll && m.text !== undefined && <button onClick={() => { setDraft(m.text); setEditing(true); }} title="Editar">✏️</button>}
          {manage && !inThread && <button onClick={togglePin} title={m.pinned ? 'Desfijar' : 'Fijar mensaje'}>{m.pinned ? '📍' : '📌'}</button>}
          {(mine || manage) && <button onClick={remove} title="Borrar" className="danger-tool">🗑️</button>}
        </div>
      )}
      {viewer && <ImageViewer src={viewer} name="imagen" onClose={() => setViewer(null)} />}
    </div>
  );
}
