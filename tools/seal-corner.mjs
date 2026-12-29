import { webcrypto } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';

const files = ['index.html', 'corner.css', 'corner-config.js', 'corner.js', 'tests/corner.test.cjs'];
const iterations = 600_000;
const [operation, sourceDirectory, envelopePath] = process.argv.slice(2);
const { subtle } = webcrypto;

async function encryptedKey(phrase, salt, usage) {
  const input = await subtle.importKey('raw', Buffer.from(phrase), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    {name: 'PBKDF2', hash: 'SHA-256', salt, iterations},
    input, {name: 'AES-GCM', length: 256}, false, [usage]
  );
}

async function readPassword() {
  const lines = createInterface({input: process.stdin, terminal: false});
  try {
    const {value} = await lines[Symbol.asyncIterator]().next();
    if (!value) throw new Error('Provide the password on stdin.');
    return value;
  } finally {
    lines.close();
    process.stdin.pause();
  }
}

async function saveLockedPage(directory, path, phrase) {
  const entries = await Promise.all(files.map(async (file) => [file, await readFile(join(directory, file), 'utf8')]));
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const key = await encryptedKey(phrase, salt, 'encrypt');
  const ciphertext = await subtle.encrypt(
    {name: 'AES-GCM', iv}, key, Buffer.from(JSON.stringify(Object.fromEntries(entries)))
  );
  const toBase64 = (value) => Buffer.from(value).toString('base64');
  const envelope = {
    version: 1, iterations, salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(ciphertext)
  };
  await writeFile(path, JSON.stringify(envelope) + '\n');
  console.log('Encrypted site saved.');
}

async function restoreSources(directory, path, phrase) {
  const envelope = JSON.parse(await readFile(path, 'utf8'));
  if (envelope.version !== 1 || envelope.iterations !== iterations) throw new Error('Unknown format');
  const salt = Buffer.from(envelope.salt, 'base64');
  const iv = Buffer.from(envelope.iv, 'base64');
  const key = await encryptedKey(phrase, salt, 'decrypt');
  const plaintext = await subtle.decrypt(
    {name: 'AES-GCM', iv}, key, Buffer.from(envelope.ciphertext, 'base64')
  );
  const sources = JSON.parse(Buffer.from(plaintext).toString('utf8'));
  for (const path of files) {
    const file = join(directory, path);
    await mkdir(dirname(file), {recursive: true, mode: 0o700});
    await writeFile(file, sources[path], {flag: 'wx', mode: 0o600});
  }
  console.log('Sources restored to the requested directory.');
}

if (!sourceDirectory || !envelopePath || !['seal', 'open'].includes(operation)) {
  console.error('Usage: node tools/seal-corner.mjs <seal|open> <source-directory> <envelope-path>');
  process.exitCode = 2;
} else {
  try {
    const phrase = await readPassword();
    if (operation === 'seal') await saveLockedPage(sourceDirectory, envelopePath, phrase);
    else await restoreSources(sourceDirectory, envelopePath, phrase);
  } catch (error) {
    console.error(error.name === 'OperationError' ? 'Unable to unlock with that password.' : error.message);
    process.exitCode = 1;
  }
}
