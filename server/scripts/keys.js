// Prints new secrets for .env or Render. Run it once and keep the output private.
import { randomBytes } from 'node:crypto';
import { generateVAPIDKeys } from 'web-push';

const { publicKey, privateKey } = generateVAPIDKeys();
console.log(`JWT_SECRET=${randomBytes(48).toString('hex')}`);
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
