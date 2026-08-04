export default function Toast({
  message,
  variant = "neutral",
  position = "top-right",
}) {
  if (!message) return null;

  const positionClass = `toast--${position}`;

  return (
    <div className={`toast toast--${variant} ${positionClass} animate-fadeIn`}>
      <div className="toast-content">
        <span className="toast-icon">
          {variant === "success"
            ? "✓"
            : variant === "error"
              ? "✕"
              : variant === "warning"
                ? "⚠"
                : "ℹ"}
        </span>
        <span className="toast-text">{message}</span>
      </div>
    </div>
  );
}
