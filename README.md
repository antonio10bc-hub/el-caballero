# El Caballero

Juego de mesa multipantalla en HTML/CSS/JS puro: varios móviles colocados en círculo sobre una mesa forman un tablero compartido por el que el caballo (o el animal que gane la votación) salta de pantalla en pantalla.

## Cómo se juega

1. Un jugador **crea la sala** y el resto entra con el código de 5 letras o números (máximo 10 móviles por sala).
2. En el lobby cada uno vota la peana y el anfitrión ordena la mesa: las flechas de la lista indican el orden real del círculo.
3. En tu turno **sacas una ficha** de la bolsa, eliges **para quién** es (también puede ser para ti) y quien la recibe la **coloca a la izquierda o a la derecha** de sus fichas.
4. **Tiras el dado** y el caballo avanza. Si cae en una de tus fichas:

| Ficha | Efecto |
| --- | --- |
| Casilla | Pierdes 1 vida |
| Bomba | Pierdes 2 vidas |
| Cambio de sentido | El caballo da la vuelta (también si solo pasa por encima); si cae justo ahí, pierdes 1 vida |
| Escudo | Si el caballo cae justo en él no pierdes vida; después se rompe y queda una casilla normal |
| Curación | Ganas 1 vida en vez de perderla (sin pasar del máximo); después se gasta y queda una casilla normal |
| Hielo | El caballo resbala y avanza una casilla más |
| Muelle | Si cae justo ahí, salta a la primera casilla del jugador siguiente |

Las especiales se quedan en la mesa (salvo escudo y curación, que se gastan) y cada tipo tiene un máximo. La ayuda de la bolsa muestra la probabilidad real de cada ficha en ese momento. Quien se queda sin vidas sale con sus fichas y gana el último que quede.

### Opciones de sala (las elige el anfitrión en el lobby)

- **Vidas:** de 2 a 5.
- **Dado:** 1-3 (caras 1-1-2-2-3-3) o clásico 1-6.
- **Especiales:** pocas, normal o muchas.

En **Ajustes** hay sonido, vibración y cómo se juega. La velocidad x1/x3 es una herramienta del simulador y solo la cambia el anfitrión. Hacen falta al menos 2 jugadores para empezar.

**Bots:** el anfitrión puede llenar sitios libres con **＋ Añadir bot** en la lista de la mesa (y quitarlos con la ✕). Juegan solos desde el móvil del anfitrión; como no tienen pantalla, sus fichas aparecen en el móvil de la persona anterior de la mesa cuando reciben una ficha o tienen encima el caballo.

### Conexión

- Si alguien se desconecta, su sitio y sus fichas se quedan en la mesa y **se salta su turno**; al volver sigue jugando. Si pasa 2 minutos fuera, queda eliminado.
- Si alguien pulsa **Salir** a mitad de partida, queda eliminado y sus fichas salen de la mesa.
- El anfitrión se conecta a los dos servidores MQTT a la vez y cada jugador al que le funcione.
- Al **recargar** la página se vuelve solo a la misma sala.
- Si el **anfitrión** se va, el siguiente jugador conectado toma el relevo y la partida continúa.
- Quien entra con la partida empezada **mira** y juega en la siguiente ronda.

## Probar en local

Abre un servidor estático en esta carpeta (necesario para ES Modules):

```bash
python3 -m http.server 8080
```

Y abre `http://localhost:8080`: pulsa **Crear nueva sala** y entra desde otra pestaña o móvil con el código.

### Simulador de mesa (varios iPhones en horizontal)

```bash
python3 tools/sim_server.py
```

Abre `http://localhost:8080/sim.html`: 4 iPhones apaisados (852x393) juegan una partida real entre ellos. El móvil 1 crea la sala, el resto entra solo y la partida empieza sola. Cada vez que guardas `index.html`, `styles.css` o `js/*.js` la mesa se recarga con una sala nueva. Arriba puedes cambiar el número de móviles (2-6), la velocidad (x1/x3) y qué móvil suena.

Añade `?net=local` (`sim.html?net=local`) para que los móviles hablen entre pestañas del mismo navegador, sin servidores MQTT ni conexión a internet.

### Tests

Las reglas puras del juego (carril, fichas, muelle, dado, turnos, bolsa y votos) tienen tests con el runner de Node (sin dependencias):

```bash
npm test
```

Tests de partida completa (varios móviles en un navegador con `?net=local`): necesitan Playwright.

```bash
npm i --no-save playwright && npx playwright install chromium
npm run test:e2e
```

## Subir a Vercel

Es una web estática. El build de Vercel (`tools/build.mjs`) escribe `version.json`, une los módulos en `js/app.js` y los estilos en `styles.css` y los minifica con esbuild (vía `npx`; si falla, se sirve tal cual). Para probar la versión minificada en local: `node tools/build.mjs --minify` sobre una copia de la carpeta.
- Con Vercel CLI: `vercel` dentro de esta carpeta.
- O sube la carpeta a un repositorio de GitHub e impórtalo en Vercel (Framework Preset: **Other**).

## Arquitectura

- `index.html` y `styles.css`: interfaz mobile-first en horizontal (Inicio, Lobby y Tablero).
- `js/app.js`: estado de la sala, flujo de turnos del anfitrión, presencia y relevo del anfitrión, sincronización de reloj y pantallas.
- `js/rules.js`: reglas puras sin DOM ni red (tipos de ficha, opciones de sala, carril, colocación de fichas, muelle, recorrido del dado, turnos, bolsa y votos). Es lo que cubren los tests.
- `js/bots.js`: qué decide un bot (reglas puras, con tests). `js/host/bots.js` los sienta y juega sus turnos; `js/ui/botBoard.js` elige en qué móvil se ven sus fichas.
- `js/effects.js`: efectos visuales sueltos (destellos, corazón roto, explosión, fichas volando).
- `js/network.js`: capa de red aislada (MQTT sobre WSS con brokers públicos, o `?net=local` entre pestañas). Se puede cambiar a Supabase Realtime o Ably tocando solo este archivo.
- `js/lowpoly3d.js`: peanas y objetos voxel low poly.
- `js/audio.js`: qué suena en cada momento, y vibración. `js/audio-player.js` es el motor (bucles de música, archivo de efectos, ajustes y toque por defecto de los botones) y es el mismo archivo que en Cubilete.
- `tools/audio/`: el estudio donde se componen la música (`music.mjs`) y los efectos (`sfx.mjs`, `ui-kit.mjs`). Tras cambiar algo, `node tools/audio/render.mjs` genera `assets/audio/` y `js/audio-data.js` (solo en macOS).
- `js/wakeLock.js`: mantiene las pantallas encendidas en la mesa.
- `js/peanaMotion.js`: movimiento de la peana en la partida (quieta, salto al avanzar y pisotón).
- `js/howto.js`: "Cómo se juega" (3 páginas) y la ayuda de la bolsa.
- `js/gameOverView.js`: pantalla final con podio y destacados.
- `js/session.js`: sesión guardada para volver a la sala al recargar.
- `vendor/` y `fonts/`: librería MQTT y fuentes servidas desde la propia web (sin CDNs). MQTT se descarga en un momento libre o al crear/entrar en sala.
- Rendimiento en móviles modestos: el 3D en reposo va a 30 fps y a 60 solo durante saltos y partículas (20 y 30 en móviles con poca memoria o pocos núcleos, o con `?lowend`, que además usan menos resolución y sin suavizado de bordes); el lienzo WebGL compartido mide lo justo para cada peana.
- `js/install.js` y `sw.js`: app instalable, abre sin conexión y avisa de instalar la primera vez.
- `js/ui/icons.js` y `js/ui/colors.js`: iconos SVG y colores de jugador.
- `tests/`: tests de `js/rules.js` (`npm test`) y tests de partida con el simulador en `tests/e2e/` (`npm run test:e2e`).
- `sim.html` y `tools/sim_server.py`: simulador de mesa.
