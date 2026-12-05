import { runtime } from './env.js';

// File storage on Cloudflare KV (free tier), with the small part of the Netlify Blobs API the hub uses.
export function fileStore(prefix) {
  const kv = () => runtime().env.FILES;
  const key = (name) => `${prefix}/${name}`;
  return {
    async get(name, { type } = {}) {
      if (type === 'stream') return kv().get(key(name), { type: 'stream' });
      if (type === 'json') return kv().get(key(name), { type: 'json' });
      return kv().get(key(name), { type: 'arrayBuffer' });
    },
    async getWithMetadata(name) {
      return kv().getWithMetadata(key(name), { type: 'stream' });
    },
    async set(name, value, { onlyIfNew = false, metadata } = {}) {
      if (onlyIfNew && (await kv().get(key(name), { type: 'stream' })) !== null) return { modified: false };
      await kv().put(key(name), value, metadata ? { metadata } : undefined);
      return { modified: true };
    },
    async delete(name) { await kv().delete(key(name)); },
  };
}
