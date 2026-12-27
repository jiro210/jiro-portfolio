// @ts-nocheck
// Ngôn ngữ của trang (?lang=en|vi). Mặc định tiếng Việt.
let vi = true;
export const setLang = lang => { vi = lang !== 'en'; };
export const isVi = () => vi;
export const tr = (v, e) => (vi ? v : e);
