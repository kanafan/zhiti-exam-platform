import path from 'node:path';
import express from 'express';
import { createApplication } from './app.js';
const production = process.argv.includes('--production') || process.env.NODE_ENV === 'production';
const context = createApplication({ production });
if (production) {
  context.app.use(express.static(path.resolve('dist'), { maxAge: '1h', index: false }));
  context.app.get('/{*path}', (req, res) => res.sendFile(path.resolve('dist/index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  context.app.use(vite.middlewares);
}
const host = process.env.HOST || '127.0.0.1',
  port = Number(process.env.PORT || 3000);
const server = context.app.listen(port, host, () =>
  console.log(`知题已启动：http://${host}:${port}`),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () =>
    server.close(async () => {
      await context.close();
      process.exit(0);
    }),
  );
