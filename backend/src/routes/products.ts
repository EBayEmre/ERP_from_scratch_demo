import { FastifyInstance } from 'fastify';
import { db } from '../db';

export async function productRoutes(app: FastifyInstance) {
  // GET /products — list all, optional ?type= filter and ?search= by name/sku
  app.get('/', async (req, reply) => {
    const { type, search } = req.query as { type?: string; search?: string };
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (type) {
      params.push(type);
      conditions.push(`product_type = $${params.length}::product_type`);
    }
    if (search) {
      params.push(`%${search}%`);
      conditions.push(`(name ILIKE $${params.length} OR sku ILIKE $${params.length})`);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const { rows } = await db.query(
      `SELECT * FROM products ${where} ORDER BY product_id`,
      params
    );
    return rows;
  });

  // GET /products/:id — single product with its stock level
  app.get<{ Params: { id: string } }>('/:id', async (req, reply) => {
    const { rows } = await db.query(
      `SELECT p.*, ws.quantity AS stock_qty
       FROM products p
       LEFT JOIN warehouse_stock ws ON ws.product_id = p.product_id
       WHERE p.product_id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return reply.notFound('Product not found');
    return rows[0];
  });

  // POST /products — create product (also seeds a warehouse_stock row)
  app.post('/', async (req, reply) => {
    const { name, sku, product_type, unit = 'pcs', description } = req.body as {
      name: string;
      sku: string;
      product_type: string;
      unit?: string;
      description?: string;
    };

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO products (name, sku, product_type, unit, description)
         VALUES ($1, $2, $3::product_type, $4, $5)
         RETURNING *`,
        [name, sku, product_type, unit, description ?? null]
      );
      await client.query(
        `INSERT INTO warehouse_stock (product_id, quantity) VALUES ($1, 0)`,
        [rows[0].product_id]
      );
      await client.query('COMMIT');
      return reply.code(201).send(rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  });

  // PATCH /products/:id — update product fields
  app.patch<{ Params: { id: string } }>('/:id', async (req, reply) => {
    const fields = req.body as Record<string, unknown>;
    const allowed = ['name', 'sku', 'product_type', 'unit', 'description'];
    const sets: string[] = [];
    const params: unknown[] = [];

    for (const key of allowed) {
      if (key in fields) {
        params.push(fields[key]);
        const cast = key === 'product_type' ? '::product_type' : '';
        sets.push(`${key} = $${params.length}${cast}`);
      }
    }
    if (!sets.length) return reply.badRequest('No valid fields to update');

    sets.push(`updated_at = NOW()`);
    params.push(req.params.id);

    const { rows } = await db.query(
      `UPDATE products SET ${sets.join(', ')} WHERE product_id = $${params.length} RETURNING *`,
      params
    );
    if (!rows[0]) return reply.notFound('Product not found');
    return rows[0];
  });

  // DELETE /products/:id
  app.delete<{ Params: { id: string } }>('/:id', async (req, reply) => {
    const { rowCount } = await db.query(
      `DELETE FROM products WHERE product_id = $1`,
      [req.params.id]
    );
    if (!rowCount) return reply.notFound('Product not found');
    return reply.code(204).send();
  });
}
