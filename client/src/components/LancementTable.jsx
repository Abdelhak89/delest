import { useState } from "react";
import "./LancementTable.css";

const SITE_COLORS = { soucy: "#3b82f6", laxou: "#8b5cf6", morocco: "#10b981" };
const TYPE_ST_META = {
  systematique: { label: "Syst.",    bg: "#eff6ff", color: "#1d4ed8", border: "#bfdbfe" },
  delestage:    { label: "Délest.",  bg: "#fff7ed", color: "#c2410c", border: "#fed7aa" },
};

function TypeSTBadge({ type }) {
  const m = TYPE_ST_META[type];
  if (!m) return null;
  return (
    <span
      className="type-st-badge"
      style={{ background: m.bg, color: m.color, borderColor: m.border }}
      title={type === "systematique" ? "ST systématique (gamme)" : "Délestage (pic de prod)"}
    >
      {m.label}
    </span>
  );
}
const STATUT_LABELS = { en_attente: "En attente", envoyé: "Envoyé", reçu: "Reçu", retard: "Retard" };
const STATUT_COLORS = { en_attente: "#94a3b8", envoyé: "#f59e0b", reçu: "#22c55e", retard: "#ef4444" };

const fmtDate = (d) => {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" });
};

const toInputDate = (d) => {
  if (!d) return "";
  return new Date(d).toISOString().split("T")[0];
};

function DateCell({ value, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const open = () => { setDraft(toInputDate(value)); setEditing(true); };
  const save = () => {
    setEditing(false);
    if (draft !== toInputDate(value)) onSave(draft || null);
  };

  if (editing) {
    return (
      <input
        className="date-input"
        type="date"
        value={draft}
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEditing(false); }}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  return (
    <span
      className={`date-cell ${value ? "has-date" : "empty-date"}`}
      onClick={(e) => { e.stopPropagation(); open(); }}
      title="Cliquer pour modifier"
    >
      {value ? fmtDate(value) : <span className="date-placeholder">+ date</span>}
    </span>
  );
}

function CommentCell({ value, onSave }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  const open = () => { setDraft(value || ""); setEditing(true); };
  const save = () => { setEditing(false); if (draft !== (value || "")) onSave(draft); };

  if (editing) {
    return (
      <input
        className="comment-input"
        type="text"
        value={draft}
        autoFocus
        placeholder="Ajouter un commentaire…"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") setEditing(false); }}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  return (
    <span
      className={`comment-cell ${value ? "has-comment" : "empty-comment"}`}
      onClick={(e) => { e.stopPropagation(); open(); }}
      title={value || "Cliquer pour ajouter un commentaire"}
    >
      {value || <span className="date-placeholder">+ note</span>}
    </span>
  );
}

function StatutSelect({ value, onChange }) {
  return (
    <select
      className="statut-select"
      style={{ color: STATUT_COLORS[value] || "#94a3b8" }}
      value={value || "en_attente"}
      onChange={(e) => onChange(e.target.value)}
      onClick={(e) => e.stopPropagation()}
    >
      {Object.entries(STATUT_LABELS).map(([k, v]) => (
        <option key={k} value={k}>{v}</option>
      ))}
    </select>
  );
}

const STATUT_FILTER_OPTIONS = [
  { value: "tous",       label: "Tous" },
  { value: "dispo",      label: "Dispo" },
  { value: "en_attente", label: "En attente" },
  { value: "envoyé",     label: "Envoyé" },
  { value: "reçu",       label: "Reçu" },
  { value: "retard",     label: "Retard" },
];

export default function LancementTable({ data, selectedId, onSelect, onUpdatePhase, onSync, onDelete }) {
  const [syncing, setSyncing] = useState(null);
  const [statutFilter, setStatutFilter] = useState("tous");

  const handleSync = async (e, id) => {
    e.stopPropagation();
    setSyncing(id);
    await onSync(id);
    setSyncing(null);
  };

  const isPhDispo = (p) => (p.dispo === true || p.dispo === 1) && p.statut !== "reçu";

  const filtered = statutFilter === "tous"
    ? data
    : statutFilter === "dispo"
      ? data.filter((l) => l.phases.some(isPhDispo))
      : data.filter((l) =>
          l.phases.length === 0
            ? statutFilter === "en_attente"
            : l.phases.some((p) => (p.statut || "en_attente") === statutFilter)
        );

  const countByStatut = (s) =>
    s === "tous"
      ? data.length
      : s === "dispo"
        ? data.filter((l) => l.phases.some(isPhDispo)).length
        : data.filter((l) =>
            l.phases.length === 0
              ? s === "en_attente"
              : l.phases.some((p) => (p.statut || "en_attente") === s)
          ).length;

  return (
    <div className="table-container">
      <div className="filter-bar">
        {STATUT_FILTER_OPTIONS.map(({ value, label }) => (
          <button
            key={value}
            className={`filter-pill ${statutFilter === value ? "active" : ""} ${value !== "tous" ? `pill-${value}` : ""}`}
            onClick={() => setStatutFilter(value)}
          >
            {label}
            <span className="pill-count">{countByStatut(value)}</span>
          </button>
        ))}
      </div>
      <div className="table-wrapper">
      <table className="st-table">
        <thead>
          <tr>
            <th>Lancement</th>
            <th>Site</th>
            <th>Article</th>
            <th>Désignation</th>
            <th style={{ width: 70 }}>Qté</th>
            <th style={{ width: 40 }}>ST</th>
            <th>Phase</th>
            <th>Poste</th>
            <th>Désig. ST</th>
            <th>Fournisseur</th>
            <th>N° Achat</th>
            <th>Début plan.</th>
            <th>Fin plan.</th>
            <th>Date accusée</th>
            <th>Date souhaitée</th>
            <th>Envoi réel</th>
            <th>Récep. réelle</th>
            <th>Qté RAR</th>
            <th>Tps prod (h)</th>
            <th>Tps réglage (h)</th>
            <th>Tps total (h)</th>
            <th>Qté envoyée</th>
            <th>Qté reçue</th>
            <th>Statut</th>
            <th>Commentaire</th>
            <th style={{ width: 60 }} />
          </tr>
        </thead>
        <tbody>
          {filtered.map((l) => {
            const isSelected = selectedId === l.id;
            const color = SITE_COLORS[l.site?.toLowerCase()] || "#94a3b8";

            if (l.phases.length === 0) {
              return (
                <tr
                  key={`l-${l.id}`}
                  className={`lancement-row ${isSelected ? "selected" : ""}`}
                  onClick={() => onSelect(l)}
                >
                  <td className="cell-code">
                    <div className="code-cell">
                      <button
                        className="del-btn"
                        title="Supprimer"
                        onClick={(e) => { e.stopPropagation(); onDelete(l.id); }}
                      >✕</button>
                      {l.code_lancement}
                    </div>
                  </td>
                  <td>
                    <div className="badges-cell">
                      <span className="site-badge" style={{ background: color + "20", color }}>{l.site}</span>
                      <TypeSTBadge type={l.type_st} />
                    </div>
                  </td>
                  <td className="cell-mono">{l.code_article || "—"}</td>
                  <td className="cell-desig" title={l.designation}>{l.designation || "—"}</td>
                  <td className="cell-num">{l.quantite ?? "—"}</td>
                  <td className="cell-num">0</td>
                  <td colSpan="17"><span className="no-st">Aucune phase ST</span></td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="sync-btn"
                        title="Synchroniser avec SILOG"
                        disabled={syncing === l.id}
                        onClick={(e) => handleSync(e, l.id)}
                      >
                        {syncing === l.id ? "…" : "↻"}
                      </button>
                      <button
                        className={`chat-btn ${isSelected ? "active" : ""}`}
                        title="Ouvrir le chat"
                        onClick={(e) => { e.stopPropagation(); onSelect(l); }}
                      >
                        💬
                      </button>
                    </div>
                  </td>
                </tr>
              );
            }

            return l.phases.map((ph, idx) => {
              const dispo = (ph.dispo === true || ph.dispo === 1) && ph.statut !== "reçu";
              return (
              <tr
                key={`ph-${ph.id}`}
                className={`phase-row ${isSelected ? "selected" : ""} ${idx === 0 ? "phase-first" : "phase-cont"}`}
                onClick={() => onSelect(l)}
              >
                <td className="cell-code">
                  {idx === 0 ? (
                    <div className="code-cell">
                      <button
                        className="del-btn"
                        title="Supprimer"
                        onClick={(e) => { e.stopPropagation(); onDelete(l.id); }}
                      >✕</button>
                      {l.code_lancement}
                    </div>
                  ) : ""}
                </td>
                <td>
                  {idx === 0 && (
                    <div className="badges-cell">
                      <span className="site-badge" style={{ background: color + "20", color }}>{l.site}</span>
                      <TypeSTBadge type={l.type_st} />
                    </div>
                  )}
                </td>
                <td className="cell-mono">{idx === 0 ? (l.code_article || "—") : ""}</td>
                <td className="cell-desig" title={idx === 0 ? l.designation : ""}>
                  {idx === 0 ? (l.designation || "—") : ""}
                </td>
                <td className="cell-num">{idx === 0 ? (l.quantite ?? "—") : ""}</td>
                <td className="cell-num">{idx === 0 ? l.phases.length : ""}</td>
                <td className="cell-mono">
                  {ph.phase}
                  {dispo && <span className="dispo-badge">Dispo</span>}
                </td>
                <td className="cell-poste">{ph.poste}</td>
                <td className="cell-desig-st" title={ph.designation_st}>{ph.designation_st || "—"}</td>
                <td className="cell-fournisseur" title={ph.nom_fournisseur}>{ph.nom_fournisseur || "—"}</td>
                <td className="cell-mono">{ph.numero_achat || "—"}</td>
                <td className="cell-planif">{fmtDate(ph.date_debut_planif)}</td>
                <td className="cell-planif">{fmtDate(ph.date_fin_planif)}</td>
                <td className="cell-planif">{fmtDate(ph.date_accusee)}</td>
                <td className="cell-planif">{fmtDate(ph.date_souhaitee)}</td>
                <td>
                  <DateCell
                    value={ph.date_envoi_reelle}
                    onSave={(v) => onUpdatePhase(ph.id, { date_envoi_reelle: v })}
                  />
                </td>
                <td>
                  <DateCell
                    value={ph.date_reception_reelle}
                    onSave={(v) => onUpdatePhase(ph.id, { date_reception_reelle: v })}
                  />
                </td>
                <td className="cell-num">{ph.qte_rar ?? "—"}</td>
                <td className="cell-num">{ph.tps_prevu != null ? ph.tps_prevu : "—"}</td>
                <td className="cell-num">{ph.tps_reglage != null ? ph.tps_reglage : "—"}</td>
                <td className="cell-num">
                  {ph.tps_prevu != null || ph.tps_reglage != null
                    ? ((ph.tps_prevu ?? 0) + (ph.tps_reglage ?? 0)).toFixed(2)
                    : "—"}
                </td>
                <td className="cell-num">{ph.qte_envoyee != null ? ph.qte_envoyee : "—"}</td>
                <td className="cell-num">{ph.qte_recue != null ? ph.qte_recue : "—"}</td>
                <td>
                  <StatutSelect
                    value={ph.statut}
                    onChange={(v) => onUpdatePhase(ph.id, { statut: v })}
                  />
                </td>
                <td>
                  <CommentCell
                    value={ph.commentaire}
                    onSave={(v) => onUpdatePhase(ph.id, { commentaire: v })}
                  />
                </td>
                <td>
                  {idx === 0 && (
                    <div className="row-actions">
                      <button
                        className="sync-btn"
                        title="Synchroniser avec SILOG"
                        disabled={syncing === l.id}
                        onClick={(e) => handleSync(e, l.id)}
                      >
                        {syncing === l.id ? "…" : "↻"}
                      </button>
                      <button
                        className={`chat-btn ${isSelected ? "active" : ""}`}
                        title="Ouvrir le chat"
                        onClick={(e) => { e.stopPropagation(); onSelect(l); }}
                      >
                        💬
                      </button>
                    </div>
                  )}
                </td>
              </tr>
              );
            });
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}
