import { FastifyInstance } from 'fastify';
import { db } from '../db';

export async function productionOrderRoutes(app: FastifyInstance) {
  // GET /production-orders — list, optional ?status= filter
  app.get('/', async (req, reply) => {
    const { status } = req.query as { status?: string };
    const params: unknown[] = [];
    const where = status
      ? (params.push(status), `WHERE po.status = $1::production_status`)
      : '';
    const { rows } = await db.query(
      `SELECT po.*, p.name AS product_name, p.sku
       FROM production_orders po
       JOIN products p ON p.product_id = po.product_id
       ${where}
       ORDER BY po.created_at DESC`,
      params
    );
    return rows;
  });

  // GET /production-orders/:id — with BOM material requirements
  app.get<{ Params: { id: string } }>('/:id', async (req, reply) => {
    const { rows: orderRows } = await db.query(
      `SELECT po.*, p.name AS product_name, p.sku
       FROM production_orders po
       JOIN products p ON p.product_id = po.product_id
       WHERE po.production_order_id = $1`,
      [req.params.id]
    );
    if (!orderRows[0]) return reply.notFound('Production order not found');

    const order = orderRows[0];
    // compute material requirements = BOM qty * qty_to_produce
    const { rows: materials } = await db.query(
      `SELECT b.child_id AS product_id,
              p.name, p.sku, p.unit,
              b.quantity AS qty_per_unit,
              b.quantity * $1 AS qty_required,
              ws.quantity AS qty_in_stock
       FROM bom b
       JOIN products p ON p.product_id = b.child_id
       LEFT JOIN warehouse_stock ws ON ws.product_id = b.child_id
       WHERE b.parent_id = $2`,
      [order.qty_to_produce, order.product_id]
    );
    return { ...order, materials };
  });

  // POST /production-orders — create
  app.post('/', async (req, reply) => {
    const { product_id, qty_to_produce, notes } = req.body as {
      product_id: number;
      qty_to_produce: number;
      notes?: string;
    };
    const { rows } = await db.query(
      `INSERT INTO production_orders (product_id, qty_to_produce, notes)
       VALUES ($1, $2, $3) RETURNING *`,
      [product_id, qty_to_produce, notes ?? null]
    );
    return reply.code(201).send(rows[0]);
  });

  // PATCH /production-orders/:id/status — advance status and consume/add stock
  app.patch<{ Params: { id: string } }>('/:id/status', async (req, reply) => {
    const { status } = req.body as { status: string };

    const client = await db.connect();
    try {
      await client.query('BEGIN');

      const { rows: orderRows } = await client.query(
        `SELECT * FROM production_orders WHERE production_order_id = $1 FOR UPDATE`,
        [req.params.id]
      );
      if (!orderRows[0]) {
        await client.query('ROLLBACK');
        return reply.notFound('Production order not found');
      }
      const order = orderRows[0];

      // When moving to in_progress: deduct raw materials from stock
      if (status === 'in_progress' && order.status === 'draft') {
        const { rows: bomRows } = await client.query(
          `SELECT child_id, quantity FROM bom WHERE parent_id = $1`,
          [order.product_id]
        );
        for (const bom of bomRows) {
          await client.query(
            `UPDATE warehouse_stock
             SET quantity = quantity - ($1 * $2), updated_at = NOW()
             WHERE product_id = $3`,
            [bom.quantity, order.qty_to_produce, bom.child_id]
          );
        }
      }

      // When completing: add finished goods to stock
      if (status === 'completed' && order.status === 'in_progress') {
        await client.query(
          `UPDATE warehouse_stock
           SET quantity = quantity + $1, updated_at = NOW()
           WHERE product_id = $2`,
          [order.qty_to_produce, order.product_id]
        );
      }

      const extras: string[] = [];
      if (status === 'in_progress') extras.push(`started_at = NOW()`);
      if (status === 'completed') extras.push(`completed_at = NOW()`);

      const setClause = [
        `status = $1::production_status`,
        `updated_at = NOW()`,
        ...extras,
      ].join(', ');

      const { rows } = await client.query(
        `UPDATE production_orders SET ${setClause}
         WHERE production_order_id = $2 RETURNING *`,
        [status, req.params.id]
      );

      await client.query('COMMIT');
      return rows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  });
}
