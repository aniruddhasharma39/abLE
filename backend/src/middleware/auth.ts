import type { NextFunction, Request, Response } from 'express';
import type { Pool } from 'pg';
import { verifyAccessToken } from '../auth/tokens.js';
import { authorize, type Capability, type OwnershipContext, type RbacRole } from '../rbac/matrix.js';
import { writeAuditLog } from '../audit/logger.js';

export interface AuthUser {
  userId: string;
  role: RbacRole;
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
      const userRes = await pool.query<{ account_status: string; role: string; verification_state: string | null }>(
        `SELECT u.account_status, u.role, sp.verification_state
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
