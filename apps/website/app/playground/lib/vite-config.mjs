// Shared by the live WebContainer and the downloadable project.
export const VITE_CONFIG = `import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Keep the same React instance when switching examples or adding a hook.
  resolve: { dedupe: ['react', 'react-dom'] },
  optimizeDeps: { include: ['@uniaria/react', '@uniaria/react/*'] },
});`;
