/** @param {string} authors */
export const authorNames = (authors) => authors.split(/,\s+/).filter(Boolean);

/** Keep a byline to one glance. Some reports credit several hundred people. @param {string} authors */
export function shortAuthors(authors, shown = 3) {
  const names = authorNames(authors);
  return names.length > shown + 1 ? `${names.slice(0, shown).join(", ")} and ${names.length - shown} more` : authors;
}

/** @param {number} count */
export function commentsLabel(count) {
  if (!count) return "Add a comment";
  return `View all ${count} ${count === 1 ? "comment" : "comments"}`;
}
