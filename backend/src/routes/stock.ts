import { FastifyInstance } from 'fastify';
import { db } from '../db';

export async function stockRoutes(app: FastifyInstance) {
  // GET /stock — all stock levels, optional ?low=true for qty=0
  app.get('/', async (req, reply) => {
    const { low } = req.query as { low?: string };
    const { rows } = await db.query(
      `SELECT ws.stock_id, ws.quantity, ws.updated_at,
              p.product_id, p.name, p.sku, p.product_type, p.unit
       FROM warehouse_stock ws
       JOIN products p ON p.product_id = ws.product_id
       ${low === 'true' ? 'WHERE ws.quantity = 0' : ''}
       ORDER BY p.name`
    );
    return rows;
  });

  // GET /stock/:productId — stock for a single product
  app.get<{ Params: { productId: string } }>('/:productId', async (req, reply) => {
    const { rows } = await db.query(
      `SELECT ws.*, p.name, p.sku, p.unit
       FROM warehouse_stock ws
       JOIN products p ON p.product_id = ws.product_id
       WHERE ws.product_id = $1`,
      [req.params.productId]
    );
    if (!rows[0]) return reply.notFound('Stock record not found');
    return rows[0];
  });

  // PATCH /stock/:productId — set absolute quantity
  app.patch<{ Params: { productId: string } }>('/:productId', async (req, reply) => {
    const { quantity } = req.body as { quantity: number };
    const { rows } = await db.query(
      `UPDATE warehouse_stock
       SET quantity = $1, updated_at = NOW()
       WHERE product_id = $2
       RETURNING *`,
      [quantity, req.params.productId]
    );
    if (!rows[0]) return reply.notFound('Stock record not found');
    return rows[0];
  });

  // POST /stock/:productId/adjust — add or subtract from current qty
  app.post<{ Params: { productId: string } }>('/:productId/adjust', async (req, reply) => {
    const { delta } = req.body as { delta: number };
    const { rows } = await db.query(
      `UPDATE warehouse_stock
       SET quantity = quantity + $1, updated_at = NOW()
       WHERE product_id = $2
       RETURNING *`,
      [delta, req.params.productId]
    );
    if (!rows[0]) return reply.notFound('Stock record not found');
    return rows[0];
  });
}
