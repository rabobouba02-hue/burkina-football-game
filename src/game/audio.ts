export class StadiumAudio {
  private ctx: AudioContext | null = null;
  private crowdGain: GainNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private muted = false;
  private sfxVolume = 0.8;
  private musicVolume = 0.4;
  private commentaryVolume = 0.9;
  private unlocked = false;

  // Menu music loop
  private musicTimer: number | null = null;
  private musicPlaying = false;
  private musicStep = 0;

  // Crowd chant loop
  private lastChantTime = 0;

  // Real browser French SpeechSynthesis commentary + optional pre-recorded MP3 clip registry
  private frVoice: SpeechSynthesisVoice | null = null;
  private lastCommentaryAt = 0;
  private lastCategoryAt: Record<string, number> = {};
  private commentaryClips: Partial<Record<string, string[]>> = {};
  private activeAudioClip: HTMLAudioElement | null = null;

  constructor() {
    this.initFrenchVoice();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.addEventListener('voiceschanged', this.initFrenchVoice);
      } catch {
        // Ignore on older browsers
      }
    }
  }

  private initFrenchVoice = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return;
      this.frVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith('fr-bf')) ||
        voices.find((v) => v.lang.toLowerCase() === 'fr-fr') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('fr')) ||
        null;
    } catch {
      this.frVoice = null;
    }
  };

  public hasSpeechSupport(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.stopCommentary();
    }
    if (this.crowdGain && this.ctx) {
      this.crowdGain.gain.setTargetAtTime(
        muted ? 0 : 0.045 * this.sfxVolume,
        this.ctx.currentTime,
        0.15
      );
    }
  }

  public setVolumes(sfx: number, music: number, commentary: number) {
    this.sfxVolume = Math.max(0, Math.min(1, sfx));
    this.musicVolume = Math.max(0, Math.min(1, music));
    this.commentaryVolume = Math.max(0, Math.min(1, commentary));
    if (this.crowdGain && this.ctx && !this.muted) {
      this.crowdGain.gain.setTargetAtTime(0.045 * this.sfxVolume, this.ctx.currentTime, 0.15);
    }
    if (this.commentaryVolume <= 0.01) {
      this.stopCommentary();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public unlock() {
    this.initFrenchVoice();
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.unlocked = true;
      this.startCrowdBed();
      if (this.musicPlaying) {
        this.scheduleMenuMusic();
      }
    } catch {
      // Audio unavailable
    }
  }

  // ---- Menu African percussion / balafon-inspired groove ----

  public setMenuMusicActive(active: boolean) {
    this.musicPlaying = active;
    if (active) {
      if (this.ctx && this.musicTimer === null) {
        this.scheduleMenuMusic();
      }
    } else if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private scheduleMenuMusic() {
    if (this.musicTimer !== null) return;
    // Warm upbeat West African pentatonic balafon pattern (F major pentatonic)
    const notes = [349.23, 392.0, 440.0, 523.25, 440.0, 587.33, 523.25, 392.0];
    const bass = [174.61, 0, 174.61, 0, 130.81, 0, 146.83, 0];

    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicPlaying || this.muted || this.musicVolume <= 0.02) return;
      if (this.ctx.state !== 'running') return;
      const t = this.ctx.currentTime;
      const idx = this.musicStep % notes.length;
      this.musicStep++;

      // Wooden balafon chime
      const f = notes[idx];
      if (f > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.055 * this.musicVolume, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(t);
        osc.stop(t + 0.25);
      }

      // Soft djembe bass pulse
      const bf = bass[idx];
      if (bf > 0) {
        const bOsc = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        bOsc.type = 'sine';
        bOsc.frequency.setValueAtTime(bf, t);
        bOsc.frequency.exponentialRampToValueAtTime(bf * 0.65, t + 0.14);
        bg.gain.setValueAtTime(0.075 * this.musicVolume, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        bOsc.connect(bg);
        bg.connect(this.ctx.destination);
        bOsc.start(t);
        bOsc.stop(t + 0.19);
      }
    }, 280);
  }

  // ---- Optional Pre-Recorded French MP3 Commentary Loader + Web Speech Fallback ----

  /** Register a pre-recorded MP3/OGG URL for a commentary event category (e.g. 'goal', 'foul', 'save'). */
  public registerCommentaryClip(category: string, url: string) {
    if (!url || !url.trim()) return;
    if (!this.commentaryClips[category]) {
      this.commentaryClips[category] = [];
    }
    this.commentaryClips[category]!.push(url);
  }

  /**
   * Optionally loads a JSON manifest mapping event categories to French MP3 URLs:
   * `{ "goal": ["/audio/goal_1.mp3"], "shot": ["/audio/shot_1.mp3"] }`
   * Fails silently when no manifest exists so zero 404s occur in offline builds.
   */
  public async loadCommentaryManifest(manifestUrl: string): Promise<boolean> {
    if (!manifestUrl || !manifestUrl.trim()) return false;
    try {
      const res = await fetch(manifestUrl);
      if (!res.ok) return false;
      const data = (await res.json()) as Record<string, string[]>;
      for (const [cat, urls] of Object.entries(data)) {
        if (Array.isArray(urls)) {
          urls.forEach((u) => this.registerCommentaryClip(cat, u));
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  private tryPlayMp3Commentary(category: string, priority: 'low' | 'normal' | 'high'): boolean {
    const list = this.commentaryClips[category];
    if (!list || list.length === 0) return false;
    if (this.activeAudioClip && !this.activeAudioClip.paused) {
      if (priority !== 'high') return true;
      this.activeAudioClip.pause();
      this.activeAudioClip.currentTime = 0;
    }
    const url = list[Math.floor(Math.random() * list.length)];
    try {
      const el = new Audio(url);
      el.volume = Math.min(1, this.commentaryVolume);
      el.preload = 'auto';
      this.activeAudioClip = el;
      void el.play().catch(() => {
        // Autoplay or decoding failed; caller can ignore or fall back next trigger
      });
      return true;
    } catch {
      return false;
    }
  }

  public speakCommentary(
    text: string,
    category:
      | 'intro'
      | 'pass'
      | 'sprint'
      | 'chance'
      | 'shot'
      | 'save'
      | 'goal'
      | 'foul'
      | 'card'
      | 'half'
      | 'end'
      | 'restart',
    priority: 'low' | 'normal' | 'high' = 'normal'
  ) {
    if (this.muted || this.commentaryVolume <= 0.02) return;

    const now = performance.now();
    const minGlobalGap = priority === 'high' ? 400 : priority === 'normal' ? 3200 : 5200;
    const minCatGap = priority === 'high' ? 500 : 7500;

    if (priority !== 'high' && now - this.lastCommentaryAt < minGlobalGap) return;
    if (now - (this.lastCategoryAt[category] || 0) < minCatGap) return;

    // Prefer pre-recorded French MP3 clip when registered
    if (this.tryPlayMp3Commentary(category, priority)) {
      this.lastCommentaryAt = now;
      this.lastCategoryAt[category] = now;
      return;
    }

    if (!this.hasSpeechSupport()) return;
    try {
      const synth = window.speechSynthesis;
      if (priority === 'high') {
        synth.cancel();
      } else if (synth.speaking || synth.pending) {
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = this.frVoice?.lang || 'fr-FR';
      if (this.frVoice) utter.voice = this.frVoice;
      utter.volume = Math.min(1, this.commentaryVolume);
      utter.rate = category === 'goal' ? 1.12 : category === 'shot' || category === 'chance' ? 1.08 : 1.02;
      utter.pitch = category === 'goal' ? 1.16 : 1.0;

      synth.speak(utter);
      this.lastCommentaryAt = now;
      this.lastCategoryAt[category] = now;
    } catch {
      // SpeechSynthesis unavailable in restricted context
    }
  }

  public stopCommentary() {
    if (this.activeAudioClip) {
      try {
        this.activeAudioClip.pause();
        this.activeAudioClip.currentTime = 0;
      } catch {
        // Ignore
      }
      this.activeAudioClip = null;
    }
    if (!this.hasSpeechSupport()) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore
    }
  }

  // ---- Crowd Ambience & Supporters Chant ----

  private startCrowdBed() {
    if (!this.ctx) return;
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.02) * 0.4;
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620;
    filter.Q.value = 0.55;

    const gain = this.ctx.createGain();
    gain.gain.value = this.muted ? 0 : 0.04 * this.sfxVolume;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    source.start();

    this.crowdFilter = filter;
    this.crowdGain = gain;
  }

  public setCrowdExcitement(level: number) {
    if (!this.ctx || !this.crowdGain || !this.crowdFilter || this.muted) return;
    const clamped = Math.max(0, Math.min(1, level));
    const t = this.ctx.currentTime;
    this.crowdGain.gain.setTargetAtTime((0.035 + clamped * 0.14) * this.sfxVolume, t, 0.25);
    this.crowdFilter.frequency.setTargetAtTime(520 + clamped * 760, t, 0.3);

    // Subtle rhythmic stadium chant swell when crowd gets excited
    if (clamped > 0.58 && performance.now() - this.lastChantTime > 9500) {
      this.playSupporterChant();
      this.lastChantTime = performance.now();
    }
  }

  private playSupporterChant() {
    if (!this.ctx || this.muted || this.sfxVolume <= 0.02) return;
    const base = this.ctx.currentTime;
    const steps = [0, 0.24, 0.48, 0.85, 1.09];
    for (const off of steps) {
      const t = base + off;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(196 + (off > 0.7 ? 33 : 0), t);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 680;
      filter.Q.value = 2.0;

      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.015 * this.sfxVolume, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

      osc.connect(filter);
      filter.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    }
  }

  public playKick(power = 0.5) {
    if (!this.ctx || this.muted || this.sfxVolume <= 0.01) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const startFreq = 115 + power * 70;
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.11);

    gain.gain.setValueAtTime((0.18 + power * 0.18) * this.sfxVolume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  public playTackle() {
    if (!this.ctx || this.muted || this.sfxVolume <= 0.01) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.18);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, t);
    filter.frequency.exponentialRampToValueAtTime(320, t + 0.17);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16 * this.sfxVolume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t);
  }

  public playPostClang() {
    if (!this.ctx || this.muted || this.sfxVolume <= 0.01) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(420, t);
    osc2.frequency.setValueAtTime(865, t);
    gain.gain.setValueAtTime(0.11 * this.sfxVolume, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 780;

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t);
    osc2.start(t);
    osc.stop(t + 0.36);
    osc2.stop(t + 0.36);
  }

  public playWhistle(style: 'short' | 'double' | 'fulltime' | 'foul' = 'short') {
    if (!this.ctx || this.muted || this.sfxVolume <= 0.01) return;
    const bursts =
      style === 'short'
        ? [[0, 0.24]]
        : style === 'foul'
          ? [[0, 0.42]]
          : style === 'double'
            ? [
                [0, 0.18],
                [0.28, 0.22],
              ]
            : [
                [0, 0.22],
                [0.3, 0.22],
                [0.6, 0.45],
              ];

    const base = this.ctx.currentTime;
    for (const [offset, dur] of bursts) {
      const t = base + offset;
      const osc = this.ctx.createOscillator();
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(2720, t);
      lfo.frequency.setValueAtTime(38, t);
      lfoGain.gain.setValueAtTime(95, t);

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.075 * this.sfxVolume, t + 0.02);
      gain.gain.setValueAtTime(0.07 * this.sfxVolume, t + dur - 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      lfo.start(t);
      osc.stop(t + dur + 0.02);
      lfo.stop(t + dur + 0.02);
    }
  }

  public playGoalRoar() {
    if (!this.ctx || this.muted || this.sfxVolume <= 0.01) return;
    this.setCrowdExcitement(1.0);
    const t = this.ctx.currentTime;
    const freqs = [261.63, 329.63, 392.0];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1100;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.032 * this.sfxVolume, t + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.15);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 1.2);
    }
    window.setTimeout(() => this.setCrowdExcitement(0.15), 2800);
  }

  public dispose() {
    this.setMenuMusicActive(false);
    this.stopCommentary();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.removeEventListener('voiceschanged', this.initFrenchVoice);
      } catch {
        // Ignore
      }
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
