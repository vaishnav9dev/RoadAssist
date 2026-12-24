function BrandLogo({ size = "md", tone = "dark", className = "" }) {
  const iconSize = size === "lg" ? 32 : size === "sm" ? 26 : 30;
  const classes = [
    "ra-brand-logo",
    `ra-brand-logo--${size}`,
    `ra-brand-logo--${tone}`,
    className
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <span className={classes}>
      <img
        src="/favicon.svg"
        width={iconSize}
        height={iconSize}
        alt=""
        aria-hidden="true"
        className="ra-brand-logo-icon"
        decoding="async"
        draggable={false}
      />
      <span className="ra-brand-logo-wordmark">
        <span className="ra-brand-logo-primary">Road</span>
        <span className="ra-brand-logo-accent">Assist</span>
      </span>
    </span>
  );
}

export default BrandLogo;
