import { processStaffPostings } from '../lib/staff-postings.js';
import { secureTextEqual } from '../lib/backend-security.js';
import { processFeeReminderSchedule } from '../lib/notification-reminders.js';
import { processDueSchoolFeeCredits } from './backend.js';
import { retryFailedPushDeliveries } from '../lib/firebase-messaging.js';
import { readJsonBody } from '../lib/request-security.js';
import { requiredDeploymentIdentity } from '../lib/deployment-identity.js';
import {
  processScheduledSchoolAnnouncements,
  processSchoolAnnouncementPushQueue
} from '../lib/school-announcements.js';
import { processScheduledChurchAnnouncements } from '../lib/church-announcements.js';
import { processAttendancePresenceNotifications } from '../lib/attendance-presence-notifications.js';
import { processLibraryDueReminders } from '../lib/school-library.js';
import { notificationSchedulerDiagnostic } from '../lib/notification-scheduler-diagnostics.js';
import { processAcademicCbtPaperRetention } from '../lib/academic-cbt-paper-retention.js';

const clean = (value) => String(value ?? '').trim();

function requireSchedulerAuthorization(env, request) {
  const expected = clean(env.NOTIFICATION_SCHEDULER_SECRET);
  if (!expected) {
    const error = new Error('Notification scheduler is not configured.');
    error.status = 503;
    throw error;
  }
  const supplied = clean(request.headers.get('Authorization')).replace(/^Bearer\s+/i, '');
  if (!supplied || !secureTextEqual(supplied, expected)) {
    const error = new Error('Notification scheduler authorization failed.');
    error.status = 401;
    throw error;
  }
}

async function run(context) {
  let authorized = false;
  let stage = 'authorization';
  try {
    requireSchedulerAuthorization(context.env, context.request);
    authorized = true;
    stage = 'request-validation';
    // Assign a trusted service identity only after verifying the scheduler secret.
    context.data ||= {};
    context.data.securityAuditActor = {
      displayName: 'System — Notification Scheduler',
      username: 'system:notification-scheduler', role: 'System', sourcePlatform: 'System'
    };
    context.data.securityAuditAction = 'RUN NOTIFICATION SCHEDULER';
    const body = context.request.method === 'POST'
      ? await readJsonBody(context.request, { maxBytes: 16 * 1024 })
      : {};
    const identity = requiredDeploymentIdentity(context.env);
    const expectedWorkspaceId = clean(body.expectedWorkspaceId).toLowerCase();
    const expectedEdition = clean(body.expectedEdition).toLowerCase().replace(/^church$/, 'faith');
    if (expectedWorkspaceId && expectedWorkspaceId !== identity.workspaceId) {
      const error = new Error(`Notification scheduler workspace mismatch: expected ${expectedWorkspaceId}, received ${identity.workspaceId}.`);
      error.status = 409;
      throw error;
    }
    if (expectedEdition && expectedEdition !== identity.edition) {
      const error = new Error(`Notification scheduler edition mismatch: expected ${expectedEdition}, received ${identity.edition}.`);
      error.status = 409;
      throw error;
    }
    const announcementsOnly = body.announcementsOnly === true;
    const attendanceOnly = body.attendanceOnly === true;
    const schoolFeeCreditsOnly = body.schoolFeeCreditsOnly === true;
    const feeRemindersOnly = body.feeRemindersOnly === true;
    const dailyMaintenanceOnly = body.dailyMaintenanceOnly === true;
    if ([announcementsOnly, attendanceOnly, schoolFeeCreditsOnly, feeRemindersOnly, dailyMaintenanceOnly].filter(Boolean).length > 1) {
      throw Object.assign(new Error('Choose one scheduler mode.'), { status: 400 });
    }
    // The announcement heartbeat runs in every edition, including branches abroad.
    // A held posting must not prevent the independent notification jobs.
    const staffPostings = body.includeStaffPostings === true && announcementsOnly
      ? await processStaffPostings(context.env).catch(error => {
        console.error('Staff posting scheduler could not finish', error.status || 500);
        return { retry: true };
      }) : { skipped: true };
    stage = 'school-fee-credits';
    const schoolFeeCredits = announcementsOnly || attendanceOnly || feeRemindersOnly || dailyMaintenanceOnly || identity.edition !== 'school'
      ? { skipped: true }
      : await processDueSchoolFeeCredits(context.env, {
          today: clean(body.today),
          limit: Number(body.creditLimit || 1000)
        });
    stage = 'fee-reminders';
    const reminders = announcementsOnly || attendanceOnly || schoolFeeCreditsOnly || dailyMaintenanceOnly ? { skipped: true } : await processFeeReminderSchedule(context.env, {
      today: clean(body.today),
      limit: Number(body.limit || 25),
      cursor: body.reminderCursor
    });
    stage = 'library-reminders';
    const libraryReminders = announcementsOnly || attendanceOnly || schoolFeeCreditsOnly || feeRemindersOnly || identity.edition !== 'school'
      ? { skipped: true }
      : await processLibraryDueReminders(context.env, {
          today: clean(body.today), limit: Number(body.libraryLimit || 250)
        });
    stage = 'school-announcements';
    const schoolAnnouncements = attendanceOnly || schoolFeeCreditsOnly || feeRemindersOnly || identity.edition !== 'school' ? { skipped: true } : await processScheduledSchoolAnnouncements(context.env, {
        now: clean(body.now),
        limit: Number(body.limit || 100)
      });
    stage = 'organisation-announcements';
    const churchAnnouncements = attendanceOnly || schoolFeeCreditsOnly || feeRemindersOnly || !['faith', 'organization'].includes(identity.edition) ? { skipped: true } : await processScheduledChurchAnnouncements(context.env, {
        now: clean(body.now),
        edition: identity.edition,
        limit: Number(body.limit || 100)
      });
    const announcements = {
      processed: Number(schoolAnnouncements.processed || 0) + Number(churchAnnouncements.processed || 0),
      sent: Number(schoolAnnouncements.sent || 0) + Number(churchAnnouncements.sent || 0),
      failed: Number(schoolAnnouncements.failed || 0) + Number(churchAnnouncements.failed || 0),
      school: schoolAnnouncements,
      church: churchAnnouncements
    };
    stage = 'announcement-push-queue';
    const announcementPush = attendanceOnly || schoolFeeCreditsOnly || feeRemindersOnly ? { skipped: true } : await processSchoolAnnouncementPushQueue(context.env, {
      now: clean(body.now),
      limit: Number(body.pushJobLimit || 1),
      edition: ['faith', 'organization'].includes(identity.edition) ? 'church' : identity.edition
    });
    stage = 'attendance-presence';
    const attendancePresence = announcementsOnly || schoolFeeCreditsOnly || feeRemindersOnly ? { skipped: true } : await processAttendancePresenceNotifications(context.env, {
      now: clean(body.now),
      limit: Number(body.attendanceLimit || 2)
    });
    stage = 'push-delivery-retries';
    const pushRetries = announcementsOnly || schoolFeeCreditsOnly || feeRemindersOnly ? { skipped: true } : await retryFailedPushDeliveries(context.env, { limit: 50 });
    stage = 'cbt-paper-retention';
    const cbtPaperCleanup = announcementsOnly || attendanceOnly || schoolFeeCreditsOnly || feeRemindersOnly || identity.edition !== 'school' ? { skipped: true }
      : await processAcademicCbtPaperRetention(context.env);
    stage = 'result-summary';
    const creditRunFailed = schoolFeeCredits.ok === false;
    const cleanupFailed = cbtPaperCleanup.ok === false;
    const deliveryFailed = [reminders, libraryReminders, announcements, announcementPush, attendancePresence]
      .some((result) => result.ok === false || Number(result.failed || 0) > 0)
      || Number(pushRetries.retried || 0) > Number(pushRetries.delivered || 0);
    const creditedInvoices = Number(schoolFeeCredits.creditedInvoices || 0);
    // Only successful routine delivery/check runs are hideable. Financial
    // postings and any reported internal failures remain in the default view.
    context.data.securityAuditActivityClass = !creditRunFailed && !deliveryFailed && !cleanupFailed
      && creditedInvoices === 0 && !cbtPaperCleanup.cleaned
      ? 'Routine system' : 'System activity';
    context.data.securityAuditOutcome = creditRunFailed || deliveryFailed || cleanupFailed ? 'Failed' : 'Success';
    const activityKeys = ['processed','created','updated','sent','delivered','retried','cleaned','completed','creditedInvoices'];
    const didWork = [schoolFeeCredits,reminders,libraryReminders,announcements,announcementPush,attendancePresence,pushRetries,cbtPaperCleanup]
      .some(result => activityKeys.some(key => Number(result[key] || 0) > 0));
    // A successful empty poll is diagnostics, not another business action.
    // Never suppress attempted delivery, financial changes or a failed stage.
    context.data.securityAuditHandled = !creditRunFailed && !deliveryFailed && !cleanupFailed && !didWork;
    context.data.securityAuditDetails = `Scheduler run; credited invoices: ${creditedInvoices}; announcements sent: ${Number(announcements.sent || 0)}; delivery failures reported: ${deliveryFailed ? 'yes' : 'no'}.`;
    return Response.json({
      ok: !creditRunFailed && !cleanupFailed && !deliveryFailed,
      ...(creditRunFailed ? { message: 'One or more due school-fee credits could not be applied; inspect schoolFeeCredits and retry.' } : {}),
      ...(!creditRunFailed && cleanupFailed ? { message: 'Closed-term CBT paper cleanup needs a retry or review; its saved progress is retained.' } : {}),
      ...(!creditRunFailed && !cleanupFailed && deliveryFailed ? { message: 'One or more notification deliveries failed. Inspect the stage results; completed deliveries are retained.' } : {}),
      workspaceId: identity.workspaceId,
      edition: identity.edition,
      schoolFeeCredits,
      staffPostings,
      reminders,
      libraryReminders,
      announcements,
      announcementPush,
      attendancePresence,
      pushRetries,
      cbtPaperCleanup
    }, { status: creditRunFailed || cleanupFailed || deliveryFailed ? 500 : 200, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const diagnostic = authorized ? notificationSchedulerDiagnostic(stage, error) : null;
    if (diagnostic) {
      console.error(JSON.stringify({ event: 'notification-scheduler.failed', ...diagnostic }));
      context.data.securityAuditOutcome = 'Failed';
      context.data.securityAuditDetails = `Scheduler stage: ${diagnostic.stage}; ${diagnostic.issue}. ${diagnostic.reason}`;
    }
    return Response.json({ ok: false,
      message: diagnostic ? `Notification scheduler failed at ${stage}: ${diagnostic.reason}` : error?.message || String(error),
      ...(diagnostic ? { diagnostic } : {})
    }, {
      status: error?.status || 500,
      headers: { 'Cache-Control': 'no-store' }
    });
  }
}

export const onRequestGet = run;
export const onRequestPost = run;
