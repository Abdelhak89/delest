const { sql, initPools, getPool } = require("./db");

async function main() {
  await initPools();
  const kepbi = getPool("kepbi");
  const soucy = getPool("soucy");

  const lancements = await kepbi.request().query(`
    SELECT id, code_article, quantite FROM st_suivi_lancements WHERE site = 'soucy'
  `);

  let updated = 0, skipped = 0;

  for (const l of lancements.recordset) {
    if (!l.code_article) { skipped++; continue; }

    const ldfc = await soucy.request()
      .input("art", sql.NVarChar, l.code_article)
      .query(`
        SELECT
          CAST(SUM(D.QteOuTempsNecess) AS DECIMAL(10,4)) AS TpsUnit,
          CAST(SUM(D.TempsReglage)     AS DECIMAL(10,4)) AS TpsReglage
        FROM LDFC D WITH (NOLOCK)
        WHERE D.CodeListeFabStd = @art
          AND D.TypeRubrique = 'O'
          AND D.CodeRubrique NOT LIKE 'ST%'
      `);

    const row = ldfc.recordset[0];
    if (!row || row.TpsUnit == null) { skipped++; continue; }

    const tpsProd    = parseFloat((row.TpsUnit * (l.quantite || 1)).toFixed(2));
    const tpsReglage = parseFloat(row.TpsReglage ?? 0);

    await kepbi.request()
      .input("id",          sql.Int,          l.id)
      .input("tps_prevu",   sql.Decimal(10,2), tpsProd)
      .input("tps_reglage", sql.Decimal(10,2), tpsReglage)
      .query(`
        UPDATE st_suivi_phases
        SET tps_prevu = @tps_prevu, tps_reglage = @tps_reglage
        WHERE lancement_id = @id
      `);

    console.log(`✅ ${l.id} (${l.code_article}) — prod: ${tpsProd}h · rég: ${tpsReglage}h`);
    updated++;
  }

  console.log(`\n✅ Mis à jour : ${updated} | ⚠ Ignorés : ${skipped}`);
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
