const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^\d{10}$/;

const cleanString = (value, maxLength = 500) => {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
};

const normalizeEmail = (value) => cleanString(value, 254).toLowerCase();

const isValidEmail = (value) => EMAIL_REGEX.test(normalizeEmail(value));

const isValidPhone = (value) => PHONE_REGEX.test(cleanString(value, 20));

const parsePositiveInt = (value) => {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
};

const parseOptionalCoordinate = (value, min, max) => {
  if (value === undefined || value === null || value === "") {
    return { valid: true, value: null };
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < min || num > max) {
    return { valid: false, value: null };
  }
  return { valid: true, value: num };
};

const parsePagination = (query = {}) => {
  const rawPage = query.page !== undefined ? Number(query.page) : 1;
  const rawLimit = query.limit !== undefined ? Number(query.limit) : 100;
  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 200) : 100;
  return {
    page,
    limit,
    skip: (page - 1) * limit,
    paginated: query.paginated === "true" || query.paginated === "1"
  };
};

class AppError extends Error {
  constructor(status, message, code = "APP_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

module.exports = {
  cleanString,
  normalizeEmail,
  isValidEmail,
  isValidPhone,
  parsePositiveInt,
  parseOptionalCoordinate,
  parsePagination,
  AppError
};
