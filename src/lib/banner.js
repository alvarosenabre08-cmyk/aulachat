import { useEffect, useState } from 'react';
import { deleteDoc, doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { fromB64, toB64 } from './util';

/* Banners grandes (GIF de hasta 2,5 MB): Firestore solo admite 1 MB por documento,
   así que se trocean en users/{uid}/bannerParts/{0..n}. En el perfil se guarda
   banner = "parts:{uid}:{versión}:{nº de partes}:{tipo}". */
const CHUNK = 600 * 1024;
export const BANNER_MAX = 2.5 * 1024 * 1024;
const cache = new Map();

export const isParts = (b) => typeof b === 'string' && b.startsWith('parts:');

export async function uploadBanner(uid, file, oldBanner, onProgress) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const n = Math.max(1, Math.ceil(bytes.length / CHUNK));
  for (let i = 0; i < n; i++) {
    await setDoc(doc(db, 'users', uid, 'bannerParts', String(i)), { data: toB64(bytes.subarray(i * CHUNK, (i + 1) * CHUNK)) });
    onProgress?.((i + 1) / n);
  }
  // borrar partes sobrantes del banner anterior
  if (isParts(oldBanner)) {
    const oldN = Number(oldBanner.split(':')[3]) || 0;
    for (let i = n; i < oldN; i++) await deleteDoc(doc(db, 'users', uid, 'bannerParts', String(i))).catch(() => {});
  }
  return `parts:${uid}:${Date.now()}:${n}:${file.type || 'image/gif'}`;
}

export async function deleteBannerParts(uid, banner) {
  if (!isParts(banner)) return;
  const n = Number(banner.split(':')[3]) || 0;
  for (let i = 0; i < n; i++) await deleteDoc(doc(db, 'users', uid, 'bannerParts', String(i))).catch(() => {});
}

// Devuelve una URL que se puede mostrar, sea un enlace normal o un banner troceado.
export function useBannerSrc(banner) {
  const [src, setSrc] = useState(() => (isParts(banner) ? cache.get(banner) || '' : banner));
  useEffect(() => {
    if (!isParts(banner)) { setSrc(banner); return undefined; }
    if (cache.has(banner)) { setSrc(cache.get(banner)); return undefined; }
    let alive = true;
    setSrc('');
    const [, uid, , n, type] = banner.split(':');
    Promise.all(Array.from({ length: Number(n) }, (_, i) => getDoc(doc(db, 'users', uid, 'bannerParts', String(i)))))
      .then((parts) => {
        const blob = new Blob(parts.map((p) => fromB64(p.data().data)), { type: type || 'image/gif' });
        const url = URL.createObjectURL(blob);
        cache.set(banner, url);
        if (alive) setSrc(url);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [banner]);
  return src;
}
