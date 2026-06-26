const express = require("express");
const router = express.Router();
const { sql, getPool } = require("../db");

// GET /api/messages/:lancement_id
router.get("/:lancement_id", async (req, res) => {
  const id = parseInt(req.params.lancement_id);
  try {
    const pool = getPool("kepbi");
    const result = await pool.request()
      .input("id", sql.Int, id)
      .query(`
        SELECT id, user_pseudo, user_site, message, sent_at
        FROM st_messages WITH (NOLOCK)
        WHERE lancement_id = @id
        ORDER BY sent_at ASC
      `);
    res.json(result.recordset);
  } catch (err) {
    if (err.message?.includes("Invalid object name")) return res.json([]);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/messages
router.post("/", async (req, res) => {
  const { lancement_id, user_pseudo, user_site, message } = req.body;
  if (!lancement_id || !message?.trim()) {
    return res.status(400).json({ error: "lancement_id et message requis" });
  }

  try {
    const pool = getPool("kepbi");
    const result = await pool.request()
      .input("lancement_id", sql.Int, lancement_id)
      .input("user_pseudo", sql.NVarChar(100), user_pseudo || "Anonyme")
      .input("user_site", sql.NVarChar(20), user_site || "")
      .input("message", sql.NVarChar(2000), message.trim())
      .query(`
        INSERT INTO st_messages (lancement_id, user_pseudo, user_site, message)
        OUTPUT INSERTED.id, INSERTED.sent_at
        VALUES (@lancement_id, @user_pseudo, @user_site, @message)
      `);

    const newMsg = {
      id: result.recordset[0].id,
      lancement_id,
      user_pseudo: user_pseudo || "Anonyme",
      user_site: user_site || "",
      message: message.trim(),
      sent_at: result.recordset[0].sent_at,
    };

    const io = req.app.get("io");
    if (io) io.to(`lancement-${lancement_id}`).emit("new-message", newMsg);

    res.status(201).json(newMsg);
  } catch (err) {
    console.error("POST /messages error:", err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
