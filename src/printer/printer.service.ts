import * as escpos from 'escpos';
import { ConfigService } from '../config/config.service';

interface PrinterStatus {
  connected: boolean;
  path?: string;
  error?: string;
}

export class PrinterService {
  private printer: any = null;
  private status: PrinterStatus = {
    connected: false,
  };
  private lastSuccessfulPath?: string; // Track last successful printer path
  private lastConnectionError?: string; // Track last connection error

  constructor() {
    // Try to load escpos adapters (using type assertion to bypass readonly)
    try {
      (escpos as any).Network = require('escpos-network');
    } catch (error) {
      console.warn('escpos-network not available');
    }

    try {
      (escpos as any).USB = require('escpos-usb');
      // node-usb v2+ no longer exposes EventEmitter methods (on/off/etc.) on the
      // top-level module object. escpos-usb calls usb.on('detach', ...) in its
      // constructor and usb.removeAllListeners('detach') in close(), which throw
      // "usb.on is not a function" on v2+. Patch with no-ops on the cached module.
      const usbModule = require('usb');
      if (typeof usbModule.on !== 'function') {
        const noop = () => usbModule;
        usbModule.on = noop;
        usbModule.once = noop;
        usbModule.off = noop;
        usbModule.addListener = noop;
        usbModule.removeListener = noop;
        usbModule.removeAllListeners = noop;
        usbModule.emit = noop;
      }
    } catch (error) {
      console.warn('escpos-usb not available');
    }
  }

  async connect(printerPath?: string): Promise<boolean> {
    // Disconnect any existing connection first
    if (this.printer) {
      this.disconnect();
    }
    
    try {
      let path = printerPath || process.env.PRINTER_PATH;
      
      // Clean up printer path - remove http:// or https:// if present
      if (path) {
        // Remove http:// or https:// anywhere in the path
        path = path.replace(/(https?:\/\/)/gi, '');
        // Ensure proper prefix (network://, tcp://, or usb://)
        if (path && !path.match(/^(network|tcp|usb):\/\//i)) {
          // If it looks like an IP:PORT, add network:// prefix
          if (path.match(/^\d+\.\d+\.\d+\.\d+:\d+/)) {
            path = `network://${path}`;
          }
        }
        // Remove trailing slash
        path = path.replace(/\/$/, '');
      }
      
      // Connecting to printer - only log errors

      if (!path) {
        this.status = {
          connected: false,
          error: 'No printer path configured',
        };
        console.error(`[PrinterService] ❌ No printer path configured`);
        return false;
      }

      let device: any;

      if (path.startsWith('network://') || path.startsWith('tcp://')) {
        // Network printer
        const Network = (escpos as any).Network;
        if (!Network) {
          throw new Error('Network adapter not available');
        }

        const url = path.replace(/^(network|tcp):\/\//, '');
        // Remove http:// or https:// if still present
        const cleanUrl = url.replace(/^(https?:\/\/)/i, '');
        const [host, portStr] = cleanUrl.split(':');
        const port = parseInt(portStr || '9100', 10);
        
        if (!host || host === '') {
          throw new Error('Invalid printer host address');
        }
        
        // Creating network device - debug info removed

        device = new Network(host, port);
      } else if (path.startsWith('usb://')) {
        // USB printer
        const USB = (escpos as any).USB;
        if (!USB) {
          throw new Error('USB adapter not available');
        }

        const usbPath = path.replace('usb://', '');
        if (usbPath && usbPath.includes(':')) {
          const [vidHex, pidHex] = usbPath.split(':');
          device = new USB(parseInt(vidHex, 16), parseInt(pidHex, 16));
        } else {
          device = new USB(); // first available
        }

      } else {
        // Assume it's a USB path
        const USB = (escpos as any).USB;
        if (!USB) {
          throw new Error('USB adapter not available');
        }
        device = new USB(path);
      }

      // For network and USB printers, open connection explicitly before creating printer object.
      // escpos v3 Printer constructor does NOT call device.open() — it only stores the adapter.
      // For USB this means the endpoint is never initialized unless we open it here.
      if (path && (path.startsWith('network://') || path.startsWith('tcp://') || path.startsWith('usb://'))) {
        if (device.open && typeof device.open === 'function') {
          await new Promise<void>((resolve, reject) => {
            device.open((error: any) => {
              if (error) {
                console.warn(`[PrinterService] Could not open connection: ${error.message}`);
                reject(error);
                return;
              }
              resolve();
            });
          });
        }
      }

      // Create printer object
      this.printer = new escpos.Printer(device);
      this.status = {
        connected: true,
        path: path,
      };
      this.lastSuccessfulPath = path; // Track successful connection
      this.lastConnectionError = undefined; // Clear any previous errors
      // Connected successfully - only log errors

      return this.status.connected;
    } catch (error: any) {
      const errorMsg = error.message || 'Connection failed';
      // Important: PrinterService is used for multiple printers (invoice + kitchen + etc).
      // If one printer fails (e.g. kitchen offline) but another works, we should not
      // flip the global status to disconnected. Keep it "connected/available" if we
      // have a previously successful printer path.
      const hasWorkingPrinter = !!this.lastSuccessfulPath;
      this.status = {
        connected: hasWorkingPrinter ? true : false,
        path: this.lastSuccessfulPath || this.status.path,
        error: errorMsg,
      };
      this.lastConnectionError = errorMsg;
      console.log(`[PrinterService] ❌ Connection failed: ${errorMsg}`);
      return false;
    }
  }

  async print(data: any, printerPath?: string): Promise<boolean> {
    try {
      // Print called - only log if reconnecting or errors
      
      // Always validate connection before printing, especially for network printers
      const needsReconnect = !this.printer || 
        (printerPath && this.status.path !== printerPath) ||
        !this.isConnectionAlive();
      
      if (needsReconnect) {
          if (this.printer) {
          // Connection lost or changed, reconnecting
          this.disconnect();
        }
        
        const connected = await this.connect(printerPath);
        if (!connected) {
          throw new Error('Printer not connected');
        }
      }

      // Generate ESC/POS commands based on job type
      if (data.type === 'invoice') {
        await this.printInvoice(data);
      } else if (data.type === 'shift-report') {
        await this.printShiftReport(data);
      } else if (data.type === 'orders-report') {
        await this.printOrdersReport(data);
      } else if (data.type === 'order-ticket' || data.type === 'kitchen-ticket' || data.type === 'bar-ticket') {
        await this.printKitchenTicket(data);
      } else {
        throw new Error(`Unknown print type: ${data.type}`);
      }

      return true;
    } catch (error: any) {
      console.error('Print error:', error);
      this.status.error = error.message;
      return false;
    }
  }

  private async printInvoice(data: any): Promise<void> {
    return new Promise(async (resolve, reject) => {
      try {
        const maxWidth = 32;
        const sep = '================================';
        const row = (label: string, value: string) =>
          label + ' '.repeat(Math.max(1, maxWidth - label.length - value.length)) + value;

        // --- Items --- (4 columns: emri | sasi | cmimi | totali)
        // layout: NAME_W(15) + gap(1) + QTY_W(3) + gap(1) + PRC_W(5) + gap(1) + TOT_W(6) = 32
        const NAME_W = 15, QTY_W = 3, PRC_W = 5, TOT_W = 6;
        const itemHeader =
          'Emertimi'.padEnd(NAME_W) + ' ' +
          'Sas'.padStart(QTY_W)    + ' ' +
          'Cmim'.padStart(PRC_W)   + ' ' +
          'Total'.padStart(TOT_W);

        const itemLines: string[] = [];
        if (data.items && Array.isArray(data.items)) {
          data.items.forEach((item: any) => {
            const qty      = (item.quantity || item.qty || 1);
            const price    = (item.price || 0);
            const subtotal = (item.subtotal !== undefined ? item.subtotal : qty * price);
            const rawName  = PrinterService.fix(item.name || item.productName || '');
            const qtyStr = String(qty).padStart(QTY_W);
            const prcStr = price.toFixed(2).padStart(PRC_W);
            const totStr = subtotal.toFixed(2).padStart(TOT_W);
            const numsLine = ' '.repeat(NAME_W + 1) + qtyStr + ' ' + prcStr + ' ' + totStr;
            if (rawName.length > NAME_W) {
              // Name too long for single line: name on its own line, numbers below
              const nameLine = rawName.length > maxWidth
                ? rawName.substring(0, maxWidth - 2) + '..'
                : rawName;
              itemLines.push(nameLine);
              itemLines.push(numsLine);
            } else {
              itemLines.push(rawName.padEnd(NAME_W) + ' ' + qtyStr + ' ' + prcStr + ' ' + totStr);
            }
            if (item.extras && Array.isArray(item.extras)) {
              item.extras.forEach((ex: any) => itemLines.push(`  + ${PrinterService.fix(ex.name || '')}`));
            }
          });
        } else if (data.itemsText) {
          itemLines.push(data.itemsText);
        }

        // --- Totals ---
        const subtotalVal  = data.subtotal || 0;
        const taxVal       = data.tax || 0;
        const tipVal       = data.tip || 0;
        const totalVal     = data.total || 0;
        const subtotalLine = row('Nentotali:', subtotalVal.toFixed(2));
        const taxLine      = taxVal > 0 ? row('TVSH:', taxVal.toFixed(2)) : null;
        const tipLine      = tipVal > 0 ? row('Tip:', `+${tipVal.toFixed(2)}`) : null;


        // --- Invoice number + date ---
        const invoiceNum   = data.invoiceNumber ? `#${data.invoiceNumber}` : '';
        const dateTimeLine = `${data.date || ''}  ${data.time || ''}`;

        // ====== PRINT ======
        // 1. Header
        this.printer
          .font('a').align('ct').size(0, 0)
          .style('b').size(1, 1).text(PrinterService.fix(data.restaurantName || 'Restaurant')).size(0, 0).style('normal')
          .text('');

        if (invoiceNum) {
          this.printer.text(`FATURE ${invoiceNum}`);
        }

        this.printer.text(sep).align('lt');

        // 2. Table / waiter / date
        this.printer.text(`Tavolina: ${PrinterService.fix(data.tableName || '')}`);
        if (data.waiterName) this.printer.text(`Kamerieri: ${PrinterService.fix(data.waiterName)}`);
        if (data.customerName) this.printer.text(`Klienti: ${PrinterService.fix(data.customerName)}`);
        this.printer.text(dateTimeLine);

        // 3. Items
        this.printer.align('ct').text(sep).align('lt');
        this.printer.style('b').text(itemHeader).style('normal');
        itemLines.forEach(line => this.printer.text(line));

        // 4. Totals
        this.printer.align('ct').text(sep).align('lt').text(subtotalLine);
        if (taxLine)  this.printer.text(taxLine);
        if (tipLine)  this.printer.text(tipLine);
        this.printer
          .align('ct').text(sep)
          .style('b').text('TOTALI')
          .size(1, 1).text(`${totalVal.toFixed(2)} EUR`).size(0, 0).style('normal')
          .text(sep);

        // 5. Payment + thanks
        this.printer
          .align('ct')
          .text(`Pagesa: ${data.paymentMethod || 'Cash'}`)
          .text('Falemindert!')
          .text('').cut();
        
        // Flush data - for network printers, close connection after each print to avoid timeout issues
        this.printer.flush((flushError: any) => {
          if (flushError) {
            console.error(`[PrinterService] Flush error:`, flushError);
            // If stream is destroyed or connection lost, clean up printer object and mark as disconnected
            if (flushError.code === 'ERR_STREAM_DESTROYED' || 
                flushError.message?.includes('destroyed') ||
                flushError.code === 'ECONNRESET' ||
                flushError.code === 'EPIPE' ||
                flushError.code === 'ECONNREFUSED') {
              console.warn(`[PrinterService] Connection error (${flushError.code || flushError.message}), cleaning up printer connection`);
              this.disconnect();
              this.status = {
                connected: false,
                path: this.status.path,
                error: `Connection error: ${flushError.code || flushError.message}`,
              };
            }
            reject(flushError);
          } else {
            // For network printers, close connection after each print to prevent timeout issues
            // We'll reconnect for the next print anyway
            if (this.status.path?.startsWith('network://') || this.status.path?.startsWith('tcp://')) {
              // Close network connection after print to prevent timeout issues
              // Next print will reconnect automatically
              // But keep status as "available" since print was successful
              const successfulPath = this.status.path;
              // Print completed - connection will close automatically
              this.disconnect();
              // Mark as available (ready to print) since last print succeeded
              this.status = {
                connected: true, // Still "connected" in terms of availability
                path: successfulPath, // Keep path for next connection
              };
              resolve();
            } else {
              // Close USB printer and reset so next print triggers reconnect (re-opens device + endpoint)
              const successfulPath = this.status.path;
              this.printer.close((closeError: any) => {
                if (closeError) {
                  console.error(`[PrinterService] Close error:`, closeError);
                }
                this.printer = null;
                this.status = { connected: true, path: successfulPath };
                resolve();
              });
            }
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  private async printOrdersReport(data: any): Promise<void> {
    // Print orders report in same format as shift report (ESC/POS)
    return new Promise((resolve, reject) => {
      try {
        const maxWidth = 32; // Characters for 80mm thermal printer
        
        // Build date range line
        const dateRangeLine = `Periudha: ${data.dateRange || ''}`;
        
        // Build statistics lines (similar to shift report)
        const ordersLabel = 'Porosi:';
        const ordersValue = (data.ordersCount || 0).toString();
        const ordersLine = ordersLabel + ' '.repeat(Math.max(1, maxWidth - ordersLabel.length - ordersValue.length)) + ordersValue;

        const productsLabel = 'Produkte:';
        const productsValue = (data.productsCount || 0).toString();
        const productsLine = productsLabel + ' '.repeat(Math.max(1, maxWidth - productsLabel.length - productsValue.length)) + productsValue;

        const revenueLabel = 'Totali:';
        const revenueValue = (data.total || 0).toFixed(2);
        const revenueLine = revenueLabel + ' '.repeat(Math.max(1, maxWidth - revenueLabel.length - revenueValue.length)) + revenueValue;

        // Build date/time line (same as shift report)
        const dateStr = `Date: ${data.date || ''}`;
        const timeStr = data.time || '';
        const dateTimeLine = dateStr + ' '.repeat(Math.max(1, maxWidth - dateStr.length - timeStr.length)) + timeStr;

        // Print with same style as shift report
        this.printer
          .font('a')
          .align('ct')
          .size(0, 0)
          .style('normal')
          .text(PrinterService.fix(data.restaurantName || 'Restaurant'))
          .text('')
          .style('b')
          .text('Raporti i Porosive')
          .text('')
          .style('normal')
          .align('lt')
          .text(dateRangeLine);
        
        this.printer
          .align('ct')
          .text('--------------------------------')
          .align('lt');

        // Top Products (if any) - same style as shift report
        if (data.products && Array.isArray(data.products) && data.products.length > 0) {
          const productsText: string[] = [];
          data.products.slice(0, 10).forEach((product: any, index: number) => {
            const productName = `${index + 1}. ${product.name || ''}`;
            const productInfo = `${product.quantity || 0}x ${(product.total || 0).toFixed(2)}`;
            // Truncate name if too long, align info to right
            const maxNameWidth = maxWidth - productInfo.length - 1;
            const displayName = productName.length > maxNameWidth 
              ? productName.substring(0, maxNameWidth - 3) + '...'
              : productName;
            const productLine = displayName + ' '.repeat(Math.max(1, maxWidth - displayName.length - productInfo.length)) + productInfo + '\n';
            productsText.push(productLine);
          });
          
          this.printer.text(productsText.join(''));
        }

        // Totals
        this.printer
          .align('ct')
          .text('--------------------------------')
          .align('lt')
          .text(ordersLine)
          .text(productsLine)
          .style('b')
          .text(revenueLine)
          .style('normal')
          .align('ct')
          .text('--------------------------------')
          .align('lt')
          .text(dateTimeLine)
          .text('')
          .align('ct')
          .text('--------------------------------')
          .text('')
          .cut();

        // Flush data - for network printers, close connection after each print
        this.printer.flush((flushError: any) => {
          if (flushError) {
            console.error(`[PrinterService] Flush error:`, flushError);
            if (flushError.code === 'ERR_STREAM_DESTROYED' || 
                flushError.message?.includes('destroyed') ||
                flushError.code === 'ECONNRESET' ||
                flushError.code === 'EPIPE' ||
                flushError.code === 'ECONNREFUSED') {
              console.warn(`[PrinterService] Connection error (${flushError.code || flushError.message}), cleaning up printer connection`);
              this.disconnect();
              this.status = {
                connected: false,
                path: this.status.path,
                error: `Connection error: ${flushError.code || flushError.message}`,
              };
            }
            reject(flushError);
          } else {
            // For network printers, close connection after each print
            if (this.status.path?.startsWith('network://') || this.status.path?.startsWith('tcp://')) {
              const successfulPath = this.status.path;
              this.disconnect();
              this.status = {
                connected: true,
                path: successfulPath,
              };
              resolve();
            } else {
              // Close USB printer and reset so next print triggers reconnect (re-opens device + endpoint)
              const successfulPath = this.status.path;
              this.printer.close((closeError: any) => {
                if (closeError) {
                  console.error(`[PrinterService] Close error:`, closeError);
                }
                this.printer = null;
                this.status = { connected: true, path: successfulPath };
                resolve();
              });
            }
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  private async printShiftReport(data: any): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        const maxWidth = 32;
        const sep = '================================';
        const row = (label: string, value: string) =>
          label + ' '.repeat(Math.max(1, maxWidth - label.length - value.length)) + value;

        // --- Header info ---
        const employeeLine  = `Punetori: ${PrinterService.fix(data.employeeName || 'N/A')}`;
        const startLine     = `Filloi:   ${data.startTime || ''}`;
        const endLine       = data.endTime ? `Mbaroi:   ${data.endTime}` : null;
        const durationLine  = `Kohezgjatja: ${data.duration || 'N/A'}`;

        // --- Payments ---
        const cashLine   = row('Cash:',  (data.totalCash   || 0).toFixed(2));
        const cardLine   = row('Karte:', (data.totalCard   || 0).toFixed(2));
        const mobileLine = row('Mobil:', (data.totalMobile || 0).toFixed(2));

        // --- Summary ---
        const ordersLine   = row('Porosi:', (data.totalOrders || 0).toString());
        const discountVal  = (data.totalDiscounts || 0).toFixed(2);
        const discountLine = row('Zbritje:', `-${discountVal}`);
        const tipsLine     = (data.totalTips && data.totalTips > 0)
          ? row('Tip:', `+${(data.totalTips).toFixed(2)}`)
          : null;
        const revenueLine  = row('TOTALI:', (data.totalRevenue || 0).toFixed(2));

        // --- Staff table ---
        const hasStaff     = (data.staffOrders || 0) > 0;
        const staffLine    = hasStaff
          ? row('Tavolina stafi:', `${data.staffOrders}p / ${(data.staffRevenue || 0).toFixed(2)}`)
          : null;

        // --- Unpaid ---
        const unpaidLine = (data.unpaidOrdersTotal && data.unpaidOrdersTotal > 0)
          ? row('Pa pagese:', (data.unpaidOrdersTotal).toFixed(2))
          : null;

        // --- Date/time ---
        const dateStr      = `Data: ${data.printDate || ''}`;
        const timeStr      = data.printTime || '';
        const dateTimeLine = dateStr + ' '.repeat(Math.max(1, maxWidth - dateStr.length - timeStr.length)) + timeStr;

        // ====== PRINT ======
        // 1. Restaurant + title
        this.printer
          .font('a')
          .align('ct')
          .size(0, 0)
          .style('normal')
          .text(PrinterService.fix(data.restaurantName || 'Restaurant'))
          .text('')
          .style('b')
          .text('RAPORT NDRRIMI')
          .style('normal')
          .text(sep)
          .align('lt');

        // 2. Employee info
        this.printer.text(employeeLine).text(startLine);
        if (endLine) this.printer.text(endLine);
        this.printer.text(durationLine);

        // 3. Top Products (if any)
        if (data.topProducts && Array.isArray(data.topProducts) && data.topProducts.length > 0) {
          this.printer.align('ct').text(sep).align('lt');
          data.topProducts.slice(0, 5).forEach((product: any, index: number) => {
            const name      = `${index + 1}. ${product.productName || product.name || 'N/A'}`;
            const revenue   = product.revenue || product.total || 0;
            const info      = `${product.quantity || 0}x ${revenue.toFixed(2)}`;
            const maxN      = maxWidth - info.length - 1;
            const display   = name.length > maxN ? name.substring(0, maxN - 3) + '...' : name;
            this.printer.text(display + ' '.repeat(Math.max(1, maxWidth - display.length - info.length)) + info);
          });
        }

        // 4. Payments
        this.printer
          .align('ct').text(sep).align('lt')
          .text(cashLine)
          .text(cardLine)
          .text(mobileLine);

        // 5. Summary (orders, discounts, tips, total)
        this.printer
          .align('ct').text(sep).align('lt')
          .text(ordersLine)
          .text(discountLine);
        if (tipsLine) this.printer.text(tipsLine);
        this.printer.style('b').text(revenueLine).style('normal');

        // 6. Staff table orders (if any)
        if (staffLine) {
          this.printer.align('ct').text(sep).align('lt').text(staffLine);
        }

        // 7. Unpaid orders (if any)
        if (unpaidLine) {
          this.printer.align('ct').text(sep).align('lt').text(unpaidLine);
        }

        // 8. Date/time
        this.printer
          .align('ct').text(sep).align('lt')
          .text(dateTimeLine);

        // 9. Notes (if any)
        if (data.notes) {
          this.printer
            .align('ct').text(sep).align('lt')
            .text(`Note: ${data.notes}`);
        }

        this.printer
          .align('ct').text(sep).text('').cut();

        // Flush data - for network printers, close connection after each print
        this.printer.flush((flushError: any) => {
          if (flushError) {
            console.error(`[PrinterService] Flush error:`, flushError);
            if (flushError.code === 'ERR_STREAM_DESTROYED' || 
                flushError.message?.includes('destroyed') ||
                flushError.code === 'ECONNRESET' ||
                flushError.code === 'EPIPE' ||
                flushError.code === 'ECONNREFUSED') {
              console.warn(`[PrinterService] Connection error (${flushError.code || flushError.message}), cleaning up printer connection`);
              this.disconnect();
              this.status = {
                connected: false,
                path: this.status.path,
                error: `Connection error: ${flushError.code || flushError.message}`,
              };
            }
            reject(flushError);
          } else {
            // For network printers, close connection after each print
            if (this.status.path?.startsWith('network://') || this.status.path?.startsWith('tcp://')) {
              const successfulPath = this.status.path;
              // Print completed - connection will close automatically
              this.disconnect();
              // Mark as available (ready to print) since last print succeeded
              this.status = {
                connected: true,
                path: successfulPath,
              };
              resolve();
            } else {
              // Close USB printer and reset so next print triggers reconnect (re-opens device + endpoint)
              const successfulPath = this.status.path;
              this.printer.close((closeError: any) => {
                if (closeError) {
                  console.error(`[PrinterService] Close error:`, closeError);
                }
                this.printer = null;
                this.status = { connected: true, path: successfulPath };
                resolve();
              });
            }
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  private async printKitchenTicket(data: any): Promise<void> {
    return new Promise((resolve, reject) => {
      try {
        const maxWidth = 32;
        const sep = '================================';
        const format = data.format || 'simple';

        // Ticket label (KITCHEN / BAR / custom name)
        const ticketLabel = data.ticketLabel ||
          (data.destination === 'bar' ? 'BAR' :
           data.destination === 'kitchen' ? 'KITCHEN' : 'POROSI');

        // ====== PRINT ======
        // 1. Header
        this.printer
          .font('a').align('ct').size(0, 0)
          .style('b').text(`*** ${ticketLabel} ***`)
          .text('')
          .align('lt')
          .text(`TAVOLINA: ${PrinterService.fix(data.tableName || 'N/A').toUpperCase()}`)
          .style('normal');

        const orderTimeStr = [
          data.orderNumber ? `#${data.orderNumber}` : '',
          data.time || '',
        ].filter(Boolean).join('  ');
        if (orderTimeStr) this.printer.text(orderTimeStr);
        if (data.waiterName) this.printer.text(`Kamerieri: ${PrinterService.fix(data.waiterName)}`);

        this.printer.align('ct').text(sep).align('lt');

        // 2. Items
        if (data.items && Array.isArray(data.items)) {
          data.items.forEach((item: any) => {
            if (format === 'extended' && item.subtotal !== undefined) {
              const sub  = (item.subtotal || item.price * item.quantity || 0).toFixed(2);
              const name = `${item.quantity}x ${PrinterService.fix(item.name || '').toUpperCase()}`;
              const pad  = Math.max(1, maxWidth - name.length - sub.length - 1);
              this.printer.style('b').text(`${name}${' '.repeat(pad)}${sub}`).style('normal');
            } else {
              this.printer.style('b').text(`${item.quantity}x ${PrinterService.fix(item.name || '').toUpperCase()}`.substring(0, maxWidth)).style('normal');
            }

            if (item.extras && Array.isArray(item.extras)) {
              item.extras.forEach((extra: any) => {
                if (format === 'extended' && extra.price !== undefined) {
                  const ep  = extra.price.toFixed(2);
                  const en  = `  + ${PrinterService.fix(extra.name || '')}`;
                  const pad = Math.max(1, maxWidth - en.length - ep.length - 1);
                  this.printer.text(`${en}${' '.repeat(pad)}${ep}`);
                } else {
                  this.printer.text(`  + ${PrinterService.fix(extra.name || '')}`.substring(0, maxWidth));
                }
              });
            }

            if (item.notes) {
              const noteText = `  ${PrinterService.fix(item.notes)}`;
              const wrapped = noteText.match(new RegExp(`.{1,${maxWidth}}`, 'g')) || [noteText];
              wrapped.forEach((line: string) => this.printer.text(line));
            }
          });
        }

        this.printer.align('ct').text(sep);

        // 3. Message (if any)
        if (data.message) {
          const msgText = PrinterService.fix(data.message);
          const wrapped = msgText.match(new RegExp(`.{1,${maxWidth}}`, 'g')) || [msgText];
          this.printer.align('lt').style('b');
          wrapped.forEach((line: string) => this.printer.text(line));
          this.printer.style('normal').align('ct').text(sep);
        }

        // 4. Totals (extended only)
        if (format === 'extended' && data.total !== undefined) {
          const row = (label: string, value: string) =>
            label + ' '.repeat(Math.max(1, maxWidth - label.length - value.length)) + value;
          this.printer.align('lt');
          if (data.subtotal !== undefined) this.printer.text(row('Nentotali:', data.subtotal.toFixed(2)));
          if (data.tax !== undefined && data.tax > 0) this.printer.text(row('TVSH:', data.tax.toFixed(2)));
          this.printer.style('b').text(row('TOTALI:', data.total.toFixed(2))).style('normal');
          this.printer.align('ct').text(sep);
        }

        this.printer.text('').cut();
        
        // Flush data - for network printers, close connection after each print to avoid timeout issues
        this.printer.flush((flushError: any) => {
          if (flushError) {
            console.error(`[PrinterService] Flush error:`, flushError);
            // If stream is destroyed or connection lost, clean up printer object and mark as disconnected
            if (flushError.code === 'ERR_STREAM_DESTROYED' || 
                flushError.message?.includes('destroyed') ||
                flushError.code === 'ECONNRESET' ||
                flushError.code === 'EPIPE' ||
                flushError.code === 'ECONNREFUSED') {
              console.warn(`[PrinterService] Connection error (${flushError.code || flushError.message}), cleaning up printer connection`);
              this.disconnect();
              this.status = {
                connected: false,
                path: this.status.path,
                error: `Connection error: ${flushError.code || flushError.message}`,
              };
            }
            reject(flushError);
          } else {
            // For network printers, close connection after each print to prevent timeout issues
            // We'll reconnect for the next print anyway
            if (this.status.path?.startsWith('network://') || this.status.path?.startsWith('tcp://')) {
              // Close network connection after print to prevent timeout issues
              // Next print will reconnect automatically
              // But keep status as "available" since print was successful
              const successfulPath = this.status.path;
              // Print completed - connection will close automatically
              this.disconnect();
              // Mark as available (ready to print) since last print succeeded
              this.status = {
                connected: true, // Still "connected" in terms of availability
                path: successfulPath, // Keep path for next connection
              };
              resolve();
            } else {
              // Close USB printer and reset so next print triggers reconnect (re-opens device + endpoint)
              const successfulPath = this.status.path;
              this.printer.close((closeError: any) => {
                if (closeError) {
                  console.error(`[PrinterService] Close error:`, closeError);
                }
                this.printer = null;
                this.status = { connected: true, path: successfulPath };
                resolve();
              });
            }
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  async testPrint(printerPath?: string): Promise<boolean> {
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

      return await this.print(testData, printerPath);
    } catch (error) {
      return false;
    }
  }

  private async testConnectionOnly(printerPath: string): Promise<{ connected: boolean; error?: string }> {
    // Test connection without affecting current status
    // This creates a temporary connection just to check availability
    let tempDevice: any = null;
    try {
      if (!printerPath) {
        return { connected: false, error: 'No printer path provided' };
      }

      // Parse path
      let path = printerPath.replace(/(https?:\/\/)/gi, '');
      if (path && !path.match(/^(network|tcp|usb):\/\//i)) {
        if (path.match(/^\d+\.\d+\.\d+\.\d+:\d+$/)) {
          path = `network://${path}`;
        }
      }

      if (path.startsWith('network://') || path.startsWith('tcp://')) {
        const Network = (escpos as any).Network;
        if (!Network) {
          return { connected: false, error: 'Network adapter not available' };
        }

        const url = path.replace(/^(network|tcp):\/\//, '');
        const cleanUrl = url.replace(/^(https?:\/\/)/i, '');
        const [host, portStr] = cleanUrl.split(':');
        const port = parseInt(portStr || '9100', 10);
        
        if (!host || host === '') {
          return { connected: false, error: 'Invalid printer host address' };
        }
        
        tempDevice = new Network(host, port);
        
        // Try to open connection with a 3-second timeout
        if (tempDevice.open && typeof tempDevice.open === 'function') {
          let timeoutHandle: NodeJS.Timeout;
          await Promise.race([
            new Promise<void>((resolve, reject) => {
              tempDevice.open((error: any) => {
                clearTimeout(timeoutHandle);
                if (error) reject(error);
                else resolve();
              });
            }),
            new Promise<void>((_, reject) => {
              timeoutHandle = setTimeout(() => {
                // Forcibly destroy the socket so the OS connection attempt is aborted
                try {
                  if (tempDevice.socket && !tempDevice.socket.destroyed) {
                    tempDevice.socket.destroy();
                  }
                } catch (_) { /* ignore */ }
                reject(new Error('Connection timeout'));
              }, 3000);
            }),
          ]);
        }
        
        // Connection successful - close it
        if (tempDevice.socket && !tempDevice.socket.destroyed) {
          tempDevice.socket.destroy();
        }
        if (tempDevice.close && typeof tempDevice.close === 'function') {
          tempDevice.close();
        }
        
        return { connected: true };
      } else if (path.startsWith('usb://')) {
        // USB: check if the device with matching VID:PID is currently connected
        try {
          const USB = require('escpos-usb');
          const devices: any[] = USB.findPrinter() || [];
          const usbPath = path.replace('usb://', '');
          let found = false;
          if (usbPath && usbPath.includes(':')) {
            const [vidHex, pidHex] = usbPath.split(':');
            const vid = parseInt(vidHex, 16);
            const pid = parseInt(pidHex, 16);
            found = devices.some((d: any) =>
              d.deviceDescriptor?.idVendor === vid &&
              d.deviceDescriptor?.idProduct === pid
            );
          } else {
            found = devices.length > 0;
          }
          return found
            ? { connected: true }
            : { connected: false, error: 'USB printer not found' };
        } catch (e: any) {
          return { connected: false, error: e.message || 'USB check failed' };
        }
      } else {
        return { connected: false, error: 'Unknown printer type' };
      }
    } catch (error: any) {
      // Clean up temp device if exists
      if (tempDevice) {
        try {
          if (tempDevice.socket && !tempDevice.socket.destroyed) {
            tempDevice.socket.destroy();
          }
          if (tempDevice.close && typeof tempDevice.close === 'function') {
            tempDevice.close();
          }
        } catch (e) {
          // Ignore cleanup errors
        }
      }
      return { connected: false, error: error.message || 'Connection failed' };
    }
  }

  async getPrinterStatus(printerPath: string): Promise<{ connected: boolean; error?: string }> {
    // If this is the current printer, check cached status
    if (this.status.path === printerPath) {
      if (this.status.connected) {
        // If we have an active connection, check if it's alive
        if (this.printer) {
          const isAlive = this.isConnectionAlive();
          return { connected: isAlive };
        }
        // If marked as connected but no active printer object, 
        // it means we successfully printed before (network printer)
        return { connected: true };
      }
      // Current printer but not connected - return error if any
      return { connected: false, error: this.status.error };
    }
    
    // For different printer, test connection without affecting current state
    return await this.testConnectionOnly(printerPath);
  }

  private isConnectionAlive(): boolean {
    // For network printers, verify connection is still open
    if (this.status.connected && this.status.path && (this.status.path.startsWith('network://') || this.status.path.startsWith('tcp://'))) {
      if (this.printer) {
        const device = (this.printer as any).device;
        if (device) {
          // Check if socket exists and is writable
          const socket = device.socket;
          if (!socket) return false;
          
          // Check if socket is destroyed, closed, or not writable
          if (socket.destroyed || socket.closed || socket.writable === false) return false;
          
          return true;
        } else {
          // No device object means no connection
          return false;
        }
      } else {
        // No printer object means no connection
        return false;
      }
    }
    
    // For non-network printers, or when there's no active socket, treat current
    // availability as: either actively connected OR we have a previously working printer.
    return this.status.connected || !!this.lastSuccessfulPath;
  }

  getStatus(): PrinterStatus {
    // For network printers that we disconnect after each print,
    // if we have a path and no active connection, check if we should show as "available"
    if (!this.printer && this.status.connected && this.status.path && 
        (this.status.path.startsWith('network://') || this.status.path.startsWith('tcp://'))) {
      // Printer is marked as connected but no active socket - this is normal after successful print
      // Status is already correct (connected: true), just return it
      return { ...this.status };
    }
    
    // Validate active connection state (if we have a printer object)
    if (this.status.connected && this.printer) {
      const isAlive = this.isConnectionAlive();
      if (!isAlive && this.status.connected) {
        // Socket is not alive right now (common if we close after print).
        // Keep status "connected/available" if we have a known-good printer.
        if (!this.lastSuccessfulPath) {
          this.status.connected = false;
        }
        this.status.error = this.status.error || 'Printer connection not active (will reconnect on print)';
      }
    }
    return { ...this.status };
  }

  // Normalize Albanian (and common diacritic) characters to ASCII equivalents.
  // Thermal printers use single-byte code pages (CP437/CP850); UTF-8 multi-byte
  // sequences for ë/ç produce garbage output. This ensures correct display on
  // any printer without depending on a specific code page setting.
  private static fix(text: string): string {
    return text
      .replace(/Ë/g, 'E').replace(/ë/g, 'e')
      .replace(/Ç/g, 'C').replace(/ç/g, 'c')
      .replace(/Ä/g, 'A').replace(/ä/g, 'a')
      .replace(/Ö/g, 'O').replace(/ö/g, 'o')
      .replace(/Ü/g, 'U').replace(/ü/g, 'u')
      .replace(/[^\x00-\x7F]/g, '?'); // fallback: any remaining non-ASCII → ?
  }

  disconnect(): void {
    if (this.printer) {
      try {
        const device = (this.printer as any).device;
        if (device) {
          // For network printers, close the socket connection
          if (device.socket && !device.socket.destroyed) {
            try {
              device.socket.destroy();
            } catch (error) {
              // Ignore
            }
          }
          // Close device if it has a close method
          if (device.close && typeof device.close === 'function') {
            try {
              device.close();
            } catch (error) {
              // Ignore
            }
          }
        }
        // Close printer
        if (this.printer.close && typeof this.printer.close === 'function') {
          try {
            this.printer.close();
          } catch (error) {
            // Ignore
          }
        }
      } catch (error) {
        // Ignore all errors during disconnect
      }
      this.printer = null;
    }
    // Don't reset status.connected here - it will be updated by caller if needed
    // (e.g., after successful print, we keep it as connected)
  }

  // ─── Printer Discovery ────────────────────────────────────────────────────

  async scanPrinters(): Promise<{
    type: 'usb' | 'network';
    path: string;
    name: string;
    ip?: string;
    port?: number;
  }[]> {
    const results: { type: 'usb' | 'network'; path: string; name: string; ip?: string; port?: number }[] = [];

    // 1. USB printers via escpos-usb
    try {
      const USB = require('escpos-usb');
      const devices: any[] = USB.findPrinter() || [];
      devices.forEach((device: any, index: number) => {
        const vid = device.deviceDescriptor?.idVendor;
        const pid = device.deviceDescriptor?.idProduct;
        const vidHex = vid?.toString(16).padStart(4, '0').toUpperCase() ?? '????';
        const pidHex = pid?.toString(16).padStart(4, '0').toUpperCase() ?? '????';
        results.push({
          type: 'usb',
          path: `usb://${vidHex}:${pidHex}`,
          name: `USB Printer ${index + 1} (VID:${vidHex} PID:${pidHex})`,
        });
      });
    } catch (err: any) {
      console.warn('[PrinterService] USB scan failed:', err.message);
    }

    // 2. LAN printers — scan local subnet for port 9100
    try {
      const os = require('os') as typeof import('os');
      const net = require('net') as typeof import('net');

      // Find the machine's local IPv4 subnet
      let subnet: string | null = null;
      const ifaces = os.networkInterfaces();
      outer: for (const name of Object.keys(ifaces)) {
        for (const iface of ifaces[name] ?? []) {
          if (iface.family === 'IPv4' && !iface.internal) {
            const parts = iface.address.split('.');
            subnet = `${parts[0]}.${parts[1]}.${parts[2]}`;
            break outer;
          }
        }
      }

      if (subnet) {
        const checkPort = (host: string, port: number): Promise<boolean> =>
          new Promise((resolve) => {
            const socket = new net.Socket();
            socket.setTimeout(400);
            socket.once('connect', () => { socket.destroy(); resolve(true); });
            socket.once('timeout', () => { socket.destroy(); resolve(false); });
            socket.once('error', () => { socket.destroy(); resolve(false); });
            socket.connect(port, host);
          });

        // Scan 1–254 in parallel batches of 50
        const PORT = 9100;
        const found: string[] = [];

        for (let start = 1; start <= 254; start += 50) {
          const batch: Promise<void>[] = [];
          for (let i = start; i < start + 50 && i <= 254; i++) {
            const ip = `${subnet}.${i}`;
            batch.push(
              checkPort(ip, PORT).then((open) => { if (open) found.push(ip); })
            );
          }
          await Promise.all(batch);
        }

        for (const ip of found) {
          results.push({
            type: 'network',
            path: `network://${ip}:${PORT}`,
            name: `Network Printer — ${ip}:${PORT}`,
            ip,
            port: PORT,
          });
        }
      }
    } catch (err: any) {
      console.warn('[PrinterService] LAN scan failed:', err.message);
    }

    return results;
  }
}

