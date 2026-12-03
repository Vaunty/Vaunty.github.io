// Opt-in mascot sip sound effects (muted until the user enables the sound toggle).

const DRINK_SOUND_KEYS = ['roblox_nom', 'minecraft_drink', 'roblox_drink', 'fortnite_shield'];

export class SipSound {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.loads = new Map();
    this.on = false;
    this.activeSources = [];
    this.playGeneration = 0;
    this._bag = [];
    this.lastChoice = null;
  }

  unlock() {
    if (!this.on) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  _track(node, gain) {
    this.activeSources.push(node);
    node.onended = () => {
      const idx = this.activeSources.indexOf(node);
      if (idx >= 0) this.activeSources.splice(idx, 1);
      node.disconnect();
      gain.disconnect();
    };
  }

  _loadClip(key) {
    if (!this.on || !this.ctx) return Promise.resolve(null);
    if (this.buffers[key]) return Promise.resolve(this.buffers[key]);
    if (this.loads.has(key)) return this.loads.get(key).promise;
    const controller = new AbortController(), context = this.ctx;
    const load = { controller, promise: null };
    this.loads.set(key, load);
    load.promise = (async () => {
      try {
        const response = await fetch(`assets/audio/${key}.mp3`, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const bytes = await response.arrayBuffer();
        if (!this.on || controller.signal.aborted) return null;
        const buffer = await context.decodeAudioData(bytes);
        if (!this.on || controller.signal.aborted) return null;
        this.buffers[key] = buffer;
        return buffer;
      } catch (error) {
        if (!controller.signal.aborted) console.warn('Failed to load sound clip', key, error);
        return null;
      } finally {
        if (this.loads.get(key) === load) this.loads.delete(key);
      }
    })();
    return load.promise;
  }

  toggle() {
    this.on = !this.on;
    if (this.on) this.unlock();
    else {
      this.stopActive();
      for (const { controller } of this.loads.values()) controller.abort();
      this.loads.clear();
    }
    return this.on;
  }

  stopActive() {
    this.playGeneration++;
    for (const src of this.activeSources) {
      try { src.stop(); } catch {}
    }
    this.activeSources.length = 0;
  }

  pickNextChoice() {
    if (this._bag.length === 0) {
      this._bag = [...DRINK_SOUND_KEYS];
      for (let i = this._bag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this._bag[i], this._bag[j]] = [this._bag[j], this._bag[i]];
      }
      if (this.lastChoice && this._bag[this._bag.length - 1] === this.lastChoice) {
        [this._bag[0], this._bag[this._bag.length - 1]] = [this._bag[this._bag.length - 1], this._bag[0]];
      }
    }
    return this._bag.pop();
  }

  playDrinkClip(forceKind = null) {
    if (!this.on) return null;
    this.unlock();
    if (!this.ctx) return null;
    this.stopActive();
    const generation = this.playGeneration;
    const requestedAt = performance.now();
    const choice = DRINK_SOUND_KEYS.includes(forceKind) ? forceKind : this.pickNextChoice();
    this.lastChoice = choice;
    const buf = this.buffers[choice];
    if (!buf) {
      this._loadClip(choice).then(buffer => {
        const elapsed = (performance.now() - requestedAt) / 1000;
        if (buffer && this.on && generation === this.playGeneration && elapsed < buffer.duration) {
          this._startBuffer(buffer, choice, elapsed);
        }
      });
      return choice;
    }
    this._startBuffer(buf, choice);
    return choice;
  }

  _startBuffer(buf, choice, offset = 0) {
    offset = Math.max(0, offset);
    const playDur = buf.duration - offset;
    if (playDur <= 0) return;
    this.stopActive();
    const c = this.ctx, t0 = c.currentTime + 0.01;
    const src = c.createBufferSource();
    src.buffer = buf;

    const g = c.createGain();
    const peak = choice === 'roblox_nom' ? 0.65 : 0.60;
    const attack = Math.min(0.02, playDur / 3);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.setValueAtTime(peak, t0 + Math.max(attack, playDur - 0.05));
    g.gain.linearRampToValueAtTime(0.0008, t0 + playDur);

    src.connect(g).connect(c.destination);
    src.start(t0, offset);
    src.stop(t0 + playDur + 0.04);
    this._track(src, g);
  }

  pop(amp = 0.8) {
    if (!this.on || !this.ctx) return;
    const c = this.ctx, t0 = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(140, t0);
    o.frequency.exponentialRampToValueAtTime(310, t0 + 0.055);
    o.frequency.exponentialRampToValueAtTime(180, t0 + 0.11);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.16 * amp, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12);
    o.connect(g).connect(c.destination);
    o.start(t0);
    o.stop(t0 + 0.13);
    this._track(o, g);
  }

  sipStart(_plan, chosenClip = null) {
    if (!this.on) return;
    const clip = chosenClip || this.pickNextChoice();
    this.playDrinkClip(clip);
    return clip;
  }

  event(e, plan) {
    if (this.on && e.name === 'pop') this.pop(plan.kind === 'empty' ? 0.45 : 0.70);
  }
}
