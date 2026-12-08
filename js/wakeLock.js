// Mantiene la pantalla encendida en móviles mientras están sobre la mesa

class WakeLockController {
  constructor() {
    this.sentinel = null;
    this.wanted = false;
    this.listeners = new Set();

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.wanted) {
        this._acquire();
      }
    });
  }

  isSupported() {
    return typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  }

  isActive() {
    return Boolean(this.sentinel && !this.sentinel.released);
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _notify() {
    const active = this.isActive();
    for (const fn of this.listeners) {
      fn(active, this.isSupported());
    }
  }

  async enable() {
    this.wanted = true;
    await this._acquire();
  }

  async _acquire() {
    if (!this.isSupported()) {
      this._notify();
      return false;
    }
    if (this.isActive()) {
      this._notify();
      return true;
    }
    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener('release', () => {
        this._notify();
      });
      this._notify();
      return true;
    } catch (_) {
      this._notify();
      return false;
    }
  }

  async disable() {
    this.wanted = false;
    if (this.sentinel) {
      try {
        await this.sentinel.release();
      } catch (_) {
        // Ignorar
      }
      this.sentinel = null;
    }
    this._notify();
  }
}

export const wakeLock = new WakeLockController();
