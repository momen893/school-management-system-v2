import webpush from 'web-push';
import supabase from './db-client.js';
import { T } from './_shared.js';

export async function sendNotificationPush(notification) {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) return { sent: 0, total: 0 };
  let accountsQuery = supabase.from(T.accounts).select('id')
    .eq('school_id', notification.school_id).eq('role', 'teacher').eq('active', true);
  if (notification.target_teacher_id) accountsQuery = accountsQuery.eq('teacher_id', notification.target_teacher_id);
  else accountsQuery = accountsQuery.not('teacher_id', 'is', null);
  const { data: accounts, error: accountError } = await accountsQuery;
  if (accountError) throw accountError;
  const accountIds = (accounts || []).map((item) => item.id);
  if (!accountIds.length) return { sent: 0, total: 0 };
  const { data: subscriptions, error: subscriptionError } = await supabase.from(T.pushSubscriptions)
    .select('id, endpoint, p256dh, auth').eq('school_id', notification.school_id).in('account_id', accountIds);
  if (subscriptionError) throw subscriptionError;
  if (!subscriptions?.length) return { sent: 0, total: 0 };
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || 'https://school-management-system-v2-black.vercel.app',
      publicKey, privateKey,
    );
  } catch (error) {
    console.error('VAPID configuration error:', error);
    return { sent: 0, total: subscriptions.length };
  }
  const payload = JSON.stringify({
    title: notification.title, body: notification.body, url: '/notifications',
    tag: 'school-notice-' + notification.id, notificationId: notification.id,
  });
  const results = await Promise.all(subscriptions.map(async (subscription) => {
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      }, payload, { TTL: 3600 });
      return true;
    } catch (error) {
      if (error?.statusCode === 404 || error?.statusCode === 410) {
        await supabase.from(T.pushSubscriptions).delete().eq('id', subscription.id);
      }
      console.warn('Push delivery failed:', error?.statusCode || error?.message || error);
      return false;
    }
  }));
  return { sent: results.filter(Boolean).length, total: subscriptions.length };
}

export async function notifyTeachersOfScheduleChange(schoolId, createdBy, teacherIds, body) {
  const ids = [...new Set((teacherIds || []).filter(Boolean).map(String))];
  if (!ids.length) return;
  const rows = ids.map((teacherId) => ({
    school_id: schoolId, created_by: createdBy, target_teacher_id: teacherId,
    title: 'تحديث الجدول الدراسي', body,
  }));
  const { data, error } = await supabase.from(T.notifications).insert(rows).select();
  if (error) throw error;
  await Promise.all((data || []).map((notification) => sendNotificationPush(notification)));
}
