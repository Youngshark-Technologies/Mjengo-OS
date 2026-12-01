-- MJG-080: shipment delivered-quantity lines
-- Additive only: optional JSONB payload of per-line delivered quantities on the
-- supplier-partner shipment log — [{ materialId, materialName, quantityOrdered,
-- quantityDelivered }]. No new table, no relation changes; NULL for legacy
-- (MJG-036) log entries and for shipments logged without items[].

-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN "items" JSONB;
