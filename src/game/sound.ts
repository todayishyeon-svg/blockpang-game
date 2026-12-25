/** 파일 없이 만드는 소리와 진동. 첫 터치 뒤에만 켜진다. */
import type { Sounds } from './bus';

/** 연쇄마다 한 음씩 높아지는 도레미. */
const SCALE = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
const noteOf = (semitones: number, base = 523.25) => base * 2 ** (semitones / 12);
/** 배경음 한 마디씩의 멜로디와 낮은 음. null은 쉰다. */
const MELODY = [0, null, 4, 7, null, 4, 9, 7, 5, null, 9, 12, null, 9, 7, null, 4, null, 7, 12, null, 11, 9, 7, 5, 7, 4, null, 2, 4, 0, null];
const BASS = [0, 5, 9, 7];
const BEAT = 0.24;

interface Tone { from: number; to?: number; at?: number; length: number; volume?: number; type?: OscillatorType }

export class GameSound {
  private context: AudioContext | null = null;
  private paused = false;
  private closed = false;
  private touched = false;
  private beat = 0;
  private nextBeat = 0;
  private music = true;

  constructor(private sounds: Sounds) {}

  configure(sounds: Sounds) {
    this.sounds = sounds;
    this.music = true;
  }

  /** 손을 뗄 때 부른다. 브라우저는 사용자의 동작 안에서만 소리를 허락한다. */
  readonly unlock = () => {
    if (this.closed) return;
    this.touched = true;
    if (!this.sounds.bgm && !this.sounds.sfx) return;
    if (!this.context && typeof AudioContext !== 'undefined') {
      try {
        this.context = new AudioContext();
      } catch {
        return; // 소리를 낼 수 없는 기기다. 게임은 소리 없이 계속된다.
      }
    }
    this.apply();
  };

  setPaused(paused: boolean) {
    this.paused = paused;
    this.apply();
    if (paused && this.touched) navigator.vibrate?.(0);
  }

  close() {
    this.closed = true;
    void this.context?.close().catch(() => {});
    this.context = null;
  }

  /** 배경음을 조금씩 미리 예약한다. Scene의 타이머가 부른다. */
  tick() {
    const now = this.context?.currentTime;
    if (now === undefined || this.context?.state !== 'running' || !this.sounds.bgm || !this.music) return;
    this.nextBeat = Math.max(this.nextBeat, now + 0.05);
    while (this.nextBeat < now + 0.6) {
      const at = this.nextBeat - now;
      const note = MELODY[this.beat % MELODY.length];
      if (note !== null) this.tone({ from: noteOf(note), at, length: BEAT * 1.6, volume: 0.035, type: 'triangle' });
      if (this.beat % 4 === 0) this.tone({ from: noteOf(BASS[(this.beat / 8 | 0) % BASS.length], 130.81), at, length: BEAT * 3, volume: 0.06 });
      this.beat++;
      this.nextBeat += BEAT;
    }
  }

  swap() { this.effect({ from: 720, to: 540, length: 0.06, volume: 0.14, type: 'triangle' }); }
  wrong() { this.effect({ from: 190, to: 120, length: 0.2, volume: 0.16, type: 'triangle' }); }

  pop(chain: number) {
    const from = noteOf(SCALE[Math.min(chain, SCALE.length) - 1]);
    this.effect({ from: from * 1.6, to: from, length: 0.16, volume: 0.2, type: 'triangle' }, { from, length: 0.22, volume: 0.1 });
    this.vibrate(18);
  }

  special() {
    this.effect({ from: 180, to: 45, length: 0.34, volume: 0.3 }, { from: 1400, to: 260, length: 0.3, volume: 0.07, type: 'sawtooth' });
    this.vibrate(70);
  }

  shuffle() { this.effect(...[0, 7, 4, 12, 9, 16].map((n, i): Tone => ({ from: noteOf(n), at: i * 0.09, length: 0.1, volume: 0.1, type: 'triangle' }))); }

  /** 성공 음악이 나오는 동안 배경음은 멈춘다. */
  win() {
    this.music = false;
    this.effect(...[0, 4, 7, 12, 7, 12, 16].map((n, i): Tone => ({ from: noteOf(n), at: i * 0.17, length: i === 6 ? 0.45 : 0.2, volume: 0.16, type: 'triangle' })));
  }

  lose() {
    this.music = false;
    this.effect(...[7, 4, 0].map((n, i): Tone => ({ from: noteOf(n, 261.63), at: i * 0.15, length: 0.2, volume: 0.14, type: 'triangle' })));
  }

  private apply() {
    if (!this.context) return;
    // 상태가 바뀌는 도중에 닫히면 거절되지만 할 일은 없다.
    void (this.paused ? this.context.suspend() : this.context.resume()).catch(() => {});
  }

  private effect(...tones: Tone[]) {
    if (this.sounds.sfx) tones.forEach((tone) => this.tone(tone));
  }

  private tone({ from, to = from, at = 0, length, volume = 0.1, type = 'sine' }: Tone) {
    if (!this.context || this.paused) return;
    const start = this.context.currentTime + at;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.start(start);
    oscillator.stop(start + length + 0.02);
  }

  private vibrate(ms: number) {
    if (this.sounds.vibration && this.touched && !this.paused) navigator.vibrate?.(ms);
  }
}
