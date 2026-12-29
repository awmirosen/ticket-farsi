-- Phase 6 ticket core.
-- Adds the per-year ticket number allocator used by ticket creation.
-- Existing ticket numbers are preserved as-is. Years that already contain
-- canonical TF-YYYY-NNNNNN numbers are backfilled to their highest sequence so
-- new numbers cannot collide with existing rows.

CREATE TABLE "TicketNumberCounter" (
    "year" INTEGER NOT NULL,
    "lastNumber" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TicketNumberCounter_pkey" PRIMARY KEY ("year"),
    CONSTRAINT "TicketNumberCounter_lastNumber_nonnegative" CHECK ("lastNumber" >= 0),
    CONSTRAINT "TicketNumberCounter_lastNumber_max" CHECK ("lastNumber" <= 999999)
);

INSERT INTO "TicketNumberCounter" ("year", "lastNumber", "updatedAt")
SELECT
    SUBSTRING("number" FROM 4 FOR 4)::INTEGER AS "year",
    MAX(SUBSTRING("number" FROM 9 FOR 6)::INTEGER) AS "lastNumber",
    CURRENT_TIMESTAMP AS "updatedAt"
FROM "Ticket"
WHERE "number" ~ '^TF-[0-9]{4}-[0-9]{6}$'
GROUP BY SUBSTRING("number" FROM 4 FOR 4)
ON CONFLICT ("year") DO UPDATE
SET
    "lastNumber" = GREATEST("TicketNumberCounter"."lastNumber", EXCLUDED."lastNumber"),
    "updatedAt" = CURRENT_TIMESTAMP;
