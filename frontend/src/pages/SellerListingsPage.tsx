import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { Disclaimer } from '../components/Disclaimer';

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
  title: string;
  status: string;
  priceMode: 'PUBLIC_FIXED' | 'STARTING_FROM_RANGE' | 'MASKED';
  priceMin: number | null;
  priceMax: number | null;
  priceUnit: string | null;
  fssaiNumber: string | null;
}

export default function SellerListingsPage() {
  const { t, i18n } = useTranslation();
  const errorRef = useRef<HTMLDivElement>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [listings, setListings] = useState<SellerListingItem[]>([]);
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
  const [imageAlt, setImageAlt] = useState('');
  const [activateOnSave, setActivateOnSave] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  const loadData = useCallback(async () => {
    const catRes = await apiFetch<{ categories: CategoryItem[] }>('/categories');
    setCategories(catRes.categories);
    const firstMatch = catRes.categories.find((c) => c.type === type);
    if (firstMatch && !categoryId) setCategoryId(firstMatch.categoryId);

    if (token) {
      const listRes = await apiFetch<{ listings: SellerListingItem[] }>('/seller/listings', {
        headers: { Authorization: `Bearer ${token}` },
      });
      setListings(listRes.listings);
    }
  }, [token, type, categoryId]);

  useEffect(() => {
    void loadData().catch(() => {});
  }, [loadData]);

  const filteredCats = categories.filter((c) => c.type === type);
  const selectedCat = categories.find((c) => c.categoryId === categoryId);
  const isFoodProduct = type === 'PRODUCT' && selectedCat?.nameEn.toLowerCase() === 'food products';

  const handleTypeChange = (nextType: 'PRODUCT' | 'SERVICE') => {
    setType(nextType);
    const first = categories.find((c) => c.type === nextType);
    setCategoryId(first?.categoryId ?? '');
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !token) return;
    setErrorMsg('');
    if (!imageAlt.trim()) {
      setErrorMsg('Please enter alt text before uploading a listing image.');
      setTimeout(() => errorRef.current?.focus(), 0);
      return;
    }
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
            altText: imageAlt.trim(),
            fileBase64,
          }),
        });
        setImageIds((prev) => [...prev, uploaded.mediaId]);
        setImageAlt('');
        e.target.value = '';
        setStatusMsg('Listing image uploaded.');
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Image upload failed');
        setTimeout(() => errorRef.current?.focus(), 0);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiFetch('/seller/listings', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          type,
          categoryId,
          title,
          description,
          tags: tagsInput.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10),
          priceMode,
          priceMin: priceMode !== 'MASKED' && priceMin ? Number(priceMin) : null,
          priceMax: priceMode === 'STARTING_FROM_RANGE' && priceMax ? Number(priceMax) : null,
          priceUnit: priceMode !== 'MASKED' ? priceUnit : null,
          imageIds,
          city,
          state,
          activate: activateOnSave,
          moq: type === 'PRODUCT' && moq ? Number(moq) : null,
          leadTimeDays: type === 'PRODUCT' && leadTimeDays ? Number(leadTimeDays) : null,
          shippingScope: type === 'PRODUCT' ? shippingScope : null,
          corporateBulkAvailable: type === 'PRODUCT' ? corporateBulk : false,
          customizationAvailable: type === 'PRODUCT' ? customization : false,
          bulkCapacityPerMonth: type === 'PRODUCT' && bulkCapacity ? Number(bulkCapacity) : null,
          fssaiNumber: isFoodProduct && fssaiNumber.trim() ? fssaiNumber.trim() : null,
          travelRadiusKm: type === 'SERVICE' && travelRadiusKm ? Number(travelRadiusKm) : null,
          onlineOnly: type === 'SERVICE' ? onlineOnly : false,
          eventTypes: type === 'SERVICE' ? eventTypesInput.split(',').map((s) => s.trim()).filter(Boolean) : [],
          groupSizeRange: type === 'SERVICE' && groupSizeRange ? groupSizeRange : null,
          durationRange: type === 'SERVICE' && durationRange ? durationRange : null,
          sampleLinks: type === 'SERVICE' && sampleUrl.trim() ? [{ url: sampleUrl.trim(), title: sampleTitle.trim() || title }] : [],
        }),
      });
      setTitle('');
      setDescription('');
      setImageIds([]);
      setStatusMsg('Listing saved.');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create listing');
      setTimeout(() => errorRef.current?.focus(), 0);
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
      } else {
        await apiFetch(`/seller/listings/${id}/${action}`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      }
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action failed');
      setTimeout(() => errorRef.current?.focus(), 0);
    }
  };

  return (
    <section aria-labelledby="seller-listings-heading">
      <h1 id="seller-listings-heading">{t('catalogue.sellerHeading')}</h1>
      {errorMsg && (
        <div ref={errorRef} tabIndex={-1} className="error-summary" role="alert">
          <p>{errorMsg}</p>
        </div>
      )}
      {statusMsg && <div className="status-banner" role="status">{statusMsg}</div>}

      <form className="form-card" onSubmit={handleCreate}>
        <h2>{t('catalogue.createHeading')}</h2>
        <div className="field">
          <label htmlFor="lst-type">{t('catalogue.typeLabel')}</label>
          <select id="lst-type" value={type} onChange={(e) => handleTypeChange(e.target.value as 'PRODUCT' | 'SERVICE')}>
            <option value="PRODUCT">{t('catalogue.typeProduct')}</option>
            <option value="SERVICE">{t('catalogue.typeService')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="lst-cat">{t('catalogue.categoryLabel')}</label>
          <select id="lst-cat" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {filteredCats.map((c) => (
              <option key={c.categoryId} value={c.categoryId}>
                {i18n.language === 'hi' ? c.nameHi : c.nameEn}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="lst-title">{t('catalogue.titleLabel')}</label>
          <input id="lst-title" type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} required />
        </div>
        <div className="field">
          <label htmlFor="lst-desc">{t('catalogue.descriptionLabel')}</label>
          <textarea id="lst-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={3000} required />
        </div>
        <div className="field">
          <label htmlFor="lst-tags">{t('catalogue.tagsLabel')}</label>
          <input id="lst-tags" type="text" value={tagsInput} onChange={(e) => setTagsInput(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="lst-city">{t('profile.city')}</label>
          <input id="lst-city" type="text" value={city} onChange={(e) => setCity(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="lst-state">{t('profile.state')}</label>
          <input id="lst-state" type="text" value={state} onChange={(e) => setState(e.target.value)} required />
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
          <>
            <div className="field">
              <label htmlFor="lst-pmin">{t('catalogue.priceMinLabel')}</label>
              <input id="lst-pmin" type="number" step="0.01" value={priceMin} onChange={(e) => setPriceMin(e.target.value)} required />
            </div>
            {priceMode === 'STARTING_FROM_RANGE' && (
              <div className="field">
                <label htmlFor="lst-pmax">{t('catalogue.priceMaxLabel')}</label>
                <input id="lst-pmax" type="number" step="0.01" value={priceMax} onChange={(e) => setPriceMax(e.target.value)} />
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
          </>
        )}

        {type === 'PRODUCT' ? (
          <>
            <div className="field">
              <label htmlFor="lst-moq">{t('catalogue.moqLabel')}</label>
              <input id="lst-moq" type="number" min={1} value={moq} onChange={(e) => setMoq(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="lst-lead">{t('catalogue.leadTimeLabel')}</label>
              <input id="lst-lead" type="number" min={0} max={365} value={leadTimeDays} onChange={(e) => setLeadTimeDays(e.target.value)} />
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
              </div>
            )}
            {isFoodProduct && (
              <div className="field">
                <label htmlFor="lst-fssai">{t('catalogue.fssaiLabel')}</label>
                <input id="lst-fssai" type="text" maxLength={14} value={fssaiNumber} onChange={(e) => setFssaiNumber(e.target.value)} />
              </div>
            )}
          </>
        ) : (
          <>
            <div className="field">
              <label htmlFor="lst-radius">{t('catalogue.travelRadiusLabel')}</label>
              <input id="lst-radius" type="number" min={0} max={5000} value={travelRadiusKm} onChange={(e) => setTravelRadiusKm(e.target.value)} />
            </div>
            <div className="checkbox-field">
              <input id="lst-online" type="checkbox" checked={onlineOnly} onChange={(e) => setOnlineOnly(e.target.checked)} />
              <label htmlFor="lst-online">{t('catalogue.onlineOnlyLabel')}</label>
            </div>
            <div className="field">
              <label htmlFor="lst-events">{t('catalogue.eventTypesLabel')}</label>
              <input id="lst-events" type="text" value={eventTypesInput} onChange={(e) => setEventTypesInput(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="lst-group">{t('catalogue.groupSizeLabel')}</label>
              <input id="lst-group" type="text" value={groupSizeRange} onChange={(e) => setGroupSizeRange(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="lst-duration">{t('catalogue.durationLabel')}</label>
              <input id="lst-duration" type="text" value={durationRange} onChange={(e) => setDurationRange(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="lst-sample-url">{t('catalogue.sampleUrlLabel')}</label>
              <input id="lst-sample-url" type="url" value={sampleUrl} onChange={(e) => setSampleUrl(e.target.value)} required />
            </div>
            <div className="field">
              <label htmlFor="lst-sample-title">{t('catalogue.sampleTitleLabel')}</label>
              <input id="lst-sample-title" type="text" value={sampleTitle} onChange={(e) => setSampleTitle(e.target.value)} />
            </div>
          </>
        )}

        <div className="field">
          <label htmlFor="lst-img-alt">{t('catalogue.imageAltLabel')}</label>
          <input id="lst-img-alt" type="text" value={imageAlt} onChange={(e) => setImageAlt(e.target.value)} maxLength={250} />
        </div>
        <div className="field">
          <label htmlFor="lst-img-file">{t('catalogue.uploadImageLabel')}</label>
          <input id="lst-img-file" type="file" accept="image/jpeg,image/png,image/webp" onChange={handleImageUpload} />
          <small>{imageIds.length} image(s) attached</small>
        </div>

        <div className="checkbox-field">
          <input id="lst-activate" type="checkbox" checked={activateOnSave} onChange={(e) => setActivateOnSave(e.target.checked)} />
          <label htmlFor="lst-activate">{t('catalogue.activateOnSave')}</label>
        </div>
        <button type="submit">{t('catalogue.createSubmit')}</button>
      </form>

      <div style={{ marginTop: '20px' }}>
        <Disclaimer />
      </div>

      <div className="card-grid" style={{ marginTop: '20px' }}>
        {listings.map((item) => (
          <article key={item.listingId} className="card">
            <h2>{item.title}</h2>
            <p>{item.type} · {item.categoryNameEn} · <strong>{item.status}</strong></p>
            <p>
              {item.priceMode === 'MASKED'
                ? t('catalogue.priceOnRequest')
                : `₹${item.priceMin ?? ''}${item.priceMax ? ` – ₹${item.priceMax}` : ''}`}
            </p>
            <div className="nav-links">
              <Link to={`/l/${item.listingId}`}>{t('catalogue.viewListing')}</Link>
              {item.status === 'DRAFT' && (
                <button type="button" onClick={() => handleLifecycle(item.listingId, 'activate')}>
                  {t('catalogue.activateBtn')}
                </button>
              )}
              {item.status === 'ACTIVE' && (
                <button type="button" onClick={() => handleLifecycle(item.listingId, 'pause')}>
                  {t('catalogue.pauseBtn')}
                </button>
              )}
              {item.status === 'PAUSED' && (
                <button type="button" onClick={() => handleLifecycle(item.listingId, 'resume')}>
                  {t('catalogue.resumeBtn')}
                </button>
              )}
              <button type="button" onClick={() => handleLifecycle(item.listingId, 'delete')}>
                {t('catalogue.deleteBtn')}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
