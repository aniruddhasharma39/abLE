import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AuthImage } from '../components/AuthImage';
import { ChevronIcon, FilterSlidersIcon, SearchLoupeIcon, SortArrowsIcon } from '../components/Icons';

const TILE_COLORS = ['#9fd8e6', '#ffd488', '#c9b8f5', '#f5b39a', '#a6e3b4'];

function SearchCardImage({ url, altText, eager }: { url: string; altText: string; eager?: boolean }) {
  return (
    <AuthImage
      src={url}
      alt={altText}
      loading={eager ? 'eager' : 'lazy'}
      className="tile-photo"
    />
  );
}

interface CategoryOption {
  categoryId: string;
  type: 'PRODUCT' | 'SERVICE';
  nameEn: string;
  nameHi: string;
}

interface SearchCard {
  listingId: string;
  sellerId: string;
  type?: 'PRODUCT' | 'SERVICE';
  title: string;
  categoryNameEn: string;
  categoryNameHi: string;
  sellerName: string;
  sellerSlug: string | null;
  headline: string;
  city: string;
  state: string;
  availabilityStatus?: string;
  corporateBulkAvailable?: boolean;
  priceMode: string;
  priceLabel: string;
  firstImage: { url: string; altText: string } | null;
  isLimitedCard: boolean;
  loginPromptRequired?: boolean;
}

interface SearchResponse {
  items: SearchCard[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
  nearestEnabled: boolean;
  suggestions?: {
    message: string;
    categories: Array<{ categoryId: string; nameEn: string; nameHi: string; type: string }>;
  };
}

export default function SearchPage() {
  const { t, i18n } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(() =>
    Boolean(
      searchParams.get('type') ||
        searchParams.get('city') ||
        searchParams.get('state') ||
        searchParams.get('corporateBulk') ||
        searchParams.get('priceMode') ||
        searchParams.get('minPrice') ||
        searchParams.get('maxPrice') ||
        searchParams.get('includeMasked') ||
        searchParams.get('availability') ||
        (searchParams.get('sort') && searchParams.get('sort') !== 'relevance'),
    ),
  );

  const [q, setQ] = useState(searchParams.get('q') ?? '');
  const [type, setType] = useState(searchParams.get('type') ?? '');
  const [categoryId, setCategoryId] = useState(searchParams.get('categoryId') ?? '');
  const [city, setCity] = useState(searchParams.get('city') ?? '');
  const [state, setState] = useState(searchParams.get('state') ?? '');
  const [corporateBulk, setCorporateBulk] = useState(searchParams.get('corporateBulk') === 'true');
  const [priceMode, setPriceMode] = useState(searchParams.get('priceMode') ?? '');
  const [minPrice, setMinPrice] = useState(searchParams.get('minPrice') ?? '');
  const [maxPrice, setMaxPrice] = useState(searchParams.get('maxPrice') ?? '');
  const [includeMasked, setIncludeMasked] = useState(searchParams.get('includeMasked') === 'true');
  const [availability, setAvailability] = useState(searchParams.get('availability') ?? '');
  const [sort, setSort] = useState(searchParams.get('sort') ?? 'relevance');
  const [userCity, setUserCity] = useState(searchParams.get('userCity') ?? '');
  const [pageChanged, setPageChanged] = useState(false);

  useEffect(() => {
    void apiFetch<{ categories: CategoryOption[] }>('/categories')
      .then((res) => setCategories(res.categories))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    setErrorMsg('');
    const token = window.localStorage.getItem('divyang_token');
    const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
    const qs = searchParams.toString();
    void apiFetch<SearchResponse>(`/search${qs ? `?${qs}` : ''}`, { headers })
      .then((res) => {
        setResults(res);
        if (pageChanged) {
          setTimeout(() => resultsHeadingRef.current?.focus(), 0);
          setPageChanged(false);
        }
      })
      .catch((err) => setErrorMsg(err instanceof Error ? err.message : 'Search failed'))
      .finally(() => setLoading(false));
  }, [searchParams, pageChanged]);

  const applyParams = (overrides?: Record<string, string | undefined>, isPageNav = false) => {
    const next = new URLSearchParams();
    const values: Record<string, string | undefined> = {
      q: q.trim() || undefined,
      type: type || undefined,
      categoryId: categoryId || undefined,
      city: city.trim() || undefined,
      state: state.trim() || undefined,
      corporateBulk: corporateBulk ? 'true' : undefined,
      priceMode: priceMode || undefined,
      minPrice: minPrice.trim() || undefined,
      maxPrice: maxPrice.trim() || undefined,
      includeMasked: includeMasked ? 'true' : undefined,
      availability: availability || undefined,
      sort: sort && sort !== 'relevance' ? sort : undefined,
      userCity: userCity.trim() || undefined,
      page: '1',
      ...overrides,
    };
    for (const [k, v] of Object.entries(values)) {
      if (v) next.set(k, v);
    }
    if (isPageNav) setPageChanged(true);
    setSearchParams(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyParams({ page: '1' }, false);
  };

  const handleClear = () => {
    setQ('');
    setType('');
    setCategoryId('');
    setCity('');
    setState('');
    setCorporateBulk(false);
    setPriceMode('');
    setMinPrice('');
    setMaxPrice('');
    setIncludeMasked(false);
    setAvailability('');
    setSort('relevance');
    setSearchParams(new URLSearchParams());
  };

  const handleEnableLocation = () => {
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        () => {
          const detected = city.trim() || 'Jaipur';
          setUserCity(detected);
          applyParams({ userCity: detected, sort: 'nearest', page: '1' });
        },
        () => {
          const fallback = city.trim() || 'Jaipur';
          setUserCity(fallback);
          applyParams({ userCity: fallback, sort: 'nearest', page: '1' });
        },
      );
    } else {
      const fallback = city.trim() || 'Jaipur';
      setUserCity(fallback);
      applyParams({ userCity: fallback, sort: 'nearest', page: '1' });
    }
  };

  const activeFilterCount = [
    type,
    city.trim(),
    state.trim(),
    priceMode,
    minPrice.trim(),
    maxPrice.trim(),
    availability,
    corporateBulk ? '1' : '',
    includeMasked ? '1' : '',
    sort && sort !== 'relevance' ? sort : '',
  ].filter(Boolean).length;

  const currentPage = results?.page ?? Number(searchParams.get('page') ?? 1);
  const totalPages = results?.totalPages ?? 1;

  const pageHref = (targetPage: number) => {
    const p = new URLSearchParams(searchParams);
    p.set('page', String(targetPage));
    return `/search?${p.toString()}`;
  };

  return (
    <section aria-labelledby="search-heading">
      <h1 id="search-heading" className="search-shell-heading">
        {t('search.heading')}
      </h1>

      <form onSubmit={handleSubmit} role="search">
        <div className="search-unified-bar">
          <div className="search-pill">
            <SearchLoupeIcon />
            <label htmlFor="srch-q" className="skip-link">
              {t('search.queryLabel')}
            </label>
            <input
              id="srch-q"
              type="search"
              placeholder={t('search.searchPlaceholder')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          <div className="search-unified-actions">
            <select
              aria-label={t('catalogue.categoryLabel')}
              className="search-unified-select"
              value={categoryId}
              onChange={(e) => {
                const next = e.target.value;
                setCategoryId(next);
                applyParams({ categoryId: next || undefined, page: '1' });
              }}
            >
              <option value="">{t('search.allCategories')}</option>
              {categories.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {i18n.language === 'hi' ? c.nameHi : c.nameEn}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="chip filter-toggle-btn"
              aria-expanded={filtersOpen}
              aria-controls="search-filters-panel"
              onClick={() => setFiltersOpen((p) => !p)}
            >
              <FilterSlidersIcon />
              <SortArrowsIcon />
              <span>{t('search.toggleFilters')}</span>
              {activeFilterCount > 0 && <span className="filter-count-pill">{activeFilterCount}</span>}
              <ChevronIcon expanded={filtersOpen} />
            </button>
          </div>
          <button type="submit" className="btn search-submit-btn">
            {t('search.submitBtn')}
          </button>
        </div>

        <div className="chips" role="group" aria-label={t('catalogue.categoryLabel')}>
          <button
            type="button"
            className="chip"
            aria-pressed={categoryId === ''}
            onClick={() => {
              setCategoryId('');
              applyParams({ categoryId: undefined, page: '1' });
            }}
          >
            {t('search.allCategories')}
          </button>
          {categories.map((c) => (
            <button
              key={c.categoryId}
              type="button"
              className="chip"
              aria-pressed={categoryId === c.categoryId}
              onClick={() => {
                setCategoryId(c.categoryId);
                applyParams({ categoryId: c.categoryId, page: '1' });
              }}
            >
              {i18n.language === 'hi' ? c.nameHi : c.nameEn}
            </button>
          ))}
        </div>

        {filtersOpen && (
          <div id="search-filters-panel" className="search-filter-card">
            <div className="filter-drawer-head">
              <div className="filter-drawer-title">
                <FilterSlidersIcon />
                <SortArrowsIcon />
                <span>{t('search.toggleFilters')}</span>
                {activeFilterCount > 0 && (
                  <span className="badge filter-active-badge">
                    {t('search.activeCount', { count: activeFilterCount })}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="chip filter-collapse-btn"
                aria-label={t('search.hideFilters')}
                onClick={() => setFiltersOpen(false)}
              >
                <ChevronIcon expanded />
                <span>{t('search.hideFilters')}</span>
              </button>
            </div>

            <div className="search-filter-grid">
              <div className="field">
                <label htmlFor="srch-type">{t('catalogue.typeLabel')}</label>
                <select id="srch-type" value={type} onChange={(e) => setType(e.target.value)}>
                  <option value="">{t('search.allTypes')}</option>
                  <option value="PRODUCT">{t('catalogue.typeProduct')}</option>
                  <option value="SERVICE">{t('catalogue.typeService')}</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="srch-cat">{t('catalogue.categoryLabel')}</label>
                <select id="srch-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">{t('search.allCategories')}</option>
                  {categories.map((c) => (
                    <option key={c.categoryId} value={c.categoryId}>
                      {i18n.language === 'hi' ? c.nameHi : c.nameEn}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="srch-city">{t('search.cityLabel')}</label>
                <input id="srch-city" type="text" placeholder="Jaipur, Kochi..." value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="srch-state">{t('search.stateLabel')}</label>
                <input id="srch-state" type="text" placeholder="Rajasthan..." value={state} onChange={(e) => setState(e.target.value)} />
              </div>
              <div className="field">
                <label htmlFor="srch-pmode">{t('catalogue.priceModeLabel')}</label>
                <select id="srch-pmode" value={priceMode} onChange={(e) => setPriceMode(e.target.value)}>
                  <option value="">{t('search.allPriceModes')}</option>
                  <option value="PUBLIC_FIXED">{t('catalogue.priceFixed')}</option>
                  <option value="STARTING_FROM_RANGE">{t('catalogue.priceRange')}</option>
                  <option value="MASKED">{t('catalogue.priceMasked')}</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="srch-min">{t('search.priceRangeLabel')}</label>
                <div className="filter-price-pair">
                  <input
                    id="srch-min"
                    type="number"
                    min={0}
                    aria-label={t('search.minPrice')}
                    placeholder={t('search.minShort')}
                    value={minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                  />
                  <span className="filter-price-sep" aria-hidden="true">–</span>
                  <input
                    id="srch-max"
                    type="number"
                    min={0}
                    aria-label={t('search.maxPrice')}
                    placeholder={t('search.maxShort')}
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="srch-avail">{t('profile.availability')}</label>
                <select id="srch-avail" value={availability} onChange={(e) => setAvailability(e.target.value)}>
                  <option value="">{t('search.allAvailability')}</option>
                  <option value="AVAILABLE">{t('profile.avail_AVAILABLE')}</option>
                  <option value="LIMITED">{t('profile.avail_LIMITED')}</option>
                  <option value="NOT_TAKING_ORDERS">{t('profile.avail_NOT_TAKING_ORDERS')}</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="srch-sort">{t('search.sortLabel')}</label>
                <select id="srch-sort" value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="relevance">{t('search.sortRelevance')}</option>
                  <option value="newest">{t('search.sortNewest')}</option>
                  <option value="nearest" disabled={!userCity.trim()}>
                    {t('search.sortNearest')}
                  </option>
                  <option value="recent_active">{t('search.sortRecentActive')}</option>
                </select>
              </div>
            </div>

            <div className="search-filter-toggles">
              {!userCity.trim() && (
                <button type="button" className="filter-pill-toggle" onClick={handleEnableLocation}>
                  {t('search.enableLocationBtn')}
                </button>
              )}
              <label className="filter-pill-toggle">
                <input id="srch-bulk" type="checkbox" checked={corporateBulk} onChange={(e) => setCorporateBulk(e.target.checked)} />
                <span>{t('search.corporateBulk')}</span>
              </label>
              <label className="filter-pill-toggle">
                <input id="srch-masked-inc" type="checkbox" checked={includeMasked} onChange={(e) => setIncludeMasked(e.target.checked)} />
                <span>{t('search.includeMasked')}</span>
              </label>
            </div>

            <div className="search-filter-footer">
              <button type="button" className="btn-ghost" onClick={handleClear}>
                Clear all
              </button>
              <button type="submit" className="btn">
                {t('search.applyBtn')}
              </button>
            </div>
          </div>
        )}
      </form>

      {errorMsg && (
        <div className="error-summary" role="alert" style={{ marginTop: '16px' }}>
          <p>{errorMsg}</p>
        </div>
      )}

      <div aria-live="polite" style={{ marginTop: '16px' }}>
        <h2 id="search-results-heading" ref={resultsHeadingRef} tabIndex={-1} style={{ margin: '12px 0' }}>
          {loading
            ? t('app.loading')
            : t('search.resultsCount', {
                count: results?.totalCount ?? 0,
                page: currentPage,
                totalPages,
              })}
        </h2>
      </div>

      {loading && (
        <div className="skeleton-grid" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton-card">
              <div className="skeleton-shimmer skeleton-media" />
              <div className="skeleton-body">
                <div className="skeleton-shimmer skeleton-line w-75" />
                <div className="skeleton-shimmer skeleton-line w-50" />
                <div className="skeleton-shimmer skeleton-line w-35" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && results && results.items.length === 0 && (
        <div className="card" style={{ marginTop: '12px' }}>
          <h3>{t('search.zeroHeading')}</h3>
          {results.suggestions && (
            <>
              <p>{results.suggestions.message}</p>
              <div className="row">
                {results.suggestions.categories.map((cat) => (
                  <button
                    key={cat.categoryId}
                    type="button"
                    className="chip"
                    onClick={() => {
                      setCategoryId(cat.categoryId);
                      applyParams({ categoryId: cat.categoryId, q: undefined, page: '1' });
                    }}
                  >
                    {i18n.language === 'hi' ? cat.nameHi : cat.nameEn}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {!loading && results && results.items.length > 0 && (
        <div className="search-results-grid" style={{ marginTop: '16px' }}>
          {results.items.map((item, idx) => {
            const catLabel = i18n.language === 'hi' ? item.categoryNameHi : item.categoryNameEn;
            const isMaskedPrice = /request/i.test(item.priceLabel);
            return (
              <article key={item.listingId} className="result-card">
                <Link
                  to={`/l/${item.listingId}`}
                  className="result-card-media"
                  style={{
                    background: `linear-gradient(145deg, ${TILE_COLORS[idx % 5]}, ${TILE_COLORS[(idx + 2) % 5]})`,
                  }}
                >
                  {item.firstImage ? (
                    <SearchCardImage url={item.firstImage.url} altText={item.firstImage.altText || item.title} eager={idx < 8} />
                  ) : (
                    <div className="result-card-fallback" aria-hidden="true">
                      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="3" y="3" width="18" height="18" rx="2" />
                        <circle cx="9" cy="9" r="2" />
                        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                      </svg>
                    </div>
                  )}
                  <span className="result-card-badge">✓ Verified</span>
                </Link>
                <div className="result-card-body">
                  <Link to={`/l/${item.listingId}`} className="result-card-title">
                    {item.title}
                  </Link>
                  <span className="result-card-meta">
                    {catLabel} · {item.city}
                  </span>
                  <div className="result-card-price-wrap">
                    {isMaskedPrice ? (
                      <span className="result-price-pill">{item.priceLabel}</span>
                    ) : (
                      <span className="result-card-price">{item.priceLabel}</span>
                    )}
                  </div>
                  <div className="result-card-footer">
                    {item.isLimitedCard ? (
                      <Link to="/login" className="result-card-link">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="3" y="11" width="18" height="11" rx="2" />
                          <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                        </svg>
                        <span>{t('publicProfile.loginToView')}</span>
                      </Link>
                    ) : item.sellerSlug ? (
                      <Link to={`/s/${item.sellerSlug}`} className="result-card-link">
                        <span>{item.sellerName}</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    ) : (
                      <Link to={`/l/${item.listingId}`} className="result-card-link">
                        <span>View Details</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {totalPages > 1 && (
        <nav aria-label="Pagination" className="row" style={{ marginTop: '20px' }}>
          {currentPage > 1 && (
            <Link to={pageHref(currentPage - 1)} className="chip" onClick={() => setPageChanged(true)}>
              {t('search.prevPage')}
            </Link>
          )}
          {currentPage < totalPages && (
            <Link to={pageHref(currentPage + 1)} className="chip" onClick={() => setPageChanged(true)}>
              {t('search.nextPage')}
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}
