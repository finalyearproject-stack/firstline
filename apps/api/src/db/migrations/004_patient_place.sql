-- Migration 004: where each patient lives
--
-- The VHT now records the patient's parish, sub-county and district at registration, as
-- well as the village. The columns are optional, so patients registered by older versions
-- of the app remain valid; for those, the dashboard falls back to the locations table.

ALTER TABLE patients ADD COLUMN parish {{TEXT}};
ALTER TABLE patients ADD COLUMN sub_county {{TEXT}};
ALTER TABLE patients ADD COLUMN district {{TEXT}};
