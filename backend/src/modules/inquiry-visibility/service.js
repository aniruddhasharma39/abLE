import {
  ACCOUNT_STATUS,
  CONTACT_CHANNELS,
  CONTACT_VISIBILITY,
  DISCLAIMERS,
  INQUIRY_STATES,
  LIMITS,
  LISTING_TYPES,
  NEED_TYPES,
  PATTERNS,
  USER_ROLES,
  VERIFICATION_STATES,
  isAllowedInquiryTransition,
} from '@divyang/shared';
import { newId } from '../../common/uuid.js';
import { AppError } from '../identity-consent/service.js';
import { decryptUdidNumber, encryptUdidNumber } from '../seller-verification/crypto.js';

const RETENTION_POLICY_NOTICE =
  'Switching from Public to Gated applies immediately to future visitors. Buyers whose inquiries were previously accepted retain access to your revealed contact for 90 days.';

function isoTimestamp(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function isoDateOnly(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function failTx(statusCode, error, message) {
  return { __appError: new AppError(statusCode, error, message) };
}

function buildSelectedContacts(channels, source) {
  const list = Array.isArray(channels) ? channels : [];
  const contacts = {};
  if (list.includes(CONTACT_CHANNELS.PHONE) && source.phone) {
    contacts.phone = source.phone;
  }
  if (list.includes(CONTACT_CHANNELS.EMAIL) && source.email) {
    contacts.email = source.email;
  }
  if (list.includes(CONTACT_CHANNELS.WHATSAPP) && source.whatsapp) {
    contacts.whatsapp = source.whatsapp;
  }
  return contacts;
}

function isWithinRevealWindow(row, now = new Date()) {
  if (row.state !== INQUIRY_STATES.ACCEPTED) return false;
  if (!row.reveal_access_until) return true;
  return new Date(row.reveal_access_until) > now;
}

function decryptJsonSnapshot(enc, key) {
  if (!enc) return null;
  try {
    return JSON.parse(decryptUdidNumber(enc, key));
  } catch {
    return null;
  }
}

export function createInquiryService({
  repo,
  auditLogger,
  notificationService,
  env,
  nowFn = () => new Date(),
}) {
  const encKey = env.UDID_FIELD_ENCRYPTION_KEY;

  async function runTx(fn) {
    const out = await repo.transaction(fn);
    if (out && out.__appError) {
      throw out.__appError;
    }
    return out;
  }

  function toSellerPrivacyDto(sellerRow, notice = null) {
    return {
      contactVisibility: sellerRow.contact_visibility || CONTACT_VISIBILITY.GATED,
      contactPhone: sellerRow.contact_phone ?? sellerRow.user_mobile ?? null,
      contactEmail: sellerRow.contact_email ?? sellerRow.user_email ?? null,
      contactWhatsapp: sellerRow.contact_whatsapp ?? null,
      selectedContactChannels: Array.isArray(sellerRow.selected_contact_channels)
        ? sellerRow.selected_contact_channels
        : [],
      retentionPolicyNotice: notice,
    };
  }

  function toBuyerInquiryDto(row, now = nowFn()) {
    const needTypeLabel =
      row.need_type === NEED_TYPES.CORPORATE ? 'Corporate inquiry' : 'Individual inquiry';
    const moqWarning = Boolean(
      row.target_type === LISTING_TYPES.PRODUCT &&
      row.listing_moq &&
      row.quantity !== null &&
      Number(row.quantity) < Number(row.listing_moq),
    );
    const canResubmit = row.state === INQUIRY_STATES.EXPIRED && !row.already_resubmitted;

    const dto = {
      inquiryId: row.inquiry_id,
      sellerId: row.seller_id,
      sellerName: row.seller_name,
      buyerId: row.buyer_id,
      listingId: row.listing_id || null,
      listingTitle: row.listing_title || null,
      targetType: row.target_type,
      needType: row.need_type,
      needTypeLabel,
      quantity: row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : null,
      eventDate: isoDateOnly(row.event_date),
      locationCity: row.location_city,
      locationState: row.location_state || null,
      budgetInr:
        row.budget_inr !== null && row.budget_inr !== undefined ? Number(row.budget_inr) : null,
      message: row.message,
      preferredContactChannel: row.preferred_contact_channel,
      orgName: row.org_name || null,
      designation: row.designation || null,
      gstin: row.gstin || null,
      state: row.state,
      declineReason: row.decline_reason || null,
      declineNote: row.decline_note || null,
      pendingDeclineUntil: isoTimestamp(row.pending_decline_until),
      moqWarning,
      canResubmit,
      submittedAt: isoTimestamp(row.submitted_at),
      respondedAt: isoTimestamp(row.responded_at),
      expiresAt: isoTimestamp(row.expires_at),
      contactRevealedAt: isoTimestamp(row.contact_revealed_at),
      revealAccessUntil: isoTimestamp(row.reveal_access_until),
      disclaimer: DISCLAIMERS.NON_TRANSACTIONAL,
    };

    if (isWithinRevealWindow(row, now)) {
      const revealed = decryptJsonSnapshot(row.seller_contact_snapshot_enc, encKey);
      if (revealed) {
        dto.sellerContacts = revealed;
      }
    }

    return dto;
  }

  function toSellerInquiryDto(row) {
    const needTypeLabel =
      row.need_type === NEED_TYPES.CORPORATE ? 'Corporate inquiry' : 'Individual inquiry';
    const moqWarning = Boolean(
      row.target_type === LISTING_TYPES.PRODUCT &&
      row.listing_moq &&
      row.quantity !== null &&
      Number(row.quantity) < Number(row.listing_moq),
    );
    const revealedBuyer =
      row.state === INQUIRY_STATES.ACCEPTED
        ? decryptJsonSnapshot(row.buyer_contact_snapshot_enc, encKey)
        : null;

    const dto = {
      inquiryId: row.inquiry_id,
      sellerId: row.seller_id,
      sellerName: row.seller_name,
      buyerId: row.buyer_id,
      // Strictly mask Buyer identity before Seller accepts (FR-INQ-04, FR-INQ-06).
      buyerDisplayName: revealedBuyer?.displayName || 'Verified Buyer',
      listingId: row.listing_id || null,
      listingTitle: row.listing_title || null,
      targetType: row.target_type,
      needType: row.need_type,
      needTypeLabel,
      quantity: row.quantity !== null && row.quantity !== undefined ? Number(row.quantity) : null,
      eventDate: isoDateOnly(row.event_date),
      locationCity: row.location_city,
      locationState: row.location_state || null,
      budgetInr:
        row.budget_inr !== null && row.budget_inr !== undefined ? Number(row.budget_inr) : null,
      message: row.message,
      preferredContactChannel: row.preferred_contact_channel,
      orgName: row.org_name || null,
      designation: row.designation || null,
      gstin: row.gstin || null,
      state: row.state,
      declineReason: row.decline_reason || null,
      declineNote: row.decline_note || null,
      pendingDeclineUntil: isoTimestamp(row.pending_decline_until),
      moqWarning,
      canResubmit: false,
      submittedAt: isoTimestamp(row.submitted_at),
      respondedAt: isoTimestamp(row.responded_at),
      expiresAt: isoTimestamp(row.expires_at),
      contactRevealedAt: isoTimestamp(row.contact_revealed_at),
      revealAccessUntil: isoTimestamp(row.reveal_access_until),
      disclaimer: DISCLAIMERS.NON_TRANSACTIONAL,
    };

    if (revealedBuyer) {
      dto.buyerContacts = revealedBuyer;
    }

    return dto;
  }

  return {
    async getMyPrivacySettings(authUser) {
      const seller = await repo.findSellerWithUser(repo.rawDb, authUser.userId);
      if (!seller) {
        throw new AppError(404, 'SELLER_NOT_FOUND', 'Seller profile not found.');
      }
      return {
        privacy: toSellerPrivacyDto(seller),
      };
    },

    async updateMyPrivacySettings(authUser, input, meta) {
      return runTx(async (trx) => {
        const seller = await repo.findSellerWithUser(trx, authUser.userId);
        if (!seller) {
          return failTx(404, 'SELLER_NOT_FOUND', 'Seller profile not found.');
        }

        const nextVisibility = input.contactVisibility ?? seller.contact_visibility;
        const nextPhone =
          input.contactPhone !== undefined
            ? input.contactPhone?.trim() || null
            : (seller.contact_phone ?? seller.user_mobile ?? null);
        const nextEmail =
          input.contactEmail !== undefined
            ? input.contactEmail?.trim() || null
            : (seller.contact_email ?? seller.user_email ?? null);
        const nextWhatsapp =
          input.contactWhatsapp !== undefined
            ? input.contactWhatsapp?.trim() || null
            : (seller.contact_whatsapp ?? null);

        if (nextPhone && !PATTERNS.E164.test(nextPhone)) {
          return failTx(400, 'INVALID_CONTACT_PHONE', 'Contact phone must be in E.164 format.');
        }
        if (nextWhatsapp && !PATTERNS.E164.test(nextWhatsapp)) {
          return failTx(400, 'INVALID_WHATSAPP_NUMBER', 'WhatsApp number must be in E.164 format.');
        }

        const nextChannels =
          input.selectedContactChannels !== undefined
            ? [...new Set(input.selectedContactChannels)]
            : seller.selected_contact_channels || [];

        for (const ch of nextChannels) {
          if (ch === CONTACT_CHANNELS.PHONE && !nextPhone) {
            return failTx(
              400,
              'MISSING_CHANNEL_VALUE',
              'Configure a phone number before enabling the PHONE contact channel.',
            );
          }
          if (ch === CONTACT_CHANNELS.EMAIL && !nextEmail) {
            return failTx(
              400,
              'MISSING_CHANNEL_VALUE',
              'Configure an email address before enabling the EMAIL contact channel.',
            );
          }
          if (ch === CONTACT_CHANNELS.WHATSAPP && !nextWhatsapp) {
            return failTx(
              400,
              'MISSING_CHANNEL_VALUE',
              'Configure a WhatsApp number before enabling the WHATSAPP contact channel.',
            );
          }
        }

        if (
          nextVisibility === CONTACT_VISIBILITY.PUBLIC_TO_LOGGED_IN &&
          nextChannels.length === 0
        ) {
          return failTx(
            400,
            'CHANNEL_REQUIRED',
            'Select at least one contact channel (phone, email, or WhatsApp) for Public visibility (FR-PRIV-07).',
          );
        }

        const switchedPublicToGated =
          seller.contact_visibility === CONTACT_VISIBILITY.PUBLIC_TO_LOGGED_IN &&
          nextVisibility === CONTACT_VISIBILITY.GATED;

        if (switchedPublicToGated && input.confirmPolicySwitch === false) {
          return failTx(
            400,
            'CONFIRMATION_REQUIRED',
            'Please confirm the 90-day retention policy before switching to Gated.',
          );
        }

        const patch = {
          contact_visibility: nextVisibility,
          contact_phone: nextPhone,
          contact_email: nextEmail,
          contact_whatsapp: nextWhatsapp,
          selected_contact_channels: nextChannels,
        };
        if (seller.contact_visibility !== nextVisibility) {
          patch.contact_mode_switched_at = trx.fn.now();
        }

        const updated = await repo.updateSellerPrivacySettings(trx, authUser.userId, patch);
        if (switchedPublicToGated) {
          await repo.stampRevealRetentionOnSwitch(
            trx,
            authUser.userId,
            LIMITS.REVEAL_RETENTION_DAYS,
          );
        }

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'PRIVACY_SETTINGS_UPDATED',
          targetType: 'SELLER_PROFILE',
          targetId: authUser.userId,
          beforeState: {
            contactVisibility: seller.contact_visibility,
            selectedChannels: seller.selected_contact_channels || [],
          },
          afterState: {
            contactVisibility: updated.contact_visibility,
            selectedChannels: updated.selected_contact_channels || [],
          },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const merged = { ...seller, ...updated };
        return {
          privacy: toSellerPrivacyDto(
            merged,
            switchedPublicToGated ? RETENTION_POLICY_NOTICE : null,
          ),
        };
      });
    },

    async getSellerContactForViewer(authUser, sellerId, meta) {
      if (
        authUser.role === USER_ROLES.BUYER &&
        !authUser.emailVerified &&
        !authUser.mobileVerified
      ) {
        throw new AppError(
          403,
          'BUYER_NOT_VERIFIED',
          'Verify your email or mobile channel before viewing seller contact details (FR-PRIV-05).',
        );
      }

      return runTx(async (trx) => {
        const seller = await repo.findSellerWithUser(trx, sellerId);
        if (
          !seller ||
          seller.account_status !== ACCOUNT_STATUS.ACTIVE ||
          seller.verification_state !== VERIFICATION_STATES.APPROVED
        ) {
          return failTx(404, 'SELLER_NOT_FOUND', 'Approved seller profile not found.');
        }

        const isOwner = authUser.userId === sellerId;
        const isAdmin = authUser.role === USER_ROLES.ADMIN;
        const visibility = seller.contact_visibility || CONTACT_VISIBILITY.GATED;
        const selectedChannels = Array.isArray(seller.selected_contact_channels)
          ? seller.selected_contact_channels
          : [];

        let acceptedReveal = null;
        if (!isOwner && !isAdmin && visibility === CONTACT_VISIBILITY.GATED) {
          acceptedReveal = await repo.findLatestAcceptedRevealForBuyer(
            trx,
            sellerId,
            authUser.userId,
            nowFn(),
          );
        }

        const canSee =
          isOwner ||
          isAdmin ||
          visibility === CONTACT_VISIBILITY.PUBLIC_TO_LOGGED_IN ||
          Boolean(acceptedReveal);

        if (!canSee) {
          return {
            sellerId,
            contactVisibility: visibility,
            contactRevealed: false,
            selectedChannels,
          };
        }

        let contacts;
        if (acceptedReveal) {
          contacts = decryptJsonSnapshot(acceptedReveal.seller_contact_snapshot_enc, encKey) || {};
        } else {
          contacts = buildSelectedContacts(selectedChannels, {
            phone: seller.contact_phone ?? seller.user_mobile,
            email: seller.contact_email ?? seller.user_email,
            whatsapp: seller.contact_whatsapp,
          });
        }

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'CONTACT_REVEAL_VIEWED',
          targetType: 'SELLER_PROFILE',
          targetId: sellerId,
          afterState: {
            visibility,
            inquiryId: acceptedReveal?.inquiry_id || null,
            channels: Object.keys(contacts),
          },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        return {
          sellerId,
          contactVisibility: visibility,
          contactRevealed: true,
          selectedChannels: acceptedReveal
            ? acceptedReveal.revealed_seller_channels
            : selectedChannels,
          contacts,
        };
      });
    },

    async submitInquiry(authUser, input, meta) {
      if (!authUser.emailVerified && !authUser.mobileVerified) {
        throw new AppError(
          403,
          'BUYER_NOT_VERIFIED',
          'Please verify your email or mobile before submitting an inquiry (FR-INQ-01).',
        );
      }

      if (input.consentShareContact !== true) {
        throw new AppError(
          400,
          'CONSENT_REQUIRED',
          'You must consent to share your contact details upon seller acceptance (FR-INQ-02).',
        );
      }

      const cleanMessage = String(input.message || '').trim();
      if (
        cleanMessage.length < LIMITS.INQUIRY_MESSAGE_MIN ||
        cleanMessage.length > LIMITS.INQUIRY_MESSAGE_MAX
      ) {
        throw new AppError(
          400,
          'INVALID_MESSAGE_LENGTH',
          `Inquiry message must be between ${LIMITS.INQUIRY_MESSAGE_MIN} and ${LIMITS.INQUIRY_MESSAGE_MAX} characters.`,
        );
      }

      if (input.needType === NEED_TYPES.CORPORATE) {
        if (!String(input.orgName || '').trim() || !String(input.designation || '').trim()) {
          throw new AppError(
            400,
            'CORPORATE_FIELDS_REQUIRED',
            'Corporate inquiries require organization name and designation (FR-INQ-03).',
          );
        }
        if (input.gstin && !PATTERNS.GSTIN.test(String(input.gstin).trim().toUpperCase())) {
          throw new AppError(400, 'INVALID_GSTIN', 'Provided GSTIN format is invalid.');
        }
      }

      return runTx(async (trx) => {
        const [buyer, seller] = await Promise.all([
          repo.findBuyerById(trx, authUser.userId),
          repo.findSellerWithUser(trx, input.sellerId),
        ]);

        if (!buyer || buyer.account_status !== ACCOUNT_STATUS.ACTIVE) {
          return failTx(403, 'BUYER_INACTIVE', 'Buyer account is not active.');
        }
        if (
          !seller ||
          seller.account_status !== ACCOUNT_STATUS.ACTIVE ||
          seller.verification_state !== VERIFICATION_STATES.APPROVED
        ) {
          return failTx(404, 'SELLER_NOT_FOUND', 'Approved seller not found.');
        }

        let listing = null;
        if (input.listingId) {
          listing = await repo.findActiveListingById(trx, input.listingId);
          if (!listing || listing.seller_id !== input.sellerId) {
            return failTx(404, 'LISTING_NOT_FOUND', 'Active listing not found for this seller.');
          }
        }

        const targetType = listing ? listing.type : input.targetType;
        if (!targetType || !Object.values(LISTING_TYPES).includes(targetType)) {
          return failTx(
            400,
            'TARGET_TYPE_REQUIRED',
            'Specify targetType (PRODUCT or SERVICE) for a profile inquiry.',
          );
        }

        let cleanQuantity = null;
        let cleanEventDate = null;
        if (targetType === LISTING_TYPES.PRODUCT) {
          if (!Number.isInteger(input.quantity) || input.quantity < 1) {
            return failTx(
              400,
              'QUANTITY_REQUIRED',
              'Product inquiries require a valid quantity (FR-INQ-02).',
            );
          }
          cleanQuantity = input.quantity;
        } else {
          if (!input.eventDate || !PATTERNS.ISO_DATE.test(input.eventDate)) {
            return failTx(
              400,
              'EVENT_DATE_REQUIRED',
              'Service inquiries require a valid event date (YYYY-MM-DD).',
            );
          }
          const todayIso = isoDateOnly(nowFn());
          if (input.eventDate <= todayIso) {
            return failTx(
              400,
              'EVENT_DATE_MUST_BE_FUTURE',
              'Event date must be at least tomorrow (today + 1) (FR-INQ-02).',
            );
          }
          cleanEventDate = input.eventDate;
        }

        if (input.resubmitFromInquiryId) {
          const orig = await repo.findInquiryById(trx, input.resubmitFromInquiryId);
          if (!orig || orig.buyer_id !== authUser.userId) {
            return failTx(404, 'ORIGINAL_INQUIRY_NOT_FOUND', 'Original inquiry not found.');
          }
          if (orig.state !== INQUIRY_STATES.EXPIRED) {
            return failTx(
              409,
              'RESUBMIT_ONLY_EXPIRED',
              'Only expired inquiries can be re-submitted (FR-INQ-07).',
            );
          }
          const resubmitCount = await repo.countResubmissionsForOriginal(
            trx,
            input.resubmitFromInquiryId,
          );
          if (resubmitCount >= LIMITS.INQUIRY_RESUBMIT_MAX) {
            return failTx(
              409,
              'RESUBMIT_LIMIT_REACHED',
              'An expired inquiry can only be re-submitted once (FR-INQ-07).',
            );
          }
        }

        const buyerSnapshot = {
          displayName: buyer.display_name,
          email: buyer.email || null,
          mobile: buyer.mobile || null,
          preferredChannel: input.preferredContactChannel,
        };
        const buyerSnapshotEnc = encryptUdidNumber(JSON.stringify(buyerSnapshot), encKey);

        const submittedAt = nowFn();
        const expiresAt = new Date(
          submittedAt.getTime() + LIMITS.INQUIRY_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
        );
        const inquiryId = newId();

        await repo.insertInquiry(trx, {
          inquiry_id: inquiryId,
          buyer_id: authUser.userId,
          seller_id: input.sellerId,
          listing_id: listing ? listing.listing_id : null,
          target_type: targetType,
          need_type: input.needType,
          quantity: cleanQuantity,
          event_date: cleanEventDate,
          location_city: input.locationCity.trim(),
          location_state: input.locationState ? input.locationState.trim() : null,
          budget_inr: input.budgetInr ?? null,
          message: cleanMessage,
          preferred_contact_channel: input.preferredContactChannel,
          consent_share_contact: true,
          org_name: input.needType === NEED_TYPES.CORPORATE ? String(input.orgName).trim() : null,
          designation:
            input.needType === NEED_TYPES.CORPORATE ? String(input.designation).trim() : null,
          gstin:
            input.needType === NEED_TYPES.CORPORATE && input.gstin
              ? String(input.gstin).trim().toUpperCase()
              : null,
          buyer_contact_snapshot_enc: buyerSnapshotEnc,
          state: INQUIRY_STATES.SUBMITTED,
          resubmitted_from_inquiry_id: input.resubmitFromInquiryId || null,
          submitted_at: submittedAt,
          expires_at: expiresAt,
        });

        // FR-INQ-04: Notify Seller via In-App + Email + SMS WITHOUT Buyer contact details.
        const needLabel =
          input.needType === NEED_TYPES.CORPORATE ? 'Corporate inquiry' : 'Individual inquiry';
        const targetLabel = listing ? listing.title : 'Seller profile inquiry';
        const specSummary =
          targetType === LISTING_TYPES.PRODUCT
            ? `Quantity: ${cleanQuantity}`
            : `Event date: ${cleanEventDate}`;

        await notificationService.notify(trx, {
          userId: input.sellerId,
          event: 'INQUIRY_SUBMITTED',
          title: `New ${needLabel}: ${targetLabel}`,
          body: `${needLabel} for ${targetLabel} (${specSummary}, City: ${input.locationCity.trim()}). Open your inbox to accept or decline.`,
          metadata: {
            inquiryId,
            listingId: listing ? listing.listing_id : null,
            needType: input.needType,
            targetType,
            locationCity: input.locationCity.trim(),
          },
          email: seller.contact_email ?? seller.user_email,
          mobile: seller.contact_phone ?? seller.user_mobile,
          channels: ['IN_APP', 'EMAIL', 'SMS'],
        });

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'INQUIRY_SUBMITTED',
          targetType: 'INQUIRY',
          targetId: inquiryId,
          afterState: {
            sellerId: input.sellerId,
            listingId: listing ? listing.listing_id : null,
            needType: input.needType,
            targetType,
          },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const full = await repo.findInquiryById(trx, inquiryId);
        return { inquiry: toBuyerInquiryDto(full, submittedAt) };
      });
    },

    async listBuyerInquiries(authUser) {
      const rows = await repo.listInquiriesForBuyer(repo.rawDb, authUser.userId);
      const now = nowFn();
      return {
        inquiries: rows.map((row) => toBuyerInquiryDto(row, now)),
      };
    },

    async listSellerInquiries(authUser) {
      const rows = await repo.listInquiriesForSeller(repo.rawDb, authUser.userId);
      return {
        inquiries: rows.map((row) => toSellerInquiryDto(row)),
      };
    },

    async acceptInquiry(authUser, inquiryId, meta) {
      return runTx(async (trx) => {
        const row = await repo.findInquiryById(trx, inquiryId);
        if (!row) {
          return failTx(404, 'INQUIRY_NOT_FOUND', 'Inquiry not found.');
        }
        if (row.seller_id !== authUser.userId) {
          await auditLogger.log(trx, {
            actorId: authUser.userId,
            actorRole: authUser.role,
            action: 'AUTHZ_FORBIDDEN',
            targetType: 'INQUIRY',
            targetId: inquiryId,
            ipAddress: meta.ip,
            requestId: meta.requestId,
            userAgent: meta.userAgent,
          });
          return failTx(403, 'FORBIDDEN', 'You can only accept inquiries addressed to you.');
        }
        if (!isAllowedInquiryTransition(row.state, INQUIRY_STATES.ACCEPTED)) {
          return failTx(
            409,
            'INVALID_STATE_TRANSITION',
            `Cannot accept an inquiry in state ${row.state}.`,
          );
        }

        const selectedChannels = Array.isArray(row.seller_selected_channels)
          ? row.seller_selected_channels
          : [];
        const sellerContacts = buildSelectedContacts(selectedChannels, {
          phone: row.seller_contact_phone ?? row.seller_user_mobile,
          email: row.seller_contact_email ?? row.seller_user_email,
          whatsapp: row.seller_contact_whatsapp,
        });

        if (Object.keys(sellerContacts).length === 0) {
          return failTx(
            400,
            'CONTACT_CHANNELS_REQUIRED',
            'Select at least one contact channel (phone, email, or WhatsApp) in Seller Privacy Settings before accepting an inquiry (FR-PRIV-07).',
          );
        }

        const buyerContacts = decryptJsonSnapshot(row.buyer_contact_snapshot_enc, encKey);
        if (!buyerContacts) {
          return failTx(500, 'SNAPSHOT_UNREADABLE', 'Unable to decrypt buyer contact snapshot.');
        }

        const sellerContactEnc = encryptUdidNumber(JSON.stringify(sellerContacts), encKey);
        const now = nowFn();

        await repo.updateInquiry(trx, inquiryId, {
          state: INQUIRY_STATES.ACCEPTED,
          responded_at: now,
          contact_revealed_at: now,
          pending_decline_until: null,
          decline_reason: null,
          decline_note: null,
          revealed_seller_channels: selectedChannels,
          seller_contact_snapshot_enc: sellerContactEnc,
        });

        // FR-INQ-06: Atomic same-transaction two-way contact reveal.
        const channelSummary = Object.entries(sellerContacts)
          .map(([k, v]) => `${k}: ${v}`)
          .join(', ');

        await notificationService.notify(trx, {
          userId: row.buyer_id,
          event: 'INQUIRY_ACCEPTED_CONTACT_REVEALED',
          title: `${row.seller_name} accepted your inquiry`,
          body: `Revealed seller contact — ${channelSummary}. ${DISCLAIMERS.NON_TRANSACTIONAL}`,
          metadata: {
            inquiryId,
            sellerId: row.seller_id,
            channels: selectedChannels,
          },
          email: row.buyer_user_email,
          mobile: row.buyer_user_mobile,
          channels: ['IN_APP', 'EMAIL', 'SMS'],
        });

        const buyerSummary = [
          buyerContacts.displayName,
          buyerContacts.mobile ? `mobile: ${buyerContacts.mobile}` : null,
          buyerContacts.email ? `email: ${buyerContacts.email}` : null,
        ]
          .filter(Boolean)
          .join(', ');

        await notificationService.notify(trx, {
          userId: row.seller_id,
          event: 'INQUIRY_ACCEPTED_BUYER_CONTACT',
          title: 'Contact revealed for accepted inquiry',
          body: `Buyer contact — ${buyerSummary}. ${DISCLAIMERS.NON_TRANSACTIONAL}`,
          metadata: {
            inquiryId,
            buyerId: row.buyer_id,
          },
          email: row.seller_contact_email ?? row.seller_user_email,
          mobile: row.seller_contact_phone ?? row.seller_user_mobile,
          channels: ['IN_APP', 'EMAIL', 'SMS'],
        });

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'INQUIRY_ACCEPTED_CONTACT_REVEALED',
          targetType: 'INQUIRY',
          targetId: inquiryId,
          beforeState: { state: row.state },
          afterState: {
            state: INQUIRY_STATES.ACCEPTED,
            buyerId: row.buyer_id,
            sellerChannels: selectedChannels,
          },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const updated = await repo.findInquiryById(trx, inquiryId);
        return { inquiry: toSellerInquiryDto(updated) };
      });
    },

    async initiateDecline(authUser, inquiryId, { reason = null, note = null }, meta) {
      return runTx(async (trx) => {
        const row = await repo.findInquiryById(trx, inquiryId);
        if (!row) {
          return failTx(404, 'INQUIRY_NOT_FOUND', 'Inquiry not found.');
        }
        if (row.seller_id !== authUser.userId) {
          return failTx(403, 'FORBIDDEN', 'You can only decline inquiries addressed to you.');
        }
        if (!isAllowedInquiryTransition(row.state, INQUIRY_STATES.DECLINED)) {
          return failTx(
            409,
            'INVALID_STATE_TRANSITION',
            `Cannot decline an inquiry in state ${row.state}.`,
          );
        }

        // DEC-11 / FR-INQ-05: Stay SUBMITTED during 10-second undo window.
        const now = nowFn();
        const pendingUntil = new Date(now.getTime() + LIMITS.INQUIRY_DECLINE_UNDO_SECONDS * 1000);

        await repo.updateInquiry(trx, inquiryId, {
          decline_reason: reason || null,
          decline_note: note ? String(note).trim() : null,
          pending_decline_until: pendingUntil,
        });

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'INQUIRY_DECLINE_PENDING',
          targetType: 'INQUIRY',
          targetId: inquiryId,
          afterState: {
            reason: reason || null,
            pendingDeclineUntil: pendingUntil.toISOString(),
          },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const updated = await repo.findInquiryById(trx, inquiryId);
        return { inquiry: toSellerInquiryDto(updated) };
      });
    },

    async undoDecline(authUser, inquiryId, meta) {
      return runTx(async (trx) => {
        const row = await repo.findInquiryById(trx, inquiryId);
        if (!row) {
          return failTx(404, 'INQUIRY_NOT_FOUND', 'Inquiry not found.');
        }
        if (row.seller_id !== authUser.userId) {
          return failTx(403, 'FORBIDDEN', 'You can only modify your own inquiries.');
        }
        if (row.state !== INQUIRY_STATES.SUBMITTED || !row.pending_decline_until) {
          return failTx(409, 'NO_PENDING_DECLINE', 'No pending decline to undo.');
        }
        if (new Date(row.pending_decline_until) <= nowFn()) {
          return failTx(
            409,
            'UNDO_WINDOW_EXPIRED',
            'The 10-second decline undo window has elapsed.',
          );
        }

        await repo.updateInquiry(trx, inquiryId, {
          pending_decline_until: null,
          decline_reason: null,
          decline_note: null,
        });

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'INQUIRY_DECLINE_UNDONE',
          targetType: 'INQUIRY',
          targetId: inquiryId,
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const updated = await repo.findInquiryById(trx, inquiryId);
        return { inquiry: toSellerInquiryDto(updated) };
      });
    },

    async finalizeDecline(authUser, inquiryId, meta) {
      return runTx(async (trx) => {
        const row = await repo.findInquiryById(trx, inquiryId);
        if (!row) {
          return failTx(404, 'INQUIRY_NOT_FOUND', 'Inquiry not found.');
        }
        if (row.seller_id !== authUser.userId) {
          return failTx(403, 'FORBIDDEN', 'You can only finalize your own inquiry declines.');
        }
        if (row.state !== INQUIRY_STATES.SUBMITTED || !row.pending_decline_until) {
          return failTx(409, 'NO_PENDING_DECLINE', 'No pending decline awaiting finalization.');
        }
        const now = nowFn();
        if (new Date(row.pending_decline_until) > now) {
          return failTx(
            409,
            'UNDO_WINDOW_ACTIVE',
            'Cannot finalize decline while the 10-second undo window is still active (DEC-11).',
          );
        }

        await repo.updateInquiry(trx, inquiryId, {
          state: INQUIRY_STATES.DECLINED,
          responded_at: row.pending_decline_until,
          pending_decline_until: null,
        });

        await notificationService.notify(trx, {
          userId: row.buyer_id,
          event: 'INQUIRY_DECLINED',
          title: `Inquiry declined by ${row.seller_name}`,
          body: 'The seller declined this inquiry. Browse other verified listings on the platform.',
          metadata: { inquiryId, reason: row.decline_reason || null },
          email: row.buyer_user_email,
          mobile: row.buyer_user_mobile,
          channels: ['IN_APP', 'EMAIL'],
        });

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'INQUIRY_DECLINED',
          targetType: 'INQUIRY',
          targetId: inquiryId,
          beforeState: { state: INQUIRY_STATES.SUBMITTED },
          afterState: { state: INQUIRY_STATES.DECLINED, reason: row.decline_reason || null },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const updated = await repo.findInquiryById(trx, inquiryId);
        return { inquiry: toSellerInquiryDto(updated) };
      });
    },

    async reportInquiry(authUser, inquiryId, { note = null }, meta) {
      return runTx(async (trx) => {
        const row = await repo.findInquiryById(trx, inquiryId);
        if (!row) {
          return failTx(404, 'INQUIRY_NOT_FOUND', 'Inquiry not found.');
        }
        if (row.seller_id !== authUser.userId) {
          return failTx(403, 'FORBIDDEN', 'You can only report inquiries addressed to you.');
        }
        if (!isAllowedInquiryTransition(row.state, INQUIRY_STATES.REPORTED)) {
          return failTx(
            409,
            'INVALID_STATE_TRANSITION',
            `Cannot report an inquiry in state ${row.state}.`,
          );
        }

        await repo.updateInquiry(trx, inquiryId, {
          state: INQUIRY_STATES.REPORTED,
          responded_at: nowFn(),
          pending_decline_until: null,
          decline_note: note ? String(note).trim() : row.decline_note,
        });

        await auditLogger.log(trx, {
          actorId: authUser.userId,
          actorRole: authUser.role,
          action: 'INQUIRY_REPORTED',
          targetType: 'INQUIRY',
          targetId: inquiryId,
          beforeState: { state: row.state },
          afterState: { state: INQUIRY_STATES.REPORTED, note: note || null },
          ipAddress: meta.ip,
          requestId: meta.requestId,
          userAgent: meta.userAgent,
        });

        const updated = await repo.findInquiryById(trx, inquiryId);
        return { inquiry: toSellerInquiryDto(updated) };
      });
    },

    async listNotifications(authUser) {
      const rows = await repo.listInAppNotifications(repo.rawDb, authUser.userId);
      return {
        notifications: rows.map((row) => ({
          notificationId: row.notification_id,
          event: row.event,
          title: row.title,
          body: row.body,
          status: row.status,
          readAt: isoTimestamp(row.read_at),
          createdAt: isoTimestamp(row.created_at),
        })),
      };
    },

    async markNotificationRead(authUser, notificationId) {
      const updated = await repo.markNotificationRead(repo.rawDb, authUser.userId, notificationId);
      if (!updated) {
        throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found.');
      }
      return { read: true, notificationId };
    },
  };
}
