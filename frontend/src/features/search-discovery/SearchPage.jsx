import { useEffect, useRef, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link, useSearchParams } from 'react-router';
import { Button } from 'react-aria-components';
import {
  AVAILABILITY_STATUS,
  LIMITS,
  LISTING_TYPES,
  PRICE_MODES,
  SEARCH_SORT_OPTIONS,
} from '@divyang/shared';
import { catalogueApi, resolveMediaSrc } from '../profile-catalogue/api.js';
import { searchApi } from './api.js';

export function SearchPage({ session, locale = 'en' }) {
  const intl = useIntl();
  const [searchParams, setSearchParams] = useSearchParams();
  const resultsHeadingRef = useRef(null);
  const pageChangedRef = useRef(false);

  const [categories, setCategories] = useState([]);
  const [data, setData] = useState({
    items: [],
    totalCount: 0,
    page: 1,
    pageSize: LIMITS.SEARCH_PAGE_SIZE,
    totalPages: 0,
    isGuest: !session?.accessToken,
    guestPrompt: null,
  });
  const [loading, setLoading] = useState(false);

  // Controlled form state synced with URL parameters (FR-SRCH-02).
  const [q, setQ] = useState(searchParams.get('q') || '');
  const [type, setType] = useState(searchParams.get('type') || '');
  const [categorySlug, setCategorySlug] = useState(searchParams.get('categorySlug') || '');
  const [city, setCity] = useState(searchParams.get('city') || '');
  const [stateName, setStateName] = useState(searchParams.get('state') || '');
  const [availabilityStatus, setAvailabilityStatus] = useState(
    searchParams.get('availabilityStatus') || '',
  );
  const [priceMode, setPriceMode] = useState(searchParams.get('priceMode') || '');
  const [priceMin, setPriceMin] = useState(searchParams.get('priceMin') || '');
  const [priceMax, setPriceMax] = useState(searchParams.get('priceMax') || '');
  const [includeMasked, setIncludeMasked] = useState(searchParams.get('includeMasked') === 'true');
  const [corporateBulkOnly, setCorporateBulkOnly] = useState(
    searchParams.get('corporateBulkAvailable') === 'true',
  );
  const [sort, setSort] = useState(searchParams.get('sort') || SEARCH_SORT_OPTIONS.RELEVANCE);

  const currentPage = Math.max(1, Number(searchParams.get('page') || 1));

  useEffect(() => {
    let active = true;
    catalogueApi
      .listCategories()
      .then((res) => {
        if (active) setCategories(res.categories || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const queryObj = Object.fromEntries(searchParams.entries());
    searchApi
      .searchListings(queryObj, session?.accessToken || null)
      .then((res) => {
        if (!active) return;
        setData(res);
        setLoading(false);
        if (pageChangedRef.current) {
          pageChangedRef.current = false;
          resultsHeadingRef.current?.focus();
        }
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [searchParams, session?.accessToken]);

  function applyFilters(nextPage = 1) {
    setLoading(true);
    const next = new URLSearchParams();
    if (q.trim()) next.set('q', q.trim());
    if (type) next.set('type', type);
    if (categorySlug) next.set('categorySlug', categorySlug);
    if (city.trim()) next.set('city', city.trim());
    if (stateName.trim()) next.set('state', stateName.trim());
    if (availabilityStatus) next.set('availabilityStatus', availabilityStatus);
    if (priceMode) next.set('priceMode', priceMode);
    if (priceMin.trim()) next.set('priceMin', priceMin.trim());
    if (priceMax.trim()) next.set('priceMax', priceMax.trim());
    if (includeMasked) next.set('includeMasked', 'true');
    if (corporateBulkOnly) next.set('corporateBulkAvailable', 'true');
    if (sort && sort !== SEARCH_SORT_OPTIONS.RELEVANCE) next.set('sort', sort);
    if (nextPage > 1) next.set('page', String(nextPage));
    setSearchParams(next);
  }

  function handlePageChange(nextPage) {
    pageChangedRef.current = true;
    setLoading(true);
    const next = new URLSearchParams(searchParams);
    next.set('page', String(nextPage));
    setSearchParams(next);
  }

  const filteredCategories = type ? categories.filter((c) => c.type === type) : categories;

  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="search.heading" />
      </h1>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          applyFilters(1);
        }}
        className="space-y-4 rounded border border-slate-300 bg-slate-50 p-4"
      >
        <div>
          <label htmlFor="search-q" className="block font-medium">
            <FormattedMessage id="search.queryLabel" />
          </label>
          <input
            id="search-q"
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-3 py-2"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="search-type" className="block text-sm font-medium">
              <FormattedMessage id="search.typeFilterLabel" />
            </label>
            <select
              id="search-type"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setCategorySlug('');
              }}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
            >
              <option value="">{intl.formatMessage({ id: 'search.allTypes' })}</option>
              {Object.values(LISTING_TYPES).map((t) => (
                <option key={t} value={t}>
                  {intl.formatMessage({ id: `cat.type_${t}` })}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="search-category" className="block text-sm font-medium">
              <FormattedMessage id="search.categoryFilterLabel" />
            </label>
            <select
              id="search-category"
              value={categorySlug}
              onChange={(e) => setCategorySlug(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
            >
              <option value="">{intl.formatMessage({ id: 'search.allCategories' })}</option>
              {filteredCategories.map((c) => (
                <option key={c.categoryId} value={c.slug}>
                  {locale === 'hi' ? c.nameHi : c.nameEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="search-city" className="block text-sm font-medium">
              <FormattedMessage id="search.cityFilterLabel" />
            </label>
            <input
              id="search-city"
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
            />
          </div>

          <div>
            <label htmlFor="search-state" className="block text-sm font-medium">
              <FormattedMessage id="search.stateFilterLabel" />
            </label>
            <input
              id="search-state"
              type="text"
              value={stateName}
              onChange={(e) => setStateName(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-5">
          <div>
            <label htmlFor="search-availability" className="block text-sm font-medium">
              <FormattedMessage id="search.availabilityFilterLabel" />
            </label>
            <select
              id="search-availability"
              value={availabilityStatus}
              onChange={(e) => setAvailabilityStatus(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
            >
              <option value="">{intl.formatMessage({ id: 'search.allAvailability' })}</option>
              {Object.values(AVAILABILITY_STATUS).map((val) => (
                <option key={val} value={val}>
                  {intl.formatMessage({ id: `cat.avail_${val}` })}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="search-price-mode" className="block text-sm font-medium">
              <FormattedMessage id="search.priceModeFilterLabel" />
            </label>
            <select
              id="search-price-mode"
              value={priceMode}
              onChange={(e) => setPriceMode(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
            >
              <option value="">{intl.formatMessage({ id: 'search.allPriceModes' })}</option>
              {Object.values(PRICE_MODES).map((m) => (
                <option key={m} value={m}>
                  {intl.formatMessage({ id: `cat.priceMode_${m}` })}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="search-price-min" className="block text-sm font-medium">
              <FormattedMessage id="search.priceMinFilterLabel" />
            </label>
            <input
              id="search-price-min"
              type="number"
              min={0}
              value={priceMin}
              onChange={(e) => setPriceMin(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
            />
          </div>

          <div>
            <label htmlFor="search-price-max" className="block text-sm font-medium">
              <FormattedMessage id="search.priceMaxFilterLabel" />
            </label>
            <input
              id="search-price-max"
              type="number"
              min={0}
              value={priceMax}
              onChange={(e) => setPriceMax(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
            />
          </div>

          <div>
            <label htmlFor="search-sort" className="block text-sm font-medium">
              <FormattedMessage id="search.sortLabel" />
            </label>
            <select
              id="search-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 bg-white px-2 py-2"
            >
              {Object.values(SEARCH_SORT_OPTIONS).map((s) => (
                <option key={s} value={s}>
                  {intl.formatMessage({ id: `search.sort_${s}` })}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-6">
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={includeMasked}
              onChange={(e) => setIncludeMasked(e.target.checked)}
            />
            <FormattedMessage id="search.includeMaskedLabel" />
          </label>
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={corporateBulkOnly}
              onChange={(e) => setCorporateBulkOnly(e.target.checked)}
            />
            <FormattedMessage id="search.corporateBulkFilterLabel" />
          </label>
        </div>

        <Button
          type="submit"
          isDisabled={loading}
          className="inline-flex min-h-11 items-center rounded bg-slate-900 px-5 py-2 font-medium text-white"
        >
          <FormattedMessage id="search.submitButton" />
        </Button>
      </form>

      <h2
        ref={resultsHeadingRef}
        tabIndex={-1}
        className="text-xl font-semibold focus:outline focus:outline-2 focus:outline-slate-900"
      >
        <FormattedMessage id="search.resultsCount" values={{ count: data.totalCount }} />
      </h2>

      {data.isGuest ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-slate-300 bg-slate-50 p-4">
          <p className="text-sm text-slate-800">
            <FormattedMessage id="search.guestLoginPrompt" />
          </p>
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            <FormattedMessage id="search.guestCtaLink" />
          </Link>
        </div>
      ) : null}

      {data.items.length === 0 ? (
        <p className="rounded border border-slate-200 p-4 text-slate-700" role="status">
          <FormattedMessage id="search.noResultsHint" />
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {data.items.map((item) => (
            <li key={item.listingId} className="space-y-2 rounded border border-slate-300 p-4">
              {item.firstImage ? (
                <img
                  src={resolveMediaSrc(item.firstImage.url)}
                  alt={item.firstImage.altText}
                  className="h-44 w-full rounded object-cover"
                />
              ) : null}

              <h3 className="text-lg font-semibold">
                {data.isGuest ? (
                  <span>{item.title}</span>
                ) : (
                  <Link to={`/listings/${item.listingId}`} className="underline">
                    {item.title}
                  </Link>
                )}
              </h3>

              <p className="text-sm text-slate-700">
                {locale === 'hi' ? item.categoryNameHi : item.categoryNameEn} ·{' '}
                {[item.city, item.state].filter(Boolean).join(', ')}
              </p>

              <p className="text-sm text-slate-800">
                {data.isGuest ? (
                  <span>{item.sellerName}</span>
                ) : (
                  <Link to={`/sellers/${item.sellerId}`} className="font-medium underline">
                    {item.sellerName}
                  </Link>
                )}
                {item.sellerHeadline ? ` — ${item.sellerHeadline}` : ''}
              </p>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded border border-slate-400 px-2 py-1 font-medium">
                  {item.verifiedBadgeText}
                </span>
                <span className="rounded border border-slate-400 px-2 py-1 font-medium">
                  <FormattedMessage id={`cat.avail_${item.availabilityStatus}`} />
                </span>
              </div>

              <p className="font-semibold text-slate-900">{item.priceDisplay}</p>
              <p className="text-xs text-slate-600">{item.disclaimer}</p>

              {data.isGuest ? (
                <p className="pt-1 text-sm">
                  <Link to="/login" className="font-medium underline">
                    <FormattedMessage id="search.guestCtaLink" />
                  </Link>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {data.totalPages > 1 ? (
        <nav
          aria-label={intl.formatMessage({ id: 'search.heading' })}
          className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4"
        >
          <Button
            type="button"
            isDisabled={currentPage <= 1 || loading}
            onPress={() => handlePageChange(currentPage - 1)}
            className="min-h-11 rounded border border-slate-900 px-4 py-2 text-sm font-medium disabled:opacity-40"
          >
            <FormattedMessage id="search.prevPage" />
          </Button>
          <span className="text-sm font-medium">
            <FormattedMessage
              id="search.pageIndicator"
              values={{ page: data.page, totalPages: data.totalPages }}
            />
          </span>
          <Button
            type="button"
            isDisabled={currentPage >= data.totalPages || loading}
            onPress={() => handlePageChange(currentPage + 1)}
            className="min-h-11 rounded border border-slate-900 px-4 py-2 text-sm font-medium disabled:opacity-40"
          >
            <FormattedMessage id="search.nextPage" />
          </Button>
        </nav>
      ) : null}
    </section>
  );
}
