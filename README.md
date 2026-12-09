# 💬 AulaChat

Chat tipo Discord en la web: un lobby con salas, y cada sala puede tener contraseña
para que solo entre una clase. Dentro de cada sala hay canales (#general, #deberes…),
lista de conectados y enlace de invitación.

Hecho con **React + Vite + Firebase (Firestore)**, listo para subir a **Vercel**.
No hace falta instalar nada en tu ordenador: todo se hace desde la web.

---

## 1. Firebase (5 min)

1. Entra en <https://console.firebase.google.com> y crea un proyecto (o usa uno que ya tengas).
2. **Añadir app → Web (`</>`)**. Ponle un nombre y copia el bloque `firebaseConfig`.
3. Pega esos valores en **`src/firebaseConfig.js`**.
4. **Authentication → Comenzar → Método de acceso → Anónimo → Habilitar.**
   (Cada persona entra sin cuenta; solo elige su nombre y color.)
5. **Firestore Database → Crear base de datos** (modo producción, ubicación `eur3` o la que quieras).
6. En Firestore, pestaña **Reglas**: borra lo que haya, pega **todo** el contenido de
   `firestore.rules` y pulsa **Publicar**. ⚠️ Sin esto la contraseña no protege nada.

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

## Archivos

| Archivo | Qué es |
|---|---|
| `src/App.jsx` | Toda la app (lobby, salas, chat) |
| `src/styles.css` | Estilos |
| `src/firebase.js` | Conexión con Firebase + hash de contraseña |
| `src/firebaseConfig.js` | **Tu configuración de Firebase** |
| `firestore.rules` | Reglas de seguridad para pegar en Firebase |
