import { Router, Request, Response, NextFunction } from 'express';
import { db } from '../db';

export const purchaseOrderRouter = Router();

// GET /purchase-orders — list POs, optional ?status= filter
purchaseOrderRouter.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status } = req.query as { status?: string };
    const params: unknown[] = [];
    const where = status
      ? (params.push(status), `WHERE po.status = $1::po_status`)
      : '';
    const { rows } = await db.query(
      `SELECT po.*,
              COUNT(pol.line_id) AS line_count
       FROM purchase_orders po
       LEFT JOIN purchase_order_lines pol ON pol.po_id = po.po_id
       ${where}
       GROUP BY po.po_id
       ORDER BY po.created_at DESC`,
      params
    );
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// GET /purchase-orders/:id — PO with its lines
purchaseOrderRouter.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const [poRes, linesRes] = await Promise.all([
      db.query(`SELECT * FROM purchase_orders WHERE po_id = $1`, [req.params.id]),
      db.query(
        `SELECT pol.*, p.name, p.sku, p.unit
         FROM purchase_order_lines pol
         JOIN products p ON p.product_id = pol.product_id
         WHERE pol.po_id = $1`,
        [req.params.id]
      ),
    ]);
    if (!poRes.rows[0]) return res.status(404).json({ error: 'Purchase order not found' });
    res.json({ ...poRes.rows[0], lines: linesRes.rows });
  } catch (err) {
    next(err);
  }
});

// POST /purchase-orders — create PO (with optional lines)
purchaseOrderRouter.post('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { po_number, supplier_name, notes, lines = [] } = req.body as {
      po_number: string;
      supplier_name?: string;
      notes?: string;
      lines?: Array<{ product_id: number; qty_ordered: number; unit_price?: number }>;
    };

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query(
        `INSERT INTO purchase_orders (po_number, supplier_name, notes)
         VALUES ($1, $2, $3) RETURNING *`,
        [po_number, supplier_name ?? null, notes ?? null]
      );
      const po = rows[0];
      for (const line of lines) {
        await client.query(
          `INSERT INTO purchase_order_lines (po_id, product_id, qty_ordered, unit_price)
           VALUES ($1, $2, $3, $4)`,
          [po.po_id, line.product_id, line.qty_ordered, line.unit_price ?? null]
        );
      }
      await client.query('COMMIT');
      res.status(201).json(po);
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

// PATCH /purchase-orders/:id/status — advance status
purchaseOrderRouter.patch('/:id/status', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { status } = req.body as { status: string };
    const extras: string[] = [];
    if (status === 'placed') extras.push(`placed_at = NOW()`);
    if (status === 'received') extras.push(`received_at = NOW()`);

    const setClause = [`status = $1::po_status`, `updated_at = NOW()`, ...extras].join(', ');
    const { rows } = await db.query(
      `UPDATE purchase_orders SET ${setClause} WHERE po_id = $2 RETURNING *`,
      [status, req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ error: 'Purchase order not found' });
    res.json(rows[0]);
  } catch (err) {
    next(err);
  }
});

// POST /purchase-orders/:id/receive — mark qty received on lines and update stock
purchaseOrderRouter.post('/:id/receive', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { lines } = req.body as {
      lines: Array<{ line_id: number; qty_received: number }>;
    };

    const client = await db.connect();
    try {
      await client.query('BEGIN');
      for (const line of lines) {
        // update qty_received on the line
        const { rows: lineRows } = await client.query(
          `UPDATE purchase_order_lines
           SET qty_received = qty_received + $1
           WHERE line_id = $2
           RETURNING product_id`,
          [line.qty_received, line.line_id]
        );
        if (!lineRows[0]) continue;
        // credit warehouse stock
        await client.query(
          `UPDATE warehouse_stock
           SET quantity = quantity + $1, updated_at = NOW()
           WHERE product_id = $2`,
          [line.qty_received, lineRows[0].product_id]
        );
      }
      // auto-update PO status
      await client.query(
        `UPDATE purchase_orders
         SET status = CASE
           WHEN (SELECT SUM(qty_ordered - qty_received) FROM purchase_order_lines WHERE po_id = $1) <= 0
             THEN 'received'::po_status
           ELSE 'partially_received'::po_status
         END,
         updated_at = NOW()
         WHERE po_id = $1`,
        [req.params.id]
      );
      await client.query('COMMIT');
      res.json({ message: 'Stock updated' });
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
