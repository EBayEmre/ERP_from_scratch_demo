import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../db';

export const productRouter = Router();

// GET /products — list all, optional ?type= filter and ?search= by name/sku
productRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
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
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /products/:id — single product with its stock level
productRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rows } = await db.query(
      `SELECT p.*, ws.quantity AS stock_qty
       FROM products p
       LEFT JOIN warehouse_stock ws ON ws.product_id = p.product_id
       WHERE p.product_id = $1`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Product not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// POST /products — create product (also seeds a warehouse_stock row)
productRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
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
      res.status(201).json(rows[0]);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    next(err);
  }
});

// PATCH /products/:id — update product fields
productRouter.patch('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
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
    if (!sets.length) return res.status(400).json({ error: 'No valid fields to update' });

    sets.push(`updated_at = NOW()`);
    params.push(req.params.id);

    const { rows } = await db.query(
      `UPDATE products SET ${sets.join(', ')} WHERE product_id = $${params.length} RETURNING *`,
      params
    );
    if (!rows[0]) return res.status(404).json({ error: 'Product not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /products/:id
productRouter.delete('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rowCount } = await db.query(
      `DELETE FROM products WHERE product_id = $1`,
      [req.params.id]
    );
    if (!rowCount) return res.status(404).json({ error: 'Product not found' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
