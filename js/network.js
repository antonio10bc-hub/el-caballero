// Capa de red desacoplada para El Caballero (V0)
// Usa MQTT sobre WebSockets seguros (WSS) con brokers públicos gratuitos.
// Cambiar a Supabase Realtime, Ably o PartyKit en el futuro solo requiere modificar este archivo.

const BROKERS = [
  { name: 'EMQX', url: 'wss://broker.emqx.io:8084/mqtt' },
  { name: 'HiveMQ', url: 'wss://broker.hivemq.com:8884/mqtt' },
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
    this.client = null;
    this.roomCode = null;
    this.clientId = null;
    this.isHost = false;
    this.onMessage = null;
    this.onStatus = null;
    this.brokerIndex = 0;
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
    this.brokerIndex = 0;
    this._closing = false;

    if (typeof window.mqtt !== 'undefined') {
      this._connectToBroker(0);
      return;
    }
    const attempt = (this._attempt = (this._attempt || 0) + 1);
    onStatus?.('connecting', 'Cargando la red...');
    loadMqtt().then(
      () => {
        if (!this._closing && this._attempt === attempt) this._connectToBroker(0);
      },
      () => {
        if (!this._closing && this._attempt === attempt) onStatus?.('error', 'No se pudo cargar la librería de red (revisa tu conexión)');
      }
    );
  }

  _connectToBroker(index) {
    if (this._closing) return;
    const broker = BROKERS[index];
    const topics = this._topics(this.roomCode, this.clientId);

    this.onStatus?.('connecting', `Conectando (${broker.name})...`);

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
      connectTimeout: 5500,
      reconnectPeriod: 2000,
      keepalive: 25,
      will: {
        topic: willTopic,
        payload: willPayload,
        qos: 0,
        retain: false,
      },
    });

    this.client = client;

    // Si el broker primario no conecta en 6s, probar el secundario automáticamente
    if (index < BROKERS.length - 1) {
      fallbackTimer = setTimeout(() => {
        if (!connectedOnce && !this._closing && this.client === client) {
          try {
            client.end(true);
          } catch (_) {
            // Ignorar
          }
          this.brokerIndex = index + 1;
          this._connectToBroker(this.brokerIndex);
        }
      }, 6000);
    }

    client.on('connect', () => {
      if (this._closing || this.client !== client) return;
      connectedOnce = true;
      if (fallbackTimer) clearTimeout(fallbackTimer);

      const subs = [topics.broadcast, topics.direct];
      if (this.isHost) subs.push(topics.host);
      this._subscribedHost = this.isHost;

      client.subscribe(subs, { qos: 0 }, (err) => {
        if (err) {
          this.onStatus?.('error', 'Error al suscribirse a la sala');
          return;
        }
        this.onStatus?.('connected', `Conectado · ${broker.name}`);
      });
    });

    client.on('reconnect', () => {
      if (this._closing || this.client !== client) return;
      this.onStatus?.('connecting', 'Reconectando...');
    });

    client.on('error', () => {
      if (this._closing || this.client !== client) return;
      if (!connectedOnce && index < BROKERS.length - 1) {
        if (fallbackTimer) clearTimeout(fallbackTimer);
        try {
          client.end(true);
        } catch (_) {
          // Ignorar
        }
        this.brokerIndex = index + 1;
        this._connectToBroker(this.brokerIndex);
      } else {
        this.onStatus?.('error', 'Error de conexión');
      }
    });

    client.on('message', (_topic, payloadBuffer) => {
      if (this._closing || this.client !== client) return;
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
      if (this._closing || this.client !== fake) return;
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
    this.client = fake;
    // Como la ultima voluntad de MQTT: al cerrar o recargar la pestana se avisa a la mesa
    const onHide = () => {
      if (this.client === fake && !this._closing) fake.publish(topics.broadcast, JSON.stringify({ type: 'DROPPED', from: clientId }));
    };
    window.addEventListener('pagehide', onHide, { once: true });
    setTimeout(() => this.onStatus?.('connected', 'Conectado · local'), 0);
  }

  // El anfitrion cambia (migracion): se vuelve a suscribir al canal del anfitrion sin reconectar
  setHostRole(isHost) {
    if (this.isHost === isHost) return;
    this.isHost = isHost;
    if (LOCAL_MODE || !this.client || !this.roomCode) return;
    const topics = this._topics(this.roomCode, this.clientId);
    try {
      if (isHost) this.client.subscribe(topics.host, { qos: 0 });
      else this.client.unsubscribe(topics.host);
    } catch (_) {
      // Ignorar
    }
  }

  _publish(topic, payload) {
    if (!this.client || !this.client.connected) return false;
    try {
      this.client.publish(topic, JSON.stringify({ ...payload, from: this.clientId }), { qos: 0 });
      return true;
    } catch (_) {
      return false;
    }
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
    if (this.client) {
      try {
        if (!silent && this.client.connected && this.roomCode) {
          const topics = this._topics(this.roomCode, this.clientId);
          const byeTopic = this.isHost ? topics.broadcast : topics.host;
          const byeMsg = this.isHost
            ? { type: 'HOST_CLOSED', from: this.clientId }
            : { type: 'LEAVE', from: this.clientId, ...(this.secret ? { s: this.secret } : {}) };
          this.client.publish(byeTopic, JSON.stringify(byeMsg));
        }
        this.client.end(true);
      } catch (_) {
        // Ignorar
      }
      this.client = null;
    }
    this.roomCode = null;
  }
}
