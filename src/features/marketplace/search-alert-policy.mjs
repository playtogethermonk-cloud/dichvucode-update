/** Match against real product fields, never raw MongoDB user-controlled regex. */
export function searchMatchesProduct(search, product) {
  if (!search || !product || search.scope !== product.scope) return false
  if (search.category && search.category.trim().toLocaleLowerCase('vi-VN') !== String(product.category||'').trim().toLocaleLowerCase('vi-VN')) return false
  const phrase = String(search.phrase || '').trim().toLocaleLowerCase('vi-VN')
  if (phrase.length < 2) return false
  const haystack = `${product.name || ''} ${product.description || ''}`.toLocaleLowerCase('vi-VN')
  return haystack.includes(phrase)
}
