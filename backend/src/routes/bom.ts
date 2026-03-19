import { FastifyInstance } from 'fastify';
import { db } from '../db';

export async function bomRoutes(app: FastifyInstance) {
  // GET /bom/:parentId — get all components for a finished-good/component
  app.get<{ Params: { parentId: string } }>('/:parentId', async (req, reply) => {
    const { rows } = await db.query(
      `SELECT b.bom_id, b.quantity,
              p.product_id, p.name, p.sku, p.product_type, p.unit
       FROM bom b
       JOIN products p ON p.product_id = b.child_id
       WHERE b.parent_id = $1
       ORDER BY p.name`,
      [req.params.parentId]
    );
    return rows;
  });

  // POST /bom — add a BOM line
  app.post('/', async (req, reply) => {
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
    return reply.code(201).send(rows[0]);
  });

  // DELETE /bom/:bomId — remove a BOM line
  app.delete<{ Params: { bomId: string } }>('/:bomId', async (req, reply) => {
    const { rowCount } = await db.query(
      `DELETE FROM bom WHERE bom_id = $1`,
      [req.params.bomId]
    );
    if (!rowCount) return reply.notFound('BOM line not found');
    return reply.code(204).send();
  });
}
