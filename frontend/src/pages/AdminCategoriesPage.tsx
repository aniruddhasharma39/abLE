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
      <h1 id="admin-cat-heading">{t('catalogue.adminCatHeading')}</h1>
      {message && <p role="status">{message}</p>}
      <form className="form-card" onSubmit={handleAdd}>
        <div className="field">
          <label htmlFor="cat-type">{t('catalogue.typeLabel')}</label>
          <select id="cat-type" value={type} onChange={(e) => setType(e.target.value as 'PRODUCT' | 'SERVICE')}>
            <option value="PRODUCT">{t('catalogue.typeProduct')}</option>
            <option value="SERVICE">{t('catalogue.typeService')}</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="cat-en">{t('catalogue.catNameEn')}</label>
          <input id="cat-en" type="text" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="cat-hi">{t('catalogue.catNameHi')}</label>
          <input id="cat-hi" type="text" value={nameHi} onChange={(e) => setNameHi(e.target.value)} required />
        </div>
        <button type="submit">{t('catalogue.addCatBtn')}</button>
      </form>

      <div className="card-grid" style={{ marginTop: '20px' }}>
        {categories.map((cat) => (
          <article key={cat.categoryId} className="card">
            <h2>{cat.nameEn} ({cat.nameHi})</h2>
            <p>{cat.type} · {cat.active ? 'Active' : 'Inactive'}</p>
            <button type="button" onClick={() => handleToggle(cat)}>
              {t('catalogue.toggleActiveBtn')}
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}
