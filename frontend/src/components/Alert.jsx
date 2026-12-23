import { IconAlertCircle, IconCheckCircle, IconInfo } from "./Icons";

function Alert({ variant = "error", children, className = "" }) {
  if (!children) return null;

  const isError = variant === "error" || variant === "warning";
  const Icon =
    variant === "success"
      ? IconCheckCircle
      : variant === "info"
      ? IconInfo
      : IconAlertCircle;

  return (
    <div
      className={`ra-alert ra-alert-${variant} ${className}`.trim()}
      role={isError ? "alert" : "status"}
    >
      <Icon size={18} />
      <div>{children}</div>
    </div>
  );
}

export default Alert;
