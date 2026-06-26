import { useState } from "react";
import "./modal.css";

export default function UserSetupModal({ onSave }) {
  const [pseudo, setPseudo] = useState("");
  const [site, setSite] = useState("soucy");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!pseudo.trim()) return;
    onSave({ pseudo: pseudo.trim(), site });
  };

  return (
    <div className="modal-overlay">
      <div className="modal-box setup-box">
        <div className="setup-logo">⚙</div>
        <h2>Suivi Sous-Traitance</h2>
        <p className="setup-sub">Groupe Aerian — Soucy · Laxou · Morocco</p>

        <form onSubmit={handleSubmit} className="setup-form">
          <div className="field">
            <label>Votre prénom</label>
            <input
              autoFocus
              type="text"
              placeholder="Ex : Mohammed, Sophie…"
              value={pseudo}
              onChange={(e) => setPseudo(e.target.value)}
            />
          </div>

          <div className="field">
            <label>Votre site</label>
            <div className="site-radio-group">
              {[
                { value: "soucy", label: "Soucy", color: "#3b82f6" },
                { value: "laxou", label: "Laxou", color: "#8b5cf6" },
                { value: "morocco", label: "Morocco", color: "#10b981" },
              ].map(({ value, label, color }) => (
                <label
                  key={value}
                  className={`site-radio ${site === value ? "selected" : ""}`}
                  style={site === value ? { borderColor: color, background: color + "18" } : {}}
                >
                  <input
                    type="radio"
                    name="site"
                    value={value}
                    checked={site === value}
                    onChange={() => setSite(value)}
                  />
                  <span className="site-dot-sm" style={{ background: color }} />
                  {label}
                </label>
              ))}
            </div>
          </div>

          <button type="submit" className="btn-primary" disabled={!pseudo.trim()}>
            Accéder à l'application
          </button>
        </form>
      </div>
    </div>
  );
}
