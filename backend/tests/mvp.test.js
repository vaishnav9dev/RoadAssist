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
