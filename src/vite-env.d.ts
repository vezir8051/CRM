/// <reference types="vite/client" />

declare module 'mammoth' {
  export function extractRawText(input: { arrayBuffer: ArrayBuffer }): Promise<{ value: string }>;
}

/** Build-Informationen, gesetzt in vite.config.ts (define) */
declare const __BUILD__: { version: string; commit: string; branch: string; time: string; env: string };
