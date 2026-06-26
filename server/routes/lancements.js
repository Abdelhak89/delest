const express = require("express");
const router = express.Router();
const { sql, getPool } = require("../db");

// Requête SILOG partagée entre sync-all et /:id/sync
const SYNC_QUERY = `
  SELECT
    G.Phase,
    G.CodeRubrique                                            AS Poste,
    S.NumeroAchat,
    S.NoLigneAchat,
    F.NomFournisseur,
    S.Designation1                                           AS Designation_ST,
    S.DatePromisePlusTard                                    AS DateAccusee,
    S.DateSouhaiteeplusTard                                  AS DateSouhaitee,
    TRY_CAST(S.ResteRecevoir    AS DECIMAL(10,2))            AS ResteRecevoir,
    TRY_CAST(S.QteTotaleExpediee AS DECIMAL(10,2))           AS QteEnvoyee,
    TRY_CAST(S.QteTotaleRecue   AS DECIMAL(10,2))            AS QteRecue,
    B.DateReceptionPhysique,
    BES.DateExpeditionST,
    DIS.Dispo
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
  OUTER APPLY (
    SELECT MAX(BE.DateExpedition) AS DateExpeditionST
    FROM BESTC BC WITH (NOLOCK)
    JOIN BESTE BE WITH (NOLOCK) ON BE.NoBonExpedito = BC.NoBonExpedito
    WHERE BC.CodeLancement = @code
      AND (S.NumeroAchat IS NULL OR CHARINDEX(S.NumeroAchat, BC.NoAccuseRecepto) > 0)
  ) BES
  OUTER APPLY (
    SELECT CASE WHEN COUNT(*) = 0 THEN 1 ELSE 0 END AS Dispo
    FROM LCTC G2 WITH (NOLOCK)
    WHERE G2.CodeLancement = @code
      AND G2.TypeRubrique = 'O'
      AND G2.CodeRubrique NOT LIKE 'ST%'
      AND G2.Phase < G.Phase
      AND NOT EXISTS (
        SELECT 1 FROM ETEMPS E WITH (NOLOCK)
        WHERE E.CodeLanctimprod = @code
          AND E.CodePoste       = G2.CodeRubrique
          AND E.Phase           = G2.Phase
          AND E.ExecutTerminee  = 'O'
      )
  ) DIS
  WHERE G.CodeLancement = @code
    AND G.TypeRubrique = 'O'
    AND G.CodeRubrique LIKE 'ST%'
`;

// Requête LDFC : détecte type ST et récupère les temps gamme
const LDFC_TYPE_QUERY = `
  SELECT
    CASE WHEN EXISTS (
      SELECT 1 FROM LDFC D2 WITH (NOLOCK)
      WHERE D2.CodeListeFabStd = @art AND D2.TypeRubrique = 'O' AND D2.CodeRubrique LIKE 'ST%'
    ) THEN 'systematique' ELSE 'delestage' END AS TypeST,
    CAST(ISNULL(SUM(CASE WHEN D.CodeRubrique NOT LIKE 'ST%' THEN D.QteOuTempsNecess ELSE 0 END), 0) AS DECIMAL(10,4)) AS TpsInterne,
    CAST(ISNULL(SUM(CASE WHEN D.CodeRubrique NOT LIKE 'ST%' THEN D.TempsReglage     ELSE 0 END), 0) AS DECIMAL(10,4)) AS TpsRegInterne
  FROM LDFC D WITH (NOLOCK)
  WHERE D.CodeListeFabStd = @art AND D.TypeRubrique = 'O'
`;

// GET /api/lancements/search/:site/:code — cherche un lancement + phases ST dans SILOG
// GET /api/lancements/search-article/:site/:art — lancements SILOG par article
router.get("/search-article/:site/:art", async (req, res) => {
  const site = req.params.site.toLowerCase();
  const art  = req.params.art.toUpperCase();

  let sitePool;
  try { sitePool = getPool(site); }
  catch { return res.status(400).json({ error: `Site inconnu: ${req.params.site}` }); }

  try {
    const result = await sitePool.request()
      .input("art", sql.NVarChar, art)
      .query(`
        SELECT
          L.CodeLancement,
          L.CodeArticle,
          A.Designation1                         AS DesignationArticle,
          ISNULL(L.QuantiteLancee, 0)            AS Quantite,
          L.LancementSolde,
          (SELECT COUNT(*)
           FROM LCTC G WITH (NOLOCK)
           WHERE G.CodeLancement = L.CodeLancement
             AND G.TypeRubrique = 'O'
             AND G.CodeRubrique LIKE 'ST%') AS NbPhasesST
        FROM LCTE L WITH (NOLOCK)
        LEFT JOIN ARTICLE A WITH (NOLOCK) ON A.CodeArticle = L.CodeArticle
        WHERE L.CodeArticle = @art
          AND ISNULL(L.LancementSolde, 'N') = 'N'
        ORDER BY L.CodeLancement DESC
      `);
    res.json(result.recordset);
  } catch (err) {
    console.error("search-article error:", err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/lancements/search/:site/:code — cherche un lancement + phases ST dans SILOG
router.get("/search/:site/:code", async (req, res) => {
  const site = req.params.site.toLowerCase();
  const code = req.params.code.toUpperCase();

  let sitePool;
  try {
    sitePool = getPool(site);
  } catch {
    return res.status(400).json({ error: `Site inconnu: ${req.params.site}` });
  }

  try {
    const lcteRes = await sitePool.request()
      .input("code", sql.NVarChar, code)
      .query(`
        SELECT TOP 1
          L.CodeLancement,
          L.CodeArticle,
          A.Designation1                                         AS DesignationArticle,
          ISNULL(L.QuantiteLancee, 0)                           AS Quantite,
          L.LancementSolde,
          L.Remarque1                                           AS Notes,
          (SELECT TOP 1 S.CodeFournisseur
           FROM ACHSTC S WITH (NOLOCK)
           WHERE S.CodeLancement = L.CodeLancement)             AS CodeFournisseur,
          (SELECT TOP 1 F.NomFournisseur
           FROM ACHSTC S WITH (NOLOCK)
           LEFT JOIN FOU F WITH (NOLOCK) ON F.CodeFournisseur = S.CodeFournisseur
           WHERE S.CodeLancement = L.CodeLancement)             AS NomFournisseur,
          (SELECT TOP 1 S.NumeroAchat
           FROM ACHSTC S WITH (NOLOCK)
           WHERE S.CodeLancement = L.CodeLancement)             AS NumeroAchat
        FROM LCTE L WITH (NOLOCK)
        LEFT JOIN ARTICLE A WITH (NOLOCK) ON A.CodeArticle = L.CodeArticle
        WHERE L.CodeLancement = @code
      `);

    if (!lcteRes.recordset.length) {
      return res.status(404).json({ error: "Lancement introuvable" });
    }

    // Postes internes depuis la gamme standard (LDFC.CodeListeFabStd = CodeArticle)
    const postesRes = await sitePool.request()
      .input("code", sql.NVarChar, code)
      .query(`
        SELECT
          D.Phase,
          D.CodeRubrique                                        AS Poste,
          CAST(D.QteOuTempsNecess AS DECIMAL(10,4))            AS QteOuTempsNecess,
          CAST(D.TempsReglage     AS DECIMAL(10,4))            AS TempsReglage
        FROM LCTE E WITH (NOLOCK)
        JOIN LDFC D WITH (NOLOCK)
          ON D.CodeListeFabStd = E.CodeArticle AND D.TypeRubrique = 'O'
        WHERE E.CodeLancement = @code
          AND D.CodeRubrique NOT LIKE 'ST%'
        ORDER BY D.Phase
      `);

    // Phases ST — tente d'inclure DateFinPlanifiee (colonne optionnelle selon version SILOG)
    let phasesRes;
    try {
      phasesRes = await sitePool.request()
        .input("code", sql.NVarChar, code)
        .query(`
          SELECT
            G.Phase,
            G.CodeRubrique                                              AS Poste,
            G.DateDebutPlanifiee,
            G.DateFinPlanifiee,
            S.CodeFournisseur,
            F.NomFournisseur,
            S.NumeroAchat,
            S.Designation1                                              AS Designation_ST,
            S.DatePromisePlusTard                                       AS DateAccusee,
            S.DateSouhaiteeplusTard                                     AS DateSouhaitee,
            TRY_CAST(S.ResteRecevoir AS DECIMAL(10,2))                  AS ResteRecevoir,
            TRY_CAST(S.QteTotaleExpediee AS DECIMAL(10,2))              AS QteEnvoyee,
            TRY_CAST(S.QteTotaleRecue AS DECIMAL(10,2))                 AS QteRecue,
            B.DateReceptionPhysique,
            BES.DateExpeditionST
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
          OUTER APPLY (
            SELECT MAX(BE.DateExpedition) AS DateExpeditionST
            FROM BESTC BC WITH (NOLOCK)
            JOIN BESTE BE WITH (NOLOCK) ON BE.NoBonExpedito = BC.NoBonExpedito
            WHERE BC.CodeLancement = @code
              AND (S.NumeroAchat IS NULL OR CHARINDEX(S.NumeroAchat, BC.NoAccuseRecepto) > 0)
          ) BES
          WHERE G.CodeLancement = @code
            AND G.TypeRubrique = 'O'
            AND G.CodeRubrique LIKE 'ST%'
          ORDER BY G.DateDebutPlanifiee, G.Phase
        `);
    } catch {
      phasesRes = await sitePool.request()
        .input("code", sql.NVarChar, code)
        .query(`
          SELECT
            G.Phase,
            G.CodeRubrique                                              AS Poste,
            G.DateDebutPlanifiee,
            NULL                                                        AS DateFinPlanifiee,
            S.CodeFournisseur,
            F.NomFournisseur,
            S.NumeroAchat,
            S.Designation1                                              AS Designation_ST,
            S.DatePromisePlusTard                                       AS DateAccusee,
            S.DateSouhaiteeplusTard                                     AS DateSouhaitee,
            TRY_CAST(S.ResteRecevoir AS DECIMAL(10,2))                  AS ResteRecevoir,
            TRY_CAST(S.QteTotaleExpediee AS DECIMAL(10,2))              AS QteEnvoyee,
            TRY_CAST(S.QteTotaleRecue   AS DECIMAL(10,2))               AS QteRecue,
            NULL                                                        AS DateReceptionPhysique,
            NULL                                                        AS DateExpeditionST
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

    res.json({ lancement: lcteRes.recordset[0], phases: phasesRes.recordset, postes: postesRes.recordset });
  } catch (err) {
    console.error("Search error:", err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/lancements — liste tous les lancements suivis avec leurs phases
router.get("/", async (req, res) => {
  try {
    const pool = getPool("kepbi");
    // Vérifie si la colonne type_st existe (ajout manuel requis en SSMS)
    const hasTypeST = await pool.request().query(
      "SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('st_suivi_lancements') AND name = 'type_st'"
    );
    const typestExpr = hasTypeST.recordset.length
      ? "ISNULL(L.type_st, 'delestage')"
      : "'delestage'";

    const result = await pool.request().query(`
      SELECT
        L.id, L.code_lancement, L.site, L.code_article, L.designation,
        L.quantite, L.added_by, L.added_site, L.added_date, L.notes,
        ${typestExpr} AS type_st,
        P.id          AS phase_id,
        P.phase,
        P.poste,
        P.ilot,
        P.designation_st,
        P.date_debut_planif,
        P.date_fin_planif,
        P.date_accusee,
        P.date_souhaitee,
        P.date_envoi_reelle,
        P.date_reception_reelle,
        P.statut,
        P.commentaire,
        P.nom_fournisseur,
        P.numero_achat,
        P.qte_rar,
        P.tps_prevu,
        P.tps_poste,
        P.tps_reglage,
        P.qte_envoyee,
        P.qte_recue,
        P.dispo
      FROM st_suivi_lancements L WITH (NOLOCK)
      LEFT JOIN st_suivi_phases P WITH (NOLOCK) ON P.lancement_id = L.id
      ORDER BY L.added_date DESC, L.id, P.phase
    `);

    const map = new Map();
    for (const row of result.recordset) {
      if (!map.has(row.id)) {
        map.set(row.id, {
          id: row.id,
          code_lancement: row.code_lancement,
          site: row.site,
          code_article: row.code_article,
          designation: row.designation,
          quantite: row.quantite,
          added_by: row.added_by,
          added_site: row.added_site,
          added_date: row.added_date,
          notes: row.notes,
          type_st: row.type_st || "delestage",
          phases: [],
        });
      }
      if (row.phase_id) {
        map.get(row.id).phases.push({
          id: row.phase_id,
          phase: row.phase,
          poste: row.poste,
          ilot: row.ilot,
          designation_st: row.designation_st,
          date_debut_planif: row.date_debut_planif,
          date_accusee: row.date_accusee,
          date_souhaitee: row.date_souhaitee,
          date_fin_planif: row.date_fin_planif,
          date_envoi_reelle: row.date_envoi_reelle,
          date_reception_reelle: row.date_reception_reelle,
          statut: row.statut,
          commentaire: row.commentaire,
          nom_fournisseur: row.nom_fournisseur,
          numero_achat: row.numero_achat,
          qte_rar: row.qte_rar,
          tps_prevu: row.tps_prevu,
          tps_poste: row.tps_poste,
          tps_reglage: row.tps_reglage,
          qte_envoyee: row.qte_envoyee,
          qte_recue: row.qte_recue,
          dispo: row.dispo,
        });
      }
    }

    res.json([...map.values()]);
  } catch (err) {
    // Tables pas encore créées → retourner vide plutôt que 500
    if (err.message?.includes("Invalid object name")) return res.json([]);
    console.error("GET /lancements error:", err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/lancements — ajouter un lancement au suivi
router.post("/", async (req, res) => {
  const { code_lancement, site, code_article, designation, quantite, added_by, added_site, notes, phases, type_st } = req.body;
  if (!code_lancement || !site) {
    return res.status(400).json({ error: "code_lancement et site requis" });
  }

  const pool = getPool("kepbi");

  // Vérifie si type_st existe
  const colCheck = await pool.request().query(
    "SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('st_suivi_lancements') AND name = 'type_st'"
  );
  const hasTypeST = colCheck.recordset.length > 0;

  const t = new sql.Transaction(pool);
  await t.begin();

  try {
    const req1 = t.request()
      .input("code_lancement", sql.NVarChar(50), code_lancement)
      .input("site", sql.NVarChar(20), site)
      .input("code_article", sql.NVarChar(50), code_article || null)
      .input("designation", sql.NVarChar(500), designation || null)
      .input("quantite", sql.Decimal(10, 2), quantite || null)
      .input("added_by", sql.NVarChar(100), added_by || null)
      .input("added_site", sql.NVarChar(20), added_site || null)
      .input("notes", sql.NVarChar(1000), notes || null);

    let insertSQL, colList, valList;
    if (hasTypeST) {
      req1.input("type_st", sql.NVarChar(20), type_st || "delestage");
      colList = "(code_lancement, site, code_article, designation, quantite, added_by, added_site, notes, type_st)";
      valList = "(@code_lancement, @site, @code_article, @designation, @quantite, @added_by, @added_site, @notes, @type_st)";
    } else {
      colList = "(code_lancement, site, code_article, designation, quantite, added_by, added_site, notes)";
      valList = "(@code_lancement, @site, @code_article, @designation, @quantite, @added_by, @added_site, @notes)";
    }
    const insertL = await req1.query(
      `INSERT INTO st_suivi_lancements ${colList} OUTPUT INSERTED.id VALUES ${valList}`
    );

    const lancementId = insertL.recordset[0].id;

    for (const ph of (phases || [])) {
      await t.request()
        .input("lancement_id", sql.Int, lancementId)
        .input("phase", sql.NVarChar(10), ph.phase || null)
        .input("poste", sql.NVarChar(50), ph.poste || null)
        .input("ilot", sql.NVarChar(50), ph.ilot || null)
        .input("designation_st", sql.NVarChar(500), ph.designation_st || null)
        .input("date_debut_planif", sql.DateTime, ph.DateDebutPlanifiee ? new Date(ph.DateDebutPlanifiee) : null)
        .input("date_fin_planif", sql.DateTime, ph.DateFinPlanifiee ? new Date(ph.DateFinPlanifiee) : null)
        .input("date_accusee", sql.DateTime, ph.DateAccusee ? new Date(ph.DateAccusee) : null)
        .input("date_souhaitee", sql.DateTime, ph.DateSouhaitee ? new Date(ph.DateSouhaitee) : null)
        .input("date_reception_reelle", sql.DateTime, ph.DateReceptionReelle ? new Date(ph.DateReceptionReelle) : null)
        .input("nom_fournisseur", sql.NVarChar(200), ph.NomFournisseur || null)
        .input("numero_achat", sql.NVarChar(50), ph.NumeroAchat || null)
        .input("qte_rar",      sql.Decimal(10, 2), ph.ResteRecevoir ?? null)
        .input("tps_prevu",    sql.Decimal(10, 2), ph.TpsProd ?? null)
        .input("tps_reglage",  sql.Decimal(10, 2), ph.TpsReglage ?? null)
        .input("qte_envoyee",  sql.Decimal(10, 2), ph.QteEnvoyee ?? null)
        .input("qte_recue",    sql.Decimal(10, 2), ph.QteRecue ?? null)
        .query(`
          INSERT INTO st_suivi_phases
            (lancement_id, phase, poste, ilot, designation_st,
             date_debut_planif, date_fin_planif, date_accusee, date_souhaitee,
             date_reception_reelle, nom_fournisseur, numero_achat,
             qte_rar, tps_prevu, tps_reglage, qte_envoyee, qte_recue)
          VALUES
            (@lancement_id, @phase, @poste, @ilot, @designation_st,
             @date_debut_planif, @date_fin_planif, @date_accusee, @date_souhaitee,
             @date_reception_reelle, @nom_fournisseur, @numero_achat,
             @qte_rar, @tps_prevu, @tps_reglage, @qte_envoyee, @qte_recue)
        `);
    }

    await t.commit();
    res.status(201).json({ id: lancementId });
  } catch (err) {
    await t.rollback();
    if (err.message?.includes("Invalid object name")) {
      return res.status(503).json({ error: "Tables STT non créées — exécuter init-db.sql sur kep_security_db avec un compte DBA." });
    }
    console.error("POST /lancements error:", err);
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/lancements/phases/:id — mise à jour des dates réelles et statut
router.patch("/phases/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  const { date_envoi_reelle, date_reception_reelle, statut, commentaire } = req.body;

  try {
    const pool = getPool("kepbi");
    await pool.request()
      .input("id", sql.Int, id)
      .input("envoi", sql.DateTime, date_envoi_reelle ? new Date(date_envoi_reelle) : null)
      .input("reception", sql.DateTime, date_reception_reelle ? new Date(date_reception_reelle) : null)
      .input("statut", sql.NVarChar(20), statut || null)
      .input("commentaire", sql.NVarChar(500), commentaire !== undefined ? commentaire : null)
      .query(`
        UPDATE st_suivi_phases SET
          date_envoi_reelle     = COALESCE(@envoi,     date_envoi_reelle),
          date_reception_reelle = COALESCE(@reception, date_reception_reelle),
          statut = CASE
            WHEN @statut IS NOT NULL THEN @statut
            WHEN COALESCE(@reception, date_reception_reelle) IS NOT NULL THEN N'reçu'
            WHEN COALESCE(@envoi,     date_envoi_reelle)     IS NOT NULL THEN N'envoyé'
            ELSE statut
          END,
          commentaire = CASE WHEN @commentaire IS NOT NULL THEN @commentaire ELSE commentaire END
        WHERE id = @id
      `);
    const updated = await pool.request()
      .input("id", sql.Int, id)
      .query("SELECT statut, date_envoi_reelle, date_reception_reelle FROM st_suivi_phases WHERE id = @id");
    res.json({ ok: true, ...updated.recordset[0] });
  } catch (err) {
    console.error("PATCH phases error:", err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/lancements/sync-all — re-sync tous les lancements depuis SILOG
router.post("/sync-all", async (req, res) => {
  const kepbi = getPool("kepbi");

  const allRes = await kepbi.request()
    .query("SELECT id, code_lancement, site, code_article, quantite FROM st_suivi_lancements");


  let synced = 0, errors = 0;

  for (const l of allRes.recordset) {
    try {
      let sitePool;
      try { sitePool = getPool(l.site.toLowerCase()); }
      catch { errors++; continue; }

      const silogRes = await sitePool.request()
        .input("code", sql.NVarChar, l.code_lancement)
        .query(SYNC_QUERY);

      // Détection type ST + temps gamme depuis LDFC
      const ldfcRes = await sitePool.request()
        .input("art", sql.NVarChar, l.code_article || "")
        .query(LDFC_TYPE_QUERY);
      const ldfcRow = ldfcRes.recordset[0];
      const typeST  = ldfcRow?.TypeST || "delestage";
      const quantite = l.quantite || 1;

      // Mise à jour type_st sur le lancement
      try {
        await kepbi.request()
          .input("id",     sql.Int,          l.id)
          .input("typeST", sql.NVarChar(20), typeST)
          .query("UPDATE st_suivi_lancements SET type_st = @typeST WHERE id = @id");
      } catch { /* colonne absente, ignorée */ }

      const phRes = await kepbi.request()
        .input("id", sql.Int, l.id)
        .query("SELECT id, phase, poste FROM st_suivi_phases WHERE lancement_id = @id");

      for (const dbPhase of phRes.recordset) {
        const s = silogRes.recordset.find(p => p.Phase === dbPhase.phase);
        if (!s) continue;

        // Temps par phase selon type
        let tpsPrevu = null, tpsReglage = null;
        if (typeST === "delestage") {
          tpsPrevu   = parseFloat(((ldfcRow?.TpsInterne   || 0) * quantite).toFixed(2));
          tpsReglage = parseFloat((ldfcRow?.TpsRegInterne || 0).toFixed(2));
        } else {
          // Systématique : temps du poste ST dans LDFC
          const ldfcST = await sitePool.request()
            .input("art",   sql.NVarChar, l.code_article || "")
            .input("poste", sql.NVarChar, dbPhase.poste  || "")
            .query(`
              SELECT
                CAST(ISNULL(SUM(D.QteOuTempsNecess), 0) AS DECIMAL(10,4)) AS Tps,
                CAST(ISNULL(SUM(D.TempsReglage),     0) AS DECIMAL(10,4)) AS TpsReg
              FROM LDFC D WITH (NOLOCK)
              WHERE D.CodeListeFabStd = @art AND D.TypeRubrique = 'O' AND D.CodeRubrique = @poste
            `);
          const pr = ldfcST.recordset[0];
          tpsPrevu   = parseFloat(((pr?.Tps   || 0) * quantite).toFixed(2));
          tpsReglage = parseFloat((pr?.TpsReg || 0).toFixed(2));
        }

        await kepbi.request()
          .input("id",          sql.Int,          dbPhase.id)
          .input("noAchat",     sql.NVarChar(50), s.NumeroAchat || null)
          .input("fournisseur", sql.NVarChar(200), s.NomFournisseur || null)
          .input("desig",       sql.NVarChar(500), s.Designation_ST || null)
          .input("dateAcc",     sql.DateTime,     s.DateAccusee ? new Date(s.DateAccusee) : null)
          .input("dateSouh",    sql.DateTime,     s.DateSouhaitee ? new Date(s.DateSouhaitee) : null)
          .input("reception",   sql.DateTime,     s.DateReceptionPhysique ? new Date(s.DateReceptionPhysique) : null)
          .input("envoi",       sql.DateTime,     s.DateExpeditionST ? new Date(s.DateExpeditionST) : null)
          .input("dispo",       sql.Bit,          s.Dispo ?? 0)
          .input("qteRar",      sql.Decimal(10,2), s.ResteRecevoir ?? null)
          .input("qteEnv",      sql.Decimal(10,2), s.QteEnvoyee ?? null)
          .input("qteRec",      sql.Decimal(10,2), s.QteRecue ?? null)
          .input("tpsPrevu",    sql.Decimal(10,2), tpsPrevu)
          .input("tpsReglage",  sql.Decimal(10,2), tpsReglage)
          .query(`
            UPDATE st_suivi_phases SET
              numero_achat          = COALESCE(@noAchat,     numero_achat),
              nom_fournisseur       = COALESCE(@fournisseur, nom_fournisseur),
              designation_st        = COALESCE(@desig,       designation_st),
              date_accusee          = COALESCE(@dateAcc,     date_accusee),
              date_souhaitee        = COALESCE(@dateSouh,    date_souhaitee),
              qte_rar               = COALESCE(@qteRar,      qte_rar),
              qte_envoyee           = @qteEnv,
              qte_recue             = @qteRec,
              date_reception_reelle = COALESCE(@reception,   date_reception_reelle),
              date_envoi_reelle     = COALESCE(@envoi,       date_envoi_reelle),
              dispo                 = @dispo,
              tps_prevu             = COALESCE(@tpsPrevu,    tps_prevu),
              tps_reglage           = COALESCE(@tpsReglage,  tps_reglage),
              statut = CASE
                WHEN COALESCE(@reception, date_reception_reelle) IS NOT NULL THEN N'reçu'
                WHEN COALESCE(@envoi, date_envoi_reelle) IS NOT NULL THEN N'envoyé'
                ELSE statut
              END
            WHERE id = @id
          `);
      }
      synced++;
    } catch {
      errors++;
    }
  }

  res.json({ total: allRes.recordset.length, synced, errors });
});

// POST /api/lancements/:id/sync — re-sync depuis SILOG
router.post("/:id/sync", async (req, res) => {
  const lancId = parseInt(req.params.id);
  const kepbi = getPool("kepbi");

  const lRes = await kepbi.request()
    .input("id", sql.Int, lancId)
    .query("SELECT code_lancement, site, code_article, quantite FROM st_suivi_lancements WHERE id = @id");
  if (!lRes.recordset.length) return res.status(404).json({ error: "Lancement introuvable" });

  const { code_lancement, site, code_article, quantite: qty } = lRes.recordset[0];
  let sitePool;
  try { sitePool = getPool(site.toLowerCase()); }
  catch { return res.status(400).json({ error: `Site inconnu: ${site}` }); }

  let silogPhases;
  try {
    const r = await sitePool.request()
      .input("code", sql.NVarChar, code_lancement)
      .query(SYNC_QUERY);
    silogPhases = r.recordset;
  } catch (err) {
    return res.status(500).json({ error: "Erreur SILOG: " + err.message });
  }

  // Détection type ST + temps gamme
  const ldfcRes = await sitePool.request()
    .input("art", sql.NVarChar, code_article || "")
    .query(LDFC_TYPE_QUERY);
  const ldfcRow = ldfcRes.recordset[0];
  const typeST  = ldfcRow?.TypeST || "delestage";
  const quantite = qty || 1;

  try {
    await kepbi.request()
      .input("id",     sql.Int,          lancId)
      .input("typeST", sql.NVarChar(20), typeST)
      .query("UPDATE st_suivi_lancements SET type_st = @typeST WHERE id = @id");
  } catch { /* colonne absente */ }

  const phRes = await kepbi.request()
    .input("id", sql.Int, lancId)
    .query("SELECT id, phase, poste FROM st_suivi_phases WHERE lancement_id = @id");

  let synced = 0;
  for (const dbPhase of phRes.recordset) {
    const s = silogPhases.find(p => p.Phase === dbPhase.phase);
    if (!s) continue;

    let tpsPrevu = null, tpsReglage = null;
    if (typeST === "delestage") {
      tpsPrevu   = parseFloat(((ldfcRow?.TpsInterne   || 0) * quantite).toFixed(2));
      tpsReglage = parseFloat((ldfcRow?.TpsRegInterne || 0).toFixed(2));
    } else {
      const ldfcST = await sitePool.request()
        .input("art",   sql.NVarChar, code_article || "")
        .input("poste", sql.NVarChar, dbPhase.poste || "")
        .query(`
          SELECT
            CAST(ISNULL(SUM(D.QteOuTempsNecess), 0) AS DECIMAL(10,4)) AS Tps,
            CAST(ISNULL(SUM(D.TempsReglage),     0) AS DECIMAL(10,4)) AS TpsReg
          FROM LDFC D WITH (NOLOCK)
          WHERE D.CodeListeFabStd = @art AND D.TypeRubrique = 'O' AND D.CodeRubrique = @poste
        `);
      const pr = ldfcST.recordset[0];
      tpsPrevu   = parseFloat(((pr?.Tps   || 0) * quantite).toFixed(2));
      tpsReglage = parseFloat((pr?.TpsReg || 0).toFixed(2));
    }

    await kepbi.request()
      .input("id",          sql.Int,           dbPhase.id)
      .input("noAchat",     sql.NVarChar(50),  s.NumeroAchat || null)
      .input("fournisseur", sql.NVarChar(200), s.NomFournisseur || null)
      .input("desig",       sql.NVarChar(500), s.Designation_ST || null)
      .input("dateAcc",     sql.DateTime,      s.DateAccusee ? new Date(s.DateAccusee) : null)
      .input("dateSouh",    sql.DateTime,      s.DateSouhaitee ? new Date(s.DateSouhaitee) : null)
      .input("reception",   sql.DateTime,      s.DateReceptionPhysique ? new Date(s.DateReceptionPhysique) : null)
      .input("envoi",       sql.DateTime,      s.DateExpeditionST ? new Date(s.DateExpeditionST) : null)
      .input("dispo",       sql.Bit,           s.Dispo ?? 0)
      .input("qteRar",      sql.Decimal(10,2), s.ResteRecevoir ?? null)
      .input("qteEnv",      sql.Decimal(10,2), s.QteEnvoyee ?? null)
      .input("qteRec",      sql.Decimal(10,2), s.QteRecue ?? null)
      .input("tpsPrevu",    sql.Decimal(10,2), tpsPrevu)
      .input("tpsReglage",  sql.Decimal(10,2), tpsReglage)
      .query(`
        UPDATE st_suivi_phases SET
          numero_achat          = COALESCE(@noAchat,     numero_achat),
          nom_fournisseur       = COALESCE(@fournisseur, nom_fournisseur),
          designation_st        = COALESCE(@desig,       designation_st),
          date_accusee          = COALESCE(@dateAcc,     date_accusee),
          date_souhaitee        = COALESCE(@dateSouh,    date_souhaitee),
          qte_rar               = COALESCE(@qteRar,      qte_rar),
          qte_envoyee           = @qteEnv,
          qte_recue             = @qteRec,
          date_reception_reelle = COALESCE(@reception,   date_reception_reelle),
          date_envoi_reelle     = COALESCE(@envoi,       date_envoi_reelle),
          dispo                 = @dispo,
          tps_prevu             = COALESCE(@tpsPrevu,    tps_prevu),
          tps_reglage           = COALESCE(@tpsReglage,  tps_reglage),
          statut = CASE
            WHEN COALESCE(@reception, date_reception_reelle) IS NOT NULL THEN N'reçu'
            WHEN COALESCE(@envoi, date_envoi_reelle) IS NOT NULL THEN N'envoyé'
            ELSE statut
          END
        WHERE id = @id
      `);
    synced++;
  }

  const result = await kepbi.request()
    .input("id", sql.Int, lancId)
    .query(`
      SELECT id, phase, poste, designation_st, date_debut_planif, date_fin_planif,
             date_accusee, date_souhaitee, date_envoi_reelle, date_reception_reelle,
             statut, commentaire, nom_fournisseur, numero_achat,
             qte_rar, tps_prevu, tps_poste, tps_reglage, qte_envoyee, qte_recue, dispo
      FROM st_suivi_phases WHERE lancement_id = @id ORDER BY phase
    `);

  res.json({ synced, phases: result.recordset });
});

// DELETE /api/lancements/:id — supprimer un lancement du suivi
router.delete("/:id", async (req, res) => {
  const id = parseInt(req.params.id);
  try {
    const pool = getPool("kepbi");
    await pool.request()
      .input("id", sql.Int, id)
      .query("DELETE FROM st_suivi_lancements WHERE id = @id");
    res.json({ ok: true });
  } catch (err) {
    console.error("DELETE lancement error:", err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
