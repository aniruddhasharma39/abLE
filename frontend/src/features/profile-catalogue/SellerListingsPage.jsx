import { useEffect, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router';
import { Button } from 'react-aria-components';
import {
  EVENT_TYPES,
  LIMITS,
  LISTING_STATUS,
  LISTING_TYPES,
  MEDIA_KINDS,
  PATTERNS,
  PRICE_MODES,
  PRICE_UNITS,
  SHIPPING_SCOPES,
  USER_ROLES,
} from '@divyang/shared';
import { ErrorSummary } from '../../components/index.js';
import { catalogueApi, resolveMediaSrc } from './api.js';

function suggestAltText(filename) {
  if (!filename) return '';
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim()
    .slice(0, LIMITS.ALT_TEXT_MAX);
}

export function SellerListingsPage({ session, locale = 'en' }) {
  const intl = useIntl();
  const isSeller = session?.user?.role === USER_ROLES.SELLER;

  const [categories, setCategories] = useState([]);
  const [listings, setListings] = useState([]);
  const [reloadTick, setReloadTick] = useState(0);

  const [editingListingId, setEditingListingId] = useState(null);
  const [listingType, setListingType] = useState(LISTING_TYPES.PRODUCT);
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [priceMode, setPriceMode] = useState(PRICE_MODES.MASKED);
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [priceUnit, setPriceUnit] = useState(PRICE_UNITS.PER_PIECE);

  // Product fields
  const [moq, setMoq] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState('');
  const [shippingScope, setShippingScope] = useState(SHIPPING_SCOPES.PAN_INDIA);
  const [corporateBulkAvailable, setCorporateBulkAvailable] = useState(false);
  const [customizationAvailable, setCustomizationAvailable] = useState(false);
  const [bulkCapacityPerMonth, setBulkCapacityPerMonth] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');

  // Service fields
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [travelRadiusKm, setTravelRadiusKm] = useState('');
  const [eventTypes, setEventTypes] = useState([]);
  const [availabilityWindow, setAvailabilityWindow] = useState('');
  const [groupSizeRange, setGroupSizeRange] = useState('');
  const [performanceDurationRange, setPerformanceDurationRange] = useState('');
  const [sampleLinksText, setSampleLinksText] = useState('');

  // Attached images
  const [attachedImages, setAttachedImages] = useState([]);
  const [pendingFile, setPendingFile] = useState(null);
  const [pendingAlt, setPendingAlt] = useState('');

  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    catalogueApi
      .listCategories()
      .then((res) => {
        if (!active) return;
        const cats = res.categories || [];
        setCategories(cats);
        const firstMatching = cats.find((c) => c.type === LISTING_TYPES.PRODUCT);
        if (firstMatching) {
          setCategoryId((prev) => prev || firstMatching.categoryId);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!isSeller || !session?.accessToken) {
      return undefined;
    }
    catalogueApi
      .listMyListings(session.accessToken)
      .then((res) => {
        if (active) setListings(res.listings || []);
      })
      .catch((err) => {
        if (active) setServerError(err.message);
      });
    return () => {
      active = false;
    };
  }, [isSeller, session?.accessToken, reloadTick]);

  const filteredCategories = categories.filter((c) => c.type === listingType);
  const activeCategory =
    filteredCategories.find((c) => c.categoryId === categoryId) || filteredCategories[0] || null;
  const isFoodCategory = activeCategory?.slug === 'food-products';

  function resetForm() {
    setEditingListingId(null);
    setTitle('');
    setDescription('');
    setTagsText('');
    setPriceMode(PRICE_MODES.MASKED);
    setPriceMin('');
    setPriceMax('');
    setMoq('');
    setLeadTimeDays('');
    setCorporateBulkAvailable(false);
    setCustomizationAvailable(false);
    setBulkCapacityPerMonth('');
    setFssaiNumber('');
    setOnlineOnly(false);
    setTravelRadiusKm('');
    setEventTypes([]);
    setAvailabilityWindow('');
    setGroupSizeRange('');
    setPerformanceDurationRange('');
    setSampleLinksText('');
    setAttachedImages([]);
  }

  function loadListingIntoForm(item) {
    setEditingListingId(item.listingId);
    setListingType(item.type);
    setCategoryId(item.categoryId);
    setTitle(item.title || '');
    setDescription(item.description || '');
    setTagsText((item.tags || []).join(', '));
    setPriceMode(item.priceMode || PRICE_MODES.MASKED);
    setPriceMin(item.priceMin !== null && item.priceMin !== undefined ? String(item.priceMin) : '');
    setPriceMax(item.priceMax !== null && item.priceMax !== undefined ? String(item.priceMax) : '');
    setPriceUnit(item.priceUnit || PRICE_UNITS.PER_PIECE);
    setMoq(item.moq ? String(item.moq) : '');
    setLeadTimeDays(item.leadTimeDays !== null ? String(item.leadTimeDays) : '');
    setShippingScope(item.shippingScope || SHIPPING_SCOPES.PAN_INDIA);
    setCorporateBulkAvailable(Boolean(item.corporateBulkAvailable));
    setCustomizationAvailable(Boolean(item.customizationAvailable));
    setBulkCapacityPerMonth(item.bulkCapacityPerMonth ? String(item.bulkCapacityPerMonth) : '');
    setFssaiNumber(item.fssaiNumber || '');
    setOnlineOnly(Boolean(item.onlineOnly));
    setTravelRadiusKm(item.travelRadiusKm !== null ? String(item.travelRadiusKm) : '');
    setEventTypes(item.eventTypes || []);
    setAvailabilityWindow(item.availabilityWindow || '');
    setGroupSizeRange(item.groupSizeRange || '');
    setPerformanceDurationRange(item.performanceDurationRange || '');
    setSampleLinksText((item.sampleLinks || []).map((l) => l.url).join('\n'));
    setAttachedImages(item.images || []);
  }

  if (!isSeller || !session?.accessToken) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-bold">
          <FormattedMessage id="cat.listingsHeading" />
        </h1>
        <p className="rounded border border-slate-300 bg-slate-50 p-4 text-slate-800" role="status">
          <FormattedMessage id="cat.sellerRequiredRole" />
        </p>
      </section>
    );
  }

  async function handleUploadListingImage() {
    setServerError('');
    const nextErrors = {};
    if (!pendingFile) {
      nextErrors['listing-image-file'] = intl.formatMessage({ id: 'cat.errImageFileRequired' });
    }
    if (!pendingAlt.trim()) {
      nextErrors['listing-image-alt'] = intl.formatMessage({ id: 'cat.errAltTextRequired' });
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    const fd = new FormData();
    fd.append('kind', MEDIA_KINDS.LISTING_IMAGE);
    fd.append('altText', pendingAlt.trim());
    fd.append('file', pendingFile);
    try {
      const res = await catalogueApi.uploadMedia(session.accessToken, fd);
      setAttachedImages((prev) => [...prev, res.media]);
      setPendingFile(null);
      setPendingAlt('');
    } catch (err) {
      setServerError(err.message);
    }
  }

  async function submitListing(activate) {
    setServerError('');
    setStatusMessage('');
    const nextErrors = {};

    if (!title.trim()) {
      nextErrors['listing-title'] = intl.formatMessage({ id: 'cat.errTitleRequired' });
    }
    if (!description.trim()) {
      nextErrors['listing-description'] = intl.formatMessage({ id: 'cat.errDescriptionRequired' });
    }
    if (priceMode === PRICE_MODES.STARTING_FROM_RANGE && Number(priceMax) <= Number(priceMin)) {
      nextErrors['listing-price-max'] = intl.formatMessage({ id: 'cat.errPriceRange' });
    }
    if (isFoodCategory && fssaiNumber.trim() && !PATTERNS.FSSAI_14.test(fssaiNumber.trim())) {
      nextErrors['listing-fssai'] = intl.formatMessage({ id: 'cat.errFssai14' });
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSaving(true);
    const resolvedCategoryId = activeCategory?.categoryId || categoryId;
    const payload = {
      type: listingType,
      categoryId: resolvedCategoryId,
      title: title.trim(),
      description: description.trim(),
      tags: tagsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      priceMode,
      priceMin: priceMode === PRICE_MODES.MASKED ? null : Number(priceMin),
      priceMax: priceMode === PRICE_MODES.STARTING_FROM_RANGE ? Number(priceMax) : null,
      priceUnit: priceMode === PRICE_MODES.MASKED ? null : priceUnit,
      imageIds: attachedImages.map((img) => img.mediaId),
    };

    if (listingType === LISTING_TYPES.PRODUCT) {
      payload.moq = moq === '' ? null : Number(moq);
      payload.leadTimeDays = leadTimeDays === '' ? null : Number(leadTimeDays);
      payload.shippingScope = shippingScope || null;
      payload.corporateBulkAvailable = corporateBulkAvailable;
      payload.customizationAvailable = customizationAvailable;
      payload.bulkCapacityPerMonth =
        bulkCapacityPerMonth === '' ? null : Number(bulkCapacityPerMonth);
      payload.fssaiNumber = isFoodCategory && fssaiNumber.trim() ? fssaiNumber.trim() : null;
    } else {
      payload.onlineOnly = onlineOnly;
      payload.travelRadiusKm = travelRadiusKm === '' ? null : Number(travelRadiusKm);
      payload.eventTypes = eventTypes;
      payload.availabilityWindow = availabilityWindow.trim() || null;
      payload.groupSizeRange = groupSizeRange.trim() || null;
      payload.performanceDurationRange = performanceDurationRange.trim() || null;
      payload.sampleLinks = sampleLinksText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((url) => ({ url, title: null }));
    }

    try {
      if (editingListingId) {
        await catalogueApi.updateListing(session.accessToken, editingListingId, payload);
        if (activate) {
          await catalogueApi.changeListingStatus(
            session.accessToken,
            editingListingId,
            LISTING_STATUS.ACTIVE,
          );
        }
      } else {
        await catalogueApi.createListing(session.accessToken, {
          ...payload,
          activate,
        });
      }
      setStatusMessage(intl.formatMessage({ id: 'cat.listingSavedSuccess' }));
      resetForm();
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusToggle(listing) {
    const nextStatus =
      listing.status === LISTING_STATUS.ACTIVE ? LISTING_STATUS.PAUSED : LISTING_STATUS.ACTIVE;
    setServerError('');
    try {
      await catalogueApi.changeListingStatus(session.accessToken, listing.listingId, nextStatus);
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    }
  }

  async function handleDelete(listingId) {
    setServerError('');
    try {
      await catalogueApi.deleteListing(session.accessToken, listingId);
      setReloadTick((t) => t + 1);
    } catch (err) {
      setServerError(err.message);
    }
  }

  const summaryItems = Object.entries(errors).map(([fieldId, message]) => ({ fieldId, message }));

  return (
    <section className="mx-auto max-w-4xl space-y-8">
      <h1 className="text-2xl font-bold">
        <FormattedMessage id="cat.listingsHeading" />
      </h1>

      <ErrorSummary errors={summaryItems} />
      {serverError ? (
        <div role="alert" className="rounded border-2 border-red-700 bg-red-50 p-3 text-red-900">
          {serverError}
        </div>
      ) : null}
      {statusMessage ? (
        <div
          role="status"
          className="rounded border-2 border-emerald-700 bg-emerald-50 p-3 text-emerald-900"
        >
          {statusMessage}
        </div>
      ) : null}

      <div className="space-y-4">
        {listings.length === 0 ? (
          <p className="rounded border border-slate-200 p-4 text-slate-700">
            <FormattedMessage id="cat.emptyListings" />
          </p>
        ) : (
          <ul className="space-y-4">
            {listings.map((item) => (
              <li key={item.listingId} className="space-y-2 rounded border border-slate-300 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold">{item.title}</h2>
                  <span className="rounded border border-slate-400 px-2 py-1 text-sm font-medium">
                    <FormattedMessage id={`cat.status_${item.status}`} />
                  </span>
                </div>
                <p className="text-sm text-slate-700">
                  {locale === 'hi' ? item.categoryNameHi : item.categoryNameEn} ·{' '}
                  {item.priceDisplay}
                </p>
                {item.fssaiDisplayLabel ? (
                  <p className="text-sm text-slate-700">
                    {item.fssaiNumber ? (
                      <FormattedMessage
                        id="cat.fssaiDeclared"
                        values={{ number: item.fssaiNumber }}
                      />
                    ) : (
                      <FormattedMessage id="cat.fssaiNotProvided" />
                    )}
                  </p>
                ) : null}
                <p className="text-xs text-slate-600">{item.disclaimer}</p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <Button
                    type="button"
                    onPress={() => loadListingIntoForm(item)}
                    className="min-h-11 rounded border border-slate-500 px-3 py-1 text-sm font-medium"
                  >
                    <FormattedMessage id="cat.editListingButton" />
                  </Button>
                  <Button
                    type="button"
                    onPress={() => handleStatusToggle(item)}
                    className="min-h-11 rounded border border-slate-900 px-3 py-1 text-sm font-medium"
                  >
                    <FormattedMessage
                      id={
                        item.status === LISTING_STATUS.ACTIVE
                          ? 'cat.pauseButton'
                          : 'cat.activateButton'
                      }
                    />
                  </Button>
                  <Button
                    type="button"
                    onPress={() => handleDelete(item.listingId)}
                    className="min-h-11 rounded border border-red-700 px-3 py-1 text-sm font-medium text-red-800"
                  >
                    <FormattedMessage id="cat.deleteListingButton" />
                  </Button>
                  <Link
                    to={`/listings/${item.listingId}`}
                    className="inline-flex min-h-11 items-center px-2 text-sm underline"
                  >
                    <FormattedMessage id="cat.viewListingLink" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitListing(false);
        }}
        className="space-y-4 rounded border border-slate-300 p-5"
      >
        <h2 className="text-xl font-semibold">
          <FormattedMessage id="cat.createListingHeading" />
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="listing-type" className="block font-medium">
              <FormattedMessage id="cat.listingTypeLabel" />
            </label>
            <select
              id="listing-type"
              value={listingType}
              onChange={(e) => {
                const nextType = e.target.value;
                setListingType(nextType);
                const firstCat = categories.find((c) => c.type === nextType);
                setCategoryId(firstCat ? firstCat.categoryId : '');
              }}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            >
              {Object.values(LISTING_TYPES).map((t) => (
                <option key={t} value={t}>
                  {intl.formatMessage({ id: `cat.type_${t}` })}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="listing-category" className="block font-medium">
              <FormattedMessage id="cat.categoryLabel" />
            </label>
            <select
              id="listing-category"
              value={activeCategory?.categoryId || ''}
              onChange={(e) => setCategoryId(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            >
              {filteredCategories.map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {locale === 'hi' ? c.nameHi : c.nameEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="listing-title" className="block font-medium">
            <FormattedMessage id="cat.titleLabel" />
          </label>
          <input
            id="listing-title"
            type="text"
            maxLength={LIMITS.LISTING_TITLE_MAX}
            value={title}
            aria-invalid={Boolean(errors['listing-title'])}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="listing-description" className="block font-medium">
            <FormattedMessage id="cat.descriptionLabel" />
          </label>
          <textarea
            id="listing-description"
            rows={4}
            maxLength={LIMITS.LISTING_DESCRIPTION_MAX}
            value={description}
            aria-invalid={Boolean(errors['listing-description'])}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded border border-slate-400 px-3 py-2"
          />
        </div>

        <div>
          <label htmlFor="listing-tags" className="block font-medium">
            <FormattedMessage id="cat.tagsLabel" />
          </label>
          <input
            id="listing-tags"
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
          />
        </div>

        <fieldset className="space-y-3 rounded border border-slate-200 p-4">
          <legend className="px-1 font-semibold">
            <FormattedMessage id="cat.priceModeLabel" />
          </legend>

          <div>
            <label htmlFor="listing-price-mode" className="block font-medium">
              <FormattedMessage id="cat.priceModeLabel" />
            </label>
            <select
              id="listing-price-mode"
              value={priceMode}
              onChange={(e) => setPriceMode(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            >
              {[PRICE_MODES.MASKED, PRICE_MODES.PUBLIC_FIXED, PRICE_MODES.STARTING_FROM_RANGE].map(
                (m) => (
                  <option key={m} value={m}>
                    {intl.formatMessage({ id: `cat.priceMode_${m}` })}
                  </option>
                ),
              )}
            </select>
          </div>

          {priceMode !== PRICE_MODES.MASKED ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="listing-price-min" className="block font-medium">
                  <FormattedMessage id="cat.priceMinLabel" />
                </label>
                <input
                  id="listing-price-min"
                  type="number"
                  step="0.01"
                  min={LIMITS.PRICE_MIN_INR}
                  value={priceMin}
                  onChange={(e) => setPriceMin(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                />
              </div>

              {priceMode === PRICE_MODES.STARTING_FROM_RANGE ? (
                <div>
                  <label htmlFor="listing-price-max" className="block font-medium">
                    <FormattedMessage id="cat.priceMaxLabel" />
                  </label>
                  <input
                    id="listing-price-max"
                    type="number"
                    step="0.01"
                    min={LIMITS.PRICE_MIN_INR}
                    value={priceMax}
                    aria-invalid={Boolean(errors['listing-price-max'])}
                    onChange={(e) => setPriceMax(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                  />
                </div>
              ) : null}

              <div>
                <label htmlFor="listing-price-unit" className="block font-medium">
                  <FormattedMessage id="cat.priceUnitLabel" />
                </label>
                <select
                  id="listing-price-unit"
                  value={priceUnit}
                  onChange={(e) => setPriceUnit(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                >
                  {Object.values(PRICE_UNITS).map((u) => (
                    <option key={u} value={u}>
                      {intl.formatMessage({ id: `cat.unit_${u}` })}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          <p className="rounded bg-slate-50 p-3 text-sm text-slate-700">
            <FormattedMessage id="cat.priceDisclaimer" />
          </p>
        </fieldset>

        {listingType === LISTING_TYPES.PRODUCT ? (
          <div className="space-y-4 rounded border border-slate-200 p-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="listing-moq" className="block font-medium">
                  <FormattedMessage id="cat.moqLabel" />
                </label>
                <input
                  id="listing-moq"
                  type="number"
                  min={1}
                  value={moq}
                  onChange={(e) => setMoq(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="listing-lead-time" className="block font-medium">
                  <FormattedMessage id="cat.leadTimeDaysLabel" />
                </label>
                <input
                  id="listing-lead-time"
                  type="number"
                  min={0}
                  max={LIMITS.LEAD_TIME_DAYS_MAX}
                  value={leadTimeDays}
                  onChange={(e) => setLeadTimeDays(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="listing-shipping" className="block font-medium">
                  <FormattedMessage id="cat.shippingScopeLabel" />
                </label>
                <select
                  id="listing-shipping"
                  value={shippingScope}
                  onChange={(e) => setShippingScope(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                >
                  {Object.values(SHIPPING_SCOPES).map((s) => (
                    <option key={s} value={s}>
                      {intl.formatMessage({ id: `cat.ship_${s}` })}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-6">
              <label className="inline-flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={corporateBulkAvailable}
                  onChange={(e) => setCorporateBulkAvailable(e.target.checked)}
                />
                <FormattedMessage id="cat.corporateBulkLabel" />
              </label>
              <label className="inline-flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={customizationAvailable}
                  onChange={(e) => setCustomizationAvailable(e.target.checked)}
                />
                <FormattedMessage id="cat.customizationLabel" />
              </label>
            </div>

            {corporateBulkAvailable ? (
              <div>
                <label htmlFor="listing-bulk-cap" className="block font-medium">
                  <FormattedMessage id="cat.bulkCapacityLabel" />
                </label>
                <input
                  id="listing-bulk-cap"
                  type="number"
                  min={1}
                  value={bulkCapacityPerMonth}
                  onChange={(e) => setBulkCapacityPerMonth(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                />
              </div>
            ) : null}

            {isFoodCategory ? (
              <div>
                <label htmlFor="listing-fssai" className="block font-medium">
                  <FormattedMessage id="cat.fssaiLabel" />
                </label>
                <input
                  id="listing-fssai"
                  type="text"
                  maxLength={14}
                  value={fssaiNumber}
                  aria-invalid={Boolean(errors['listing-fssai'])}
                  onChange={(e) => setFssaiNumber(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                />
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4 rounded border border-slate-200 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="inline-flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={onlineOnly}
                  onChange={(e) => setOnlineOnly(e.target.checked)}
                />
                <FormattedMessage id="cat.onlineOnlyLabel" />
              </label>

              {!onlineOnly ? (
                <div>
                  <label htmlFor="listing-radius" className="block font-medium">
                    <FormattedMessage id="cat.travelRadiusLabel" />
                  </label>
                  <input
                    id="listing-radius"
                    type="number"
                    min={0}
                    max={LIMITS.TRAVEL_RADIUS_KM_MAX}
                    value={travelRadiusKm}
                    onChange={(e) => setTravelRadiusKm(e.target.value)}
                    className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                  />
                </div>
              ) : null}
            </div>

            <fieldset>
              <legend className="font-medium">
                <FormattedMessage id="cat.eventTypesLabel" />
              </legend>
              <div className="mt-2 flex flex-wrap gap-4">
                {Object.values(EVENT_TYPES).map((et) => (
                  <label key={et} className="inline-flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={eventTypes.includes(et)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setEventTypes((prev) => [...prev, et]);
                        } else {
                          setEventTypes((prev) => prev.filter((item) => item !== et));
                        }
                      }}
                    />
                    {et}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="listing-avail-win" className="block font-medium">
                  <FormattedMessage id="cat.availabilityWindowLabel" />
                </label>
                <input
                  id="listing-avail-win"
                  type="text"
                  value={availabilityWindow}
                  onChange={(e) => setAvailabilityWindow(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="listing-group-size" className="block font-medium">
                  <FormattedMessage id="cat.groupSizeLabel" />
                </label>
                <input
                  id="listing-group-size"
                  type="text"
                  value={groupSizeRange}
                  onChange={(e) => setGroupSizeRange(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="listing-duration" className="block font-medium">
                  <FormattedMessage id="cat.durationRangeLabel" />
                </label>
                <input
                  id="listing-duration"
                  type="text"
                  value={performanceDurationRange}
                  onChange={(e) => setPerformanceDurationRange(e.target.value)}
                  className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
                />
              </div>
            </div>

            <div>
              <label htmlFor="listing-sample-links" className="block font-medium">
                <FormattedMessage id="cat.sampleLinksLabel" />
              </label>
              <textarea
                id="listing-sample-links"
                rows={3}
                value={sampleLinksText}
                onChange={(e) => setSampleLinksText(e.target.value)}
                className="mt-1 w-full rounded border border-slate-400 px-3 py-2"
              />
            </div>
          </div>
        )}

        <div className="space-y-3 rounded border border-slate-200 p-4">
          <h3 className="font-semibold">
            <FormattedMessage id="cat.kind_LISTING_IMAGE" />
          </h3>
          <div>
            <label htmlFor="listing-image-file" className="block font-medium">
              <FormattedMessage id="cat.imageFileLabel" />
            </label>
            <input
              id="listing-image-file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                setPendingFile(file);
                if (file && !pendingAlt.trim()) {
                  setPendingAlt(suggestAltText(file.name));
                }
              }}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="listing-image-alt" className="block font-medium">
              <FormattedMessage id="cat.altTextLabel" />
            </label>
            <input
              id="listing-image-alt"
              type="text"
              maxLength={LIMITS.ALT_TEXT_MAX}
              value={pendingAlt}
              onChange={(e) => setPendingAlt(e.target.value)}
              className="mt-1 min-h-11 w-full rounded border border-slate-400 px-3 py-2"
            />
          </div>
          <Button
            type="button"
            onPress={handleUploadListingImage}
            className="min-h-11 rounded border border-slate-900 px-4 py-2 text-sm font-medium"
          >
            <FormattedMessage id="cat.uploadMediaButton" />
          </Button>

          {attachedImages.length > 0 ? (
            <ul className="grid gap-3 sm:grid-cols-3">
              {attachedImages.map((img) => (
                <li key={img.mediaId} className="space-y-1 rounded border border-slate-200 p-2">
                  <img
                    src={resolveMediaSrc(img.url)}
                    alt={img.altText}
                    className="h-28 w-full rounded object-cover"
                  />
                  <p className="text-xs text-slate-700">{img.altText}</p>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-3">
          <Button
            type="submit"
            isDisabled={saving}
            className="min-h-11 rounded border-2 border-slate-900 px-5 py-2 font-medium text-slate-900"
          >
            <FormattedMessage id="cat.saveDraftButton" />
          </Button>
          <Button
            type="button"
            isDisabled={saving}
            onPress={() => submitListing(true)}
            className="min-h-11 rounded bg-slate-900 px-5 py-2 font-medium text-white"
          >
            <FormattedMessage id="cat.publishActiveButton" />
          </Button>
        </div>
      </form>
    </section>
  );
}
