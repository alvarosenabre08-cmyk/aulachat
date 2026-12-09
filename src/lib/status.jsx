import { useEffect, useState } from 'react';
import { onValue, ref as rref } from 'firebase/database';
import { rtdb } from '../firebase';

export const STATUS = {
  online: { label: 'En línea', color: '#3fb950' },
  idle: { label: 'Ausente', color: '#e2b203' },
  dnd: { label: 'No molestar', color: '#e5484d' },
  invisible: { label: 'Invisible', color: '#80848e' },
  offline: { label: 'Desconectado', color: '#80848e' },
};

// Estado en directo de varios usuarios (Realtime Database: status/{uid}).
// Devuelve null si no hay Realtime Database configurada.
export function useStatuses(uids) {
  const [map, setMap] = useState({});
  const keyList = [...new Set(uids)].sort().join(',');
  useEffect(() => {
    if (!rtdb) return undefined;
    const offs = keyList ? keyList.split(',').map((uid) => onValue(
      rref(rtdb, `status/${uid}`),
      (s) => setMap((m) => ({ ...m, [uid]: s.val()?.state || 'offline' })),
      () => {},
    )) : [];
    return () => offs.forEach((o) => o());
  }, [keyList]);
  return rtdb ? map : null;
}

export const isOnline = (statuses, uid) => !!statuses && ['online', 'idle', 'dnd'].includes(statuses[uid]);

export function StatusDot({ state, size = 12, border = 'var(--bg2)' }) {
  const s = STATUS[state] || STATUS.offline;
  return (
    <span className={`sdot sdot-${state || 'offline'}`}
      style={{ width: size, height: size, background: s.color, borderColor: border }} title={s.label} />
  );
}
