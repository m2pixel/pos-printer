import { contextBridge, ipcRenderer } from 'electron';

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Config
  config: {
    get: () => ipcRenderer.invoke('config:get'),
    set: (key: string, value: any) => ipcRenderer.invoke('config:set', key, value),
  },

  // Printer
  printer: {
    getStatus: () => ipcRenderer.invoke('printer:getStatus'),
    getAllPrinters: () => ipcRenderer.invoke('printer:getAllPrinters'),
    scan: () => ipcRenderer.invoke('printer:scan'),
    test: (printerPath?: string) => ipcRenderer.invoke('printer:test', printerPath),
    print: (jobData: any) => ipcRenderer.invoke('printer:print', jobData),
  },

  // Queue
      queue: {
        getPending: () => ipcRenderer.invoke('queue:getPending'),
        getCompleted: () => ipcRenderer.invoke('queue:getCompleted'),
        clear: () => ipcRenderer.invoke('queue:clear'),
        markAllPendingAsCompleted: () => ipcRenderer.invoke('queue:markAllPendingAsCompleted'),
        retryJob: (jobId: string) => ipcRenderer.invoke('queue:retryJob', jobId),
        markJobCompleted: (jobId: string) => ipcRenderer.invoke('queue:markJobCompleted', jobId),
      },

  // API
    api: {
      getStatus: () => ipcRenderer.invoke('api:getStatus'),
      testConnection: () => ipcRenderer.invoke('api:testConnection'),
      login: (email: string, password: string) => ipcRenderer.invoke('api:login', email, password),
      logout: () => ipcRenderer.invoke('api:logout'),
      getOrganization: () => ipcRenderer.invoke('api:getOrganization'),
    },
    auth: {
      isLoggedIn: () => ipcRenderer.invoke('auth:isLoggedIn'),
      validate: () => ipcRenderer.invoke('auth:validate'),
    },

  // Sync
  sync: {
    start: () => ipcRenderer.invoke('sync:start'),
    stop: () => ipcRenderer.invoke('sync:stop'),
  },

  // Window
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    close: () => ipcRenderer.invoke('window:close'),
  },

  // Auto-updater
  update: {
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
    onChecking:    (cb: () => void)           => ipcRenderer.on('update:checking',     () => cb()),
    onAvailable:   (cb: (info: any) => void)  => ipcRenderer.on('update:available',    (_, i) => cb(i)),
    onNotAvailable:(cb: () => void)           => ipcRenderer.on('update:not-available', () => cb()),
    onProgress:    (cb: (p: any) => void)     => ipcRenderer.on('update:progress',     (_, p) => cb(p)),
    onDownloaded:  (cb: (info: any) => void)  => ipcRenderer.on('update:downloaded',   (_, i) => cb(i)),
    onError:       (cb: (msg: string) => void)=> ipcRenderer.on('update:error',        (_, m) => cb(m)),
  },
});

// Type definitions for TypeScript
declare global {
  interface Window {
    electronAPI: {
      config: {
        get: () => Promise<any>;
        set: (key: string, value: any) => Promise<boolean>;
      };
      printer: {
        getStatus: () => Promise<any>;
        getAllPrinters: () => Promise<any[]>;
        scan: () => Promise<{ type: 'usb' | 'network'; path: string; name: string; ip?: string; port?: number }[]>;
        test: (printerPath?: string) => Promise<boolean>;
        print: (jobData: any) => Promise<boolean>;
      };
      queue: {
        getPending: () => Promise<any[]>;
        getCompleted: () => Promise<any[]>;
        clear: () => Promise<boolean>;
        markAllPendingAsCompleted: () => Promise<number>;
        retryJob: (jobId: string) => Promise<boolean>;
        markJobCompleted: (jobId: string) => Promise<boolean>;
      };
      api: {
        getStatus: () => Promise<any>;
        testConnection: () => Promise<boolean>;
        login: (email: string, password: string) => Promise<{ success: boolean; error?: string; organization?: any }>;
        logout: () => Promise<boolean>;
        getOrganization: () => Promise<{ success: boolean; error?: string; organization?: any }>;
      };
      auth: {
        isLoggedIn: () => Promise<boolean>;
        validate: () => Promise<{ valid: boolean; reason?: string; offline?: boolean }>;
      };
      sync: {
        start: () => Promise<boolean>;
        stop: () => Promise<boolean>;
      };
      window: {
        minimize: () => Promise<void>;
        close: () => Promise<void>;
      };
      update: {
        check: () => Promise<void>;
        install: () => Promise<void>;
        onChecking:     (cb: () => void) => void;
        onAvailable:    (cb: (info: any) => void) => void;
        onNotAvailable: (cb: () => void) => void;
        onProgress:     (cb: (progress: any) => void) => void;
        onDownloaded:   (cb: (info: any) => void) => void;
        onError:        (cb: (msg: string) => void) => void;
      };
    };
  }
}

