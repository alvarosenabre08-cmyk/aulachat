import { useRef, useState } from 'react';
import { EmailAuthProvider, reauthenticateWithCredential, signOut, updatePassword } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { Modal, Toggle } from '../ui';
import { COLORS, fmtSize, readAsDataURL, resizeImage, store } from '../lib/util';
import Picker from '../room/Picker';
import { BANNER_MAX, deleteBannerParts, isParts, uploadBanner } from '../lib/banner';

// Los GIF subidos se guardan tal cual (si se redimensionan pierden la animación),
// así que tienen un tamaño máximo. Los de GIPHY no tienen límite porque solo se guarda el enlace.
const GIF_MAX = { avatar: 40 * 1024, banner: BANNER_MAX };
import { usernameToEmail, authError } from '../auth/AuthScreen';
import { ProfileView } from './ProfileCard';

export default function UserSettings({ uid, profile, onClose, setSound }) {
  const [tab, setTab] = useState('profile');
  return (
    <Modal wide onClose={onClose}>
      <div className="settings">
        <nav className="settings-nav">
          <div className="section-label"><span>AJUSTES DE USUARIO</span></div>
          <button className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>Perfil</button>
          <button className={tab === 'account' ? 'active' : ''} onClick={() => setTab('account')}>Mi cuenta</button>
          <button className={tab === 'notif' ? 'active' : ''} onClick={() => setTab('notif')}>Notificaciones</button>
          <button className="danger-link" onClick={() => { if (confirm('¿Cerrar sesión?')) signOut(auth).then(() => location.reload()); }}>Cerrar sesión</button>
          <button onClick={onClose}>✕ Cerrar</button>
        </nav>
        <div className="settings-body">
          {tab === 'profile' && <ProfileTab uid={uid} profile={profile} />}
          {tab === 'account' && <AccountTab profile={profile} />}
          {tab === 'notif' && <NotifTab setSound={setSound} />}
        </div>
      </div>
    </Modal>
  );
}

function ProfileTab({ uid, profile }) {
  const [draft, setDraft] = useState({
    displayName: profile.displayName || '', pronouns: profile.pronouns || '', bio: profile.bio || '',
    color: profile.color || COLORS[0], bannerColor: profile.bannerColor || '#4f7cff',
    avatar: profile.avatar || '', banner: profile.banner || '',
  });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [giphyFor, setGiphyFor] = useState(null); // 'avatar' | 'banner'
  const [bannerFile, setBannerFile] = useState(null); // GIF grande pendiente de subir
  const [progress, setProgress] = useState(null);
  const avatarIn = useRef(null);
  const bannerIn = useRef(null);
  const set = (k, v) => { setDraft((d) => ({ ...d, [k]: v })); setMsg(''); };
  const dirty = Object.keys(draft).some((k) => draft[k] !== (profile[k] || (k === 'bannerColor' ? '#4f7cff' : '')));

  async function pick(kind, f) {
    if (!f) return;
    try {
      if (f.type === 'image/gif') {
        if (f.size > GIF_MAX[kind]) {
          setMsg(`Ese GIF ocupa ${fmtSize(f.size)} y el máximo para subirlo es ${fmtSize(GIF_MAX[kind])}. Usa el botón "GIF de GIPHY", que no tiene límite.`);
          return;
        }
        if (kind === 'banner' && f.size > 400 * 1024) {
          // GIF grande: se enseña ya en la vista previa y se sube troceado al guardar
          setBannerFile(f);
          set('banner', URL.createObjectURL(f));
          return;
        }
        set(kind, await readAsDataURL(f));
      } else if (kind === 'avatar') set('avatar', await resizeImage(f, 128, { square: true }));
      else set('banner', await resizeImage(f, 600, { type: 'image/jpeg', quality: 0.8 }));
    } catch (e) { setMsg(e.message); }
  }

  async function save() {
    if (draft.displayName.trim().length < 2) { setMsg('El nombre visible debe tener al menos 2 letras.'); return; }
    setBusy(true);
    try {
      let banner = draft.banner;
      if (bannerFile && banner.startsWith('blob:')) {
        setMsg('Subiendo el banner…');
        banner = await uploadBanner(uid, bannerFile, profile.banner, setProgress);
      } else if (banner !== profile.banner && isParts(profile.banner)) {
        await deleteBannerParts(uid, profile.banner); // ya no se usa el banner troceado anterior
      }
      await updateDoc(doc(db, 'users', uid), { ...draft, banner, displayName: draft.displayName.trim() });
      setBannerFile(null);
      setDraft((d) => ({ ...d, banner }));
      setMsg('✅ Perfil guardado');
    } catch (e) { setMsg(e.message); }
    setProgress(null);
    setBusy(false);
  }

  return (
    <div className="profile-editor">
      <div>
        <h2>Perfil</h2>
        <label>Nombre visible<input maxLength={32} value={draft.displayName} onChange={(e) => set('displayName', e.target.value)} /></label>
        <label>Pronombres<input maxLength={40} value={draft.pronouns} onChange={(e) => set('pronouns', e.target.value)} placeholder="Ej: él/he" /></label>

        <label>Foto de perfil</label>
        <div className="row-start">
          <button className="btn small" onClick={() => avatarIn.current.click()}>Cambiar foto</button>
          <button className="btn small ghost picker-toggle" onClick={() => setGiphyFor(giphyFor === 'avatar' ? null : 'avatar')}>🎞️ GIF de GIPHY</button>
          {draft.avatar && <button className="btn small ghost" onClick={() => set('avatar', '')}>Quitar</button>}
        </div>
        {giphyFor === 'avatar' && (
          <div className="picker-inline">
            <Picker tabs={['gif']} initial="gif" onGif={(g) => { set('avatar', g.url); setGiphyFor(null); }} onClose={() => setGiphyFor(null)} />
          </div>
        )}
        <input ref={avatarIn} type="file" accept="image/*" hidden onChange={(e) => { pick('avatar', e.target.files[0]); e.target.value = ''; }} />

        <label>Banner</label>
        <div className="row-start">
          <button className="btn small" onClick={() => bannerIn.current.click()}>Subir imagen o GIF</button>
          <button className="btn small ghost picker-toggle" onClick={() => setGiphyFor(giphyFor === 'banner' ? null : 'banner')}>🎞️ GIF de GIPHY</button>
          {draft.banner && <button className="btn small ghost" onClick={() => set('banner', '')}>Quitar</button>}
          <input type="color" className="color-in" value={draft.bannerColor} onChange={(e) => set('bannerColor', e.target.value)} title="Color del banner" />
        </div>
        {giphyFor === 'banner' && (
          <div className="picker-inline">
            <Picker tabs={['gif']} initial="gif" onGif={(g) => { set('banner', g.url); setGiphyFor(null); }} onClose={() => setGiphyFor(null)} />
          </div>
        )}
        <div className="hint">Puedes subir un GIF animado de hasta 2,5 MB o elegir cualquiera de GIPHY (también tus favoritos ⭐).</div>
        <input ref={bannerIn} type="file" accept="image/*" hidden onChange={(e) => { pick('banner', e.target.files[0]); e.target.value = ''; }} />

        <label>Color del nombre (si no tienes rol con color)</label>
        <div className="colors">
          {COLORS.map((c) => (
            <button type="button" key={c} className={`swatch ${c === draft.color ? 'sel' : ''}`} style={{ background: c }} onClick={() => set('color', c)} />
          ))}
        </div>

        <label>Sobre mí
          <textarea className="bio-in" maxLength={190} rows={4} value={draft.bio} onChange={(e) => set('bio', e.target.value)}
            placeholder="Cuéntale a la gente algo de ti. Admite **formato**." />
        </label>
        <div className="hint">{190 - draft.bio.length} caracteres restantes</div>
        {msg && <p className="hint">{msg}</p>}
        <div className="row-end">
          <button className="btn" disabled={busy || !dirty} onClick={save}>
            {progress !== null ? `Subiendo ${Math.round(progress * 100)}%` : busy ? 'Guardando…' : 'Guardar cambios'}
          </button>
        </div>
      </div>
      <div>
        <div className="section-label"><span>VISTA PREVIA</span></div>
        <div className="preview-wrap">
          <ProfileView profile={{ ...profile, ...draft }} state={profile.status === 'invisible' ? 'offline' : profile.status} />
        </div>
      </div>
    </div>
  );
}

function AccountTab({ profile }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState('');
  async function change(e) {
    e.preventDefault();
    if (next.length < 6) { setMsg('La nueva contraseña debe tener al menos 6 caracteres.'); return; }
    try {
      const u = auth.currentUser;
      await reauthenticateWithCredential(u, EmailAuthProvider.credential(usernameToEmail(profile.username), current));
      await updatePassword(u, next);
      setCurrent(''); setNext(''); setMsg('✅ Contraseña cambiada');
    } catch (x) { setMsg(authError(x)); }
  }
  return (
    <div>
      <h2>Mi cuenta</h2>
      <div className="account-box">
        <div><div className="muted small-label">NOMBRE DE USUARIO</div><b>@{profile.username}</b></div>
        <div><div className="muted small-label">NOMBRE VISIBLE</div><b>{profile.displayName}</b></div>
      </div>
      <p className="hint">El nombre de usuario no se puede cambiar. El nombre visible sí, en Perfil.</p>
      <form onSubmit={change}>
        <h3>Cambiar contraseña</h3>
        <label>Contraseña actual<input type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></label>
        <label>Nueva contraseña<input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></label>
        {msg && <p className="hint">{msg}</p>}
        <div className="row-end"><button className="btn" disabled={!current || !next}>Cambiar contraseña</button></div>
      </form>
    </div>
  );
}

function NotifTab({ setSound }) {
  const [sound, setS] = useState(() => store.get('aulachat.sound', true));
  return (
    <div>
      <h2>Notificaciones</h2>
      <div className="perm-row">
        <div>
          <div className="perm-name">Sonido</div>
          <div className="hint">Suena un aviso con los mensajes directos, cuando te mencionan o cuando llega un mensaje con la pestaña en segundo plano. Con "No molestar" nunca suena.</div>
        </div>
        <Toggle checked={sound} onChange={(v) => { setS(v); store.set('aulachat.sound', v); setSound(v); }} />
      </div>
    </div>
  );
}
