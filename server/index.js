const express = require("express");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");
require("dotenv").config();

const { initPools, initDb } = require("./db");
const lancementsRouter = require("./routes/lancements");
const messagesRouter = require("./routes/messages");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(cors());
app.use(express.json());
app.set("io", io);

app.use("/api/lancements", lancementsRouter);
app.use("/api/messages", messagesRouter);

io.on("connection", (socket) => {
  socket.on("join-lancement", (id) => socket.join(`lancement-${id}`));
  socket.on("leave-lancement", (id) => socket.leave(`lancement-${id}`));
});

const PORT = process.env.PORT || 3003;

async function start() {
  await initPools();
  try { await initDb(); } catch (err) { console.error("initDb erreur (non-bloquant):", err.message); }
  server.listen(PORT, () => console.log(`✅ STT server :${PORT}`));
}

start().catch(console.error);
