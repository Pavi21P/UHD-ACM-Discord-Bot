/** One page of a list, or null when the page does not exist. An empty list has one empty page. */
function paginate(items, page, size) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  if (page < 1 || page > pages) return null;
  const offset = (page - 1) * size;
  return { page, pages, offset, items: items.slice(offset, offset + size) };
}
module.exports = { paginate };
