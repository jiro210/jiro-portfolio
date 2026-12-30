// @ts-nocheck
// Story đang ẩn thì khách vào thẳng /world sẽ được đưa về trang chủ. Chủ trang (đã đăng nhập trình chỉnh) vẫn vào được.
import {rest} from '../lib/supabase-public';
import {readSession} from '../lib/session';

export async function gate(homeHref) {
  if (readSession()) return;
  try {
    const rows = await rest('site_settings?select=value&key=eq.layout', {signal: AbortSignal.timeout(4000)});
    if (rows?.[0]?.value?.intro?.story === true) return;
  } catch { /* không đọc được cài đặt thì coi như đang ẩn */ }
  location.replace(homeHref);
}
