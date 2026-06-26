const { sql, initPools, getPool } = require("./db");

const CODES = [
  "LS192842","LS186761","LS186765","LS188206","LS195161","LS188554","LS188926",
  "LS188985","LS189027","LS189089","LS189099","LS189151","LS189283","LS190078",
  "LS190764","LS192615","LS192715","LS189273","LS190204","LS190210","LS190237",
  "LS190294","LS192862","LS194414","LS193333","LS194419","LS192395","LS192624",
  "LS189159","LS189161","LS190231","LS193249","LS190380","LS195435","LS191456",
  "LS191619","LS188874","LS195155","LS189242","LS192487","LS189262","LS193209",
  "LS195828","LS195030","LS189911","LS190341","LS189290","LS195172","LS190275",
  "LS195173","LS197442","LS197479","LS192304","LS192201","LS195840","LS193214",
  "LS195973","LS193205","LS193285","LS198602","LS195272","LS198704","LS199527",
  "LS195651","LS195678","LS196055","LS196177","LS197503","LS193372","LS194314",
  "LS198296","LS198630","LS199185","LS194591","LS192834","LS202424","LS203322",
  "LS192342","LS188220","LS193229","LS199529","LS199538","LS195373","LS196114",
  "LS200151","LS190201","LS189057","LS192689","LS192692","LS192680","LS193167",
  "LS193172","LS195787","LS193245","LS193276","LS193083","LS193326","LS193284",
  "LS193334","LS195604","LS195648","LS195892","LS194415","LS195897","LS195960",
  "LS195312","LS195740","LS195899","LS195925","LS196183","LS197445","LS197640",
  "LS192975","LS193005","LS195962","LS193292","LS197560","LS195324","LS197546",
  "LS197504","LS198009","LS198677","LS195436","LS195679","LS195989","LS198723",
  "LS196357","LS198728","LS199170","LS199172","LS199208","LS199531","LS200521",
  "LS199473","LS199515","LS200651","LS197483","LS199190","LS199309","LS189995",
  "LS199658","LS192379-1","LS192897",
];

// Dédoublonnage
const UNIQUE_CODES = [...new Set(CODES)];

async function searchSilog(soucyPool, code) {
  const lcteRes = await soucyPool.request()
    .input("code", sql.NVarChar, code)
    .query(`
      SELECT TOP 1
        L.CodeLancement,
        L.CodeArticle,
        A.Designation1              AS DesignationArticle,
        ISNULL(L.QuantiteLancee, 0) AS Quantite,
        L.Remarque1                 AS Notes
      FROM LCTE L WITH (NOLOCK)
      LEFT JOIN ARTICLE A WITH (NOLOCK) ON A.CodeArticle = L.CodeArticle
      WHERE L.CodeLancement = @code
    `);

  if (!lcteRes.recordset.length) return null;

  let phasesRes;
  try {
    phasesRes = await soucyPool.request()
      .input("code", sql.NVarChar, code)
      .query(`
        SELECT
          G.Phase,
          G.CodeRubrique                                            AS Poste,
          G.DateDebutPlanifiee,
          G.DateFinPlanifiee,
          S.CodeFournisseur,
          F.NomFournisseur,
          S.NumeroAchat,
          S.Designation1                                            AS Designation_ST,
          S.DatePromisePlusTard                                     AS DateAccusee,
          S.DateSouhaiteeplusTard                                   AS DateSouhaitee,
          TRY_CAST(S.ResteRecevoir AS DECIMAL(10,2))                AS ResteRecevoir,
          TRY_CAST(S.QteTotaleExpediee AS DECIMAL(10,2))            AS QteEnvoyee,
          TRY_CAST(S.QteTotaleRecue   AS DECIMAL(10,2))             AS QteRecue,
          B.DateReceptionPhysique
        FROM LCTC G WITH (NOLOCK)
        LEFT JOIN ACHSTC S WITH (NOLOCK)
          ON S.CodeLancement = G.CodeLancement AND S.Phase = G.Phase
        LEFT JOIN FOU F WITH (NOLOCK)
          ON F.CodeFournisseur = S.CodeFournisseur
        OUTER APPLY (
          SELECT MAX(B.DateCreationMvt) AS DateReceptionPhysique
          FROM BDRC B WITH (NOLOCK)
          WHERE S.NumeroAchat IS NOT NULL
            AND CHARINDEX(S.NumeroAchat, B.NoConfirmation) > 0
            AND B.NoLigneConfirm = S.NoLigneAchat
        ) B
        WHERE G.CodeLancement = @code
          AND G.TypeRubrique = 'O'
          AND G.CodeRubrique LIKE 'ST%'
        ORDER BY G.DateDebutPlanifiee, G.Phase
      `);
  } catch {
    phasesRes = await soucyPool.request()
      .input("code", sql.NVarChar, code)
      .query(`
        SELECT
          G.Phase,
          G.CodeRubrique                                            AS Poste,
          G.DateDebutPlanifiee,
          NULL                                                      AS DateFinPlanifiee,
          S.CodeFournisseur,
          F.NomFournisseur,
          S.NumeroAchat,
          S.Designation1                                            AS Designation_ST,
          S.DatePromisePlusTard                                     AS DateAccusee,
          S.DateSouhaiteeplusTard                                   AS DateSouhaitee,
          TRY_CAST(S.ResteRecevoir AS DECIMAL(10,2))                AS ResteRecevoir,
          TRY_CAST(S.QteTotaleExpediee AS DECIMAL(10,2))            AS QteEnvoyee,
          TRY_CAST(S.QteTotaleRecue   AS DECIMAL(10,2))             AS QteRecue,
          NULL                                                      AS DateReceptionPhysique
        FROM LCTC G WITH (NOLOCK)
        LEFT JOIN ACHSTC S WITH (NOLOCK)
          ON S.CodeLancement = G.CodeLancement AND S.Phase = G.Phase
        LEFT JOIN FOU F WITH (NOLOCK)
          ON F.CodeFournisseur = S.CodeFournisseur
        WHERE G.CodeLancement = @code
          AND G.TypeRubrique = 'O'
          AND G.CodeRubrique LIKE 'ST%'
        ORDER BY G.DateDebutPlanifiee, G.Phase
      `);
  }

  return { lancement: lcteRes.recordset[0], phases: phasesRes.recordset };
}

async function insertLancement(kepbi, data) {
  const t = new sql.Transaction(kepbi);
  await t.begin();
  try {
    const { lancement, phases } = data;
    const ins = await t.request()
      .input("code_lancement", sql.NVarChar(50),  lancement.CodeLancement)
      .input("site",           sql.NVarChar(20),  "soucy")
      .input("code_article",   sql.NVarChar(50),  lancement.CodeArticle || null)
      .input("designation",    sql.NVarChar(500), lancement.DesignationArticle || null)
      .input("quantite",       sql.Decimal(10,2), lancement.Quantite || null)
      .input("added_by",       sql.NVarChar(100), "import-batch")
      .input("added_site",     sql.NVarChar(20),  "soucy")
      .input("notes",          sql.NVarChar(1000),lancement.Notes || null)
      .query(`
        INSERT INTO st_suivi_lancements
          (code_lancement, site, code_article, designation, quantite, added_by, added_site, notes)
        OUTPUT INSERTED.id
        VALUES (@code_lancement, @site, @code_article, @designation, @quantite, @added_by, @added_site, @notes)
      `);

    const lancId = ins.recordset[0].id;

    for (const p of phases) {
      await t.request()
        .input("lancement_id",  sql.Int,          lancId)
        .input("phase",         sql.NVarChar(10), p.Phase || null)
        .input("poste",         sql.NVarChar(50), p.Poste || null)
        .input("designation_st",sql.NVarChar(500),p.Designation_ST || null)
        .input("date_debut",    sql.DateTime,     p.DateDebutPlanifiee ? new Date(p.DateDebutPlanifiee) : null)
        .input("date_fin",      sql.DateTime,     p.DateFinPlanifiee   ? new Date(p.DateFinPlanifiee)   : null)
        .input("date_accusee",  sql.DateTime,     p.DateAccusee        ? new Date(p.DateAccusee)        : null)
        .input("date_souhaitee",sql.DateTime,     p.DateSouhaitee      ? new Date(p.DateSouhaitee)      : null)
        .input("reception",     sql.DateTime,     p.DateReceptionPhysique ? new Date(p.DateReceptionPhysique) : null)
        .input("fournisseur",   sql.NVarChar(200),p.NomFournisseur || null)
        .input("no_achat",      sql.NVarChar(50), p.NumeroAchat || null)
        .input("qte_rar",       sql.Decimal(10,2),p.ResteRecevoir ?? null)
        .input("qte_env",       sql.Decimal(10,2),p.QteEnvoyee ?? null)
        .input("qte_rec",       sql.Decimal(10,2),p.QteRecue ?? null)
        .query(`
          INSERT INTO st_suivi_phases
            (lancement_id, phase, poste, designation_st,
             date_debut_planif, date_fin_planif, date_accusee, date_souhaitee,
             date_reception_reelle, nom_fournisseur, numero_achat,
             qte_rar, qte_envoyee, qte_recue)
          VALUES
            (@lancement_id, @phase, @poste, @designation_st,
             @date_debut, @date_fin, @date_accusee, @date_souhaitee,
             @reception, @fournisseur, @no_achat,
             @qte_rar, @qte_env, @qte_rec)
        `);
    }

    await t.commit();
    return phases.length;
  } catch (err) {
    await t.rollback();
    throw err;
  }
}

async function main() {
  await initPools();
  const kepbi  = getPool("kepbi");
  const soucy  = getPool("soucy");

  // Vider les tables
  console.log("\n🗑  Vidage des tables...");
  await kepbi.request().query("DELETE FROM st_suivi_lancements");
  console.log("✅ Tables vidées\n");

  let ok = 0, notFound = 0, errors = 0;

  for (const code of UNIQUE_CODES) {
    try {
      const data = await searchSilog(soucy, code);
      if (!data) {
        console.log(`⚠  ${code} — introuvable dans SILOG`);
        notFound++;
        continue;
      }
      const nbPhases = await insertLancement(kepbi, data);
      console.log(`✅ ${code} — ${nbPhases} phase(s) ST`);
      ok++;
    } catch (err) {
      console.error(`❌ ${code} — ${err.message}`);
      errors++;
    }
  }

  console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`✅ Importés : ${ok}`);
  console.log(`⚠  Introuvables : ${notFound}`);
  console.log(`❌ Erreurs : ${errors}`);
  console.log(`━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`);
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
