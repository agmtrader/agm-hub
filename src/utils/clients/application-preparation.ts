import type { Application } from '@/lib/clients/application'
import { applicationPeople } from './application-holder-identity'

function removeAccents(value: unknown): unknown {
  if (typeof value === 'string') return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (Array.isArray(value)) return value.map(removeAccents)
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [key, removeAccents(child)]))
  return value
}

// One new application tree per save. Large file payloads are immutable strings;
// no repeated structuredClone of every uploaded file for each sanitization rule.
export function sanitizeApplication(application: Application): Application {
  const prepared = removeAccents(application) as Application
  const stripSeparators = (value: string | null | undefined) => typeof value === 'string' ? value.replace(/[\s-]+/g, '') : value
  for (const holder of applicationPeople(prepared)) {
    holder.name.first = holder.name.first.trim()
    holder.name.last = holder.name.last.trim()
    if (holder.employmentType !== 'EMPLOYED' && holder.employmentType !== 'SELFEMPLOYED') holder.employmentDetails = null
    if (holder.sameMailAddress) holder.mailingAddress = null
    delete (holder as typeof holder & { identificationType?: string }).identificationType
    for (const key of ['passport', 'nationalCard', 'driversLicense'] as const) {
      if (holder.identification && key in holder.identification) holder.identification[key] = stripSeparators(holder.identification[key])
    }
    for (const residency of holder.taxResidencies || []) residency.tin = stripSeparators(residency.tin) || ''
    if (holder.w8Ben) {
      holder.w8Ben.tin = stripSeparators(holder.w8Ben.tin)
      holder.w8Ben.foreignTaxId = stripSeparators(holder.w8Ben.foreignTaxId)
    }
    if (holder.employmentDetails) {
      delete holder.employmentDetails.occupationDescription
      delete holder.employmentDetails.businessDescription
    }
  }
  if (prepared.customer.type === 'ORG') {
    for (const identification of prepared.customer.organization?.identifications || []) {
      identification.identification = stripSeparators(identification.identification) || ''
    }
  }
  if (prepared.customer.type === 'JOINT') {
    const people = applicationPeople(prepared)
    const signers = people.map(holder => `${holder.name.first} ${holder.name.last}`)
    for (const document of prepared.documents || []) {
      if (document?.formNumber !== 5001) continue
      document.signedBy = document.externalIndividualId
        ? people.filter(holder => holder.externalId === document.externalIndividualId).map(holder => `${holder.name.first} ${holder.name.last}`)
        : signers
    }
  }
  return prepared
}

export const buildApplicationJsonForStorage = (application: Application): Record<string, unknown> => {
    // Exclude binary payloads before cloning the saved metadata tree.
    const clone = structuredClone({ ...application, documents: [] });
    const docs = Array.isArray(application.documents) ? application.documents : [];

    const documents = docs.map(doc => {
      if (!doc) return doc;
      return {
        formNumber: doc.formNumber ?? null,
        signedBy: Array.isArray(doc.signedBy) ? doc.signedBy : [],
        externalIndividualId: doc.externalIndividualId ?? null,
        proofOfIdentityType: doc.proofOfIdentityType ?? null,
        proofOfAddressType: doc.proofOfAddressType ?? null,
        validAddress: doc.validAddress ?? false,
        execLoginTimestamp: doc.execLoginTimestamp ?? null,
        execTimestamp: doc.execTimestamp ?? null,
        issuedDate: doc.issuedDate ?? null,
        expiryDate: doc.expiryDate ?? null,
        attachedFile: doc.attachedFile ? {
          fileName: doc.attachedFile.fileName ?? '',
          fileLength: doc.attachedFile.fileLength ?? 0,
          sha1Checksum: doc.attachedFile.sha1Checksum ?? '',
        } : null,
      };
    });

    return { ...clone, documents };
  };
