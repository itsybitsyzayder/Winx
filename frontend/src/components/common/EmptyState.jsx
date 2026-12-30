export default function EmptyState({ title, description, action }) {
  return (
    <div className="winx-empty-state">
      <h3 className="winx-empty-title">{title}</h3>
      <p className="winx-empty-desc">{description}</p>
      {action}
    </div>
  );
}
