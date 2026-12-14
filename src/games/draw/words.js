// Palabras para Dibuja y adivina (fáciles de dibujar). Las repetidas se quitan solas.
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
cumpleaños fiesta payaso circo mago varita sombra arcoíris volcán isla desierto cactus molino
pozo tienda dinero moneda hucha diamante anillo collar pendiente perfume pintalabios mando consola
videojuego joystick wifi batería enchufe cable imán martillo destornillador clavo tornillo sierra pala
cubo escoba aspiradora lavadora nevera microondas tostadora sartén barbacoa salchicha patata tomate cebolla

zorro lobo ciervo ardilla erizo mapache castor koala canguro panda camello cebra rinoceronte hipopótamo
gorila foca morsa delfín medusa estrella-de-mar caballito langosta gamba calamar loro flamenco pavo
cisne águila buitre gaviota paloma cuervo colibrí avestruz pavo-real gusano mosca mosquito escarabajo
mariquita libélula grillo saltamontes escorpión lagarto camaleón iguana cobra hámster ratón-de-campo
cachorro gatito pollito huevo-frito oruga capullo nido telaraña colmena hueso pluma cuerno colmillo

cerezas limón naranja melón pera kiwi coco aguacate mango melocotón pimiento lechuga brócoli maíz guisante
champiñón ajo berenjena pepino calabacín palomitas galleta donut croissant magdalena caramelo piruleta
chocolate chicle gominola tortilla paella bocadillo sándwich perrito-caliente kebab sushi espaguetis
nuggets patatas-fritas ketchup mostaza mayonesa sopa ensalada filete pollo jamón chorizo gamba-rebozada
yogur leche zumo batido refresco agua té tetera taza termo pajita cereales mermelada miel churros

mano pie ojo nariz boca oreja diente lengua pelo bigote barba ceja uña rodilla codo cerebro corazón
esqueleto calavera músculo sonrisa lágrima beso estornudo bostezo ronquido

gorra bufanda guantes chaqueta abrigo pantalón falda vestido calcetín bota sandalia chancla pijama
corbata pajarita cinturón bolso cartera mascarilla casco bañador bikini zapatilla tacón botón cremallera

martillo-neumático excavadora grúa tractor camión moto patinete monopatín patines furgoneta taxi
caravana tranvía metro velero canoa kayak lancha yate hidroavión paracaídas parapente dron ovni nave
gasolinera aparcamiento carretera autopista rotonda túnel peaje volante rueda neumático matrícula

hospital farmacia supermercado panadería restaurante cine teatro museo biblioteca iglesia estadio
aeropuerto estación puerto granja zoo parque cementerio cárcel banco oficina fábrica rascacielos
iglú tienda-de-campaña cabaña palacio pirámide torre noria montaña-rusa carrusel feria

selva bosque cascada lago cueva acantilado glaciar oasis duna pantano arrecife horizonte amanecer
atardecer tormenta rayo tornado huracán terremoto ola marea arena concha piedra roca cristal

sirena-de-barco pistola-de-agua tirachinas boomerang yoyó peonza cometa-de-papel pelota balón raqueta
bate guante-de-béisbol palo-de-golf canasta red diana dardo bolos ajedrez dados cartas puzzle
dominó canica muñeca peluche osito marioneta trampolín cuerda comba hamaca tienda-india

saxofón violín arpa flauta acordeón batería-musical xilófono triángulo maracas altavoz disco vinilo
nota-musical karaoke concierto bailarina

ninja samurái caballero princesa príncipe hada duende gnomo elfo troll ogro gigante zombi momia
hombre-lobo esqueleto-pirata superhéroe villano detective espía cowboy indio vikingo romano gladiador
caballero-medieval mago-malvado bruja-buena genio lámpara-mágica alfombra-voladora escoba-de-bruja

médico enfermera dentista cocinero camarero bombero policía-local cartero fontanero electricista
pintor jardinero granjero pescador científico futbolista árbitro entrenador cantante bailarín
youtuber streamer fotógrafo peluquero mecánico conductor piloto capitán marinero socorrista

ordenador-portátil tablet móvil impresora router usb disco-duro tarjeta código contraseña emoji
selfie hashtag correo mensaje notificación like bluetooth satélite antena radar láser hologramas

reloj-de-arena despertador calendario agenda sobre sello pegamento celo grapadora clip chincheta
cartulina pincel acuarela caballete lienzo escultura estatua fuente banco-de-parque farola papelera
contenedor reciclaje bolsa caja maleta paquete cohete-espacial telescopio microscopio lupa probeta
imán-de-nevera termómetro tirita jeringa venda muleta silla-de-ruedas

vela-de-cumpleaños confeti serpentina piñata gorro-de-fiesta árbol-de-navidad papá-noel reno trineo
muñeco-de-nieve bola-de-nieve copo estrella-fugaz huevo-de-pascua conejo-de-pascua máscara disfraz
fuegos-artificiales petardo farolillo tarta-nupcial anillo-de-boda novia novio

almohada manta sábana colchón armario cajón estantería percha mecedora cuna chimenea radiador
ventilador aire-acondicionado persiana cortina jarrón maceta regadera manguera cortacésped valla
puerta-giratoria timbre cerradura candado caja-fuerte alarma cámara-de-seguridad

`.trim().split(/\s+/).map((w) => w.replace(/-/g, ' ')).filter((w, i, a) => w && a.indexOf(w) === i);

export const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
