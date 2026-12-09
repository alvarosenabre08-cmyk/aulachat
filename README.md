# 💬 AulaChat

Chat tipo Discord en la web, con cuentas (usuario y contraseña), perfiles con banner y
"sobre mí", estados, mensajes directos y barra de salas a la izquierda: un lobby con salas, y cada sala puede tener contraseña
para que solo entre una clase. Dentro de cada sala: canales, roles con colores y permisos,
GIFs y stickers (GIPHY + stickers propios de la sala), emojis, reacciones, responder,
editar, fijar mensajes, menciones (@nombre, @everyone), formato de texto (**negrita**,
`código`, ```bloques```, ||spoiler||), fotos de perfil, archivos de hasta 5 MB,
"está escribiendo…", conectados en tiempo real y canales no leídos.

Hecho con **React + Vite + Firebase (Firestore)**, listo para subir a **Vercel**.
No hace falta instalar nada en tu ordenador: todo se hace desde la web.

---

## 1. Firebase (5 min)

1. Entra en <https://console.firebase.google.com> y crea un proyecto (o usa uno que ya tengas).
2. **Añadir app → Web (`</>`)**. Ponle un nombre y copia el bloque `firebaseConfig`.
3. Pega esos valores en **`src/firebaseConfig.js`**.
4. **Authentication → Método de acceso → Correo electrónico/contraseña → Habilitar.**
   (Las cuentas son con nombre de usuario y contraseña; el email es interno.)
5. **Firestore Database → Crear base de datos** (modo producción, ubicación `eur3` o la que quieras).
6. En Firestore, pestaña **Reglas**: borra lo que haya, pega **todo** el contenido de
   `firestore.rules` y pulsa **Publicar**. ⚠️ Sin esto la contraseña no protege nada.
7. **Realtime Database → Crear base de datos** (Europa, modo bloqueado). En **Reglas** pega
   `database.rules.json` y publica. Copia la URL de arriba (https://…firebasedatabase.app)
   en `databaseURL` de `src/firebaseConfig.js`.
8. GIFs: crea una clave gratis en <https://developers.giphy.com/dashboard> (tipo **API**) y
   pégala en `GIPHY_KEY` de `src/firebaseConfig.js`. Tiene un límite de 100 búsquedas por hora.

> La `apiKey` de Firebase puede ir en el código sin problema: no es secreta.
> Lo que protege los datos son las reglas del paso 6.

## 2. GitHub

1. Crea un repositorio nuevo (por ejemplo `aulachat`).
2. **Add file → Upload files** y arrastra todo el contenido de esta carpeta
   (`package.json`, `index.html`, `src/`, etc.). **Commit.**

## 3. Vercel

1. <https://vercel.com> → **Add New → Project** → importa el repo.
2. Vercel detecta **Vite** solo. Pulsa **Deploy**.
3. Listo: `https://aulachat-xxx.vercel.app`.

Cada vez que cambies algo en GitHub, Vercel lo vuelve a publicar solo.

---

## Cómo se usa

- **Crear sala**: nombre, descripción y contraseña opcional. Sin contraseña = sala abierta.
- **Entrar**: clic en la sala. Si tiene 🔒 pide la contraseña (solo la primera vez en ese navegador).
- **Invitar**: botón 🔗 dentro de la sala → copia un enlace directo. Si es privada, pasa también la contraseña.
- **Canales**: cualquiera de la sala puede crear canales con ＋.
- **El creador de la sala (👑)** puede borrar mensajes de otros, canales y la sala entera.
  Ojo: el "creador" se guarda en ese navegador; si borra los datos del navegador pierde el control.

## Cómo funciona la contraseña

La contraseña nunca se guarda. Se convierte en un código (hash SHA-256) y los mensajes de la
sala se guardan *dentro* de ese código. Las reglas de Firestore impiden listar los códigos,
así que sin la contraseña no hay forma de llegar a los mensajes. La lista de salas (nombre y
descripción) sí la ve todo el mundo, así que no pongas nada privado ahí.

## Juegos: Pokémon Random Battle

Botón 🎮 del chat → lanzas un reto y el primero que lo acepta es tu rival; el resto puede mirar.
Usa el simulador oficial de Pokémon Showdown (`@pkmn/sim`, `@pkmn/randoms`, licencia MIT) y los
sprites de Showdown. Cada navegador reproduce el combate con la misma semilla y las mismas
elecciones (así no hace falta servidor) y las elecciones van en "sobre cerrado" (hash) para que
nadie vea lo que eligió el otro. Pokémon es © Nintendo / Game Freak / The Pokémon Company:
úsalo solo para jugar en privado.

## Archivos

| Archivo | Qué es |
|---|---|
| `src/App.jsx` | Toda la app (lobby, salas, chat) |
| `src/styles.css` | Estilos |
| `src/firebase.js` | Conexión con Firebase + hash de contraseña |
| `src/firebaseConfig.js` | **Tu configuración de Firebase** |
| `firestore.rules` | Reglas de seguridad para pegar en Firebase |
