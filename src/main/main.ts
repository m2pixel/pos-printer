import { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } from 'electron';
import * as path from 'path';
import { autoUpdater } from 'electron-updater';
import { PrinterService } from '../printer/printer.service';
import { ApiService } from '../api/api.service';
import { QueueService } from '../api/queue.service';
import { ConfigService } from '../config/config.service';

interface AppConfig {
  apiKey: string;
  printerPath: string;
  printerIds?: string[];
  autoStart: boolean;
  minimizeToTray: boolean;
  syncInterval: number;
}

class DesktopApp {
  private mainWindow: BrowserWindow | null = null;
  private tray: Tray | null = null;
  private printerService: PrinterService;
  private apiService: ApiService;
  private queueService: QueueService;
  private configService: ConfigService;
  private isQuitting: boolean = false;

  constructor() {
    this.configService = new ConfigService();
    this.printerService = new PrinterService();
    this.apiService = new ApiService(this.configService);
    this.queueService = new QueueService(
      this.printerService,
      this.apiService,
      this.configService
    );

    this.initializeApp();
  }

  private applyAutoStart(enabled: boolean) {
    // Only works in packaged (production) app
    if (!app.isPackaged) return;
    app.setLoginItemSettings({
      openAtLogin: enabled,
      openAsHidden: true, // Start minimized to tray
      path: app.getPath('exe'),
    });
  }

  private initializeApp() {
    // Wait for Electron to be ready
    app.whenReady().then(() => {
      this.createWindow();
      this.createTray();
      this.setupIpcHandlers();
      this.setupAutoUpdater();
      this.startSyncLoop();
      // Apply saved auto-start setting on every launch
      const autoStart = this.configService.get('autoStart');
      this.applyAutoStart(!!autoStart);
    });

    app.on('window-all-closed', () => {
      // On macOS, keep app running even when all windows are closed
      // On Windows/Linux, minimize to tray if enabled, otherwise quit
      if (process.platform !== 'darwin') {
        const minimizeToTray = this.configService.get('minimizeToTray');
        if (minimizeToTray && this.mainWindow) {
          this.mainWindow.hide(); // Hide window instead of quitting
          // Ensure tray icon is visible
          if (this.tray) {
            this.tray.setToolTip('InLInePOS Printer - Kliko për të hapur');
          }
        } else {
          app.quit();
        }
      }
    });

    // Handle before-quit to ensure clean shutdown
    app.on('before-quit', (event) => {
      if (!this.isQuitting) {
        event.preventDefault();
        this.isQuitting = true;
        // Close all windows properly
        if (this.mainWindow) {
          this.mainWindow.close();
        }
        app.quit();
      }
    });

    app.on('activate', () => {
      // On macOS, recreate window when dock icon is clicked
      if (this.mainWindow === null) {
        this.createWindow();
      }
    });
  }

  private createWindow() {
    this.mainWindow = new BrowserWindow({
      width: 800,
      height: 600,
      minWidth: 600,
      minHeight: 400,
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        nodeIntegration: false,
        contextIsolation: true,
      },
      icon: path.join(__dirname, '../../assets/icon.png'),
      title: 'InLinePOS Printer',
      titleBarStyle: 'default',
      show: false, // Don't show until ready
      skipTaskbar: false, // Always show in taskbar
    });

    // Handle window close
    this.mainWindow.on('close', (event) => {
      if (!this.isQuitting) {
        const minimizeToTray = this.configService.get('minimizeToTray');
        if (minimizeToTray) {
          event.preventDefault();
          this.mainWindow?.hide();
          // Ensure tray icon is visible and window stays in taskbar
          if (this.tray) {
            this.tray.setToolTip('Restaurant Printer Desktop App - Kliko për të hapur');
          }
          // On Windows, keep window in taskbar even when hidden
          if (process.platform === 'win32' && this.mainWindow) {
            this.mainWindow.setSkipTaskbar(false);
          }
        }
      } else {
        // Destroy window on quit
        if (this.mainWindow) {
          this.mainWindow.destroy();
        }
      }
    });

    // Show window when ready
    this.mainWindow.once('ready-to-show', () => {
      this.mainWindow?.show();
    });

    // Load renderer
    // In development, always use Vite dev server
    // Check if we're in development by checking app.isPackaged
    const isDev = !app.isPackaged;
    
    if (isDev) {
      // Wait a bit for Vite dev server to be ready
      setTimeout(() => {
        this.mainWindow?.loadURL('http://localhost:3001');
        // DevTools disabled - uncomment the line below to enable
        // this.mainWindow?.webContents.openDevTools();
      }, 1000);
    } else {
      // In production, load from built files
      // In packaged app, __dirname is resources/app/dist/main/
      // So renderer is at resources/app/dist/renderer/
      const rendererPath = path.join(__dirname, '../renderer/index.html');
      console.log('Loading renderer from:', rendererPath);
      console.log('__dirname:', __dirname);
      
      this.mainWindow.loadFile(rendererPath).catch((error) => {
        console.error('Failed to load renderer:', error);
        // Try alternative path (if app is not asar)
        if (process.resourcesPath && this.mainWindow) {
          const altPath = path.join(process.resourcesPath, 'app', 'dist', 'renderer', 'index.html');
          console.log('Trying alternative path:', altPath);
          this.mainWindow.loadFile(altPath).catch((err) => {
            console.error('Failed to load from alternative path:', err);
            // Show error to user
            if (this.mainWindow) {
              this.mainWindow.webContents.send('error', 'Failed to load application UI');
            }
          });
        }
      });
    }

    // Note: close handler is already defined above, this duplicate is removed
  }

  private createTray() {
    try {
      const iconPath = path.join(__dirname, '../../assets/icon.png');
      let icon = nativeImage.createFromPath(iconPath);
      
      // If icon doesn't exist, create a simple icon
      if (icon.isEmpty()) {
        // Create a simple 16x16 icon
        icon = nativeImage.createEmpty();
      }
      
      this.tray = new Tray(icon);
      
      // On Windows, ensure tray icon is always visible
      if (process.platform === 'win32') {
        // Set icon size for Windows
        this.tray.setImage(icon.resize({ width: 16, height: 16 }));
      }
      
      const contextMenu = Menu.buildFromTemplate([
        {
          label: 'Shfaq',
          click: () => {
            if (this.mainWindow) {
              this.mainWindow.show();
              this.mainWindow.focus();
            }
          },
        },
        {
          type: 'separator',
        },
        {
          label: 'Mbyll',
          click: () => {
            this.isQuitting = true;
            if (this.mainWindow) {
              this.mainWindow.destroy();
            }
            if (this.tray) {
              this.tray.destroy();
            }
            app.quit();
          },
        },
      ]);

      this.tray.setToolTip('InLInePOS Printer');
      this.tray.setContextMenu(contextMenu);
      
      // Handle tray click - show/hide window
      this.tray.on('click', () => {
        if (this.mainWindow) {
          if (this.mainWindow.isVisible()) {
            this.mainWindow.hide();
          } else {
            this.mainWindow.show();
            this.mainWindow.focus();
          }
        }
      });
      
      // On Windows, also handle double-click
      if (process.platform === 'win32') {
        this.tray.on('double-click', () => {
          if (this.mainWindow) {
            if (this.mainWindow.isVisible()) {
              this.mainWindow.hide();
            } else {
              this.mainWindow.show();
              this.mainWindow.focus();
            }
          }
        });
      }
    } catch (error) {
      console.error('Error creating tray:', error);
    }
  }

  private setupIpcHandlers() {
    // Config handlers
    ipcMain.handle('config:get', async () => {
      const allConfig = this.configService.getAll();
      const organizationId = this.configService.get('organizationId');
      const printerIds = this.configService.get('printerIds') || [];
      
      // Get first printer path for backward compatibility (legacy)
      let printerPath = '';
      if (printerIds.length > 0 && organizationId) {
        try {
          const orgResult = await this.apiService.getOrganization();
          if (orgResult.success && orgResult.organization?.settings?.printers) {
            const firstPrinter = orgResult.organization.settings.printers.find((p: any) => 
              printerIds.includes(p.id) && p.active
            );
            if (firstPrinter) {
              printerPath = firstPrinter.path;
            }
          }
        } catch (error) {
          console.error('Error fetching printer path from organization:', error);
        }
      }
      
      // Fallback to legacy printerPath
      if (!printerPath && organizationId) {
        printerPath = this.configService.getPrinterPath(organizationId);
      }
      
      return {
        ...allConfig,
        printerPath,
        printerIds: printerIds.length > 0 ? printerIds : undefined,
        organizationId,
      };
    });

    ipcMain.handle('config:set', async (_, key: keyof AppConfig, value: any) => {
      // Handle printerPath separately - store it per organization
      if (key === 'printerPath') {
        const organizationId = this.configService.get('organizationId');
        if (organizationId) {
          this.configService.setPrinterPath(organizationId, value);
        }
      } else if (key === 'printerIds') {
        // Store printerIds array directly
        this.configService.set('printerIds', Array.isArray(value) && value.length > 0 ? value : undefined);
      } else {
        this.configService.set(key, value);
      }
      // Apply auto-start immediately when toggled
      if (key === 'autoStart') {
        this.applyAutoStart(!!value);
      }
      return true;
    });

    // Printer handlers
    ipcMain.handle('printer:getStatus', async () => {
      return this.printerService.getStatus();
    });

    ipcMain.handle('printer:scan', async () => {
      try {
        return await this.printerService.scanPrinters();
      } catch (error: any) {
        console.error('[Main] Error scanning printers:', error.message || error);
        return [];
      }
    });

    ipcMain.handle('printer:getAllPrinters', async () => {
      try {
        const organizationId = this.configService.get('organizationId');
        if (!organizationId) {
          return [];
        }
        
        // Get organization with printer settings
        const org = await this.apiService.getOrganization();
        if (!org?.settings?.printers) {
          return [];
        }

        // Get status for each printer
        const printers = await Promise.all(
          org.settings.printers.map(async (printer: any) => {
            const status = await this.printerService.getPrinterStatus(printer.path);
            return {
              id: printer.id,
              name: printer.name,
              path: printer.path,
              type: printer.type,
              active: printer.active,
              connected: status.connected,
              error: status.error,
            };
          })
        );

        return printers;
      } catch (error: any) {
        // Only log non-connection errors (connection errors are normal when backend is down)
        if (error.code !== 'ECONNREFUSED' && error.code !== 'ETIMEDOUT' && error.code !== 'ENOTFOUND') {
          console.error('[Main] Error getting all printers:', error.message || error);
        }
        return [];
      }
    });

    ipcMain.handle('printer:test', async (_, printerPath?: string) => {
      if (printerPath) {
        return await this.printerService.testPrint(printerPath);
      }
      // Fallback to default printer if no path provided
      const organizationId = this.configService.get('organizationId');
      const defaultPath = organizationId ? this.configService.getPrinterPath(organizationId) : '';
      return await this.printerService.testPrint(defaultPath);
    });

    ipcMain.handle('printer:print', async (_, jobData: any) => {
      const organizationId = this.configService.get('organizationId');
      const printerPath = organizationId ? this.configService.getPrinterPath(organizationId) : '';
      return await this.printerService.print(jobData, printerPath);
    });

    // Queue handlers
    ipcMain.handle('queue:getPending', async () => {
      return this.queueService.getPendingJobs();
    });

    ipcMain.handle('queue:getCompleted', async () => {
      return this.queueService.getCompletedJobs();
    });

    ipcMain.handle('queue:clear', async () => {
      return this.queueService.clearCompleted();
    });

    ipcMain.handle('queue:markAllPendingAsCompleted', async () => {
      return await this.queueService.markAllPendingAsCompleted();
    });

    ipcMain.handle('queue:retryJob', async (_, jobId: string) => {
      return await this.queueService.retryJob(jobId);
    });

    ipcMain.handle('queue:markJobCompleted', async (_, jobId: string) => {
      return await this.queueService.markJobCompleted(jobId);
    });

    // API handlers
    ipcMain.handle('api:getStatus', async () => {
      return this.apiService.getConnectionStatus();
    });

    ipcMain.handle('api:testConnection', async () => {
      return await this.apiService.testConnection();
    });

    ipcMain.handle('api:login', async (_, email: string, password: string) => {
      try {
        const result = await this.apiService.login(email, password);

        // Temporarily set the short-lived token so we can call the desktop-token endpoint
        this.apiService['client'].defaults.headers.common['Authorization'] = `Bearer ${result.token}`;

        // Exchange for a 365-day desktop token so the app never needs daily re-authentication.
        // Falls back to the 24h token if the exchange fails (e.g. older backend).
        const desktopToken = await this.apiService.getDesktopToken();
        const tokenToSave = desktopToken ?? result.token;

        this.configService.set('apiKey', tokenToSave);
        this.configService.set('loggedIn', true);
        if (result.organization) {
          this.configService.set('organizationId', result.organization.id);
          this.configService.set('organizationName', result.organization.name);
        }
        // Update Authorization header with the final token
        this.apiService['client'].defaults.headers.common['Authorization'] = `Bearer ${tokenToSave}`;
        return { success: true, organization: result.organization };
      } catch (error: any) {
        return { success: false, error: error.message || 'Login failed' };
      }
    });

    ipcMain.handle('api:getOrganization', async () => {
      try {
        const organization = await this.apiService.getOrganization();
        return { success: true, organization };
      } catch (error: any) {
        return { success: false, error: error.message || 'Failed to fetch organization' };
      }
    });

    ipcMain.handle('api:logout', async () => {
      this.configService.set('apiKey', '');
      this.configService.set('loggedIn', false);
      this.configService.set('organizationId', undefined);
      this.configService.set('organizationName', undefined);
      delete this.apiService['client'].defaults.headers.common['Authorization'];
      return true;
    });

    ipcMain.handle('auth:isLoggedIn', async () => {
      return this.configService.get('loggedIn') && !!this.configService.get('apiKey');
    });

    ipcMain.handle('auth:validate', async () => {
      const hasToken = this.configService.get('loggedIn') && !!this.configService.get('apiKey');
      if (!hasToken) return { valid: false, reason: 'no_token' };
      return await this.apiService.validateToken();
    });

    // Sync handlers
    ipcMain.handle('sync:start', async () => {
      return this.queueService.startSync();
    });

    ipcMain.handle('sync:stop', async () => {
      return this.queueService.stopSync();
    });

    // Window handlers
    ipcMain.handle('window:minimize', () => {
      this.mainWindow?.minimize();
    });

    ipcMain.handle('window:close', () => {
      this.mainWindow?.hide();
    });

    // Update handlers
    ipcMain.handle('update:check', () => {
      if (app.isPackaged) autoUpdater.checkForUpdates();
    });
    ipcMain.handle('update:install', () => {
      autoUpdater.quitAndInstall(false, true);
    });
  }

  private setupAutoUpdater() {
    // Auto-update only works in packaged apps
    if (!app.isPackaged) return;

    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;

    const send = (event: string, data?: any) => {
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send(event, data);
      }
    };

    autoUpdater.on('checking-for-update', () => send('update:checking'));
    autoUpdater.on('update-available', (info) => send('update:available', info));
    autoUpdater.on('update-not-available', () => send('update:not-available'));
    autoUpdater.on('download-progress', (progress) => send('update:progress', progress));
    autoUpdater.on('update-downloaded', (info) => {
      send('update:downloaded', info);
      // Also show tray notification
      if (this.tray) {
        this.tray.setToolTip(`InLinePOS Printer — Update ${info.version} i gatshëm!`);
      }
    });
    autoUpdater.on('error', (err) => {
      console.error('[AutoUpdater] Error:', err.message);
      send('update:error', err.message);
    });

    // Check for updates 10 seconds after startup, then every 2 hours
    setTimeout(() => autoUpdater.checkForUpdates(), 10_000);
    setInterval(() => autoUpdater.checkForUpdates(), 2 * 60 * 60 * 1_000);
  }

  private startSyncLoop() {
    // Start automatic sync every 5 seconds to check for new print jobs
    // This ensures desktop app picks up print jobs quickly when orders are paid
    setInterval(async () => {
      await this.queueService.syncPendingJobs();
    }, 5000); // Check every 5 seconds

    // Also sync immediately on startup
    setTimeout(() => {
      this.queueService.syncPendingJobs();
    }, 5000);
  }
}

// Start the app
new DesktopApp();

