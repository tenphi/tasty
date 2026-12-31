import { tastyVite } from '@tastyle/compiler/zero/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tastyVite({ config: { tokens: { '$from-config': '1px' } } })],
});
