import { config } from 'dotenv';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiRoot = fileURLToPath(new URL('..', import.meta.url));

config({ path: resolve(apiRoot, '../../.env') });
config({ path: resolve(apiRoot, '.env') });
