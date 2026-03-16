-- ============================================================
--  03_test_recursive_query.sql
--  Tests the recursive BOM expansion for Smart Widget Pro.
--
--  Expected output (producing 5 units):
--
--  lvl │ name            │ total_qty │ total_qty_for_order
--  ────┼─────────────────┼───────────┼─────────────────────
--   1  │ Circuit Board   │  2        │  10
--   1  │ Plastic Housing │  1        │   5
--   1  │ Screw M3×8      │  4        │  20
--   2  │ ABS Pellets     │  0.25     │   1.25
--   2  │ Capacitor 100µF │ 10        │  50
--   2  │ Resistor 10kΩ   │ 20        │ 100
--
--  Usage:  psql -d your_db_name -f 03_test_recursive_query.sql
-- ============================================================

-- ── Grab the root product_id dynamically ─────────────────────
-- (no hard-coded IDs needed)

WITH RECURSIVE root AS (
    SELECT product_id FROM products WHERE sku = 'FG-001'
),
params AS (
    SELECT
        (SELECT product_id FROM root) AS root_id,
        5                             AS units_to_produce   -- ← change this to test different quantities
),

-- ── Recursive BOM tree ───────────────────────────────────────
bom_tree AS (

    -- Anchor: direct children of the root product
    SELECT
        b.parent_id,
        b.child_id,
        p.name              AS child_name,
        p.sku               AS child_sku,
        p.product_type      AS child_type,
        p.unit,
        b.quantity                      AS qty_per_parent,
        b.quantity::NUMERIC             AS total_qty,
        1                               AS level,
        ARRAY[b.parent_id]  AS path
    FROM bom      b
    JOIN products p   ON p.product_id = b.child_id
    JOIN params       ON b.parent_id  = params.root_id

    UNION ALL

    -- Recursive step: one level deeper
    SELECT
        b.parent_id,
        b.child_id,
        p.name,
        p.sku,
        p.product_type,
        p.unit,
        b.quantity                    AS qty_per_parent,
        bt.total_qty * b.quantity     AS total_qty,
        bt.level + 1,
        bt.path || b.parent_id        AS path
    FROM bom      b
    JOIN products  p  ON p.product_id = b.child_id
    JOIN bom_tree  bt ON bt.child_id  = b.parent_id
    WHERE NOT (b.parent_id = ANY(bt.path))   -- cycle guard
)

-- ── Final result ─────────────────────────────────────────────
SELECT
    bt.level,
    bt.path,
    bt.child_id                                 AS product_id,
    bt.child_name                               AS name,
    bt.child_sku                                AS sku,
    bt.child_type                               AS product_type,
    bt.unit,
    bt.qty_per_parent,
    bt.total_qty,
    bt.total_qty * params.units_to_produce      AS total_qty_for_order
FROM bom_tree bt
CROSS JOIN params
ORDER BY bt.level, bt.child_name;


-- ============================================================
--  BONUS: Stock check — can we actually fulfil this order?
--  Shows current stock vs what is needed for 5 units.
-- ============================================================
\echo ''
\echo '── Stock availability check (5 units of FG-001) ─────────'

WITH RECURSIVE root AS (
    SELECT product_id FROM products WHERE sku = 'FG-001'
),
bom_tree AS (
    SELECT
        b.child_id,
        b.quantity::NUMERIC  AS total_qty,
        ARRAY[b.parent_id]  AS path
    FROM bom b
    JOIN root ON b.parent_id = root.product_id

    UNION ALL

    SELECT
        b.child_id,
        bt.total_qty * b.quantity,
        bt.path || b.parent_id
    FROM bom b
    JOIN bom_tree bt ON bt.child_id = b.parent_id
    WHERE NOT (b.parent_id = ANY(bt.path))
)
SELECT
    p.sku,
    p.name,
    p.unit,
    ROUND(bt.total_qty * 5, 4)    AS qty_needed,
    COALESCE(ws.quantity, 0)      AS qty_in_stock,
    CASE
        WHEN COALESCE(ws.quantity, 0) >= bt.total_qty * 5
        THEN '✅ sufficient'
        ELSE '❌ shortage: ' || (bt.total_qty * 5 - COALESCE(ws.quantity, 0))::TEXT || ' ' || p.unit
    END                           AS stock_status
FROM bom_tree bt
JOIN products       p  ON p.product_id  = bt.child_id
LEFT JOIN warehouse_stock ws ON ws.product_id = bt.child_id
ORDER BY p.name;