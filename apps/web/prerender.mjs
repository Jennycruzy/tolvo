// Writes the home page into index.html, so it can be read without running any script.
// Every other page starts from app.html, which is the same page left empty.
import { readFile, rm, writeFile } from 'node:fs/promises';

const dist = new URL('./dist/', import.meta.url);
const { home } = await import(new URL('.home/prerender.js', dist).href);
const page = await readFile(new URL('index.html', dist), 'utf8');
const EMPTY = '<div id="root"></div>';
if (!page.includes(EMPTY)) throw new Error('index.html has no empty root to fill');
const noscript = '<noscript><p>The phone needs JavaScript, because your browser signs each second you pay for. <a href="/">Read about Tolvo</a> without it.</p></noscript>';
await writeFile(new URL('app.html', dist), page.replace(EMPTY, () => EMPTY + noscript));
await writeFile(new URL('index.html', dist), page.replace(EMPTY, () => `<div id="root">${home()}</div>`));
await rm(new URL('.home/', dist), { recursive: true });
