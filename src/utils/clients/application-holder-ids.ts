type Fields = { get(path: string): unknown; set(path: string, value: string): void }

function newHolderId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

// Holder IDs belong to the form state, so remounting a step cannot mint a new
// user/holder association. Names, email and account IDs never select a person.
export function ensureApplicationHolderIds(fields: Fields, generateId: () => string = newHolderId) {
  const kind = fields.get('customer.type')
  const paths = kind === 'INDIVIDUAL' ? ['customer.accountHolder.accountHolderDetails.0']
    : kind === 'JOINT' ? ['customer.jointHolders.firstHolderDetails.0', 'customer.jointHolders.secondHolderDetails.0']
      : kind === 'ORG' ? ['customer.organization.associatedEntities.associatedIndividuals.0'] : []
  if (!paths.length) return
  const existing = (path: string) => {
    const value = fields.get(path)
    return typeof value === 'string' && value.trim() ? value : undefined
  }
  const primary = existing(`${paths[0]}.externalId`) || existing('customer.externalId') || generateId()
  const used = new Set<string>()
  paths.forEach((path, index) => {
    let id = existing(`${path}.externalId`) || (index === 0 ? primary : generateId())
    // Do not repair an already populated duplicate silently: the API blocks it.
    // This only prevents a generator collision for a newly initialized holder.
    if (!existing(`${path}.externalId`)) {
      while (used.has(id)) id = generateId()
    }
    used.add(id)
    for (const target of [`${path}.externalId`, `users.${index}.externalIndividualId`, `users.${index}.externalUserId`]) {
      if (fields.get(target) !== id) fields.set(target, id)
    }
  })
  for (const path of ['customer.externalId', 'accounts.0.externalId']) {
    if (kind === 'ORG' && existing(path)) continue
    if (fields.get(path) !== primary) fields.set(path, primary)
  }
}
