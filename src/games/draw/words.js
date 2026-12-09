// Palabras para Dibuja y adivina (fáciles de dibujar)
export const WORDS = `
perro gato casa árbol sol luna estrella coche bicicleta avión barco tren pez pájaro flor montaña río playa
nube lluvia paraguas sombrero zapato camiseta gafas reloj teléfono ordenador teclado ratón pantalla libro
lápiz tijeras mesa silla cama puerta ventana llave bombilla vela fuego hielo nieve muñeco pizza hamburguesa
helado tarta manzana plátano fresa uva sandía piña zanahoria huevo pan queso café botella vaso tenedor cuchara
cuchillo plato olla guitarra piano tambor trompeta micrófono auriculares cámara televisión radio robot cohete
planeta astronauta extraterrestre fantasma calabaza bruja vampiro dragón unicornio sirena pirata tesoro
castillo rey reina corona espada escudo arco flecha caballo vaca cerdo oveja gallina pato conejo tortuga
serpiente cocodrilo león tigre elefante jirafa mono oso pingüino ballena tiburón pulpo cangrejo araña mariposa
abeja hormiga caracol rana murciélago búho dinosaurio huella fútbol baloncesto tenis portería medalla trofeo
mochila escuela profesor pizarra examen bolígrafo goma regla calculadora mapa brújula ancla faro puente
semáforo autobús ambulancia bomberos policía helicóptero submarino globo cometa columpio tobogán piscina
ducha bañera cepillo peine jabón toalla espejo sofá lámpara alfombra escalera ascensor buzón carta regalo
cumpleaños vela tarta fiesta payaso circo mago varita sombra arcoíris volcán isla desierto cactus palmera
bosque seta hoja tronco nido huevo telaraña esqueleto calavera momia zombi corazón cerebro ojo nariz boca oreja
mano pie diente lengua bigote barba pelo trenza gorra bufanda guantes paraguas maleta tienda tractor granja
molino pozo tienda dinero moneda hucha diamante anillo collar pendiente perfume pintalabios mando consola
videojuego joystick wifi batería enchufe cable imán martillo destornillador clavo tornillo sierra pala
cubo escoba aspiradora lavadora nevera microondas tostadora sartén barbacoa salchicha patata tomate cebolla
`.trim().split(/\s+/).filter((w, i, a) => a.indexOf(w) === i);

export const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
