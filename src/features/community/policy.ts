/** Pure helpers, no demo data, no granting privileges based on points. */
export const slugifyForum = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g,
  "D").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 120)
export const forumText = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim()
export const forumTags = (tags: string[]) => [...new Set(tags.map(x => slugifyForum(x).slice(0, 30)).filter(Boolean))].slice(0, 5)
