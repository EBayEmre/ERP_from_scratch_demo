import express from 'express';
import { productRouter } from './routes/products';
import { bomRouter } from './routes/bom';
import { stockRouter } from './routes/stock';
import { purchaseOrderRouter } from './routes/purchaseOrders';
import { productionOrderRouter } from './routes/productionOrders';

export function buildApp() {
  const app = express();

  app.use(express.json());

  app.use('/products', productRouter);
  app.use('/bom', bomRouter);
  app.use('/stock', stockRouter);
  app.use('/purchase-orders', purchaseOrderRouter);
  app.use('/production-orders', productionOrderRouter);

  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  // Global error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error(err);
    res.status(500).json({ error: err.message });
  });

  return app;
}
