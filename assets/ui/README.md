# Iconos de interfaz

Iconos sueltos del juego, cada uno **un PNG en esta carpeta**. Si el archivo existe, el juego lo usa en todos los sitios donde aparece; si falta, se ve el dibujo antiguo hecho en código. Se pueden cambiar de uno en uno y no hace falta tocar código.

| Archivo | Qué es | Dónde sale | Tamaño en pantalla |
|---|---|---|---|
| `heart.png` | Corazón de vida | Vidas de la barra de arriba, tablas, tutorial, ayuda de la bolsa y el corazón grande que se parte al perder vida | 13–24 px (y ~120 px al partirse) |
| `trophy.png` | Trofeo | Cinta "Ganador" de la pantalla final y tutorial | 22–55 px |
| `crown.png` | Corona del anfitrión | Junto al nombre del anfitrión en el lobby | 15 px |
| `pencil.png` | Lápiz de editar | Nombre propio y opciones de sala en el lobby | 11–13 px |
| `horse.png` | Caballo (silueta de juego, no la peana 3D) | Ayuda de la bolsa, tutorial y aviso de eliminado | 22–34 px |
| `gear.png` | Engranaje de ajustes | Botón de ajustes de la partida | 20 px |
| `rotate-phone.png` | Móvil girando | Aviso de "gira el móvil" en vertical | 48 px |
| `arrow-down.png` | Flecha hacia abajo | Orden de puestos entre jugadores en la lista de la mesa | 14×13 px |
| `arrow-btn.png` | Flecha de botón (arriba; se rota 180° para bajar) | Botones de subir y bajar puesto en el lobby | 14 px |

## Estilo (igual que `assets/tiles/` y `assets/reactions/`)

- **2D cartoon plano**, estilo *Sticker Papercraft*: contorno marrón oscuro `#4a2d18` y borde troquelado blanco.
- **PNG 256×256 con fondo transparente**, dibujo centrado y ocupando ~90 % del cuadro, sin texto.
- Se ven **muy pequeños** (11–24 px casi todos): formas simples y gruesas, pocos detalles.
- Colores de referencia: corazón rojo `#ef6b6b`; trofeo y corona dorados `#ffcf57`; lápiz y engranaje marrón `#b87a14` / `#4a2d18`; caballo terracota `#c2512f`.
- **Corazón:** simétrico y con la punta abajo en el centro, porque al perder vida se parte por una grieta vertical en el medio.
- **Corona** y **lápiz:** sin borde blanco grueso (a 11–15 px se comería el dibujo); basta el contorno.

## Icono de la app (en la raíz del proyecto, no en esta carpeta)

Ya son archivos: se sustituyen directamente, mismo nombre y medidas.

| Archivo | Medida | Uso |
|---|---|---|
| `icon-512.png` | 512×512 | Icono al instalar la app (Android) y aviso de instalar |
| `apple-touch-icon.png` | 180×180, **sin transparencia** (iPhone pone fondo negro) | Icono en la pantalla de inicio del iPhone |
| `favicon.png` | 64×64 | Pestaña del navegador |

Mismo estilo que el resto; el motivo principal debería ser el caballo del juego.

## Después de añadirlos

Ejecuta `python3 tools/optimize_images.py` para que pesen menos.
