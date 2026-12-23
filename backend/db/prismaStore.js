const { PrismaClient } = require("@prisma/client");
const {
  SERVICE_CATEGORIES,
  DEMO_DIRECTORY_ENTRIES,
  ACTIVE_JOB_STATUSES,
  ACTIVE_JOB_STATUS_SET,
  MECHANIC_STATUS_TRANSITIONS
} = require("./constants");
const { AppError, normalizeEmail } = require("../utils/validation");
const { createSafeStartupError } = require("../utils/logger");

const formatRequestRecord = (req, photo = req.photo, history = req.history) => {
  if (!req) return null;
  const { photo: _p, history: _h, serviceCategory: _sc, ...rest } = req;
  return {
    ...rest,
    hasPhoto: Boolean(photo),
    photoUrl: photo ? `/requests/${req.id}/photo` : null,
    history: Array.isArray(history)
      ? history.map((item) => ({
          id: item.id,
          event: item.event,
          reason: item.reason,
          mechanicId: item.mechanicId,
          actorUserId: item.actorUserId,
          createdAt: item.createdAt
        }))
      : []
  };
};

const formatMechanicProfile = (profile, activeCount = 0) => ({
  id: profile.id,
  userId: profile.userId,
  applicationId: profile.applicationId,
  fullName: profile.fullName,
  phoneNumber: profile.phoneNumber,
  email: profile.email,
  workshopName: profile.workshopName,
  experience: profile.experience,
  specialization: profile.specialization,
  address: profile.address,
  latitude: profile.latitude,
  longitude: profile.longitude,
  status: "Approved",
  totalJobs: profile.totalJobs,
  available: Boolean(profile.available) && activeCount === 0,
  activeJobs: activeCount,
  createdAt: profile.createdAt,
  updatedAt: profile.updatedAt
});

const diagnoseDatabaseConnectionError = (rawUrl, error) => {
  const value = typeof rawUrl === "string" ? rawUrl : "";
  const trimmed = value.trim();
  const hints = [];

  if (/^DATABASE_URL\s*=/i.test(trimmed)) {
    hints.push('Remove the leading "DATABASE_URL=" prefix from the secret value.');
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    hints.push("Remove surrounding quotes from the DATABASE_URL secret value.");
  }
  if (value && value !== trimmed) {
    hints.push("Remove leading or trailing whitespace from DATABASE_URL.");
  }

  const withoutScheme = trimmed.replace(/^postgres(?:ql)?:\/\//i, "");
  const authorityPart = withoutScheme.split(/[/?#]/)[0] || "";
  const atCount = (authorityPart.match(/@/g) || []).length;
  if (atCount > 1) {
    hints.push(
      'Password contains an unencoded "@" character; encode "@" as "%40" (and other special characters) in DATABASE_URL.'
    );
  }

  try {
    const parsed = new URL(trimmed);
    const isSupabasePooler = /pooler\.supabase\.com$/i.test(parsed.hostname);
    if (isSupabasePooler && parsed.username === "postgres") {
      hints.push(
        "Supabase Session Pooler requires the username format postgres.<PROJECT_REF>, not plain postgres."
      );
    }
    if (isSupabasePooler && parsed.searchParams.get("sslmode") !== "require") {
      hints.push("Include sslmode=require for hosted Supabase PostgreSQL.");
    }
    if (isSupabasePooler && (parsed.port || "5432") === "6543" && parsed.searchParams.get("pgbouncer") !== "true") {
      hints.push("Port 6543 (Transaction Pooler) requires pgbouncer=true, or use port 5432 (Session Pooler).");
    }
  } catch {
    if (trimmed) {
      hints.push(
        "DATABASE_URL could not be parsed as a valid URI; verify special characters in the password are URL-encoded."
      );
    }
  }

  const sanitizedMessage = String(error?.message || error || "Database connection failed.")
    .replace(/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "postgresql://[REDACTED]");

  const isAuthError =
    error?.errorCode === "P1000" ||
    /authentication failed/i.test(sanitizedMessage);

  if (isAuthError) {
    hints.push(
      "Verify the database password matches your current Supabase password (resetting the password invalidates the old value) and that special characters are URL-encoded."
    );
  }

  if (hints.length === 0) {
    return sanitizedMessage;
  }

  return `${sanitizedMessage}\nConfiguration hints:\n- ${hints.join("\n- ")}`;
};

const createPrismaStore = () => {
  const prisma = new PrismaClient();

  const getSafeUser = (user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role,
    createdAt: user.createdAt
  });

  const init = async () => {
    try {
      await prisma.$connect();
    } catch (error) {
      const diagnostic = diagnoseDatabaseConnectionError(process.env.DATABASE_URL, error);
      throw createSafeStartupError(diagnostic, {
        code: error?.errorCode || error?.code
      });
    }

    // Ensure core 5 service categories exist idempotently
    for (const category of SERVICE_CATEGORIES) {
      await prisma.serviceCategory.upsert({
        where: { slug: category.slug },
        update: {
          name: category.name,
          description: category.description,
          sortOrder: category.sortOrder,
          active: true
        },
        create: category
      });
    }

    // Seed demo directory entries only if table is empty
    const dirCount = await prisma.directoryEntry.count();
    if (dirCount === 0 && process.env.NODE_ENV !== "production") {
      for (const entry of DEMO_DIRECTORY_ENTRIES) {
        await prisma.directoryEntry.create({ data: entry });
      }
    }
  };

  const healthCheck = async () => {
    await prisma.$queryRaw`SELECT 1`;
    return { database: "postgresql", status: "connected" };
  };

  const close = async () => {
    await prisma.$disconnect();
  };

  const findUserById = async (id) => {
    const num = Number(id);
    if (!Number.isInteger(num) || num <= 0) return null;
    return prisma.user.findUnique({ where: { id: num } });
  };

  const findUserByEmail = async (email) => {
    if (!email) return null;
    return prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
  };

  const createUser = async ({ name, email, phone, passwordHash, role = "customer" }) => {
    try {
      return await prisma.user.create({
        data: {
          name,
          email: normalizeEmail(email),
          phone,
          passwordHash,
          role
        }
      });
    } catch (error) {
      if (error.code === "P2002") {
        throw new AppError(409, "Email already registered.");
      }
      throw error;
    }
  };

  const hasAdmin = async () => {
    const count = await prisma.user.count({ where: { role: "admin" } });
    return count > 0;
  };

  const ensureEnvAdmin = async ({ name, email, phone, passwordHash }) => {
    const normalized = normalizeEmail(email);
    const existing = await prisma.user.findUnique({ where: { email: normalized } });
    if (existing) {
      if (existing.role !== "admin") {
        console.warn(
          `Existing account for ${normalized} has role "${existing.role}"; refusing to overwrite role from environment.`
        );
      }
      return existing;
    }
    return prisma.user.create({
      data: {
        name,
        email: normalized,
        phone,
        passwordHash,
        role: "admin"
      }
    });
  };

  const buildAuthUserPayload = async (user) => {
    const [application, profile] = await Promise.all([
      prisma.mechanicApplication.findUnique({ where: { userId: user.id } }),
      prisma.mechanicProfile.findUnique({ where: { userId: user.id } })
    ]);

    const isAdmin = user.role === "admin";
    const isCustomer = !isAdmin;
    const isApprovedMechanic =
      !isAdmin && Boolean(profile && application && application.status === "Approved");

    let activeJobs = 0;
    if (isApprovedMechanic) {
      activeJobs = await prisma.serviceRequest.count({
        where: {
          assignedMechanicId: profile.id,
          status: { in: ACTIVE_JOB_STATUSES }
        }
      });
    }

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
      mechanicProfile: isApprovedMechanic ? formatMechanicProfile(profile, activeJobs) : null
    };
  };

  const cleanupRevokedTokens = async () => {
    await prisma.revokedToken.deleteMany({
      where: { expiresAt: { lte: new Date() } }
    });
  };

  const revokeToken = async (jti, expSeconds) => {
    if (!jti) return;
    const expiresAt =
      typeof expSeconds === "number"
        ? new Date(expSeconds * 1000)
        : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await prisma.revokedToken.upsert({
      where: { jti },
      update: { expiresAt },
      create: { jti, expiresAt }
    });
    // Opportunistic expired cleanup (fire and forget safely)
    cleanupRevokedTokens().catch(() => {});
  };

  const isTokenRevoked = async (jti) => {
    if (!jti) return false;
    const record = await prisma.revokedToken.findUnique({ where: { jti } });
    if (!record) return false;
    if (record.expiresAt <= new Date()) {
      await prisma.revokedToken.delete({ where: { jti } }).catch(() => {});
      return false;
    }
    return true;
  };

  const applyMechanic = async (user, payload) => {
    const existing = await prisma.mechanicApplication.findUnique({
      where: { userId: user.id }
    });
    if (existing) {
      throw new AppError(
        409,
        `You have already submitted an application (current status: ${existing.status}).`
      );
    }

    const application = await prisma.mechanicApplication.create({
      data: {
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
        status: "Pending"
      }
    });

    return {
      ...application,
      rating: 0,
      totalJobs: 0,
      available: true,
      joinedAt: application.createdAt
    };
  };

  const listMechanicApplications = async (options = {}) => {
    const where = {};
    if (options.status && ["Pending", "Approved", "Rejected"].includes(options.status)) {
      where.status = options.status;
    }

    const [applications, activeCounts] = await Promise.all([
      prisma.mechanicApplication.findMany({
        where,
        include: { mechanicProfile: true },
        orderBy: { createdAt: "desc" },
        ...(options.paginated ? { skip: options.skip, take: options.limit } : {})
      }),
      prisma.serviceRequest.groupBy({
        by: ["assignedMechanicId"],
        where: {
          status: { in: ACTIVE_JOB_STATUSES },
          assignedMechanicId: { not: null }
        },
        _count: { id: true }
      })
    ]);

    const activeMap = new Map(
      activeCounts.map((row) => [row.assignedMechanicId, row._count.id])
    );

    const items = applications.map((app) => {
      const profile = app.mechanicProfile;
      const activeJobs = profile ? activeMap.get(profile.id) || 0 : 0;
      const { mechanicProfile: _mp, ...rest } = app;
      return {
        ...rest,
        mechanicId: profile ? profile.id : null,
        totalJobs: profile ? profile.totalJobs : 0,
        available: profile ? Boolean(profile.available) && activeJobs === 0 : false,
        activeJobs
      };
    });

    if (options.paginated) {
      const total = await prisma.mechanicApplication.count({ where });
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
    const [profiles, activeCounts] = await Promise.all([
      prisma.mechanicProfile.findMany({
        where: {
          user: { role: { not: "admin" } },
          application: { status: "Approved" }
        },
        orderBy: { fullName: "asc" }
      }),
      prisma.serviceRequest.groupBy({
        by: ["assignedMechanicId"],
        where: {
          status: { in: ACTIVE_JOB_STATUSES },
          assignedMechanicId: { not: null }
        },
        _count: { id: true }
      })
    ]);

    const activeMap = new Map(
      activeCounts.map((row) => [row.assignedMechanicId, row._count.id])
    );

    return profiles.map((profile) =>
      formatMechanicProfile(profile, activeMap.get(profile.id) || 0)
    );
  };

  const approveMechanic = async (applicationId, reviewerId) => {
    return prisma.$transaction(async (tx) => {
      const application = await tx.mechanicApplication.findUnique({
        where: { id: applicationId },
        include: { user: true }
      });

      if (!application) {
        throw new AppError(404, "Mechanic application not found.");
      }

      if (application.status !== "Pending") {
        throw new AppError(
          409,
          `Cannot approve this application because its status is ${application.status}.`
        );
      }

      if (!application.user) {
        throw new AppError(404, "Associated user account not found.");
      }

      if (application.user.role === "admin") {
        throw new AppError(409, "Cannot change an admin account role to mechanic.");
      }

      // Retain the user's customer role on approval so dual customer + mechanic access works seamlessly.
      const updatedApp = await tx.mechanicApplication.update({
        where: { id: applicationId },
        data: {
          status: "Approved",
          rejectionReason: null,
          reviewedById: reviewerId,
          reviewedAt: new Date()
        }
      });

      const profile = await tx.mechanicProfile.upsert({
        where: { userId: application.userId },
        update: {
          fullName: application.fullName,
          phoneNumber: application.phoneNumber,
          email: application.email,
          workshopName: application.workshopName,
          experience: application.experience,
          specialization: application.specialization,
          address: application.address,
          latitude: application.latitude,
          longitude: application.longitude,
          available: true
        },
        create: {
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
          totalJobs: 0
        }
      });

      return {
        ...updatedApp,
        mechanicId: profile.id,
        totalJobs: profile.totalJobs,
        available: profile.available
      };
    });
  };

  const rejectMechanic = async (applicationId, reviewerId, reason = null) => {
    return prisma.$transaction(async (tx) => {
      const application = await tx.mechanicApplication.findUnique({
        where: { id: applicationId },
        include: { user: true }
      });

      if (!application) {
        throw new AppError(404, "Mechanic application not found.");
      }

      if (application.status !== "Pending") {
        throw new AppError(
          409,
          `Cannot reject this application because its status is ${application.status}.`
        );
      }

      const updatedApp = await tx.mechanicApplication.update({
        where: { id: applicationId },
        data: {
          status: "Rejected",
          rejectionReason: reason || null,
          reviewedById: reviewerId,
          reviewedAt: new Date()
        }
      });

      if (application.user && application.user.role === "mechanic") {
        await tx.user.update({
          where: { id: application.userId },
          data: { role: "customer" }
        });
      }

      await tx.mechanicProfile.deleteMany({
        where: { userId: application.userId }
      });

      return updatedApp;
    });
  };

  const findApprovedMechanicByUserId = async (userId) => {
    const profile = await prisma.mechanicProfile.findUnique({
      where: { userId: Number(userId) },
      include: { user: true, application: true }
    });
    if (
      !profile ||
      !profile.user ||
      profile.user.role === "admin" ||
      !profile.application ||
      profile.application.status !== "Approved"
    ) {
      return null;
    }
    const activeJobs = await prisma.serviceRequest.count({
      where: {
        assignedMechanicId: profile.id,
        status: { in: ACTIVE_JOB_STATUSES }
      }
    });
    return formatMechanicProfile(profile, activeJobs);
  };

  const findMechanicApplicationByUserId = async (userId) => {
    return prisma.mechanicApplication.findUnique({
      where: { userId: Number(userId) }
    });
  };

  const listServices = async () => {
    const categories = await prisma.serviceCategory.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" }
    });
    return categories;
  };

  const createRequest = async (user, payload, photoMeta = null) => {
    return prisma.$transaction(async (tx) => {
      const category = payload.problemType
        ? await tx.serviceCategory.findUnique({ where: { name: payload.problemType } })
        : null;

      const created = await tx.serviceRequest.create({
        data: {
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
          ...(photoMeta
            ? {
                photo: {
                  create: {
                    storageProvider: photoMeta.storageProvider,
                    storageKey: photoMeta.storageKey,
                    originalName: photoMeta.originalName,
                    mimeType: photoMeta.mimeType,
                    sizeBytes: photoMeta.sizeBytes
                  }
                }
              }
            : {})
        },
        include: { photo: true, history: true }
      });

      return formatRequestRecord(created);
    });
  };

  const listRequests = async (user, options = {}) => {
    const where = {};

    const scope = options.scope || "";
    if (user.role === "admin") {
      if (scope === "customer") {
        where.customerId = user.id;
      } else if (scope === "mechanic") {
        throw new AppError(403, "Approved mechanic account required.");
      }
      // Admin with no scope or scope=all sees all requests
    } else if (scope === "customer") {
      where.customerId = user.id;
    } else if (scope === "mechanic") {
      const mechanic = await findApprovedMechanicByUserId(user.id);
      if (!mechanic) {
        throw new AppError(403, "Approved mechanic account required.");
      }
      where.assignedMechanicId = mechanic.id;
    } else if (scope === "all") {
      throw new AppError(403, "Access denied. Insufficient permissions.");
    } else if (user.role === "mechanic") {
      // Backwards-compatible default for legacy mechanic API clients omitting scope
      const mechanic = await findApprovedMechanicByUserId(user.id);
      if (!mechanic) {
        throw new AppError(403, "Approved mechanic account required.");
      }
      where.assignedMechanicId = mechanic.id;
    } else {
      where.customerId = user.id;
    }

    if (
      options.status &&
      ["Pending", "Assigned", "Accepted", "Repairing", "Completed", "Cancelled"].includes(
        options.status
      )
    ) {
      where.status = options.status;
    }

    const rows = await prisma.serviceRequest.findMany({
      where,
      include: {
        photo: true,
        history: { orderBy: { createdAt: "desc" }, take: 10 }
      },
      orderBy: { createdAt: "desc" },
      ...(options.paginated ? { skip: options.skip, take: options.limit } : {})
    });

    const items = rows.map((row) => formatRequestRecord(row));

    if (options.paginated) {
      const total = await prisma.serviceRequest.count({ where });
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

  const getRequestByIdForUser = async (user, requestId) => {
    const row = await prisma.serviceRequest.findUnique({
      where: { id: requestId },
      include: {
        photo: true,
        history: { orderBy: { createdAt: "desc" } }
      }
    });

    if (!row) {
      throw new AppError(404, "Request not found.");
    }

    if (user.role === "admin") {
      return formatRequestRecord(row);
    }

    if (row.customerId === user.id) {
      return formatRequestRecord(row);
    }

    const mechanic = await findApprovedMechanicByUserId(user.id);
    if (mechanic && row.assignedMechanicId === mechanic.id) {
      return formatRequestRecord(row);
    }

    throw new AppError(403, "Access denied.");
  };

  const getRequestPhotoRecord = async (user, requestId) => {
    const row = await prisma.serviceRequest.findUnique({
      where: { id: requestId },
      include: { photo: true }
    });

    if (!row) {
      throw new AppError(404, "Request not found.");
    }

    let allowed = user.role === "admin" || row.customerId === user.id;
    if (!allowed) {
      const mechanic = await findApprovedMechanicByUserId(user.id);
      allowed = Boolean(mechanic && row.assignedMechanicId === mechanic.id);
    }

    if (!allowed) {
      throw new AppError(403, "Access denied.");
    }

    if (!row.photo) {
      throw new AppError(404, "No vehicle photograph attached to this request.");
    }

    return row.photo;
  };

  // Transactional, race-condition-safe assignment
  const assignMechanic = async (requestId, mechanicId, actorUserId) => {
    return prisma.$transaction(async (tx) => {
      const request = await tx.serviceRequest.findUnique({ where: { id: requestId } });
      if (!request) {
        throw new AppError(404, "Request not found.");
      }

      if (request.status !== "Pending" || request.assignedMechanicId !== null) {
        throw new AppError(
          409,
          `Only pending unassigned requests can be assigned (current status: ${request.status}).`
        );
      }

      const mechanic = await tx.mechanicProfile.findUnique({
        where: { id: mechanicId },
        include: { user: true, application: true }
      });

      if (!mechanic || !mechanic.application || mechanic.application.status !== "Approved") {
        throw new AppError(404, "Approved mechanic not found.");
      }

      if (!mechanic.user || mechanic.user.role === "admin") {
        throw new AppError(409, "Selected mechanic account is not active.");
      }

      if (request.customerId === mechanic.userId) {
        throw new AppError(409, "A mechanic cannot be assigned to their own service request.");
      }

      const activeJobs = await tx.serviceRequest.count({
        where: {
          assignedMechanicId: mechanic.id,
          status: { in: ACTIVE_JOB_STATUSES }
        }
      });

      if (!mechanic.available || activeJobs > 0) {
        throw new AppError(409, "Selected mechanic is currently unavailable.");
      }

      // Conditional update on mechanic availability to guard against concurrent assignments
      const lockedMechanic = await tx.mechanicProfile.updateMany({
        where: { id: mechanic.id, available: true },
        data: { available: false }
      });

      if (lockedMechanic.count !== 1) {
        throw new AppError(409, "Selected mechanic was just assigned to another job.");
      }

      // Conditional update on request status to guard against duplicate assignment
      const assignedAt = new Date();
      const lockedRequest = await tx.serviceRequest.updateMany({
        where: { id: requestId, status: "Pending", assignedMechanicId: null },
        data: {
          status: "Assigned",
          assignedMechanicId: mechanic.id,
          assignedMechanicName: mechanic.fullName,
          assignedMechanicWorkshop: mechanic.workshopName,
          assignedMechanicSpecialization: mechanic.specialization,
          assignedMechanicPhone: mechanic.phoneNumber,
          assignedAt
        }
      });

      if (lockedRequest.count !== 1) {
        throw new AppError(409, "Request was already assigned or updated concurrently.");
      }

      await tx.assignmentHistory.create({
        data: {
          requestId,
          mechanicId: mechanic.id,
          actorUserId,
          event: "Assigned",
          reason: null
        }
      });

      const updated = await tx.serviceRequest.findUnique({
        where: { id: requestId },
        include: { photo: true, history: { orderBy: { createdAt: "desc" }, take: 10 } }
      });

      return formatRequestRecord(updated);
    });
  };

  const acceptRequest = async (requestId, user) => {
    return prisma.$transaction(async (tx) => {
      const profile = await tx.mechanicProfile.findUnique({
        where: { userId: user.id },
        include: { user: true, application: true }
      });

      if (
        !profile ||
        !profile.user ||
        profile.user.role === "admin" ||
        !profile.application ||
        profile.application.status !== "Approved"
      ) {
        throw new AppError(403, "Approved mechanic account required.");
      }

      const request = await tx.serviceRequest.findUnique({ where: { id: requestId } });
      if (!request) {
        throw new AppError(404, "Request not found.");
      }

      if (request.assignedMechanicId !== profile.id) {
        throw new AppError(403, "This request is not assigned to you.");
      }

      if (request.status !== "Assigned") {
        throw new AppError(409, "This request cannot be accepted in its current status.");
      }

      const updatedCount = await tx.serviceRequest.updateMany({
        where: { id: requestId, assignedMechanicId: profile.id, status: "Assigned" },
        data: {
          status: "Accepted",
          acceptedAt: new Date()
        }
      });

      if (updatedCount.count !== 1) {
        throw new AppError(409, "Request state changed concurrently.");
      }

      await tx.assignmentHistory.create({
        data: {
          requestId,
          mechanicId: profile.id,
          actorUserId: user.id,
          event: "Accepted"
        }
      });

      const updated = await tx.serviceRequest.findUnique({
        where: { id: requestId },
        include: { photo: true, history: { orderBy: { createdAt: "desc" }, take: 10 } }
      });

      return formatRequestRecord(updated);
    });
  };

  const declineRequest = async (requestId, user, reason = null) => {
    return prisma.$transaction(async (tx) => {
      const profile = await tx.mechanicProfile.findUnique({
        where: { userId: user.id },
        include: { user: true, application: true }
      });

      if (
        !profile ||
        !profile.user ||
        profile.user.role === "admin" ||
        !profile.application ||
        profile.application.status !== "Approved"
      ) {
        throw new AppError(403, "Approved mechanic account required.");
      }

      const request = await tx.serviceRequest.findUnique({ where: { id: requestId } });
      if (!request) {
        throw new AppError(404, "Request not found.");
      }

      if (request.assignedMechanicId !== profile.id) {
        throw new AppError(403, "This request is not assigned to you.");
      }

      if (request.status !== "Assigned") {
        throw new AppError(409, "Only newly assigned requests can be declined.");
      }

      const declinedReason = reason || "Declined by assigned mechanic";

      await tx.serviceRequest.update({
        where: { id: requestId },
        data: {
          status: "Pending",
          assignedMechanicId: null,
          assignedMechanicName: null,
          assignedMechanicWorkshop: null,
          assignedMechanicSpecialization: null,
          assignedMechanicPhone: null,
          assignedAt: null,
          lastDeclinedReason: declinedReason,
          lastDeclinedAt: new Date()
        }
      });

      await tx.assignmentHistory.create({
        data: {
          requestId,
          mechanicId: profile.id,
          actorUserId: user.id,
          event: "Declined",
          reason: declinedReason
        }
      });

      const remainingActive = await tx.serviceRequest.count({
        where: {
          assignedMechanicId: profile.id,
          status: { in: ACTIVE_JOB_STATUSES }
        }
      });

      if (remainingActive === 0) {
        await tx.mechanicProfile.update({
          where: { id: profile.id },
          data: { available: true }
        });
      }

      const updated = await tx.serviceRequest.findUnique({
        where: { id: requestId },
        include: { photo: true, history: { orderBy: { createdAt: "desc" }, take: 10 } }
      });

      return formatRequestRecord(updated);
    });
  };

  const updateRequestStatus = async (requestId, user, nextStatus) => {
    return prisma.$transaction(async (tx) => {
      const profile = await tx.mechanicProfile.findUnique({
        where: { userId: user.id },
        include: { user: true, application: true }
      });

      if (
        !profile ||
        !profile.user ||
        profile.user.role === "admin" ||
        !profile.application ||
        profile.application.status !== "Approved"
      ) {
        throw new AppError(403, "Approved mechanic account required.");
      }

      const request = await tx.serviceRequest.findUnique({ where: { id: requestId } });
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

      const data = { status: nextStatus };
      if (nextStatus === "Repairing") {
        data.repairStartedAt = new Date();
      } else if (nextStatus === "Completed") {
        data.completedAt = new Date();
      }

      await tx.serviceRequest.update({ where: { id: requestId }, data });

      await tx.assignmentHistory.create({
        data: {
          requestId,
          mechanicId: profile.id,
          actorUserId: user.id,
          event: nextStatus
        }
      });

      if (nextStatus === "Completed") {
        const remainingActive = await tx.serviceRequest.count({
          where: {
            assignedMechanicId: profile.id,
            status: { in: ACTIVE_JOB_STATUSES }
          }
        });
        await tx.mechanicProfile.update({
          where: { id: profile.id },
          data: {
            totalJobs: { increment: 1 },
            available: remainingActive === 0
          }
        });
      }

      const updated = await tx.serviceRequest.findUnique({
        where: { id: requestId },
        include: { photo: true, history: { orderBy: { createdAt: "desc" }, take: 10 } }
      });

      return formatRequestRecord(updated);
    });
  };

  const cancelRequest = async (requestId, user, reason = null) => {
    return prisma.$transaction(async (tx) => {
      const request = await tx.serviceRequest.findUnique({ where: { id: requestId } });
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
      const actingRole = user.role === "admin" ? "admin" : "customer";
      const cancelReason =
        reason ||
        (actingRole === "admin" ? "Cancelled by administrator" : "Cancelled by customer");

      await tx.serviceRequest.update({
        where: { id: requestId },
        data: {
          status: "Cancelled",
          cancellationReason: cancelReason,
          cancelledByRole: actingRole,
          cancelledAt: new Date()
        }
      });

      await tx.assignmentHistory.create({
        data: {
          requestId,
          mechanicId: previousMechanicId,
          actorUserId: user.id,
          event: "Cancelled",
          reason: cancelReason
        }
      });

      if (previousMechanicId && wasActive) {
        const remainingActive = await tx.serviceRequest.count({
          where: {
            assignedMechanicId: previousMechanicId,
            status: { in: ACTIVE_JOB_STATUSES }
          }
        });
        if (remainingActive === 0) {
          await tx.mechanicProfile.update({
            where: { id: previousMechanicId },
            data: { available: true }
          });
        }
      }

      const updated = await tx.serviceRequest.findUnique({
        where: { id: requestId },
        include: { photo: true, history: { orderBy: { createdAt: "desc" }, take: 10 } }
      });

      return formatRequestRecord(updated);
    });
  };

  const deleteRequest = async (requestId) => {
    return prisma.$transaction(async (tx) => {
      const request = await tx.serviceRequest.findUnique({
        where: { id: requestId },
        include: { photo: true }
      });

      if (!request) {
        throw new AppError(404, "Request not found.");
      }

      await tx.serviceRequest.delete({ where: { id: requestId } });

      if (request.assignedMechanicId && ACTIVE_JOB_STATUS_SET.has(request.status)) {
        const remainingActive = await tx.serviceRequest.count({
          where: {
            assignedMechanicId: request.assignedMechanicId,
            status: { in: ACTIVE_JOB_STATUSES }
          }
        });
        if (remainingActive === 0) {
          await tx.mechanicProfile.update({
            where: { id: request.assignedMechanicId },
            data: { available: true }
          });
        }
      }

      return { deleted: request, photo: request.photo };
    });
  };

  const listDirectoryEntries = async (options = {}) => {
    const where = {};
    if (!options.includeInactive) {
      where.active = true;
    }
    if (options.category && options.category !== "All") {
      where.category = options.category;
    }
    return prisma.directoryEntry.findMany({
      where,
      orderBy: [{ isDemo: "asc" }, { name: "asc" }]
    });
  };

  const createDirectoryEntry = async (payload, creatorId) => {
    return prisma.directoryEntry.create({
      data: {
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
        createdById: creatorId
      }
    });
  };

  const updateDirectoryEntry = async (id, payload) => {
    const existing = await prisma.directoryEntry.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, "Directory entry not found.");
    }
    return prisma.directoryEntry.update({
      where: { id },
      data: {
        name: payload.name,
        category: payload.category,
        address: payload.address,
        phone: payload.phone,
        latitude: payload.latitude,
        longitude: payload.longitude,
        hours: payload.hours,
        description: payload.description,
        isDemo: Boolean(payload.isDemo),
        active: payload.active !== false
      }
    });
  };

  const deleteDirectoryEntry = async (id) => {
    const existing = await prisma.directoryEntry.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, "Directory entry not found.");
    }
    await prisma.directoryEntry.delete({ where: { id } });
    return existing;
  };

  const createPasswordResetToken = async (userId, tokenHash, expiresAt) => {
    const now = new Date();
    return prisma.$transaction(async (tx) => {
      // Invalidate any previous unused reset tokens for this user so only the newest link works
      await tx.passwordResetToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: now }
      });

      const created = await tx.passwordResetToken.create({
        data: {
          userId,
          tokenHash,
          expiresAt
        },
        select: {
          id: true,
          userId: true,
          expiresAt: true,
          createdAt: true
        }
      });

      // Opportunistically clean up expired tokens older than 24 hours
      await tx.passwordResetToken
        .deleteMany({
          where: {
            expiresAt: { lt: new Date(now.getTime() - 24 * 60 * 60 * 1000) }
          }
        })
        .catch(() => {});

      return created;
    });
  };

  const invalidatePasswordResetToken = async (tokenHash) => {
    if (!tokenHash) return;
    await prisma.passwordResetToken
      .updateMany({
        where: { tokenHash, usedAt: null },
        data: { usedAt: new Date() }
      })
      .catch(() => {});
  };

  const consumePasswordResetTokenAndResetPassword = async (tokenHash, newPasswordHash) => {
    const now = new Date();
    return prisma.$transaction(async (tx) => {
      const record = await tx.passwordResetToken.findUnique({
        where: { tokenHash }
      });

      if (!record) {
        throw new AppError(400, "This password reset link is invalid or has expired.");
      }

      if (record.usedAt !== null) {
        throw new AppError(400, "This password reset link has already been used.");
      }

      if (record.expiresAt <= now) {
        throw new AppError(400, "This password reset link has expired. Please request a new one.");
      }

      // Atomic conditional claim prevents concurrent reuse of the same token
      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          id: record.id,
          usedAt: null,
          expiresAt: { gt: now }
        },
        data: { usedAt: now }
      });

      if (claimed.count !== 1) {
        throw new AppError(400, "This password reset link is invalid or has already been used.");
      }

      // Invalidate any other outstanding tokens for this user
      await tx.passwordResetToken.updateMany({
        where: { userId: record.userId, usedAt: null },
        data: { usedAt: now }
      });

      // Update password hash and increment tokenVersion to invalidate all existing sessions
      const updatedUser = await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash: newPasswordHash,
          tokenVersion: { increment: 1 }
        },
        select: { id: true, role: true, tokenVersion: true }
      });

      return updatedUser;
    });
  };

  return {
    mode: "postgresql",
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

module.exports = { createPrismaStore, diagnoseDatabaseConnectionError };
