import { PrinterService } from '../printer/printer.service';
import { ApiService } from './api.service';
import { ConfigService } from '../config/config.service';
import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';

interface PrintJob {
  id: string;
  type: 'invoice' | 'shift-report' | 'orders-report' | 'order-ticket' | 'kitchen-ticket' | 'bar-ticket';
  data: any;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  error?: string;
  createdAt: number;
  completedAt?: number;
  synced: boolean;
  retryCount?: number; // Track retry attempts
}

export class QueueService {
  private queueFile: string;
  private jobs: Map<string, PrintJob> = new Map();
  private syncInterval: NodeJS.Timeout | null = null;
  private isProcessing: boolean = false;
  private saveQueueTimeout: NodeJS.Timeout | null = null; // Debounce saveQueue calls

  constructor(
    private printerService: PrinterService,
    private apiService: ApiService,
    private configService: ConfigService
  ) {
    const userDataPath = app.getPath('userData');
    this.queueFile = path.join(userDataPath, 'print-queue.json');
    this.loadQueue();
    this.startAutoSync();
  }

  private loadQueue() {
    try {
      if (fs.existsSync(this.queueFile)) {
        const data = fs.readFileSync(this.queueFile, 'utf-8');
        const jobs = JSON.parse(data);
        this.jobs = new Map(Object.entries(jobs));
        
        // Log job statuses on load
        const allJobs = Array.from(this.jobs.values());
        if (allJobs.length > 0) {
          const statusCounts = {
            pending: allJobs.filter(j => j.status === 'pending').length,
            failed: allJobs.filter(j => j.status === 'failed').length,
            completed: allJobs.filter(j => j.status === 'completed').length,
            processing: allJobs.filter(j => j.status === 'processing').length,
          };
          console.log(`[QueueService] Loaded ${allJobs.length} jobs from queue file. Status breakdown:`, statusCounts);
        }
      }
    } catch (error) {
      console.error('Error loading queue:', error);
    }
  }

  private saveQueue() {
    // Debounce saveQueue calls to avoid excessive disk writes
    // If a save is already scheduled, cancel it and schedule a new one
    if (this.saveQueueTimeout) {
      clearTimeout(this.saveQueueTimeout);
    }
    
    this.saveQueueTimeout = setTimeout(() => {
    try {
      const jobsObj = Object.fromEntries(this.jobs);
      fs.writeFileSync(this.queueFile, JSON.stringify(jobsObj, null, 2));
        this.saveQueueTimeout = null;
    } catch (error) {
      console.error('Error saving queue:', error);
        this.saveQueueTimeout = null;
    }
    }, 500); // Wait 500ms before saving (debounce)
  }

  async addJob(job: Omit<PrintJob, 'id' | 'status' | 'createdAt' | 'synced' | 'retryCount'>): Promise<string> {
    const jobId = `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newJob: PrintJob = {
      ...job,
      id: jobId,
      status: 'pending',
      createdAt: Date.now(),
      synced: false,
      retryCount: 0,
    };

    this.jobs.set(jobId, newJob);
    this.saveQueue();

    // Try to process immediately if online
    if (this.apiService.getConnectionStatus().connected) {
      this.processJob(newJob);
    }

    return jobId;
  }

  async processJob(job: PrintJob) {
    if (this.isProcessing) {
      // Already processing - skip silently
      return;
    }

    // printerService.print() will attempt to connect if disconnected, so don't skip here

    // Check retry limit (max 3 retries)
    const retryCount = job.retryCount || 0;
    if (retryCount >= 3) {
      job.status = 'failed';
      job.error = 'Max retry limit reached. Printer may be offline or unavailable.';
      this.saveQueue();
      return;
    }

    this.isProcessing = true;
    job.status = 'processing';
    this.saveQueue();

    try {
      // Print to local printer(s)
      const organizationId = this.configService.get('organizationId');
      
      // Get printer path from job data (printerId specified in category)
      // If job has printerId, use that specific printer
      // Otherwise, use configured printers from settings
      let printerPaths: string[] = [];
      
      if (job.data?.printerId && organizationId) {
        // Job specifies a specific printer ID - use that printer
        try {
          const org = await this.apiService.getOrganization();
          if (org?.settings?.printers) {
            const printer = org.settings.printers.find(
              (p: any) => p.id === job.data.printerId && p.active
            );
            if (printer) {
              printerPaths = [printer.path];
              console.log(`[QueueService] Using printer from job data: ${printer.name} (ID: ${job.data.printerId}, path: ${printer.path})`);
            } else {
              console.log(`[QueueService] Printer ID ${job.data.printerId} from job data not found or inactive, falling back to configured printers`);
            }
          }
        } catch (error) {
          console.error('[QueueService] Error fetching printer from job data:', error);
        }
      }
      
      // Fallback: Use configured printers from settings
      if (printerPaths.length === 0) {
        const printerIds = this.configService.get('printerIds') || [];
        if (printerIds.length > 0 && organizationId) {
          try {
            const org = await this.apiService.getOrganization();
            if (org?.settings?.printers) {
              printerPaths = org.settings.printers
                .filter((p: any) => printerIds.includes(p.id) && p.active)
                .map((p: any) => p.path);
            }
          } catch (error) {
            console.error('[QueueService] Error fetching printer paths from organization:', error);
          }
        }
      }
      
      // Fallback to legacy printerPath if no printers selected
      if (printerPaths.length === 0 && organizationId) {
        const legacyPath = this.configService.getPrinterPath(organizationId);
        if (legacyPath) {
          printerPaths = [legacyPath];
        }
      }
      
      // If still no printer paths, use empty string (will use env or auto-detect)
      if (printerPaths.length === 0) {
        printerPaths = [''];
      }
      
      // Debug logging removed - only log printer path if using specific printer
      if (job.data?.printerId) {
        console.log(`[QueueService] Printing job ${job.id} (type: ${job.type}) to printer ${job.data.printerId}`);
      }
      
      // Print to all selected printers
      const printPromises = printerPaths.map(printerPath => 
        this.printerService.print(job.data, printerPath)
      );
      
      const results = await Promise.allSettled(printPromises);
      const success = results.some(result => result.status === 'fulfilled' && result.value === true);
      
      // Log results
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') {
          // Print result - only log failures
          if (!result.value) {
            console.log(`[QueueService] ⚠️  Failed to print to printer ${index + 1} (${printerPaths[index]})`);
          }
        } else {
          console.error(`[QueueService] ❌ Error printing to printer ${index + 1} (${printerPaths[index]}):`, result.reason);
        }
      });

      if (success) {
        // Print successful - no need to log every success
        job.status = 'completed';
        job.completedAt = Date.now();
        job.retryCount = 0; // Reset retry count on success
      } else {
        console.error(`[QueueService] ❌ Job ${job.id} print failed`);
        job.status = 'failed';
        job.error = 'Print failed';
        job.retryCount = (job.retryCount || 0) + 1;
      }
    } catch (error: any) {
      console.error(`[QueueService] ❌ Error printing job ${job.id}:`, error);
      job.status = 'failed';
      job.error = error.message || 'Unknown error';
      job.retryCount = (job.retryCount || 0) + 1;
    } finally {
      this.isProcessing = false;
      this.saveQueue();
    }
  }

  async syncPendingJobs() {
    // Do not skip printing when disconnected; printerService.print() will attempt
    // to connect per job. We still fetch backend jobs below.

    const connectionStatus = this.apiService.getConnectionStatus();
    if (!connectionStatus.connected) {
      console.log('Not connected to backend, but printer is connected - processing local jobs');
      // Process local pending jobs when offline but printer is connected
      const localPendingJobs = Array.from(this.jobs.values()).filter(
        (job) => job.status === 'pending' && (job.retryCount || 0) < 3
      );
      for (const job of localPendingJobs) {
        await this.processJob(job);
      }
      return;
    }

    // Check if user is logged in (has API key)
    const apiKey = this.configService.get('apiKey');
    if (!apiKey) {
      console.log('Not logged in, skipping sync');
      return;
    }

    // Declare variables outside try block so they're accessible later
    let organization: any = null;
    let autoPrintOnPaymentInvoice = false;
    let autoPrintOnOrder = false;
    let kitchenDisplayEnabled = false;

    // Fetch new jobs from backend
    try {
      // Get organization and settings (fetch once, reuse later)
      try {
        organization = await this.apiService.getOrganization();
        // Check settings from organization
        if (organization?.settings) {
          autoPrintOnPaymentInvoice = organization.settings.autoPrintOnPaymentInvoice === true;
          autoPrintOnOrder = organization.settings.autoPrintOnOrder === true;
          kitchenDisplayEnabled = organization.settings.kitchenDisplayEnabled === true;
        }
      } catch (error: any) {
        // Organization fetch failed, continue with defaults
        // Only log non-connection errors (connection errors are normal when backend is down)
        if (error.code !== 'ECONNREFUSED' && error.code !== 'ETIMEDOUT' && error.code !== 'ENOTFOUND') {
          console.error('[QueueService] Error fetching organization:', error.message || error);
        }
      }
      
      const backendJobs = await this.apiService.fetchPendingJobs();
      
      // Only log if there are new jobs
      if (backendJobs.length > 0) {
        const jobTypes = backendJobs.reduce((acc: any, job: any) => {
          acc[job.type] = (acc[job.type] || 0) + 1;
          return acc;
        }, {});
        console.log(`[QueueService] Fetched ${backendJobs.length} pending jobs from backend:`, jobTypes);
      }
      
      // Filter jobs based on settings
      // Backend already filters, but we double-check here for safety
      const filteredJobs = backendJobs.filter(job => {
        if (job.type === 'invoice') {
          return autoPrintOnPaymentInvoice === true;
        } else if (job.type === 'order-ticket' || job.type === 'kitchen-ticket' || job.type === 'bar-ticket') {
          return autoPrintOnOrder === true;
        } else if (job.type === 'shift-report' || job.type === 'orders-report') {
          // Reports should always be processed (manual print requests)
          return true;
        }
        return false; // Unknown job type, skip it
      });

      if (filteredJobs.length !== backendJobs.length) {
        console.log(`[QueueService] Filtered ${backendJobs.length - filteredJobs.length} jobs based on settings (${backendJobs.length} -> ${filteredJobs.length})`);
      }

      // Job details logging removed to reduce noise

      // Add filtered jobs to queue
      for (const backendJob of filteredJobs) {
        // Check if job already exists in local queue
        const existingJob = this.jobs.get(backendJob.id);
        
        if (!existingJob) {
          // New job, add it to queue
          const jobData = {
            ...backendJob.data,
            type: backendJob.type || 'invoice',
          };
          
          const printJob: PrintJob = {
            id: backendJob.id,
            type: backendJob.type || 'invoice',
            data: jobData,
            status: 'pending',
            createdAt: new Date(backendJob.createdAt).getTime() || Date.now(),
            synced: false,
            retryCount: 0,
          };
          this.jobs.set(backendJob.id, printJob);
          // Only log for report types (manual prints)
          if (printJob.type === 'shift-report' || printJob.type === 'orders-report') {
          console.log(`[QueueService] Added new job ${backendJob.id} to queue (type: ${printJob.type})`);
          }
        } else {
          // Job exists in queue - handle based on status
          
          if (existingJob.status === 'completed') {
            // Job is completed locally
            if (!existingJob.synced) {
              // Not synced with backend - backend is sending it again, so sync it and remove from queue
              console.log(`[QueueService] Job ${backendJob.id} is completed but not synced, syncing with backend...`);
              try {
                await this.apiService.markJobComplete(backendJob.id, true);
                existingJob.synced = true;
                // Remove from queue since it's completed and synced
                this.jobs.delete(backendJob.id);
                console.log(`[QueueService] ✅ Job ${backendJob.id} synced with backend and removed from queue`);
              } catch (error) {
                console.error(`[QueueService] Error syncing completed job ${backendJob.id}:`, error);
                // If sync fails, mark as synced anyway to avoid retrying
                existingJob.synced = true;
                this.jobs.delete(backendJob.id);
              }
            } else {
              // Already synced - backend shouldn't be sending it, but if it does, remove it from queue
              console.log(`[QueueService] ⚠️ Job ${backendJob.id} is already completed and synced, but backend is sending it again. Removing from queue.`);
              this.jobs.delete(backendJob.id);
            }
          } else if (existingJob.status === 'failed' && (existingJob.retryCount || 0) >= 3) {
            // Job has permanently failed (max retries exceeded).
            // Notify backend ONCE so it stops returning it, but keep the job in local
            // queue so staff can manually retry or dismiss via the UI action buttons.
            if (!existingJob.synced) {
              try {
                await this.apiService.markJobComplete(backendJob.id, false, existingJob.error || 'Max retries exceeded');
                existingJob.synced = true;
                this.saveQueue();
                console.log(`[QueueService] Job ${backendJob.id} (${backendJob.type}) max retries exceeded — backend notified, waiting for manual action`);
              } catch (error) {
                console.error(`[QueueService] Error notifying backend of failed job ${backendJob.id}:`, error);
              }
            }
          } else {
            // Job exists with pending/processing/failed(<3 retries) — backend is sending it again, will be retried
            if (backendJob.type === 'shift-report') {
              console.log(`[QueueService] ⚠️ Shift-report job ${backendJob.id} already exists in queue with status: ${existingJob.status}. Backend is sending it again.`);
            }
          }
        }
      }
      this.saveQueue();
    } catch (error: any) {
      // Only log non-connection errors (connection errors are normal when backend is down)
      if (error.code !== 'ECONNREFUSED' && error.code !== 'ETIMEDOUT' && error.code !== 'ENOTFOUND') {
        console.error('[QueueService] Error fetching jobs from backend:', error.message || error);
      }
    }

    // Use organization settings already fetched above (reuse instead of fetching again)
    let shouldProcessInvoiceJobs = autoPrintOnPaymentInvoice;
    let shouldProcessTicketJobs = autoPrintOnOrder;
    
    // If organization fetch failed above, try once more as fallback
    if (!organization) {
      try {
        organization = await this.apiService.getOrganization();
        if (organization?.settings) {
          shouldProcessInvoiceJobs = organization.settings.autoPrintOnPaymentInvoice === true;
          shouldProcessTicketJobs = organization.settings.autoPrintOnOrder === true;
        }
      } catch (error: any) {
        // Only log non-connection errors
        if (error.code !== 'ECONNREFUSED' && error.code !== 'ETIMEDOUT' && error.code !== 'ENOTFOUND') {
          console.error('[QueueService] Error fetching organization settings before processing:', error.message || error);
        }
        // If we can't fetch settings, don't process jobs to be safe
        shouldProcessInvoiceJobs = false;
        shouldProcessTicketJobs = false;
      }
    }
    
        if (!shouldProcessInvoiceJobs) {
          console.log(`[QueueService] ⚠️ Auto print invoice is disabled, skipping processing of pending invoice jobs`);
        }
        if (!shouldProcessTicketJobs) {
          console.log(`[QueueService] ⚠️ Auto print on order is disabled, skipping processing of pending ticket jobs`);
    }

    // Remove invoice jobs from queue if autoPrintOnPaymentInvoice is disabled
    if (!shouldProcessInvoiceJobs) {
      const invoiceJobsToRemove = Array.from(this.jobs.values()).filter(
        (job) => job.type === 'invoice' && (job.status === 'pending' || job.status === 'processing')
      );
      if (invoiceJobsToRemove.length > 0) {
        console.log(`[QueueService] Removing ${invoiceJobsToRemove.length} invoice jobs from queue (autoPrintOnPaymentInvoice is disabled)`);
        for (const job of invoiceJobsToRemove) {
          this.jobs.delete(job.id);
        }
        this.saveQueue();
      }
    }

    // Remove order-ticket jobs from queue if autoPrintOnOrder is disabled
    if (!shouldProcessTicketJobs) {
      const ticketJobsToRemove = Array.from(this.jobs.values()).filter(
        (job) => (job.type === 'order-ticket' || job.type === 'kitchen-ticket' || job.type === 'bar-ticket') && (job.status === 'pending' || job.status === 'processing')
      );
      if (ticketJobsToRemove.length > 0) {
        console.log(`[QueueService] Removing ${ticketJobsToRemove.length} order-ticket jobs from queue (autoPrintOnOrder is disabled)`);
        for (const job of ticketJobsToRemove) {
          this.jobs.delete(job.id);
        }
        this.saveQueue();
      }
    }

    // Process local pending jobs (exclude failed jobs that exceeded retry limit)
    // Filter jobs based on their type and corresponding settings
    const localPendingJobs = Array.from(this.jobs.values()).filter((job) => {
      // Check if job should be processed based on type and settings
      if (job.type === 'invoice') {
        return shouldProcessInvoiceJobs && (job.status === 'pending' || (job.status === 'completed' && !job.synced) || (job.status === 'failed' && (job.retryCount || 0) < 3));
      } else if (job.type === 'order-ticket' || job.type === 'kitchen-ticket' || job.type === 'bar-ticket') {
        return shouldProcessTicketJobs && (job.status === 'pending' || (job.status === 'completed' && !job.synced) || (job.status === 'failed' && (job.retryCount || 0) < 3));
      }
      // For other job types (shift-report, etc.), process them
      return job.status === 'pending' || (job.status === 'completed' && !job.synced) || (job.status === 'failed' && (job.retryCount || 0) < 3);
    });

    if (localPendingJobs.length === 0) {
      return;
    }

    // Process jobs silently (only log errors)
    for (const job of localPendingJobs) {
      try {
        // Try to sync completed jobs with backend
        if (job.status === 'completed' && !job.synced) {
          const success = await this.apiService.markJobComplete(job.id, true);
          if (success) {
            job.synced = true;
            this.saveQueue();
            // Sync success - no need to log
          }
        }

        // Process pending jobs or retry failed jobs (only if retry limit not exceeded)
        if (job.status === 'pending' || (job.status === 'failed' && (job.retryCount || 0) < 3)) {
          if (job.status === 'failed') {
            // Reset failed job to pending for retry (only if retry limit not exceeded)
            job.status = 'pending';
            job.error = undefined;
            this.saveQueue();
            // Retrying failed job - only log if multiple retries
            if ((job.retryCount || 0) > 1) {
              console.log(`[QueueService] Retrying failed job ${job.id} (retry: ${job.retryCount || 0})`);
            }
          } else {
            // Processing job - no need to log
          }
          await this.processJob(job);
          // After processing, check if job was completed and sync
          const updatedJob = this.jobs.get(job.id);
          if (updatedJob && updatedJob.status === 'completed' && !updatedJob.synced) {
            console.log(`[QueueService] Marking job ${job.id} as complete on backend...`);
            await this.apiService.markJobComplete(updatedJob.id, true);
            updatedJob.synced = true;
            this.saveQueue();
            console.log(`[QueueService] ✅ Job ${job.id} synced with backend`);
          }
        }
      } catch (error) {
        console.error(`Error syncing job ${job.id}:`, error);
      }
    }
  }

  /**
   * Retry a specific failed job immediately (resets retry counter).
   */
  async retryJob(jobId: string): Promise<boolean> {
    const job = this.jobs.get(jobId);
    if (!job) return false;

    job.status = 'pending';
    job.error = undefined;
    job.retryCount = 0;
    job.synced = false; // Reset so backend gets notified after successful manual retry
    this.saveQueue();

    await this.processJob(job);

    const updated = this.jobs.get(jobId);
    if (updated && updated.status === 'completed' && !updated.synced) {
      try {
        await this.apiService.markJobComplete(jobId, true);
        updated.synced = true;
        this.saveQueue();
      } catch { /* will retry on next sync */ }
    }

    return this.jobs.get(jobId)?.status === 'completed';
  }

  /**
   * Mark a single job as completed without printing (dismiss).
   */
  async markJobCompleted(jobId: string): Promise<boolean> {
    const job = this.jobs.get(jobId);
    if (!job) return false;

    job.status = 'completed';
    job.completedAt = Date.now();
    job.synced = false;
    this.saveQueue();

    try {
      await this.apiService.markJobComplete(jobId, true);
      job.synced = true;
      this.saveQueue();
    } catch { /* will sync on next cycle */ }

    return true;
  }

  getPendingJobs(): PrintJob[] {
    return Array.from(this.jobs.values()).filter(
      (job) => job.status === 'pending' || job.status === 'processing' || job.status === 'failed'
    );
  }

  getCompletedJobs(): PrintJob[] {
    return Array.from(this.jobs.values())
      .filter((job) => job.status === 'completed')
      .sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0));
  }

  async clearCompleted(): Promise<boolean> {
    const completed = Array.from(this.jobs.values()).filter(
      (job) => job.status === 'completed' && job.synced
    );

    for (const job of completed) {
      this.jobs.delete(job.id);
    }

    this.saveQueue();
    return true;
  }

  /**
   * Mark all pending jobs as completed without printing them
   * Useful when there are many old jobs in queue that shouldn't be printed
   * Also marks old completed jobs as synced if they're not already synced
   */
  async markAllPendingAsCompleted(): Promise<number> {
    const allJobs = Array.from(this.jobs.values());
    const pendingJobs = allJobs.filter(
      (job) => job.status === 'pending' || job.status === 'failed'
    );
    
    // Also mark old completed jobs that aren't synced as synced (they're already completed, just need to sync)
    const unsyncedCompletedJobs = allJobs.filter(
      (job) => job.status === 'completed' && !job.synced
    );

    // Log job statuses for debugging
    const statusCounts = {
      pending: allJobs.filter(j => j.status === 'pending').length,
      failed: allJobs.filter(j => j.status === 'failed').length,
      completed: allJobs.filter(j => j.status === 'completed').length,
      processing: allJobs.filter(j => j.status === 'processing').length,
      unsyncedCompleted: unsyncedCompletedJobs.length,
    };
    console.log(`[QueueService] Total jobs in queue: ${allJobs.length}, Status breakdown:`, statusCounts);
    console.log(`[QueueService] Found ${pendingJobs.length} jobs to mark as completed (pending: ${statusCounts.pending}, failed: ${statusCounts.failed})`);
    console.log(`[QueueService] Found ${unsyncedCompletedJobs.length} completed but unsynced jobs to sync`);

    let markedCount = 0;
    
    // Mark pending/failed jobs as completed
    for (const job of pendingJobs) {
      job.status = 'completed';
      job.completedAt = Date.now();
      job.synced = false; // Will be synced with backend in next sync cycle
      markedCount++;
    }
    
    // Mark unsynced completed jobs as synced (they're already completed, just need to sync with backend)
    for (const job of unsyncedCompletedJobs) {
      // Try to sync with backend
      try {
        await this.apiService.markJobComplete(job.id, true);
        job.synced = true;
        markedCount++; // Count these as "processed" too
      } catch (error) {
        console.error(`[QueueService] Error syncing completed job ${job.id}:`, error);
        // If sync fails, mark as synced anyway to avoid retrying
        job.synced = true;
        markedCount++;
      }
    }

    if (markedCount > 0) {
      this.saveQueue();
      console.log(`[QueueService] Marked ${markedCount} pending jobs as completed (without printing)`);
      
      // Try to sync with backend immediately
      for (const job of pendingJobs) {
        if (!job.synced) {
          try {
            const success = await this.apiService.markJobComplete(job.id, true);
            if (success) {
              job.synced = true;
              this.saveQueue();
            }
          } catch (error) {
            console.error(`[QueueService] Failed to sync job ${job.id} with backend:`, error);
            // Continue with other jobs
          }
        }
      }
    }

    return markedCount;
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
    // Clear any pending saveQueue timeout on shutdown
    if (this.saveQueueTimeout) {
      clearTimeout(this.saveQueueTimeout);
      this.saveQueueTimeout = null;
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

