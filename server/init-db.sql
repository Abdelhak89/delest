-- ============================================================
-- Initialisation base de données Suivi Sous-Traitance
-- Exécuter avec un compte sysadmin sur 172.16.249.13\SQLEXPRESS
-- ============================================================

-- 1. Créer la base dédiée
IF NOT EXISTS (SELECT 1 FROM sys.databases WHERE name = 'kep_st_db')
BEGIN
  CREATE DATABASE kep_st_db;
  PRINT 'Base kep_st_db créée.';
END
GO

USE kep_st_db;
GO

-- 2. Créer les tables
IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'st_suivi_lancements')
CREATE TABLE st_suivi_lancements (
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
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'st_suivi_phases')
CREATE TABLE st_suivi_phases (
  id                    INT IDENTITY(1,1) PRIMARY KEY,
  lancement_id          INT NOT NULL REFERENCES st_suivi_lancements(id) ON DELETE CASCADE,
  phase                 NVARCHAR(10),
  poste                 NVARCHAR(50),
  date_debut_planif     DATETIME,
  date_fin_planif       DATETIME,
  date_envoi_reelle     DATETIME,
  date_reception_reelle DATETIME,
  statut                NVARCHAR(20) DEFAULT 'en_attente',
  commentaire           NVARCHAR(500)
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.tables WHERE name = 'st_messages')
CREATE TABLE st_messages (
  id           INT IDENTITY(1,1) PRIMARY KEY,
  lancement_id INT NOT NULL REFERENCES st_suivi_lancements(id) ON DELETE CASCADE,
  user_pseudo  NVARCHAR(100),
  user_site    NVARCHAR(20),
  message      NVARCHAR(2000),
  sent_at      DATETIME DEFAULT GETDATE()
);
GO

-- 3. Créer le user applicatif kep_app dans cette base (s'il n'existe pas déjà)
IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = 'kep_app')
BEGIN
  CREATE USER kep_app FOR LOGIN kep_app;
  PRINT 'User kep_app créé dans kep_st_db.';
END
GO

-- 4. Donner les droits DML à kep_app
GRANT SELECT, INSERT, UPDATE, DELETE ON st_suivi_lancements TO kep_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON st_suivi_phases     TO kep_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON st_messages         TO kep_app;
GO

PRINT '✅ Base kep_st_db prête.';
