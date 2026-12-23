// DEVELOPMENT-ONLY in-memory store used strictly when NODE_ENV !== "production"
// and DATABASE_URL is not configured (for local preview and isolated API tests).
// Production NEVER uses this module and refuses to start without DATABASE_URL.

const {
  SERVICE_CATEGORIES,
  DEMO_DIRECTORY_ENTRIES,
  ACTIVE_JOB_STATUS_SET,
  MECHANIC_STATUS_TRANSITIONS
} = require("./constants");
const { AppError, normalizeEmail } = require("../utils/validation");

const createDevMemoryStore = () => {
  const users = [];
  const mechanicApplications = [];
  const mechanicProfiles = [];
  const requests = [];
  const requestPhotos = new Map(); // requestId -> photoRecord
  const assignmentHistory = [];
  const revokedTokens = new Map(); // jti -> expiresAt ms
  const passwordResetTokens = [];
  const directoryEntries = [];

  let nextUserId = 1;
  let nextApplicationId = 1;
  let nextProfileId = 1;
  let nextRequestId = 1;
  let nextHistoryId = 1;
  let nextPhotoId = 1;
  let nextDirectoryId = 1;
  let nextResetTokenId = 1;

  const serviceCategories = SERVICE_CATEGORIES.map((cat, idx) => ({
    id: idx + 1,
    ...cat,
    active: true,
    createdAt: new Date(),
    updatedAt: new Date()
  }));

  const countActiveJobsForMechanic = (mechanicId) =>
    requests.filter(
      (r) => r.assignedMechanicId === mechanicId && ACTIVE_JOB_STATUS_SET.has(r.status)
    ).length;

  const formatRequest = (req) => {
    const photo = requestPhotos.get(req.id) || null;
    const history = assignmentHistory
      .filter((h) => h.requestId === req.id)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, 10);
    return {
      ...req,
      hasPhoto: Boolean(photo),
      photoUrl: photo ? `/requests/${req.id}/photo` : null,
      history
    };
  };

  const formatProfile = (profile) => {
    const activeJobs = countActiveJobsForMechanic(profile.id);
    return {
      ...profile,
      status: "Approved",
      available: Boolean(profile.available) && activeJobs === 0,
      activeJobs
    };
  };

  const getSafeUser = (user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    createdAt: user.createdAt
  });

  const init = async () => {
    if (directoryEntries.length === 0) {
      for (const entry of DEMO_DIRECTORY_ENTRIES) {
        directoryEntries.push({
          id: nextDirectoryId++,
          ...entry,
          createdById: null,
          createdAt: new Date(),
          updatedAt: new Date()
        });
      }
    }
  };

  const healthCheck = async () => ({
    database: "dev-memory",
    status: "ok",
    note: "DATABASE_URL is not configured; using development-only in-memory store."
  });

  const close = async () => {};

  const findUserById = async (id) => {
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) return null;
    return users.find((u) => u.id === num) || null;
  };

  const findUserByEmail = async (email) => {
    if (!email) return null;
    const normalized = normalizeEmail(email);
    return users.find((u) => u.email === normalized) || null;
  };

  const createUser = async ({ name, email, phone, passwordHash, role = "customer" }) => {
    const normalized = normalizeEmail(email);
    if (users.some((u) => u.email === normalized)) {
      throw new AppError(409, "Email already registered.");
    }
    const now = new Date();
    const user = {
      id: nextUserId++,
      name,
      email: normalized,
      phone,
      passwordHash,
      role,
      tokenVersion: 0,
      createdAt: now,
      updatedAt: now
    };
    users.push(user);
    return user;
  };

  const hasAdmin = async () => users.some((u) => u.role === "admin");

  const ensureEnvAdmin = async ({ name, email, phone, passwordHash }) => {
    const normalized = normalizeEmail(email);
    const existing = users.find((u) => u.email === normalized);
    if (existing) {
      if (existing.role !== "admin") {
        console.warn(
          `Existing account for ${normalized} has role "${existing.role}"; refusing to overwrite role from environment.`
        );
      }
      return existing;
    }
    return createUser({ name, email: normalized, phone, passwordHash, role: "admin" });
  };

  const buildAuthUserPayload = async (user) => {
    const application = mechanicApplications.find((a) => a.userId === user.id) || null;
    const profile = mechanicProfiles.find((p) => p.userId === user.id) || null;
    const isAdmin = user.role === "admin";
    const isCustomer = !isAdmin;
    const isApprovedMechanic =
      !isAdmin && Boolean(profile && application && application.status === "Approved");
    return {
      ...getSafeUser(user),
      isCustomer,
      isMechanic: isApprovedMechanic,
      isAdmin,
      capabilities: {
        customer: isCustomer,
        mechanic: isApprovedMechanic,
        admin: isAdmin
      },
      mechanicId: isApprovedMechanic ? profile.id : null,
      mechanicStatus: application ? application.status : null,
      mechanicProfile: isApprovedMechanic ? formatProfile(profile) : null
    };
  };

  const cleanupRevokedTokens = () => {
    const now = Date.now();
    for (const [jti, expiresAt] of revokedTokens.entries()) {
      if (expiresAt <= now) {
        revokedTokens.delete(jti);
      }
    }
  };

  const revokeToken = async (jti, expSeconds) => {
    if (!jti) return;
    cleanupRevokedTokens();
    const expiresAt =
      typeof expSeconds === "number"
        ? expSeconds * 1000
        : Date.now() + 7 * 24 * 60 * 60 * 1000;
    revokedTokens.set(jti, expiresAt);
  };

  const isTokenRevoked = async (jti) => {
    if (!jti) return false;
    cleanupRevokedTokens();
    return revokedTokens.has(jti);
  };

  const applyMechanic = async (user, payload) => {
    const existing = mechanicApplications.find((a) => a.userId === user.id);
    if (existing) {
      throw new AppError(
        409,
        `You have already submitted an application (current status: ${existing.status}).`
      );
    }
    const now = new Date();
    const application = {
      id: nextApplicationId++,
      userId: user.id,
      fullName: payload.fullName,
      phoneNumber: payload.phoneNumber,
      email: payload.email,
      workshopName: payload.workshopName,
      experience: payload.experience,
      specialization: payload.specialization,
      address: payload.address,
      latitude: payload.latitude,
      longitude: payload.longitude,
      status: "Pending",
      rejectionReason: null,
      reviewedById: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now
    };
    mechanicApplications.push(application);
    return {
      ...application,
      rating: 0,
      totalJobs: 0,
      available: true,
      joinedAt: now
    };
  };

  const listMechanicApplications = async (options = {}) => {
    let list = [...mechanicApplications].sort((a, b) => b.createdAt - a.createdAt);
    if (options.status && ["Pending", "Approved", "Rejected"].includes(options.status)) {
      list = list.filter((a) => a.status === options.status);
    }
    const total = list.length;
    if (options.paginated) {
      list = list.slice(options.skip, options.skip + options.limit);
    }
    const items = list.map((app) => {
      const profile = mechanicProfiles.find((p) => p.applicationId === app.id);
      const activeJobs = profile ? countActiveJobsForMechanic(profile.id) : 0;
      return {
        ...app,
        mechanicId: profile ? profile.id : null,
        totalJobs: profile ? profile.totalJobs : 0,
        available: profile ? Boolean(profile.available) && activeJobs === 0 : false,
        activeJobs
      };
    });
    if (options.paginated) {
      return {
        items,
        pagination: {
          page: options.page,
          limit: options.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / options.limit))
        }
      };
    }
    return items;
  };

  const listApprovedMechanics = async () => {
    return mechanicProfiles
      .filter((profile) => {
        const user = users.find((u) => u.id === profile.userId);
        const app = mechanicApplications.find((a) => a.id === profile.applicationId);
        return Boolean(user && user.role !== "admin" && app && app.status === "Approved");
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName))
      .map(formatProfile);
  };

  const approveMechanic = async (applicationId, reviewerId) => {
    const application = mechanicApplications.find((a) => a.id === applicationId);
    if (!application) {
      throw new AppError(404, "Mechanic application not found.");
    }
    if (application.status !== "Pending") {
      throw new AppError(
        409,
        `Cannot approve this application because its status is ${application.status}.`
      );
    }
    const user = users.find((u) => u.id === application.userId);
    if (!user) {
      throw new AppError(404, "Associated user account not found.");
    }
    if (user.role === "admin") {
      throw new AppError(409, "Cannot change an admin account role to mechanic.");
    }

    const now = new Date();
    application.status = "Approved";
    application.rejectionReason = null;
    application.reviewedById = reviewerId;
    application.reviewedAt = now;
    application.updatedAt = now;
    // Retain the user's customer role so dual customer + mechanic access works seamlessly.

    let profile = mechanicProfiles.find((p) => p.userId === application.userId);
    if (!profile) {
      profile = {
        id: nextProfileId++,
        userId: application.userId,
        applicationId: application.id,
        fullName: application.fullName,
        phoneNumber: application.phoneNumber,
        email: application.email,
        workshopName: application.workshopName,
        experience: application.experience,
        specialization: application.specialization,
        address: application.address,
        latitude: application.latitude,
        longitude: application.longitude,
        available: true,
        totalJobs: 0,
        createdAt: now,
        updatedAt: now
      };
      mechanicProfiles.push(profile);
    }

    return {
      ...application,
      mechanicId: profile.id,
      totalJobs: profile.totalJobs,
      available: profile.available
    };
  };

  const rejectMechanic = async (applicationId, reviewerId, reason = null) => {
    const application = mechanicApplications.find((a) => a.id === applicationId);
    if (!application) {
      throw new AppError(404, "Mechanic application not found.");
    }
    if (application.status !== "Pending") {
      throw new AppError(
        409,
        `Cannot reject this application because its status is ${application.status}.`
      );
    }
    const now = new Date();
    application.status = "Rejected";
    application.rejectionReason = reason || null;
    application.reviewedById = reviewerId;
    application.reviewedAt = now;
    application.updatedAt = now;

    const user = users.find((u) => u.id === application.userId);
    if (user && user.role === "mechanic") {
      user.role = "customer";
      user.updatedAt = now;
    }

    const profileIndex = mechanicProfiles.findIndex((p) => p.userId === application.userId);
    if (profileIndex !== -1) {
      mechanicProfiles.splice(profileIndex, 1);
    }

    return { ...application };
  };

  const findApprovedMechanicByUserId = async (userId) => {
    const profile = mechanicProfiles.find((p) => p.userId === Number(userId));
    if (!profile) return null;
    const user = users.find((u) => u.id === profile.userId);
    const app = mechanicApplications.find((a) => a.id === profile.applicationId);
    if (!user || user.role === "admin" || !app || app.status !== "Approved") {
      return null;
    }
    return formatProfile(profile);
  };

  const findMechanicApplicationByUserId = async (userId) => {
    return mechanicApplications.find((a) => a.userId === Number(userId)) || null;
  };

  const listServices = async () => [...serviceCategories];

  const createRequest = async (user, payload, photoMeta = null) => {
    const now = new Date();
    const category = serviceCategories.find((c) => c.name === payload.problemType) || null;
    const request = {
      id: nextRequestId++,
      customerId: user.id,
      serviceCategoryId: category ? category.id : null,
      customerName: payload.customerName,
      phoneNumber: payload.phoneNumber,
      vehicleType: payload.vehicleType,
      vehicleBrand: payload.vehicleBrand,
      vehicleModel: payload.vehicleModel,
      vehicleNumber: payload.vehicleNumber,
      problemType: payload.problemType,
      problemDescription: payload.problemDescription,
      serviceTime: payload.serviceTime,
      priority: payload.priority,
      location: payload.location,
      latitude: payload.latitude,
      longitude: payload.longitude,
      status: "Pending",
      assignedMechanicId: null,
      assignedMechanicName: null,
      assignedMechanicWorkshop: null,
      assignedMechanicSpecialization: null,
      assignedMechanicPhone: null,
      cancellationReason: null,
      cancelledByRole: null,
      cancelledAt: null,
      lastDeclinedReason: null,
      lastDeclinedAt: null,
      assignedAt: null,
      acceptedAt: null,
      repairStartedAt: null,
      completedAt: null,
      createdAt: now,
      updatedAt: now
    };
    requests.push(request);

    if (photoMeta) {
      requestPhotos.set(request.id, {
        id: nextPhotoId++,
        requestId: request.id,
        ...photoMeta,
        createdAt: now
      });
    }

    return formatRequest(request);
  };

  const listRequests = async (user, options = {}) => {
    const scope = options.scope || "";
    let list;
    if (user.role === "admin") {
      if (scope === "customer") {
        list = requests.filter((r) => r.customerId === user.id);
      } else if (scope === "mechanic") {
        throw new AppError(403, "Approved mechanic account required.");
      } else {
        list = [...requests];
      }
    } else if (scope === "customer") {
      list = requests.filter((r) => r.customerId === user.id);
    } else if (scope === "mechanic") {
      const mechanic = await findApprovedMechanicByUserId(user.id);
      if (!mechanic) {
        throw new AppError(403, "Approved mechanic account required.");
      }
      list = requests.filter((r) => r.assignedMechanicId === mechanic.id);
    } else if (scope === "all") {
      throw new AppError(403, "Access denied. Insufficient permissions.");
    } else if (user.role === "mechanic") {
      // Backwards-compatible default for legacy mechanic API clients omitting scope
      const mechanic = await findApprovedMechanicByUserId(user.id);
      if (!mechanic) {
        throw new AppError(403, "Approved mechanic account required.");
      }
      list = requests.filter((r) => r.assignedMechanicId === mechanic.id);
    } else {
      list = requests.filter((r) => r.customerId === user.id);
    }

    list.sort((a, b) => b.createdAt - a.createdAt);

    if (
      options.status &&
      ["Pending", "Assigned", "Accepted", "Repairing", "Completed", "Cancelled"].includes(
        options.status
      )
    ) {
      list = list.filter((r) => r.status === options.status);
    }

    const total = list.length;
    if (options.paginated) {
      list = list.slice(options.skip, options.skip + options.limit);
      return {
        items: list.map(formatRequest),
        pagination: {
          page: options.page,
          limit: options.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / options.limit))
        }
      };
    }

    return list.map(formatRequest);
  };

  const getRequestByIdForUser = async (user, requestId) => {
    const request = requests.find((r) => r.id === requestId);
    if (!request) {
      throw new AppError(404, "Request not found.");
    }
    if (user.role === "admin") return formatRequest(request);
    if (request.customerId === user.id) {
      return formatRequest(request);
    }
    const mechanic = await findApprovedMechanicByUserId(user.id);
    if (mechanic && request.assignedMechanicId === mechanic.id) {
      return formatRequest(request);
    }
    throw new AppError(403, "Access denied.");
  };

  const getRequestPhotoRecord = async (user, requestId) => {
    const request = requests.find((r) => r.id === requestId);
    if (!request) {
      throw new AppError(404, "Request not found.");
    }
    let allowed = user.role === "admin" || request.customerId === user.id;
    if (!allowed) {
      const mechanic = await findApprovedMechanicByUserId(user.id);
      allowed = Boolean(mechanic && request.assignedMechanicId === mechanic.id);
    }
    if (!allowed) {
      throw new AppError(403, "Access denied.");
    }
    const photo = requestPhotos.get(request.id);
    if (!photo) {
      throw new AppError(404, "No vehicle photograph attached to this request.");
    }
    return photo;
  };

  const recordHistory = ({ requestId, mechanicId, actorUserId, event, reason = null }) => {
    assignmentHistory.push({
      id: nextHistoryId++,
      requestId,
      mechanicId,
      actorUserId,
      event,
      reason,
      createdAt: new Date()
    });
  };

  const assignMechanic = async (requestId, mechanicId, actorUserId) => {
    // Synchronous critical section in single-threaded JS guarantees atomic behavior
    const request = requests.find((r) => r.id === requestId);
    if (!request) {
      throw new AppError(404, "Request not found.");
    }
    if (request.status !== "Pending" || request.assignedMechanicId !== null) {
      throw new AppError(
        409,
        `Only pending unassigned requests can be assigned (current status: ${request.status}).`
      );
    }
    const profile = mechanicProfiles.find((p) => p.id === mechanicId);
    const app = profile ? mechanicApplications.find((a) => a.id === profile.applicationId) : null;
    if (!profile || !app || app.status !== "Approved") {
      throw new AppError(404, "Approved mechanic not found.");
    }
    const mechUser = users.find((u) => u.id === profile.userId);
    if (!mechUser || mechUser.role === "admin") {
      throw new AppError(409, "Selected mechanic account is not active.");
    }
    if (request.customerId === profile.userId) {
      throw new AppError(409, "A mechanic cannot be assigned to their own service request.");
    }
    if (!profile.available || countActiveJobsForMechanic(profile.id) > 0) {
      throw new AppError(409, "Selected mechanic is currently unavailable.");
    }

    const now = new Date();
    profile.available = false;
    profile.updatedAt = now;
    request.status = "Assigned";
    request.assignedMechanicId = profile.id;
    request.assignedMechanicName = profile.fullName;
    request.assignedMechanicWorkshop = profile.workshopName;
    request.assignedMechanicSpecialization = profile.specialization;
    request.assignedMechanicPhone = profile.phoneNumber;
    request.assignedAt = now;
    request.updatedAt = now;

    recordHistory({
      requestId: request.id,
      mechanicId: profile.id,
      actorUserId,
      event: "Assigned"
    });

    return formatRequest(request);
  };

  const acceptRequest = async (requestId, user) => {
    const profile = await findApprovedMechanicByUserId(user.id);
    if (!profile) {
      throw new AppError(403, "Approved mechanic account required.");
    }
    const request = requests.find((r) => r.id === requestId);
    if (!request) {
      throw new AppError(404, "Request not found.");
    }
    if (request.assignedMechanicId !== profile.id) {
      throw new AppError(403, "This request is not assigned to you.");
    }
    if (request.status !== "Assigned") {
      throw new AppError(409, "This request cannot be accepted in its current status.");
    }
    const now = new Date();
    request.status = "Accepted";
    request.acceptedAt = now;
    request.updatedAt = now;
    recordHistory({
      requestId: request.id,
      mechanicId: profile.id,
      actorUserId: user.id,
      event: "Accepted"
    });
    return formatRequest(request);
  };

  const declineRequest = async (requestId, user, reason = null) => {
    const profile = mechanicProfiles.find((p) => p.userId === Number(user.id));
    const mechUser = profile ? users.find((u) => u.id === profile.userId) : null;
    const app = profile ? mechanicApplications.find((a) => a.id === profile.applicationId) : null;
    if (!profile || !mechUser || mechUser.role === "admin" || !app || app.status !== "Approved") {
      throw new AppError(403, "Approved mechanic account required.");
    }
    const request = requests.find((r) => r.id === requestId);
    if (!request) {
      throw new AppError(404, "Request not found.");
    }
    if (request.assignedMechanicId !== profile.id) {
      throw new AppError(403, "This request is not assigned to you.");
    }
    if (request.status !== "Assigned") {
      throw new AppError(409, "Only newly assigned requests can be declined.");
    }
    const now = new Date();
    const declinedReason = reason || "Declined by assigned mechanic";
    request.status = "Pending";
    request.assignedMechanicId = null;
    request.assignedMechanicName = null;
    request.assignedMechanicWorkshop = null;
    request.assignedMechanicSpecialization = null;
    request.assignedMechanicPhone = null;
    request.assignedAt = null;
    request.lastDeclinedReason = declinedReason;
    request.lastDeclinedAt = now;
    request.updatedAt = now;

    recordHistory({
      requestId: request.id,
      mechanicId: profile.id,
      actorUserId: user.id,
      event: "Declined",
      reason: declinedReason
    });

    if (countActiveJobsForMechanic(profile.id) === 0) {
      profile.available = true;
      profile.updatedAt = now;
    }

    return formatRequest(request);
  };

  const updateRequestStatus = async (requestId, user, nextStatus) => {
    const profile = mechanicProfiles.find((p) => p.userId === Number(user.id));
    const mechUser = profile ? users.find((u) => u.id === profile.userId) : null;
    const app = profile ? mechanicApplications.find((a) => a.id === profile.applicationId) : null;
    if (!profile || !mechUser || mechUser.role === "admin" || !app || app.status !== "Approved") {
      throw new AppError(403, "Approved mechanic account required.");
    }
    const request = requests.find((r) => r.id === requestId);
    if (!request) {
      throw new AppError(404, "Request not found.");
    }
    if (request.assignedMechanicId !== profile.id) {
      throw new AppError(403, "This request is not assigned to you.");
    }
    const allowed = MECHANIC_STATUS_TRANSITIONS[request.status] || [];
    if (!allowed.includes(nextStatus)) {
      throw new AppError(400, "Invalid request status transition.");
    }
    const now = new Date();
    request.status = nextStatus;
    request.updatedAt = now;
    if (nextStatus === "Repairing") {
      request.repairStartedAt = now;
      profile.available = false;
      profile.updatedAt = now;
    } else if (nextStatus === "Completed") {
      request.completedAt = now;
      profile.totalJobs = (profile.totalJobs || 0) + 1;
      profile.available = countActiveJobsForMechanic(profile.id) === 0;
      profile.updatedAt = now;
    }
    recordHistory({
      requestId: request.id,
      mechanicId: profile.id,
      actorUserId: user.id,
      event: nextStatus
    });
    return formatRequest(request);
  };

  const cancelRequest = async (requestId, user, reason = null) => {
    const request = requests.find((r) => r.id === requestId);
    if (!request) {
      throw new AppError(404, "Request not found.");
    }
    if (user.role === "admin") {
      if (["Completed", "Cancelled"].includes(request.status)) {
        throw new AppError(
          409,
          `Cannot cancel a request that is already ${request.status}.`
        );
      }
    } else {
      if (request.customerId !== user.id) {
        throw new AppError(403, "You can only cancel your own requests.");
      }
      if (!["Pending", "Assigned"].includes(request.status)) {
        throw new AppError(
          409,
          "Only pending or newly assigned requests can be cancelled by customers."
        );
      }
    }

    const previousMechanicId = request.assignedMechanicId;
    const wasActive = ACTIVE_JOB_STATUS_SET.has(request.status);
    const now = new Date();
    const actingRole = user.role === "admin" ? "admin" : "customer";
    const cancelReason =
      reason ||
      (actingRole === "admin" ? "Cancelled by administrator" : "Cancelled by customer");

    request.status = "Cancelled";
    request.cancellationReason = cancelReason;
    request.cancelledByRole = actingRole;
    request.cancelledAt = now;
    request.updatedAt = now;

    recordHistory({
      requestId: request.id,
      mechanicId: previousMechanicId,
      actorUserId: user.id,
      event: "Cancelled",
      reason: cancelReason
    });

    if (previousMechanicId && wasActive && countActiveJobsForMechanic(previousMechanicId) === 0) {
      const profile = mechanicProfiles.find((p) => p.id === previousMechanicId);
      if (profile) {
        profile.available = true;
        profile.updatedAt = now;
      }
    }

    return formatRequest(request);
  };

  const deleteRequest = async (requestId) => {
    const idx = requests.findIndex((r) => r.id === requestId);
    if (idx === -1) {
      throw new AppError(404, "Request not found.");
    }
    const [removed] = requests.splice(idx, 1);
    const photo = requestPhotos.get(removed.id) || null;
    requestPhotos.delete(removed.id);

    for (let i = assignmentHistory.length - 1; i >= 0; i--) {
      if (assignmentHistory[i].requestId === removed.id) {
        assignmentHistory.splice(i, 1);
      }
    }

    if (
      removed.assignedMechanicId &&
      ACTIVE_JOB_STATUS_SET.has(removed.status) &&
      countActiveJobsForMechanic(removed.assignedMechanicId) === 0
    ) {
      const profile = mechanicProfiles.find((p) => p.id === removed.assignedMechanicId);
      if (profile) {
        profile.available = true;
        profile.updatedAt = new Date();
      }
    }

    return { deleted: removed, photo };
  };

  const listDirectoryEntries = async (options = {}) => {
    let list = [...directoryEntries];
    if (!options.includeInactive) {
      list = list.filter((e) => e.active !== false);
    }
    if (options.category && options.category !== "All") {
      list = list.filter((e) => e.category === options.category);
    }
    return list.sort((a, b) => Number(a.isDemo) - Number(b.isDemo) || a.name.localeCompare(b.name));
  };

  const createDirectoryEntry = async (payload, creatorId) => {
    const now = new Date();
    const entry = {
      id: nextDirectoryId++,
      name: payload.name,
      category: payload.category,
      address: payload.address,
      phone: payload.phone,
      latitude: payload.latitude,
      longitude: payload.longitude,
      hours: payload.hours,
      description: payload.description,
      isDemo: Boolean(payload.isDemo),
      active: payload.active !== false,
      createdById: creatorId,
      createdAt: now,
      updatedAt: now
    };
    directoryEntries.push(entry);
    return entry;
  };

  const updateDirectoryEntry = async (id, payload) => {
    const entry = directoryEntries.find((e) => e.id === id);
    if (!entry) {
      throw new AppError(404, "Directory entry not found.");
    }
    Object.assign(entry, {
      name: payload.name,
      category: payload.category,
      address: payload.address,
      phone: payload.phone,
      latitude: payload.latitude,
      longitude: payload.longitude,
      hours: payload.hours,
      description: payload.description,
      isDemo: Boolean(payload.isDemo),
      active: payload.active !== false,
      updatedAt: new Date()
    });
    return entry;
  };

  const deleteDirectoryEntry = async (id) => {
    const idx = directoryEntries.findIndex((e) => e.id === id);
    if (idx === -1) {
      throw new AppError(404, "Directory entry not found.");
    }
    const [removed] = directoryEntries.splice(idx, 1);
    return removed;
  };

  const createPasswordResetToken = async (userId, tokenHash, expiresAt) => {
    const now = new Date();
    for (const token of passwordResetTokens) {
      if (token.userId === userId && token.usedAt === null) {
        token.usedAt = now;
      }
    }
    const record = {
      id: nextResetTokenId++,
      userId,
      tokenHash,
      expiresAt,
      usedAt: null,
      createdAt: now
    };
    passwordResetTokens.push(record);
    return {
      id: record.id,
      userId: record.userId,
      expiresAt: record.expiresAt,
      createdAt: record.createdAt
    };
  };

  const invalidatePasswordResetToken = async (tokenHash) => {
    if (!tokenHash) return;
    const now = new Date();
    for (const token of passwordResetTokens) {
      if (token.tokenHash === tokenHash && token.usedAt === null) {
        token.usedAt = now;
      }
    }
  };

  const consumePasswordResetTokenAndResetPassword = async (tokenHash, newPasswordHash) => {
    const now = new Date();
    const record = passwordResetTokens.find((t) => t.tokenHash === tokenHash);

    if (!record) {
      throw new AppError(400, "This password reset link is invalid or has expired.");
    }
    if (record.usedAt !== null) {
      throw new AppError(400, "This password reset link has already been used.");
    }
    if (record.expiresAt <= now) {
      throw new AppError(400, "This password reset link has expired. Please request a new one.");
    }

    record.usedAt = now;
    for (const token of passwordResetTokens) {
      if (token.userId === record.userId && token.usedAt === null) {
        token.usedAt = now;
      }
    }

    const user = users.find((u) => u.id === record.userId);
    if (!user) {
      throw new AppError(400, "This password reset link is invalid or has expired.");
    }
    user.passwordHash = newPasswordHash;
    user.tokenVersion = (user.tokenVersion ?? 0) + 1;
    user.updatedAt = now;

    return { id: user.id, role: user.role, tokenVersion: user.tokenVersion };
  };

  return {
    mode: "dev-memory",
    init,
    healthCheck,
    close,
    findUserById,
    findUserByEmail,
    createUser,
    hasAdmin,
    ensureEnvAdmin,
    getSafeUser,
    buildAuthUserPayload,
    revokeToken,
    isTokenRevoked,
    createPasswordResetToken,
    invalidatePasswordResetToken,
    consumePasswordResetTokenAndResetPassword,
    _inspectPasswordResetTokensForTests: () => passwordResetTokens.map((t) => ({ ...t })),
    applyMechanic,
    listMechanicApplications,
    listApprovedMechanics,
    approveMechanic,
    rejectMechanic,
    findApprovedMechanicByUserId,
    findMechanicApplicationByUserId,
    listServices,
    createRequest,
    listRequests,
    getRequestByIdForUser,
    getRequestPhotoRecord,
    assignMechanic,
    acceptRequest,
    declineRequest,
    updateRequestStatus,
    cancelRequest,
    deleteRequest,
    listDirectoryEntries,
    createDirectoryEntry,
    updateDirectoryEntry,
    deleteDirectoryEntry
  };
};

module.exports = { createDevMemoryStore };
