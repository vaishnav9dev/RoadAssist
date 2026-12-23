const crypto = require("crypto");
const { Resend } = require("resend");

let cachedResendClient = null;
let cachedResendKeyHash = "";
let emailSenderForTests = null;

const setEmailSenderForTests = (sender = null) => {
  emailSenderForTests = typeof sender === "function" ? sender : null;
  cachedResendClient = null;
  cachedResendKeyHash = "";
};

const escapeHtml = (value) =>
  String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const formatSafeEmailError = (error) => {
  const statusCode = error?.statusCode ?? error?.status ?? null;
  const name = typeof error?.name === "string" ? error.name : "EmailError";
  const code = typeof error?.code === "string" ? error.code : null;
  return {
    name,
    ...(statusCode !== null && statusCode !== undefined ? { statusCode } : {}),
    ...(code ? { code } : {})
  };
};

const getEmailConfig = () => {
  const apiKey = (process.env.RESEND_API_KEY || "").trim();
  const from = (process.env.EMAIL_FROM || "").trim();
  const appBaseUrl = (process.env.APP_BASE_URL || "").trim().replace(/\/+$/, "");

  if (!apiKey || !from || !appBaseUrl) {
    return { configured: false, reason: "missing_config" };
  }

  let parsedBaseUrl;
  try {
    parsedBaseUrl = new URL(appBaseUrl);
  } catch {
    return { configured: false, reason: "invalid_app_base_url" };
  }

  const isLocalhost =
    parsedBaseUrl.hostname === "localhost" || parsedBaseUrl.hostname === "127.0.0.1";
  const allowHttpLocal =
    process.env.NODE_ENV !== "production" && isLocalhost && parsedBaseUrl.protocol === "http:";

  if (
    (parsedBaseUrl.protocol !== "https:" && !allowHttpLocal) ||
    parsedBaseUrl.username ||
    parsedBaseUrl.password
  ) {
    return { configured: false, reason: "invalid_app_base_url" };
  }

  return {
    configured: true,
    apiKey,
    from,
    appBaseUrl: parsedBaseUrl.origin + parsedBaseUrl.pathname.replace(/\/+$/, "")
  };
};

const getResendClient = (apiKey) => {
  const keyHash = crypto.createHash("sha256").update(apiKey).digest("hex");
  if (!cachedResendClient || cachedResendKeyHash !== keyHash) {
    cachedResendClient = new Resend(apiKey);
    cachedResendKeyHash = keyHash;
  }
  return cachedResendClient;
};

const buildResetPasswordUrl = (appBaseUrl, rawToken) => {
  const base = appBaseUrl.endsWith("/") ? appBaseUrl : `${appBaseUrl}/`;
  const resetUrl = new URL("reset-password", base);
  resetUrl.searchParams.set("token", rawToken);
  return resetUrl.toString();
};

const sendPasswordResetEmail = async ({ to, name, token }) => {
  const config = getEmailConfig();
  if (!config.configured) {
    console.warn("Password reset email skipped:", {
      provider: "resend",
      reason: config.reason
    });
    return { sent: false, reason: config.reason };
  }

  const resetUrl = buildResetPasswordUrl(config.appBaseUrl, token);
  const safeName = escapeHtml((name || "there").trim() || "there");
  const safeResetUrl = escapeHtml(resetUrl);
  const subject = "Reset your RoadAssist password";

  const text = [
    `Hi ${name || "there"},`,
    "",
    "We received a request to reset your RoadAssist password.",
    "Use the link below within 30 minutes to choose a new password:",
    "",
    resetUrl,
    "",
    "This link can only be used once. If you did not request a password reset, you can safely ignore this email and your password will remain unchanged.",
    "",
    "— RoadAssist"
  ].join("\n");

  const html = [
    `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #18181b; max-width: 520px; margin: 0 auto; padding: 24px 20px; line-height: 1.55;">`,
    `  <h2 style="margin: 0 0 12px; font-size: 20px; color: #09090b;">Reset your RoadAssist password</h2>`,
    `  <p style="margin: 0 0 16px;">Hi ${safeName},</p>`,
    `  <p style="margin: 0 0 20px;">We received a request to reset your RoadAssist account password. Click the button below to set a new password. This link expires in <strong>30 minutes</strong> and can only be used once.</p>`,
    `  <p style="margin: 0 0 24px;"><a href="${safeResetUrl}" style="display: inline-block; background-color: #18181b; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 6px;">Reset Password</a></p>`,
    `  <p style="margin: 0 0 12px; font-size: 13px; color: #52525b;">If the button doesn't work, copy and paste this link into your browser:</p>`,
    `  <p style="margin: 0 0 20px; font-size: 12px; word-break: break-all; color: #3f3f46;">${safeResetUrl}</p>`,
    `  <p style="margin: 0; font-size: 13px; color: #71717a;">If you didn't request a password reset, you can safely ignore this email.</p>`,
    `</div>`
  ].join("\n");

  try {
    if (emailSenderForTests) {
      await emailSenderForTests({
        from: config.from,
        to,
        subject,
        html,
        text
      });
      return { sent: true };
    }

    const client = getResendClient(config.apiKey);
    const { error } = await client.emails.send({
      from: config.from,
      to,
      subject,
      html,
      text
    });

    if (error) {
      console.error("Password reset email delivery failed:", {
        provider: "resend",
        ...formatSafeEmailError(error)
      });
      return { sent: false, reason: "provider_error" };
    }

    return { sent: true };
  } catch (error) {
    console.error("Password reset email delivery failed:", {
      provider: "resend",
      ...formatSafeEmailError(error)
    });
    return { sent: false, reason: "provider_error" };
  }
};

module.exports = {
  getEmailConfig,
  buildResetPasswordUrl,
  sendPasswordResetEmail,
  setEmailSenderForTests
};
