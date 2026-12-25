/**
 * Two checks over the files in this repository, run in CI.
 *
 *  1. Nothing that looks like a secret is committed.
 *  2. The pages people read use plain words. The technical names live in docs/how-it-works.md.
 *
 *   npm run scan
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';

/** The files git tracks. In a copy without git, every file outside the folders that are never committed. */
function tracked(): string[] {
  try {
    return execFileSync('git', ['ls-files'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean);
  } catch {
    return (readdirSync('.', { recursive: true, encoding: 'utf8' }) as string[])
      .filter((file) => !/(^|\/)(node_modules|dist|data|\.git)(\/|$)|(^|\/)\.env(?!\.example)/.test(file) && statSync(file).isFile());
  }
}

const files = tracked().filter((file) => !/\.(png|jpg|woff2?|ico)$|^package-lock\.json$/.test(file));

const SECRETS: [name: string, pattern: RegExp][] = [
  ['a Stellar secret key', /\bS[A-Z2-7]{55}\b/],
  ['a phone company key', /\bKEY[0-9A-Za-z_]{24,}\b/],
  ['a private key', /BEGIN [A-Z ]*PRIVATE KEY/],
  ['a filled-in setting', /^(TELNYX_API_KEY|COLLECT_KEY|FEE_KEY|NUMBER_HASH_KEY)=\S+/m],
];

/** Words a caller should never have to learn. */
const JARGON = /\b(channel|voucher|commitment|smart account|passkey|gas|on-chain|protocol|seamless|unlock|empower|revolutionary)\b/i;
const SCREENS = /^apps\/web\/(index\.html|src\/(pages|parts)\/)/;

let problems = 0;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const [name, pattern] of SECRETS) {
    if (file !== 'scripts/scan.ts' && pattern.test(text)) {
      problems++;
      console.log(`${file}: looks like ${name}`);
    }
  }
  if (!SCREENS.test(file)) continue;
  text.split('\n').forEach((line, index) => {
    // Only what a visitor reads: text between tags and inside quotes, not imports or code names.
    if (/^\s*(import|export \{|\/\/|\/?\*)/.test(line)) return;
    const word = JARGON.exec(line.replace(/\b(className|href|type|name|key)=\S+/g, ''));
    if (word) {
      problems++;
      console.log(`${file}:${index + 1}: "${word[0]}" is not a word for a screen`);
    }
  });
}
console.log(problems ? `${problems} problems.` : `Scanned ${files.length} files: no secrets, no jargon on screens.`);
process.exit(problems ? 1 : 0);
