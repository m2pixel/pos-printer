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
exports.PrinterService = void 0;
const escpos = __importStar(require("escpos"));
class PrinterService {
    constructor() {
        this.printer = null;
        this.status = {
            connected: false,
        };
        // Try to load escpos adapters
        try {
            escpos.Network = require('escpos-network');
        }
        catch (error) {
            console.warn('escpos-network not available');
        }
        try {
            escpos.USB = require('escpos-usb');
        }
        catch (error) {
            console.warn('escpos-usb not available');
        }
    }
    async connect(printerPath) {
        try {
            const path = printerPath || process.env.PRINTER_PATH;
            if (!path) {
                this.status = {
                    connected: false,
                    error: 'No printer path configured',
                };
                return false;
            }
            let device;
            if (path.startsWith('network://') || path.startsWith('tcp://')) {
                // Network printer
                if (!escpos.Network) {
                    throw new Error('Network adapter not available');
                }
                const url = path.replace(/^(network|tcp):\/\//, '');
                const [host, portStr] = url.split(':');
                const port = parseInt(portStr || '9100', 10);
                device = new escpos.Network(host, port);
            }
            else if (path.startsWith('usb://')) {
                // USB printer
                if (!escpos.USB) {
                    throw new Error('USB adapter not available');
                }
                const usbPath = path.replace('usb://', '');
                device = new escpos.USB(usbPath);
            }
            else {
                // Assume it's a USB path
                if (!escpos.USB) {
                    throw new Error('USB adapter not available');
                }
                device = new escpos.USB(path);
            }
            this.printer = new escpos.Printer(device);
            this.status = {
                connected: true,
                path: path,
            };
            return true;
        }
        catch (error) {
            this.status = {
                connected: false,
                error: error.message || 'Connection failed',
            };
            return false;
        }
    }
    async print(data) {
        try {
            if (!this.printer) {
                // Try to connect if not connected
                const connected = await this.connect();
                if (!connected) {
                    throw new Error('Printer not connected');
                }
            }
            // Generate ESC/POS commands based on job type
            if (data.type === 'invoice') {
                await this.printInvoice(data);
            }
            else if (data.type === 'shift-report') {
                await this.printShiftReport(data);
            }
            else {
                throw new Error(`Unknown print type: ${data.type}`);
            }
            return true;
        }
        catch (error) {
            console.error('Print error:', error);
            this.status.error = error.message;
            return false;
        }
    }
    async printInvoice(data) {
        return new Promise((resolve, reject) => {
            try {
                const maxWidth = 32;
                // Build invoice content (similar to backend printing.service.ts)
                this.printer
                    .font('a')
                    .align('ct')
                    .size(0, 0)
                    .style('normal')
                    .text(data.restaurantName || 'Restaurant')
                    .text('')
                    .align('ct')
                    .text(`Table: ${data.tableName}`);
                if (data.waiterName) {
                    this.printer.text(`Waiter: ${data.waiterName}`);
                }
                this.printer
                    .align('ct')
                    .text('--------------------------------')
                    .text(data.itemsText || '');
                if (data.message) {
                    this.printer.align('lt').text(data.message);
                }
                this.printer
                    .text('--------------------------------')
                    .text(data.subtotalLine || '')
                    .text(data.taxLine || '')
                    .text(data.tipLine || '')
                    .style('b')
                    .text(data.balanceLine || '')
                    .style('normal')
                    .text('--------------------------------')
                    .text(data.dateTimeLine || '')
                    .text('\n')
                    .text(`Pagesa: ${data.paymentMethod} | Falemindert`)
                    .text('\n')
                    .cut()
                    .close((error) => {
                    if (error) {
                        reject(error);
                    }
                    else {
                        resolve();
                    }
                });
            }
            catch (error) {
                reject(error);
            }
        });
    }
    async printShiftReport(data) {
        // Similar to printInvoice but for shift reports
        return new Promise((resolve, reject) => {
            try {
                this.printer
                    .font('a')
                    .align('ct')
                    .size(0, 0)
                    .style('normal')
                    .text(data.restaurantName || 'Restaurant')
                    .text('')
                    .style('b')
                    .text('Raport Nderrimes')
                    .text('\n')
                    .style('normal')
                    .text(data.content || '')
                    .cut()
                    .close((error) => {
                    if (error) {
                        reject(error);
                    }
                    else {
                        resolve();
                    }
                });
            }
            catch (error) {
                reject(error);
            }
        });
    }
    async testPrint() {
        try {
            const testData = {
                type: 'invoice',
                restaurantName: 'Test Restaurant',
                tableName: 'Test Table',
                itemsText: 'Test Item    10.00\n',
                subtotalLine: 'Sub-total              10.00',
                balanceLine: 'Balance                10.00',
                dateTimeLine: 'Date: 01.01.2024 12:00',
                paymentMethod: 'Cash',
            };
            return await this.print(testData);
        }
        catch (error) {
            return false;
        }
    }
    getStatus() {
        return { ...this.status };
    }
    disconnect() {
        if (this.printer) {
            try {
                this.printer.close();
            }
            catch (error) {
                // Ignore
            }
            this.printer = null;
        }
        this.status.connected = false;
    }
}
exports.PrinterService = PrinterService;
