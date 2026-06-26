const { initPools, getPool } = require("./db");

async function main() {
  await initPools();
  const pool = getPool("kepbi");

  // Check schema
  const schemaRes = await pool.request().query(
    "SELECT TABLE_SCHEMA, TABLE_NAME FROM INFORMATION_SCHEMA.TABLES ORDER BY TABLE_NAME"
  );
  console.log("Tables:", schemaRes.recordset.map(r => r.TABLE_SCHEMA + "." + r.TABLE_NAME).join(", "));

  // Check columns
  const colRes = await pool.request().query(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = 'st_suivi_phases'"
  );
  console.log("Colonnes st_suivi_phases:", colRes.recordset.map(r => r.COLUMN_NAME).join(", "));

  const hasDispo = colRes.recordset.some(r => r.COLUMN_NAME === "dispo");
  if (!hasDispo) {
    await pool.request().query(
      "ALTER TABLE dbo.st_suivi_phases ADD dispo BIT NOT NULL DEFAULT 0"
    );
    console.log("Colonne dispo ajoutee");
  } else {
    console.log("Colonne dispo deja presente");
  }
  process.exit(0);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
