# El Caballero (Prototipo multipantalla, estilo Torneo Dorado)

Prototipo en HTML/CSS/JS puro para probar la mecánica central de **El Caballero**: varios móviles colocados en círculo sobre una mesa formando un tablero compartido donde el caballo salta de pantalla en pantalla con sonido espacial y sincronización de reloj.

## Probar en local

Abre un servidor estático en esta carpeta (necesario para ES Modules):

```bash
python3 -m http.server 8080
```

Y abre `http://localhost:8080` en tu navegador:
1. Pulsa **Crear nueva sala**.
2. Pulsa **+ Pestaña de prueba** para abrir un segundo jugador en otra pestaña (o escanea el QR con tu móvil cuando lo subas a Vercel).
3. Pulsa **Empezar en la mesa** y observa el caballo saltar entre pantallas.

## Simulador de mesa (4 iPhones en horizontal)

```bash
python3 tools/sim_server.py
```

Abre `http://localhost:8080/sim.html`: 4 iPhones apaisados (852x393) juegan una partida real entre ellos. El móvil 1 crea la sala, el resto entra solo y la partida empieza sola. Cada vez que guardas `index.html`, `styles.css` o `js/*.js` la mesa se recarga con una sala nueva. Arriba puedes cambiar el número de móviles (2-6), la velocidad (x1/x3) y qué móvil suena.

## Velocidad de juego

En **Ajustes** de la partida hay **Velocidad de juego x1 / x3**. La elige el anfitrión (si la toca otro jugador se le pide al anfitrión) y se aplica a todos los móviles: tiempos de turno, animaciones y saltos del caballo.

## Subir a Vercel

Es una web 100% estática sin paso de build:
- Con Vercel CLI: `vercel` dentro de esta carpeta.
- O sube la carpeta a un repositorio de GitHub e impórtalo en Vercel (Framework Preset: **Other**).

## Arquitectura

- `index.html` y `styles.css`: interfaz mobile-first (Inicio, Lobby y Tablero).
- `js/network.js`: capa de red aislada (actualmente MQTT sobre WSS sin API keys; se puede cambiar fácilmente a Supabase Realtime Broadcast o Ably en el futuro).
- `js/audio.js`: síntesis de cascos de caballo con Web Audio API + vibración.
- `js/wakeLock.js`: mantiene las pantallas encendidas en la mesa.
- `js/app.js`: estado de sala, sincronización de reloj con el anfitrión y bucle del tablero circular.
