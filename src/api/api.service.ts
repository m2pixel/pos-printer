import axios, { AxiosInstance } from 'axios';
import { ConfigService } from '../config/config.service';

interface ConnectionStatus {
  connected: boolean;
  lastCheck: number;
  error?: string;
}

export class ApiService {
  private client: AxiosInstance;
  private connectionStatus: ConnectionStatus = {
    connected: false,
    lastCheck: 0,
  };

  constructor(private configService: ConfigService) {
    // Backend URL is static and comes from ConfigService
    this.client = axios.create({
      baseURL: this.configService.backendUrl,
      timeout: 10000,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Add API key to headers if available
    const apiKey = this.configService.get('apiKey');
    if (apiKey) {
      this.client.defaults.headers.common['Authorization'] = `Bearer ${apiKey}`;
    }

    // Update API key when config changes
    this.configService.store.onDidChange('apiKey', (newValue) => {
      if (newValue) {
        this.client.defaults.headers.common['Authorization'] = `Bearer ${newValue}`;
      } else {
        delete this.client.defaults.headers.common['Authorization'];
      }
    });

    // Check connection on startup
    this.checkConnection();
  }

  async checkConnection(): Promise<boolean> {
    try {
      const response = await this.client.get('/health', { timeout: 5000 });
      this.connectionStatus = {
        connected: true,
        lastCheck: Date.now(),
      };
      return true;
    } catch (error: any) {
      this.connectionStatus = {
        connected: false,
        lastCheck: Date.now(),
        error: error.message || 'Connection failed',
      };
      return false;
    }
  }

  async testConnection(): Promise<boolean> {
    return await this.checkConnection();
  }

  getConnectionStatus(): ConnectionStatus {
    // Auto-refresh if last check was more than 30 seconds ago
    if (Date.now() - this.connectionStatus.lastCheck > 30000) {
      this.checkConnection();
    }
    return this.connectionStatus;
  }

  async fetchPendingJobs(): Promise<any[]> {
    try {
      const response = await this.client.get('/printing/jobs/pending');
      return response.data.jobs || [];
    } catch (error: any) {
      // Only log non-connection errors (connection errors are normal when backend is down)
      if (error.code !== 'ECONNREFUSED' && error.code !== 'ETIMEDOUT' && error.code !== 'ENOTFOUND') {
        console.error('[ApiService] Error fetching pending jobs:', error.message || error);
      }
      return [];
    }
  }

  async markJobComplete(jobId: string, success: boolean, error?: string): Promise<boolean> {
    try {
      await this.client.post(`/printing/jobs/${jobId}/complete`, {
        success,
        error,
      });
      return true;
    } catch (error: any) {
      // Only log non-connection errors
      if (error.code !== 'ECONNREFUSED' && error.code !== 'ETIMEDOUT' && error.code !== 'ENOTFOUND') {
        console.error('[ApiService] Error marking job complete:', error.message || error);
      }
      return false;
    }
  }

  /**
   * Exchanges the current short-lived access token for a 365-day desktop token.
   * Called immediately after a successful login so the desktop app never needs
   * re-authentication as long as the organization exists.
   */
  async getDesktopToken(): Promise<string | null> {
    try {
      const response = await this.client.post('/auth/desktop-token');
      return response.data.token ?? null;
    } catch (error: any) {
      console.error('[ApiService] Failed to get desktop token:', error.message || error);
      return null;
    }
  }

  async login(email: string, password: string): Promise<{ token: string; organization: any }> {
    try {
      // Use the same client with baseURL (/api/v1/auth/login)
      const response = await this.client.post('/auth/login', {
        email,
        password,
      });
      return response.data;
    } catch (error: any) {
      // Always log login errors (they're important)
      const errorMessage = error.response?.data?.message || error.message || 'Login failed';
      console.error('[ApiService] Login error:', errorMessage);
      throw new Error(errorMessage);
    }
  }

  async getOrganization(): Promise<any> {
    try {
      const response = await this.client.get('/organization');
      return response.data;
    } catch (error: any) {
      // Only log non-connection errors (connection errors are normal when backend is down)
      if (error.code !== 'ECONNREFUSED' && error.code !== 'ETIMEDOUT' && error.code !== 'ENOTFOUND') {
        console.error('[ApiService] Error fetching organization:', error.message || error);
      }
      throw new Error(error.response?.data?.message || 'Failed to fetch organization');
    }
  }

  /**
   * Validates the stored JWT token against the server.
   * - Returns { valid: true } if token is accepted.
   * - Returns { valid: false, reason: 'unauthorized' } on 401/403 (expired/invalid token).
   * - Returns { valid: true, offline: true } when server is unreachable (don't log out offline users).
   */
  async validateToken(): Promise<{ valid: boolean; reason?: string; offline?: boolean }> {
    try {
      await this.client.get('/organization', { timeout: 5000 });
      return { valid: true };
    } catch (error: any) {
      const status = error.response?.status;
      if (status === 401 || status === 403) {
        return { valid: false, reason: 'unauthorized' };
      }
      // Network error (ECONNREFUSED, ETIMEDOUT, etc.) — server may be down, keep user logged in
      return { valid: true, offline: true };
    }
  }
}

