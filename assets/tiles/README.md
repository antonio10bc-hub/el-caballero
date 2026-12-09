# Iconos de las fichas

Esta carpeta tiene **un icono por tipo de ficha**. El juego los usa en todas partes (tablero, bolsa, ficha sacada, selector de jugador, fichas volando, ayuda de la bolsa, tutorial y pantalla final) a través de `js/tileIcons.js`. Para cambiar el aspecto basta con **sustituir estos archivos**; no hay que tocar código.

## Archivos (el nombre no se puede cambiar)

| Archivo | Ficha | Qué hace en el juego | Color de referencia |
|---|---|---|---|
| `normal.svg` | Casilla | Si el caballo cae, su dueño pierde 1 vida | tierra/naranja suave |
| `bomb.png` | Bomba | Pierde 2 vidas | oscuro con mecha naranja |
| `reverse.png` | Cambio de sentido | El caballo da la vuelta (solo 1 por partida) | azul |
| `shield.png` | Escudo | Para un golpe y se rompe | azul claro y borde dorado |
| `heal.png` | Curación | Gana 1 vida | verde |
| `ice.png` | Hielo | El caballo resbala 1 casilla más | celeste |
| `spring.png` | Muelle | Salta a la primera casilla del jugador siguiente | dorado/marrón |

## Requisitos

- **Formato:** `normal.svg` para la casilla base y **PNG 256×256 con fondo transparente** para las fichas especiales (estilo *Sticker Papercraft*: 2D cartoon plano con contorno marrón oscuro `#4a2d18` y borde troquelado blanco).
- **Estilo:** todos iguales entre sí, **2D plano**, sin 3D, sin degradados complejos ni sombras realistas. Mismo grosor de contorno en todos (contorno oscuro de unos 2/24 del tamaño) y esquinas redondeadas, a juego con el estilo papel/cartulina del juego (fondo crema `#fffdf7`, marrones `#4a2d18`).
- **Fondo transparente.** No dibujes la casilla de fondo: el juego ya pone la ficha debajo.
- **Sin texto** dentro del icono.
- **Legible de 16 px a 120 px**: formas simples y reconocibles, el dibujo ocupando ~80% del cuadrado con algo de margen.
- Cada icono debe distinguirse de los demás por **forma y color** a la vez.
- Si prefieres PNG, cambia la extensión en `js/tileIconUrl()` (una línea) y usa 256×256 con fondo transparente.
- **Después de cambiar los PNG**, ejecuta `python3 tools/optimize_images.py`: los deja a 256 colores (unas 8 veces menos peso, carga más rápido con datos móviles) sin que se note.

## Probar

Abre `sim.html?net=local` (ver README principal): la ayuda de la bolsa (botón **i**) y el tutorial (**Cómo se juega**, página 3) muestran todos los iconos a la vez.
