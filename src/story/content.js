// @ts-nocheck
// Nội dung đang dùng: mặc định ghép với phần admin đã lưu (site_settings key `story`).
import {rest} from '../lib/supabase-public';
import {mergeStory, fillCode} from './data/story-data.ts';
import {pickLine} from './core/logic.js';
import {tr} from './core/i18n.js';

export const DRAFT_KEY = 'jiro-story-draft';
let story = mergeStory({});
const last = {};

export const cfg = () => story;
export const t = text => tr(text.vi, text.en);
/** Một câu trong nhóm `key`, không lặp lại câu vừa nói. */
export function line(key) {
  const list = story.lines[key], i = pickLine(list, last[key] ?? -1, Math.random());
  last[key] = i; return t(list[i]);
}
export const clue = i => ({title: t(story.clues[i].title), text: fillCode(t(story.clues[i].text), story.code)});

/** `?draft=1` xem thử bản chưa lưu từ trang admin. Không tới được máy chủ thì dùng mặc định. */
export async function loadStory(useDraft) {
  try {
    if (useDraft) { story = mergeStory(JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}')); return story; }
    const rows = await rest('site_settings?select=value&key=eq.story', {signal: AbortSignal.timeout(2500)});
    story = mergeStory(rows?.[0]?.value);
  } catch { /* dùng mặc định */ }
  return story;
}
