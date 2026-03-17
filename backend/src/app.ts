import Fastify from 'fastify';
import sensible from '@fastify/sensible';
import { productRoutes } from './routes/products';
import { bomRoutes } from './routes/bom';
import { stockRoutes } from './routes/stock';
import { purchaseOrderRoutes } from './routes/purchaseOrders';
import { productionOrderRoutes } from './routes/productionOrders';

export function buildApp() {
  const app = Fastify({ logger: true });

  app.register(sensible);

  app.register(productRoutes,        { prefix: '/products' });
  app.register(bomRoutes,            { prefix: '/bom' });
  app.register(stockRoutes,          { prefix: '/stock' });
  app.register(purchaseOrderRoutes,  { prefix: '/purchase-orders' });
  app.register(productionOrderRoutes,{ prefix: '/production-orders' });

  app.get('/health', async () => ({ status: 'ok' }));

  return app;
}
