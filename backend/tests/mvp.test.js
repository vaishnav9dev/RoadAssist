const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const bcrypt = require("bcryptjs");

const { createStore, resetStoreForTests } = require("../db");
const { createDevMemoryStore } = require("../db/devMemoryStore");
const { createApp, configureJwtSecret, getSafeDevDbDiagnostic } = require("../server");
const {
  runSeed,
  DEFAULT_SERVICE_CATEGORIES,
  DEMO_DIRECTORY_ENTRIES
} = require("../prisma/seed");
const { diagnoseDatabaseConnectionError } = require("../db/prismaStore");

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

    process.env.JWT_SECRET = "a".repeat(31);
    assert.throws(() => configureJwtSecret(true), /at least 32 bytes/i);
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

    // Live approval enables mechanic capability while retaining customer role & access
    const bobMe = await api(baseUrl, "/me", { token: bobToken });
    assert.equal(bobMe.data.user.role, "customer");
    assert.equal(bobMe.data.user.isCustomer, true);
    assert.equal(bobMe.data.user.isMechanic, true);
    assert.equal(bobMe.data.user.isAdmin, false);
    assert.deepEqual(bobMe.data.user.capabilities, {
      customer: true,
      mechanic: true,
      admin: false
    });
    assert.equal(bobMe.data.user.mechanicStatus, "Approved");

    const rejectCharlie = await api(baseUrl, `/reject-mechanic/${charlieAppId}`, {
      method: "PUT",
      token: adminToken,
      body: { reason: "Incomplete documents" }
    });
    assert.equal(rejectCharlie.status, 200);
    const charlieMe = await api(baseUrl, "/me", { token: charlieToken });
    assert.equal(charlieMe.data.user.role, "customer");
    assert.equal(charlieMe.data.user.isCustomer, true);
    assert.equal(charlieMe.data.user.isMechanic, false);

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

test("Dual customer + mechanic capabilities, scoped lists, authorization isolation, and legacy mechanic compatibility", async () => {
  const ctx = await startTestServer();
  const { baseUrl, adminEmail, adminPassword, store } = ctx;

  try {
    // Admin login
    const adminLogin = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: adminEmail, password: adminPassword }
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    // 1. Register ordinary customer (Alice) and mechanic applicant (Bob)
    assert.equal(
      (await api(baseUrl, "/register", {
        method: "POST",
        body: {
          name: "Alice Customer",
          email: "alice-dual@example.com",
          phone: "9811111111",
          password: "AlicePassword1!"
        }
      })).status,
      201
    );
    assert.equal(
      (await api(baseUrl, "/register", {
        method: "POST",
        body: {
          name: "Bob Dual",
          email: "bob-dual@example.com",
          phone: "9822222222",
          password: "BobPassword1!"
        }
      })).status,
      201
    );

    const aliceToken = (
      await api(baseUrl, "/login", {
        method: "POST",
        body: { email: "alice-dual@example.com", password: "AlicePassword1!" }
      })
    ).data.token;
    const bobLogin = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: "bob-dual@example.com", password: "BobPassword1!" }
    });
    assert.equal(bobLogin.status, 200);
    assert.equal(bobLogin.data.isCustomer, true);
    assert.equal(bobLogin.data.isMechanic, false);
    const bobToken = bobLogin.data.token;

    // Alice creates two private requests (one with photo, one to remain unassigned)
    const aliceForm = new FormData();
    aliceForm.append("customerName", "Alice Customer");
    aliceForm.append("phoneNumber", "9811111111");
    aliceForm.append("vehicleType", "Car");
    aliceForm.append("vehicleNumber", "KA01AA1234");
    aliceForm.append("problemType", "Battery Support");
    aliceForm.append("problemDescription", "Car will not crank");
    aliceForm.append("location", "MG Road");
    aliceForm.append("photo", new Blob([MINIMAL_VALID_PNG], { type: "image/png" }), "battery.png");

    const aliceReqAssigned = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      token: aliceToken,
      body: aliceForm
    });
    assert.equal(aliceReqAssigned.status, 201);
    const assignedJobId = aliceReqAssigned.data.request.id;

    const aliceReqPrivate = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      token: aliceToken,
      body: {
        customerName: "Alice Customer",
        phoneNumber: "9811111111",
        vehicleType: "Car",
        vehicleNumber: "KA01BB5678",
        problemType: "Towing Service",
        problemDescription: "Clutch failed in basement",
        location: "Indiranagar"
      }
    });
    assert.equal(aliceReqPrivate.status, 201);
    const privateReqId = aliceReqPrivate.data.request.id;

    // 2. Bob submits mechanic application (now Pending)
    const bobApply = await api(baseUrl, "/apply-mechanic", {
      method: "POST",
      token: bobToken,
      body: {
        fullName: "Bob Dual",
        phoneNumber: "9822222222",
        email: "bob-dual@example.com",
        workshopName: "Bob Roadside Garage",
        experience: 5,
        specialization: "Car Repair",
        address: "45 Service Road"
      }
    });
    assert.equal(bobApply.status, 201);
    const bobAppId = bobApply.data.mechanic.id;

    // 3. Pending applicant retains customer access but cannot access mechanic jobs
    const bobPendingCustomerList = await api(baseUrl, "/requests?scope=customer", {
      token: bobToken
    });
    assert.equal(bobPendingCustomerList.status, 200);
    assert.equal(bobPendingCustomerList.data.length, 0);

    const bobPendingMechList = await api(baseUrl, "/requests?scope=mechanic", {
      token: bobToken
    });
    assert.equal(bobPendingMechList.status, 403);
    assert.equal(
      (await api(baseUrl, `/accept-request/${assignedJobId}`, { method: "PUT", token: bobToken })).status,
      403
    );
    assert.equal(
      (await api(baseUrl, `/decline-request/${assignedJobId}`, { method: "PUT", token: bobToken })).status,
      403
    );
    assert.equal(
      (await api(baseUrl, `/update-status/${assignedJobId}`, {
        method: "PUT",
        token: bobToken,
        body: { status: "Repairing" }
      })).status,
      403
    );

    // Invalid scope returns 400; non-admin scope=all returns 403
    assert.equal((await api(baseUrl, "/requests?scope=invalid", { token: bobToken })).status, 400);
    assert.equal((await api(baseUrl, "/requests?scope=all", { token: bobToken })).status, 403);

    // Ordinary customer (Alice) cannot access mechanic endpoints
    assert.equal((await api(baseUrl, "/requests?scope=mechanic", { token: aliceToken })).status, 403);
    assert.equal(
      (await api(baseUrl, `/accept-request/${assignedJobId}`, { method: "PUT", token: aliceToken })).status,
      403
    );

    // 4. Admin approves Bob (Bob keeps role "customer" AND gains mechanic capability)
    const approveBob = await api(baseUrl, `/approve-mechanic/${bobAppId}`, {
      method: "PUT",
      token: adminToken
    });
    assert.equal(approveBob.status, 200);
    const bobMechanicId = approveBob.data.mechanic.mechanicId;

    // 5. Bob can access both customer and mechanic capabilities on existing session
    const bobMe = await api(baseUrl, "/me", { token: bobToken });
    assert.equal(bobMe.status, 200);
    assert.equal(bobMe.data.user.role, "customer");
    assert.equal(bobMe.data.user.isCustomer, true);
    assert.equal(bobMe.data.user.isMechanic, true);
    assert.equal(bobMe.data.user.isAdmin, false);
    assert.equal(bobMe.data.user.mechanicId, bobMechanicId);

    // 6. Approved mechanic Bob can create his own customer assistance request
    const bobOwnReqRes = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      token: bobToken,
      body: {
        customerName: "Bob Dual",
        phoneNumber: "9822222222",
        vehicleType: "Bike",
        vehicleNumber: "KA05XY9999",
        problemType: "Puncture Repair",
        problemDescription: "Front tire flat on commute",
        location: "Koramangala"
      }
    });
    assert.equal(bobOwnReqRes.status, 201);
    const bobOwnReqId = bobOwnReqRes.data.request.id;

    // Admin assigns Alice's job to Bob (leaves privateReqId unassigned)
    assert.equal(
      (await api(baseUrl, `/assign-request/${assignedJobId}`, {
        method: "PUT",
        token: adminToken,
        body: { mechanicId: bobMechanicId }
      })).status,
      200
    );

    // 7 & 8. Scoped lists remain strictly separated
    const bobCustomerRequests = await api(baseUrl, "/requests?scope=customer", {
      token: bobToken
    });
    assert.equal(bobCustomerRequests.status, 200);
    assert.deepEqual(
      bobCustomerRequests.data.map((r) => r.id),
      [bobOwnReqId]
    );

    const bobMechanicJobs = await api(baseUrl, "/requests?scope=mechanic", {
      token: bobToken
    });
    assert.equal(bobMechanicJobs.status, 200);
    assert.deepEqual(
      bobMechanicJobs.data.map((r) => r.id),
      [assignedJobId]
    );

    // 9 & 10. Approved mechanic cannot access another customer's unassigned request/photo or mutate it
    assert.equal(
      (await api(baseUrl, `/requests/${privateReqId}`, { token: bobToken })).status,
      403
    );
    assert.equal(
      (await api(baseUrl, `/requests/${privateReqId}/photo`, { token: bobToken })).status,
      403
    );
    assert.equal(
      (await api(baseUrl, `/accept-request/${privateReqId}`, { method: "PUT", token: bobToken })).status,
      403
    );
    assert.equal(
      (await api(baseUrl, `/decline-request/${privateReqId}`, { method: "PUT", token: bobToken })).status,
      403
    );
    assert.equal(
      (await api(baseUrl, `/update-status/${privateReqId}`, {
        method: "PUT",
        token: bobToken,
        body: { status: "Repairing" }
      })).status,
      403
    );
    assert.equal(
      (await api(baseUrl, `/cancel-request/${assignedJobId}`, { method: "PUT", token: bobToken })).status,
      403
    );

    // Bob can read the assigned job's photo and cancel his OWN customer request
    assert.equal(
      (await api(baseUrl, `/requests/${assignedJobId}/photo`, { token: bobToken })).status,
      200
    );
    const bobCancelOwn = await api(baseUrl, `/cancel-request/${bobOwnReqId}`, {
      method: "PUT",
      token: bobToken,
      body: { reason: "Fixed myself" }
    });
    assert.equal(bobCancelOwn.status, 200);
    assert.equal(bobCancelOwn.data.request.cancelledByRole, "customer");

    // 11 & 12. Admin permissions remain isolated
    assert.equal(
      (await api(baseUrl, "/request-mechanic", {
        method: "POST",
        token: adminToken,
        body: {
          customerName: "Admin",
          phoneNumber: "9000000001",
          vehicleType: "Car",
          vehicleNumber: "KA00AD0001",
          problemType: "Battery Support",
          problemDescription: "Should be blocked",
          location: "HQ"
        }
      })).status,
      403
    );
    assert.equal(
      (await api(baseUrl, "/apply-mechanic", {
        method: "POST",
        token: adminToken,
        body: {
          fullName: "Admin",
          phoneNumber: "9000000001",
          email: adminEmail,
          workshopName: "Admin Workshop",
          experience: 1,
          specialization: "Car Repair",
          address: "HQ"
        }
      })).status,
      403
    );
    assert.equal((await api(baseUrl, "/requests?scope=mechanic", { token: adminToken })).status, 403);
    assert.equal(
      (await api(baseUrl, `/accept-request/${assignedJobId}`, { method: "PUT", token: adminToken })).status,
      403
    );
    assert.equal((await api(baseUrl, "/requests", { token: adminToken })).status, 200);
    assert.equal((await api(baseUrl, "/mechanic-applications", { token: bobToken })).status, 403);

    // 13. Legacy approved mechanic account (users.role === 'mechanic') retains dual capability
    const legacyUser = await store.createUser({
      name: "Legacy Mechanic",
      email: "legacy-mech@example.com",
      phone: "9833333333",
      passwordHash: await bcrypt.hash("LegacyPassword1!", 10),
      role: "customer"
    });
    const legacyApp = await store.applyMechanic(legacyUser, {
      fullName: "Legacy Mechanic",
      phoneNumber: "9833333333",
      email: "legacy-mech@example.com",
      workshopName: "Legacy Garage",
      experience: 10,
      specialization: "Towing Service",
      address: "99 Old Highway",
      latitude: null,
      longitude: null
    });
    const legacyApproved = await store.approveMechanic(legacyApp.id, 1);
    // Simulate pre-fix DB state where approval overwrote users.role to "mechanic"
    const storedLegacy = await store.findUserById(legacyUser.id);
    storedLegacy.role = "mechanic";

    const legacyLogin = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: "legacy-mech@example.com", password: "LegacyPassword1!" }
    });
    assert.equal(legacyLogin.status, 200);
    assert.equal(legacyLogin.data.role, "mechanic");
    assert.equal(legacyLogin.data.isCustomer, true);
    assert.equal(legacyLogin.data.isMechanic, true);
    assert.equal(legacyLogin.data.mechanicId, legacyApproved.mechanicId);
    const legacyToken = legacyLogin.data.token;

    // Legacy mechanic can submit and view their own customer request
    const legacyCustReq = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      token: legacyToken,
      body: {
        customerName: "Legacy Mechanic",
        phoneNumber: "9833333333",
        vehicleType: "Car",
        vehicleNumber: "KA09LG0001",
        problemType: "Fuel Delivery",
        problemDescription: "Out of petrol",
        location: "Ring Road"
      }
    });
    assert.equal(legacyCustReq.status, 201);
    const legacyCustList = await api(baseUrl, "/requests?scope=customer", { token: legacyToken });
    assert.deepEqual(
      legacyCustList.data.map((r) => r.id),
      [legacyCustReq.data.request.id]
    );

    // Admin assigns privateReqId to legacy mechanic -> appears ONLY in mechanic scope
    assert.equal(
      (await api(baseUrl, `/assign-request/${privateReqId}`, {
        method: "PUT",
        token: adminToken,
        body: { mechanicId: legacyApproved.mechanicId }
      })).status,
      200
    );
    const legacyMechList = await api(baseUrl, "/requests?scope=mechanic", { token: legacyToken });
    assert.deepEqual(
      legacyMechList.data.map((r) => r.id),
      [privateReqId]
    );

    // Legacy mechanic can still accept their assigned job and log out securely
    assert.equal(
      (await api(baseUrl, `/accept-request/${privateReqId}`, { method: "PUT", token: legacyToken })).status,
      200
    );
    assert.equal((await api(baseUrl, "/logout", { method: "POST", token: legacyToken })).status, 200);
    assert.equal((await api(baseUrl, "/me", { token: legacyToken })).status, 401);
  } finally {
    await ctx.cleanup();
  }
});

test("Seed script skips demo directory entries in production, preserves dev seeding, and keeps admin seeding idempotent", async () => {
  const createMockPrisma = ({ existingDirectoryCount = 0, existingUser = null } = {}) => {
    const upsertedCategories = [];
    const createdDirectories = [];
    const createdUsers = [];
    const updatedUsers = [];

    return {
      upsertedCategories,
      createdDirectories,
      createdUsers,
      updatedUsers,
      prisma: {
        serviceCategory: {
          upsert: async (args) => {
            upsertedCategories.push(args);
            return args.create;
          }
        },
        directoryEntry: {
          count: async () => existingDirectoryCount,
          create: async (args) => {
            createdDirectories.push(args.data);
            return args.data;
          }
        },
        user: {
          findUnique: async ({ where }) =>
            existingUser && existingUser.email === where.email ? existingUser : null,
          create: async (args) => {
            createdUsers.push(args.data);
            return args.data;
          },
          update: async (args) => {
            updatedUsers.push(args);
            return args;
          }
        }
      }
    };
  };

  const silentLogger = () => {
    const logs = [];
    const warns = [];
    return {
      logs,
      warns,
      logger: {
        log: (msg) => logs.push(msg),
        warn: (msg) => warns.push(msg)
      }
    };
  };

  // 1. Production with empty directory table: upserts all 5 categories, inserts ZERO demo entries
  const prodMock = createMockPrisma({ existingDirectoryCount: 0 });
  const prodLog = silentLogger();
  await runSeed({
    prisma: prodMock.prisma,
    env: { NODE_ENV: "production" },
    logger: prodLog.logger
  });
  assert.equal(prodMock.upsertedCategories.length, 5);
  assert.deepEqual(
    prodMock.upsertedCategories.map((c) => c.where.slug),
    DEFAULT_SERVICE_CATEGORIES.map((c) => c.slug)
  );
  assert.equal(prodMock.createdDirectories.length, 0);
  assert.ok(prodLog.logs.some((msg) => /skipping demo directory seed in production/i.test(msg)));

  // 1b. Production check normalizes whitespace and casing
  const prodVariantMock = createMockPrisma({ existingDirectoryCount: 0 });
  await runSeed({
    prisma: prodVariantMock.prisma,
    env: { NODE_ENV: " Production " },
    logger: silentLogger().logger
  });
  assert.equal(prodVariantMock.upsertedCategories.length, 5);
  assert.equal(prodVariantMock.createdDirectories.length, 0);

  // 2. Development with empty directory table: upserts all 5 categories AND inserts 3 demo entries
  const devMock = createMockPrisma({ existingDirectoryCount: 0 });
  await runSeed({
    prisma: devMock.prisma,
    env: { NODE_ENV: "development" },
    logger: silentLogger().logger
  });
  assert.equal(devMock.upsertedCategories.length, 5);
  assert.equal(devMock.createdDirectories.length, DEMO_DIRECTORY_ENTRIES.length);
  assert.equal(devMock.createdDirectories.length, 3);
  assert.ok(devMock.createdDirectories.every((entry) => entry.isDemo === true));

  // 3. Development with existing directory entries: does not duplicate demo entries
  const devPopulatedMock = createMockPrisma({ existingDirectoryCount: 2 });
  await runSeed({
    prisma: devPopulatedMock.prisma,
    env: { NODE_ENV: "development" },
    logger: silentLogger().logger
  });
  assert.equal(devPopulatedMock.upsertedCategories.length, 5);
  assert.equal(devPopulatedMock.createdDirectories.length, 0);

  // 4. Env-driven admin creation hashes password and uses role "admin"
  const adminCreateMock = createMockPrisma({ existingDirectoryCount: 0 });
  await runSeed({
    prisma: adminCreateMock.prisma,
    env: {
      NODE_ENV: "production",
      ADMIN_EMAIL: "Owner@Example.com ",
      ADMIN_PASSWORD: "StrongPassword123!",
      ADMIN_NAME: "Site Admin",
      ADMIN_PHONE: "9876543210"
    },
    logger: silentLogger().logger
  });
  assert.equal(adminCreateMock.createdUsers.length, 1);
  assert.equal(adminCreateMock.createdUsers[0].email, "owner@example.com");
  assert.equal(adminCreateMock.createdUsers[0].role, "admin");
  assert.notEqual(adminCreateMock.createdUsers[0].passwordHash, "StrongPassword123!");
  assert.equal(
    await bcrypt.compare("StrongPassword123!", adminCreateMock.createdUsers[0].passwordHash),
    true
  );
  assert.equal(adminCreateMock.createdDirectories.length, 0);

  // 5. Existing admin account is untouched (idempotent — password never overwritten)
  const existingAdminMock = createMockPrisma({
    existingUser: {
      id: 1,
      email: "owner@example.com",
      role: "admin",
      passwordHash: "original-hash"
    }
  });
  await runSeed({
    prisma: existingAdminMock.prisma,
    env: {
      NODE_ENV: "production",
      ADMIN_EMAIL: "owner@example.com",
      ADMIN_PASSWORD: "DifferentPassword456!"
    },
    logger: silentLogger().logger
  });
  assert.equal(existingAdminMock.createdUsers.length, 0);
  assert.equal(existingAdminMock.updatedUsers.length, 0);

  // 6. Existing non-admin account is NEVER promoted or modified
  const existingCustomerMock = createMockPrisma({
    existingUser: {
      id: 2,
      email: "customer@example.com",
      role: "customer",
      passwordHash: "customer-hash"
    }
  });
  const customerWarnLog = silentLogger();
  await runSeed({
    prisma: existingCustomerMock.prisma,
    env: {
      NODE_ENV: "production",
      ADMIN_EMAIL: "customer@example.com",
      ADMIN_PASSWORD: "AttemptedAdminPassword!"
    },
    logger: customerWarnLog.logger
  });
  assert.equal(existingCustomerMock.createdUsers.length, 0);
  assert.equal(existingCustomerMock.updatedUsers.length, 0);
  assert.ok(customerWarnLog.warns.some((msg) => /refusing to elevate/i.test(msg)));

  // 7. Invalid admin email or short password skips admin creation safely
  const invalidAdminMock = createMockPrisma();
  const invalidAdminLog = silentLogger();
  await runSeed({
    prisma: invalidAdminMock.prisma,
    env: {
      NODE_ENV: "production",
      ADMIN_EMAIL: "not-an-email",
      ADMIN_PASSWORD: "ValidPassword123!"
    },
    logger: invalidAdminLog.logger
  });
  assert.equal(invalidAdminMock.createdUsers.length, 0);
  assert.ok(invalidAdminLog.warns.some((msg) => /ADMIN_EMAIL is invalid/i.test(msg)));

  const shortPasswordMock = createMockPrisma();
  const shortPasswordLog = silentLogger();
  await runSeed({
    prisma: shortPasswordMock.prisma,
    env: {
      NODE_ENV: "production",
      ADMIN_EMAIL: "admin@example.com",
      ADMIN_PASSWORD: "short"
    },
    logger: shortPasswordLog.logger
  });
  assert.equal(shortPasswordMock.createdUsers.length, 0);
  assert.ok(shortPasswordLog.warns.some((msg) => /at least 8 characters/i.test(msg)));
});

test("DATABASE_URL connection diagnostics detect common Supabase formatting issues without leaking secrets", () => {
  const unencodedAt = diagnoseDatabaseConnectionError(
    "postgresql://postgres.ref:sec@ret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres",
    {
      errorCode: "P1000",
      message:
        "Authentication failed against database server at postgresql://postgres.ref:sec@ret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
    }
  );
  assert.match(unencodedAt, /%40/);
  assert.match(unencodedAt, /\[REDACTED\]/);
  assert.ok(!unencodedAt.includes("sec@ret"));

  const plainUser = diagnoseDatabaseConnectionError(
    "postgresql://postgres:plainpass@aws-0-ap-south-1.pooler.supabase.com:5432/postgres",
    { errorCode: "P1000", message: "Authentication failed" }
  );
  assert.match(plainUser, /postgres\.<PROJECT_REF>/);
  assert.match(plainUser, /sslmode=require/);
  assert.ok(!plainUser.includes("plainpass"));

  const prefixed = diagnoseDatabaseConnectionError(
    '"DATABASE_URL=postgresql://postgres.ref:pass@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?schema=public&sslmode=require"',
    new Error("Invalid URL")
  );
  assert.match(prefixed, /surrounding quotes/i);
  assert.ok(!prefixed.includes(":pass@"));
});

test("Degraded dev startup mode returns 200 liveness on /health, 503 on /health?details=true and APIs, and production remains strict", async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevDb = process.env.DATABASE_URL;
  const prevJwt = process.env.JWT_SECRET;

  try {
    // Development mode: plain GET /health is process-liveness (200) without claiming DB connected
    process.env.NODE_ENV = "development";
    const devApp = createApp({
      disableRateLimit: true,
      dbStartupError: new Error("Authentication failed for postgresql://secret:pass@host/db")
    });
    const devServer = await new Promise((resolve) => {
      const s = devApp.listen(0, "127.0.0.1", () => resolve(s));
    });
    const devUrl = `http://127.0.0.1:${devServer.address().port}`;

    try {
      const livenessRes = await api(devUrl, "/health");
      assert.equal(livenessRes.status, 200);
      assert.match(livenessRes.data, /Database Unavailable/i);
      assert.ok(!/connected/i.test(livenessRes.data));
      assert.ok(!/secret:pass/i.test(livenessRes.data));

      const healthDetails = await api(devUrl, "/health?details=true");
      assert.equal(healthDetails.status, 503);
      assert.equal(healthDetails.data.database, "unavailable");
      assert.equal(healthDetails.data.errorCode, "P1000");
      assert.equal(
        healthDetails.data.message,
        "Authentication failed against the PostgreSQL server."
      );
      assert.ok(!JSON.stringify(healthDetails.data).includes("secret:pass"));
      assert.ok(!JSON.stringify(healthDetails.data).includes("postgresql://"));

      const servicesRes = await api(devUrl, "/services");
      assert.equal(servicesRes.status, 503);
      assert.equal(servicesRes.data.database, "unavailable");

      const loginRes = await api(devUrl, "/login", {
        method: "POST",
        body: { email: "a@b.com", password: "Password123!" }
      });
      assert.equal(loginRes.status, 503);

      const htmlRes = await fetch(`${devUrl}/`, { headers: { Accept: "text/html" } });
      assert.equal(htmlRes.status, 200);
    } finally {
      await new Promise((resolve) => devServer.close(resolve));
    }

    // Production mode: both /health and /health?details=true stay strictly 503 with zero diagnostic leakage
    process.env.NODE_ENV = "production";
    const prodApp = createApp({
      disableRateLimit: true,
      dbStartupError: Object.assign(
        new Error("Authentication failed for postgresql://admin:secretpw@host/db"),
        { code: "P1000" }
      )
    });
    const prodServer = await new Promise((resolve) => {
      const s = prodApp.listen(0, "127.0.0.1", () => resolve(s));
    });
    const prodUrl = `http://127.0.0.1:${prodServer.address().port}`;

    try {
      const prodHealth = await api(prodUrl, "/health");
      assert.equal(prodHealth.status, 503);
      assert.equal(prodHealth.data.database, "unavailable");
      assert.equal(prodHealth.data.errorCode, undefined);
      assert.equal(prodHealth.data.message, undefined);

      const prodDetails = await api(prodUrl, "/health?details=true");
      assert.equal(prodDetails.status, 503);
      assert.equal(prodDetails.data.database, "unavailable");
      assert.equal(prodDetails.data.errorCode, undefined);
      assert.equal(prodDetails.data.message, undefined);
      assert.ok(!JSON.stringify(prodDetails.data).includes("secretpw"));
    } finally {
      await new Promise((resolve) => prodServer.close(resolve));
    }

    // Production startup still fails fast even when allowDegradedDev is passed
    delete process.env.DATABASE_URL;
    delete process.env.JWT_SECRET;
    const { initializeApplication } = require("../server");
    await assert.rejects(
      () => initializeApplication({ allowDegradedDev: true }),
      /Missing or invalid required production environment variable/i
    );
  } finally {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDb;
    if (prevJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwt;
  }
});

test("Safe dev Prisma diagnostics classify P1000, P1001, P2021, and UNKNOWN without exposing raw messages or secrets", () => {
  const p1000 = getSafeDevDbDiagnostic({
    code: "P1000",
    message: "postgresql://postgres.ref:SuperSecret@host:5432/postgres\nError: stack trace"
  });
  assert.deepEqual(p1000, {
    errorCode: "P1000",
    message: "Authentication failed against the PostgreSQL server."
  });

  const p1001 = getSafeDevDbDiagnostic({
    errorCode: "P1001",
    message: "Can't reach database server at secret.host:5432"
  });
  assert.deepEqual(p1001, {
    errorCode: "P1001",
    message: "Database server could not be reached."
  });

  const p2021 = getSafeDevDbDiagnostic({
    code: "P2021",
    message: "The table `public.service_categories` does not exist in the current database."
  });
  assert.deepEqual(p2021, {
    errorCode: "P2021",
    message: "Required database table does not exist (run database migrations)."
  });

  const unknown = getSafeDevDbDiagnostic({
    message: "FATAL token=abc123 password=xyz user=postgres.secret\n at /app/secret.js:1"
  });
  assert.deepEqual(unknown, {
    errorCode: "UNKNOWN",
    message: "Unclassified database initialization error."
  });
  assert.ok(!JSON.stringify(unknown).includes("abc123"));
  assert.ok(!JSON.stringify(unknown).includes("xyz"));
});

test("Assigning a dual-capability mechanic to their own request is rejected with no side effects while eligible and busy rules hold", async () => {
  const ctx = await startTestServer();
  const { baseUrl, adminEmail, adminPassword } = ctx;

  try {
    const adminLogin = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: adminEmail, password: adminPassword }
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.data.token;

    // Register two users who will both become approved dual-capability mechanics
    assert.equal(
      (await api(baseUrl, "/register", {
        method: "POST",
        body: {
          name: "Self Mech",
          email: "self-mech@example.com",
          phone: "9700000001",
          password: "SelfPassword1!"
        }
      })).status,
      201
    );
    assert.equal(
      (await api(baseUrl, "/register", {
        method: "POST",
        body: {
          name: "Other Mech",
          email: "other-mech@example.com",
          phone: "9700000002",
          password: "OtherPassword1!"
        }
      })).status,
      201
    );

    const selfToken = (
      await api(baseUrl, "/login", {
        method: "POST",
        body: { email: "self-mech@example.com", password: "SelfPassword1!" }
      })
    ).data.token;
    const otherToken = (
      await api(baseUrl, "/login", {
        method: "POST",
        body: { email: "other-mech@example.com", password: "OtherPassword1!" }
      })
    ).data.token;

    const selfApply = await api(baseUrl, "/apply-mechanic", {
      method: "POST",
      token: selfToken,
      body: {
        fullName: "Self Mech",
        phoneNumber: "9700000001",
        email: "self-mech@example.com",
        workshopName: "Self Garage",
        experience: 4,
        specialization: "Car Repair",
        address: "10 Test Road"
      }
    });
    assert.equal(selfApply.status, 201);

    const otherApply = await api(baseUrl, "/apply-mechanic", {
      method: "POST",
      token: otherToken,
      body: {
        fullName: "Other Mech",
        phoneNumber: "9700000002",
        email: "other-mech@example.com",
        workshopName: "Other Garage",
        experience: 5,
        specialization: "Car Repair",
        address: "20 Test Road"
      }
    });
    assert.equal(otherApply.status, 201);

    const selfApprove = await api(baseUrl, `/approve-mechanic/${selfApply.data.mechanic.id}`, {
      method: "PUT",
      token: adminToken
    });
    assert.equal(selfApprove.status, 200);
    const selfMechanicId = selfApprove.data.mechanic.mechanicId;

    const otherApprove = await api(baseUrl, `/approve-mechanic/${otherApply.data.mechanic.id}`, {
      method: "PUT",
      token: adminToken
    });
    assert.equal(otherApprove.status, 200);
    const otherMechanicId = otherApprove.data.mechanic.mechanicId;

    // Self Mech submits their own customer request + a second request for busy-check
    const ownReqRes = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      token: selfToken,
      body: {
        customerName: "Self Mech",
        phoneNumber: "9700000001",
        vehicleType: "Car",
        vehicleNumber: "MH12SF0001",
        problemType: "Puncture Repair",
        problemDescription: "Rear tyre flat on own car",
        location: "Self Location"
      }
    });
    assert.equal(ownReqRes.status, 201);
    const ownReqId = ownReqRes.data.request.id;

    const secondReqRes = await api(baseUrl, "/request-mechanic", {
      method: "POST",
      token: selfToken,
      body: {
        customerName: "Self Mech",
        phoneNumber: "9700000001",
        vehicleType: "Bike",
        vehicleNumber: "MH12SF0002",
        problemType: "Battery Support",
        problemDescription: "Battery dead on second vehicle",
        location: "Second Location"
      }
    });
    assert.equal(secondReqRes.status, 201);
    const secondReqId = secondReqRes.data.request.id;

    // Mechanic attempting to self-assign directly is blocked by admin authorization (403)
    const mechanicSelfAssign = await api(baseUrl, `/assign-request/${ownReqId}`, {
      method: "PUT",
      token: selfToken,
      body: { mechanicId: selfMechanicId }
    });
    assert.equal(mechanicSelfAssign.status, 403);

    // Admin attempting to assign mechanic to their own request is rejected (409)
    const adminSelfAssign = await api(baseUrl, `/assign-request/${ownReqId}`, {
      method: "PUT",
      token: adminToken,
      body: { mechanicId: selfMechanicId }
    });
    assert.equal(adminSelfAssign.status, 409);
    assert.match(adminSelfAssign.data.message, /cannot be assigned to their own/i);

    // Verify ZERO side effects on request, history, mechanic availability, or active jobs
    const reqAfterReject = await api(baseUrl, `/requests/${ownReqId}`, { token: adminToken });
    assert.equal(reqAfterReject.status, 200);
    assert.equal(reqAfterReject.data.request.status, "Pending");
    assert.equal(reqAfterReject.data.request.assignedMechanicId, null);
    assert.equal(reqAfterReject.data.request.assignedAt, null);
    assert.deepEqual(reqAfterReject.data.request.history, []);

    const mechanicsAfterReject = await api(baseUrl, "/approved-mechanics", { token: adminToken });
    assert.equal(mechanicsAfterReject.status, 200);
    const selfMechAfterReject = mechanicsAfterReject.data.find((m) => m.id === selfMechanicId);
    assert.equal(selfMechAfterReject.available, true);
    assert.equal(selfMechAfterReject.activeJobs, 0);
    assert.equal(selfMechAfterReject.totalJobs, 0);

    // Admin assigning another eligible mechanic succeeds
    const validAssign = await api(baseUrl, `/assign-request/${ownReqId}`, {
      method: "PUT",
      token: adminToken,
      body: { mechanicId: otherMechanicId }
    });
    assert.equal(validAssign.status, 200);
    assert.equal(validAssign.data.request.status, "Assigned");
    assert.equal(validAssign.data.request.assignedMechanicId, otherMechanicId);

    const mechanicsAfterAssign = await api(baseUrl, "/approved-mechanics", { token: adminToken });
    const otherMechBusy = mechanicsAfterAssign.data.find((m) => m.id === otherMechanicId);
    assert.equal(otherMechBusy.available, false);
    assert.equal(otherMechBusy.activeJobs, 1);

    // Existing busy/unavailable mechanic restriction still returns 409
    const busyAssign = await api(baseUrl, `/assign-request/${secondReqId}`, {
      method: "PUT",
      token: adminToken,
      body: { mechanicId: otherMechanicId }
    });
    assert.equal(busyAssign.status, 409);
    assert.match(busyAssign.data.message, /currently unavailable/i);
  } finally {
    await ctx.cleanup();
  }
});

test("Supabase Storage adapter handles private upload, authorized read, delete, validation, auth isolation, and sanitized errors (mocked)", async () => {
  const {
    MAX_PHOTO_BYTES,
    DEFAULT_SUPABASE_BUCKET,
    saveVehiclePhoto,
    readVehiclePhoto,
    deleteVehiclePhoto,
    getStorageProvider,
    setSupabaseClientFactoryForTests
  } = require("../services/storageService");

  const prevProvider = process.env.STORAGE_PROVIDER;
  const prevSupaUrl = process.env.SUPABASE_URL;
  const prevSupaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevBucket = process.env.SUPABASE_STORAGE_BUCKET;

  const mockBuckets = new Map();
  const calls = { upload: [], download: [], remove: [] };
  const fakeSecret = "supa-service-role-secret-do-not-leak";
  let removeError = null;

  const ensureBucket = (bucketName) => {
    if (!mockBuckets.has(bucketName)) mockBuckets.set(bucketName, new Map());
    return mockBuckets.get(bucketName);
  };

  setSupabaseClientFactoryForTests(() => ({
    storage: {
      from: (bucketName) => ({
        upload: async (key, buffer, options) => {
          calls.upload.push({ bucketName, key, size: buffer.length, options });
          const bucket = ensureBucket(bucketName);
          if (options?.upsert === false && bucket.has(key)) {
            return { data: null, error: { statusCode: 409, message: "already exists" } };
          }
          bucket.set(key, Buffer.from(buffer));
          return { data: { path: key }, error: null };
        },
        download: async (key) => {
          calls.download.push({ bucketName, key });
          const bucket = ensureBucket(bucketName);
          if (!bucket.has(key)) {
            return { data: null, error: { statusCode: 404, message: "Object not found" } };
          }
          return { data: new Blob([bucket.get(key)]), error: null };
        },
        remove: async (keys) => {
          calls.remove.push({ bucketName, keys });
          if (removeError) {
            return { data: null, error: removeError };
          }
          const bucket = ensureBucket(bucketName);
          for (const key of keys) bucket.delete(key);
          return { data: keys.map((name) => ({ name })), error: null };
        }
      })
    }
  }));

  const restoreEnv = () => {
    setSupabaseClientFactoryForTests(null);
    if (prevProvider === undefined) delete process.env.STORAGE_PROVIDER;
    else process.env.STORAGE_PROVIDER = prevProvider;
    if (prevSupaUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevSupaUrl;
    if (prevSupaKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupaKey;
    if (prevBucket === undefined) delete process.env.SUPABASE_STORAGE_BUCKET;
    else process.env.SUPABASE_STORAGE_BUCKET = prevBucket;
  };

  try {
    // 1. Invalid provider & missing/invalid Supabase configuration fail with sanitized 503
    process.env.STORAGE_PROVIDER = "unknown-provider";
    assert.throws(
      () => getStorageProvider(),
      (err) => err.status === 503 && /Unsupported photo storage provider/i.test(err.message)
    );

    process.env.STORAGE_PROVIDER = "supabase";
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    await assert.rejects(
      () => saveVehiclePhoto({
        buffer: MINIMAL_VALID_PNG,
        mimeType: "image/png",
        extension: ".png",
        sizeBytes: MINIMAL_VALID_PNG.length,
        originalName: "test.png"
      }),
      (err) => err.status === 503 && /temporarily unavailable during beta/i.test(err.message)
    );

    process.env.SUPABASE_URL = "http://insecure.example.com";
    process.env.SUPABASE_SERVICE_ROLE_KEY = fakeSecret;
    await assert.rejects(
      () => saveVehiclePhoto({
        buffer: MINIMAL_VALID_PNG,
        mimeType: "image/png",
        extension: ".png",
        sizeBytes: MINIMAL_VALID_PNG.length,
        originalName: "test.png"
      }),
      (err) => err.status === 503 && !err.message.includes(fakeSecret)
    );

    // 2. End-to-end API flow using mocked private Supabase Storage bucket
    process.env.SUPABASE_URL = "https://mock-project.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = fakeSecret;
    delete process.env.SUPABASE_STORAGE_BUCKET;

    const ctx = await startTestServer();
    try {
      const { baseUrl, adminEmail, adminPassword } = ctx;
      const adminToken = (
        await api(baseUrl, "/login", {
          method: "POST",
          body: { email: adminEmail, password: adminPassword }
        })
      ).data.token;

      await api(baseUrl, "/register", {
        method: "POST",
        body: { name: "Owner User", email: "photo-owner@example.com", phone: "9500000001", password: "OwnerPassword1!" }
      });
      await api(baseUrl, "/register", {
        method: "POST",
        body: { name: "Other User", email: "photo-other@example.com", phone: "9500000002", password: "OtherPassword1!" }
      });

      const ownerToken = (
        await api(baseUrl, "/login", {
          method: "POST",
          body: { email: "photo-owner@example.com", password: "OwnerPassword1!" }
        })
      ).data.token;
      const otherToken = (
        await api(baseUrl, "/login", {
          method: "POST",
          body: { email: "photo-other@example.com", password: "OtherPassword1!" }
        })
      ).data.token;

      // Invalid file type rejected before upload
      const badTypeForm = new FormData();
      badTypeForm.append("customerName", "Owner User");
      badTypeForm.append("phoneNumber", "9500000001");
      badTypeForm.append("vehicleType", "Car");
      badTypeForm.append("vehicleNumber", "MH01PH0001");
      badTypeForm.append("problemType", "Puncture Repair");
      badTypeForm.append("problemDescription", "Bad mime test");
      badTypeForm.append("location", "Test Location");
      badTypeForm.append("photo", new Blob([Buffer.from("not an image")], { type: "text/plain" }), "note.txt");
      assert.equal(
        (await api(baseUrl, "/request-mechanic", { method: "POST", token: ownerToken, body: badTypeForm })).status,
        400
      );
      assert.equal(calls.upload.length, 0);

      // Oversized file (> 5 MB) rejected before upload
      const hugeForm = new FormData();
      hugeForm.append("customerName", "Owner User");
      hugeForm.append("phoneNumber", "9500000001");
      hugeForm.append("vehicleType", "Car");
      hugeForm.append("vehicleNumber", "MH01PH0002");
      hugeForm.append("problemType", "Puncture Repair");
      hugeForm.append("problemDescription", "Oversized file test");
      hugeForm.append("location", "Test Location");
      const oversizedBuf = Buffer.concat([MINIMAL_VALID_PNG, Buffer.alloc(MAX_PHOTO_BYTES + 16)]);
      hugeForm.append("photo", new Blob([oversizedBuf], { type: "image/png" }), "huge.png");
      assert.equal(
        (await api(baseUrl, "/request-mechanic", { method: "POST", token: ownerToken, body: hugeForm })).status,
        400
      );
      assert.equal(calls.upload.length, 0);

      // Valid PNG upload goes to private Supabase bucket with UUID key and upsert: false
      const validForm = new FormData();
      validForm.append("customerName", "Owner User");
      validForm.append("phoneNumber", "9500000001");
      validForm.append("vehicleType", "Car");
      validForm.append("vehicleNumber", "MH01PH0003");
      validForm.append("problemType", "Puncture Repair");
      validForm.append("problemDescription", "Valid Supabase photo upload");
      validForm.append("location", "Test Location");
      validForm.append("photo", new Blob([MINIMAL_VALID_PNG], { type: "image/png" }), "../evil/name.png");
      const created = await api(baseUrl, "/request-mechanic", {
        method: "POST",
        token: ownerToken,
        body: validForm
      });
      assert.equal(created.status, 201);
      assert.equal(created.data.request.hasPhoto, true);
      assert.equal(calls.upload.length, 1);
      const uploaded = calls.upload[0];
      assert.equal(uploaded.bucketName, DEFAULT_SUPABASE_BUCKET);
      assert.match(uploaded.key, /^[0-9a-f-]{36}\.png$/i);
      assert.equal(uploaded.options.contentType, "image/png");
      assert.equal(uploaded.options.upsert, false);

      const reqId = created.data.request.id;

      // Unauthorized reads rejected (unauthenticated 401, other customer 403)
      assert.equal((await fetch(`${baseUrl}/requests/${reqId}/photo`)).status, 401);
      assert.equal((await api(baseUrl, `/requests/${reqId}/photo`, { token: otherToken })).status, 403);

      // Owner & admin authorized reads succeed and return exact PNG bytes
      const ownerPhoto = await fetch(`${baseUrl}/requests/${reqId}/photo`, {
        headers: { Authorization: `Bearer ${ownerToken}` }
      });
      assert.equal(ownerPhoto.status, 200);
      assert.equal(ownerPhoto.headers.get("content-type"), "image/png");
      assert.equal(ownerPhoto.headers.get("x-content-type-options"), "nosniff");
      assert.deepEqual(Buffer.from(await ownerPhoto.arrayBuffer()), MINIMAL_VALID_PNG);

      // Never leaks service role key in API responses
      assert.ok(!JSON.stringify(created.data).includes(fakeSecret));

      // Path traversal key rejected on read
      await assert.rejects(
        () => readVehiclePhoto({ storageProvider: "supabase", storageKey: "../secret.png", mimeType: "image/png" }),
        (err) => err.status === 400
      );

      // Delete request removes photo object from Supabase bucket
      const deleted = await api(baseUrl, `/delete-request/${reqId}`, {
        method: "DELETE",
        token: adminToken
      });
      assert.equal(deleted.status, 200);
      assert.equal(calls.remove.length, 1);
      assert.deepEqual(calls.remove[0].keys, [uploaded.key]);
      assert.equal(ensureBucket(DEFAULT_SUPABASE_BUCKET).size, 0);

      // Deletion failure logs safely without throwing or leaking service role key
      const loggedErrors = [];
      const origConsoleError = console.error;
      console.error = (...args) => loggedErrors.push(args);
      removeError = { statusCode: 500, message: `boom ${fakeSecret}` };
      try {
        await deleteVehiclePhoto({ storageProvider: "supabase", storageKey: uploaded.key });
      } finally {
        console.error = origConsoleError;
        removeError = null;
      }
      assert.equal(loggedErrors.length, 1);
      const serializedLog = JSON.stringify(loggedErrors);
      assert.ok(serializedLog.includes(uploaded.key));
      assert.ok(serializedLog.includes("500"));
      assert.ok(!serializedLog.includes(fakeSecret));
    } finally {
      await ctx.cleanup();
    }
  } finally {
    restoreEnv();
  }
});

test("Password recovery uses SHA-256 tokens, atomic single-use reset, tokenVersion session invalidation, strict rate limiting, and safe Resend error handling (mocked)", async () => {
  const { setEmailSenderForTests } = require("../services/emailService");
  const prevKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.EMAIL_FROM;
  const prevBase = process.env.APP_BASE_URL;
  const fakeApiKey = "re_test_secret_do_not_leak";

  const sentEmails = [];
  let emailBehavior = async (payload) => {
    sentEmails.push(payload);
  };

  setEmailSenderForTests(async (payload) => emailBehavior(payload));
  process.env.RESEND_API_KEY = fakeApiKey;
  process.env.EMAIL_FROM = "RoadAssist Test <noreply@example.test>";
  process.env.APP_BASE_URL = "https://roadassist.example.test";

  const restore = () => {
    setEmailSenderForTests(null);
    if (prevKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevKey;
    if (prevFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = prevFrom;
    if (prevBase === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prevBase;
  };

  const ctx = await startTestServer();
  const { baseUrl, store } = ctx;

  try {
    // Register user and sign in on two separate sessions (device 1 Bearer, device 2 Cookie)
    const reg = await api(baseUrl, "/register", {
      method: "POST",
      body: {
        name: "Reset User",
        email: "reset-user@example.com",
        phone: "9400000001",
        password: "OldPassword1!"
      }
    });
    assert.equal(reg.status, 201);

    const login1 = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: "reset-user@example.com", password: "OldPassword1!" }
    });
    assert.equal(login1.status, 200);
    const tokDevice1 = login1.data.token;

    const login2 = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: "reset-user@example.com", password: "OldPassword1!" }
    });
    assert.equal(login2.status, 200);
    const cookieDevice2 = (login2.res.headers.get("set-cookie") || "").split(";")[0];

    // Indistinguishable responses for nonexistent vs existing email
    const forgotMissing = await api(baseUrl, "/auth/forgot-password", {
      method: "POST",
      body: { email: "nobody@example.com" }
    });
    const forgotExisting = await api(baseUrl, "/auth/forgot-password", {
      method: "POST",
      body: { email: "reset-user@example.com" }
    });
    assert.equal(forgotMissing.status, 200);
    assert.equal(forgotExisting.status, 200);
    assert.deepEqual(forgotMissing.data, forgotExisting.data);
    assert.equal(sentEmails.length, 1);

    // Extract raw token from mocked email link; ensure API response never includes token
    const emailPayload = sentEmails[0];
    assert.equal(emailPayload.to, "reset-user@example.com");
    assert.match(emailPayload.text, /30 minutes/i);
    const match = emailPayload.text.match(/https:\/\/roadassist\.example\.test\/reset-password\?token=([a-f0-9]+)/i);
    assert.ok(match, "Expected valid reset link with token in email");
    const rawToken = match[1];
    assert.ok(!JSON.stringify(forgotExisting.data).includes(rawToken));

    // Only SHA-256 hash stored in DB (never plaintext token)
    const tokensInDb = store._inspectPasswordResetTokensForTests();
    assert.equal(tokensInDb.length, 1);
    const expectedHash = crypto.createHash("sha256").update(rawToken).digest("hex");
    assert.equal(tokensInDb[0].tokenHash, expectedHash);
    assert.notEqual(tokensInDb[0].tokenHash, rawToken);
    assert.ok(tokensInDb[0].expiresAt > new Date());
    assert.equal(tokensInDb[0].usedAt, null);

    // Invalid token and weak password rejected safely
    assert.equal(
      (await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: { token: "a".repeat(64), password: "NewPassword1!" }
      })).status,
      400
    );
    assert.equal(
      (await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: { token: rawToken, password: "short" }
      })).status,
      400
    );

    // Concurrent reset attempts: strictly one succeeds (200) and one fails (400)
    const [race1, race2] = await Promise.all([
      api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: { token: rawToken, password: "NewPassword1!" }
      }),
      api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: { token: rawToken, password: "NewPassword2!" }
      })
    ]);
    assert.deepEqual([race1.status, race2.status].sort(), [200, 400]);

    // Reusing the same token afterward fails (400)
    assert.equal(
      (await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: { token: rawToken, password: "AnotherPassword1!" }
      })).status,
      400
    );

    // Password remains bcrypt-hashed
    const updatedUser = await store.findUserByEmail("reset-user@example.com");
    assert.match(updatedUser.passwordHash, /^\$2[aby]\$/);
    assert.equal(updatedUser.tokenVersion, 1);

    // Both existing sessions (device 1 Bearer & device 2 Cookie) are invalidated immediately
    assert.equal((await api(baseUrl, "/me", { token: tokDevice1 })).status, 401);
    assert.equal((await api(baseUrl, "/me", { cookie: cookieDevice2 })).status, 401);

    // Old password rejected, winning new password accepted
    const winningPassword = race1.status === 200 ? "NewPassword1!" : "NewPassword2!";
    assert.equal(
      (await api(baseUrl, "/login", {
        method: "POST",
        body: { email: "reset-user@example.com", password: "OldPassword1!" }
      })).status,
      401
    );
    const relogin = await api(baseUrl, "/login", {
      method: "POST",
      body: { email: "reset-user@example.com", password: winningPassword }
    });
    assert.equal(relogin.status, 200);
    assert.equal((await api(baseUrl, "/me", { token: relogin.data.token })).status, 200);

    // Expired token rejected
    const expiredRaw = crypto.randomBytes(32).toString("hex");
    const expiredHash = crypto.createHash("sha256").update(expiredRaw).digest("hex");
    await store.createPasswordResetToken(updatedUser.id, expiredHash, new Date(Date.now() - 1000));
    assert.equal(
      (await api(baseUrl, "/auth/reset-password", {
        method: "POST",
        body: { token: expiredRaw, password: "ExpiredPassword1!" }
      })).status,
      400
    );

    // Provider failure returns generic 200, invalidates token, and never leaks secrets or raw token
    const logged = [];
    const origError = console.error;
    console.error = (...args) => logged.push(args);
    emailBehavior = async () => {
      const err = new Error(`Resend failed with key=${fakeApiKey}`);
      err.statusCode = 500;
      throw err;
    };
    try {
      const failRes = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: "reset-user@example.com" }
      });
      assert.equal(failRes.status, 200);
      assert.deepEqual(failRes.data, forgotMissing.data);
    } finally {
      console.error = origError;
    }
    const latestToken = store._inspectPasswordResetTokensForTests().at(-1);
    assert.ok(latestToken.usedAt !== null, "Undelivered token must be invalidated");
    assert.ok(!JSON.stringify(logged).includes(fakeApiKey));

    // Missing email configuration returns identical honest unavailable 200 without creating tokens
    delete process.env.RESEND_API_KEY;
    const tokenCountBeforeUncfg = store._inspectPasswordResetTokensForTests().length;
    const origWarn = console.warn;
    const warnings = [];
    console.warn = (...args) => warnings.push(args);
    try {
      const uncfgExisting = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: "reset-user@example.com" }
      });
      const uncfgMissing = await api(baseUrl, "/auth/forgot-password", {
        method: "POST",
        body: { email: "nobody-uncfg@example.com" }
      });
      assert.equal(uncfgExisting.status, 200);
      assert.equal(uncfgMissing.status, 200);
      assert.deepEqual(uncfgExisting.data, uncfgMissing.data);
      assert.equal(uncfgExisting.data.emailDeliveryAvailable, false);
      assert.match(uncfgExisting.data.message, /temporarily unavailable during the beta/i);
      assert.ok(!/has been sent/i.test(uncfgExisting.data.message));
    } finally {
      console.warn = origWarn;
    }
    assert.equal(
      store._inspectPasswordResetTokensForTests().length,
      tokenCountBeforeUncfg,
      "Must not create reset tokens when email delivery is unconfigured"
    );
    assert.ok(warnings.length >= 2);

    // Rate limiting works when enabled
    const limitedApp = createApp({ disableRateLimit: false });
    const limitedServer = await new Promise((resolve) => {
      const s = limitedApp.listen(0, "127.0.0.1", () => resolve(s));
    });
    const limitedUrl = `http://127.0.0.1:${limitedServer.address().port}`;
    try {
      let saw429 = false;
      for (let i = 0; i < 12; i++) {
        const res = await api(limitedUrl, "/auth/forgot-password", {
          method: "POST",
          body: { email: "ratelimit@example.com" }
        });
        if (res.status === 429) {
          saw429 = true;
          break;
        }
      }
      assert.equal(saw429, true, "Expected password reset limiter to return HTTP 429");
    } finally {
      await new Promise((resolve) => limitedServer.close(resolve));
    }
  } finally {
    restore();
    await ctx.cleanup();
  }
});

test("Milestone 3 Task 3 hardening: HS256-only JWTs, cookie/CSRF/CSP/frameguard rules, prod config validation, auth rate limits, and sanitized logging", async () => {
  const jwt = require("jsonwebtoken");
  const {
    initializeApplication,
    parseAndValidateCorsOrigins,
    isValidPostgresUrl
  } = require("../server");
  const { getSessionCookieOptions } = require("../middleware/authMiddleware");
  const { sanitizeErrorForLog, redactSensitiveText } = require("../utils/logger");

  const prevEnv = process.env.NODE_ENV;
  const prevDb = process.env.DATABASE_URL;
  const prevJwt = process.env.JWT_SECRET;
  const prevCors = process.env.CORS_ORIGINS;
  const prevEmbed = process.env.ALLOW_CROSS_SITE_EMBED;

  const restoreEnv = () => {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDb;
    if (prevJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwt;
    if (prevCors === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = prevCors;
    if (prevEmbed === undefined) delete process.env.ALLOW_CROSS_SITE_EMBED;
    else process.env.ALLOW_CROSS_SITE_EMBED = prevEmbed;
  };

  try {
    // 1. Production config validation (JWT_SECRET >= 32 bytes, DATABASE_URL scheme, CORS_ORIGINS)
    process.env.NODE_ENV = "production";
    process.env.JWT_SECRET = "x".repeat(31);
    process.env.DATABASE_URL = "postgresql://user:pass@db.example.com:5432/app";
    delete process.env.CORS_ORIGINS;
    await assert.rejects(
      () => initializeApplication({ allowDegradedDev: true }),
      /at least 32 bytes/i
    );

    // Valid 32-byte UTF-8 secret passes configureJwtSecret
    process.env.JWT_SECRET = crypto.randomBytes(32).toString("hex");
    assert.doesNotThrow(() => configureJwtSecret(true));

    // Invalid DATABASE_URL schemes rejected
    assert.equal(isValidPostgresUrl("mysql://user:pass@host:3306/db"), false);
    assert.equal(isValidPostgresUrl("postgresql://"), false);
    assert.equal(isValidPostgresUrl("not-a-url"), false);
    assert.equal(isValidPostgresUrl("postgres://user:pass@host:5432/db"), true);
    assert.equal(isValidPostgresUrl("postgresql://user:pass@host:5432/db?sslmode=require"), true);

    process.env.DATABASE_URL = "mysql://user:pass@host:3306/db";
    await assert.rejects(
      () => initializeApplication({ allowDegradedDev: true }),
      /valid postgres:\/\/ or postgresql:\/\/ URL/i
    );

    // CORS_ORIGINS validation in production
    assert.throws(() => parseAndValidateCorsOrigins("*", true), /wildcard/i);
    assert.throws(() => parseAndValidateCorsOrigins("http://insecure.example.com", true), /https:\/\//i);
    assert.throws(() => parseAndValidateCorsOrigins("https://user:pass@app.example.com", true), /credentials/i);
    assert.throws(() => parseAndValidateCorsOrigins("not-a-url", true), /invalid origin URL/i);
    assert.deepEqual(
      parseAndValidateCorsOrigins("https://app.example.com/, https://app.example.com/sub, https://admin.example.com", true),
      ["https://app.example.com", "https://admin.example.com"]
    );
    assert.deepEqual(parseAndValidateCorsOrigins("*, http://localhost:5173", false), ["http://localhost:5173"]);

    process.env.DATABASE_URL = "postgresql://user:pass@db.example.com:5432/app";
    process.env.CORS_ORIGINS = "*";
    await assert.rejects(
      () => initializeApplication({ allowDegradedDev: true }),
      /wildcard/i
    );
    delete process.env.CORS_ORIGINS;

    // 2. Cookie attribute checks (standalone prod vs ALLOW_CROSS_SITE_EMBED=true vs dev HTTPS proxy)
    process.env.NODE_ENV = "production";
    delete process.env.ALLOW_CROSS_SITE_EMBED;
    const standaloneProdOpts = getSessionCookieOptions({ secure: true, headers: {} });
    assert.equal(standaloneProdOpts.httpOnly, true);
    assert.equal(standaloneProdOpts.secure, true);
    assert.equal(standaloneProdOpts.sameSite, "lax");
    assert.equal(standaloneProdOpts.partitioned, undefined);

    process.env.ALLOW_CROSS_SITE_EMBED = "true";
    const embedProdOpts = getSessionCookieOptions({ secure: true, headers: {} });
    assert.equal(embedProdOpts.httpOnly, true);
    assert.equal(embedProdOpts.secure, true);
    assert.equal(embedProdOpts.sameSite, "none");
    assert.equal(embedProdOpts.partitioned, true);

    process.env.NODE_ENV = "development";
    delete process.env.ALLOW_CROSS_SITE_EMBED;
    const devHttpsOpts = getSessionCookieOptions({
      secure: false,
      headers: { "x-forwarded-proto": "https" }
    });
    assert.equal(devHttpsOpts.httpOnly, true);
    assert.equal(devHttpsOpts.secure, true);
    assert.equal(devHttpsOpts.sameSite, "none");
    assert.equal(devHttpsOpts.partitioned, true);

    // 3. Sanitized logging redacts secrets and omits raw message/stack in production
    const rawMsg =
      "Failed connecting to postgresql://user:superpw@host:5432/db with Bearer abc.def.ghi " +
      "token=rawtok123 re_secretkey12345 eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig12345";
    const redacted = redactSensitiveText(rawMsg);
    assert.ok(!redacted.includes("superpw"));
    assert.ok(!redacted.includes("abc.def.ghi"));
    assert.ok(!redacted.includes("rawtok123"));
    assert.ok(!redacted.includes("re_secretkey12345"));
    assert.ok(!redacted.includes("sig12345"));

    const fakeErr = Object.assign(new Error(rawMsg), { name: "DatabaseError", code: "P1000", status: 500 });
    const prodLog = sanitizeErrorForLog(fakeErr, { isProduction: true });
    assert.deepEqual(prodLog, { name: "DatabaseError", status: 500, code: "P1000" });
    assert.equal(prodLog.message, undefined);
    assert.equal(prodLog.stack, undefined);

    const devLog = sanitizeErrorForLog(fakeErr, { isProduction: false });
    assert.equal(devLog.name, "DatabaseError");
    assert.ok(devLog.message && !devLog.message.includes("superpw") && !devLog.message.includes("re_secretkey12345"));

    // 4. Live standalone production app: CSP, X-Frame-Options: DENY, HS256 JWTs, legacy tv, CSRF Origin check, cookie flags
    delete process.env.ALLOW_CROSS_SITE_EMBED;
    delete process.env.CORS_ORIGINS;
    const ctx = await startTestServer({ nodeEnv: "production" });
    try {
      const { baseUrl, adminEmail, adminPassword, store } = ctx;

      // Register a customer and sign in
      assert.equal(
        (await api(baseUrl, "/register", {
          method: "POST",
          body: {
            name: "Hardening User",
            email: "harden@example.com",
            phone: "9300000001",
            password: "StrongPassword1!"
          }
        })).status,
        201
      );

      const loginRes = await api(baseUrl, "/login", {
        method: "POST",
        body: { email: "harden@example.com", password: "StrongPassword1!" }
      });
      assert.equal(loginRes.status, 200);

      // Strict standalone production security headers
      const csp = loginRes.res.headers.get("content-security-policy") || "";
      assert.match(csp, /default-src 'self'/);
      assert.match(csp, /script-src 'self'/);
      assert.ok(!/script-src[^;]*'unsafe-inline'/.test(csp));
      assert.match(csp, /style-src 'self' 'unsafe-inline' https:\/\/fonts\.googleapis\.com/);
      assert.match(csp, /font-src 'self' https:\/\/fonts\.gstatic\.com data:/);
      assert.match(csp, /object-src 'none'/);
      assert.match(csp, /base-uri 'self'/);
      assert.match(csp, /form-action 'self'/);
      assert.match(csp, /frame-ancestors 'none'/);
      assert.equal(loginRes.res.headers.get("x-frame-options"), "DENY");
      assert.equal(loginRes.res.headers.get("x-powered-by"), null);

      // Cookie flags in standalone production
      const setCookie = loginRes.res.headers.get("set-cookie") || "";
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /Secure/i);
      assert.match(setCookie, /SameSite=Lax/i);
      assert.ok(!/Partitioned/i.test(setCookie));
      const userCookie = setCookie.split(";")[0];

      // Issued token uses HS256 explicitly
      const validToken = loginRes.data.token;
      const decodedHeader = JSON.parse(
        Buffer.from(validToken.split(".")[0], "base64url").toString("utf8")
      );
      assert.equal(decodedHeader.alg, "HS256");

      // Reject HS512, alg:none, wrong secret, malformed, and expired tokens
      const user = await store.findUserByEmail("harden@example.com");
      const hs512Token = jwt.sign(
        { id: user.id, role: user.role, email: user.email, jti: crypto.randomUUID(), tv: 0 },
        process.env.JWT_SECRET,
        { algorithm: "HS512", expiresIn: "1h" }
      );
      const algNoneHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
      const algNonePayload = Buffer.from(
        JSON.stringify({ id: user.id, role: user.role, email: user.email, jti: crypto.randomUUID(), tv: 0 })
      ).toString("base64url");
      const algNoneToken = `${algNoneHeader}.${algNonePayload}.`;
      const wrongSecretToken = jwt.sign(
        { id: user.id, role: user.role, email: user.email, jti: crypto.randomUUID(), tv: 0 },
        crypto.randomBytes(32).toString("hex"),
        { algorithm: "HS256", expiresIn: "1h" }
      );
      const expiredToken = jwt.sign(
        { id: user.id, role: user.role, email: user.email, jti: crypto.randomUUID(), tv: 0 },
        process.env.JWT_SECRET,
        { algorithm: "HS256", expiresIn: -10 }
      );

      for (const badToken of [hs512Token, algNoneToken, wrongSecretToken, "not.a.jwt", expiredToken]) {
        const res = await api(baseUrl, "/me", { token: badToken });
        assert.equal(res.status, 401);
      }

      // Legacy token without `tv` works at tokenVersion 0, rejected once tokenVersion increments to 1
      const legacyToken = jwt.sign(
        { id: user.id, role: user.role, email: user.email, jti: crypto.randomUUID() },
        process.env.JWT_SECRET,
        { algorithm: "HS256", expiresIn: "1h" }
      );
      assert.equal((await api(baseUrl, "/me", { token: legacyToken })).status, 200);

      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      await store.createPasswordResetToken(user.id, tokenHash, new Date(Date.now() + 60_000));
      await store.consumePasswordResetTokenAndResetPassword(tokenHash, await bcrypt.hash("UpdatedPassword1!", 10));
      assert.equal((await api(baseUrl, "/me", { token: legacyToken })).status, 401);

      // CSRF rejects missing header AND mismatched Origin on cookie-authenticated POST
      const badHeaderCsrf = await api(baseUrl, "/logout", {
        method: "POST",
        cookie: userCookie
      });
      assert.equal(badHeaderCsrf.status, 403);

      const badOriginCsrf = await api(baseUrl, "/logout", {
        method: "POST",
        cookie: userCookie,
        headers: {
          "X-Requested-With": "RoadAssist",
          Origin: "https://evil.example.com"
        }
      });
      assert.equal(badOriginCsrf.status, 403);

      // Admin login still works with HS256
      const adminLogin = await api(baseUrl, "/login", {
        method: "POST",
        body: { email: adminEmail, password: adminPassword }
      });
      assert.equal(adminLogin.status, 200);

      // Malformed JSON returns safe 400
      const malformedRes = await fetch(`${baseUrl}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json"
      });
      assert.equal(malformedRes.status, 400);
      const malformedBody = await malformedRes.json();
      assert.equal(malformedBody.message, "Invalid JSON request body.");

      // Cross-site embed mode explicitly relaxes framing headers
      process.env.ALLOW_CROSS_SITE_EMBED = "true";
      const embedApp = createApp({ disableRateLimit: true });
      const embedServer = await new Promise((resolve) => {
        const s = embedApp.listen(0, "127.0.0.1", () => resolve(s));
      });
      try {
        const embedHealth = await fetch(`http://127.0.0.1:${embedServer.address().port}/health`);
        assert.equal(embedHealth.headers.get("content-security-policy"), null);
        assert.equal(embedHealth.headers.get("x-frame-options"), null);
      } finally {
        await new Promise((resolve) => embedServer.close(resolve));
      }
      delete process.env.ALLOW_CROSS_SITE_EMBED;

      // Dedicated rate limits on /login (15/15m) and /register (10/15m)
      const limitedApp = createApp({ disableRateLimit: false });
      const limitedServer = await new Promise((resolve) => {
        const s = limitedApp.listen(0, "127.0.0.1", () => resolve(s));
      });
      const limitedUrl = `http://127.0.0.1:${limitedServer.address().port}`;
      try {
        let login429 = false;
        for (let i = 0; i < 17; i++) {
          const r = await api(limitedUrl, "/login", {
            method: "POST",
            body: { email: "nobody@example.com", password: "wrong" }
          });
          if (r.status === 429) {
            login429 = true;
            break;
          }
        }
        assert.equal(login429, true, "Expected /login limiter to return HTTP 429");

        let register429 = false;
        for (let i = 0; i < 12; i++) {
          const r = await api(limitedUrl, "/register", {
            method: "POST",
            body: { name: "Rate Limit", email: "invalid", phone: "123", password: "short" }
          });
          if (r.status === 429) {
            register429 = true;
            break;
          }
        }
        assert.equal(register429, true, "Expected /register limiter to return HTTP 429");
      } finally {
        await new Promise((resolve) => limitedServer.close(resolve));
      }
    } finally {
      await ctx.cleanup();
    }
  } finally {
    restoreEnv();
  }
});

test("Public Beta Task 1: /public-config flags, production photo upload 503 guard (no local fallback), and dev local upload compatibility", async () => {
  const { saveVehiclePhoto, isPhotoUploadEnabled } = require("../services/storageService");
  const prevProvider = process.env.STORAGE_PROVIDER;
  const prevSupaUrl = process.env.SUPABASE_URL;
  const prevSupaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevResendKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.EMAIL_FROM;
  const prevBase = process.env.APP_BASE_URL;

  const restoreBetaEnv = () => {
    if (prevProvider === undefined) delete process.env.STORAGE_PROVIDER;
    else process.env.STORAGE_PROVIDER = prevProvider;
    if (prevSupaUrl === undefined) delete process.env.SUPABASE_URL;
    else process.env.SUPABASE_URL = prevSupaUrl;
    if (prevSupaKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSupaKey;
    if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResendKey;
    if (prevFrom === undefined) delete process.env.EMAIL_FROM;
    else process.env.EMAIL_FROM = prevFrom;
    if (prevBase === undefined) delete process.env.APP_BASE_URL;
    else process.env.APP_BASE_URL = prevBase;
  };

  try {
    // 1. Production with unset STORAGE_PROVIDER and unset Resend
    delete process.env.STORAGE_PROVIDER;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.EMAIL_FROM;
    delete process.env.APP_BASE_URL;

    const prodCtx = await startTestServer({ nodeEnv: "production" });
    try {
      const { baseUrl } = prodCtx;

      const pubCfg = await api(baseUrl, "/public-config");
      assert.equal(pubCfg.status, 200);
      assert.deepEqual(pubCfg.data, {
        success: true,
        photoUploadsEnabled: false,
        passwordResetEnabled: false,
        publicBeta: true
      });

      assert.equal(isPhotoUploadEnabled().enabled, false);

      // Register & login customer
      assert.equal(
        (await api(baseUrl, "/register", {
          method: "POST",
          body: {
            name: "Beta Rider",
            email: "beta-rider@example.com",
            phone: "9200000001",
            password: "BetaPassword1!"
          }
        })).status,
        201
      );
      const token = (
        await api(baseUrl, "/login", {
          method: "POST",
          body: { email: "beta-rider@example.com", password: "BetaPassword1!" }
        })
      ).data.token;

      // Multipart request WITH photo rejected with 503 (never falls back to local disk)
      const formWithPhoto = new FormData();
      formWithPhoto.append("customerName", "Beta Rider");
      formWithPhoto.append("phoneNumber", "9200000001");
      formWithPhoto.append("vehicleType", "Bike");
      formWithPhoto.append("vehicleNumber", "MH02BT0001");
      formWithPhoto.append("problemType", "Puncture Repair");
      formWithPhoto.append("problemDescription", "Flat rear tire");
      formWithPhoto.append("location", "Beta Road");
      formWithPhoto.append("photo", new Blob([MINIMAL_VALID_PNG], { type: "image/png" }), "tire.png");

      const rejectedLocal = await api(baseUrl, "/request-mechanic", {
        method: "POST",
        token,
        body: formWithPhoto
      });
      assert.equal(rejectedLocal.status, 503);
      assert.match(rejectedLocal.data.message, /temporarily unavailable during beta/i);

      // Production with STORAGE_PROVIDER=supabase but missing credentials also rejects with 503
      process.env.STORAGE_PROVIDER = "supabase";
      const rejectedSupa = await api(baseUrl, "/request-mechanic", {
        method: "POST",
        token,
        body: formWithPhoto
      });
      assert.equal(rejectedSupa.status, 503);
      assert.match(rejectedSupa.data.message, /temporarily unavailable during beta/i);

      // Direct saveVehiclePhoto call also throws 503 in production without durable storage
      await assert.rejects(
        () => saveVehiclePhoto({
          buffer: MINIMAL_VALID_PNG,
          mimeType: "image/png",
          extension: ".png",
          sizeBytes: MINIMAL_VALID_PNG.length,
          originalName: "tire.png"
        }),
        (err) => err.status === 503 && /temporarily unavailable during beta/i.test(err.message)
      );

      // Request WITHOUT photo still succeeds cleanly in production
      const noPhotoReq = await api(baseUrl, "/request-mechanic", {
        method: "POST",
        token,
        body: {
          customerName: "Beta Rider",
          phoneNumber: "9200000001",
          vehicleType: "Bike",
          vehicleNumber: "MH02BT0002",
          problemType: "Battery Support",
          problemDescription: "Battery drained",
          location: "Beta Square"
        }
      });
      assert.equal(noPhotoReq.status, 201);
      assert.equal(noPhotoReq.data.request.hasPhoto, false);
    } finally {
      await prodCtx.cleanup();
    }

    // 2. Non-production dev mode still reports local uploads enabled and works
    delete process.env.STORAGE_PROVIDER;
    const devCtx = await startTestServer({ nodeEnv: "development" });
    try {
      const devCfg = await api(devCtx.baseUrl, "/public-config");
      assert.equal(devCfg.status, 200);
      assert.equal(devCfg.data.photoUploadsEnabled, true);
      assert.equal(devCfg.data.passwordResetEnabled, false);
    } finally {
      await devCtx.cleanup();
    }
  } finally {
    restoreBetaEnv();
  }
});

test("Safe production startup diagnostics log known-safe config and redacted DB messages while keeping arbitrary errors and stacks hidden", async () => {
  const {
    createSafeStartupError,
    sanitizeErrorForLog
  } = require("../utils/logger");
  const {
    initializeApplication,
    parseAndValidateCorsOrigins
  } = require("../server");

  const prevEnv = process.env.NODE_ENV;
  const prevDb = process.env.DATABASE_URL;
  const prevJwt = process.env.JWT_SECRET;
  const prevCors = process.env.CORS_ORIGINS;

  const restore = () => {
    if (prevEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevEnv;
    if (prevDb === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = prevDb;
    if (prevJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwt;
    if (prevCors === undefined) delete process.env.CORS_ORIGINS;
    else process.env.CORS_ORIGINS = prevCors;
  };

  try {
    // 1. Safe env-validation errors preserve useful message (no stack) in production
    process.env.NODE_ENV = "production";
    process.env.JWT_SECRET = "too-short";
    process.env.DATABASE_URL = "mysql://user:pass@host:3306/db";
    delete process.env.CORS_ORIGINS;

    let caughtInitErr = null;
    try {
      await initializeApplication({ allowDegradedDev: false });
    } catch (err) {
      caughtInitErr = err;
    }
    assert.ok(caughtInitErr);
    assert.equal(caughtInitErr.safeStartupLog, true);
    const prodInitSummary = sanitizeErrorForLog(caughtInitErr, { isProduction: true });
    assert.equal(prodInitSummary.name, "Error");
    assert.equal(prodInitSummary.stack, undefined);
    assert.match(prodInitSummary.message, /JWT_SECRET.*32 bytes/i);
    assert.match(prodInitSummary.message, /DATABASE_URL.*postgres/i);
    assert.ok(!prodInitSummary.message.includes("too-short"));
    assert.ok(!prodInitSummary.message.includes("mysql://user:pass"));

    // 2. CORS validation error also logs safe message in production
    let corsErr = null;
    try {
      parseAndValidateCorsOrigins("*", true);
    } catch (err) {
      corsErr = err;
    }
    assert.ok(corsErr);
    const prodCorsSummary = sanitizeErrorForLog(corsErr, { isProduction: true });
    assert.match(prodCorsSummary.message, /wildcard/i);
    assert.equal(prodCorsSummary.stack, undefined);

    // 3. Redacted DB diagnostic marked safe preserves code & redacted message in production
    const dbDiag = diagnoseDatabaseConnectionError(
      "postgresql://postgres.ref:SuperSecret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres",
      {
        errorCode: "P1000",
        message:
          "Authentication failed for postgresql://postgres.ref:SuperSecret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres"
      }
    );
    const dbErr = createSafeStartupError(dbDiag, { code: "P1000" });
    const prodDbSummary = sanitizeErrorForLog(dbErr, { isProduction: true });
    assert.equal(prodDbSummary.code, "P1000");
    assert.equal(prodDbSummary.stack, undefined);
    assert.match(prodDbSummary.message, /\[REDACTED\]/);
    assert.ok(!prodDbSummary.message.includes("SuperSecret"));

    // 4. Secret-like strings inside a safe startup error are still redacted
    const noisySafeErr = createSafeStartupError(
      "Bad config JWT_SECRET=myjwt123 DATABASE_URL=postgres://u:pw@h:5432/db " +
        "Bearer abc.def.ghi re_secretkey12345 password=pw123 token=tok123"
    );
    const noisySummary = sanitizeErrorForLog(noisySafeErr, { isProduction: true });
    assert.equal(noisySummary.stack, undefined);
    for (const secret of ["myjwt123", "u:pw@h", "abc.def.ghi", "re_secretkey12345", "pw123", "tok123"]) {
      assert.ok(!noisySummary.message.includes(secret), `Expected ${secret} to be redacted`);
    }

    // 5. Arbitrary runtime errors remain completely hidden in production (no message, no stack)
    const arbitraryErr = Object.assign(
      new Error("Unexpected internal failure with secret=do-not-expose"),
      { name: "TypeError" }
    );
    const prodArbitrary = sanitizeErrorForLog(arbitraryErr, { isProduction: true });
    assert.deepEqual(prodArbitrary, { name: "TypeError" });
    assert.equal(prodArbitrary.message, undefined);
    assert.equal(prodArbitrary.stack, undefined);

    // 6. Existing development logging still includes redacted message for arbitrary errors
    const devArbitrary = sanitizeErrorForLog(arbitraryErr, { isProduction: false });
    assert.equal(devArbitrary.name, "TypeError");
    assert.equal(devArbitrary.stack, undefined);
    assert.match(devArbitrary.message, /Unexpected internal failure/i);
    assert.ok(!devArbitrary.message.includes("do-not-expose"));
  } finally {
    restore();
  }
});
