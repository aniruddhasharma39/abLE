import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch, notifyActivityUpdated } from '../api/client';
import { AuthImage } from '../components/AuthImage';
import { Disclaimer } from '../components/Disclaimer';
import { useToast } from '../components/ToastContext';

interface CategoryItem {
  categoryId: string;
  type: 'PRODUCT' | 'SERVICE';
  nameEn: string;
  nameHi: string;
}

interface SellerListingItem {
  listingId: string;
  type: 'PRODUCT' | 'SERVICE';
  categoryId: string;
  categoryNameEn: string;
  categoryNameHi?: string;
  title: string;
  description?: string;
  tags?: string[];
  status: string;
  priceMode: 'PUBLIC_FIXED' | 'STARTING_FROM_RANGE' | 'MASKED';
  priceMin: number | null;
  priceMax: number | null;
  priceUnit: string | null;
  city?: string;
  state?: string;
  moq?: number | null;
  leadTimeDays?: number | null;
  shippingScope?: 'LOCAL_CITY' | 'WITHIN_STATE' | 'PAN_INDIA' | 'PICKUP_ONLY' | null;
  corporateBulkAvailable?: boolean;
  customizationAvailable?: boolean;
  bulkCapacityPerMonth?: number | null;
  fssaiNumber: string | null;
  travelRadiusKm?: number | null;
  onlineOnly?: boolean;
  eventTypes?: string[];
  groupSizeRange?: string | null;
  durationRange?: string | null;
  sampleLinks?: Array<{ host?: string; originalUrl?: string; url?: string; embedUrl?: string; title?: string }>;
  imageIds?: string[];
  firstImage?: { mediaId?: string; url: string; altText: string } | null;
}

const SUPPORTED_SAMPLE_HOSTS = ['youtube.com', 'youtu.be', 'vimeo.com', 'soundcloud.com', 'instagram.com'];

function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function SellerListingsPage() {
  const { t, i18n } = useTranslation();
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const errorRef = useRef<HTMLDivElement>(null);

  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [listings, setListings] = useState<SellerListingItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [type, setType] = useState<'PRODUCT' | 'SERVICE'>('PRODUCT');
  const [categoryId, setCategoryId] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [tagsInput, setTagsInput] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [priceMode, setPriceMode] = useState<'MASKED' | 'PUBLIC_FIXED' | 'STARTING_FROM_RANGE'>('MASKED');
  const [priceMin, setPriceMin] = useState('');
  const [priceMax, setPriceMax] = useState('');
  const [priceUnit, setPriceUnit] = useState<'PER_PIECE' | 'PER_KG' | 'PER_HOUR' | 'PER_EVENT'>('PER_PIECE');

  // Product fields
  const [moq, setMoq] = useState('');
  const [leadTimeDays, setLeadTimeDays] = useState('');
  const [shippingScope, setShippingScope] = useState<'LOCAL_CITY' | 'WITHIN_STATE' | 'PAN_INDIA' | 'PICKUP_ONLY'>('PAN_INDIA');
  const [corporateBulk, setCorporateBulk] = useState(false);
  const [customization, setCustomization] = useState(false);
  const [bulkCapacity, setBulkCapacity] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');

  // Service fields
  const [travelRadiusKm, setTravelRadiusKm] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [eventTypesInput, setEventTypesInput] = useState('');
  const [groupSizeRange, setGroupSizeRange] = useState('');
  const [durationRange, setDurationRange] = useState('');
  const [sampleUrl, setSampleUrl] = useState('');
  const [sampleTitle, setSampleTitle] = useState('');

  // Image upload
  const [imageIds, setImageIds] = useState<string[]>([]);
  const [imageMeta, setImageMeta] = useState<Record<string, string>>({});
  const [imageAlt, setImageAlt] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [activateOnSave, setActivateOnSave] = useState(false);
  const [saving, setSaving] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  const resetForm = useCallback((cats: CategoryItem[] = categories) => {
    setEditingId(null);
    setType('PRODUCT');
    const firstProductCat = cats.find((c) => c.type === 'PRODUCT');
    setCategoryId(firstProductCat?.categoryId ?? '');
    setTitle('');
    setDescription('');
    setTagsInput('');
    setCity('');
    setState('');
    setPriceMode('MASKED');
    setPriceMin('');
    setPriceMax('');
    setPriceUnit('PER_PIECE');
    setMoq('');
    setLeadTimeDays('');
    setShippingScope('PAN_INDIA');
    setCorporateBulk(false);
    setCustomization(false);
    setBulkCapacity('');
    setFssaiNumber('');
    setTravelRadiusKm('');
    setOnlineOnly(false);
    setEventTypesInput('');
    setGroupSizeRange('');
    setDurationRange('');
    setSampleUrl('');
    setSampleTitle('');
    setImageIds([]);
    setImageMeta({});
    setImageAlt('');
    setActivateOnSave(false);
    setFieldErrors({});
    setErrorMsg('');
  }, [categories]);

  const populateEditForm = useCallback((item: SellerListingItem) => {
    setEditingId(item.listingId);
    setType(item.type);
    setCategoryId(item.categoryId);
    setTitle(item.title);
    setDescription(item.description ?? '');
    setTagsInput((item.tags ?? []).join(', '));
    setCity(item.city ?? '');
    setState(item.state ?? '');
    setPriceMode(item.priceMode);
    setPriceMin(item.priceMin !== null && item.priceMin !== undefined ? String(item.priceMin) : '');
    setPriceMax(item.priceMax !== null && item.priceMax !== undefined ? String(item.priceMax) : '');
    setPriceUnit((item.priceUnit as typeof priceUnit) ?? (item.type === 'SERVICE' ? 'PER_EVENT' : 'PER_PIECE'));
    setMoq(item.moq ? String(item.moq) : '');
    setLeadTimeDays(typeof item.leadTimeDays === 'number' ? String(item.leadTimeDays) : '');
    setShippingScope(item.shippingScope ?? 'PAN_INDIA');
    setCorporateBulk(Boolean(item.corporateBulkAvailable));
    setCustomization(Boolean(item.customizationAvailable));
    setBulkCapacity(item.bulkCapacityPerMonth ? String(item.bulkCapacityPerMonth) : '');
    setFssaiNumber(item.fssaiNumber ?? '');
    setTravelRadiusKm(typeof item.travelRadiusKm === 'number' ? String(item.travelRadiusKm) : '');
    setOnlineOnly(Boolean(item.onlineOnly));
    setEventTypesInput((item.eventTypes ?? []).join(', '));
    setGroupSizeRange(item.groupSizeRange ?? '');
    setDurationRange(item.durationRange ?? '');
    const firstSample = item.sampleLinks?.[0];
    setSampleUrl(firstSample?.originalUrl ?? firstSample?.url ?? firstSample?.embedUrl ?? '');
    setSampleTitle(firstSample?.title ?? '');
    setImageIds(item.imageIds ?? []);
    setImageMeta({});
    setImageAlt('');
    setActivateOnSave(item.status === 'ACTIVE');
    setFieldErrors({});
    setErrorMsg('');
    setFormOpen(true);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const catRes = await apiFetch<{ categories: CategoryItem[] }>('/categories');
      setCategories(catRes.categories);
      setCategoryId((prev) => {
        if (prev && catRes.categories.some((c) => c.categoryId === prev)) return prev;
        return catRes.categories.find((c) => c.type === 'PRODUCT')?.categoryId ?? catRes.categories[0]?.categoryId ?? '';
      });

      if (token) {
        const listRes = await apiFetch<{ listings: SellerListingItem[] }>('/seller/listings', {
          headers: { Authorization: `Bearer ${token}` },
        });
        setListings(listRes.listings ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData().catch(() => {});
  }, [loadData]);

  useEffect(() => {
    const createFlag = searchParams.get('create');
    const editParam = searchParams.get('edit');
    if (createFlag === '1' && !formOpen) {
      resetForm();
      setFormOpen(true);
    } else if (editParam && editParam !== editingId && listings.length > 0) {
      const match = listings.find((l) => l.listingId === editParam);
      if (match) {
        populateEditForm(match);
      }
    }
  }, [searchParams, listings, editingId, formOpen, populateEditForm, resetForm]);

  const filteredCats = categories.filter((c) => c.type === type);
  const selectedCat = categories.find((c) => c.categoryId === categoryId);
  const isFoodProduct = type === 'PRODUCT' && selectedCat?.nameEn.toLowerCase() === 'food products';

  const handleTypeChange = (nextType: 'PRODUCT' | 'SERVICE') => {
    setType(nextType);
    const first = categories.find((c) => c.type === nextType);
    setCategoryId(first?.categoryId ?? '');
    setPriceUnit(nextType === 'SERVICE' ? 'PER_EVENT' : 'PER_PIECE');
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.categoryId;
      delete next.sampleUrl;
      return next;
    });
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setErrorMsg('');
    const derivedAlt = (
      imageAlt.trim()
      || title.trim()
      || file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim()
      || 'Listing photo'
    ).slice(0, 250);

    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Image exceeds 10 MB size limit.');
      e.target.value = '';
      setTimeout(() => errorRef.current?.focus(), 0);
      return;
    }

    setUploadingImage(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const dataUrl = String(reader.result ?? '');
        const fileBase64 = dataUrl.includes(',') ? dataUrl.split(',')[1]! : dataUrl;
        const uploaded = await apiFetch<{ mediaId: string }>('/seller/media/images', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            kind: 'LISTING',
            fileName: file.name,
            altText: derivedAlt,
            fileBase64,
          }),
        });
        setImageIds((prev) => [...prev, uploaded.mediaId]);
        setImageMeta((prev) => ({ ...prev, [uploaded.mediaId]: derivedAlt }));
        setImageAlt('');
        setStatusMsg(t('catalogue.imageUploadedToast'));
        showToast(t('catalogue.imageUploadedToast'));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Image upload failed');
        setTimeout(() => errorRef.current?.focus(), 0);
      } finally {
        setUploadingImage(false);
        e.target.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  function validateForm(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!categoryId.trim()) {
      errors.categoryId = t('catalogue.errCategory');
    }
    if (title.trim().length < 3 || title.trim().length > 100) {
      errors.title = t('catalogue.errTitle');
    }
    if (description.trim().length < 10 || description.trim().length > 3000) {
      errors.description = t('catalogue.errDescription');
    }
    if (city.trim().length < 1) {
      errors.city = t('catalogue.errCity');
    }
    if (state.trim().length < 1) {
      errors.state = t('catalogue.errState');
    }

    if (priceMode !== 'MASKED') {
      const pMin = Number(priceMin);
      if (!priceMin.trim() || !Number.isFinite(pMin) || pMin <= 0) {
        errors.priceMin = t('catalogue.errPriceMin');
      }
      if (priceMode === 'STARTING_FROM_RANGE' && priceMax.trim()) {
        const pMax = Number(priceMax);
        if (!Number.isFinite(pMax) || (Number.isFinite(pMin) && pMax <= pMin)) {
          errors.priceMax = t('catalogue.errPriceMax');
        }
      }
    }

    if (imageIds.length === 0) {
      errors.images = t('catalogue.errImageRequired');
    }

    if (type === 'PRODUCT') {
      if (moq.trim() && (!Number.isInteger(Number(moq)) || Number(moq) < 1)) {
        errors.moq = t('catalogue.errMoq');
      }
      if (leadTimeDays.trim() && (!Number.isInteger(Number(leadTimeDays)) || Number(leadTimeDays) < 0 || Number(leadTimeDays) > 365)) {
        errors.leadTimeDays = t('catalogue.errLeadTime');
      }
      if (corporateBulk && bulkCapacity.trim() && (!Number.isInteger(Number(bulkCapacity)) || Number(bulkCapacity) < 1)) {
        errors.bulkCapacity = t('catalogue.errBulkCapacity');
      }
      if (isFoodProduct && fssaiNumber.trim() && !/^\d{14}$/.test(fssaiNumber.trim())) {
        errors.fssaiNumber = t('catalogue.errFssai');
      }
    } else {
      if (travelRadiusKm.trim() && (!Number.isInteger(Number(travelRadiusKm)) || Number(travelRadiusKm) < 0 || Number(travelRadiusKm) > 5000)) {
        errors.travelRadiusKm = t('catalogue.errTravelRadius');
      }
      const normalizedSample = normalizeUrl(sampleUrl);
      if (!normalizedSample) {
        errors.sampleUrl = t('catalogue.errServiceMedia');
      } else {
        try {
          const parsedUrl = new URL(normalizedSample);
          const host = parsedUrl.hostname.toLowerCase();
          if (!SUPPORTED_SAMPLE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`))) {
            errors.sampleUrl = t('catalogue.errSampleUrl');
          }
        } catch {
          errors.sampleUrl = t('catalogue.errSampleUrl');
        }
      }
    }

    return errors;
  }

  const handleCreateOrUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErrorMsg('');
    setStatusMsg('');

    const errors = validateForm();
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      const firstError = Object.values(errors)[0] ?? t('catalogue.errFixFields');
      setErrorMsg(firstError);
      setTimeout(() => errorRef.current?.focus(), 0);
      return;
    }

    const normalizedSample = normalizeUrl(sampleUrl);
    const payload = {
      type,
      categoryId,
      title: title.trim(),
      description: description.trim(),
      tags: tagsInput.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10),
      priceMode,
      priceMin: priceMode !== 'MASKED' && priceMin.trim() ? Number(priceMin) : null,
      priceMax: priceMode === 'STARTING_FROM_RANGE' && priceMax.trim() ? Number(priceMax) : null,
      priceUnit: priceMode !== 'MASKED' ? priceUnit : null,
      imageIds,
      city: city.trim(),
      state: state.trim(),
      activate: activateOnSave,
      moq: type === 'PRODUCT' && moq.trim() ? Number(moq) : null,
      leadTimeDays: type === 'PRODUCT' && leadTimeDays.trim() ? Number(leadTimeDays) : null,
      shippingScope: type === 'PRODUCT' ? shippingScope : null,
      corporateBulkAvailable: type === 'PRODUCT' ? corporateBulk : false,
      customizationAvailable: type === 'PRODUCT' ? customization : false,
      bulkCapacityPerMonth: type === 'PRODUCT' && bulkCapacity.trim() ? Number(bulkCapacity) : null,
      fssaiNumber: isFoodProduct && fssaiNumber.trim() ? fssaiNumber.trim() : null,
      travelRadiusKm: type === 'SERVICE' && travelRadiusKm.trim() ? Number(travelRadiusKm) : null,
      onlineOnly: type === 'SERVICE' ? onlineOnly : false,
      eventTypes: type === 'SERVICE' ? eventTypesInput.split(',').map((s) => s.trim()).filter(Boolean) : [],
      groupSizeRange: type === 'SERVICE' && groupSizeRange.trim() ? groupSizeRange.trim() : null,
      durationRange: type === 'SERVICE' && durationRange.trim() ? durationRange.trim() : null,
      sampleLinks: type === 'SERVICE' && normalizedSample
        ? [{ url: normalizedSample, title: sampleTitle.trim() || title.trim() }]
        : [],
    };

    setSaving(true);
    try {
      if (editingId) {
        await apiFetch(`/seller/listings/${encodeURIComponent(editingId)}`, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify(payload),
        });
        if (activateOnSave) {
          const existing = listings.find((l) => l.listingId === editingId);
          if (existing?.status === 'DRAFT') {
            await apiFetch(`/seller/listings/${encodeURIComponent(editingId)}/activate`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
            });
          } else if (existing?.status === 'PAUSED') {
            await apiFetch(`/seller/listings/${encodeURIComponent(editingId)}/resume`, {
              method: 'POST',
              headers: { Authorization: `Bearer ${token}` },
            });
          }
        }
        setStatusMsg(t('catalogue.updatedToast'));
        showToast(t('catalogue.updatedToast'));
      } else {
        await apiFetch('/seller/listings', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify(payload),
        });
        setStatusMsg(t('catalogue.createdToast'));
        showToast(t('catalogue.createdToast'));
      }

      resetForm();
      setFormOpen(false);
      if (searchParams.has('create') || searchParams.has('edit')) {
        setSearchParams({});
      }
      notifyActivityUpdated();
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save listing');
      setTimeout(() => errorRef.current?.focus(), 0);
    } finally {
      setSaving(false);
    }
  };

  const handleLifecycle = async (id: string, action: 'activate' | 'pause' | 'resume' | 'delete') => {
    if (!token) return;
    setErrorMsg('');
    try {
      if (action === 'delete') {
        await apiFetch(`/seller/listings/${id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        showToast(t('catalogue.deletedToast'));
      } else {
        await apiFetch(`/seller/listings/${id}/${action}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
        const nextStatus = action === 'pause' ? 'PAUSED' : 'ACTIVE';
        showToast(t('catalogue.statusUpdatedToast', { status: nextStatus }));
      }
      notifyActivityUpdated();
      await loadData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Action failed';
      setErrorMsg(msg);
      showToast(msg);
      setTimeout(() => errorRef.current?.focus(), 0);
    }
  };

  const openCreateForm = () => {
    resetForm();
    setFormOpen(true);
  };

  const closeForm = () => {
    resetForm();
    setFormOpen(false);
    if (searchParams.has('create') || searchParams.has('edit')) {
      setSearchParams({});
    }
  };

  return (
    <section aria-labelledby="seller-listings-heading">
      <div className="admin-page-head">
        <h1 id="seller-listings-heading" className="admin-page-title">
          <span>{t('catalogue.sellerHeading')}</span>
          <span className="status-pill neutral">
            {listings.length} {t('catalogue.listingsCountSuffix')}
          </span>
        </h1>
        {!formOpen && (
          <button type="button" className="btn" onClick={openCreateForm}>
            + {t('catalogue.createSubmit')}
          </button>
        )}
      </div>

      {errorMsg && (
        <div ref={errorRef} tabIndex={-1} className="error-summary" role="alert">
          <p style={{ margin: 0 }}>{errorMsg}</p>
        </div>
      )}
      {statusMsg && (
        <div className="status-banner" role="status">
          <p style={{ margin: 0 }}>{statusMsg}</p>
        </div>
      )}

      {formOpen && (
        <form className="seller-form-card" onSubmit={handleCreateOrUpdate} noValidate>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
            <h2 style={{ margin: 0, fontSize: '1.25rem' }}>
              {editingId ? t('catalogue.editHeading') : t('catalogue.createHeading')}
            </h2>
            <button type="button" className="ib" aria-label={t('mod.cancel')} onClick={closeForm}>
              ✕
            </button>
          </div>

          <div>
            <h3 className="seller-form-section-title">1. Core Details</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid-2">
            <div className="field">
              <label htmlFor="lst-type">{t('catalogue.typeLabel')}</label>
              <select
                id="lst-type"
                value={type}
                onChange={(e) => handleTypeChange(e.target.value as 'PRODUCT' | 'SERVICE')}
                disabled={Boolean(editingId)}
              >
                <option value="PRODUCT">{t('catalogue.typeProduct')}</option>
                <option value="SERVICE">{t('catalogue.typeService')}</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="lst-cat">{t('catalogue.categoryLabel')}</label>
              <select
                id="lst-cat"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                aria-invalid={Boolean(fieldErrors.categoryId)}
              >
                {filteredCats.map((c) => (
                  <option key={c.categoryId} value={c.categoryId}>
                    {i18n.language === 'hi' ? c.nameHi : c.nameEn}
                  </option>
                ))}
              </select>
              {fieldErrors.categoryId && <span className="field-error">{fieldErrors.categoryId}</span>}
            </div>
          </div>

          <div className="field">
            <label htmlFor="lst-title">{t('catalogue.titleLabel')}</label>
            <input
              id="lst-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={100}
              aria-invalid={Boolean(fieldErrors.title)}
            />
            {fieldErrors.title && <span className="field-error">{fieldErrors.title}</span>}
          </div>

          <div className="field">
            <label htmlFor="lst-desc">{t('catalogue.descriptionLabel')}</label>
            <textarea
              id="lst-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={3000}
              aria-invalid={Boolean(fieldErrors.description)}
            />
            {fieldErrors.description && <span className="field-error">{fieldErrors.description}</span>}
          </div>

          <div className="field">
            <label htmlFor="lst-tags">{t('catalogue.tagsLabel')}</label>
            <input id="lst-tags" type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} />
          </div>
          </div>
          </div>

          <div>
            <h3 className="seller-form-section-title">2. Location &amp; Pricing</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="lst-city">{t('profile.city')}</label>
              <input
                id="lst-city"
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                aria-invalid={Boolean(fieldErrors.city)}
              />
              {fieldErrors.city && <span className="field-error">{fieldErrors.city}</span>}
            </div>
            <div className="field">
              <label htmlFor="lst-state">{t('profile.state')}</label>
              <input
                id="lst-state"
                type="text"
                value={state}
                onChange={(e) => setState(e.target.value)}
                aria-invalid={Boolean(fieldErrors.state)}
              />
              {fieldErrors.state && <span className="field-error">{fieldErrors.state}</span>}
            </div>
          </div>

          <div className="field">
            <label htmlFor="lst-price-mode">{t('catalogue.priceModeLabel')}</label>
            <select
              id="lst-price-mode"
              value={priceMode}
              onChange={(e) => setPriceMode(e.target.value as 'MASKED' | 'PUBLIC_FIXED' | 'STARTING_FROM_RANGE')}
            >
              <option value="MASKED">{t('catalogue.priceMasked')}</option>
              <option value="PUBLIC_FIXED">{t('catalogue.priceFixed')}</option>
              <option value="STARTING_FROM_RANGE">{t('catalogue.priceRange')}</option>
            </select>
          </div>
          {priceMode !== 'MASKED' && (
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="lst-pmin">{t('catalogue.priceMinLabel')}</label>
                <input
                  id="lst-pmin"
                  type="number"
                  step="0.01"
                  min={1}
                  value={priceMin}
                  onChange={(e) => setPriceMin(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.priceMin)}
                />
                {fieldErrors.priceMin && <span className="field-error">{fieldErrors.priceMin}</span>}
              </div>
              {priceMode === 'STARTING_FROM_RANGE' && (
                <div className="field">
                  <label htmlFor="lst-pmax">{t('catalogue.priceMaxLabel')}</label>
                  <input
                    id="lst-pmax"
                    type="number"
                    step="0.01"
                    min={1}
                    value={priceMax}
                    onChange={(e) => setPriceMax(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.priceMax)}
                  />
                  {fieldErrors.priceMax && <span className="field-error">{fieldErrors.priceMax}</span>}
                </div>
              )}
              <div className="field">
                <label htmlFor="lst-punit">{t('catalogue.priceUnitLabel')}</label>
                <select id="lst-punit" value={priceUnit} onChange={(e) => setPriceUnit(e.target.value as typeof priceUnit)}>
                  <option value="PER_PIECE">{t('catalogue.unit_PER_PIECE')}</option>
                  <option value="PER_KG">{t('catalogue.unit_PER_KG')}</option>
                  <option value="PER_HOUR">{t('catalogue.unit_PER_HOUR')}</option>
                  <option value="PER_EVENT">{t('catalogue.unit_PER_EVENT')}</option>
                </select>
              </div>
            </div>
          )}

          {type === 'PRODUCT' ? (
            <>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="lst-moq">{t('catalogue.moqLabel')}</label>
                  <input id="lst-moq" type="number" min={1} value={moq} onChange={(e) => setMoq(e.target.value)} />
                  {fieldErrors.moq && <span className="field-error">{fieldErrors.moq}</span>}
                </div>
                <div className="field">
                  <label htmlFor="lst-lead">{t('catalogue.leadTimeLabel')}</label>
                  <input id="lst-lead" type="number" min={0} max={365} value={leadTimeDays} onChange={(e) => setLeadTimeDays(e.target.value)} />
                  {fieldErrors.leadTimeDays && <span className="field-error">{fieldErrors.leadTimeDays}</span>}
                </div>
              </div>
              <div className="field">
                <label htmlFor="lst-ship">{t('catalogue.shippingLabel')}</label>
                <select id="lst-ship" value={shippingScope} onChange={(e) => setShippingScope(e.target.value as typeof shippingScope)}>
                  <option value="LOCAL_CITY">{t('catalogue.ship_LOCAL_CITY')}</option>
                  <option value="WITHIN_STATE">{t('catalogue.ship_WITHIN_STATE')}</option>
                  <option value="PAN_INDIA">{t('catalogue.ship_PAN_INDIA')}</option>
                  <option value="PICKUP_ONLY">{t('catalogue.ship_PICKUP_ONLY')}</option>
                </select>
              </div>
              <div className="checkbox-field">
                <input id="lst-bulk" type="checkbox" checked={corporateBulk} onChange={(e) => setCorporateBulk(e.target.checked)} />
                <label htmlFor="lst-bulk">{t('catalogue.corporateBulkLabel')}</label>
              </div>
              <div className="checkbox-field">
                <input id="lst-cust" type="checkbox" checked={customization} onChange={(e) => setCustomization(e.target.checked)} />
                <label htmlFor="lst-cust">{t('catalogue.customizationLabel')}</label>
              </div>
              {corporateBulk && (
                <div className="field">
                  <label htmlFor="lst-bulk-cap">{t('catalogue.bulkCapacityLabel')}</label>
                  <input id="lst-bulk-cap" type="number" min={1} value={bulkCapacity} onChange={(e) => setBulkCapacity(e.target.value)} />
                  {fieldErrors.bulkCapacity && <span className="field-error">{fieldErrors.bulkCapacity}</span>}
                </div>
              )}
              {isFoodProduct && (
                <div className="field">
                  <label htmlFor="lst-fssai">{t('catalogue.fssaiLabel')}</label>
                  <input id="lst-fssai" type="text" maxLength={14} value={fssaiNumber} onChange={(e) => setFssaiNumber(e.target.value)} />
                  {fieldErrors.fssaiNumber && <span className="field-error">{fieldErrors.fssaiNumber}</span>}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="field">
                <label htmlFor="lst-radius">{t('catalogue.travelRadiusLabel')}</label>
                <input id="lst-radius" type="number" min={0} max={5000} value={travelRadiusKm} onChange={(e) => setTravelRadiusKm(e.target.value)} />
                {fieldErrors.travelRadiusKm && <span className="field-error">{fieldErrors.travelRadiusKm}</span>}
              </div>
              <div className="checkbox-field">
                <input id="lst-online" type="checkbox" checked={onlineOnly} onChange={(e) => setOnlineOnly(e.target.checked)} />
                <label htmlFor="lst-online">{t('catalogue.onlineOnlyLabel')}</label>
              </div>
              <div className="field">
                <label htmlFor="lst-events">{t('catalogue.eventTypesLabel')}</label>
                <input id="lst-events" type="text" value={eventTypesInput} onChange={(e) => setEventTypesInput(e.target.value)} />
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="lst-group">{t('catalogue.groupSizeLabel')}</label>
                  <input id="lst-group" type="text" value={groupSizeRange} onChange={(e) => setGroupSizeRange(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="lst-duration">{t('catalogue.durationLabel')}</label>
                  <input id="lst-duration" type="text" value={durationRange} onChange={(e) => setDurationRange(e.target.value)} />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="lst-sample-url">{t('catalogue.sampleUrlLabel')}</label>
                  <input
                    id="lst-sample-url"
                    type="text"
                    placeholder="https://youtube.com/watch?v=..."
                    value={sampleUrl}
                    onChange={(e) => setSampleUrl(e.target.value)}
                    aria-invalid={Boolean(fieldErrors.sampleUrl)}
                  />
                  {fieldErrors.sampleUrl && <span className="field-error">{fieldErrors.sampleUrl}</span>}
                </div>
                <div className="field">
                  <label htmlFor="lst-sample-title">{t('catalogue.sampleTitleLabel')}</label>
                  <input id="lst-sample-title" type="text" value={sampleTitle} onChange={(e) => setSampleTitle(e.target.value)} />
                </div>
              </div>
            </>
          )}

          </div>
          </div>

          <div>
            <h3 className="seller-form-section-title">3. Options &amp; Media</h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div className="form-grid-2">
                <div className="field">
                  <label htmlFor="lst-img-alt">{t('catalogue.imageAltLabel')}</label>
                  <input id="lst-img-alt" type="text" value={imageAlt} onChange={(e) => setImageAlt(e.target.value)} maxLength={250} />
                </div>
                <div className="upload-dropzone">
                  <label htmlFor="lst-img-file" style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                    {t('catalogue.uploadImageLabel')}
                  </label>
                  <input
                    id="lst-img-file"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleImageUpload}
                    disabled={uploadingImage}
                  />
                  <small style={{ color: 'var(--mute)', fontSize: '0.78rem' }}>
                    {uploadingImage ? t('app.loading') : `${imageIds.length} image(s) attached · JPG, PNG, WebP (max 10 MB)`}
                  </small>
                  {fieldErrors.images && <span className="field-error">{fieldErrors.images}</span>}
                </div>
              </div>

              {imageIds.length > 0 && (
                <div className="upload-preview-grid">
                  {imageIds.map((id) => (
                    <div key={id} className="upload-preview-card">
                      <AuthImage
                        src={`/api/media/${id}`}
                        alt={imageMeta[id] ?? title ?? 'Uploaded preview'}
                        className="upload-preview-img"
                      />
                      <button
                        type="button"
                        className="btn sec"
                        onClick={() => setImageIds((prev) => prev.filter((item) => item !== id))}
                      >
                        {t('profile.removeItem')}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="auth-inset-box">
                <div className="checkbox-field">
                  <input id="lst-activate" type="checkbox" checked={activateOnSave} onChange={(e) => setActivateOnSave(e.target.checked)} />
                  <label htmlFor="lst-activate">{t('catalogue.activateOnSave')}</label>
                </div>
              </div>
            </div>
          </div>

          <div className="seller-form-footer">
            <button type="button" className="btn-ghost" onClick={closeForm}>
              {t('mod.cancel')}
            </button>
            <button type="submit" className="btn" disabled={saving || uploadingImage}>
              {saving ? t('app.loading') : editingId ? t('catalogue.saveChangesBtn') : t('catalogue.createSubmit')}
            </button>
          </div>
        </form>
      )}

      {!loading && listings.length === 0 && !formOpen && (
        <div className="admin-empty-state" style={{ marginTop: '16px' }}>
          <strong style={{ color: 'var(--ink)' }}>{t('catalogue.emptyListingsHeading')}</strong>
          <span style={{ fontSize: '0.88rem' }}>{t('catalogue.emptyListingsBody')}</span>
          <button type="button" className="btn" style={{ marginTop: '8px' }} onClick={openCreateForm}>
            + {t('catalogue.createSubmit')}
          </button>
        </div>
      )}

      {listings.length > 0 && (
        <div className="seller-listings-grid">
          {listings.map((item) => {
            const catLabel = i18n.language === 'hi' && item.categoryNameHi ? item.categoryNameHi : item.categoryNameEn;
            const statusTone =
              item.status === 'ACTIVE' ? 'success' : item.status === 'PAUSED' ? 'warning' : 'neutral';
            return (
              <article key={item.listingId} className="seller-item-card">
                <div className="seller-item-media">
                  {item.firstImage ? (
                    <AuthImage
                      src={item.firstImage.url}
                      alt={item.firstImage.altText || item.title}
                    />
                  ) : (
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <circle cx="9" cy="9" r="2" />
                      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                    </svg>
                  )}
                </div>
                <div className="seller-item-body">
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    <span className={`status-pill ${statusTone}`}>{item.status}</span>
                    <span className="status-pill neutral">{catLabel}</span>
                  </div>
                  <h2 className="seller-item-title">{item.title}</h2>
                  {item.description && <p className="seller-item-desc">{item.description}</p>}
                  <span style={{ fontSize: '0.82rem', color: 'var(--mute)' }}>
                    {item.type}
                    {item.city ? ` · ${item.city}${item.state ? `, ${item.state}` : ''}` : ''}
                  </span>
                  <div style={{ marginTop: '2px' }}>
                    {item.priceMode === 'MASKED' ? (
                      <span className="result-price-pill">{t('catalogue.priceOnRequest')}</span>
                    ) : (
                      <strong style={{ fontSize: '0.96rem', color: 'var(--ink)' }}>
                        ₹{item.priceMin ?? ''}{item.priceMax ? ` – ₹${item.priceMax}` : ''}
                      </strong>
                    )}
                  </div>
                </div>
                <div className="seller-item-footer">
                  <Link className="btn-ghost" style={{ minHeight: '36px', padding: '6px 10px' }} to={`/l/${item.listingId}`}>
                    {t('catalogue.viewListing')}
                  </Link>
                  <div className="seller-item-footer-group">
                    <button type="button" className="btn sec" style={{ minHeight: '36px', padding: '6px 12px' }} onClick={() => populateEditForm(item)}>
                      {t('catalogue.editBtn')}
                    </button>
                    {item.status === 'DRAFT' && (
                      <button type="button" className="btn sec" style={{ minHeight: '36px', padding: '6px 12px' }} onClick={() => void handleLifecycle(item.listingId, 'activate')}>
                        {t('catalogue.activateBtn')}
                      </button>
                    )}
                    {item.status === 'ACTIVE' && (
                      <button type="button" className="btn sec" style={{ minHeight: '36px', padding: '6px 12px' }} onClick={() => void handleLifecycle(item.listingId, 'pause')}>
                        {t('catalogue.pauseBtn')}
                      </button>
                    )}
                    {item.status === 'PAUSED' && (
                      <button type="button" className="btn sec" style={{ minHeight: '36px', padding: '6px 12px' }} onClick={() => void handleLifecycle(item.listingId, 'resume')}>
                        {t('catalogue.resumeBtn')}
                      </button>
                    )}
                    <button type="button" className="btn-danger-outline" style={{ minHeight: '36px', padding: '6px 12px' }} onClick={() => void handleLifecycle(item.listingId, 'delete')}>
                      {t('catalogue.deleteBtn')}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <div style={{ marginTop: '20px' }}>
        <Disclaimer />
      </div>
    </section>
  );
}
