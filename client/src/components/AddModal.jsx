import { useState } from "react";
import "./AddModal.css";

const SITES = ["soucy", "laxou", "morocco"];

export default function AddModal({ user, onClose, onAdded }) {
  const [site, setSite] = useState(user?.site || "soucy");
  const [searchMode, setSearchMode] = useState("lancement"); // "lancement" | "article"
  const [code, setCode] = useState("");
  const [searching, setSearching] = useState(false);
  const [articleList, setArticleList] = useState(null); // résultats recherche par article
  const [result, setResult] = useState(null);           // résultat lancement complet
  const [error, setError] = useState("");

  const [typeChoice, setTypeChoice] = useState("systematique");
  const [selectedPostes, setSelectedPostes] = useState([]);
  const [adding, setAdding] = useState(false);

  const resetResults = () => {
    setArticleList(null);
    setResult(null);
    setError("");
    setSelectedPostes([]);
  };

  const handleSearch = async () => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    setSearching(true);
    resetResults();

    try {
      if (searchMode === "article") {
        const res = await fetch(`/api/lancements/search-article/${site}/${c}`);
        const data = await res.json();
        if (!res.ok) { setError(data.error || "Erreur"); return; }
        if (data.length === 0) { setError("Aucun lancement actif trouvé pour cet article."); return; }
        setArticleList(data);
      } else {
        await loadLancement(c);
      }
    } catch { setError("Erreur réseau"); }
    finally { setSearching(false); }
  };

  const loadLancement = async (lancCode) => {
    const res = await fetch(`/api/lancements/search/${site}/${lancCode}`);
    const data = await res.json();
    if (!res.ok) { setError(data.error || "Lancement introuvable"); return; }
    setResult(data);
    setTypeChoice(data.phases?.length === 0 ? "delestage" : "systematique");
    setSelectedPostes([]);
  };

  const handlePickLancement = async (lancCode) => {
    setSearching(true);
    setError("");
    try { await loadLancement(lancCode); }
    catch { setError("Erreur réseau"); }
    finally { setSearching(false); }
  };

  const togglePoste = (poste) => {
    setSelectedPostes(prev =>
      prev.includes(poste) ? prev.filter(p => p !== poste) : [...prev, poste]
    );
  };

  const calcTimes = () => {
    if (!result || typeChoice !== "delestage" || selectedPostes.length === 0) return null;
    const qte = result.lancement.Quantite || 1;
    const chosen = result.postes.filter(p => selectedPostes.includes(p.Poste));
    return {
      tpsPrevu:   parseFloat((chosen.reduce((s, p) => s + (p.QteOuTempsNecess || 0), 0) * qte).toFixed(2)),
      tpsReglage: parseFloat(chosen.reduce((s, p) => s + (p.TempsReglage || 0), 0).toFixed(2)),
    };
  };

  const handleAdd = async () => {
    if (!result) return;

    let phasesPayload;
    if (typeChoice === "delestage") {
      const qte = result.lancement.Quantite || 1;
      const chosen = result.postes.filter(p => selectedPostes.includes(p.Poste));
      if (chosen.length === 0) { setError("Sélectionne au moins une opération à délester."); return; }
      phasesPayload = chosen.map(p => ({
        Phase:      p.Phase,
        Poste:      p.Poste,
        TpsProd:    parseFloat(((p.QteOuTempsNecess || 0) * qte).toFixed(2)),
        TpsReglage: parseFloat((p.TempsReglage || 0).toFixed(2)),
      }));
    } else {
      if (result.phases.length === 0) { setError("Aucune phase ST trouvée dans ce lancement."); return; }
      phasesPayload = result.phases.map(ph => ({ ...ph, TpsProd: null, TpsReglage: null }));
    }

    setAdding(true);
    try {
      const res = await fetch("/api/lancements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code_lancement: result.lancement.CodeLancement,
          site,
          code_article:  result.lancement.CodeArticle,
          designation:   result.lancement.DesignationArticle,
          quantite:      result.lancement.Quantite,
          added_by:      user?.pseudo,
          added_site:    user?.site,
          notes:         result.lancement.Notes || null,
          type_st:       typeChoice,
          phases:        phasesPayload,
        }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Erreur"); return; }
      onAdded();
      onClose();
    } catch { setError("Erreur réseau"); }
    finally { setAdding(false); }
  };

  const times = calcTimes();

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="add-modal" onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Ajouter un lancement ST</h2>
          <button className="modal-close" onClick={onClose}>✕</button>
        </div>

        {/* Mode de recherche */}
        <div className="search-mode-bar">
          <button
            className={`mode-tab ${searchMode === "lancement" ? "active" : ""}`}
            onClick={() => { setSearchMode("lancement"); resetResults(); setCode(""); }}
          >
            Par lancement
          </button>
          <button
            className={`mode-tab ${searchMode === "article" ? "active" : ""}`}
            onClick={() => { setSearchMode("article"); resetResults(); setCode(""); }}
          >
            Par article
          </button>
        </div>

        {/* Barre de recherche */}
        <div className="search-row">
          <select value={site} onChange={e => setSite(e.target.value)} className="modal-site-select">
            {SITES.map(s => (
              <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
            ))}
          </select>
          <input
            className="modal-code-input"
            type="text"
            placeholder={searchMode === "article" ? "Code article…" : "Code lancement…"}
            value={code}
            onChange={e => setCode(e.target.value)}
            onKeyDown={e => e.key === "Enter" && handleSearch()}
            autoFocus
          />
          <button className="btn-modal-search" onClick={handleSearch} disabled={searching || !code.trim()}>
            {searching ? "…" : "Chercher"}
          </button>
        </div>

        {error && <div className="modal-error">{error}</div>}

        {/* Liste des lancements (mode article) */}
        {articleList && !result && (
          <div className="article-list">
            <div className="article-list-header">
              {articleList.length} lancement{articleList.length > 1 ? "s" : ""} actif{articleList.length > 1 ? "s" : ""} — cliquez pour sélectionner
            </div>
            <div className="article-rows">
              {articleList.map(l => (
                <button
                  key={l.CodeLancement}
                  className="article-row"
                  onClick={() => handlePickLancement(l.CodeLancement)}
                  disabled={searching}
                >
                  <span className="al-code">{l.CodeLancement}</span>
                  <span className="al-desig">{l.DesignationArticle}</span>
                  <span className="al-qty">Qté : {l.Quantite}</span>
                  {l.NbPhasesST > 0 ? (
                    <span className="al-st">{l.NbPhasesST} ST</span>
                  ) : (
                    <span className="al-st al-st-none">Pas de ST</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Détail lancement sélectionné */}
        {result && (
          <>
            {/* Breadcrumb article → lancement */}
            {articleList && (
              <button className="back-btn" onClick={() => { setResult(null); setSelectedPostes([]); }}>
                ← Retour à la liste
              </button>
            )}

            {/* Info lancement */}
            <div className="lancement-info-bar">
              <span className="info-code">{result.lancement.CodeLancement}</span>
              <span className="info-art">{result.lancement.CodeArticle}</span>
              <span className="info-desig">{result.lancement.DesignationArticle}</span>
              <span className="info-qty">Qté : <strong>{result.lancement.Quantite}</strong></span>
            </div>

            {/* Choix du type */}
            <div className="type-section">
              <div className="type-label">Type de sous-traitance</div>
              <div className="type-toggle">
                <button
                  className={`type-btn ${typeChoice === "systematique" ? "active-syst" : ""}`}
                  onClick={() => setTypeChoice("systematique")}
                >
                  <span className="type-icon">ST</span>
                  <div>
                    <div className="type-name">Systématique</div>
                    <div className="type-desc">ST prévu dans la gamme standard</div>
                  </div>
                </button>
                <button
                  className={`type-btn ${typeChoice === "delestage" ? "active-del" : ""}`}
                  onClick={() => setTypeChoice("delestage")}
                >
                  <span className="type-icon">⚡</span>
                  <div>
                    <div className="type-name">Délestage</div>
                    <div className="type-desc">Pic de prod — opération interne sous-traitée</div>
                  </div>
                </button>
              </div>
            </div>

            {/* Phases ST (systématique) */}
            {typeChoice === "systematique" && (
              <div className="phases-detected">
                <div className="section-title">Phases ST dans le lancement</div>
                {result.phases.length === 0 ? (
                  <div className="no-postes">Aucune phase ST trouvée dans SILOG pour ce lancement.</div>
                ) : (
                  <div className="phase-chips">
                    {result.phases.map(ph => (
                      <span key={ph.Phase} className="phase-chip-add">
                        {ph.Phase} — <strong>{ph.Poste}</strong>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Picker délestage */}
            {typeChoice === "delestage" && (
              <div className="delestage-section">
                <div className="section-title">
                  Opération(s) interne(s) à délester
                  {times && (
                    <span className="times-preview">
                      → {times.tpsPrevu}h prod + {times.tpsReglage}h régl.
                    </span>
                  )}
                </div>
                {result.postes.length === 0 ? (
                  <div className="no-postes">
                    Aucune opération interne dans la gamme ({result.lancement.CodeArticle})
                  </div>
                ) : (
                  <div className="postes-list">
                    {result.postes.map(p => {
                      const tpsTotal = parseFloat(((p.QteOuTempsNecess || 0) * (result.lancement.Quantite || 1)).toFixed(2));
                      const tpsReg  = parseFloat((p.TempsReglage || 0).toFixed(2));
                      const checked = selectedPostes.includes(p.Poste);
                      return (
                        <label
                          key={`${p.Phase}-${p.Poste}`}
                          className={`poste-row ${checked ? "selected" : ""}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePoste(p.Poste)}
                          />
                          <span className="poste-phase">Ph.{String(p.Phase).padStart(3, "0")}</span>
                          <span className="poste-code">{p.Poste}</span>
                          <span className="poste-tps">
                            {tpsTotal}h
                            {tpsReg > 0 && <span className="poste-reg"> + {tpsReg}h régl.</span>}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Boutons */}
            <div className="modal-footer">
              <button className="btn-modal-cancel" onClick={onClose}>Annuler</button>
              <button className="btn-modal-confirm" onClick={handleAdd} disabled={adding}>
                {adding ? "Ajout en cours…" : "Ajouter au suivi"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
