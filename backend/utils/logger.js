const redactSensitiveText = (value) =>
  String(value || "")
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "postgresql://[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[JWT_REDACTED]")
    .replace(/\bre_[A-Za-z0-9_]{8,}\b/g, "re_[REDACTED]")
    .replace(/(password|token|secret|api[_-]?key|cookie|authorization)=([^\s&"']+)/gi, "$1=[REDACTED]");

const sanitizeErrorForLog = (error, { isProduction = process.env.NODE_ENV === "production" } = {}) => {
  if (!error) {
    return { name: "Error" };
  }

  const name = typeof error.name === "string" ? error.name : "Error";
  const status = error.status ?? error.statusCode ?? null;
  const code = typeof error.code === "string"
    ? error.code
    : typeof error.errorCode === "string"
      ? error.errorCode
      : null;

  const summary = {
    name,
    ...(status !== null && status !== undefined ? { status } : {}),
    ...(code ? { code } : {})
  };

  if (!isProduction && typeof error.message === "string" && error.message.trim()) {
    summary.message = redactSensitiveText(error.message).slice(0, 300);
  }

  return summary;
};

const logServerError = (context, error) => {
  console.error(context, sanitizeErrorForLog(error));
};

module.exports = {
  redactSensitiveText,
  sanitizeErrorForLog,
  logServerError
};
