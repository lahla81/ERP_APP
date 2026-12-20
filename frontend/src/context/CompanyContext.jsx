import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getAuthToken } from '../api/client';

/**
 * سياق مشترك لبيانات الشركة (الاسم، الشعار، التواصل، العملة، وتذييل الإيصالات)
 * المسار: frontend/src/context/CompanyContext.jsx
 *
 * الاستخدام:
 * 1. لفّ محتوى التطبيق داخل <CompanyProvider token={token}> مرة واحدة في App.jsx
 * 2. في أي صفحة أو نافذة طباعة:
 *      const { company, currency, refreshCompany } = useCompany();
 */

const DEFAULT_COMPANY = {
  company_name: 'هيلثي دمنهور',
  currency: 'ج.م',
  receipt_footer: 'شكراً لتسوقكم معنا',
};

const CompanyContext = createContext({
  company: DEFAULT_COMPANY,
  currency: DEFAULT_COMPANY.currency,
  loading: false,
  refreshCompany: async () => null,
  setCompany: () => {},
});

export function CompanyProvider({ token = null, children }) {
  const [company, setCompany] = useState(DEFAULT_COMPANY);
  const [loading, setLoading] = useState(false);

  const refreshCompany = useCallback(async () => {
    const activeToken = token ?? getAuthToken();
    if (!activeToken) {
      setCompany(DEFAULT_COMPANY);
      return null;
    }

    setLoading(true);
    try {
      const data = await api.get('/company', { token: activeToken, skipAuthRedirect: true });
      if (data && typeof data === 'object') {
        const merged = { ...DEFAULT_COMPANY, ...data };
        setCompany(merged);
        return merged;
      }
      return null;
    } catch {
      // في حال عدم توفر /api/company نكتفي بالبيانات الافتراضية دون تعطيل الواجهة
      return null;
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    refreshCompany();
  }, [refreshCompany]);

  const currency = company?.currency || DEFAULT_COMPANY.currency;

  return (
    <CompanyContext.Provider value={{ company, currency, loading, refreshCompany, setCompany }}>
      {children}
    </CompanyContext.Provider>
  );
}

/** قراءة بيانات الشركة الحالية من أي مكوّن داخل التطبيق */
export function useCompany() {
  return useContext(CompanyContext);
}
