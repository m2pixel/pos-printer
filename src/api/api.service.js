"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ApiService = void 0;
const axios_1 = __importDefault(require("axios"));
class ApiService {
    constructor(configService) {
        this.configService = configService;
        this.connectionStatus = {
            connected: false,
            lastCheck: 0,
        };
        this.client = axios_1.default.create({
            baseURL: this.configService.get('backendUrl'),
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
            }
            else {
                delete this.client.defaults.headers.common['Authorization'];
            }
        });
        // Update base URL when config changes
        this.configService.store.onDidChange('backendUrl', (newValue) => {
            this.client.defaults.baseURL = newValue;
        });
        // Check connection on startup
        this.checkConnection();
    }
    async checkConnection() {
        try {
            const response = await this.client.get('/health', { timeout: 5000 });
            this.connectionStatus = {
                connected: true,
                lastCheck: Date.now(),
            };
            return true;
        }
        catch (error) {
            this.connectionStatus = {
                connected: false,
                lastCheck: Date.now(),
                error: error.message || 'Connection failed',
            };
            return false;
        }
    }
    async testConnection() {
        return await this.checkConnection();
    }
    getConnectionStatus() {
        // Auto-refresh if last check was more than 30 seconds ago
        if (Date.now() - this.connectionStatus.lastCheck > 30000) {
            this.checkConnection();
        }
        return this.connectionStatus;
    }
    async fetchPendingJobs() {
        try {
            const response = await this.client.get('/printing/jobs/pending');
            return response.data.jobs || [];
        }
        catch (error) {
            console.error('Error fetching pending jobs:', error);
            return [];
        }
    }
    async markJobComplete(jobId, success, error) {
        try {
            await this.client.post(`/printing/jobs/${jobId}/complete`, {
                success,
                error,
            });
            return true;
        }
        catch (error) {
            console.error('Error marking job complete:', error);
            return false;
        }
    }
}
exports.ApiService = ApiService;
