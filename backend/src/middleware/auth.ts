import type { NextFunction, Request, Response } from 'express';
import type { Pool } from 'pg';
import { verifyAccessToken } from '../auth/tokens.js';
import { authorize, type Capability, type OwnershipContext, type RbacRole } from '../rbac/matrix.js';
import { writeAuditLog } from '../audit/logger.js';

export type AdminScope = 'SUPER_ADMIN' | 'MODERATOR' | 'REVIEWER';

const CAPABILITY_ADMIN_SCOPES: Partial<Record<Capability, AdminScope[]>> = {
  approve_reject_seller: ['REVIEWER', 'SUPER_ADMIN'],
  view_udid_documents: ['REVIEWER', 'SUPER_ADMIN'],
  moderate_reports_listings: ['MODERATOR', 'SUPER_ADMIN'],
  manage_user_status: ['SUPER_ADMIN'],
  view_analytics: ['SUPER_ADMIN'],
  read_audit_log: ['SUPER_ADMIN'],
};

export function isAdminScopeAllowedForCapability(
  capability: Capability,
  adminScope: AdminScope | null | undefined,
): boolean {
  const allowed = CAPABILITY_ADMIN_SCOPES[capability];
  if (!allowed) return true;
  const scope: AdminScope = adminScope ?? 'SUPER_ADMIN';
  return allowed.includes(scope);
}

export interface AuthUser {
  userId: string;
  role: RbacRole;
  adminScope?: AdminScope | null;
  onBehalfOfId?: string | null;
  mfaVerified?: boolean;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthUser;
    }
  }
}

export function createAuthMiddleware(pool: Pool, jwtSecret: string) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const header = req.header('authorization');
    if (!header || !header.startsWith('Bearer ')) {
      next();
      return;
    }

    const token = header.slice(7).trim();
    try {
      const payload = verifyAccessToken(token, jwtSecret);
      const userRes = await pool.query<{
        account_status: string;
        role: string;
        admin_scope?: AdminScope | null;
        verification_state: string | null;
      }>(
        `SELECT u.account_status, u.role, u.admin_scope, sp.verification_state
         FROM users u
         LEFT JOIN seller_profiles sp ON sp.seller_id = u.user_id
         WHERE u.user_id = $1`,
        [payload.sub],
      );
      const row = userRes.rows[0];
      if (!row || row.account_status !== 'ACTIVE') {
        next();
        return;
      }
      if (payload.role === 'ADMIN' && !payload.mfaVerified) {
        next();
        return;
      }
      let liveRole: RbacRole = payload.role;
      if (row.role === 'SELLER' && row.verification_state) {
        liveRole = row.verification_state === 'APPROVED' ? 'SELLER_APPROVED' : 'SELLER_OTHER';
      }
      req.authUser = {
        userId: payload.sub,
        role: liveRole,
        adminScope: row.role === 'ADMIN' ? (row.admin_scope ?? 'SUPER_ADMIN') : null,
        onBehalfOfId: payload.onBehalfOfId ?? null,
        mfaVerified: payload.mfaVerified,
      };
    } catch {
      // Invalid or expired token -> treated as GUEST
    }
    next();
  };
}

export function requireCapability(
  pool: Pool,
  capability: Capability,
  getOwnership?: (req: Request) => OwnershipContext,
) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const role: RbacRole = req.authUser?.role ?? 'GUEST';
    const ownership = getOwnership ? getOwnership(req) : {};
    const allowed = authorize(role, capability, ownership);

    if (!allowed) {
      await writeAuditLog(pool, {
        actorId: req.authUser?.userId ?? null,
        onBehalfOfId: req.authUser?.onBehalfOfId ?? null,
        actorRole: role,
        action: `RBAC_DENIED:${capability}`,
        targetType: 'ENDPOINT',
        targetId: req.path,
        ipAddress: req.ip ?? null,
        requestId: req.requestId ?? null,
        userAgent: req.header('user-agent') ?? null,
      }).catch(() => {});

      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'You do not have permission to perform this action.',
          requestId: req.requestId ?? 'unknown',
        },
      });
      return;
    }
    next();
  };
}

export function requireAdminScope(pool: Pool, allowedScopes: AdminScope[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (!req.authUser || req.authUser.role !== 'ADMIN') {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Admin access required.',
          requestId: req.requestId ?? 'unknown',
        },
      });
      return;
    }
    const scope: AdminScope = req.authUser.adminScope ?? 'SUPER_ADMIN';
    if (!allowedScopes.includes(scope)) {
      await writeAuditLog(pool, {
        actorId: req.authUser.userId,
        actorRole: `ADMIN:${scope}`,
        action: 'RBAC_DENIED:admin_scope',
        targetType: 'ENDPOINT',
        targetId: req.path,
        ipAddress: req.ip ?? null,
        requestId: req.requestId ?? null,
      }).catch(() => {});
      res.status(403).json({
        error: {
          code: 'FORBIDDEN_ADMIN_SCOPE',
          message: `Your admin role (${scope}) cannot perform this action.`,
          requestId: req.requestId ?? 'unknown',
        },
      });
      return;
    }
    next();
  };
}
