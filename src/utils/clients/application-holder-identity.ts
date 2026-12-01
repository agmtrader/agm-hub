import type { Application } from '@/lib/clients/application'

export function applicationPeople(application: Application) {
  const customer = application.customer
  if (customer.type === 'INDIVIDUAL') return customer.accountHolder?.accountHolderDetails || []
  if (customer.type === 'JOINT') return [
    ...(customer.jointHolders?.firstHolderDetails || []),
    ...(customer.jointHolders?.secondHolderDetails || []),
  ]
  return customer.organization?.associatedEntities?.associatedIndividuals || []
}

// This wire format matches the API's identity_fingerprint. It contains only
// identity strings/nulls/arrays, avoiding cross-language numeric JSON formats.
export async function applicationIdentityFingerprint(application: Application): Promise<string> {
  const values: unknown[][] = []
  if (application.customer.type === 'ORG') {
    values.push(['company', application.customer.organization?.identifications?.[0]?.name?.trim() || '',
      application.customer.externalId || null, null, null, []])
  }
  for (const person of applicationPeople(application)) {
    const entityId = (person as typeof person & { entityId?: string | number | null }).entityId
    const identification = person.identification
    const documents = ['passport', 'nationalCard', 'driversLicense'].flatMap(kind => {
      const number = identification?.[kind as keyof typeof identification]
      return typeof number === 'string' && number ? [[kind,
        identification?.issuingCountry?.trim().toUpperCase() || '', number.replace(/[\s.\-]/g, '').toUpperCase()]] : []
    }).sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0)
    values.push(['person', [person.name.first, person.name.last].map(value => value?.trim() || '').join(' ').trim(),
      person.externalId?.trim() || null, entityId == null ? null : String(entityId),
      person.dateOfBirth || null, documents])
  }
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(values)))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}
