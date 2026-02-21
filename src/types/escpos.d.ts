declare module 'escpos' {
  export interface Printer {
    font(font: string): Printer;
    align(alignment: 'lt' | 'ct' | 'rt'): Printer;
    size(width: number, height: number): Printer;
    style(style: 'normal' | 'b' | 'u' | 'u2' | 'i'): Printer;
    text(text: string): Printer;
    cut(): Printer;
    close(callback?: (error?: any) => void): void;
  }

  export class Printer {
    constructor(device: any);
  }

  // These are assigned dynamically, so we use any
  export const Network: any;
  export const USB: any;
  export const Serial: any;
}

