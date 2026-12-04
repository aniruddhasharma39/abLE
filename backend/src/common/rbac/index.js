import {
  ACCOUNT_STATUS,
  CAPABILITIES,
  RBAC_ACTORS,
  RBAC_DECISION,
  RBAC_MATRIX,
  USER_ROLES,
  VERIFICATION_STATES,
} from '@divyang/shared';

export function resolveRbacActor(user, sellerVerificationState = null) {
  if (!user) {
    return RBAC_ACTORS.GUEST;
  }
  if (user.role === USER_ROLES.ADMIN) {
    return RBAC_ACTORS.ADMIN;
  }
  if (user.role === USER_ROLES.BUYER) {
    return RBAC_ACTORS.BUYER;
  }
  if (user.role === USER_ROLES.SELLER) {
    return sellerVerificationState === VERIFICATION_STATES.APPROVED
      ? RBAC_ACTORS.SELLER_APPROVED
      : RBAC_ACTORS.SELLER_OTHER;
  }
  return RBAC_ACTORS.GUEST;
}

/**
 * Evaluates a permission request against the SRS Section 4.0 RBAC matrix (FR-AUTH-09, SA-01).
 */
export function evaluateCapability({
  user = null,
  sellerVerificationState = null,
  capability,
  isOwner = false,
  isDraft = false,
  adminScope = null,
}) {
  const row = RBAC_MATRIX[capability];
  if (!row) {
    return false;
  }

  const actor = resolveRbacActor(user, sellerVerificationState);
  const decision = row[actor];

  if (decision === RBAC_DECISION.DENY || !decision) {
    return false;
  }

  if (actor === RBAC_ACTORS.ADMIN && adminScope) {
    const scopes = Array.isArray(user?.adminScopes) ? user.adminScopes : [];
    if (!scopes.includes(adminScope) && !scopes.includes('SUPER_ADMIN')) {
      return false;
    }
  }

  switch (decision) {
    case RBAC_DECISION.ALLOW:
      return true;
    case RBAC_DECISION.ALLOW_OWN:
    case RBAC_DECISION.ALLOW_OWN_MASKED:
      return Boolean(isOwner);
    case RBAC_DECISION.ALLOW_OWN_DRAFT_ONLY:
      return Boolean(isOwner && isDraft);
    case RBAC_DECISION.ALLOW_ADMIN_SIGNED_LOGGED:
      return actor === RBAC_ACTORS.ADMIN;
    default:
      return false;
  }
}

export function createRbacGuards({ sessionStore, auditLogger, db }) {
  async function authenticateRequest(request, reply) {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return reply.code(401).send({
        error: 'UNAUTHORIZED',
        message: 'Authentication required.',
      });
    }

    let payload;
    try {
      payload = await request.jwtVerify();
    } catch {
      return reply.code(401).send({
        error: 'UNAUTHORIZED',
        message: 'Invalid or expired access token.',
      });
    }

    const activeSession = await sessionStore.findActiveSessionById(payload.sid);
    if (
      !activeSession ||
      activeSession.revoked_at ||
      new Date(activeSession.expires_at) <= new Date() ||
      activeSession.account_status !== ACCOUNT_STATUS.ACTIVE
    ) {
      return reply.code(401).send({
        error: 'SESSION_REVOKED',
        message: 'Session has been revoked or account is inactive.',
      });
    }

    request.authUser = {
      userId: activeSession.user_id,
      sessionId: activeSession.session_id,
      role: activeSession.role,
      adminScopes: activeSession.admin_scopes || [],
      emailVerified: activeSession.email_verified,
      mobileVerified: activeSession.mobile_verified,
      sellerVerificationState: activeSession.seller_verification_state || null,
    };
    return undefined;
  }

  function requireCapability(capability, options = {}) {
    return async function rbacPreHandler(request, reply) {
      if (!request.authUser && options.allowGuest !== true) {
        const res = await authenticateRequest(request, reply);
        if (reply.sent) {
          return res;
        }
      }

      const user = request.authUser || null;
      const isOwner =
        typeof options.resolveIsOwner === 'function' ? options.resolveIsOwner(request) : false;
      const isDraft =
        typeof options.resolveIsDraft === 'function' ? options.resolveIsDraft(request) : false;

      const allowed = evaluateCapability({
        user,
        sellerVerificationState: user?.sellerVerificationState || null,
        capability,
        isOwner,
        isDraft,
        adminScope: options.adminScope || null,
      });

      if (!allowed) {
        if (db && auditLogger) {
          await db.transaction(async (trx) => {
            await auditLogger.log(trx, {
              actorId: user?.userId || null,
              actorRole: user?.role || 'GUEST',
              action: 'AUTHZ_FORBIDDEN',
              targetType: 'CAPABILITY',
              afterState: { capability, method: request.method, url: request.url },
              ipAddress: request.ip,
              requestId: request.id,
              userAgent: request.headers['user-agent'] || null,
            });
          });
        }
        return reply.code(403).send({
          error: 'FORBIDDEN',
          message: 'You do not have permission to perform this action.',
        });
      }

      return undefined;
    };
  }

  return {
    authenticateRequest,
    requireCapability,
    CAPABILITIES,
  };
}
