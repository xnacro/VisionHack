export async function api(path, body) {
  const response = await fetch(
    '/api/' + path,
    body === undefined
      ? {}
      : {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
  )
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}))
    throw new Error(
      typeof detail.detail === 'string'
        ? detail.detail
        : response.status === 422
          ? 'Check your entries and try again.'
          : 'Request failed. Please retry.',
    )
  }
  return response.json()
}

export const empty = { color: '', size: '', shape: '', budget: null, rx: 'Unknown', max_days: null }
export const price = (value) => (value == null ? '—' : '₹' + value.toLocaleString('en-IN'))
export const display = (field, value) => {
  if (!value) return 'Unset'
  if (field === 'budget') return price(value)
  if (field === 'max_days') return value + (value === 1 ? ' day' : ' days')
  return value
}
