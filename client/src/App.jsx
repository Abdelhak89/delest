import { useState, useEffect, useCallback } from "react";
import { io } from "socket.io-client";
import UserSetupModal from "./components/UserSetupModal";
import AddModal from "./components/AddModal";
import LancementTable from "./components/LancementTable";
import ChatPanel from "./components/ChatPanel";
import "./App.css";

const SITES = ["tous", "soucy", "laxou", "morocco"];

export default function App() {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("stt_user")); } catch { return null; }
  });

  const [lancements, setLancements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [siteFilter, setSiteFilter] = useState("tous");
  const [selectedLancement, setSelectedLancement] = useState(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [showAddModal, setShowAddModal] = useState(false);
  const [messages, setMessages] = useState([]);
  const [socket, setSocket] = useState(null);

  // Socket.io — connexion directe au backend (évite les problèmes de proxy Vite)
  useEffect(() => {
    const backendUrl = import.meta.env.VITE_BACKEND_URL || "http://localhost:3003";
    const s = io(backendUrl, { transports: ["websocket", "polling"] });
    setSocket(s);
    return () => s.disconnect();
  }, []);

  // Join/leave room when selection changes
  useEffect(() => {
    if (!socket) return;
    if (selectedLancement) {
      socket.emit("join-lancement", selectedLancement.id);
      socket.on("new-message", (msg) => {
        setMessages((prev) => [...prev, msg]);
      });
    }
    return () => {
      if (selectedLancement) {
        socket.emit("leave-lancement", selectedLancement.id);
        socket.off("new-message");
      }
    };
  }, [socket, selectedLancement?.id]);

  const fetchLancements = useCallback(async () => {
    try {
      const res = await fetch("/api/lancements");
      const text = await res.text();
      const data = text ? JSON.parse(text) : [];
      setLancements(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error("fetchLancements:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchLancements(); }, [fetchLancements]);

  // Fetch messages when lancement selected
  useEffect(() => {
    if (!selectedLancement) { setMessages([]); return; }
    fetch(`/api/messages/${selectedLancement.id}`)
      .then((r) => r.json())
      .then((data) => setMessages(Array.isArray(data) ? data : []))
      .catch(console.error);
  }, [selectedLancement?.id]);

  const handleSaveUser = (u) => {
    localStorage.setItem("stt_user", JSON.stringify(u));
    setUser(u);
  };

  const handleSyncAll = async () => {
    setSyncingAll(true);
    await fetch("/api/lancements/sync-all", { method: "POST" });
    await fetchLancements();
    setSyncingAll(false);
  };

  const handleUpdatePhase = async (phaseId, updates) => {
    const res = await fetch(`/api/lancements/phases/${phaseId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error("PATCH phase error:", err);
      return;
    }
    const data = await res.json();
    const merged = { ...updates, ...data };
    setLancements((prev) =>
      prev.map((l) => ({
        ...l,
        phases: l.phases.map((p) =>
          p.id === phaseId ? { ...p, ...merged } : p
        ),
      }))
    );
    if (selectedLancement) {
      setSelectedLancement((prev) => ({
        ...prev,
        phases: prev.phases.map((p) =>
          p.id === phaseId ? { ...p, ...merged } : p
        ),
      }));
    }
  };

  const handleSyncLancement = async (id) => {
    const res = await fetch(`/api/lancements/${id}/sync`, { method: "POST" });
    if (!res.ok) return;
    const data = await res.json();
    setLancements((prev) =>
      prev.map((l) => l.id === id ? { ...l, phases: data.phases } : l)
    );
    if (selectedLancement?.id === id) {
      setSelectedLancement((prev) => ({ ...prev, phases: data.phases }));
    }
  };

  const handleDeleteLancement = async (id) => {
    if (!confirm("Supprimer ce lancement du suivi ?")) return;
    await fetch(`/api/lancements/${id}`, { method: "DELETE" });
    if (selectedLancement?.id === id) setSelectedLancement(null);
    setLancements((prev) => prev.filter((l) => l.id !== id));
  };

  const handleSendMessage = async (text) => {
    if (!selectedLancement || !text.trim()) return;
    await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lancement_id: selectedLancement.id,
        user_pseudo: user?.pseudo || "Anonyme",
        user_site: user?.site || "",
        message: text.trim(),
      }),
    });
  };

  const filtered = siteFilter === "tous"
    ? lancements
    : lancements.filter((l) => l.site?.toLowerCase() === siteFilter);

  const countBySite = (s) =>
    s === "tous" ? lancements.length : lancements.filter((l) => l.site?.toLowerCase() === s).length;

  if (!user) return <UserSetupModal onSave={handleSaveUser} />;

  return (
    <>
    <div className={`app-layout ${selectedLancement ? "with-chat" : ""}`}>
      <header className="app-header">
        <div className="header-left">
          <span className="header-logo">⚙</span>
          <div>
            <h1>Suivi Sous-Traitance</h1>
            <span className="header-sub">Groupe Aerian</span>
          </div>
        </div>
        <div className="header-right">
          <button className="btn-add" onClick={() => setShowAddModal(true)}>+ Ajouter</button>
          <button className="btn-sync-all" onClick={handleSyncAll} disabled={syncingAll}>
            {syncingAll ? "Sync…" : "↻ Tout sync"}
          </button>
          <div className="user-chip" onClick={() => { localStorage.removeItem("stt_user"); setUser(null); }}>
            <span className={`site-dot site-${user.site}`} />
            {user.pseudo} · {user.site}
          </div>
        </div>
      </header>

      <nav className="site-tabs">
        {SITES.map((s) => (
          <button
            key={s}
            className={`tab ${siteFilter === s ? "active" : ""} tab-${s}`}
            onClick={() => setSiteFilter(s)}
          >
            {s === "tous" ? "Tous" : s.charAt(0).toUpperCase() + s.slice(1)}
            <span className="tab-count">{countBySite(s)}</span>
          </button>
        ))}
      </nav>

      <main className="app-main">
        <div className="table-area">
          {loading ? (
            <div className="loading">Chargement…</div>
          ) : filtered.length === 0 ? (
            <div className="empty">
              <p>Aucun lancement suivi{siteFilter !== "tous" ? ` pour ${siteFilter}` : ""}.</p>
            </div>
          ) : (
            <LancementTable
              data={filtered}
              selectedId={selectedLancement?.id}
              onSelect={(l) => setSelectedLancement(l?.id === selectedLancement?.id ? null : l)}
              onUpdatePhase={handleUpdatePhase}
              onSync={handleSyncLancement}
              onDelete={handleDeleteLancement}
            />
          )}
        </div>

        {selectedLancement && (
          <ChatPanel
            lancement={selectedLancement}
            messages={messages}
            user={user}
            onSend={handleSendMessage}
            onClose={() => setSelectedLancement(null)}
          />
        )}
      </main>

    </div>

    {showAddModal && (
      <AddModal
        user={user}
        onClose={() => setShowAddModal(false)}
        onAdded={() => { fetchLancements(); setShowAddModal(false); }}
      />
    )}
    </>
  );
}
