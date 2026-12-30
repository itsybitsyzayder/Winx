export default function TypingIndicator({ modelName = 'Winx' }) {
  return (
    <div className="winx-msg-assistant" aria-live="polite">
      <div className="winx-msg-author">
        <span>Winx</span>
        <span className="winx-text-muted">· {modelName}</span>
      </div>
      <div className="winx-typing-line">Drafting mock response…</div>
    </div>
  );
}
