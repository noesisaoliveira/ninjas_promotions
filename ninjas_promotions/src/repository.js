import { CATEGORIES, SOURCE, parsePromotions, parsePurchaseLink } from './source.js';
import { normalizeSearch } from '../public/order.js';
import { PYREX_PRODUCTS } from './pyrex.js';

export class PromotionsRepository {
  constructor({ fetcher = fetch, now = Date.now, ttl = 300000 } = {}) {
    this.fetcher = fetcher;
    this.now = now;
    this.ttl = ttl;
    this.cache = new Map();
    this.pending = new Map();
  }

  async get(category = 'promocoes', page = 1, query = '') {
    if (!CATEGORIES.some(item => item.id === category) || !Number.isInteger(page) || page < 1 || page > 1000) {
      throw Object.assign(new Error('Invalid category or page'), { statusCode: 400 });
    }
    if (typeof query !== 'string' || query.length > 200 || (query.trim() && category !== 'promocoes')) {
      throw Object.assign(new Error('Invalid search query'), { statusCode: 400 });
    }
    query = query.trim();
    if (category === 'pyrex') {
      return {
        products: page === 1 ? PYREX_PRODUCTS : [], total: PYREX_PRODUCTS.length, category, page, query,
        hasMore: false, fetchedAt: new Date(this.now()).toISOString(), stale: false,
      };
    }
    const compactQuery = normalizeSearch(query).replace(/ /g, '');
    if (compactQuery === 'onlysons' || compactQuery === 'sonsonly') query = 'only sons';
    const key = `${category}:${page}${query ? `:q=${encodeURIComponent(query)}` : ''}`;
    const cached = this.cache.get(key);
    if (cached && this.now() - cached.time < this.ttl) return { ...cached.data, stale: false };
    if (this.pending.has(key)) return this.pending.get(key);
    const request = this.load(category, page, cached, query).finally(() => this.pending.delete(key));
    this.pending.set(key, request);
    return request;
  }

  async getPurchase(id) {
    if (!/^[a-zA-Z0-9_-]{1,300}$/.test(id)) {
      throw Object.assign(new Error('Invalid product ID'), { statusCode: 400 });
    }
    const key = `buy:${id}`;
    const cached = this.cache.get(key);
    if (cached && this.now() - cached.time < this.ttl) return cached.data;
    if (this.pending.has(key)) return this.pending.get(key);
    const request = this.loadPurchase(id).finally(() => this.pending.delete(key));
    this.pending.set(key, request);
    return request;
  }

  async loadPurchase(id) {
    try {
      const response = await this.fetcher(new URL(`/oferta/${id}`, SOURCE), {
        headers: { 'User-Agent': 'NinjasPromotions/0.1 (+https://github.com/noesisaoliveira/ninjas_promotions)' },
        signal: AbortSignal.timeout(20000), redirect: 'error',
      });
      if (!response.ok) throw new Error(`Source HTTP ${response.status}`);
      const purchaseLink = parsePurchaseLink(await response.text());
      if (!purchaseLink) throw new Error('Purchase link unavailable');
      const destination = await this.resolveAmazonLink(purchaseLink);
      if (this.cache.size >= 150) this.cache.delete(this.cache.keys().next().value);
      this.cache.set(`buy:${id}`, { time: this.now(), data: destination });
      return destination;
    } catch (error) {
      throw Object.assign(new Error('Nao foi possivel obter o link da loja.', { cause: error }), { statusCode: 502 });
    }
  }

  async resolveAmazonLink(purchaseLink) {
    const shortHosts = new Set(['link.amazon', 'amzlinks.in', 'amzn.to']);
    let destination = new URL(purchaseLink);
    if (!shortHosts.has(destination.hostname)) return purchaseLink;
    const deadline = AbortSignal.timeout(10000);
    for (let hop = 0; hop < 4; hop++) {
      const response = await this.fetcher(destination, { redirect: 'manual', signal: deadline });
      const location = response.headers.get('location');
      await response.body?.cancel();
      if (![301, 302, 303, 307, 308].includes(response.status) || !location) {
        throw new Error('Amazon redirect unavailable');
      }
      destination = new URL(location, destination);
      if (destination.protocol !== 'https:' || destination.username || destination.password || destination.port) {
        throw new Error('Unsafe Amazon redirect');
      }
      if (/^(?:(?:www|m|smile)\.)?amazon\.(?:com|es|de|fr|it|co\.uk|nl|com\.be|pl|se|ie|ca|com\.au|co\.jp|in|com\.br|com\.mx|sg|ae|sa|eg|com\.tr)$/.test(destination.hostname)) {
        return destination.href;
      }
      if (!shortHosts.has(destination.hostname)) throw new Error('Unexpected Amazon redirect host');
    }
    throw new Error('Too many Amazon redirects');
  }

  async load(category, page, cached, query = '') {
    try {
      const url = new URL(query ? '/pesquisa' : `/${category}`, SOURCE);
      url.searchParams.set('page', String(page));
      if (query) url.searchParams.set('q', query);
      const response = await this.fetcher(url, {
        headers: { 'User-Agent': 'NinjasPromotions/0.1 (+https://github.com/noesisaoliveira/ninjas_promotions)' },
        signal: AbortSignal.timeout(20000), redirect: 'error',
      });
      if (!response.ok) throw new Error(`Source HTTP ${response.status}`);
      const parsed = parsePromotions(await response.text());
      if (!parsed.products.length && parsed.total > 0) throw new Error('Source layout changed or page unavailable');
      const data = {
        ...parsed, category, page, query, hasMore: page * 24 < parsed.total,
        fetchedAt: new Date(this.now()).toISOString(),
      };
      if (this.cache.size >= 150) this.cache.delete(this.cache.keys().next().value);
      const key = `${category}:${page}${query ? `:q=${encodeURIComponent(query)}` : ''}`;
      this.cache.set(key, { time: this.now(), data });
      return { ...data, stale: false };
    } catch (error) {
      if (cached && this.now() - cached.time < 3600000) return { ...cached.data, stale: true };
      throw Object.assign(new Error('Nao foi possivel obter as promocoes. Tente novamente mais tarde.', { cause: error }), { statusCode: 502 });
    }
  }
}