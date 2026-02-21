import Store from 'electron-store';
import { app } from 'electron';
import { APP_CONSTANTS } from './constants';

interface AppConfig {
  apiKey: string;
  printerPaths: Record<string, string>; // organizationId -> printerPath (legacy)
  printerIds?: string[]; // Selected printer IDs from organization (can be multiple)
  autoStart: boolean;
  minimizeToTray: boolean;
  syncInterval: number; // seconds
  loggedIn: boolean;
  organizationId?: string;
  organizationName?: string;
}

export class ConfigService {
  public store: Store<AppConfig>;
  public readonly backendUrl: string;

  constructor() {
    // Determine backend URL based on environment
    // Development (not packaged): use 127.0.0.1 (IPv4) instead of localhost to avoid IPv6 issues
    // Production (packaged): use Render URL
    // Can be overridden via BACKEND_URL environment variable
    if (process.env.BACKEND_URL) {
      this.backendUrl = process.env.BACKEND_URL;
      console.log(`[ConfigService] Using BACKEND_URL from environment: ${this.backendUrl}`);
    } else if (app && typeof app.isPackaged === 'boolean') {
      // Use app.isPackaged to determine if we're in production
      this.backendUrl = app.isPackaged
        ? 'https://restaurant-pos-xsv9.onrender.com/api/v1'
        : 'http://127.0.0.1:5000/api/v1'; // Use 127.0.0.1 instead of localhost to force IPv4
      console.log(`[ConfigService] App isPackaged: ${app.isPackaged}, using backend URL: ${this.backendUrl}`);
    } else {
      // Fallback: use NODE_ENV if app is not available
      this.backendUrl = process.env.NODE_ENV === 'production'
        ? 'https://restaurant-pos-xsv9.onrender.com/api/v1'
        : 'http://127.0.0.1:5000/api/v1'; // Use 127.0.0.1 instead of localhost to force IPv4
      console.log(`[ConfigService] Using NODE_ENV fallback (${process.env.NODE_ENV || 'undefined'}), backend URL: ${this.backendUrl}`);
    }

    this.store = new Store<AppConfig>({
      defaults: {
        apiKey: '',
        printerPaths: {},
        autoStart: true,
        minimizeToTray: true,
        syncInterval: 30,
        loggedIn: false,
        organizationId: undefined,
        organizationName: undefined,
      },
      name: 'config',
    });
  }

  get<K extends keyof AppConfig>(key: K): AppConfig[K] {
    return this.store.get(key);
  }

  set<K extends keyof AppConfig>(key: K, value: AppConfig[K]): void {
    if (value === undefined || value === null) {
      // Use delete() to clear values in electron-store
      (this.store as any).delete(key);
    } else {
      this.store.set(key, value);
    }
  }

  getAll(): AppConfig {
    return this.store.store;
  }

  getPrinterPath(organizationId?: string): string {
    if (!organizationId) {
      return '';
    }
    const printerPaths = this.store.get('printerPaths') || {};
    return printerPaths[organizationId] || '';
  }

  setPrinterPath(organizationId: string, printerPath: string): void {
    // Clean up printer path - remove http:// or https:// if present, and trailing slashes
    let cleanedPath = printerPath.trim();
    if (cleanedPath) {
      // Remove http:// or https:// if present
      cleanedPath = cleanedPath.replace(/^(https?:\/\/)/i, '');
      // Remove trailing slash
      cleanedPath = cleanedPath.replace(/\/$/, '');
      // If it doesn't start with network:// or tcp:// or usb://, add network:// prefix
      if (cleanedPath && !cleanedPath.match(/^(network|tcp|usb):\/\//i)) {
        // If it looks like an IP:PORT, add network:// prefix
        if (cleanedPath.match(/^\d+\.\d+\.\d+\.\d+:\d+$/)) {
          cleanedPath = `network://${cleanedPath}`;
        }
      }
    }
    
    const printerPaths = this.store.get('printerPaths') || {};
    printerPaths[organizationId] = cleanedPath;
    this.store.set('printerPaths', printerPaths);
  }

  reset(): void {
    this.store.clear();
  }
}

