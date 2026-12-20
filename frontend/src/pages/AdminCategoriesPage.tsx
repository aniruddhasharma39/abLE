import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch } from '../api/client';
import { AdminNav } from '../components/AdminNav';
import { useToast } from '../components/ToastContext';

interface CategoryItem {
  categoryId: string;
  type: 'PRODUCT' | 'SERVICE';
  nameEn: string;
  nameHi: string;
  active: boolean;
}

export default function AdminCategoriesPage() {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [type, setType] = useState<'PRODUCT' | 'SERVICE'>('PRODUCT');
  const [nameEn, setNameEn] = useState('');
  const [nameHi, setNameHi] = useState('');
  const [message, setMessage] = useState('');

  const token = typeof window !== 'undefined' ? window.localStorage.getItem('divyang_token') : null;

  const load = useCallback(async () => {
    if (!token) return;
    const res = await apiFetch<{ categories: CategoryItem[] }>('/categories?all=true', {
      headers: { Authorization: `Bearer ${token}` },
    });
    setCategories(res.categories);
  }, [token]);

  useEffect(() => {
    void load().catch(() => {});
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setMessage('');
    try {
      await apiFetch('/admin/categories', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ type, nameEn, nameHi }),
      });
      setNameEn('');
      setNameHi('');
      setMessage('Category added.');
      showToast('Category added.');
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add category';
      setMessage(msg);
      showToast(msg);
    }
  };

  const handleToggle = async (cat: CategoryItem) => {
    if (!token) return;
    try {
      await apiFetch(`/admin/categories/${cat.categoryId}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({ active: !cat.active }),
      });
      showToast(`Category ${cat.active ? 'deactivated' : 'activated'}.`);
      await load();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update category';
      setMessage(msg);
      showToast(msg);
    }
  };

  return (
    <section aria-labelledby="admin-cat-heading">
      <AdminNav />

      <div className="admin-page-head">
        <h1 id="admin-cat-heading" className="admin-page-title">
          <span>{t('catalogue.adminCatHeading')}</span>
          <span className="status-pill neutral">{categories.length} total</span>
        </h1>
      </div>

      {message && (
        <div className="status-banner" role="status">
          <p style={{ margin: 0 }}>{message}</p>
        </div>
      )}

      <form className="admin-cat-form-card" onSubmit={handleAdd}>
        <div className="admin-cat-form-grid">
          <div className="field">
            <label htmlFor="cat-type">{t('catalogue.typeLabel')}</label>
            <select id="cat-type" value={type} onChange={(e) => setType(e.target.value as 'PRODUCT' | 'SERVICE')}>
              <option value="PRODUCT">{t('catalogue.typeProduct')}</option>
              <option value="SERVICE">{t('catalogue.typeService')}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="cat-en">{t('catalogue.catNameEn')}</label>
            <input id="cat-en" type="text" placeholder="e.g. Pottery" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="cat-hi">{t('catalogue.catNameHi')}</label>
            <input id="cat-hi" type="text" placeholder="e.g. मिट्टी के बर्तन" value={nameHi} onChange={(e) => setNameHi(e.target.value)} required />
          </div>
          <button type="submit" className="btn">
            + {t('catalogue.addCatBtn')}
          </button>
        </div>
      </form>

      <div className="admin-cat-grid">
        {categories.map((cat) => (
          <article key={cat.categoryId} className="admin-cat-card">
            <div className="admin-cat-card-top">
              <div>
                <h2 className="admin-cat-title">{cat.nameEn}</h2>
                <p className="admin-cat-hi">{cat.nameHi}</p>
              </div>
              <span className={`status-pill ${cat.type === 'PRODUCT' ? 'info' : 'warning'}`}>
                {cat.type}
              </span>
            </div>
            <div className="admin-cat-foot">
              <span className={`status-pill ${cat.active ? 'success' : 'neutral'}`}>
                {cat.active ? 'Active' : 'Inactive'}
              </span>
              <button
                type="button"
                role="switch"
                className="pill-switch"
                aria-checked={cat.active}
                aria-label={`${cat.nameEn} ${cat.active ? 'active' : 'inactive'}`}
                onClick={() => void handleToggle(cat)}
              >
                <span className="pill-switch-thumb" aria-hidden="true" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
