-- Idempotent E2E database adjustments applied after initial OpenXE migration & sample import.
-- Routes outgoing mails to the local Mailpit container so E2E tests can inspect them safely.

UPDATE firmendaten
SET host = 'mailpit',
    port = '1025',
    mailssl = '0',
    email = 'e2e@openxe.local',
    absendername = 'OpenXE E2E'
WHERE id >= 1;

UPDATE firmendaten_werte SET wert = 'mailpit' WHERE name = 'host';
UPDATE firmendaten_werte SET wert = '1025' WHERE name = 'port';
UPDATE firmendaten_werte SET wert = '0' WHERE name = 'mailssl';
UPDATE firmendaten_werte SET wert = 'e2e@openxe.local' WHERE name = 'email';
UPDATE firmendaten_werte SET wert = 'OpenXE E2E' WHERE name = 'absendername';
