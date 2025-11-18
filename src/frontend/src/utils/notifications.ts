import toast, { ToastOptions } from 'react-hot-toast';

interface NotificationOptions extends ToastOptions {
  action?: {
    label: string;
    onClick: () => void;
  };
  persistent?: boolean;
}

class NotificationManager {
  private static instance: NotificationManager;

  static getInstance(): NotificationManager {
    if (!NotificationManager.instance) {
      NotificationManager.instance = new NotificationManager();
    }
    return NotificationManager.instance;
  }

  success(message: string, options: NotificationOptions = {}) {
    const { action, persistent = false, ...toastOptions } = options;
    
    return toast.success(message, {
      duration: persistent ? Infinity : 4000,
      icon: '✅',
      style: {
        background: '#f0f9ff',
        border: '1px solid #0ea5e9',
        color: '#0c4a6e',
      },
      ...toastOptions,
    });
  }

  error(message: string, options: NotificationOptions = {}) {
    const { action, persistent = false, ...toastOptions } = options;
    
    return toast.error(message, {
      duration: persistent ? Infinity : 6000,
      icon: '❌',
      style: {
        background: '#fef2f2',
        border: '1px solid #ef4444',
        color: '#7f1d1d',
      },
      ...toastOptions,
    });
  }




}

export const notifications = NotificationManager.getInstance();

// Convenience exports 
export const {
  success: showSuccess,
  error: showError,
} = notifications;