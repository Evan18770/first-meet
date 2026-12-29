const form = document.getElementById('unlockForm');
const password = document.getElementById('cornerPassword');
const button = document.getElementById('unlockButton');
const status = document.getElementById('lockStatus');

const asBytes = (value) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

async function unlock(envelope, phrase) {
  const secret = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(phrase), 'PBKDF2', false, ['deriveKey']
  );
  const key = await crypto.subtle.deriveKey(
    {name: 'PBKDF2', hash: 'SHA-256', salt: asBytes(envelope.salt), iterations: envelope.iterations},
    secret, {name: 'AES-GCM', length: 256}, false, ['decrypt']
  );
  return crypto.subtle.decrypt(
    {name: 'AES-GCM', iv: asBytes(envelope.iv)}, key, asBytes(envelope.ciphertext)
  );
}

function openCorner(files) {
  const page = new DOMParser().parseFromString(files['index.html'], 'text/html');
  const stylesheet = page.querySelector('link[rel="stylesheet"][href^="corner.css"]');
  const style = document.createElement('style');
  style.textContent = files['corner.css'];
  stylesheet.replaceWith(style);

  const scripts = [...page.querySelectorAll('script[src]')].map((element) => {
    const path = element.getAttribute('src').split('?')[0];
    element.remove();
    return files[path];
  });

  document.documentElement.lang = page.documentElement.lang;
  document.head.replaceChildren(...page.head.childNodes);
  document.body.replaceChildren(...page.body.childNodes);

  for (const content of scripts) {
    const script = document.createElement('script');
    script.textContent = content;
    document.body.append(script);
  }

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) location.reload();
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (button.disabled || !password.value) return;
  button.disabled = true;
  status.textContent = 'Opening…';
  let phrase = password.value;
  password.value = '';
  try {
    const response = await fetch('./corner.lock.json', {cache: 'no-store'});
    if (!response.ok) throw new Error('Could not load the corner');
    const envelope = await response.json();
    if (envelope.version !== 1 || envelope.iterations !== 600_000) throw new Error('Unknown format');
    const plaintext = await unlock(envelope, phrase);
    const files = JSON.parse(new TextDecoder().decode(plaintext));
    openCorner(files);
  } catch (error) {
    status.textContent = error.name === 'OperationError'
      ? 'That password didn’t open the corner. Try again?'
      : 'The corner couldn’t load. Please try again in a moment.';
    password.focus();
  } finally {
    phrase = '';
    button.disabled = false;
  }
});

if (globalThis.crypto?.subtle) {
  button.disabled = false;
} else {
  status.textContent = 'Open the HTTPS link in a current browser.';
}
