const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");

const { createStore, resetStoreForTests } = require("../db");
const { createDevMemoryStore } = require("../db/devMemoryStore");
const { createApp, configureJwtSecret } = require("../server");

const MINIMAL_VALID_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
  "hex"
);

const startTestServer = async (options = {}) => {
  const prevJwt = process.env.JWT_SECRET;
  const prevEnv = process.env.NODE_ENV;
  const prevDb = process.env.DATABASE_URL;

  delete process.env.DATABASE_URL;
  process.env.NODE_ENV = options.nodeEnv || "test";
  process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");

  const store = createDevMemoryStore();
  await store.init();
  resetStoreForTests(store);

  const adminEmail = "admin-test@example.com";
  const adminPassword = "AdminPassword!123";
  await store.createUser({
    name: "Test Admin",
    email: adminEmail,
    phone: "9000000001",
    passwordHash: await bcrypt.hash(adminPassword, 10),
    role: "admin"
  });

  const app = createApp({ disableRateLimit: true });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const cleanup = async () => {
    await new Promise((resolve) => server.close(resolve));
    resetStoreForTests(null);
    if (prevJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwt;
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDb;
  };

  return { baseUrl, adminEmail, adminPassword, store, cleanup };
};

const api = async (baseUrl, path, { method = "GET", body, token, cookie, headers = {} } = {}) => {
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const reqHeaders = {
    ...(!isFormData && body ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(cookie ? { Cookie: cookie } : {}),
    ...headers
  };

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: reqHeaders,
    body: isFormData ? body : body ? JSON.stringify(body) : undefined
  });

  const contentType = res.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await res.json()
    : await res.text();

  return { res, status: res.status, data };
};

test("Production safety guards refuse missing DATABASE_URL, weak JWT_SECRET, and setup-admin", async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevDb = process.env.DATABASE_URL;
  const prevJwt = process.env.JWT_SECRET;

  try {
    process.env.NODE_ENV = "production";
    delete process.env.DATABASE_URL;
    assert.throws(() => createStore(), /DATABASE_URL.*required in production/i);

    delete process.env.JWT_SECRET;
    assert.throws(() => configureJwtSecret(true), /JWT_SECRET.*required in production/i);

    process.env.JWT_SECRET = "too-short";
    assert.throws(() => configureJwtSecret(true), /at least 16 characters/i);
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDb;
    if (prevJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwt;
  }

  const ctx = await startTestServer({ nodeEnv: "production" });
  try {
    const setupRes = await api(ctx.baseUrl, "/auth/setup-admin", {
      method: "POST",
      body: {
        name: "Rogue Admin",
        email: "rogue@example.com",
        phone: "9111111111",
        password: "Password123!"
      }
    });
    assert.equal(setupRes.status, 403);
  } finally {
    await ctx.cleanup();
  }
});

test("Full RoadAssist MVP end-to-end API, security, photo upload, concurrency, and directory workflow", async () => {
  const ctx = await startTestServer();
  const { baseUrl, adminEmail, adminPassword } = ctx;

  try {
    // Health & Services
    const health = await api(baseUrl, "/health");
    assert.equal(health.status, 200);

    const healthDetails = await api(baseUrl, "/health?details=true");
    assert.equal(healthDetails.status, 200);
    assert.equal(healthDetails.data.service, "RoadAssist");
    assert.ok(!JSON.stringify(healthDetails.data).includes("password"));

    const services = await api(baseUrl, "/services");
    assert.equal(services.status, 200);
    assert.ok(services.data.includes("Puncture Repair"));
    assert.ok(services.data.includes("EV Charging"));
    assert.ok(services.data.includes("Towing Service"));

    // 1. Register Customer A (attempting mass-assignment role: "admin" must be ignored)
    const regA = await api(baseUrl, "/register", {
      method: "POST",
      body: {
        name: "Alice Rider",
        email: "alice@example.com",
        phone: "9876543210",
        password: "AlicePassword1!",
        role: "admin"
      }
    });
    assert.equal(regA.status, 201);

    // Duplicate email rejected
    const dupReg = await api(baseUrl, "/register", {
      method: "POST",
      body: {
        name: "Alice Clone",
        email: "alice@example.com",
        phone: "9876543210",
        password: "AlicePassword1!"
      }
    });
    assert.equal(dupReg.status, 409);

    // Register Customer B (will become Mechanic 1) and Customer C (rejected applicant)
    assert.equal(
      (await api(baseUrl, "/register", {
        method: "POST",
        body: {
          name: "Bob Mechanic",
          email: "bob@example.com",
          phone: "9876500001",
          password: "BobPassword1!"
        }
      })).status,
      201
    );
    assert.equal(
      (await api(baseUrl, "/register", {
        method: "POST",
        body: {
          name: "Charlie Applicant",
          email: "charlie@example.com",
          phone: "9876500002",
          password: "CharliePassword1!"
        }
      })).status,
      201
    );

    // Login Alice & verify role remained "customer" + HttpOnly cookie set
    const badLogin = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: "alice@example.com", password: "WrongPassword!" }
    });
    assert.equal(badLogin.status, 401);

    const loginAlice = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: "alice@example.com", password: "AlicePassword1!" }
    });
    assert.equal(loginAlice.status, 200);
    assert.equal(loginAlice.data.role, "customer");
    const aliceToken = loginAlice.data.token;
    const setCookieHeader = loginAlice.res.headers.get("set-cookie") || "";
    assert.match(setCookieHeader, /roadassist_session=/);
    assert.match(setCookieHeader, /HttpOnly/i);
    const aliceCookie = setCookieHeader.split(";")[0];

    // Cookie session persists on GET /me
    const meCookie = await api(baseUrl, "/me", { cookie: aliceCookie });
    assert.equal(meCookie.status, 200);
    assert.equal(meCookie.data.user.email, "alice@example.com");

    // Cookie CSRF check: missing X-Requested-With rejected on POST
    const csrfBlocked = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      cookie: aliceCookie,
      body: {
        customerName: "Alice Rider",
        phoneNumber: "9876543210",
        vehicleType: "Bike",
        vehicleNumber: "TN01AA1111",
        problemType: "Puncture Repair",
        problemDescription: "Flat rear tire",
        location: "Main Road"
      }
    });
    assert.equal(csrfBlocked.status, 403);

    // Invalid request validation checks
    const badPhoneReq = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      token: aliceToken,
      body: {
        customerName: "Alice Rider",
        phoneNumber: "123",
        vehicleType: "Bike",
        vehicleNumber: "TN01AA1111",
        problemType: "Puncture Repair",
        problemDescription: "Flat rear tire",
        location: "Main Road"
      }
    });
    assert.equal(badPhoneReq.status, 400);

    // Valid request with PNG photo upload (multipart/form-data)
    const form = new FormData();
    form.append("customerName", "Alice Rider");
    form.append("phoneNumber", "9876543210");
    form.append("vehicleType", "Bike");
    form.append("vehicleBrand", "Honda");
    form.append("vehicleModel", "Activa");
    form.append("vehicleNumber", "TN01AA1111");
    form.append("problemType", "Puncture Repair");
    form.append("problemDescription", "Flat rear tire near bus stop");
    form.append("priority", "Urgent");
    form.append("location", "Anna Salai");
    form.append("latitude", "13.0827");
    form.append("longitude", "80.2707");
    form.append("photo", new Blob([MINIMAL_VALID_PNG], { type: "image/png" }), "tire.png");

    const createReq1 = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      token: aliceToken,
      body: form
    });
    assert.equal(createReq1.status, 201);
    const req1Id = createReq1.data.request.id;
    assert.equal(createReq1.data.request.hasPhoto, true);

    // Spoofed PNG upload rejected by magic-bytes check
    const badForm = new FormData();
    badForm.append("customerName", "Alice Rider");
    badForm.append("phoneNumber", "9876543210");
    badForm.append("vehicleType", "Bike");
    badForm.append("vehicleNumber", "TN01AA1111");
    badForm.append("problemType", "Puncture Repair");
    badForm.append("problemDescription", "Bad photo test");
    badForm.append("location", "Anna Salai");
    badForm.append("photo", new Blob([Buffer.from("<script>alert(1)</script>")], { type: "image/png" }), "evil.png");

    const badPhotoRes = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      token: aliceToken,
      body: badForm
    });
    assert.equal(badPhotoRes.status, 400);

    // Second request for concurrent assignment & cancel tests
    const createReq2 = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      cookie: aliceCookie,
      headers: { "X-Requested-With": "RoadAssist" },
      body: {
        customerName: "Alice Rider",
        phoneNumber: "9876543210",
        vehicleType: "Car",
        vehicleBrand: "Hyundai",
        vehicleModel: "i20",
        vehicleNumber: "TN02BB2222",
        problemType: "Battery Support",
        problemDescription: "Battery dead in parking lot",
        priority: "Normal",
        location: "OMR Tech Park"
      }
    });
    assert.equal(createReq2.status, 201);
    const req2Id = createReq2.data.request.id;

    // Customer isolation: Bob cannot see Alice's requests or photo
    const bobLogin = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: "bob@example.com", password: "BobPassword1!" }
    });
    const bobToken = bobLogin.data.token;
    const bobReqs = await api(baseUrl, "/requests", { token: bobToken });
    assert.equal(bobReqs.data.length, 0);

    const bobPhotoDenied = await api(baseUrl, `/requests/${req1Id}/photo`, { token: bobToken });
    assert.equal(bobPhotoDenied.status, 403);

    const alicePhotoOk = await fetch(`${baseUrl}/requests/${req1Id}/photo`, {
      headers: { Authorization: `Bearer ${aliceToken}` }
    });
    assert.equal(alicePhotoOk.status, 200);
    assert.equal(alicePhotoOk.headers.get("x-content-type-options"), "nosniff");

    // 2. Mechanic Applications
    const bobApply = await api(baseUrl, "/apply-mechanic", {
      method: "POST",
      token: bobToken,
      body: {
        fullName: "Bob Mechanic",
        phoneNumber: "9876500001",
        email: "bob@example.com",
        workshopName: "Bob Quick Fix",
        experience: 6,
        specialization: "Bike Repair",
        address: "12 Workshop Lane"
      }
    });
    assert.equal(bobApply.status, 201);
    const bobAppId = bobApply.data.mechanic.id;

    // Duplicate application rejected
    const bobDupApply = await api(baseUrl, "/apply-mechanic", {
      method: "POST",
      token: bobToken,
      body: {
        fullName: "Bob Mechanic",
        phoneNumber: "9876500001",
        email: "bob@example.com",
        workshopName: "Bob Quick Fix",
        experience: 6,
        specialization: "Bike Repair",
        address: "12 Workshop Lane"
      }
    });
    assert.equal(bobDupApply.status, 409);

    const charlieLogin = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: "charlie@example.com", password: "CharliePassword1!" }
    });
    const charlieToken = charlieLogin.data.token;
    const charlieApply = await api(baseUrl, "/apply-mechanic", {
      method: "POST",
      token: charlieToken,
      body: {
        fullName: "Charlie Applicant",
        phoneNumber: "9876500002",
        email: "charlie@example.com",
        workshopName: "Charlie Garage",
        experience: 2,
        specialization: "Car Repair",
        address: "34 Side Street"
      }
    });
    assert.equal(charlieApply.status, 201);
    const charlieAppId = charlieApply.data.mechanic.id;

    // Customer cannot access admin routes
    assert.equal((await api(baseUrl, "/mechanic-applications", { token: bobToken })).status, 403);
    assert.equal((await api(baseUrl, `/approve-mechanic/${bobAppId}`, { method: "PUT", token: bobToken })).status, 403);

    // 3. Admin approves Bob and rejects Charlie
    const adminLogin = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: adminEmail, password: adminPassword }
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    const approveBob = await api(baseUrl, `/approve-mechanic/${bobAppId}`, {
      method: "PUT",
      token: adminToken
    });
    assert.equal(approveBob.status, 200);
    const bobMechanicId = approveBob.data.mechanic.mechanicId;

    // Live role promotion takes effect immediately on Bob's existing token
    const bobMe = await api(baseUrl, "/me", { token: bobToken });
    assert.equal(bobMe.data.user.role, "mechanic");

    const rejectCharlie = await api(baseUrl, `/reject-mechanic/${charlieAppId}`, {
      method: "PUT",
      token: adminToken,
      body: { reason: "Incomplete documents" }
    });
    assert.equal(rejectCharlie.status, 200);
    const charlieMe = await api(baseUrl, "/me", { token: charlieToken });
    assert.equal(charlieMe.data.user.role, "customer");

    // 4. Concurrent double-assignment race protection
    const [assignRace1, assignRace2] = await Promise.all([
      api(baseUrl, `/assign-request/${req1Id}`, {
        method: "PUT",
        token: adminToken,
        body: { mechanicId: bobMechanicId }
      }),
      api(baseUrl, `/assign-request/${req2Id}`, {
        method: "PUT",
        token: adminToken,
        body: { mechanicId: bobMechanicId }
      })
    ]);
    const statuses = [assignRace1.status, assignRace2.status].sort();
    assert.deepEqual(statuses, [200, 409]);

    const assignedReqId = assignRace1.status === 200 ? req1Id : req2Id;
    const unassignedReqId = assignedReqId === req1Id ? req2Id : req1Id;

    // Duplicate assignment on already assigned request rejected
    const dupAssign = await api(baseUrl, `/assign-request/${assignedReqId}`, {
      method: "PUT",
      token: adminToken,
      body: { mechanicId: bobMechanicId }
    });
    assert.equal(dupAssign.status, 409);

    // 5. Mechanic declines assignment -> returns to Pending & restores availability
    const declineRes = await api(baseUrl, `/decline-request/${assignedReqId}`, {
      method: "PUT",
      token: bobToken,
      body: { reason: "Out of spares" }
    });
    assert.equal(declineRes.status, 200);
    assert.equal(declineRes.data.request.status, "Pending");
    assert.equal(declineRes.data.request.assignedMechanicId, null);

    const approvedListAfterDecline = await api(baseUrl, "/approved-mechanics", { token: adminToken });
    assert.equal(approvedListAfterDecline.data[0].available, true);

    // 6. Full lifecycle: Assign -> Accept -> (reject invalid skip) -> Repairing -> Completed
    assert.equal(
      (await api(baseUrl, `/assign-request/${req1Id}`, {
        method: "PUT",
        token: adminToken,
        body: { mechanicId: bobMechanicId }
      })).status,
      200
    );
    assert.equal(
      (await api(baseUrl, `/accept-request/${req1Id}`, {
        method: "PUT",
        token: bobToken
      })).status,
      200
    );
    // Skip straight to Completed rejected
    assert.equal(
      (await api(baseUrl, `/update-status/${req1Id}`, {
        method: "PUT",
        token: bobToken,
        body: { status: "Completed" }
      })).status,
      400
    );
    assert.equal(
      (await api(baseUrl, `/update-status/${req1Id}`, {
        method: "PUT",
        token: bobToken,
        body: { status: "Repairing" }
      })).status,
      200
    );
    assert.equal(
      (await api(baseUrl, `/update-status/${req1Id}`, {
        method: "PUT",
        token: bobToken,
        body: { status: "Completed" }
      })).status,
      200
    );

    const bobProfileAfter = await api(baseUrl, "/approved-mechanics", { token: adminToken });
    assert.equal(bobProfileAfter.data[0].available, true);
    assert.equal(bobProfileAfter.data[0].totalJobs, 1);

    // 7. Customer cancels own assigned request -> mechanic released
    assert.equal(
      (await api(baseUrl, `/assign-request/${unassignedReqId}`, {
        method: "PUT",
        token: adminToken,
        body: { mechanicId: bobMechanicId }
      })).status,
      200
    );
    const cancelRes = await api(baseUrl, `/cancel-request/${unassignedReqId}`, {
      method: "PUT",
      token: aliceToken,
      body: { reason: "Got help locally" }
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.data.request.status, "Cancelled");
    const bobAvailAfterCancel = await api(baseUrl, "/approved-mechanics", { token: adminToken });
    assert.equal(bobAvailAfterCancel.data[0].available, true);

    // Admin delete request with photo cleans up cleanly
    const delRes = await api(baseUrl, `/delete-request/${req1Id}`, {
      method: "DELETE",
      token: adminToken
    });
    assert.equal(delRes.status, 200);

    // 8. Service Directory CRUD
    const publicDir = await api(baseUrl, "/directory");
    assert.equal(publicDir.status, 200);
    assert.ok(publicDir.data.some((entry) => entry.isDemo === true));

    assert.equal(
      (await api(baseUrl, "/admin/directory", {
        method: "POST",
        token: aliceToken,
        body: { name: "Blocked", category: "Fuel Station", address: "Nowhere" }
      })).status,
      403
    );

    const dirCreate = await api(baseUrl, "/admin/directory", {
      method: "POST",
      token: adminToken,
      body: {
        name: "Verified Garage",
        category: "Mechanic Workshop",
        address: "100 Main Road",
        phone: "9998887776",
        hours: "9 AM - 8 PM",
        isDemo: false,
        active: true
      }
    });
    assert.equal(dirCreate.status, 201);
    const entryId = dirCreate.data.entry.id;

    assert.equal(
      (await api(baseUrl, `/admin/directory/${entryId}`, {
        method: "PUT",
        token: adminToken,
        body: {
          name: "Verified Garage Updated",
          category: "Mechanic Workshop",
          address: "101 Main Road",
          isDemo: false,
          active: true
        }
      })).status,
      200
    );

    assert.equal(
      (await api(baseUrl, `/admin/directory/${entryId}`, {
        method: "DELETE",
        token: adminToken
      })).status,
      200
    );

    // 9. Logout revokes token immediately
    const logoutRes = await api(baseUrl, "/logout", {
      method: "POST",
      token: aliceToken
    });
    assert.equal(logoutRes.status, 200);
    const afterLogoutMe = await api(baseUrl, "/me", { token: aliceToken });
    assert.equal(afterLogoutMe.status, 401);
  } finally {
    await ctx.cleanup();
  }
});
