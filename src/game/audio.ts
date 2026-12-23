/**
 * Motor de voz japonesa multicapa para Sello del Templo (sin archivos .mp3 locales):
 * 1. Proxy TTS de la propia web (/api/tts -> voz neuronal japonesa con caché)
 * 2. Fallback directo Google Translate TTS (no-referrer)
 * 3. Fallback diccionario japonés Youdao
 * 4. Fallback nativo `window.speechSynthesis` (lang = 'ja-JP')
 * 5. Fallback silencioso seguro si todas las capas fallan
 */
export class TempleAudio {
  private japaneseVoice: SpeechSynthesisVoice | null = null;
  private voicesChecked = false;
  private audioCtx: AudioContext | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private sfxEnabled = true;

  constructor() {
    this.detectJapaneseVoice();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.addEventListener?.('voiceschanged', this.handleVoicesChanged);
      } catch {
        // Fallback silencioso
      }
    }
  }

  private handleVoicesChanged = (): void => {
    this.detectJapaneseVoice();
  };

  private detectJapaneseVoice(): void {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.japaneseVoice = null;
      this.voicesChecked = true;
      return;
    }

    try {
      const voices = window.speechSynthesis.getVoices();
      this.japaneseVoice =
        voices.find((v) => v.lang.toLowerCase() === 'ja-jp' && v.name.toLowerCase().includes('google')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('ja')) ||
        null;
      this.voicesChecked = voices.length > 0;
    } catch {
      this.japaneseVoice = null;
      this.voicesChecked = true;
    }
  }

  public setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
  }

  public hasJapaneseVoice(): boolean {
    if (!this.voicesChecked) {
      this.detectJapaneseVoice();
    }
    return this.japaneseVoice !== null;
  }

  private playStreamUrl(url: string, playbackRate = 1.0): Promise<void> {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined' || typeof Audio === 'undefined') {
        reject(new Error('Audio API unavailable'));
        return;
      }

      this.stopCurrentStream();

      const audio = new Audio();
      // Evita enviar Referer a servicios externos de TTS
      (audio as HTMLAudioElement & { referrerPolicy?: string }).referrerPolicy = 'no-referrer';
      audio.src = url;
      audio.playbackRate = playbackRate;
      this.currentAudio = audio;

      let settled = false;
      const done = (ok: boolean, err?: unknown) => {
        if (settled) return;
        settled = true;
        if (ok) resolve();
        else reject(err ?? new Error('Audio stream failed'));
      };

      audio.onplaying = () => done(true);
      audio.onended = () => done(true);
      audio.onerror = (err) => done(false, err);

      audio.play().catch((err) => done(false, err));
    });
  }

  private stopCurrentStream(): void {
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.src = '';
      } catch {
        // Ignorar
      }
      this.currentAudio = null;
    }
  }

  private speakViaWebSpeech(cleanText: string, rate: number): boolean {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return false;
    }
    if (!this.voicesChecked) {
      this.detectJapaneseVoice();
    }
    if (!this.japaneseVoice) {
      return false;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = 'ja-JP';
      utterance.voice = this.japaneseVoice;
      utterance.rate = rate;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Pronuncia una palabra japonesa igual que la web principal de TabiGo:
   * primero intenta el endpoint /api/tts y respaldos neuronales online, luego speechSynthesis ja-JP,
   * y por último realiza un fallback silencioso sin romper el juego.
   */
  public async speakWord(kana: string, rate = 0.95): Promise<boolean> {
    const cleanText = kana.trim();
    if (!cleanText || typeof window === 'undefined') {
      return false;
    }

    const isSlow = rate < 0.75;
    const encoded = encodeURIComponent(cleanText);

    // 1. Proxy TTS de TabiGo (/api/tts -> voz neuronal japonesa, funciona en local y Vercel)
    try {
      await this.playStreamUrl(`/api/tts?q=${encoded}&slow=${isSlow ? '1' : '0'}`, isSlow ? 0.85 : 1.0);
      return true;
    } catch {
      // Continuar a capa 2
    }

    // 2. Fallback: Google Translate TTS directo (sin Referer)
    try {
      const speed = isSlow ? '0.24' : '1';
      await this.playStreamUrl(
        `https://translate.googleapis.com/translate_tts?client=gtx&ie=UTF-8&tl=ja&ttsspeed=${speed}&q=${encoded}`,
        isSlow ? 0.85 : 1.0
      );
      return true;
    } catch {
      // Continuar a capa 3
    }

    // 3. Fallback: Youdao Japanese Dictionary Voice
    try {
      await this.playStreamUrl(
        `https://dict.youdao.com/dictvoice?le=jap&audio=${encoded}`,
        isSlow ? 0.75 : 1.0
      );
      return true;
    } catch {
      // Continuar a capa 4
    }

    // 4. Fallback: Web Speech API nativa (solo si existe voz ja-JP)
    if (this.speakViaWebSpeech(cleanText, rate)) {
      return true;
    }

    // 5. Fallback silencioso seguro
    return false;
  }

  public cancelSpeech(): void {
    this.stopCurrentStream();
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignorar
    }
  }

  /** Tonos sintéticos suaves (Web Audio API sin archivos externos) */
  public playTone(kind: 'tap' | 'hit' | 'crit' | 'miss' | 'exorcise' | 'victory' | 'heal'): void {
    if (!this.sfxEnabled || typeof window === 'undefined') return;
    try {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtor();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume();
      }

      const now = this.audioCtx.currentTime;
      const sequences: Record<typeof kind, { freqs: number[]; step: number; dur: number; wave: OscillatorType }> = {
        tap: { freqs: [587.33], step: 0.05, dur: 0.09, wave: 'triangle' },
        hit: { freqs: [523.25, 659.25], step: 0.06, dur: 0.14, wave: 'triangle' },
        crit: { freqs: [523.25, 659.25, 783.99, 1046.5], step: 0.055, dur: 0.18, wave: 'triangle' },
        miss: { freqs: [220, 174.61], step: 0.08, dur: 0.18, wave: 'sawtooth' },
        exorcise: { freqs: [440, 587.33, 880], step: 0.075, dur: 0.24, wave: 'sine' },
        victory: { freqs: [523.25, 659.25, 783.99, 1046.5, 1318.5], step: 0.08, dur: 0.28, wave: 'triangle' },
        heal: { freqs: [523.25, 659.25, 783.99, 1046.5], step: 0.07, dur: 0.24, wave: 'sine' },
      };

      const seq = sequences[kind];
      seq.freqs.forEach((freq, idx) => {
        if (!this.audioCtx) return;
        const osc = this.audioCtx.createOscillator();
        const gain = this.audioCtx.createGain();
        osc.type = seq.wave;
        osc.frequency.setValueAtTime(freq, now + idx * seq.step);
        gain.gain.setValueAtTime(kind === 'miss' ? 0.045 : 0.06, now + idx * seq.step);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * seq.step + seq.dur);
        osc.connect(gain);
        gain.connect(this.audioCtx.destination);
        osc.start(now + idx * seq.step);
        osc.stop(now + idx * seq.step + seq.dur + 0.02);
      });
    } catch {
      // Fallback silencioso
    }
  }

  public destroy(): void {
    this.cancelSpeech();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.removeEventListener?.('voiceschanged', this.handleVoicesChanged);
      } catch {
        // Ignorar
      }
    }
  }
}
