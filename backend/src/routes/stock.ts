import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../db';

export const stockRouter = Router();

// GET /stock — all stock levels, optional ?low=true for qty=0
stockRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { low } = req.query as { low?: string };
    const { rows } = await db.query(
      `SELECT ws.stock_id, ws.quantity, ws.updated_at,
              p.product_id, p.name, p.sku, p.product_type, p.unit
       FROM warehouse_stock ws
       JOIN products p ON p.product_id = ws.product_id
       ${low === 'true' ? 'WHERE ws.quantity = 0' : ''}
       ORDER BY p.name`
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /stock/:productId — stock for a single product
stockRouter.get('/:productId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rows } = await db.query(
      `SELECT ws.*, p.name, p.sku, p.unit
       FROM warehouse_stock ws
       JOIN products p ON p.product_id = ws.product_id
       WHERE ws.product_id = $1`,
      [req.params.productId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Stock record not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// PATCH /stock/:productId — set absolute quantity
stockRouter.patch('/:productId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { quantity } = req.body as { quantity: number };
    const { rows } = await db.query(
      `UPDATE warehouse_stock
       SET quantity = $1, updated_at = NOW()
       WHERE product_id = $2
       RETURNING *`,
      [quantity, req.params.productId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Stock record not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// POST /stock/:productId/adjust — add or subtract from current qty
stockRouter.post('/:productId/adjust', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { delta } = req.body as { delta: number };
    const { rows } = await db.query(
      `UPDATE warehouse_stock
       SET quantity = quantity + $1, updated_at = NOW()
       WHERE product_id = $2
       RETURNING *`,
      [delta, req.params.productId]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Stock record not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});
