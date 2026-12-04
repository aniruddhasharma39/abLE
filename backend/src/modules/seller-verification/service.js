import {
  ALLOWED_UDID_MIME_TYPES,
  LIMITS,
  PATTERNS,
  UDID_DOCUMENT_TYPES,
  UDID_VALIDITY_TYPES,
  USER_ROLES,
  VERIFICATION_FLAGS,
  VERIFICATION_RECORD_STATUS,
  VERIFICATION_STATES,
  VERIFIED_BADGE_TEXT,
  isAllowedVerificationTransition,
} from '@divyang/shared';
import { newId } from '../../common/uuid.js';
import { AppError } from '../identity-consent/service.js';
import { decryptUdidNumber, encryptUdidNumber, hashUdidNumber, maskUdidNumber } from './crypto.js';

function isoDateString(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function isoTimestamp(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export function toSellerVerificationDto(row) {
  if (!row) return null;
  return {
    verificationId: row.verification_id,
    attemptNo: row.attempt_no,
    documentType: row.document_type,
    maskedNumber: row.udid_number_masked,
    certificateOnly: Boolean(row.precheck_result?.certificateOnly),
    validityType: row.validity_type,
    validUntil: isoDateString(row.valid_until),
    status: row.status,
    decisionReasonCode: row.decision_reason_code || null,
    decisionNote: row.decision_note || null,
    submittedAt: isoTimestamp(row.submitted_at),
    decidedAt: isoTimestamp(row.decided_at),
  };
}

export function toAdminQueueItemDto(row, encryptionKey) {
  let plainNumber = row.udid_number_masked;
  try {
    plainNumber = decryptUdidNumber(row.udid_number_enc, encryptionKey);
  } catch {
    plainNumber = row.udid_number_masked;
  }

  return {
    verificationId: row.verification_id,
    sellerId: row.seller_id,
    sellerName: row.seller_name,
    sellerCity: row.seller_city || null,
    sellerState: row.seller_state || null,
    attemptNo: row.attempt_no,
    documentType: row.document_type,
    udidNumber: plainNumber,
    certificateOnly: Boolean(row.precheck_result?.certificateOnly),
    validityType: row.validity_type,
    validUntil: isoDateString(row.valid_until),
    fraudFlag: row.fraud_flag || VERIFICATION_FLAGS.NONE,
    status: row.status,
    reviewerId: row.reviewer_id || null,
    decisionReasonCode: row.decision_reason_code || null,
    decisionNote: row.decision_note || null,
    submittedAt: isoTimestamp(row.submitted_at),
    decidedAt: isoTimestamp(row.decided_at),
  };
}

export function createVerificationService({
  repo,
  auditLogger,
  storageProvider,
  malwareScanner,
  udidVerifier,
  notificationService,
  db,
  env,
}) {
  async function runTx(fn) {
    const outcome = await repo.transaction(fn);
    if (outcome && outcome.__appError) {
      throw outcome.__appError;
    }
    return outcome;
  }

  function failTx(statusCode, error, message) {
    return { __appError: new AppError(statusCode, error, message) };
  }

  async function submitVerification(authUser, input, meta) {
    if (authUser.role !== USER_ROLES.SELLER) {
      throw new AppError(403, 'FORBIDDEN', 'Only Seller accounts may submit verification.');
    }

    const { documentType, udidNumber, validityType, validUntil, fileBuffer, mimeType } = input;

    if (!documentType || !Object.values(UDID_DOCUMENT_TYPES).includes(documentType)) {
      throw new AppError(
        400,
        'INVALID_DOCUMENT_TYPE',
        'Select UDID Card or Disability Certificate.',
      );
    }
    if (!validityType || !Object.values(UDID_VALIDITY_TYPES).includes(validityType)) {
      throw new AppError(400, 'INVALID_VALIDITY_TYPE', 'Select Permanent or Temporary validity.');
    }

    const cleanNumber = String(udidNumber || '').trim();
    const certificateOnly = documentType === UDID_DOCUMENT_TYPES.DISABILITY_CERTIFICATE;

    if (documentType === UDID_DOCUMENT_TYPES.UDID_CARD) {
      if (!PATTERNS.UDID_CARD_18.test(cleanNumber)) {
        throw new AppError(
          400,
          'INVALID_UDID_NUMBER',
          'UDID card number must be exactly 18 alphanumeric characters (FR-UDID-01).',
        );
      }
    } else if (
      cleanNumber.length < LIMITS.UDID_CERTIFICATE_NUMBER_MIN ||
      cleanNumber.length > LIMITS.UDID_CERTIFICATE_NUMBER_MAX
    ) {
      throw new AppError(
        400,
        'INVALID_CERTIFICATE_NUMBER',
        'Disability certificate number must be between 4 and 64 characters.',
      );
    }

    let normalizedValidUntil = null;
    if (validityType === UDID_VALIDITY_TYPES.TEMPORARY) {
      if (!validUntil || !PATTERNS.ISO_DATE.test(validUntil)) {
        throw new AppError(
          400,
          'EXPIRY_REQUIRED',
          'Temporary UDID/certificate requires a valid expiry date (YYYY-MM-DD).',
        );
      }
      const todayIso = new Date().toISOString().slice(0, 10);
      if (validUntil <= todayIso) {
        throw new AppError(
          400,
          'EXPIRY_MUST_BE_FUTURE',
          'Temporary UDID expiry date must be later than today (FR-UDID-01).',
        );
      }
      normalizedValidUntil = validUntil;
    }

    if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
      throw new AppError(
        400,
        'FILE_REQUIRED',
        'UDID card or disability certificate file is required.',
      );
    }
    if (fileBuffer.length > LIMITS.UDID_FILE_MAX_BYTES) {
      throw new AppError(400, 'FILE_TOO_LARGE', 'UDID document must be 5 MB or smaller.');
    }
    if (!ALLOWED_UDID_MIME_TYPES.includes(mimeType)) {
      throw new AppError(
        400,
        'INVALID_FILE_TYPE',
        'UDID document must be PDF, JPG, or PNG (FR-UDID-01).',
      );
    }

    const scanResult = await malwareScanner.scanBuffer({ buffer: fileBuffer, mimeType });
    if (!scanResult.clean) {
      throw new AppError(400, 'UPLOAD_REJECTED', 'Uploaded document failed security check.');
    }

    const udidHash = hashUdidNumber(cleanNumber, env.UDID_FIELD_ENCRYPTION_KEY);
    const udidEnc = encryptUdidNumber(cleanNumber, env.UDID_FIELD_ENCRYPTION_KEY);
    const udidMasked = maskUdidNumber(cleanNumber);

    return runTx(async (trx) => {
      const seller = await repo.findSellerWithUser(trx, authUser.userId);
      if (!seller) {
        return failTx(404, 'SELLER_NOT_FOUND', 'Seller profile not found.');
      }
      if (!seller.email_verified && !seller.mobile_verified) {
        return failTx(
          403,
          'CHANNEL_NOT_VERIFIED',
          'Verify your contact channel before submitting verification (FR-AUTH-02).',
        );
      }

      if (
        !isAllowedVerificationTransition(
          seller.verification_state,
          VERIFICATION_STATES.PENDING_VERIFICATION,
        )
      ) {
        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: USER_ROLES.SELLER,
          action: 'VERIFICATION_INVALID_TRANSITION',
          targetType: 'SELLER_PROFILE',
          targetId: authUser.userId,
          beforeState: { verificationState: seller.verification_state },
          afterState: { attemptedState: VERIFICATION_STATES.PENDING_VERIFICATION },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
        return failTx(
          409,
          'INVALID_STATE_TRANSITION',
          `Cannot submit verification while in ${seller.verification_state} state.`,
        );
      }

      const duplicateOwner = await repo.findExistingActiveUdidOwner(trx, udidHash, authUser.userId);
      if (duplicateOwner) {
        await repo.insertDuplicateFlag(trx, {
          flag_id: newId(),
          flag_type: VERIFICATION_FLAGS.DUPLICATE_UDID,
          udid_number_hash: udidHash,
          existing_seller_id: duplicateOwner.seller_id,
          attempted_seller_id: authUser.userId,
          status: 'OPEN',
        });
        await repo.flagSellerProfile(trx, authUser.userId, VERIFICATION_FLAGS.DUPLICATE_UDID);
        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: USER_ROLES.SELLER,
          action: 'UDID_DUPLICATE_FLAGGED',
          targetType: 'SELLER_PROFILE',
          targetId: authUser.userId,
          afterState: { flagType: VERIFICATION_FLAGS.DUPLICATE_UDID },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
        // FR-UDID-03: generic message that never leaks existing owner.
        return failTx(400, 'UDID_UNAVAILABLE', 'This UDID or certificate number cannot be used.');
      }

      const { objectKey } = await storageProvider.saveUdidDocument({
        buffer: fileBuffer,
        mimeType,
      });

      const prior = await repo.findLatestVerificationForSeller(trx, authUser.userId);
      const attemptNo = prior ? prior.attempt_no + 1 : 1;
      const verificationId = newId();

      const inserted = await repo.insertVerification(trx, {
        verification_id: verificationId,
        seller_id: authUser.userId,
        attempt_no: attemptNo,
        prior_verification_id: prior?.verification_id || null,
        udid_number_enc: udidEnc,
        udid_number_hash: udidHash,
        udid_number_masked: udidMasked,
        document_type: documentType,
        document_object_key: objectKey,
        document_mime_type: mimeType,
        document_size_bytes: fileBuffer.length,
        validity_type: validityType,
        valid_until: normalizedValidUntil,
        precheck_result: {
          certificateOnly,
          malwareScan: scanResult.engine,
          sizeBytes: fileBuffer.length,
        },
        fraud_flag: seller.fraud_flag || VERIFICATION_FLAGS.NONE,
        status: VERIFICATION_RECORD_STATUS.SUBMITTED,
      });

      await repo.updateSellerVerificationState(trx, authUser.userId, {
        verificationState: VERIFICATION_STATES.PENDING_VERIFICATION,
      });

      await auditLogger.log(trx, {
        actorId: authUser.userId,
        actorRole: USER_ROLES.SELLER,
        action: 'UDID_VERIFICATION_SUBMITTED',
        targetType: 'UDID_VERIFICATION',
        targetId: verificationId,
        beforeState: { verificationState: seller.verification_state },
        afterState: {
          verificationState: VERIFICATION_STATES.PENDING_VERIFICATION,
          attemptNo,
          documentType,
        },
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      await notificationService.notify(trx, {
        userId: authUser.userId,
        event: 'VERIFICATION_SUBMITTED',
        title: 'Verification submitted (Pending Verification)',
        body: 'Your UDID document is now Pending Verification. Target review turnaround is 3 working days.',
        metadata: { verificationId, targetTurnaroundDays: LIMITS.UDID_SLA_WORKING_DAYS },
        email: seller.email,
        mobile: seller.mobile,
        channels: ['IN_APP', 'EMAIL'],
      });

      return {
        verificationState: VERIFICATION_STATES.PENDING_VERIFICATION,
        targetTurnaroundDays: LIMITS.UDID_SLA_WORKING_DAYS,
        verification: toSellerVerificationDto(inserted),
      };
    });
  }

  async function getMyVerification(authUser) {
    if (authUser.role !== USER_ROLES.SELLER) {
      throw new AppError(403, 'FORBIDDEN', 'Only Sellers have a verification status.');
    }

    const seller = await repo.transaction((trx) => repo.findSellerWithUser(trx, authUser.userId));
    if (!seller) {
      throw new AppError(404, 'SELLER_NOT_FOUND', 'Seller profile not found.');
    }

    const latest = await repo.transaction((trx) =>
      repo.findLatestVerificationForSeller(trx, authUser.userId),
    );
    const notes = await notificationService.listInAppForUser(db, authUser.userId);
    const verified = seller.verification_state === VERIFICATION_STATES.APPROVED;

    return {
      verificationState: seller.verification_state,
      verifiedBadge: verified,
      badgeText: verified ? VERIFIED_BADGE_TEXT : null,
      latestVerification: toSellerVerificationDto(latest),
      notifications: notes.map((n) => ({
        notificationId: n.notification_id,
        event: n.event,
        title: n.title,
        body: n.body,
        sentAt: isoTimestamp(n.sent_at),
      })),
    };
  }

  async function getPublicBadge(sellerId) {
    const seller = await repo.transaction((trx) => repo.findSellerWithUser(trx, sellerId));
    if (!seller) {
      throw new AppError(404, 'NOT_FOUND', 'Seller not found.');
    }
    const verified = seller.verification_state === VERIFICATION_STATES.APPROVED;
    return {
      sellerId: seller.seller_id,
      verified,
      badgeText: verified ? VERIFIED_BADGE_TEXT : null,
    };
  }

  async function listAdminQueue(filters) {
    const { items, duplicateFlags } = await repo.listQueue(filters);
    return {
      items: items.map((row) => toAdminQueueItemDto(row, env.UDID_FIELD_ENCRYPTION_KEY)),
      duplicateFlags: duplicateFlags.map((f) => ({
        flagId: f.flag_id,
        flagType: f.flag_type,
        existingSellerId: f.existing_seller_id,
        attemptedSellerId: f.attempted_seller_id,
        status: f.status,
        createdAt: isoTimestamp(f.created_at),
      })),
    };
  }

  async function issueDocumentSignedUrl(authUser, verificationId, meta) {
    return runTx(async (trx) => {
      const record = await repo.findVerificationById(trx, verificationId);
      if (!record) {
        return failTx(404, 'NOT_FOUND', 'Verification record not found.');
      }

      const issued = storageProvider.issueSignedUdidToken({
        verificationId: record.verification_id,
        objectKey: record.document_object_key,
        reviewerId: authUser.userId,
      });

      await auditLogger.log(trx, {
        actorId: authUser.userId,
        actorRole: USER_ROLES.ADMIN,
        action: 'UDID_DOC_URL_ISSUED',
        targetType: 'UDID_VERIFICATION',
        targetId: record.verification_id,
        afterState: { ttlSeconds: issued.ttlSeconds },
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      return {
        signedUrl: `/api/v1/verification/documents?token=${encodeURIComponent(issued.token)}`,
        expiresAt: issued.expiresAt,
        ttlSeconds: issued.ttlSeconds,
        watermark: {
          reviewerId: authUser.userId,
          generatedAt: new Date().toISOString(),
        },
      };
    });
  }

  async function viewSignedDocument(authUser, token, meta) {
    const check = storageProvider.verifySignedUdidToken(token);
    if (!check.valid) {
      await repo.transaction(async (trx) => {
        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: USER_ROLES.ADMIN,
          action: 'UDID_DOC_VIEW_DENIED',
          targetType: 'UDID_VERIFICATION',
          targetId: check.payload?.vid || null,
          afterState: { reason: check.reason },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
      });
      throw new AppError(
        403,
        'DOCUMENT_URL_FORBIDDEN',
        'Signed document URL is invalid or expired.',
      );
    }

    if (check.payload.rid !== authUser.userId && !authUser.adminScopes.includes('SUPER_ADMIN')) {
      await repo.transaction(async (trx) => {
        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: USER_ROLES.ADMIN,
          action: 'UDID_DOC_VIEW_DENIED',
          targetType: 'UDID_VERIFICATION',
          targetId: check.payload.vid,
          afterState: { reason: 'REVIEWER_MISMATCH' },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
      });
      throw new AppError(
        403,
        'DOCUMENT_URL_FORBIDDEN',
        'Signed document URL belongs to another reviewer.',
      );
    }

    const record = await repo.transaction(async (trx) => {
      const rec = await repo.findVerificationById(trx, check.payload.vid);
      if (rec) {
        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: USER_ROLES.ADMIN,
          action: 'UDID_DOC_VIEWED',
          targetType: 'UDID_VERIFICATION',
          targetId: rec.verification_id,
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
      }
      return rec;
    });

    if (!record) {
      throw new AppError(404, 'NOT_FOUND', 'Verification record not found.');
    }

    const buffer = await storageProvider.readUdidDocument(record.document_object_key);
    return {
      buffer,
      mimeType: record.document_mime_type,
      watermarkReviewer: authUser.userId,
      watermarkTimestamp: new Date().toISOString(),
    };
  }

  async function decideVerification(authUser, verificationId, body, meta) {
    const decisionResult = await udidVerifier.decide({
      decision: body.decision,
      reasonCode: body.reasonCode,
      note: body.note,
    });

    if (!decisionResult.ok) {
      throw new AppError(400, decisionResult.error, decisionResult.message);
    }

    return runTx(async (trx) => {
      const record = await repo.findVerificationById(trx, verificationId);
      if (!record) {
        return failTx(404, 'NOT_FOUND', 'Verification record not found.');
      }

      if (record.status !== VERIFICATION_RECORD_STATUS.SUBMITTED) {
        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: USER_ROLES.ADMIN,
          action: 'VERIFICATION_ALREADY_DECIDED',
          targetType: 'UDID_VERIFICATION',
          targetId: verificationId,
          beforeState: { status: record.status },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
        return failTx(409, 'IMMUTABLE_DECISION', 'Verification decision is already immutable.');
      }

      const targetSellerState =
        decisionResult.status === VERIFICATION_RECORD_STATUS.APPROVED
          ? VERIFICATION_STATES.APPROVED
          : VERIFICATION_STATES.REJECTED;

      if (!isAllowedVerificationTransition(record.seller_verification_state, targetSellerState)) {
        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: USER_ROLES.ADMIN,
          action: 'VERIFICATION_INVALID_TRANSITION',
          targetType: 'SELLER_PROFILE',
          targetId: record.seller_id,
          beforeState: { verificationState: record.seller_verification_state },
          afterState: { attemptedState: targetSellerState },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });
        return failTx(
          409,
          'INVALID_STATE_TRANSITION',
          `Cannot transition Seller from ${record.seller_verification_state} to ${targetSellerState}.`,
        );
      }

      // RK-02 / AM-04: flagged duplicate cases require a different reviewer when a prior reviewer exists.
      if (record.fraud_flag !== VERIFICATION_FLAGS.NONE) {
        const priorReviewerId = await repo.findPriorReviewerForSeller(
          trx,
          record.seller_id,
          verificationId,
        );
        if (priorReviewerId && priorReviewerId === authUser.userId) {
          return failTx(
            403,
            'SECOND_REVIEWER_REQUIRED',
            'Flagged verification cases require a different Admin reviewer (AM-04, RK-02).',
          );
        }
      }

      const decidedAt = new Date();
      const updated = await repo.updateVerificationDecision(trx, verificationId, {
        status: decisionResult.status,
        reviewerId: authUser.userId,
        reasonCode: decisionResult.reasonCode,
        note: decisionResult.note,
        decidedAt,
      });

      await repo.updateSellerVerificationState(trx, record.seller_id, {
        verificationState: targetSellerState,
        verifiedAt: targetSellerState === VERIFICATION_STATES.APPROVED ? decidedAt : null,
      });

      await auditLogger.log(trx, {
        actorId: authUser.userId,
        actorRole: USER_ROLES.ADMIN,
        action:
          targetSellerState === VERIFICATION_STATES.APPROVED
            ? 'UDID_VERIFICATION_APPROVED'
            : 'UDID_VERIFICATION_REJECTED',
        targetType: 'UDID_VERIFICATION',
        targetId: verificationId,
        beforeState: { verificationState: record.seller_verification_state },
        afterState: {
          verificationState: targetSellerState,
          reasonCode: decisionResult.reasonCode,
          mode: decisionResult.mode,
        },
        ipAddress: meta.ip,
        requestId: meta.requestId,
        userAgent: meta.userAgent,
      });

      const isApproved = targetSellerState === VERIFICATION_STATES.APPROVED;
      await notificationService.notify(trx, {
        userId: record.seller_id,
        event: isApproved ? 'VERIFICATION_APPROVED' : 'VERIFICATION_REJECTED',
        title: isApproved ? 'UDID Verification Approved' : 'UDID Verification Rejected',
        body: isApproved
          ? 'Your profile now displays the Verified by platform staff badge.'
          : `Reason (${decisionResult.reasonCode}): ${decisionResult.note}`,
        metadata: {
          verificationId,
          reasonCode: decisionResult.reasonCode,
        },
        email: record.seller_email,
        mobile: record.seller_mobile,
        channels: ['IN_APP', 'EMAIL', 'SMS'],
      });

      const fullRow = {
        ...record,
        ...updated,
      };

      return {
        verificationState: targetSellerState,
        verification: toAdminQueueItemDto(fullRow, env.UDID_FIELD_ENCRYPTION_KEY),
      };
    });
  }

  return {
    submitVerification,
    getMyVerification,
    getPublicBadge,
    listAdminQueue,
    issueDocumentSignedUrl,
    viewSignedDocument,
    decideVerification,
  };
}
