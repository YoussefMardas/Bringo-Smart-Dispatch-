-- Suivi du dispatch : noms des pickers, statuts des commandes et des pickers (JSON)
ALTER TABLE "Distribution" ADD COLUMN "progress" JSONB;
