/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FREQ_API_BASE?: string;
  readonly VITE_FREQ_CLIENT?: 'listener' | 'web';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
