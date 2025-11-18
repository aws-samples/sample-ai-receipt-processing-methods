// Local storage utilities for offline functionality

const STORAGE_KEYS = {
  LOCAL_EXPENSES: 'local-expenses',
  LOCAL_RECEIPTS: 'local-receipts',
  USER_PREFERENCES: 'user-preferences',
  CACHED_DATA: 'cached-data',
} as const;

// Generic storage functions
export const storage = {
  get: <T>(key: string): T | null => {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : null;
    } catch (error) {
      console.error(`Error reading from localStorage key "${key}":`, error);
      return null;
    }
  },

  set: <T>(key: string, value: T): void => {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.error(`Error writing to localStorage key "${key}":`, error);
    }
  },

  remove: (key: string): void => {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.error(`Error removing localStorage key "${key}":`, error);
    }
  },

  clear: (): void => {
    try {
      localStorage.clear();
    } catch (error) {
      console.error('Error clearing localStorage:', error);
    }
  },
};

// Local expenses management
export const expenseStorage = {
  getLocalExpenses: () => {
    return storage.get<any[]>(STORAGE_KEYS.LOCAL_EXPENSES) || [];
  },

  addLocalExpense: (expense: any) => {
    const expenses = expenseStorage.getLocalExpenses();
    expenses.push(expense);
    storage.set(STORAGE_KEYS.LOCAL_EXPENSES, expenses);
  },

  updateLocalExpense: (expenseId: string, updates: any) => {
    const expenses = expenseStorage.getLocalExpenses();
    const index = expenses.findIndex(e => e.id === expenseId);
    if (index !== -1) {
      expenses[index] = { ...expenses[index], ...updates };
      storage.set(STORAGE_KEYS.LOCAL_EXPENSES, expenses);
    }
  },

  removeLocalExpense: (expenseId: string) => {
    const expenses = expenseStorage.getLocalExpenses();
    const filteredExpenses = expenses.filter(e => e.id !== expenseId);
    storage.set(STORAGE_KEYS.LOCAL_EXPENSES, filteredExpenses);
  },

  clearLocalExpenses: () => {
    storage.remove(STORAGE_KEYS.LOCAL_EXPENSES);
  },
};

// Receipt storage for offline viewing
export const receiptStorage = {
  storeReceipt: (receiptId: string, imageData: string) => {
    storage.set(`receipt-${receiptId}`, imageData);
  },

  getReceipt: (receiptId: string): string | null => {
    return storage.get<string>(`receipt-${receiptId}`);
  },

  removeReceipt: (receiptId: string) => {
    storage.remove(`receipt-${receiptId}`);
  },

  getAllReceiptIds: (): string[] => {
    const keys = Object.keys(localStorage);
    return keys
      .filter(key => key.startsWith('receipt-'))
      .map(key => key.replace('receipt-', ''));
  },

  clearAllReceipts: () => {
    const receiptIds = receiptStorage.getAllReceiptIds();
    receiptIds.forEach(id => receiptStorage.removeReceipt(id));
  },
};

// User preferences
export const preferencesStorage = {
  getPreferences: () => {
    return storage.get<any>(STORAGE_KEYS.USER_PREFERENCES) || {
      notifications: {
        email: true,
        push: false,
      },
      autoCategories: true,
      defaultCategory: 'other',
      defaultPaymentMethod: 'credit_card',
    };
  },

  updatePreferences: (updates: any) => {
    const current = preferencesStorage.getPreferences();
    const updated = { ...current, ...updates };
    storage.set(STORAGE_KEYS.USER_PREFERENCES, updated);
  },

  clearPreferences: () => {
    storage.remove(STORAGE_KEYS.USER_PREFERENCES);
  },
};

// Cache management for API responses
export const cacheStorage = {
  set: (key: string, data: any, ttl: number = 5 * 60 * 1000) => { // 5 minutes default
    const cacheItem = {
      data,
      timestamp: Date.now(),
      ttl,
    };
    storage.set(`cache-${key}`, cacheItem);
  },

  get: <T>(key: string): T | null => {
    const cacheItem = storage.get<any>(`cache-${key}`);
    if (!cacheItem) return null;

    const { data, timestamp, ttl } = cacheItem;
    const isExpired = Date.now() - timestamp > ttl;

    if (isExpired) {
      storage.remove(`cache-${key}`);
      return null;
    }

    return data;
  },

  remove: (key: string) => {
    storage.remove(`cache-${key}`);
  },

  clear: () => {
    const keys = Object.keys(localStorage);
    keys
      .filter(key => key.startsWith('cache-'))
      .forEach(key => localStorage.removeItem(key));
  },
};

// Storage size management
export const storageUtils = {
  getStorageSize: (): number => {
    let total = 0;
    for (const key in localStorage) {
      if (localStorage.hasOwnProperty(key)) {
        total += localStorage[key].length + key.length;
      }
    }
    return total;
  },

  getStorageSizeFormatted: (): string => {
    const bytes = storageUtils.getStorageSize();
    const kb = bytes / 1024;
    const mb = kb / 1024;

    if (mb > 1) {
      return `${mb.toFixed(2)} MB`;
    } else if (kb > 1) {
      return `${kb.toFixed(2)} KB`;
    } else {
      return `${bytes} bytes`;
    }
  },

  isStorageAvailable: (): boolean => {
    try {
      const test = '__storage_test__';
      localStorage.setItem(test, test);
      localStorage.removeItem(test);
      return true;
    } catch (error) {
      return false;
    }
  },

  cleanupExpiredCache: () => {
    const keys = Object.keys(localStorage);
    keys
      .filter(key => key.startsWith('cache-'))
      .forEach(key => {
        const cacheItem = storage.get<any>(key);
        if (cacheItem) {
          const { timestamp, ttl } = cacheItem;
          const isExpired = Date.now() - timestamp > ttl;
          if (isExpired) {
            localStorage.removeItem(key);
          }
        }
      });
  },
};