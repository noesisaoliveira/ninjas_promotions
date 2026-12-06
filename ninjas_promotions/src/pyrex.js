import { readFile } from 'node:fs/promises';

const items = JSON.parse(await readFile(new URL('./pyrex.json', import.meta.url), 'utf8'));

export const PYREX_FILES = new Set(items.map(item => item.image.split('/').pop()));
export const PYREX_PRODUCTS = items.map(({ id, title, image }) => ({
  id, title, description: title, image, local: true,
  price: null, originalPrice: null, discount: 0, saving: 0,
  activity: '', expired: false, tags: [],
}));
