import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { fmtSize, fromB64, toB64 } from './util';
import { Modal } from '../ui';

/* Firebase Storage necesita el plan de pago, así que los archivos se guardan
   en Firestore troceados en partes de 600 KB (cada documento admite 1 MB). */
const CHUNK = 600 * 1024;
export const MAX_FILE = 5 * 1024 * 1024; // 5 MB
const AUTO_PREVIEW = 2 * 1024 * 1024; // las imágenes de hasta 2 MB se ven directamente
const fileCache = new Map();

export const fileIcon = (type = '', name = '') => {
  const ext = name.split('.').pop().toLowerCase();
  if (type.startsWith('image/')) return '🖼️';
  if (type.startsWith('video/')) return '🎬';
  if (type.startsWith('audio/')) return '🎵';
  if (ext === 'pdf') return '📕';
  if (['doc', 'docx', 'odt', 'txt', 'rtf'].includes(ext)) return '📄';
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return '📊';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return '📽️';
  if (['zip', 'rar', '7z'].includes(ext)) return '🗜️';
  if (['java', 'js', 'py', 'html', 'css', 'json', 'sql', 'c', 'cpp', 'xml'].includes(ext)) return '💻';
  return '📎';
};

export async function uploadFile(base, uid, file, onProgress) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunks = Math.max(1, Math.ceil(bytes.length / CHUNK));
  const meta = {
    name: file.name.slice(0, 120) || 'archivo',
    type: (file.type || 'application/octet-stream').slice(0, 120),
    size: file.size,
  };
  const ref = doc(collection(db, ...base, 'files'));
  await setDoc(ref, { uid, ...meta, chunks, createdAt: serverTimestamp() });
  for (let i = 0; i < chunks; i++) {
    await setDoc(doc(ref, 'chunks', String(i)), { data: toB64(bytes.subarray(i * CHUNK, (i + 1) * CHUNK)) });
    onProgress((i + 1) / chunks);
  }
  return { id: ref.id, ...meta };
}

export async function loadFile(base, f) {
  if (fileCache.has(f.id)) return fileCache.get(f.id);
  const meta = await getDoc(doc(db, ...base, 'files', f.id));
  if (!meta.exists()) throw new Error('El archivo ya no existe');
  const n = meta.data().chunks;
  const parts = await Promise.all(
    Array.from({ length: n }, (_, i) => getDoc(doc(db, ...base, 'files', f.id, 'chunks', String(i)))),
  );
  const blob = new Blob(parts.map((p) => fromB64(p.data().data)), { type: f.type });
  const url = URL.createObjectURL(blob);
  fileCache.set(f.id, url);
  return url;
}

export async function removeFile(base, f) {
  const meta = await getDoc(doc(db, ...base, 'files', f.id));
  if (!meta.exists()) return;
  const n = meta.data().chunks;
  await Promise.all(Array.from({ length: n }, (_, i) => deleteDoc(doc(db, ...base, 'files', f.id, 'chunks', String(i)))));
  await deleteDoc(doc(db, ...base, 'files', f.id));
}

export function ImageViewer({ src, name, onClose, onDownload }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="viewer" onClick={(e) => e.stopPropagation()}>
        <img src={src} alt={name} />
        <div className="viewer-bar">
          <span>{name}</span>
          {onDownload && <button className="btn small" onClick={onDownload}>Descargar</button>}
          <a className="btn small ghost" href={src} target="_blank" rel="noreferrer">Abrir</a>
          <button className="btn small ghost" onClick={onClose}>Cerrar</button>
        </div>
      </div>
    </div>
  );
}

const isText = (f) => f.type.startsWith('text/') || /\.(txt|md|csv|json|java|js|py|html|css|sql|c|cpp|xml|log)$/i.test(f.name);
const isPdf = (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

export function Attachment({ base, file }) {
  const isImage = file.type.startsWith('image/');
  const isMedia = file.type.startsWith('audio/') || file.type.startsWith('video/');
  const [text, setText] = useState(null);
  const [url, setUrl] = useState(() => fileCache.get(file.id) || null);
  const [state, setState] = useState('');
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (url || !(isImage || isMedia) || file.size > AUTO_PREVIEW) return undefined;
    let alive = true;
    loadFile(base, file).then((u) => alive && setUrl(u)).catch((e) => alive && setState(e.message));
    return () => { alive = false; };
  }, [file.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function download() {
    try {
      setState('Descargando…');
      const u = url || await loadFile(base, file);
      setUrl(u); setState('');
      const a = document.createElement('a');
      a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { setState(e.message); }
  }

  async function view() {
    try {
      setState('Abriendo…');
      const u = url || await loadFile(base, file);
      setUrl(u); setState('');
      if (isText(file)) {
        const t = await (await fetch(u)).text();
        setText(t.length > 20000 ? `${t.slice(0, 20000)}\n… (archivo recortado, descárgalo para verlo entero)` : t);
      } else window.open(u, '_blank');
    } catch (e) { setState(e.message); }
  }

  if (isMedia && url) {
    return (
      <div className="att-media">
        {file.type.startsWith('audio/')
          ? <audio controls src={url} />
          : <video controls src={url} />}
        <div className="att-size">{file.name.startsWith('mensaje-de-voz') ? '🎤 Mensaje de voz' : file.name} · {fmtSize(file.size)}</div>
      </div>
    );
  }

  if (isImage && url) {
    return (
      <>
        <img className="att-img" src={url} alt={file.name} onClick={() => setOpen(true)} />
        {open && <ImageViewer src={url} name={file.name} onClose={() => setOpen(false)} onDownload={download} />}
      </>
    );
  }
  return (
    <div className="att-card">
      <div className="att-icon">{fileIcon(file.type, file.name)}</div>
      <div className="att-info">
        <div className="att-name" title={file.name}>{file.name}</div>
        <div className="att-size">{state || fmtSize(file.size)}</div>
      </div>
      {(isPdf(file) || isText(file) || isMedia) && <button className="btn small ghost" onClick={view}>Ver</button>}
      <button className="icon-btn att-dl" onClick={download} title="Descargar">⬇</button>
      {text !== null && (
        <Modal title={file.name} onClose={() => setText(null)} wide>
          <pre className="text-preview">{text}</pre>
          <div className="row-end small-pad">
            <button className="btn ghost" onClick={download}>Descargar</button>
            <button className="btn" onClick={() => setText(null)}>Cerrar</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
