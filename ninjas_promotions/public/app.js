import { normalizeSearch, sortProducts } from './order.js';

const element = id => document.getElementById(id);
const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
const currency = value => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(value);
const number = value => new Intl.NumberFormat('pt-PT').format(value);
const icon = name => `<i data-lucide="${name}" aria-hidden="true"></i>`;
const icons = () => globalThis.lucide?.createIcons();
let saved = [];
try {
  const stored = JSON.parse(localStorage.getItem('ninjas.saved.v1') || '[]');
  if (Array.isArray(stored)) saved = stored.filter(product => product && typeof product.id === 'string' && typeof product.title === 'string' && (product.price === null || Number.isFinite(product.price))).slice(0, 500);
} catch {}
const state = { products: [], meta: { categories: [], sorts: [] }, category: 'promocoes', query: '', page: 0, total: 0, hasMore: false, loading: false, favorites: false, stale: false, fetchedAt: null, error: '', view: 'grid' };
let controller;
let searchTimer;
let toastTimer;
let purchaseController;
let christmasClicks = [];
let christmasTimer;

function toast(message, duration = 3000) {
  element('toast').textContent = message;
  element('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element('toast').hidden = true; }, duration);
}

function stopChristmas() {
  clearTimeout(christmasTimer);
  element('christmas-snow').hidden = true;
  element('christmas-snow').replaceChildren();
  element('christmas-lights').hidden = true;
  element('christmas-lights').replaceChildren();
  element('brand-icon').classList.remove('christmas-hat');
}

function christmasClick() {
  const now = performance.now();
  christmasClicks = christmasClicks.filter(time => now - time < 1500);
  christmasClicks.push(now);
  if (christmasClicks.length < 3) return;
  christmasClicks = [];
  if (element('brand-icon').classList.contains('christmas-hat')) {
    stopChristmas();
    return;
  }
  element('brand-icon').classList.add('christmas-hat');
  element('christmas-lights').innerHTML = ['top', 'right', 'bottom', 'left'].map(edge => {
    const length = edge === 'top' || edge === 'bottom' ? innerWidth : innerHeight;
    const count = Math.min(28, Math.max(6, Math.floor(length / 56)));
    return `<div class="christmas-rail christmas-rail-${edge}">${Array.from({ length: count }, () => '<span class="christmas-bulb"></span>').join('')}</div>`;
  }).join('');
  element('christmas-lights').hidden = false;
  toast('Feliz Natal, ninja! Boas festas da Ninjas Promotions.', 8000);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    element('christmas-snow').innerHTML = Array.from({ length: 18 }, () => `<span class="christmas-flake">${icon('snowflake')}</span>`).join('');
    element('christmas-snow').hidden = false;
    icons();
  }
  christmasTimer = setTimeout(stopChristmas, 12000);
}

function filteredProducts() {
  const terms = normalizeSearch(element('search').value).split(' ').filter(Boolean);
  const maximum = element('max-price').value === '' ? Infinity : Number(element('max-price').value);
  const minimum = Number(element('min-discount').value);
  const tag = element('tag').value;
  return sortProducts((state.favorites ? saved : state.products).filter(product => {
    const text = normalizeSearch(`${product.title} ${product.description || ''}`);
    const compactText = text.replace(/ /g, '');
    return terms.every(term => text.includes(term) || compactText.includes(term))
      && product.price <= maximum && product.discount >= minimum
      && (!tag || product.tags?.includes(tag))
      && (!element('hide-expired').checked || !product.expired);
  }), element('sort').value);
}

function imageUrl(product) {
  if (product.local && typeof product.image === 'string') return `./${product.image}`;
  return product.image ? `./api/image?path=${encodeURIComponent(product.image)}` : './icon.png';
}

function renderCard(product) {
  const isSaved = saved.some(item => item.id === product.id);
  const priced = Number.isFinite(product.price);
  const [actionIcon, actionLabel] = product.local ? ['phone', 'Telefonar Pyrex'] : ['arrow-up-right', 'Comprar na loja'];
  return `<article class="product" data-id="${escape(product.id)}">
    ${product.discount ? `<span class="discount">-${escape(product.discount)}%</span>` : ''}
    <button class="icon-button save-button ${isSaved ? 'saved' : ''}" data-save="${escape(product.id)}" title="${isSaved ? 'Remover dos guardados' : 'Guardar produto'}" aria-label="${isSaved ? 'Remover dos guardados' : 'Guardar produto'}: ${escape(product.title)}" aria-pressed="${isSaved}">${icon('bookmark')}</button>
    <button class="product-media" data-details="${escape(product.id)}" aria-label="${product.local ? 'Ver detalhes' : 'Comprar na loja'}: ${escape(product.title)}"><img src="${escape(imageUrl(product))}" alt="${escape(product.title)}" loading="lazy" width="200" height="160"></button>
    <div class="product-body"><h2 class="product-title" title="${escape(product.title)}"><button class="title-button" data-details="${escape(product.id)}">${escape(product.title)}</button></h2>
    ${priced ? `<div class="price-row"><span class="price">${escape(currency(product.price))}</span>${product.originalPrice ? `<del class="original">${escape(currency(product.originalPrice))}</del>` : ''}</div>
    <p class="saving">${product.saving > 0 ? `Poupa ${escape(currency(product.saving))}` : ''}</p>` : ''}
    ${product.expired ? '<span class="tag-label expired-label">Expirado</span>' : product.tags?.length ? `<span class="tag-label">${escape(product.tags[0])}</span>` : ''}
    <div class="product-footer"><span class="activity">${escape(product.activity)}</span><div class="product-actions"><button class="icon-button" data-details="${escape(product.id)}" title="Ver detalhes" aria-label="Ver detalhes: ${escape(product.title)}">${icon('scan-eye')}</button><button class="icon-button" data-details="${escape(product.id)}" title="${actionLabel}" aria-label="${actionLabel}: ${escape(product.title)}">${icon(actionIcon)}</button></div></div></div>
  </article>`;
}

function render() {
  const category = state.meta.categories.find(item => item.id === state.category);
  element('heading').textContent = state.favorites ? 'Guardados' : state.category === 'promocoes' ? 'Todas as promo\u00e7\u00f5es' : category?.label || 'Promo\u00e7\u00f5es';
  const products = filteredProducts();
  const globalSearch = !state.favorites && state.category === 'promocoes';
  element('search').setAttribute('aria-label', globalSearch ? 'Pesquisar em todas as categorias' : 'Pesquisar produtos carregados');
  element('search').placeholder = globalSearch ? 'Pesquisar em todas as categorias' : 'Pesquisar produtos carregados';
  element('products').className = `products ${state.view === 'list' ? 'list' : ''}`;
  element('products').setAttribute('aria-busy', String(state.loading));
  element('products').innerHTML = state.loading && !state.products.length && !state.favorites
    ? Array.from({ length: 8 }, () => '<div class="skeleton" aria-hidden="true"></div>').join('')
    : products.length ? products.map(renderCard).join('') : `<div class="empty">${icon(state.favorites ? 'bookmark' : 'search-x')}<div>${state.favorites ? 'Nenhum produto guardado com estes filtros.' : globalSearch && state.query ? 'Nenhum produto encontrado na pesquisa.' : 'Nenhum produto encontrado nos resultados carregados.'}</div></div>`;
  element('count').textContent = state.favorites
    ? `${number(products.length)} guardados`
    : `${number(products.length)} vis\u00edveis / ${number(state.products.length)} carregados / ${number(state.total)} ${globalSearch && state.query ? 'resultados' : 'dispon\u00edveis'}`;
  element('updated').textContent = state.favorites ? 'Pre\u00e7os guardados na data de sele\u00e7\u00e3o' : state.fetchedAt ? `Consultado \u00e0s ${new Date(state.fetchedAt).toLocaleTimeString('pt-PT', { hour: '2-digit', minute: '2-digit' })}` : '';
  element('status').hidden = !state.error && !state.stale;
  element('status').className = `status ${state.error ? 'error' : ''}`;
  element('status').textContent = state.error || 'Fonte indispon\u00edvel. A mostrar a \u00faltima consulta em cache.';
  element('connection').textContent = state.loading ? globalSearch && state.query ? 'A pesquisar' : 'A atualizar' : state.error || state.stale ? 'Sem atualiza\u00e7\u00e3o' : 'Radar ativo';
  element('connection').className = `connection ${state.error || state.stale ? 'error' : state.loading ? '' : 'live'}`;
  element('load-more').hidden = state.favorites || !state.hasMore;
  element('load-more').disabled = state.loading;
  element('refresh').disabled = state.loading;
  element('favorite-count').textContent = saved.length;
  for (const [id, selected] of [['all-tab', !state.favorites], ['favorites-tab', state.favorites], ['grid-view', state.view === 'grid'], ['list-view', state.view === 'list']]) {
    element(id).setAttribute('aria-pressed', String(selected));
    element(id).classList.toggle(id.endsWith('tab') ? 'active' : 'selected', selected);
  }
  document.querySelectorAll('[data-category]').forEach(button => {
    const selected = button.dataset.category === state.category && !state.favorites;
    button.classList.toggle('active', selected);
    button.setAttribute('aria-current', selected ? 'page' : 'false');
  });
  icons();
}

function updateTags() {
  const previous = element('tag').value;
  const tags = [...new Set((state.favorites ? saved : state.products).flatMap(product => product.tags || []))].sort();
  element('tag').innerHTML = '<option value="">Todas as etiquetas</option>' + tags.map(tag => `<option value="${escape(tag)}">${escape(tag)}</option>`).join('');
  element('tag').value = tags.includes(previous) ? previous : '';
}

function searchInput() {
  if (state.favorites || state.category !== 'promocoes') {
    render();
    return;
  }
  clearTimeout(searchTimer);
  controller?.abort();
  controller = null;
  Object.assign(state, { query: element('search').value.trim(), products: [], page: 0, total: 0, hasMore: false, loading: true, error: '', stale: false, fetchedAt: null });
  render();
  searchTimer = setTimeout(() => load(true), 350);
}

async function load(reset = false) {
  clearTimeout(searchTimer);
  searchTimer = null;
  controller?.abort();
  const current = new AbortController();
  controller = current;
  state.loading = true;
  state.error = '';
  const query = state.category === 'promocoes' ? element('search').value.trim() : '';
  if (query !== state.query) reset = true;
  state.query = query;
  if (reset) {
    state.products = []; state.page = 0; state.total = 0; state.hasMore = false; state.fetchedAt = null; state.stale = false;
  }
  render();
  try {
    const params = new URLSearchParams({ category: state.category, page: state.page + 1 });
    if (query) params.set('q', query);
    const response = await fetch(`./api/promotions?${params}`, { signal: current.signal });
    if (!response.ok) throw new Error('Nao foi possivel consultar a fonte.');
    const data = await response.json();
    if (controller !== current) return;
    const byId = new Map(state.products.map(product => [product.id, product]));
    data.products.forEach(product => byId.set(product.id, product));
    state.products = [...byId.values()];
    Object.assign(state, { page: data.page, total: data.total, hasMore: data.hasMore, stale: state.stale || data.stale, fetchedAt: data.fetchedAt });
    updateTags();
  } catch (error) {
    if (controller === current && error.name !== 'AbortError') state.error = 'N\u00e3o foi poss\u00edvel obter as promo\u00e7\u00f5es. Tente atualizar novamente.';
  } finally {
    if (controller === current) { state.loading = false; render(); }
  }
}

function chooseCategory(category) {
  state.category = category;
  state.favorites = false;
  element('category-select').value = category;
  element('search').value = '';
  element('tag').value = '';
  load(true);
}

function toggleSave(id) {
  const product = [...state.products, ...saved].find(item => item.id === id);
  if (!product) return;
  const exists = saved.some(item => item.id === id);
  if (!exists && saved.length >= 500) return toast('Limite de 500 produtos guardados.');
  const next = exists ? saved.filter(item => item.id !== id) : [...saved, { ...product, savedAt: new Date().toISOString() }];
  try { localStorage.setItem('ninjas.saved.v1', JSON.stringify(next)); } catch { return toast('N\u00e3o foi poss\u00edvel guardar neste navegador.'); }
  saved = next;
  if (state.favorites) updateTags();
  render();
  toast(exists ? 'Produto removido dos guardados.' : 'Produto guardado.');
}

async function showDetails(id) {
  const product = [...state.products, ...saved].find(item => item.id === id);
  if (!product) return;
  purchaseController?.abort();
  const current = new AbortController();
  purchaseController = current;
  if (product.local) {
    element('details-content').innerHTML = `<img class="detail-image" src="${escape(imageUrl(product))}" alt="${escape(product.title)}"><h2 class="detail-title" id="detail-title">${escape(product.title)}</h2><p class="phone-note">${icon('phone')}Telefonar Pyrex</p>`;
    element('details').setAttribute('aria-labelledby', 'detail-title');
    if (!element('details').open) element('details').showModal();
    icons();
    return;
  }
  element('details-content').innerHTML = `<img class="detail-image" src="${escape(imageUrl(product))}" alt="${escape(product.title)}"><h2 class="detail-title" id="detail-title">${escape(product.title)}</h2><div class="price-row"><span class="price">${escape(currency(product.price))}</span>${product.originalPrice ? `<del class="original">${escape(currency(product.originalPrice))}</del>` : ''}</div><p class="detail-description">${escape(product.description)}</p>${product.tags?.length ? `<p class="detail-description">${product.tags.map(escape).join(' / ')}</p>` : ''}<p class="detail-note">${escape(product.activity)}${product.expired ? ' / Expirado' : ''}</p><div id="purchase-action" class="purchase-action" aria-live="polite" aria-busy="true"><button class="primary-button" disabled>${icon('loader-circle')}A preparar compra...</button></div><p class="detail-note">Confirme o pre\u00e7o final, portes e condi\u00e7\u00f5es na loja. Podem existir cup\u00f5es ou requisitos de compra.</p>`;
  element('details').setAttribute('aria-labelledby', 'detail-title');
  if (!element('details').open) element('details').showModal();
  icons();
  try {
    if (!/^[a-zA-Z0-9_-]{1,300}$/.test(id)) throw new Error('Invalid product ID');
    const params = new URLSearchParams({ id });
    const response = await fetch(`./api/purchase-link?${params}`, {
      credentials: 'same-origin', signal: current.signal, redirect: 'error',
    });
    if (!response.ok) throw new Error('Purchase link unavailable');
    const data = await response.json();
    const destination = new URL(data.url);
    if (destination.protocol !== 'https:' || destination.origin === location.origin
      || destination.hostname === 'www.dezcontos.pt' || destination.username || destination.password) {
      throw new Error('Invalid merchant URL');
    }
    if (purchaseController !== current || !element('details').open) return;
    element('purchase-action').setAttribute('aria-busy', 'false');
    element('purchase-action').innerHTML = `<a class="primary-button" href="${escape(destination.href)}" target="_blank" rel="noopener noreferrer">${icon('external-link')}Comprar na loja</a>`;
    icons();
  } catch (error) {
    if (current.signal.aborted || purchaseController !== current || !element('details').open) return;
    element('purchase-action').setAttribute('aria-busy', 'false');
    element('purchase-action').innerHTML = `<p class="detail-note" role="alert">N\u00e3o foi poss\u00edvel preparar o link da loja. Tente novamente.</p><button class="primary-button" data-details="${escape(id)}">${icon('refresh-cw')}Tentar novamente</button>`;
    icons();
  }
}

async function init() {
  try {
    const response = await fetch('./api/meta');
    if (!response.ok) throw new Error('Metadata unavailable');
    state.meta = await response.json();
    element('categories').innerHTML = state.meta.categories.map(category => `<button class="category-button" data-category="${escape(category.id)}">${icon(category.icon)}<span>${escape(category.label)}</span></button>`).join('');
    element('category-select').innerHTML = state.meta.categories.map(category => `<option value="${escape(category.id)}">${escape(category.label)}</option>`).join('');
    element('sort').innerHTML = state.meta.sorts.map(sort => `<option value="${escape(sort.id)}">${escape(sort.label)}</option>`).join('');
    await load(true);
  } catch {
    state.error = 'N\u00e3o foi poss\u00edvel iniciar a app. Tente atualizar novamente.';
    state.loading = false;
    render();
  }
}

document.addEventListener('click', event => {
  const category = event.target.closest('[data-category]');
  const save = event.target.closest('[data-save]');
  const details = event.target.closest('[data-details]');
  if (category) chooseCategory(category.dataset.category);
  if (save) toggleSave(save.dataset.save);
  if (details) showDetails(details.dataset.details);
});
element('products').addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement) {
    event.target.replaceWith(Object.assign(document.createElement('span'), { className: 'missing', textContent: 'Imagem indispon\u00edvel' }));
  }
}, true);
element('category-select').addEventListener('change', event => chooseCategory(event.target.value));
element('refresh').addEventListener('click', () => state.meta.categories.length ? load(true) : init());
element('load-more').addEventListener('click', () => load());
element('all-tab').addEventListener('click', () => {
  state.favorites = false;
  updateTags();
  if (state.category === 'promocoes' && (state.page === 0 || state.query !== element('search').value.trim())) load(true);
  else render();
});
element('favorites-tab').addEventListener('click', () => {
  clearTimeout(searchTimer);
  searchTimer = null;
  controller?.abort();
  controller = null;
  state.loading = false;
  state.favorites = true;
  updateTags();
  render();
});
element('search').addEventListener('input', searchInput);
for (const id of ['max-price', 'min-discount', 'tag', 'hide-expired', 'sort']) element(id).addEventListener('input', render);
element('filters').addEventListener('submit', event => event.preventDefault());
element('clear').addEventListener('click', () => {
  element('filters').reset(); element('search').value = ''; element('sort').value = 'recent';
  if (!state.favorites && state.category === 'promocoes' && (state.query || state.loading)) load(true);
  else render();
});
for (const view of ['grid', 'list']) element(`${view}-view`).addEventListener('click', () => { state.view = view; render(); });
element('brand-icon').addEventListener('click', christmasClick);
document.addEventListener('keydown', event => { if (event.key === 'Escape') stopChristmas(); });
element('close-details').addEventListener('click', () => element('details').close());
element('details').addEventListener('close', () => purchaseController?.abort());
element('details').addEventListener('click', event => { if (event.target === element('details')) element('details').close(); });
setInterval(() => { if (!document.hidden && !state.loading && !state.favorites) load(true); }, 300000);
icons();
init();