import fs from 'fs';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      {
        name: 'copy-static-portal-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) return;
          const distDir = path.resolve(__dirname, 'dist');
          const folders = ['css', 'js', 'images', 'vendor'];
          for (const folder of folders) {
            const src = path.resolve(__dirname, 'public', folder);
            const dest = path.resolve(distDir, folder);
            if (fs.existsSync(src)) {
              fs.cpSync(src, dest, { recursive: true, force: true });
            }
          }
        },
      },
    ],
    build: {
      rollupOptions: {
        input: {
          main: path.resolve(__dirname, 'index.html'),
          results: path.resolve(__dirname, 'results.html'),
          admin: path.resolve(__dirname, 'admin.html'),
          adminDashboard: path.resolve(__dirname, 'admin-dashboard.html'),
        },
      },
    },
    server: {
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
