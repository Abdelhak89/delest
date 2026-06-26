import { useState, useEffect, useRef } from "react";
import "./ChatPanel.css";

const SITE_COLORS = { soucy: "#3b82f6", laxou: "#8b5cf6", morocco: "#10b981" };

const fmtTime = (d) => {
  if (!d) return "";
  const dt = new Date(d);
  return dt.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) +
    " · " + dt.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
};

const siteInitial = (site) => (site ? site.charAt(0).toUpperCase() : "?");

export default function ChatPanel({ lancement, messages, user, onSend, onClose }) {
  const [text, setText] = useState("");
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    onSend(trimmed);
    setText("");
  };

  return (
    <div className="chat-panel">
      <div className="chat-header">
        <div className="chat-title">
          <span className="chat-icon">💬</span>
          <div>
            <div className="chat-lancement">{lancement.code_lancement}</div>
            <div className="chat-article">
              {lancement.code_article}
              {lancement.designation ? ` — ${lancement.designation}` : ""}
            </div>
          </div>
        </div>
        <button className="chat-close" onClick={onClose} title="Fermer">✕</button>
      </div>

      <div className="chat-messages">
        {messages.length === 0 ? (
          <div className="chat-empty">
            <p>Aucun message</p>
            <p>Commencez la discussion sur ce lancement.</p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = msg.user_pseudo === user?.pseudo && msg.user_site === user?.site;
            const color = SITE_COLORS[msg.user_site?.toLowerCase()] || "#94a3b8";
            return (
              <div key={msg.id} className={`message ${isMe ? "mine" : "theirs"}`}>
                {!isMe && (
                  <div className="msg-avatar" style={{ background: color }}>
                    {siteInitial(msg.user_site)}
                  </div>
                )}
                <div className="msg-body">
                  {!isMe && (
                    <div className="msg-author" style={{ color }}>
                      {msg.user_pseudo} · {msg.user_site}
                    </div>
                  )}
                  <div className="msg-bubble">{msg.message}</div>
                  <div className="msg-time">{fmtTime(msg.sent_at)}</div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-input-area">
        <div className="chat-user-info">
          <span className="chat-dot" style={{ background: SITE_COLORS[user?.site] || "#94a3b8" }} />
          <span>{user?.pseudo} · {user?.site}</span>
        </div>
        <div className="chat-input-row">
          <textarea
            className="chat-input"
            placeholder="Écrire un message…"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
            }}
            rows={2}
          />
          <button
            className="chat-send"
            onClick={handleSend}
            disabled={!text.trim()}
            title="Envoyer (Entrée)"
          >
            ➤
          </button>
        </div>
      </div>
    </div>
  );
}
