const sql = require("mssql");
require("dotenv").config();

const CONFIG_SQLC2 = {
  server: process.env.SQLC2_SERVER || "sqlc2",
  user: process.env.SQLC2_USER || "aesshih",
  password: process.env.SQLC2_PASSWORD || "Aesshih2601!",
  requestTimeout: 60000,
  connectionTimeout: 15000,
  options: { encrypt: false, trustServerCertificate: true, enableArithAbort: true },
  pool: { max: 10, min: 0, idleTimeoutMillis: 30000 },
};

const CONFIG_KEPBI = {
  server: process.env.KEPBI_SERVER || "172.16.249.13",
  port: parseInt(process.env.KEPBI_PORT || "1433"),
  user: process.env.KEPBI_USER || "app_secu",
  password: process.env.KEPBI_PASSWORD || "KepSecu2026!",
  database: process.env.KEPBI_DATABASE || "kep_st_db",
  requestTimeout: 60000,
  connectionTimeout: 15000,
  options: { encrypt: false, trustServerCertificate: true, enableArithAbort: true },
  pool: { max: 5, min: 0, idleTimeoutMillis: 30000 },
};

const SITE_DB = { soucy: "KTISSOUCY", laxou: "KTISLAXOU", morocco: "KMTM" };

const pools = {};

async function initPools() {
  const targetDb = process.env.KEPBI_DATABASE || "kep_st_db";

  const connectKepbi = async () => {
    pools.kepbi = await new sql.ConnectionPool({ ...CONFIG_KEPBI, database: targetDb }).connect();
    console.log(`✅ Pool KEPBI connecté → ${targetDb}`);
  };

  try {
    await connectKepbi();
  } catch (_) {
    // La base n'existe probablement pas encore — on tente de la créer via master
    console.log(`⚠️  ${targetDb} inaccessible — tentative bootstrap via master...`);
    try {
      // 1. Créer la base depuis master
      const master = await new sql.ConnectionPool({ ...CONFIG_KEPBI, database: "master" }).connect();
      await master.request().query(
        `IF NOT EXISTS (SELECT 1 FROM sys.databases WHERE name = N'${targetDb}')
         CREATE DATABASE [${targetDb}]`
      );
      await master.close();
      console.log(`✅ Base [${targetDb}] créée`);

      // 2. Ouvrir une connexion sur la nouvelle base pour créer le user + droits
      const setup = await new sql.ConnectionPool({ ...CONFIG_KEPBI, database: targetDb }).connect();
      const user = CONFIG_KEPBI.user;
      await setup.request().query(
        `IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = N'${user}')
         CREATE USER [${user}] FOR LOGIN [${user}]`
      );
      await setup.request().query(
        `GRANT SELECT, INSERT, UPDATE, DELETE ON SCHEMA::dbo TO [${user}]`
      );
      await setup.close();
      console.log(`✅ User [${user}] configuré dans [${targetDb}]`);

      // 3. Ouvrir le pool définitif
      await connectKepbi();
    } catch (err2) {
      console.error(`❌ Bootstrap KEPBI échoué: ${err2.message}`);
      console.error(`   → Exécuter manuellement server/init-db.sql sur ${process.env.KEPBI_SERVER} avec un compte sysadmin`);
    }
  }

  for (const [site, db] of Object.entries(SITE_DB)) {
    try {
      pools[site] = await new sql.ConnectionPool({ ...CONFIG_SQLC2, database: db }).connect();
      console.log(`✅ Pool [${site}] connecté → ${db}`);
    } catch (err) {
      console.error(`❌ Pool [${site}] échec (${db}):`, err.message);
    }
  }
}

async function initDb() {
  const pool = pools.kepbi;
  if (!pool) { console.warn("⚠️  initDb ignoré — pool KEPBI indisponible"); return; }

  const tables = [
    {
      name: "st_suivi_lancements",
      sql: `CREATE TABLE st_suivi_lancements (
        id              INT IDENTITY(1,1) PRIMARY KEY,
        code_lancement  NVARCHAR(50)  NOT NULL,
        site            NVARCHAR(20)  NOT NULL,
        code_article    NVARCHAR(50),
        designation     NVARCHAR(500),
        quantite        DECIMAL(10,2),
        added_by        NVARCHAR(100),
        added_site      NVARCHAR(20),
        added_date      DATETIME DEFAULT GETDATE(),
        notes           NVARCHAR(1000)
      )`,
    },
    {
      name: "st_suivi_phases",
      sql: `CREATE TABLE st_suivi_phases (
        id                    INT IDENTITY(1,1) PRIMARY KEY,
        lancement_id          INT NOT NULL REFERENCES st_suivi_lancements(id) ON DELETE CASCADE,
        phase                 NVARCHAR(10),
        poste                 NVARCHAR(50),
        ilot                  NVARCHAR(50),
        date_debut_planif     DATETIME,
        date_fin_planif       DATETIME,
        date_envoi_reelle     DATETIME,
        date_reception_reelle DATETIME,
        statut                NVARCHAR(20) DEFAULT 'en_attente'
      )`,
    },
    {
      name: "st_messages",
      sql: `CREATE TABLE st_messages (
        id           INT IDENTITY(1,1) PRIMARY KEY,
        lancement_id INT NOT NULL REFERENCES st_suivi_lancements(id) ON DELETE CASCADE,
        user_pseudo  NVARCHAR(100),
        user_site    NVARCHAR(20),
        message      NVARCHAR(2000),
        sent_at      DATETIME DEFAULT GETDATE()
      )`,
    },
  ];

  let allOk = true;
  for (const t of tables) {
    try {
      const exists = await pool.request().query(
        `SELECT 1 FROM sys.tables WHERE name = '${t.name}'`
      );
      if (!exists.recordset.length) {
        await pool.request().query(t.sql);
        console.log(`✅ Table [${t.name}] créée`);
      }
    } catch (err) {
      allOk = false;
      console.error(`❌ Impossible de créer [${t.name}]: ${err.message}`);
    }
  }

  // Migrations — ajout de colonnes manquantes sur tables existantes
  const migrations = [
    { table: "st_suivi_phases", column: "statut",          def: "NVARCHAR(20) DEFAULT 'en_attente'" },
    { table: "st_suivi_phases", column: "ilot",            def: "NVARCHAR(50)" },
    { table: "st_suivi_phases", column: "nom_fournisseur",  def: "NVARCHAR(200)" },
    { table: "st_suivi_phases", column: "numero_achat",    def: "NVARCHAR(50)" },
    { table: "st_suivi_phases", column: "commentaire",     def: "NVARCHAR(500)" },
    { table: "st_suivi_phases", column: "designation_st",  def: "NVARCHAR(500)" },
    { table: "st_suivi_phases", column: "date_accusee",    def: "DATETIME" },
    { table: "st_suivi_phases", column: "date_souhaitee",  def: "DATETIME" },
    { table: "st_suivi_phases", column: "qte_rar",         def: "DECIMAL(10,2)" },
    { table: "st_suivi_phases", column: "tps_prevu",       def: "DECIMAL(10,2)" },
    { table: "st_suivi_phases", column: "tps_poste",       def: "DECIMAL(10,2)" },
    { table: "st_suivi_phases", column: "tps_reglage",     def: "DECIMAL(10,2)" },
    { table: "st_suivi_phases",     column: "qte_envoyee",  def: "DECIMAL(10,2)" },
    { table: "st_suivi_phases",     column: "qte_recue",    def: "DECIMAL(10,2)" },
    { table: "st_suivi_lancements", column: "type_st",      def: "NVARCHAR(20) DEFAULT 'delestage'" },
  ];
  for (const m of migrations) {
    try {
      const hasCol = await pool.request().query(
        `SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('${m.table}') AND name = '${m.column}'`
      );
      if (!hasCol.recordset.length) {
        await pool.request().query(`ALTER TABLE ${m.table} ADD ${m.column} ${m.def}`);
        console.log(`✅ Colonne [${m.table}.${m.column}] ajoutée`);
      }
    } catch (err) {
      console.error(`❌ Migration [${m.table}.${m.column}]: ${err.message}`);
    }
  }

  if (!allOk) {
    console.warn(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚠️  TABLES MANQUANTES — exécuter manuellement :
   Fichier : init-db.sql  (dans server/)
   Base    : ${process.env.KEPBI_DATABASE}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  } else {
    console.log("✅ Tables ST vérifiées/créées");
  }
}

function getPool(key) {
  const pool = pools[key];
  if (!pool) throw new Error(`Pool [${key}] non disponible`);
  return pool;
}

module.exports = { sql, initPools, initDb, getPool, SITE_DB };
