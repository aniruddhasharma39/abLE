import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';

function SearchCardImage({ url, altText }: { url: string; altText: string }) {
  const [failed, setFailed] = useState(false);
  if (failed || !url) {
    return (
      <div className="img-placeholder" role="img" aria-label={altText}>
        {altText}
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={altText}
      className="portfolio-thumb"
      onError={() => setFailed(true)}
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

  // Controlled form state initialized from URL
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

  const currentPage = results?.page ?? Number(searchParams.get('page') ?? 1);
  const totalPages = results?.totalPages ?? 1;

  const pageHref = (targetPage: number) => {
    const p = new URLSearchParams(searchParams);
    p.set('page', String(targetPage));
    return `/search?${p.toString()}`;
  };

  return (
    <section aria-labelledby="search-heading">
      <h1 id="search-heading">{t('search.heading')}</h1>

      <form className="search-filter-card" onSubmit={handleSubmit} role="search">
        <div className="search-filter-grid">
        <div className="field">
          <label htmlFor="srch-q">{t('search.queryLabel')}</label>
          <input id="srch-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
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
          <input id="srch-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="srch-state">{t('search.stateLabel')}</label>
          <input id="srch-state" type="text" value={state} onChange={(e) => setState(e.target.value)} />
        </div>
        <div className="checkbox-field">
          <input id="srch-bulk" type="checkbox" checked={corporateBulk} onChange={(e) => setCorporateBulk(e.target.checked)} />
          <label htmlFor="srch-bulk">{t('search.corporateBulk')}</label>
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
          <label htmlFor="srch-min">{t('search.minPrice')}</label>
          <input id="srch-min" type="number" min={0} value={minPrice} onChange={(e) => setMinPrice(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="srch-max">{t('search.maxPrice')}</label>
          <input id="srch-max" type="number" min={0} value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} />
        </div>
        <div className="checkbox-field">
          <input id="srch-masked-inc" type="checkbox" checked={includeMasked} onChange={(e) => setIncludeMasked(e.target.checked)} />
          <label htmlFor="srch-masked-inc">{t('search.includeMasked')}</label>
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
          {!userCity.trim() && (
            <div style={{ marginTop: '6px' }}>
              <small>{t('search.nearestDisabledHint')}</small>{' '}
              <button type="button" onClick={handleEnableLocation}>
                {t('search.enableLocationBtn')}
              </button>
            </div>
          )}
        </div>
        <div className="search-filter-actions">
          <div className="nav-links">
            <button type="submit">{t('search.submitBtn')}</button>
            <button type="button" onClick={handleClear}>
              {t('search.clearBtn')}
            </button>
          </div>
        </div>
        </div>
      </form>

      {errorMsg && (
        <div className="error-summary" role="alert" style={{ marginTop: '16px' }}>
          <p>{errorMsg}</p>
        </div>
      )}

      <div aria-live="polite" style={{ marginTop: '20px' }}>
        <h2 id="search-results-heading" ref={resultsHeadingRef} tabIndex={-1}>
          {loading
            ? t('app.loading')
            : t('search.resultsCount', {
                count: results?.totalCount ?? 0,
                page: currentPage,
                totalPages,
              })}
        </h2>
      </div>

      {!loading && results && results.items.length === 0 && (
        <div className="card" style={{ marginTop: '12px' }}>
          <h3>{t('search.zeroHeading')}</h3>
          {results.suggestions && (
            <>
              <p>{results.suggestions.message}</p>
              <div className="nav-links">
                {results.suggestions.categories.map((cat) => (
                  <button
                    key={cat.categoryId}
                    type="button"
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
          <div style={{ marginTop: '12px' }}>
            <button type="button" disabled>
              {t('search.generalInquiryBtn')}
            </button>
            <p><small>{t('search.generalInquiryNote')}</small></p>
          </div>
        </div>
      )}

      {!loading && results && results.items.length > 0 && (
        <div className="card-grid" style={{ marginTop: '12px' }}>
          {results.items.map((item) => (
            <article key={item.listingId} className="card">
              {item.firstImage && (
                <SearchCardImage url={item.firstImage.url} altText={item.firstImage.altText} />
              )}
              <h3>
                <Link to={`/l/${item.listingId}`}>{item.title}</Link>
              </h3>
              <p>
                {i18n.language === 'hi' ? item.categoryNameHi : item.categoryNameEn} · {item.city}, {item.state}
              </p>
              <p>{item.headline}</p>
              <p><strong>{item.priceLabel}</strong></p>
              {item.isLimitedCard ? (
                <p>
                  <Link to="/login">{t('publicProfile.loginToView')}</Link>
                </p>
              ) : (
                item.sellerSlug && (
                  <p>
                    <Link to={`/s/${item.sellerSlug}`}>{item.sellerName}</Link>
                  </p>
                )
              )}
            </article>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <nav aria-label="Pagination" className="nav-links" style={{ marginTop: '20px' }}>
          {currentPage > 1 && (
            <Link
              to={pageHref(currentPage - 1)}
              onClick={() => setPageChanged(true)}
            >
              {t('search.prevPage')}
            </Link>
          )}
          {currentPage < totalPages && (
            <Link
              to={pageHref(currentPage + 1)}
              onClick={() => setPageChanged(true)}
            >
              {t('search.nextPage')}
            </Link>
          )}
        </nav>
      )}
    </section>
  );
}
