import { useEffect } from "react";
import { IconClose } from "./Icons";

function ConfirmModal({
  open,
  title,
  onClose,
  children,
  actions,
  titleId = "ra-modal-title"
}) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="ra-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div className="ra-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ra-modal-header">
          <h3 id={titleId}>{title}</h3>
          <button
            type="button"
            className="ra-btn ra-btn-ghost ra-btn-sm"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <IconClose size={18} />
          </button>
        </div>
        <div className="ra-modal-body">{children}</div>
        {actions && <div className="ra-modal-actions">{actions}</div>}
      </div>
    </div>
  );
}

export default ConfirmModal;
