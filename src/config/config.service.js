"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfigService = void 0;
const electron_store_1 = __importDefault(require("electron-store"));
class ConfigService {
    constructor() {
        this.store = new electron_store_1.default({
            defaults: {
                backendUrl: process.env.BACKEND_URL || 'https://your-backend-url.com/api/v1',
                apiKey: '',
                printerPath: '',
                autoStart: true,
                minimizeToTray: true,
                syncInterval: 30,
            },
            name: 'config',
        });
    }
    get(key) {
        return this.store.get(key);
    }
    set(key, value) {
        this.store.set(key, value);
    }
    getAll() {
        return this.store.store;
    }
    reset() {
        this.store.clear();
    }
}
exports.ConfigService = ConfigService;
