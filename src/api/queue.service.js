"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.QueueService = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const electron_1 = require("electron");
class QueueService {
    constructor(printerService, apiService, configService) {
        this.printerService = printerService;
        this.apiService = apiService;
        this.configService = configService;
        this.jobs = new Map();
        this.syncInterval = null;
        this.isProcessing = false;
        const userDataPath = electron_1.app.getPath('userData');
        this.queueFile = path.join(userDataPath, 'print-queue.json');
        this.loadQueue();
        this.startAutoSync();
    }
    loadQueue() {
        try {
            if (fs.existsSync(this.queueFile)) {
                const data = fs.readFileSync(this.queueFile, 'utf-8');
                const jobs = JSON.parse(data);
                this.jobs = new Map(Object.entries(jobs));
            }
        }
        catch (error) {
            console.error('Error loading queue:', error);
        }
    }
    saveQueue() {
        try {
            const jobsObj = Object.fromEntries(this.jobs);
            fs.writeFileSync(this.queueFile, JSON.stringify(jobsObj, null, 2));
        }
        catch (error) {
            console.error('Error saving queue:', error);
        }
    }
    async addJob(job) {
        const jobId = `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const newJob = {
            ...job,
            id: jobId,
            status: 'pending',
            createdAt: Date.now(),
            synced: false,
        };
        this.jobs.set(jobId, newJob);
        this.saveQueue();
        // Try to process immediately if online
        if (this.apiService.getConnectionStatus().connected) {
            this.processJob(newJob);
        }
        return jobId;
    }
    async processJob(job) {
        if (this.isProcessing)
            return;
        this.isProcessing = true;
        job.status = 'processing';
        this.saveQueue();
        try {
            // Print to local printer
            const success = await this.printerService.print(job.data);
            if (success) {
                job.status = 'completed';
                job.completedAt = Date.now();
            }
            else {
                job.status = 'failed';
                job.error = 'Print failed';
            }
        }
        catch (error) {
            job.status = 'failed';
            job.error = error.message || 'Unknown error';
        }
        finally {
            this.isProcessing = false;
            this.saveQueue();
        }
    }
    async syncPendingJobs() {
        const pendingJobs = Array.from(this.jobs.values()).filter((job) => job.status === 'pending' || (job.status === 'completed' && !job.synced));
        if (pendingJobs.length === 0)
            return;
        const connectionStatus = this.apiService.getConnectionStatus();
        if (!connectionStatus.connected) {
            console.log('Not connected to backend, skipping sync');
            return;
        }
        for (const job of pendingJobs) {
            try {
                // Try to sync completed jobs with backend
                if (job.status === 'completed' && !job.synced) {
                    // Mark as synced (backend already has the job)
                    job.synced = true;
                    this.saveQueue();
                }
                // Process pending jobs
                if (job.status === 'pending') {
                    await this.processJob(job);
                }
            }
            catch (error) {
                console.error(`Error syncing job ${job.id}:`, error);
            }
        }
    }
    getPendingJobs() {
        return Array.from(this.jobs.values()).filter((job) => job.status === 'pending');
    }
    getCompletedJobs() {
        return Array.from(this.jobs.values())
            .filter((job) => job.status === 'completed')
            .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
    }
    async clearCompleted() {
        const completed = Array.from(this.jobs.values()).filter((job) => job.status === 'completed' && job.synced);
        for (const job of completed) {
            this.jobs.delete(job.id);
        }
        this.saveQueue();
        return true;
    }
    startAutoSync() {
        const interval = this.configService.get('syncInterval') * 1000;
        this.syncInterval = setInterval(() => {
            this.syncPendingJobs();
        }, interval);
    }
    stopAutoSync() {
        if (this.syncInterval) {
            clearInterval(this.syncInterval);
            this.syncInterval = null;
        }
    }
    startSync() {
        this.startAutoSync();
        this.syncPendingJobs();
        return true;
    }
    stopSync() {
        this.stopAutoSync();
        return true;
    }
}
exports.QueueService = QueueService;
