# Caras de reacción

Los jugadores se mandan caras tocando el número de otro jugador en la barra de arriba de la partida. Cada cara es **un PNG en esta carpeta**. El juego las coge de aquí para el menú, la burbuja pequeña y la cara grande, sin tocar código. Mientras falte un archivo se ve su emoji de reserva.

| Archivo | Reacción | Emoji de reserva | Expresión |
|---|---|---|---|
| `laugh.png` | Risa | 😂 | riéndose a carcajadas, con lágrimas de risa |
| `angry.png` | Enfado | 😠 | ceño fruncido, mofletes rojos, quizá humo saliendo |
| `cry.png` | Llanto | 😭 | llorando a chorros, boca abierta |
| `clap.png` | Aplauso | 👏 | dos manos aplaudiendo con líneas de movimiento |

## Estilo (igual que los iconos de las fichas en `assets/tiles/`)

- **2D cartoon plano**, estilo *Sticker Papercraft*: contorno marrón oscuro `#4a2d18` y borde troquelado blanco alrededor, como una pegatina.
- Las tres caras deben ser **la misma cara redonda** (mismo tamaño, color base amarillo cálido `#ffcf57`), cambiando solo la expresión. El aplauso, mismo grosor de línea y paleta.
- **PNG 256×256, fondo transparente**, el dibujo centrado y ocupando ~90 % del cuadro, sin texto.
- Debe leerse bien de **26 px** (menú) a **130 px** (cara grande en el centro de la pantalla).

## Después de añadirlos

1. Ejecuta `python3 tools/optimize_images.py`: los deja a 256 colores y pesan unas 8 veces menos.
2. Para añadir o cambiar una reacción (otro id, otro orden), edita la lista `REACTIONS` de `js/reactionIcons.js`.
