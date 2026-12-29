/** The few things of a browser that the code under test touches. */
export class Socket {
  static readonly OPEN = 1;
  static all: Socket[] = [];
  readyState = 0;
  sent: Record<string, any>[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: string }) => void;
  readonly url: string;
  constructor(url: string) {
    this.url = url;
    Socket.all.push(this);
  }
  open(): void { this.readyState = 1; this.onopen?.(); }
  say(message: object): void { this.onmessage?.({ data: JSON.stringify(message) }); }
  send(text: string): void { this.sent.push(JSON.parse(text) as Record<string, any>); }
  close(): void { this.readyState = 3; this.onclose?.(); }
}

const kept = new Map<string, string>();
export const localStorage = {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => { kept.set(key, value); },
  removeItem: (key: string) => { kept.delete(key); },
  clear: () => kept.clear(),
};

Object.assign(globalThis, {
  WebSocket: Socket, localStorage, location: { origin: 'https://site.example' }, window: globalThis,
  document: { visibilityState: 'visible', addEventListener: () => undefined, removeEventListener: () => undefined },
});
