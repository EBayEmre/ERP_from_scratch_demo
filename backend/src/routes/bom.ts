import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../db';

export const bomRouter = Router();

// GET /bom/:parentId — get all components for a finished-good/component
bomRouter.get('/:parentId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rows } = await db.query(
      `SELECT b.bom_id, b.quantity,
              p.product_id, p.name, p.sku, p.product_type, p.unit
       FROM bom b
       JOIN products p ON p.product_id = b.child_id
       WHERE b.parent_id = $1
       ORDER BY p.name`,
      [req.params.parentId]
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// POST /bom — add a BOM line
bomRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { parent_id, child_id, quantity } = req.body as {
      parent_id: number;
      child_id: number;
      quantity: number;
    };
    const { rows } = await db.query(
      `INSERT INTO bom (parent_id, child_id, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (parent_id, child_id)
         DO UPDATE SET quantity = EXCLUDED.quantity
       RETURNING *`,
      [parent_id, child_id, quantity]
    );
    res.status(201).json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /bom/:bomId — remove a BOM line
bomRouter.delete('/:bomId', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { rowCount } = await db.query(
      `DELETE FROM bom WHERE bom_id = $1`,
      [req.params.bomId]
    );
    if (!rowCount) return res.status(404).json({ error: 'BOM line not found' });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});
