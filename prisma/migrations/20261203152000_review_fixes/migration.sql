-- Phase 2 review fixes.
-- Data-only integrity changes; no business logic.

-- User phone for future SMS OTP delivery (nullable, unique when present).
ALTER TABLE "User" ADD COLUMN "phone" TEXT;
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

-- Attachments now belong to exactly one message, which belongs to exactly one ticket.
-- This makes a cross-ticket attachment reference impossible at the database level.
ALTER TABLE "TicketAttachment" DROP CONSTRAINT "TicketAttachment_ticketId_fkey";
DROP INDEX "TicketAttachment_ticketId_idx";
ALTER TABLE "TicketAttachment" DROP COLUMN "ticketId";
ALTER TABLE "TicketAttachment" ALTER COLUMN "messageId" SET NOT NULL;

-- Ticket history is retention-relevant: block hard deletion of a ticket that still has history.
ALTER TABLE "TicketHistory" DROP CONSTRAINT "TicketHistory_ticketId_fkey";
ALTER TABLE "TicketHistory"
  ADD CONSTRAINT "TicketHistory_ticketId_fkey"
  FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- OTP lookup by identifier + channel + purpose, newest first.
DROP INDEX "OtpCode_identifier_createdAt_idx";
CREATE INDEX "OtpCode_identifier_channel_purpose_createdAt_idx"
  ON "OtpCode"("identifier", "channel", "purpose", "createdAt");

-- Basic integrity checks. Prisma does not model CHECK constraints, so they live in SQL.
ALTER TABLE "OtpCode"
  ADD CONSTRAINT "OtpCode_attempts_nonnegative" CHECK ("attempts" >= 0);

ALTER TABLE "RateLimitCounter"
  ADD CONSTRAINT "RateLimitCounter_count_nonnegative" CHECK ("count" >= 0);

ALTER TABLE "TicketAttachment"
  ADD CONSTRAINT "TicketAttachment_size_positive" CHECK ("size" > 0);
