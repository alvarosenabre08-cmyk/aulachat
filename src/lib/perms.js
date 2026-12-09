// Permisos que puede tener un rol (como en Discord, pero simplificado).
export const PERMS = [
  { key: 'admin', label: 'Administrador', desc: 'Puede hacer de todo: ajustes de la sala, roles, canales, mensajes y stickers.' },
  { key: 'manageChannels', label: 'Gestionar canales', desc: 'Crear, renombrar y borrar canales.' },
  { key: 'manageMessages', label: 'Gestionar mensajes', desc: 'Borrar y fijar mensajes de cualquiera.' },
  { key: 'manageStickers', label: 'Gestionar stickers', desc: 'Subir y borrar stickers propios de la sala.' },
  { key: 'kickBan', label: 'Expulsar y banear', desc: 'Echar a gente de la sala y banearla para que no pueda volver.' },
];

export const emptyPerms = () => Object.fromEntries(PERMS.map((p) => [p.key, false]));

// Junta los permisos de todos los roles que tiene alguien.
export function aggregate(roleIds, roles) {
  const out = emptyPerms();
  for (const id of roleIds) {
    const r = roles.find((x) => x.id === id);
    if (!r) continue;
    for (const p of PERMS) if (r.perms?.[p.key]) out[p.key] = true;
  }
  return out;
}

export function can(ctx, perm) {
  return ctx.isOwner || !!ctx.perms.admin || !!ctx.perms[perm];
}
