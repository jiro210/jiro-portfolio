import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  site: 'https://www.jiro.id.vn',
  output: 'static',
  vite: {
    plugins: [tailwindcss()],
  },
});
