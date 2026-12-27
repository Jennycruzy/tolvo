import { Payer, SECONDS_AHEAD } from '@tolvo/meter';
import type { Keypair } from '@stellar/stellar-sdk';
import type { Quote, SiteConfig } from './api.ts';
import { bytesToHex } from './deposit.ts';

export interface CallView {
  phase: 'paying' | 'setting_aside' | 'ringing' | 'talking' | 'ended' | 'settled' | 'refused';
  talkedMs: number;
  paidThrough: number;
  stopped: boolean;
  muted: boolean;
  sentence: string | null;
  /** Something the caller should know while the call is going, such as a blocked microphone. */
  note: string | null;
  seconds: number | null;
  charge: string | null;
  settleHash: string | null;
}

interface Phone {
  note?: string;
  mute(on: boolean): void;
  press(key: string): void;
  hangUp(): void;
}

type FromServer =
  | { type: 'setting_aside' }
  | { type: 'dial'; loginToken: string | null; dial: string }
  | { type: 'answered'; talkedMs: number }
  | { type: 'ended'; sentence: string; seconds: number; charge: string }
  | { type: 'settled'; hash: string | null }
  | { type: 'refused'; code: string; message: string };

/**
 * One call. Signs a running total for every second and sends it to the meter. Nothing here talks to the
 * Stellar network: a signature is enough until the call is over.
 */
export class Call {
  readonly quote: Quote;
  readonly #payer: Payer;
  readonly #socket: WebSocket;
  readonly #sound: HTMLAudioElement;
  readonly #changed: (view: CallView) => void;
  #phone: Phone | null = null;
  #answeredAt = 0;
  #ticking = 0;
  view: CallView = {
    phase: 'paying', talkedMs: 0, paidThrough: 0, stopped: false, muted: false,
    sentence: null, note: null, seconds: null, charge: null, settleHash: null,
  };

  /** `signer` is the deposit's key, or whatever signs a second when a company pays. */
  constructor(config: SiteConfig, signer: Keypair | ((second: number) => Uint8Array), quote: Quote, sound: HTMLAudioElement, changed: (view: CallView) => void) {
    this.quote = quote;
    this.#sound = sound;
    this.#changed = changed;
    this.#payer = new Payer({
      networkPassphrase: config.passphrase,
      deposit: quote.deposit,
      settledBefore: BigInt(quote.settledBefore),
      deposited: BigInt(quote.deposited),
      ratePerSecond: BigInt(quote.ratePerSecond),
      maxSeconds: quote.maxSeconds,
    }, signer);
    this.#socket = new WebSocket(`${location.origin.replace(/^http/, 'ws')}/api/meter?call=${quote.id}`);
    this.#socket.onopen = () => this.#pay(0);
    this.#socket.onmessage = (event) => void this.#hear(JSON.parse(String(event.data)) as FromServer);
    this.#socket.onclose = () => {
      if (this.view.phase !== 'settled' && this.view.phase !== 'refused' && this.view.phase !== 'ended') {
        this.#finish({ phase: 'ended', sentence: 'We lost the connection to our service. You only pay for the seconds you talked.' });
      }
    };
  }

  /** Stops signing. The line has about five paid seconds left, then it dies. */
  stopPaying(): void {
    this.#payer.stop();
    this.#show({ stopped: true });
  }

  hangUp(): void {
    this.#payer.stop();
    if (this.#socket.readyState === WebSocket.OPEN) this.#socket.send(JSON.stringify({ type: 'hang_up' }));
  }

  mute(on: boolean): void {
    this.#phone?.mute(on);
    this.#show({ muted: on });
  }

  press(key: string): void {
    this.#phone?.press(key);
  }

  async #hear(message: FromServer): Promise<void> {
    switch (message.type) {
      case 'setting_aside':
        this.#show({ phase: 'setting_aside' });
        break;
      case 'dial':
        this.#show({ phase: 'ringing' });
        try {
          this.#phone = message.loginToken
            ? await dialPhone(message.loginToken, message.dial, this.#sound)
            : await dialEcho(this.#sound);
          this.#show({ note: this.#phone.note ?? null });
        } catch (error) {
          this.hangUp();
          this.#show({ sentence: (error as Error).message });
        }
        break;
      case 'answered':
        this.#answeredAt = performance.now() - message.talkedMs;
        this.#show({ phase: 'talking' });
        this.#ticking = window.setInterval(() => this.#tick(), 200);
        this.#tick();
        break;
      case 'ended':
        this.#finish({ phase: 'ended', sentence: this.view.sentence ?? message.sentence, seconds: message.seconds, charge: message.charge });
        break;
      case 'settled':
        this.#show({ phase: 'settled', settleHash: message.hash });
        this.#socket.close();
        break;
      case 'refused':
        this.#finish({ phase: 'refused', sentence: message.message });
        break;
    }
  }

  #tick(): void {
    const talkedMs = performance.now() - this.#answeredAt;
    this.#pay(talkedMs / 1000);
    this.#show({ talkedMs });
  }

  #pay(talkedSeconds: number): void {
    const seconds = this.#payer.signUpTo(talkedSeconds, SECONDS_AHEAD);
    if (seconds.length && this.#socket.readyState === WebSocket.OPEN) {
      this.#socket.send(JSON.stringify({
        type: 'paid',
        seconds: seconds.map(({ second, signature }) => ({ second, signature: bytesToHex(signature) })),
      }));
    }
    this.view.paidThrough = this.#payer.paidThrough;
  }

  #finish(change: Partial<CallView>): void {
    window.clearInterval(this.#ticking);
    this.#payer.stop();
    this.#phone?.hangUp();
    this.#phone = null;
    this.#show(change);
  }

  #show(change: Partial<CallView>): void {
    this.view = { ...this.view, ...change };
    this.#changed(this.view);
  }
}

const NOT_HEARD = "Your microphone is off, so you can hear the line but it can't hear you. The call and the payments are the same.";

/** A sound track with nothing on it, for callers without a microphone. */
function silence(): { stream: MediaStream; close(): void } {
  const audio = new AudioContext();
  return { stream: audio.createMediaStreamDestination().stream, close: () => void audio.close() };
}

async function dialPhone(loginToken: string, dial: string, sound: HTMLAudioElement): Promise<Phone> {
  const { TelnyxRTC } = await import('@telnyx/webrtc');
  const client = new TelnyxRTC({ login_token: loginToken });
  client.remoteElement = sound;
  await new Promise<void>((ready, fail) => {
    const late = window.setTimeout(() => fail(new Error("The phone network isn't answering us. You paid nothing.")), 15_000);
    client.on('telnyx.ready', () => { window.clearTimeout(late); ready(); });
    client.on('telnyx.error', () => { window.clearTimeout(late); fail(new Error("The phone network isn't answering us. You paid nothing.")); });
    void client.connect();
  });
  const heard = await (navigator.mediaDevices?.getUserMedia({ audio: true }) ?? Promise.reject()).then(
    (stream) => { stream.getTracks().forEach((track) => track.stop()); return true; },
    () => false,
  );
  const quiet = heard ? null : silence();
  const call = client.newCall({
    destinationNumber: dial, audio: true, video: false, remoteElement: sound, ...(quiet && { localStream: quiet.stream }),
  });
  return {
    note: heard ? undefined : NOT_HEARD,
    mute: (on) => (on ? call.muteAudio() : call.unmuteAudio()),
    press: (key) => call.dtmf(key),
    hangUp: () => {
      try { void call.hangup(); } catch { /* already over */ }
      window.setTimeout(() => { void client.disconnect(); quiet?.close(); }, 1_000);
    },
  };
}

const NO_VOICE = 'Your microphone is off, so you hear the pips but not your own voice. The call and the payments are the same.';

/**
 * A line with nobody on it. It plays a short pip each second, so the line can be heard to be alive and
 * heard to die, and the caller's own voice back after half a second. No phone network is involved, and it
 * works without a microphone.
 */
async function dialEcho(sound: HTMLAudioElement): Promise<Phone> {
  const stream = await (navigator.mediaDevices?.getUserMedia({ audio: { echoCancellation: true } }) ?? Promise.reject()).catch(() => null);
  const audio = new AudioContext();
  const out = audio.createMediaStreamDestination();
  if (stream) {
    const delay = audio.createDelay(1);
    delay.delayTime.value = 0.5;
    audio.createMediaStreamSource(stream).connect(delay).connect(out);
  }
  const pip = () => {
    const tone = audio.createOscillator();
    const level = audio.createGain();
    const at = audio.currentTime;
    tone.frequency.value = 880;
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(0.1, at + 0.01);
    level.gain.linearRampToValueAtTime(0, at + 0.09);
    tone.connect(level).connect(out);
    tone.start(at);
    tone.stop(at + 0.1);
  };
  pip();
  const pips = window.setInterval(pip, 1_000);
  sound.srcObject = out.stream;
  await sound.play().catch(() => undefined);
  return {
    note: stream ? undefined : NO_VOICE,
    mute: (on) => stream?.getAudioTracks().forEach((track) => { track.enabled = !on; }),
    press: () => undefined,
    hangUp: () => {
      window.clearInterval(pips);
      stream?.getTracks().forEach((track) => track.stop());
      sound.srcObject = null;
      void audio.close();
    },
  };
}
