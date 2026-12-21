import '@testing-library/jest-dom';
import { webcrypto } from 'node:crypto';

// jsdom has no Web Crypto, which entry encryption needs.
Object.defineProperty(window, 'crypto', { value: webcrypto, configurable: true });
