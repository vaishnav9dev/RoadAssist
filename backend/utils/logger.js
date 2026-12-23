const redactSensitiveText = (value) =>
  String(value || "")
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "postgresql://[REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[JWT_REDACTED]")
    .replace(/\bre_[A-Za-z0-9_]{8,}\b/g, "re_[REDACTED]")
    .replace(
      /(password|token|secret|jwt[_-]?secret|database[_-]?url|api[_-]?key|cookie|authorization)=([^\s&"']+)/gi,
      "$1=[REDACTED]"
    );

const createSafeStartupError = (message, { code = null, name = "Error" } = {}) => {
  const err = new Error(String(message || "Startup configuration error."));
  err.name = typeof name === "string" && name ? name : "Error";
  if (typeof code === "string" && code) {
    err.code = code;
  }
  err.safeStartupLog = true;
  return err;
};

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

  const allowMessage =
    typeof error.message === "string" &&
    error.message.trim() &&
    (!isProduction || error.safeStartupLog === true);

  if (allowMessage) {
    const maxLen = error.safeStartupLog === true ? 600 : 300;
    summary.message = redactSensitiveText(error.message).slice(0, maxLen);
  }

  return summary;
};

const logServerError = (context, error) => {
  console.error(context, sanitizeErrorForLog(error));
};

module.exports = {
  redactSensitiveText,
  createSafeStartupError,
  sanitizeErrorForLog,
  logServerError
};
