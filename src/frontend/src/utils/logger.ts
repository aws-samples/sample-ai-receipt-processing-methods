/**
 * Logger for Receipt Processing
 * Provides structured logging with timestamps and categories
 */

type LogLevel = 'info' | 'warn' | 'error';

class Logger {
  private static instance: Logger;

  static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  private formatMessage(level: LogLevel, category: string, message: string): string {
    const timestamp = new Date().toISOString();
    return `[${timestamp}] [${level.toUpperCase()}] [${category}] ${message}`;
  }

  info(category: string, message: string, data?: any) {
    console.log(this.formatMessage('info', category, message), data || '');
  }

  warn(category: string, message: string, data?: any) {
    console.warn(this.formatMessage('warn', category, message), data || '');
  }

  error(category: string, message: string, data?: any) {
    console.error(this.formatMessage('error', category, message), data || '');
  }
}

// Create singleton instance
export const logger = Logger.getInstance();