// Capa de red desacoplada para El Caballero (V0)
// Usa MQTT sobre WebSockets seguros (WSS) con brokers públicos gratuitos.
// Cambiar a Supabase Realtime, Ably o PartyKit en el futuro solo requiere modificar este archivo.

// El anfitrion esta en los dos a la vez y cada jugador en el que le funcione: asi, si a un movil le
// falla uno, sigue encontrando su sala. HiveMQ primero: medido desde Espana responde antes.
const BROKERS = [
  { name: 'HiveMQ', url: 'wss://broker.hivemq.com:8884/mqtt' },
  { name: 'EMQX', url: 'wss://broker.emqx.io:8084/mqtt' },
];

// v1: codigos de 5 caracteres y clave secreta en los mensajes al anfitrion (no se mezcla con v0)
const TOPIC_PREFIX = 'el-caballero-game/v1/rooms';

// ?net=local: red entre pestanas del mismo navegador (BroadcastChannel), sin brokers.
// Sirve para el simulador y las pruebas sin conexion a internet.
const LOCAL_MODE = typeof location !== 'undefined' && new URLSearchParams(location.search).get('net') === 'local';

// La libreria MQTT (~95 KB comprimida) se carga al hacer falta (crear o entrar en sala),
// o en un momento libre tras abrir la app: no compite con el primer pintado.
const MQTT_SRC = 'vendor/mqtt-5.10.1.min.js';
let mqttLoading = null;
export function loadMqtt() {
  if (LOCAL_MODE || typeof document === 'undefined') return Promise.resolve();
  if (typeof window.mqtt !== 'undefined') return Promise.resolve();
  if (!mqttLoading) {
    mqttLoading = new Promise((resolve, reject) => {
      const el = document.createElement('script');
      el.src = MQTT_SRC;
      el.async = true;
      el.onload = () => resolve();
      el.onerror = () => {
        el.remove();
        mqttLoading = null;
        reject(new Error('mqtt'));
      };
      document.head.appendChild(el);
    });
  }
  return mqttLoading;
}

export class RoomNetwork {
  constructor() {
    this.links = new Map(); // indice del broker -> conexion (el anfitrion, todas; un jugador, una)
    this.roomCode = null;
    this.clientId = null;
    this.isHost = false;
    this.onMessage = null;
    this.onStatus = null;
    this._closing = false;
    // Clave de este movil: va en los mensajes al anfitrion, que la recuerda y descarta
    // los que lleguen con el mismo "from" y otra clave (suplantar a otro jugador)
    this.secret = null;
  }

  _topics(roomCode, clientId) {
    const base = `${TOPIC_PREFIX}/${roomCode}`;
    return {
      host: `${base}/to-host`,
      broadcast: `${base}/broadcast`,
      direct: `${base}/p/${clientId}`,
      directFor: (id) => `${base}/p/${id}`,
    };
  }

  connect({ roomCode, clientId, isHost, onMessage, onStatus, secret }) {
    this.disconnect({ silent: true });
    this.secret = secret || null;

    if (LOCAL_MODE) {
      this._connectLocal({ roomCode, clientId, isHost, onMessage, onStatus });
      return;
    }

    this.roomCode = roomCode.toUpperCase();
    this.clientId = clientId;
    this.isHost = isHost;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this._closing = false;

    if (typeof window.mqtt !== 'undefined') {
      this._open();
      return;
    }
    const attempt = (this._attempt = (this._attempt || 0) + 1);
    onStatus?.('connecting', 'Cargando la red...');
    loadMqtt().then(
      () => {
        if (!this._closing && this._attempt === attempt) this._open();
      },
      () => {
        if (!this._closing && this._attempt === attempt) onStatus?.('error', 'No se pudo cargar la librería de red (revisa tu conexión)');
      }
    );
  }

  _open() {
    this._tries = 0; // intentos seguidos sin conectar (solo un jugador, que cambia de broker)
    if (this.isHost) BROKERS.forEach((_, i) => this._connectToBroker(i));
    else this._connectToBroker(0);
  }

  get connected() {
    return [...this.links.values()].some((c) => c.connected);
  }

  _drop(index, { force = true } = {}) {
    const client = this.links.get(index);
    this.links.delete(index);
    try {
      client?.end(force);
    } catch (_) {
      // Ignorar
    }
  }

  // Jugador sin respuesta del anfitrion: prueba con el otro broker
  switchBroker() {
    if (LOCAL_MODE || this._closing || this.isHost || !this.links.size) return;
    const [index] = this.links.keys();
    this._drop(index, { force: false }); // con despedida: que no salte la ultima voluntad
    this._connectToBroker((index + 1) % BROKERS.length);
  }

  _connectToBroker(index) {
    if (this._closing || this.links.has(index)) return;
    const broker = BROKERS[index];
    const topics = this._topics(this.roomCode, this.clientId);

    if (!this.connected) this.onStatus?.('connecting', `Conectando (${broker.name})...`);

    // Última voluntad (LWT): si un móvil se cae de golpe (recarga, sin cobertura), avisa automáticamente.
    // Se envía a los dos canales: quien sea anfitrión en ese momento la recibe por to-host y el resto por broadcast.
    const willTopic = topics.broadcast;
    const willPayload = JSON.stringify({ type: 'DROPPED', from: this.clientId });

    const mqttClientId = `ec_${this.roomCode}_${this.clientId}_${Math.random().toString(36).slice(2, 6)}`;

    let connectedOnce = false;
    let fallbackTimer = null;

    const client = window.mqtt.connect(broker.url, {
      clientId: mqttClientId,
      clean: true,
      connectTimeout: 12000,
      reconnectPeriod: 2000,
      keepalive: 25,
      will: {
        topic: willTopic,
        payload: willPayload,
        qos: 0,
        retain: false,
      },
    });

    this.links.set(index, client);
    const alive = () => !this._closing && this.links.get(index) === client;
    // El jugador que no conecta pasa al siguiente; el anfitrion insiste en los dos
    const canFallBack = () => !this.isHost && !connectedOnce;
    const tryNext = () => {
      if (!alive() || !canFallBack()) return;
      this._tries += 1;
      this._drop(index);
      this._connectToBroker((index + 1) % BROKERS.length);
    };

    // Cada vuelta espera un poco mas, por si la red es lenta y no es cosa del broker
    fallbackTimer = setTimeout(tryNext, Math.min(12000, 6000 + 2000 * this._tries));

    client.on('connect', () => {
      if (!alive()) return;
      connectedOnce = true;
      this._tries = 0;
      if (fallbackTimer) clearTimeout(fallbackTimer);

      const subs = [topics.broadcast, topics.direct];
      if (this.isHost) subs.push(topics.host);

      client.subscribe(subs, { qos: 0 }, (err) => {
        if (err) {
          this.onStatus?.('error', 'Error al suscribirse a la sala');
          return;
        }
        this.onStatus?.('connected', `Conectado · ${broker.name}`);
      });
    });

    client.on('reconnect', () => {
      if (!alive()) return;
      if (!this.connected) this.onStatus?.('connecting', 'Reconectando...');
    });

    client.on('error', () => {
      if (!alive()) return;
      if (canFallBack()) {
        // Falla al momento: al otro ya, y si tambien fallo, con pausa para no insistir sin parar
        clearTimeout(fallbackTimer);
        fallbackTimer = setTimeout(tryNext, this._tries < BROKERS.length - 1 ? 0 : 2500);
      } else if (!this.connected) {
        this.onStatus?.('error', 'Error de conexión');
      }
    });

    client.on('message', (_topic, payloadBuffer) => {
      if (!alive()) return;
      try {
        const msg = JSON.parse(payloadBuffer.toString());
        this.onMessage?.(msg);
      } catch (_) {
        // Ignorar mensajes malformados
      }
    });
  }

  _connectLocal({ roomCode, clientId, isHost, onMessage, onStatus }) {
    this.roomCode = roomCode.toUpperCase();
    this.clientId = clientId;
    this.isHost = isHost;
    this.onMessage = onMessage;
    this.onStatus = onStatus;
    this._closing = false;
    const topics = this._topics(this.roomCode, clientId);
    const channel = new BroadcastChannel(`${TOPIC_PREFIX}/${this.roomCode}`);
    channel.onmessage = (e) => {
      if (this._closing || this.links.get(0) !== fake) return;
      const { topic, payload } = e.data || {};
      const subs = [topics.broadcast, topics.direct];
      if (this.isHost) subs.push(topics.host);
      if (!subs.includes(topic)) return;
      try {
        this.onMessage?.(JSON.parse(payload));
      } catch (_) {
        // Ignorar
      }
    };
    const fake = {
      connected: true,
      publish: (topic, payload) => {
        channel.postMessage({ topic, payload });
        // BroadcastChannel no se entrega a si mismo: igual que MQTT, el emisor tambien recibe lo suyo
        if (channel.onmessage) setTimeout(() => channel.onmessage({ data: { topic, payload } }), 0);
      },
      end: () => {
        fake.connected = false;
        channel.close();
      },
    };
    this.links.set(0, fake);
    // Como la ultima voluntad de MQTT: al cerrar o recargar la pestana se avisa a la mesa
    const onHide = () => {
      if (this.links.get(0) === fake && !this._closing) fake.publish(topics.broadcast, JSON.stringify({ type: 'DROPPED', from: clientId }));
    };
    window.addEventListener('pagehide', onHide, { once: true });
    setTimeout(() => this.onStatus?.('connected', 'Conectado · local'), 0);
  }

  // El anfitrion cambia (migracion): se vuelve a suscribir al canal del anfitrion sin reconectar
  setHostRole(isHost) {
    if (this.isHost === isHost) return;
    this.isHost = isHost;
    if (LOCAL_MODE || !this.links.size || !this.roomCode) return;
    const topics = this._topics(this.roomCode, this.clientId);
    if (isHost) {
      this.links.forEach((c) => c.subscribe(topics.host, { qos: 0 }));
      BROKERS.forEach((_, i) => this._connectToBroker(i));
      return;
    }
    // Se queda con una conexion que funcione y suelta las demas (con despedida, sin ultima voluntad)
    const all = [...this.links.keys()];
    const keep = all.find((i) => this.links.get(i).connected) ?? all[0];
    all.filter((i) => i !== keep).forEach((i) => this._drop(i, { force: false }));
    this.links.get(keep).unsubscribe(topics.host);
  }

  _publish(topic, payload) {
    const text = JSON.stringify({ ...payload, from: this.clientId });
    let sent = false;
    this.links.forEach((c) => {
      if (!c.connected) return;
      try {
        c.publish(topic, text, { qos: 0 });
        sent = true;
      } catch (_) {
        // Ignorar
      }
    });
    return sent;
  }

  sendToHost(payload) {
    if (!this.roomCode) return false;
    const topics = this._topics(this.roomCode, this.clientId);
    return this._publish(topics.host, this.secret ? { ...payload, s: this.secret } : payload);
  }

  broadcast(payload) {
    if (!this.roomCode) return false;
    const topics = this._topics(this.roomCode, this.clientId);
    return this._publish(topics.broadcast, payload);
  }

  sendToClient(targetId, payload) {
    if (!this.roomCode) return false;
    const topics = this._topics(this.roomCode, this.clientId);
    return this._publish(topics.directFor(targetId), payload);
  }

  // silent: sin despedida (recargar, cambiar de sala). La despedida (LEAVE / HOST_CLOSED) es solo
  // para salir a proposito; al recargar avisa la ultima voluntad (DROPPED) y se mantiene el sitio.
  disconnect({ silent = false } = {}) {
    this._closing = true;
    if (!silent && this.links.size && this.roomCode) {
      const topics = this._topics(this.roomCode, this.clientId);
      if (this.isHost) this._publish(topics.broadcast, { type: 'HOST_CLOSED' });
      else this._publish(topics.host, { type: 'LEAVE', ...(this.secret ? { s: this.secret } : {}) });
    }
    [...this.links.keys()].forEach((i) => this._drop(i));
    this.roomCode = null;
  }
}
