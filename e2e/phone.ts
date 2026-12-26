/**
 * Rings a real line on a running site and records what the caller hears.
 * node e2e/phone.ts https://site "Call the US time line" [seconds to talk] [sound file to write]
 * node e2e/phone.ts https://site line=private-line-id
 */
import { writeFileSync } from 'node:fs';
import { openSite } from './browser.ts';

const [, , , ask = 'Call the US time line', talk = '10', file] = process.argv;
const secret = ask.startsWith('line=');
const { page, done } = await openSite(secret ? `/app?${ask}` : '/app');
await page.evaluate(() => {
  // Keep hold of the sound that arrives from the phone network.
  const arrived: MediaStreamTrack[] = [];
  (window as any).arrived = arrived;
  const Real = window.RTCPeerConnection;
  window.RTCPeerConnection = class extends Real {
    constructor(options?: RTCConfiguration) {
      super(options);
      this.addEventListener('track', (event) => { if (event.track.kind === 'audio') arrived.push(event.track); });
    }
  };
});
await page.getByRole('button', { name: 'Start with $2' }).click();
await page.getByRole('button', { name: secret ? 'Call the private line' : ask, exact: true }).click({ timeout: 90_000 });
const answered = await page.getByText('Talking', { exact: true }).waitFor({ timeout: 60_000 }).then(() => true, () => false);
if (answered) {
  console.log('answered');
  const heard = await page.evaluate(async (ms) => {
    const track = (window as any).arrived.at(-1) as MediaStreamTrack | undefined;
    if (!track) return null;
    const stream = new MediaStream([track]);
    const audio = new AudioContext();
    const meter = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(meter);
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    recorder.start();
    const levels: number[] = [];
    const wave = new Float32Array(meter.fftSize);
    const until = performance.now() + ms;
    while (performance.now() < until) {
      meter.getFloatTimeDomainData(wave);
      levels.push(Math.sqrt(wave.reduce((sum, value) => sum + value * value, 0) / wave.length));
      await new Promise((next) => setTimeout(next, 50));
    }
    // A line the other side has hung up has already stopped the recorder.
    if (recorder.state !== 'inactive') await new Promise((stopped) => { recorder.onstop = stopped; recorder.stop(); });
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    let text = '';
    for (const byte of bytes) text += String.fromCharCode(byte);
    return { sound: btoa(text), loudest: Math.max(...levels), heardShare: levels.filter((level) => level > 0.005).length / levels.length };
  }, Number(talk) * 1000);
  if (heard) {
    console.log(`sound: loudest ${heard.loudest.toFixed(3)}, something to hear ${Math.round(heard.heardShare * 100)}% of the time`);
    if (file) writeFileSync(file, Buffer.from(heard.sound, 'base64'));
  } else console.log('no sound arrived');
  const note = await page.locator('.note').textContent({ timeout: 500 }).catch(() => null);
  if (note) console.log('note:', note);
  await page.getByRole('button', { name: 'Stop paying' }).click();
}
await page.getByRole('button', { name: 'Back to the phone' }).waitFor({ timeout: 60_000 });
console.log(await page.locator('.side h1').textContent(), '|', await page.locator('.payphone .status').textContent());
const bill = await page.getByRole('link', { name: 'Open the bill and check it' }).getAttribute('href', { timeout: 2_000 }).catch(() => null);
if (bill) console.log('bill:', bill);
await done();
