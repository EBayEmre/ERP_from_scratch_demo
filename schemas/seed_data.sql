-- ============================================================
--  02_seed_data.sql
--  Inserts a realistic 3-level BOM tree so you can properly
--  test the recursive query.
--
--  Tree structure:
--
--  [finished_good]  Smart Widget Pro  (SKU: FG-001)
--    ├── [component]   Circuit Board     (SKU: COMP-001)  × 2
--    │     ├── [raw_material]  Resistor      (SKU: RM-001)  × 10 per board
--    │     └── [raw_material]  Capacitor     (SKU: RM-002)  × 5  per board
--    ├── [component]   Plastic Housing   (SKU: COMP-002)  × 1
--    │     └── [raw_material]  ABS Pellets   (SKU: RM-003)  × 0.25 kg per housing
--    └── [raw_material] Screw M3          (SKU: RM-004)  × 4  (direct child)
--
--  Usage:  psql -d your_db_name -f 02_seed_data.sql
-- ============================================================

-- ── PRODUCTS ─────────────────────────────────────────────────

INSERT INTO products (name, sku, product_type, unit, description) VALUES
    -- Finished good
    ('Smart Widget Pro',  'FG-001',   'finished_good', 'pcs',  'Top-level finished product'),

    -- Components (mid-level, have their own children)
    ('Circuit Board',     'COMP-001', 'component',     'pcs',  'Main PCB assembly'),
    ('Plastic Housing',   'COMP-002', 'component',     'pcs',  'Injection-moulded outer shell'),

    -- Raw materials (leaf nodes, no children in BOM)
    ('Resistor 10kΩ',    'RM-001',   'raw_material',  'pcs',  'SMD resistor'),
    ('Capacitor 100µF',  'RM-002',   'raw_material',  'pcs',  'Electrolytic capacitor'),
    ('ABS Pellets',       'RM-003',   'raw_material',  'kg',   'ABS plastic granules'),
    ('Screw M3×8',        'RM-004',   'raw_material',  'pcs',  'M3 stainless screw');

-- ── BOM EDGES ────────────────────────────────────────────────
-- Using sub-selects so IDs never need to be hard-coded.

INSERT INTO bom (parent_id, child_id, quantity)
SELECT p.product_id, c.product_id, q.qty
FROM (VALUES
    -- Level 1: Smart Widget Pro → its direct children
    ('FG-001',   'COMP-001', 2),       -- needs 2 Circuit Boards
    ('FG-001',   'COMP-002', 1),       -- needs 1 Plastic Housing
    ('FG-001',   'RM-004',   4),       -- needs 4 Screws directly

    -- Level 2: Circuit Board → its raw materials
    ('COMP-001', 'RM-001',   10),      -- 10 Resistors per board
    ('COMP-001', 'RM-002',   5),       -- 5 Capacitors per board

    -- Level 2: Plastic Housing → its raw material
    ('COMP-002', 'RM-003',   0.25)     -- 0.25 kg ABS per housing
) AS q(parent_sku, child_sku, qty)
JOIN products p ON p.sku = q.parent_sku
JOIN products c ON c.sku = q.child_sku;

-- ── WAREHOUSE STOCK (optional baseline) ──────────────────────
INSERT INTO warehouse_stock (product_id, quantity)
SELECT product_id, 0 FROM products;

-- Give some stock to the raw materials so later tests are interesting
UPDATE warehouse_stock SET quantity = 500  WHERE product_id = (SELECT product_id FROM products WHERE sku = 'RM-001');
UPDATE warehouse_stock SET quantity = 200  WHERE product_id = (SELECT product_id FROM products WHERE sku = 'RM-002');
UPDATE warehouse_stock SET quantity = 10   WHERE product_id = (SELECT product_id FROM products WHERE sku = 'RM-003');
UPDATE warehouse_stock SET quantity = 1000 WHERE product_id = (SELECT product_id FROM products WHERE sku = 'RM-004');

-- ── QUICK SANITY CHECK ───────────────────────────────────────
\echo ''
\echo '── Products ──────────────────────────────────────────────'
SELECT product_id, sku, name, product_type, unit FROM products ORDER BY product_id;

\echo ''
\echo '── BOM edges ─────────────────────────────────────────────'
SELECT
    b.bom_id,
    p.sku  AS parent_sku,
    c.sku  AS child_sku,
    b.quantity
FROM bom b
JOIN products p ON p.product_id = b.parent_id
JOIN products c ON c.product_id = b.child_id
ORDER BY p.sku, c.sku;

\echo ''
\echo '── Warehouse stock ───────────────────────────────────────'
SELECT p.sku, p.name, ws.quantity, p.unit
FROM warehouse_stock ws
JOIN products p ON p.product_id = ws.product_id
ORDER BY p.product_id;

\echo ''
\echo '✅  Seed data inserted successfully.'