/**
 * عميل الاتصال الموحد بالسيرفر (Backend API Client)
 * المسار المقترح: frontend/src/api/client.js
 *
 * الفائدة:
 * - يرفق التوكن (Bearer Token) تلقائياً في كل طلب.
 * - يقرأ استجابة JSON ورسائل الخطأ بأسلوب واحد واضح في كل الصفحات.
 * - يطلق حدث "auth:unauthorized" عند انتهاء الجلسة (401) ليتم تسجيل الخروج مركزياً.
 * - يدعم إرسال البيانات العادية (JSON) ورفع الصور (FormData) دون الحاجة لمكتبة خارجية.
 */

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
export const SERVER_URL = API_URL.replace(/\/api\/?$/, '');

/** اسم الحدث العام الذي يُطلق عند انتهاء جلسة المستخدم (HTTP 401) */
export const UNAUTHORIZED_EVENT = 'auth:unauthorized';

/**
 * خطأ منظم لطلبات الـ API يحتوي على كود الحالة والبيانات الراجعة من السيرفر
 */
export class ApiError extends Error {
  constructor(message, status = 0, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

/** قراءة توكن الدخول من التخزين المحلي */
export const getAuthToken = () =>
  localStorage.getItem('token') || localStorage.getItem('accessToken') || '';

/** حذف بيانات الجلسة عند تسجيل الخروج أو انتهاء الصلاحية */
export const clearAuthSession = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('accessToken');
  localStorage.removeItem('user');
};

/**
 * بناء الرابط الكامل مع تحويل معاملات البحث (params) إلى query string
 * مثال: buildUrl('/inventory/products', { status: 'active', search: 'زبادي' })
 */
const buildUrl = (endpoint, params = null) => {
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const fullUrl = endpoint.startsWith('http') ? endpoint : `${API_URL}${path}`;

  if (!params || typeof params !== 'object') {
    return fullUrl;
  }

  const searchParams = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.append(key, String(value));
    }
  });

  const queryString = searchParams.toString();
  return queryString ? `${fullUrl}?${queryString}` : fullUrl;
};

/**
 * تنفيذ أي طلب HTTP إلى السيرفر
 *
 * أمثلة استخدام:
 *   const products = await api.get('/inventory/products', { params: { status: 'active' } });
 *   const saved    = await api.post('/purchases/invoices', payload);
 *   const upload   = await api.post('/company/logo', formData);
 */
export async function apiRequest(endpoint, options = {}) {
  const {
    method = 'GET',
    body = undefined,
    params = null,
    headers = {},
    token = null,
    skipAuthRedirect = false,
  } = options;

  const isFormData = body instanceof FormData;
  const authToken = token ?? getAuthToken();

  // إعداد الهيدرز: نترك Content-Type تلقائياً إذا كان الطلب FormData (رفع ملف)
  const requestHeaders = { ...headers };
  if (!isFormData && body !== undefined && !requestHeaders['Content-Type']) {
    requestHeaders['Content-Type'] = 'application/json';
  }
  if (authToken && !requestHeaders.Authorization) {
    requestHeaders.Authorization = `Bearer ${authToken}`;
  }

  // تجهيز جسم الطلب
  let requestBody;
  if (body !== undefined) {
    requestBody = isFormData ? body : JSON.stringify(body);
  }

  const url = buildUrl(endpoint, params);
  let response;

  try {
    response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: requestBody,
    });
  } catch (networkErr) {
    throw new ApiError(
      'تعذر الاتصال بالخادم، تأكد من تشغيل الـ Backend',
      0,
      networkErr
    );
  }

  // قراءة الرد بأمان (سواء كان JSON أو فارغاً)
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await response.json().catch(() => null)
    : await response.text().catch(() => '');

  // عند انتهاء الجلسة (401)، نطلق الحدث العام ليتم تسجيل الخروج من App.jsx
  if (response.status === 401 && !skipAuthRedirect) {
    window.dispatchEvent(
      new CustomEvent(UNAUTHORIZED_EVENT, {
        detail: { message: 'انتهت جلسة تسجيل الدخول، يرجى تسجيل الدخول مرة أخرى' },
      })
    );
  }

  if (!response.ok) {
    const serverMessage =
      (data && typeof data === 'object' && data.message) ||
      `حدث خطأ غير متوقع (رمز ${response.status})`;
    throw new ApiError(serverMessage, response.status, data);
  }

  return data;
}

/** اختصارات واضحة وسهلة القراءة لكل نوع طلب */
export const api = {
  get: (endpoint, options = {}) =>
    apiRequest(endpoint, { ...options, method: 'GET' }),

  post: (endpoint, body, options = {}) =>
    apiRequest(endpoint, { ...options, method: 'POST', body }),

  put: (endpoint, body, options = {}) =>
    apiRequest(endpoint, { ...options, method: 'PUT', body }),

  patch: (endpoint, body, options = {}) =>
    apiRequest(endpoint, { ...options, method: 'PATCH', body }),

  delete: (endpoint, options = {}) =>
    apiRequest(endpoint, { ...options, method: 'DELETE' }),
};
