-- ============================================================
--  01_schema.sql
--  Run this first to create all tables and types.
--  Usage:  psql -d your_db_name -f 01_schema.sql
-- ============================================================

-- Drop everything cleanly if re-running (order matters due to FKs)
DROP TABLE IF EXISTS production_orders      CASCADE;
DROP TABLE IF EXISTS purchase_order_lines   CASCADE;
DROP TABLE IF EXISTS purchase_orders        CASCADE;
DROP TABLE IF EXISTS warehouse_stock        CASCADE;
DROP TABLE IF EXISTS bom                    CASCADE;
DROP TABLE IF EXISTS products               CASCADE;

DROP TYPE IF EXISTS production_status;
DROP TYPE IF EXISTS po_status;
DROP TYPE IF EXISTS product_type;

-- ── ENUMS ────────────────────────────────────────────────────
CREATE TYPE product_type AS ENUM ('raw_material', 'component', 'finished_good');

CREATE TYPE po_status AS ENUM (
    'draft', 'placed', 'partially_received', 'received', 'cancelled'
);

CREATE TYPE production_status AS ENUM (
    'draft', 'in_progress', 'completed', 'cancelled'
);

-- ── TABLES ───────────────────────────────────────────────────
CREATE TABLE products (
    product_id   SERIAL        PRIMARY KEY,
    name         VARCHAR(255)  NOT NULL,
    sku          VARCHAR(100)  UNIQUE NOT NULL,
    product_type product_type  NOT NULL,
    unit         VARCHAR(50)   NOT NULL DEFAULT 'pcs',
    description  TEXT,
    created_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    updated_at   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE TABLE bom (
    bom_id    SERIAL  PRIMARY KEY,
    parent_id INT     NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    child_id  INT     NOT NULL REFERENCES products(product_id) ON DELETE RESTRICT,
    quantity  NUMERIC(12, 4) NOT NULL CHECK (quantity > 0),
    UNIQUE (parent_id, child_id)
);

CREATE TABLE warehouse_stock (
    stock_id   SERIAL  PRIMARY KEY,
    product_id INT     NOT NULL UNIQUE REFERENCES products(product_id) ON DELETE CASCADE,
    quantity   NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    updated_at TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

CREATE TABLE purchase_orders (
    po_id         SERIAL      PRIMARY KEY,
    po_number     VARCHAR(50) UNIQUE NOT NULL,
    status        po_status   NOT NULL DEFAULT 'draft',
    supplier_name VARCHAR(255),
    notes         TEXT,
    placed_at     TIMESTAMPTZ,
    received_at   TIMESTAMPTZ,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE purchase_order_lines (
    line_id      SERIAL  PRIMARY KEY,
    po_id        INT     NOT NULL REFERENCES purchase_orders(po_id) ON DELETE CASCADE,
    product_id   INT     NOT NULL REFERENCES products(product_id),
    qty_ordered  NUMERIC(12, 4) NOT NULL CHECK (qty_ordered > 0),
    qty_received NUMERIC(12, 4) NOT NULL DEFAULT 0 CHECK (qty_received >= 0),
    unit_price   NUMERIC(12, 2),
    UNIQUE (po_id, product_id)
);

CREATE TABLE production_orders (
    production_order_id SERIAL            PRIMARY KEY,
    product_id          INT               NOT NULL REFERENCES products(product_id),
    qty_to_produce      NUMERIC(12, 4)    NOT NULL CHECK (qty_to_produce > 0),
    status              production_status NOT NULL DEFAULT 'draft',
    notes               TEXT,
    started_at          TIMESTAMPTZ,
    completed_at        TIMESTAMPTZ,
    created_at          TIMESTAMPTZ       NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ       NOT NULL DEFAULT NOW()
);

-- ── INDEXES ──────────────────────────────────────────────────
CREATE INDEX idx_bom_parent         ON bom (parent_id);
CREATE INDEX idx_bom_child          ON bom (child_id);
CREATE INDEX idx_stock_product      ON warehouse_stock (product_id);
CREATE INDEX idx_po_status          ON purchase_orders (status);
CREATE INDEX idx_prod_order_product ON production_orders (product_id);

\echo '✅  Schema created successfully.'