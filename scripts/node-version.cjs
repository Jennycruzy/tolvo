// Runs before `npm start`, `npm test` and `npm run demo`, on any Node, so an old one gets a sentence instead of a stack trace.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.error(`Tolvo needs Node 22.18 or newer, and this is ${process.versions.node}. Get it from https://nodejs.org and try again.`);
  process.exit(1);
}
