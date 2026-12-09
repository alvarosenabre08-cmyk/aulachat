import { useEffect, useState } from 'react';
import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { Avatar, Modal } from '../ui';
import { aggregate, can } from '../lib/perms';
import { STATUS, StatusDot } from '../lib/status';
import { Markdown } from '../lib/markdown';
import { useBannerSrc } from '../lib/banner';

export function Banner({ profile, height = 96 }) {
  const src = useBannerSrc(profile?.banner || '');
  return src
    ? <div className="pbanner" style={{ height, backgroundImage: `url(${src})`, backgroundColor: profile?.bannerColor }} />
    : <div className="pbanner" style={{ height, background: profile?.bannerColor || profile?.color || '#4f7cff' }} />;
}

// Vista del perfil (también se usa como vista previa en Ajustes).
export function ProfileView({ profile, state, children }) {
  const since = profile?.createdAt?.toDate?.();
  return (
    <div className="pcard">
      <Banner profile={profile} />
      <div className="pcard-av">
        <Avatar name={profile?.displayName} color={profile?.color} src={profile?.avatar} size={84} />
        {state && <span className="pcard-dot"><StatusDot state={state} size={20} border="var(--bg2)" /></span>}
      </div>
      <div className="pcard-body">
        <div className="pcard-names">
          <h2>{profile?.displayName || 'Usuario'}</h2>
          <div className="muted">
            {profile?.username ? `@${profile.username}` : ''}
            {profile?.pronouns ? ` · ${profile.pronouns}` : ''}
          </div>
          {profile?.customStatus && <div className="pcard-custom">💬 {profile.customStatus}</div>}
        </div>
        {profile?.bio && (
          <div className="pcard-section">
            <div className="section-label"><span>SOBRE MÍ</span></div>
            <div className="pcard-bio"><Markdown text={profile.bio} ctx={{ me: '', names: [] }} /></div>
          </div>
        )}
        {since && (
          <div className="pcard-section">
            <div className="section-label"><span>MIEMBRO DESDE</span></div>
            <div>{since.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}</div>
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

/* Tarjeta de perfil al hacer clic en alguien. `ctx` solo existe dentro de una sala. */
export default function ProfileCard({ uid, me, state, ctx, onClose, onMention, onMessage, onKick, onBan }) {
  const [profile, setProfile] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => onSnapshot(doc(db, 'users', uid), (s) => setProfile(s.exists() ? s.data() : {
    displayName: ctx?.members[uid]?.name || 'Usuario', color: ctx?.members[uid]?.color, avatar: ctx?.members[uid]?.avatar,
  })), [uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const isMe = uid === me;
  const myRoles = ctx?.assigns[uid]?.roles || [];
  const canRoles = ctx && (ctx.isOwner || ctx.perms.admin);
  const canMod = ctx && !isMe && uid !== ctx.ownerUid && can(ctx, 'kickBan');

  async function toggle(roleId) {
    const next = myRoles.includes(roleId) ? myRoles.filter((r) => r !== roleId) : [...myRoles, roleId];
    setBusy(true);
    try { await setDoc(doc(db, ...ctx.base, 'assign', uid), { roles: next, perms: aggregate(next, ctx.roles) }); }
    catch (e) { ctx.setErr(e.message); }
    setBusy(false);
  }

  return (
    <Modal onClose={onClose} bare>
      <ProfileView profile={profile} state={state}>
        {ctx && (
          <div className="pcard-section">
            <div className="section-label"><span>ROLES EN ESTA SALA</span></div>
            <div className="role-chips">
              {uid === ctx.ownerUid && <span className="role-chip">👑 Creador</span>}
              {ctx.rolesOf(uid).length === 0 && uid !== ctx.ownerUid && <span className="muted">Sin roles</span>}
              {ctx.rolesOf(uid).map((r) => (
                <span key={r.id} className="role-chip"><span className="role-dot" style={{ background: r.color || '#99aab5' }} />{r.name}</span>
              ))}
            </div>
            {canRoles && ctx.roles.length > 0 && (
              <details className="assign-box">
                <summary>Asignar roles</summary>
                <div className="role-assign">
                  {ctx.roles.map((r) => (
                    <label key={r.id} className="check">
                      <input type="checkbox" disabled={busy} checked={myRoles.includes(r.id)} onChange={() => toggle(r.id)} />
                      <span className="role-dot" style={{ background: r.color || '#99aab5' }} /> {r.name}
                    </label>
                  ))}
                </div>
              </details>
            )}
          </div>
        )}
        {state && <p className="hint">{STATUS[state]?.label}</p>}
        <div className="pcard-actions">
          {!isMe && onMessage && <button className="btn" onClick={() => { onMessage(uid); onClose(); }}>💬 Enviar mensaje</button>}
          {!isMe && onMention && <button className="btn ghost" onClick={() => { onMention(profile?.displayName || ''); onClose(); }}>@ Mencionar</button>}
          {canMod && <button className="btn ghost danger" onClick={() => onKick(uid, profile?.displayName)}>Expulsar</button>}
          {canMod && <button className="btn danger-solid" onClick={() => onBan(uid, profile?.displayName)}>Banear</button>}
        </div>
      </ProfileView>
    </Modal>
  );
}
