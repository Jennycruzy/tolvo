import { chromium, type Page } from 'playwright-core';

export const SITE = (process.argv[2] ?? 'http://127.0.0.1:8890').replace(/\/$/, '');

/** With MICROPHONE=off the browser refuses the microphone, as a visitor without one would. */
export const MICROPHONE = process.env.MICROPHONE !== 'off';

/** Chrome with a virtual fingerprint reader and a fake microphone. */
export async function openSite(path = '/', width = 1280): Promise<{ page: Page; done: () => Promise<void> }> {
  const browser = await chromium.launch({
    channel: 'chrome',
    args: [...(MICROPHONE ? ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] : []), '--autoplay-policy=no-user-gesture-required'],
  });
  const context = await browser.newContext({ viewport: { width, height: 860 }, permissions: MICROPHONE ? ['microphone'] : [] });
  const page = await context.newPage();
  page.on('console', (message) => {
    if (message.type() === 'error') console.log('  browser:', message.text().slice(0, 300));
  });
  page.on('pageerror', (error) => console.log('  page error:', String(error).slice(0, 300)));
  const devtools = await context.newCDPSession(page);
  await devtools.send('WebAuthn.enable');
  await devtools.send('WebAuthn.addVirtualAuthenticator', {
    options: {
      protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true,
      isUserVerified: true, automaticPresenceSimulation: true,
    },
  });
  await page.goto(SITE + path);
  return { page, done: () => browser.close() };
}

/** Records what the page's phone is playing for this long, as WebM sound. */
export async function keepSound(page: Page, ms: number): Promise<Buffer> {
  const text = await page.evaluate(async (length) => {
    const recorder = new MediaRecorder(new MediaStream((document.querySelector('audio')!.srcObject as MediaStream).getAudioTracks()));
    const parts: Blob[] = [];
    recorder.ondataavailable = (event) => parts.push(event.data);
    recorder.start();
    await new Promise((next) => setTimeout(next, length));
    await new Promise((stopped) => { recorder.onstop = stopped; recorder.stop(); });
    const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
    let all = '';
    for (const byte of bytes) all += String.fromCharCode(byte);
    return btoa(all);
  }, ms);
  return Buffer.from(text, 'base64');
}
