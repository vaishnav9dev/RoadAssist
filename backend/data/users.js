// Temporary in-memory user and session revocation storage.
// Replace with a persistent database in a future milestone.

const users = [];
const revokedTokens = new Map(); // jti -> expiration epoch ms

let nextUserId = 1;

const normalizeEmail = (email) => String(email).trim().toLowerCase();

const findUserById = (id) => {
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
        return null;
    }
    return users.find((user) => user.id === numericId) || null;
};

const findUserByEmail = (email) => {
    const normalized = normalizeEmail(email);
    return users.find((user) => user.email === normalized) || null;
};

const createUser = ({ name, email, phone, password, role = "customer" }) => {
    const user = {
        id: nextUserId++,
        name: String(name).trim(),
        email: normalizeEmail(email),
        phone: String(phone).trim(),
        password,
        role
    };
    users.push(user);
    return user;
};

const hasAdmin = () => users.some((user) => user.role === "admin");

const getSafeUser = (user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role
});

const cleanupRevokedTokens = () => {
    const now = Date.now();
    for (const [jti, expiresAt] of revokedTokens.entries()) {
        if (expiresAt <= now) {
            revokedTokens.delete(jti);
        }
    }
};

const revokeToken = (jti, expSeconds) => {
    if (!jti) return;
    cleanupRevokedTokens();
    const expiresAt = typeof expSeconds === "number"
        ? expSeconds * 1000
        : Date.now() + 7 * 24 * 60 * 60 * 1000;
    revokedTokens.set(jti, expiresAt);
};

const isTokenRevoked = (jti) => {
    if (!jti) return false;
    cleanupRevokedTokens();
    return revokedTokens.has(jti);
};

module.exports = {
    users,
    normalizeEmail,
    findUserById,
    findUserByEmail,
    createUser,
    hasAdmin,
    getSafeUser,
    revokeToken,
    isTokenRevoked
};
