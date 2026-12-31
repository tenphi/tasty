import react from '@astrojs/react';
import { tastyIntegration } from '@tastyle/astro';
import { defineConfig } from 'astro/config';

export default defineConfig({
  integrations: [react(), tastyIntegration()],
});
