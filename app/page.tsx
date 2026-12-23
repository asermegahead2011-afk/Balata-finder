'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';

type Lang = 'ar' | 'en';
type Tab = 'search' | 'holding' | 'market' | 'login';
type SearchMode = 'image' | 'code' | 'text';
type Category = 'porcelain' | 'stone' | 'ceramic';

interface MatchBreakdown {
  visualScore: number;
  ocrScore: number;
  codeScore: number;
  specScore: number;
}

interface TileItem {
  id: string;
  category: Category;
  company: string;
  storeSource: string;
  storeCode: string;
  factoryCode: string;
  dimensions: string;
  boxes: number;
  status: 'holding' | 'listed' | 'sold';
  sellerAlias: string;
  ocrDetected: string;
  imagePreview?: string;
  breakdown: MatchBreakdown;
}

const MATCH_THRESHOLD = 95;
const STORAGE_KEY = 'balata_finder_items_v2';
const AUTH_KEY = 'balata_finder_user_v2';

function computeMatchScore(b: MatchBreakdown): number {
  const weighted =
    b.visualScore * 0.4 +
    b.ocrScore * 0.25 +
    b.codeScore * 0.25 +
    b.specScore * 0.1;
  return Number(weighted.toFixed(2));
}

function similarityScore(a: string, b: string): number {
  const x = a.trim().toLowerCase();
  const y = b.trim().toLowerCase();
  if (!x || !y) return 0;
  if (x === y) return 100;
  if (y.includes(x) || x.includes(y)) return 97.5;

  const tokensA = new Set(x.split(/[^a-z0-9\u0600-\u06ff]+/).filter(Boolean));
  const tokensB = new Set(y.split(/[^a-z0-9\u0600-\u06ff]+/).filter(Boolean));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;

  let overlap = 0;
  tokensA.forEach((tok) => {
    if (tokensB.has(tok)) overlap += 1;
  });
  return Number(((overlap / Math.max(tokensA.size, tokensB.size)) * 100).toFixed(1));
}

const INITIAL_TILES: TileItem[] = [
  {
    id: 'T-101',
    category: 'porcelain',
    company: 'GEMMA',
    storeSource: 'السلاب',
    storeCode: 'SL-8841',
    factoryCode: 'GM-60120-N',
    dimensions: '60x120',
    boxes: 2,
    status: 'listed',
    sellerAlias: 'Verified Seller #402',
    ocrDetected: 'GEMMA 60x120 PORCELAIN SL-8841',
    breakdown: { visualScore: 99, ocrScore: 98, codeScore: 98, specScore: 98 },
  },
  {
    id: 'T-102',
    category: 'stone',
    company: 'Royal Stone',
    storeSource: 'معرض التجمع',
    storeCode: 'TG-209',
    factoryCode: 'RS-4590-BACK',
    dimensions: '45x90',
    boxes: 5,
    status: 'holding',
    sellerAlias: 'Holding Vault #19',
    ocrDetected: 'ROYAL STONE LOT 14 RS-4590-BACK',
    breakdown: { visualScore: 96, ocrScore: 96, codeScore: 96, specScore: 97 },
  },
  {
    id: 'T-103',
    category: 'ceramic',
    company: 'Cleopatra',
    storeSource: 'السلاب',
    storeCode: 'SL-1120',
    factoryCode: 'CL-3060-W',
    dimensions: '30x60',
    boxes: 1,
    status: 'listed',
    sellerAlias: 'Verified Seller #118',
    ocrDetected: 'CLEOPATRA 30x60',
    breakdown: { visualScore: 90, ocrScore: 92, codeScore: 91, specScore: 94 },
  },
];

const COPY = {
  ar: {
    brand: 'Balata Finder',
    sub: 'بحث ذكي عن البلاط • عتبة تطابق ≥ 95% • مخزون مسبق وسوق فائض',
    search: 'البحث',
    holding: 'الرفع المسبق (Holding)',
    market: 'سوق الفائض',
    login: 'دخول التجار',
    byImage: 'بالصورة + OCR',
    byCode: 'بالكود (معرض/مصنع)',
    byText: 'بالنص والمواصفات',
    thresholdNote: 'أي نتيجة أقل من 95% يتم إخفاؤها تلقائيًا.',
    noResults: 'لا توجد نتائج بتطابق ≥ 95% لهذه المدخلات.',
    addHolding: 'إضافة كراتين للـ Holding',
    moveToMarket: 'طرح للبيع في الفائض',
    backToHolding: 'إرجاع لـ Holding',
    requestItem: 'طلب شراء (بدون كشف البائع)',
    signedIn: 'تم تسجيل الدخول كـ Partner / Merchant',
    uploadLabel: 'رفع صورة الكرتونة أو البلاطة (OCR)',
    resetDemo: 'إعادة ضبط البيانات',
    logout: 'خروج',
    ocrBusy: 'جاري قراءة النص من الصورة...',
  },
  en: {
    brand: 'Balata Finder',
    sub: 'Smart tile finder • ≥ 95% match gate • Holding vault & surplus market',
    search: 'Search',
    holding: 'Holding Vault',
    market: 'Surplus Market',
    login: 'Merchant Login',
    byImage: 'Image + OCR',
    byCode: 'Dual Code',
    byText: 'Text & Specs',
    thresholdNote: 'Any match below 95% is automatically hidden.',
    noResults: 'No results with ≥ 95% match for this query.',
    addHolding: 'Add Boxes to Holding',
    moveToMarket: 'List in Surplus Market',
    backToHolding: 'Move to Holding',
    requestItem: 'Request Item (Seller Masked)',
    signedIn: 'Signed in as Partner / Merchant',
    uploadLabel: 'Upload box or tile image (OCR)',
    resetDemo: 'Reset Demo Data',
    logout: 'Logout',
    ocrBusy: 'Reading text from image...',
  },
};

export default function HomePage() {
  const [lang, setLang] = useState<Lang>('ar');
  const [tab, setTab] = useState<Tab>('search');
  const [mode, setMode] = useState<SearchMode>('image');
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedPreview, setUploadedPreview] = useState<string | null>(null);
  const [ocrLoading, setOcrLoading] = useState(false);

  const [items, setItems] = useState<TileItem[]>(INITIAL_TILES);
  const [hydrated, setHydrated] = useState(false);
  const [authedUser, setAuthedUser] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const [newCompany, setNewCompany] = useState('');
  const [newStoreSource, setNewStoreSource] = useState('السلاب');
  const [newStoreCode, setNewStoreCode] = useState('');
  const [newFactoryCode, setNewFactoryCode] = useState('');
  const [newDims, setNewDims] = useState('60x120');
  const [newBoxes, setNewBoxes] = useState(2);
  const [newCat, setNewCat] = useState<Category>('porcelain');
  const [newPreview, setNewPreview] = useState<string | undefined>(undefined);

  const toastTimerRef = useRef<number | null>(null);
  const t = COPY[lang];

  const notify = (msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    try {
      const savedItems = window.localStorage.getItem(STORAGE_KEY);
      if (savedItems) {
        const parsed = JSON.parse(savedItems) as TileItem[];
        if (Array.isArray(parsed) && parsed.length > 0) setItems(parsed);
      }
      const savedUser = window.localStorage.getItem(AUTH_KEY);
      if (savedUser) setAuthedUser(savedUser);
    } catch {
      // تجاهل أخطاء التخزين المحلي
    } finally {
      setHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    } catch {
      // تجاهل أخطاء التخزين المحلي
    }
  }, [items, hydrated]);

  const scoredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    const src = sourceFilter.trim().toLowerCase();

    return items.map((item) => {
      const baseScore = computeMatchScore(item.breakdown);
      if (!q && !src && categoryFilter === 'all') {
        return { ...item, matchScore: baseScore };
      }

      const codeSim = Math.max(
        similarityScore(q, item.storeCode),
        similarityScore(q, item.factoryCode)
      );
      const ocrSim = Math.max(
        similarityScore(q, item.ocrDetected),
        similarityScore(q, item.company)
      );
      const specSim = Math.max(
        similarityScore(q, item.dimensions),
        similarityScore(q, item.category)
      );
      const sourceSim = src ? similarityScore(src, item.storeSource) : 100;

      const dynamicScore =
        mode === 'code'
          ? computeMatchScore({
              visualScore: item.breakdown.visualScore,
              ocrScore: ocrSim || item.breakdown.ocrScore,
              codeScore: codeSim,
              specScore: sourceSim,
            })
          : mode === 'image'
          ? computeMatchScore({
              visualScore: uploadedPreview ? Math.max(95, ocrSim) : item.breakdown.visualScore,
              ocrScore: ocrSim || item.breakdown.ocrScore,
              codeScore: codeSim || item.breakdown.codeScore,
              specScore: sourceSim,
            })
          : computeMatchScore({
              visualScore: item.breakdown.visualScore,
              ocrScore: ocrSim,
              codeScore: codeSim || item.breakdown.codeScore,
              specScore: Math.max(specSim, sourceSim),
            });

      const finalScore = q ? Math.max(baseScore * 0.5 + dynamicScore * 0.5, dynamicScore) : baseScore;
      return { ...item, matchScore: Number(Math.min(100, finalScore).toFixed(2)) };
    });
  }, [items, query, sourceFilter, categoryFilter, mode, uploadedPreview]);

  const filteredMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const src = sourceFilter.trim().toLowerCase();

    return scoredItems
      .filter((item) => item.status !== 'sold')
      .filter((item) => item.matchScore >= MATCH_THRESHOLD)
      .filter((item) => (categoryFilter === 'all' ? true : item.category === categoryFilter))
      .filter((item) => (src ? item.storeSource.toLowerCase().includes(src) : true))
      .filter((item) => {
        if (!q) return true;
        if (mode === 'code') {
          return (
            item.storeCode.toLowerCase().includes(q) ||
            item.factoryCode.toLowerCase().includes(q)
          );
        }
        if (mode === 'image') {
          return (
            item.ocrDetected.toLowerCase().includes(q) ||
            item.company.toLowerCase().includes(q) ||
            item.storeCode.toLowerCase().includes(q) ||
            item.factoryCode.toLowerCase().includes(q)
          );
        }
        return (
          item.company.toLowerCase().includes(q) ||
          item.dimensions.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.matchScore - a.matchScore);
  }, [scoredItems, query, sourceFilter, categoryFilter, mode]);

  const runBrowserOcr = async (file: File): Promise<string> => {
    try {
      const mod = await import('tesseract.js');
      const res = await mod.recognize(file, 'eng');
      const text = res?.data?.text?.replace(/\s+/g, ' ').trim();
      if (text && text.length >= 2) return text;
    } catch {
      // fallback لاسم الملف لو المكتبة غير مثبتة أو بدون إنترنت
    }
    return file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFileName(file.name);
    setMode('image');
    setOcrLoading(true);

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setUploadedPreview(reader.result);
    };
    reader.readAsDataURL(file);

    const detected = await runBrowserOcr(file);
    setQuery(detected);
    setOcrLoading(false);
    notify(`OCR: ${detected}`);
  };

  const handleHoldingPhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setNewPreview(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleAddHolding = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompany.trim()) return;

    const created: TileItem = {
      id: `T-${Math.floor(200 + Math.random() * 799)}`,
      category: newCat,
      company: newCompany.trim(),
      storeSource: newStoreSource.trim() || 'السلاب',
      storeCode: newStoreCode.trim() || 'STORE-AUTO',
      factoryCode: newFactoryCode.trim() || 'FACT-AUTO',
      dimensions: newDims.trim() || '60x120',
      boxes: Math.max(1, Number(newBoxes) || 1),
      status: 'holding',
      sellerAlias: 'Your Holding Vault',
      ocrDetected: `${newCompany.trim().toUpperCase()} ${newDims} ${newStoreCode} ${newFactoryCode}`,
      imagePreview: newPreview,
      breakdown: { visualScore: 100, ocrScore: 100, codeScore: 100, specScore: 100 },
    };

    setItems((prev) => [created, ...prev]);
    setNewCompany('');
    setNewStoreCode('');
    setNewFactoryCode('');
    setNewPreview(undefined);
    setTab('holding');
    notify('تم حفظ الكراتين في Holding Vault.');
  };

  const toggleMarketStatus = (id: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.id === id
          ? { ...it, status: it.status === 'holding' ? 'listed' : 'holding' }
          : it
      )
    );
    notify('تم تحديث حالة الصنف.');
  };

  const handleResetDemo = () => {
    setItems(INITIAL_TILES);
    setQuery('');
    setSourceFilter('');
    setCategoryFilter('all');
    setUploadedFileName(null);
    setUploadedPreview(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // تجاهل
    }
    notify('تمت إعادة ضبط البيانات التجريبية.');
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    const label = email.trim() || t.signedIn;
    setAuthedUser(label);
    try {
      window.localStorage.setItem(AUTH_KEY, label);
    } catch {
      // تجاهل
    }
    notify('تم تسجيل الدخول بنجاح.');
  };

  const handleLogout = () => {
    setAuthedUser(null);
    setEmail('');
    try {
      window.localStorage.removeItem(AUTH_KEY);
    } catch {
      // تجاهل
    }
    notify('تم تسجيل الخروج.');
  };

  return (
    <div dir={lang === 'ar' ? 'rtl' : 'ltr'} className="min-h-screen bg-slate-950 text-slate-100 p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {toast && (
          <div className="fixed bottom-5 end-5 z-50 bg-emerald-500 text-slate-950 text-xs font-bold px-4 py-3 rounded-xl shadow-lg">
            {toast}
          </div>
        )}

        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">{t.brand}</h1>
            <p className="text-sm text-slate-400">{t.sub}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {authedUser && (
              <span className="text-xs bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 px-3 py-1 rounded-full">
                {authedUser}
              </span>
            )}
            <button
              type="button"
              onClick={handleResetDemo}
              className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 hover:bg-slate-800 text-xs text-slate-300"
            >
              {t.resetDemo}
            </button>
            <button
              type="button"
              onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm"
            >
              {lang === 'ar' ? 'English' : 'العربية'}
            </button>
          </div>
        </header>

        <nav className="flex flex-wrap gap-2">
          {(['search', 'holding', 'market', 'login'] as Tab[]).map((key) => (
            <button
              type="button"
              key={key}
              onClick={() => setTab(key)}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition ${
                tab === key
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
              }`}
            >
              {t[key]}
            </button>
          ))}
        </nav>

        {tab === 'search' && (
          <section className="space-y-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(['image', 'code', 'text'] as SearchMode[]).map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => setMode(m)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                      mode === m ? 'bg-slate-100 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {m === 'image' ? t.byImage : m === 'code' ? t.byCode : t.byText}
                  </button>
                ))}
              </div>

              <label className="cursor-pointer text-xs bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg">
                {ocrLoading ? t.ocrBusy : uploadedFileName ? `OCR: ${uploadedFileName}` : t.uploadLabel}
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>
            </div>

            {uploadedPreview && (
              <div className="flex items-center gap-3 bg-slate-950 border border-slate-800 rounded-xl p-3">
                <img src={uploadedPreview} alt="Preview" className="w-16 h-16 object-cover rounded-lg" />
                <div className="text-xs text-slate-300 space-y-1">
                  <div className="font-semibold">{uploadedFileName}</div>
                  <div className="text-slate-400">{query || '—'}</div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  mode === 'code'
                    ? 'كود المعرض أو كود المصنع...'
                    : mode === 'image'
                    ? 'نص OCR / اسم الشركة من الكرتونة...'
                    : 'الشركة أو المقاس (مثال 60x120)...'
                }
                className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              />
              <input
                value={sourceFilter}
                onChange={(e) => setSourceFilter(e.target.value)}
                placeholder="مصدر الشراء / المعرض (مثال: السلاب)"
                className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              />
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
              >
                <option value="all">كل الأقسام</option>
                <option value="porcelain">بورسلين (Porcelain)</option>
                <option value="stone">حجر (Stone)</option>
                <option value="ceramic">سيراميك (Ceramic)</option>
              </select>
            </div>

            <p className="text-xs text-amber-400">{t.thresholdNote}</p>

            {filteredMatches.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-sm">{t.noResults}</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {filteredMatches.map((item) => (
                  <div key={item.id} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                    {item.imagePreview && (
                      <img src={item.imagePreview} alt={item.company} className="w-full h-36 object-cover rounded-lg" />
                    )}
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-base">{item.company}</span>
                      <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 font-semibold">
                        {item.matchScore}% Match
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 space-y-1">
                      <div>المعرض: {item.storeSource} | المقاس: {item.dimensions} | القسم: {item.category}</div>
                      <div>كود المعرض: {item.storeCode} | كود المصنع: {item.factoryCode}</div>
                      <div>الكمية: {item.boxes} كرتونة | الحالة: {item.status}</div>
                      <div>البائع: {item.sellerAlias}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => notify(`تم إرسال طلب شراء لـ ${item.id} عبر وسيط المنصة.`)}
                      className="mt-2 w-full py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400"
                    >
                      {t.requestItem}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'holding' && (
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <form
              onSubmit={handleAddHolding}
              className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3"
            >
              <h2 className="font-bold text-lg">{t.addHolding}</h2>
              <input
                value={newCompany}
                onChange={(e) => setNewCompany(e.target.value)}
                placeholder="اسم الشركة / البراند"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm"
                required
              />
              <input
                value={newStoreSource}
                onChange={(e) => setNewStoreSource(e.target.value)}
                placeholder="المعرض (مثال: السلاب)"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm"
              />
              <select
                value={newCat}
                onChange={(e) => setNewCat(e.target.value as Category)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm"
              >
                <option value="porcelain">بورسلين</option>
                <option value="stone">حجر</option>
                <option value="ceramic">سيراميك</option>
              </select>
              <input
                value={newStoreCode}
                onChange={(e) => setNewStoreCode(e.target.value)}
                placeholder="كود المعرض (مثال: SL-8841)"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm"
              />
              <input
                value={newFactoryCode}
                onChange={(e) => setNewFactoryCode(e.target.value)}
                placeholder="كود المصنع (مثال: GM-60120-N)"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={newDims}
                  onChange={(e) => setNewDims(e.target.value)}
                  placeholder="المقاس"
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm"
                />
                <input
                  type="number"
                  min={1}
                  value={newBoxes}
                  onChange={(e) => setNewBoxes(Number(e.target.value))}
                  className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <label className="block cursor-pointer text-xs bg-slate-800 hover:bg-slate-700 px-3 py-2 rounded-lg text-center">
                {newPreview ? 'تم إرفاق صورة الكرتونة' : 'إرفاق صورة الكرتونة (اختياري)'}
                <input type="file" accept="image/*" onChange={handleHoldingPhoto} className="hidden" />
              </label>
              <button type="submit" className="w-full py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm">
                حفظ في Holding
              </button>
            </form>

            <div className="lg:col-span-2 space-y-3">
              {scoredItems.map((it) => (
                <div
                  key={it.id}
                  className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/70 border border-slate-800 rounded-xl p-4"
                >
                  <div className="flex items-center gap-3">
                    {it.imagePreview && (
                      <img src={it.imagePreview} alt={it.company} className="w-12 h-12 object-cover rounded-lg" />
                    )}
                    <div>
                      <div className="font-semibold">
                        {it.company} — {it.dimensions} ({it.boxes} كرتونة)
                      </div>
                      <div className="text-xs text-slate-400">
                        معرض: {it.storeCode} | مصنع: {it.factoryCode} | الحالة: {it.status} | تطابق: {it.matchScore}%
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleMarketStatus(it.id)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs"
                  >
                    {it.status === 'holding' ? t.moveToMarket : t.backToHolding}
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {tab === 'market' && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {scoredItems
              .filter((i) => i.status === 'listed' && i.matchScore >= MATCH_THRESHOLD)
              .map((it) => (
                <div key={it.id} className="bg-slate-900/70 border border-slate-800 rounded-xl p-4 space-y-2">
                  <div className="flex justify-between">
                    <span className="font-bold">{it.company}</span>
                    <span className="text-xs text-amber-400">{it.boxes} كرتونة متاحة</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    المقاس: {it.dimensions} • كود المصنع: {it.factoryCode} • {it.sellerAlias}
                  </div>
                  <button
                    type="button"
                    onClick={() => notify(`تم حجز طلب ${it.id} بسرية تامة.`)}
                    className="w-full py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold"
                  >
                    {t.requestItem}
                  </button>
                </div>
              ))}
          </section>
        )}

        {tab === 'login' && (
          <form onSubmit={handleLogin} className="max-w-md bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-bold">{t.login}</h2>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="merchant@example.com"
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm"
              >
                تسجيل الدخول
              </button>
              {authedUser && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 text-slate-200 text-sm"
                >
                  {t.logout}
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
