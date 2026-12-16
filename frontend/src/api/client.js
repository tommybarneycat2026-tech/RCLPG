const API_URL = import.meta.env.VITE_API_URL || "/api";

const DEFAULT_TIMEOUT_MS = 60000; // long enough for report/PDF downloads

function getToken() {
  return localStorage.getItem("rclpg_token");
}

function getExpiry() {
  return localStorage.getItem("rclpg_expires_at");
}

export { getToken, getExpiry };

export function clearSession() {
  localStorage.removeItem("rclpg_token");
  localStorage.removeItem("rclpg_expires_at");
  localStorage.removeItem("rclpg_admin");
}

class ApiError extends Error {
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code; // "TIMEOUT" | "NETWORK" | "HTTP"
  }
}

// Plain-language fallback when the server gives no usable message.
function friendlyStatusMessage(status) {
  if (status === 400) return "Some of the information entered is not valid. Please check and try again.";
  if (status === 401) return "Your session has ended. Please log in again.";
  if (status === 403) return "You don't have permission to do this.";
  if (status === 404) return "The item you're looking for could not be found. It may have been removed.";
  if (status === 408) return "The connection is too slow. Please try again.";
  if (status === 409) return "This conflicts with existing data. Please refresh and try again.";
  if (status === 413) return "The submitted data is too large.";
  if (status === 429) return "Too many requests. Please wait a moment and try again.";
  if (status === 502 || status === 503 || status === 504) {
    return "The server is temporarily unavailable. Please try again in a moment.";
  }
  if (status >= 500) return "Something went wrong on our end. Please try again in a moment.";
  return "Something went wrong. Please try again.";
}

// Hide technical server text (e.g. "Internal server error", stack-like output) from users.
function isTechnicalMessage(message) {
  return (
    !message ||
    typeof message !== "string" ||
    /^(internal server error|request failed|error)$/i.test(message.trim()) ||
    /\b(ECONN\w+|SQLSTATE|syntax error at|relation ".+" does not exist|undefined is not|cannot read propert)/i.test(message)
  );
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function isSessionExpired() {
  const expiry = getExpiry();
  if (!expiry) return true;
  return new Date() >= new Date(expiry);
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === "AbortError") {
      throw new ApiError("The connection is too slow. Please try again.", {
        code: "TIMEOUT",
      });
    }
    throw new ApiError(
      "Can't reach the server. Check your internet connection.",
      { code: "NETWORK" },
    );
  } finally {
    clearTimeout(timer);
  }
}

async function request(
  path,
  options = {},
  { timeoutMs = DEFAULT_TIMEOUT_MS } = {},
) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };

  const token = getToken();
  if (token && !isSessionExpired()) {
    headers.Authorization = `Bearer ${token}`;
  }

  const selectedBranchId = localStorage.getItem('rclpg_selected_branch_id');
  if (selectedBranchId) headers['X-Branch-Id'] = selectedBranchId;

  const response = await fetchWithTimeout(
    `${API_URL}${path}`,
    { ...options, headers },
    timeoutMs,
  );

  if (response.status === 401) {
    clearSession();
    if (!path.includes("/auth/login")) {
      window.location.href = "/login";
    }
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    let data;
    try {
      data = await response.json();
    } catch {
      throw new ApiError(friendlyStatusMessage(response.ok ? 500 : response.status), {
        status: response.status,
        code: "HTTP",
      });
    }
    if (!response.ok) {
      const message = isTechnicalMessage(data?.message)
        ? friendlyStatusMessage(response.status)
        : data.message;
      throw new ApiError(message, {
        status: response.status,
        code: "HTTP",
      });
    }
    return data;
  }

  // Non-JSON error (e.g. HTML 502/504 from a proxy) must not look like success
  if (!response.ok) {
    throw new ApiError(friendlyStatusMessage(response.status), {
      status: response.status,
      code: "HTTP",
    });
  }

  return response; // blobs/downloads
}

function isRetryable(err) {
  return (
    err.code === "TIMEOUT" ||
    err.code === "NETWORK" ||
    [502, 503, 504].includes(err.status)
  );
}

async function requestWithRetry(
  path,
  options = {},
  { attempts = 3, delayMs = 1500, timeoutMs } = {},
) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await request(path, options, { timeoutMs });
    } catch (err) {
      lastError = err;
      if (attempt === attempts || !isRetryable(err)) throw err;
      await delay(delayMs * attempt); // 1.5s, 3s, ...
    }
  }
  throw lastError;
}

export const api = {
  login: (username, password) =>
    requestWithRetry(
      "/auth/login",
      {
        method: "POST",
        body: JSON.stringify({ username, password }),
      },
      { attempts: 3, delayMs: 1500, timeoutMs: 15000 },
    ),
  register: (name, username, email, password, phoneNumber) =>
    request("/auth/register", {
      method: "POST",
      body: JSON.stringify({ name, username, email, password, phoneNumber }),
    }),
  me: () => request("/auth/me"),
  getProfile: () => request("/users/me"),
  updateProfile: (body) =>
    request("/users/me", { method: "PUT", body: JSON.stringify(body) }),
  getUsers: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/users${qs ? `?${qs}` : ""}`);
  },
  getUser: (adminId) => request(`/users/${adminId}`),
  updateUser: (adminId, body) =>
    request(`/users/${adminId}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteUser: (adminId) =>
    request(`/users/${adminId}`, { method: "DELETE" }),
  archiveUser: (adminId) =>
    request(`/users/${adminId}/archive`, { method: "PATCH" }),
  createUser: (body) =>
    request("/users", { method: "POST", body: JSON.stringify(body) }),
  getMetrics: () => request("/dashboard/metrics"),
  getSummaryCards: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/dashboard/summary-cards${qs ? `?${qs}` : ""}`);
  },
  getProducts: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/products${qs ? `?${qs}` : ""}`);
  },
  createProduct: (body) =>
    request("/products", { method: "POST", body: JSON.stringify(body) }),
  addProductStock: (productId, body) =>
    request(`/products/${productId}/stock`, { method: "PATCH", body: JSON.stringify(body) }),
  transferProductStock: (productId, body) =>
    request(`/products/${productId}/transfer`, { method: "POST", body: JSON.stringify(body) }),
  archiveProduct: (productId, body = {}) =>
    request(`/products/${productId}/archive`, { method: "PATCH", body: JSON.stringify(body) }),
  updateProduct: (productId, body) =>
    request(`/products/${productId}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deleteProduct: (productId, body = {}) =>
    request(`/products/${productId}`, { method: "DELETE", body: JSON.stringify(body) }),
  getWeeklySummary: () => request("/products/summary/weekly"),
  getBrandOverview: () => request("/products/summary/brands"),
  getSalesReport: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/dashboard/sales-report${qs ? `?${qs}` : ""}`);
  },
  getDailyMetrics: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/dashboard/daily-metrics${qs ? `?${qs}` : ""}`);
  },
  getUtilitySalesReport: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/dashboard/utility-report${qs ? `?${qs}` : ""}`);
  },
  getCustomers: (params = {}) => {
    if (typeof params === "string") params = { search: params };
    const qs = new URLSearchParams(params).toString();
    return request(`/customers${qs ? `?${qs}` : ""}`);
  },
  getCustomerTypes: () => request("/customer-types"),
  getSales: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/sales?${qs}`);
  },
  createSale: (body) =>
    request("/sales", { method: "POST", body: JSON.stringify(body) }),
  updateSale: (saleId, body) =>
    request(`/sales/${saleId}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteSale: (saleId) => request(`/sales/${saleId}`, { method: "DELETE" }),
  getCredits: () => request("/credits"),
  getCreditSummary: (saleId) => request(`/credits/${saleId}/summary`),
  getCreditHistory: (saleId) => request(`/credits/${saleId}/history`),
  createCreditPayment: (saleId, amount) =>
    request(`/credits/${saleId}/payments`, {
      method: "POST",
      body: JSON.stringify({ amount }),
    }),
  updateCreditPayment: (creditId, amount) =>
    request(`/credits/${creditId}`, {
      method: "PUT",
      body: JSON.stringify({ amount }),
    }),
  deleteCreditPayment: (creditId) =>
    request(`/credits/${creditId}`, { method: "DELETE" }),
  getExpenses: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/expenses${qs ? `?${qs}` : ""}`);
  },
  getExpenseCategories: () => request("/expenses/categories"),
  getUniqueExpenseNames: (branchId) => {
    const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : "";
    return request(`/expenses/names${qs}`);
  },
  createExpense: (body) =>
    request("/expenses", { method: "POST", body: JSON.stringify(body) }),
  updateExpense: (expensesId, body) =>
    request(`/expenses/${expensesId}`, {
      method: "PUT",
      body: JSON.stringify(body),
    }),
  deleteExpense: (expensesId) =>
    request(`/expenses/${expensesId}`, { method: "DELETE" }),
  getBrands: () => request("/brands"),
  createBrand: (name) =>
    request("/brands", { method: "POST", body: JSON.stringify({ name }) }),
  exportReport: async (params) => {
    const qs = new URLSearchParams(params).toString();
    const response = await request(`/dashboard/export?${qs}`);
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="(.+)"/);
    const filename =
      match?.[1] || `RCLPG_Report.${params.format === "pdf" ? "pdf" : "xlsx"}`;
    return { blob, filename };
  },
  downloadSalesReport: async (params) => {
    const qs = new URLSearchParams(params).toString();
    const response = await request(`/dashboard/download-sales-report?${qs}`);
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="(.+)"/);
    const filename = match?.[1] || `RCLPG_Sales_Report_${Date.now()}.pdf`;
    return { blob, filename };
  },
  downloadSalesLog: async (params) => {
    const qs = new URLSearchParams(params).toString();
    const response = await request(`/dashboard/download-sales-log?${qs}`);
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="(.+)"/);
    const filename = match?.[1] || `RCLPG_Sales_Log_${Date.now()}.pdf`;
    return { blob, filename };
  },
  downloadCreditLog: async (params) => {
    const qs = new URLSearchParams(params).toString();
    const response = await request(`/dashboard/download-credit-log?${qs}`);
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="(.+)"/);
    const filename = match?.[1] || `RCLPG_Credit_Log_${Date.now()}.pdf`;
    return { blob, filename };
  },
  downloadExpenseLog: async (params) => {
    const qs = new URLSearchParams(params).toString();
    const response = await request(`/dashboard/download-expense-log?${qs}`);
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="(.+)"/);
    const filename = match?.[1] || `RCLPG_Expense_Log_${Date.now()}.pdf`;
    return { blob, filename };
  },
  downloadUtilitySales: async (params) => {
    const qs = new URLSearchParams(params).toString();
    const response = await request(`/utilities/sales/export?${qs}`);
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="(.+)"/);
    const filename = match?.[1] || `RCLPG_Utility_Sales_${Date.now()}.pdf`;
    return { blob, filename };
  },
  downloadCustomerList: async (params) => {
    const qs = new URLSearchParams(params).toString();
    const response = await request(`/customers/export?${qs}`);
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="(.+)"/);
    const filename = match?.[1] || `RCLPG_Customer_List_${Date.now()}.pdf`;
    return { blob, filename };
  },
  getUtilities: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/utilities${qs ? `?${qs}` : ""}`);
  },
  createUtility: (body) => request("/utilities", { method: "POST", body: JSON.stringify(body) }),
  updateUtility: (utilityId, body) => request(`/utilities/${utilityId}`, { method: "PUT", body: JSON.stringify(body) }),
  archiveUtility: (utilityId) => request(`/utilities/${utilityId}`, { method: "DELETE" }),
  addUtilityStock: (utilityId, body) => request(`/utilities/${utilityId}/stock`, { method: "PATCH", body: JSON.stringify(body) }),
  transferUtilityStock: (utilityId, body) => request(`/utilities/${utilityId}/transfer`, { method: "POST", body: JSON.stringify(body) }),
  getUtilitySales: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/utilities/sales${qs ? `?${qs}` : ""}`);
  },
  createUtilitySale: (body) => request("/utilities/sales", { method: "POST", body: JSON.stringify(body) }),
  updateUtilitySale: (saleId, body) => request(`/utilities/sales/${saleId}`, { method: "PUT", body: JSON.stringify(body) }),
  deleteUtilitySale: (saleId) => request(`/utilities/sales/${saleId}`, { method: "DELETE" }),
  getAuditLogs: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/audit-logs${qs ? `?${qs}` : ""}`);
  },
  getAuditLogOptions: () => request("/audit-logs/options"),
  countAuditLogs: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/audit-logs/count${qs ? `?${qs}` : ""}`);
  },
  downloadAuditLogs: async (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    const response = await request(`/audit-logs/export${qs ? `?${qs}` : ""}`);
    const blob = await response.blob();
    const disposition = response.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="(.+)"/);
    const filename = match?.[1] || `RCLPG_Audit_Logs_${Date.now()}.pdf`;
    return { blob, filename };
  },
  deleteAuditLogs: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/audit-logs${qs ? `?${qs}` : ""}`, { method: "DELETE" });
  },
  getBranches: () => request("/branches"),
  createBranch: (body) => request("/branches", { method: "POST", body: JSON.stringify(body) }),
  updateBranch: (branchId, body) => request(`/branches/${branchId}`, { method: "PUT", body: JSON.stringify(body) }),
  deactivateBranch: (branchId) => request(`/branches/${branchId}/deactivate`, { method: "PATCH" }),
  createCustomer: (body) =>
    request("/customers", { method: "POST", body: JSON.stringify(body) }),
  updateCustomer: (customerId, body) =>
    request(`/customers/${customerId}`, { method: "PUT", body: JSON.stringify(body) }),
  archiveCustomer: (customerId) =>
    request(`/customers/${customerId}/archive`, { method: "PATCH" }),
  getCustomerPurchaseInsights: (params = {}) => {
    const qs = new URLSearchParams(params).toString();
    return request(`/customers/purchase-insights${qs ? `?${qs}` : ""}`);
  },
  getProvinces: () => request("/locations/provinces"),
  getMunicipalities: (provinceCode) =>
    request(`/locations/municipalities?province_code=${encodeURIComponent(provinceCode)}`),
  getBarangays: (municipalityCode) =>
    request(`/locations/barangays?municipality_code=${encodeURIComponent(municipalityCode)}`),
};

export function saveSession({ token, expiresAt, admin }) {
  localStorage.setItem("rclpg_token", token);
  localStorage.setItem("rclpg_expires_at", expiresAt);
  localStorage.setItem("rclpg_admin", JSON.stringify(admin));
}

export function getStoredAdmin() {
  const raw = localStorage.getItem("rclpg_admin");
  if (!raw || raw === "undefined") return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export const formatCurrency = (value) =>
  new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP" }).format(
    Number(value) || 0,
  );