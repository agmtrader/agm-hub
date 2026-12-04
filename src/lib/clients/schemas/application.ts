import { z } from 'zod';

export const employment_type_values = [
  'EMPLOYED',
  'SELFEMPLOYED',
  'UNEMPLOYED',
  'RETIRED',
  'STUDENT',
  'ATHOMETRADER',
  'HOMEMAKER',
] as const;

export const proof_of_identity_type_values = [
  'Driver License',
  'Passport',
  'Alien ID Card',
  'National ID Card',
  'Bank Statement',
  'Evidence of Ownership of Property',
  'Credit Card Statement',
  'Utility Bill',
  'Brokerage Statement',
  'T4 Statement',
  'CRA Assessment',
] as const;

export const proof_of_address_type_values = [
  'Bank Statement',
  'Brokerage Statement',
  'Homeowner Insurance Policy Bill',
  'Homeowner Insurance Policy Document',
  'Renter Insurance Policy bill',
  'Renter Insurance Policy Document',
  'Security System Bill',
  'Government Issued Letters',
  'Utility Bill',
  'Current Lease',
  'Evidence of Ownership of Property',
  'Driver License',
  'Other Document',
] as const;

const isFutureDateString = (value: string) => {
  const parsedDate = new Date(`${value}T00:00:00`);

  if (Number.isNaN(parsedDate.getTime())) {
    return false;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return parsedDate > today;
};

// Affiliation Details Schema
export const affiliation_details_schema = z.object({
  isDuplicateStmtRequired: z.boolean().optional().default(true),
  affiliationRelationship: z.enum(['Other', 'Spouse', 'Parent', 'Child', 'Self']).optional().nullable(),
  personName: z.string().optional().nullable(),
  company: z.string().optional().nullable(),
  companyPhone: z.string().optional().nullable(),
  companyEmailAddress: z.string().email({ message: 'Invalid company email' }).optional().nullable(),
  country: z.string().optional().nullable(),
  state: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  postalCode: z.string().optional().nullable(),
});

// Trading Limits Schema
export const order_value_limits_schema = z.object({
  maxOrderValue: z.number().optional().nullable(),
  maxGrossValue: z.number().optional().nullable(),
  maxNetValue: z.number().optional().nullable(),
  netContractLimit: z.number().optional().nullable(),
});

export const efp_quantity_limits_schema = z.object({
  maxNominalEfpPerOrder: z.number().optional().nullable(),
  maxNetEfpTrades: z.number().optional().nullable(),
  maxGrossEfpTrades: z.number().optional().nullable(),
});

const asset_enum_values: [string, ...string[]] = ["BILL", "BOND", "CASH", "CFD", "COMB", "FOP", "FUND", "FUT", "OPT", "SSF", "STK", "WAR", "MRGN"];
export const order_quantity_limit_schema = z.object({
  asset: z.enum(asset_enum_values),
  quantity: z.number().optional().nullable(),
});

export const day_quantity_limit_schema = z.object({
  asset: z.enum(asset_enum_values),
  quantity: z.number().optional().nullable(),
});

export const trading_limits_schema = z.object({
  orderValueLimits: order_value_limits_schema,
  efpQuantityLimits: efp_quantity_limits_schema,
  orderQuantityLimits: z.array(order_quantity_limit_schema),
  dayQuantityLimits: z.array(day_quantity_limit_schema),
})

// User Privilege Schema
const privilege_enum_values: [string, ...string[]] = ["OWNER", "TRADER", "CUSTOM", "NONE"];
export const user_privilege_schema = z.object({
  externalAccountId: z.string().optional().nullable(),
  privilege: z.enum(privilege_enum_values),
}).optional();

// IBKR Document Schema
export const ibkr_document_schema = z.object({
  signedBy: z.array(z.string()).optional().nullable(),
  attachedFile: z.object({
    fileName: z.string().optional().nullable(),
    fileLength: z.number().optional().nullable(),
    sha1Checksum: z.string().optional().nullable(),
  }).optional(),
  formNumber: z.number().optional().nullable(),
  validAddress: z.boolean().optional(),
  execLoginTimestamp: z.number(),
  execTimestamp: z.number(),
  proofOfIdentityType: z.enum(proof_of_identity_type_values).optional().nullable(),
  proofOfAddressType: z.enum(proof_of_address_type_values).optional().nullable(),
  payload: z.object({
    mimeType: z.string(),
    data: z.string(),
  }).optional(),
  issuedDate: z.string().optional().nullable(),
  expiryDate: z.string().optional().nullable(),
  externalIndividualId: z.string().optional().nullable(),
}).optional();

// Add Additional Account Schema
export const add_additional_account_schema = z.object({
  // Define if needed, similar to ibkr_document_schema
}).optional();

// Local Tax Form Schema
export const local_tax_form_schema = z.object({
  taxAuthority: z.string().optional().nullable(),
  qualified: z.boolean().optional().nullable(),
  treatyCountry: z.string().optional().nullable(),
})

export const w8ben_schema = z.object({
  localTaxForms: z.array(local_tax_form_schema),
  name: z.string().optional().nullable(),
  tin: z.string().optional().nullable(),
  foreignTaxId: z.string().optional().nullable(),
  tinOrExplanationRequired: z.boolean().optional().nullable(),
  explanation: z.string().optional().nullable(),
  referenceNumber: z.number().optional().nullable(),
  part29ACountry: z.string().optional().nullable(),
  cert: z.boolean().optional().nullable(),
  signatureType: z.string().optional().nullable(),
  blankForm: z.boolean().optional().nullable(),
  taxFormFile: z.string().optional().nullable(),
  proprietaryFormNumber: z.number().optional().nullable(),
  electronicFormat: z.boolean().optional().nullable(),
  submitDate: z.string().optional().nullable(),
})

// Regulatory Information Schema
export const regulatory_detail_schema = z.object({
  code: z.string().optional().nullable(),
  status: z.boolean(),
  details: z.string().optional().nullable(),
  detail: z.string().optional().nullable(),
  externalIndividualId: z.string().optional().nullable(),
  affiliation: affiliation_details_schema.optional().nullable(),
});

export const regulatory_information_schema = z
  .object({
    regulatoryDetails: z
      .array(regulatory_detail_schema)
      .optional(),
  })
  .superRefine((val, ctx) => {
    const detailsList = val.regulatoryDetails || [];

    const requiresTickerCodes = new Set(["EmployeePubTrade", "ControlPubTraded"]);

    detailsList.forEach((detail, index) => {
      // Normalize
      const code = detail.code;
      const isYes = Boolean(detail.status);

      if (!isYes) return; // Only validate details when status is Yes

      // AFFILIATION must include a full affiliation object when Yes
      if (code === "AFFILIATION") {
        if (!('affiliation' in detail) || !detail.affiliation) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Affiliation details are required",
            path: ["regulatoryDetails", index, "affiliation"],
          });
          return;
        }
        const parsed = affiliation_details_schema.safeParse(detail.affiliation);
        if (!parsed.success) {
          parsed.error.issues.forEach((issue) =>
            ctx.addIssue({ ...issue, path: ["regulatoryDetails", index, "affiliation", ...(issue.path || [])] })
          );
        }
        return;
      }

      // EmployeePubTrade / ControlPubTraded must have uppercase tickers list
      if (requiresTickerCodes.has(code ?? "")) {
        const value = (detail.details ?? "").trim();
        if (!value) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Enter one or more stock symbols, separated by commas",
            path: ["regulatoryDetails", index, "details"],
          });
          return;
        }

        const tokens = value.split(",").map((s) => s.trim()).filter(Boolean);
        if (tokens.length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Enter one or more stock symbols, separated by commas",
            path: ["regulatoryDetails", index, "details"],
          });
          return;
        }

        // Validate uppercase (letters and digits allowed, simple rule)
        const hasInvalid = tokens.some((t) => t !== t.toUpperCase());
        if (hasInvalid) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: "Stock symbols must be UPPER CASE and separated by commas",
            path: ["regulatoryDetails", index, "details"],
          });
        }
      }
    });
});

// Financial Information Schemas

export const investment_experience_schema = z.object({
  assetClass: z.string({errorMap: () => ({ message: 'Required' })}),
  yearsTrading: z.number({errorMap: () => ({ message: 'Required' })}).int(),
  tradesPerYear: z.number({errorMap: () => ({ message: 'Required' })}).int(),
  knowledgeLevel: z.string({errorMap: () => ({ message: 'Required' })}),
});

export const source_of_wealth_schema = z.object({
  sourceType: z.string({errorMap: () => ({ message: 'Required' })}),
  percentage: z.number({errorMap: () => ({ message: 'Required' })}).int(),
  usedForFunds: z.boolean().optional().nullable(),
  description: z.string().optional().nullable(),
});

export const financial_information_schema = z.object({
  investmentExperience: z.array(investment_experience_schema).min(1, { message: 'Required' }).default([]),
  investmentObjectives: z.array(z.string()).min(1, { message: 'Required' }).default([]),
  sourcesOfWealth: z.array(source_of_wealth_schema).min(1, { message: 'Required' }).default([]),
  netWorth: z.preprocess(
    (val) => (typeof val === 'number' ? String(val) : val),
    z.string({errorMap: () => ({ message: 'Required' })})
  ),
  liquidNetWorth: z.preprocess(
    (val) => (typeof val === 'number' ? String(val) : val),
    z.string({errorMap: () => ({ message: 'Required' })})
  ),
  annualNetIncome: z.preprocess(
    (val) => (typeof val === 'number' ? String(val) : val),
    z.string({errorMap: () => ({ message: 'Required' })})
  ),
  taxBracket: z.string().optional().nullable(),
  accreditedInvestor: z.boolean().optional().nullable(),
});

export const trading_permission_schema = z.object({
  country: z.string({errorMap: () => ({ message: 'Required' })}),
  product: z.string({errorMap: () => ({ message: 'Required' })}),
});

// Account Holder Information
export const name_schema = z.object({
  first: z.string({errorMap: () => ({ message: 'Required' })}),
  last: z.string({errorMap: () => ({ message: 'Required' })}),
  middle: z.string().optional().nullable(),
  salutation: z.string().optional().nullable(),
});

export const address_schema = z.object({
  country: z.string({errorMap: () => ({ message: 'Required' })}),
  street1: z.string({errorMap: () => ({ message: 'Required' })}),
  city: z.string({errorMap: () => ({ message: 'Required' })}),
  state: z.string({errorMap: () => ({ message: 'Required' })}),
  postalCode: z.string({errorMap: () => ({ message: 'Required' })}),
  street2: z.string().optional().nullable(),
  compact: z.string().optional().nullable(),
  type: z.string().optional().nullable(),
});

export const phone_schema = z.object({
  type: z.string({errorMap: () => ({ message: 'Required' })}),
  country: z.string({errorMap: () => ({ message: 'Required' })}),
  number: z.string({errorMap: () => ({ message: 'Required' })}),
  verified: z.boolean().optional().nullable(),
  primary: z.boolean().optional().nullable(),
});

export const identification_schema = z.object({
  issuingCountry: z.string({errorMap: () => ({ message: 'Required' })}),
  expirationDate: z.string({errorMap: () => ({ message: 'Required' })}).refine(isFutureDateString, {
    message: 'Expiration date must be in the future',
  }),
  citizenship: z.string({errorMap: () => ({ message: 'Required' })}),
  passport: z.string().optional().nullable(),
  nationalCard: z.string().optional().nullable(),
  driversLicense: z.string().optional().nullable()
}).refine((data) => data.passport || data.nationalCard || data.driversLicense, {
  message: "Required",
  path: ["passport"],
});

export const tax_residency_schema = z.object({
  country: z.string({errorMap: () => ({ message: 'Required' })}),
  tin: z.string({errorMap: () => ({ message: 'Required' })}),
  tinType: z.enum(['SSN', 'EIN', 'NonUS_NationalId']).default('NonUS_NationalId'),
});

export const employment_details_schema = z.object({
  employerAddress: address_schema,
  employer: z.string({errorMap: () => ({ message: 'Required' })}),
  occupation: z.string({errorMap: () => ({ message: 'Required' })}),
  employerBusiness: z.string({errorMap: () => ({ message: 'Required' })}),
  yearsWithEmployer: z.number().int().optional().nullable(),
  emplCountryResCountryDetails: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
  businessDescription: z.string().max(256, { message: 'Max 256 characters' }).optional().nullable(),
  occupationDescription: z.string().optional().nullable(),
});

export const account_holder_details_schema = z.object({
  externalId: z.string({errorMap: () => ({ message: 'Required' })}),
  name: name_schema,
  email: z.string({errorMap: () => ({ message: 'Required' })}).email({message: 'Invalid'}),
  residenceAddress: address_schema,
  sameMailAddress: z.boolean({errorMap: () => ({ message: 'Required' })}),
  mailingAddress: z.any().optional().nullable(),
  countryOfBirth: z.string({errorMap: () => ({ message: 'Required' })}),
  dateOfBirth: z.string({errorMap: () => ({ message: 'Required' })}),
  maritalStatus: z.string({errorMap: () => ({ message: 'Required' })}),
  numDependents: z.number({errorMap: () => ({ message: 'Required' })}).int(),
  phones: z.array(phone_schema),
  identification: identification_schema,
  employmentType: z.enum(employment_type_values, { errorMap: () => ({ message: 'Required' }) }),
  employmentDetails: z.any().optional().nullable(),
  taxResidencies: z.array(tax_residency_schema).min(1, { message: 'Required' }),
  w8Ben: w8ben_schema.optional().nullable(),
  gender: z.string().optional().nullable(),
  isPEP: z.boolean().optional().nullable(),
  isControlPerson: z.boolean().optional().nullable(),
  authorizedToSignOnBehalfOfOwner: z.boolean().optional().nullable(),
  authorizedTrader: z.boolean().optional().nullable(),
  usTaxResident: z.boolean().optional().nullable(),
  ownershipPercentage: z.number().int().optional().nullable(),
  titles: z.array(z.object({
    value: z.string().optional().nullable(),
    code: z.string().optional().nullable()
  })).optional(),
}).superRefine((data, ctx) => {
  if (data.sameMailAddress === false) {
    const result = address_schema.safeParse(data.mailingAddress);
    if (!result.success) {
      result.error.issues.forEach(issue => {
        ctx.addIssue({
          ...issue,
          path: ['mailingAddress', ...issue.path]
        });
      });
    }
  }

  if (['EMPLOYED', 'SELFEMPLOYED'].includes(data.employmentType)) {
    if (data.employmentDetails) {
      const result = employment_details_schema.safeParse(data.employmentDetails);
      if (!result.success) {
        result.error.issues.forEach(issue => {
          ctx.addIssue({
            ...issue,
            path: ['employmentDetails', ...issue.path]
          });
        });
      }

      if (data.employmentType === 'SELFEMPLOYED') {
         if (!data.employmentDetails.businessDescription || data.employmentDetails.businessDescription.trim() === '') {
            ctx.addIssue({
               code: z.ZodIssueCode.custom,
               message: 'Required',
               path: ['employmentDetails', 'businessDescription']
            });
         }
      }
    }
  }
});

// Organization Account Schemas
export const organization_identification_schema = z.object({
  placeOfBusinessAddress: address_schema.optional().nullable(),
  mailingAddress: address_schema.optional().nullable(),
  phones: z.array(phone_schema).optional().nullable(),
  name: z.string({errorMap: () => ({ message: 'Required' })}),
  businessDescription: z.string({errorMap: () => ({ message: 'Required' })}),
  websiteAddress: z.string().optional().nullable(),
  identification: z.string({errorMap: () => ({ message: 'Required' })}),
  identificationCountry: z.string().optional().nullable(),
  formationCountry: z.string().optional().nullable(),
  formationState: z.string().optional().nullable(),
  sameMailAddress: z.boolean().optional().nullable(),
  translated: z.boolean().optional().nullable(),
});

export const organization_associated_entities_schema = z.object({
  associatedIndividuals: z.array(account_holder_details_schema).optional().nullable(),
  associatedEntities: z.array(z.any()).optional().nullable(),
});

export const organization_account_support_schema = z.object({
  businessDescription: z.string({errorMap: () => ({ message: 'Required' })}),
  ownersResideUS: z.boolean({errorMap: () => ({ message: 'Required' })}),
  type: z.string().optional().nullable(),
});

export const beneficial_owner_schema = z.object({
  fullName: z.string({errorMap: () => ({ message: 'Required' })}).trim().min(1, 'Required'),
  ownershipPercentage: z.number({errorMap: () => ({ message: 'Required' })}).min(25, { message: 'Must be 25% or greater' }).max(100, { message: 'Must be 100% or less' }),
  relationship: z.string().optional().nullable(),
});

export const ownership_intermediate_entity_schema = z.object({
  entityName: z.string({errorMap: () => ({ message: 'Required' })}).trim().min(1, 'Required'),
  ownershipPercentage: z.number().optional().nullable(),
  relationship: z.string().optional().nullable(),
  parentEntity: z.string().optional().nullable(),
});

export const ownership_trustee_schema = z.object({
  trustName: z.string({errorMap: () => ({ message: 'Required' })}).trim().min(1, 'Required'),
  trusteeName: z.string({errorMap: () => ({ message: 'Required' })}).trim().min(1, 'Required'),
  ownershipPercentage: z.number().optional().nullable(),
});

export const organization_beneficial_ownership_schema = z.object({
  hasBeneficialOwners: z.boolean({errorMap: () => ({ message: 'Required' })}),
  beneficialOwners: z.array(beneficial_owner_schema).optional().nullable(),
  intermediateEntities: z.array(ownership_intermediate_entity_schema).optional().nullable(),
  trustees: z.array(ownership_trustee_schema).optional().nullable(),
}).superRefine((data, ctx) => {
  if (data.hasBeneficialOwners && (!data.beneficialOwners || data.beneficialOwners.length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Add at least one beneficial owner',
      path: ['beneficialOwners'],
    });
  }
});

export const organization_schema = z.object({
  identifications: z.array(organization_identification_schema).optional().nullable(),
  accountSupport: organization_account_support_schema.optional().nullable(),
  associatedEntities: organization_associated_entities_schema.optional().nullable(),
  beneficialOwnership: organization_beneficial_ownership_schema.optional().nullable(),
  financialInformation: z.array(financial_information_schema).optional().nullable(),
  regulatoryInformation: z.array(regulatory_information_schema).optional().nullable(),
  accreditedInvestorInformation: z.any().optional().nullable(),
  regulatedMemberships: z.any().optional().nullable(),
})

// Individual Account Schemas
export const individual_applicant_schema = z.object({
  accountHolderDetails: z.array(account_holder_details_schema).optional().nullable(),
  financialInformation: z.array(financial_information_schema).optional().nullable(),
  regulatoryInformation: z.array(regulatory_information_schema).optional().nullable(),
});

// Joint Account Schemas
export const joint_holders_schema = z.object({
  firstHolderDetails: z.array(account_holder_details_schema).optional().nullable(),
  secondHolderDetails: z.array(account_holder_details_schema).optional().nullable(),
  financialInformation: z.array(financial_information_schema).optional().nullable(),
  regulatoryInformation: z.array(regulatory_information_schema).optional().nullable(),
  type: z.enum(['community', 'joint_tenants', 'tenants_common', 'tbe', 'au_joint_account']).optional().nullable(),
})

// Base Schemas
export const customer_schema = z.object({
  accountHolder: individual_applicant_schema.optional(),
  jointHolders: joint_holders_schema.optional(),
  organization: organization_schema.optional(),
  externalId: z.string({errorMap: () => ({ message: 'Required' })}),
  type: z.enum(['INDIVIDUAL', 'JOINT', 'ORG'], { message: 'Required' }),
  prefix: z.string({errorMap: () => ({ message: 'Required' })}).max(6, { message: 'Prefix must be less than 6 characters' }),
  email: z.string({errorMap: () => ({ message: 'Required' })}).email({ message: 'Invalid email address' }),
  legalResidenceCountry: z.string({errorMap: () => ({ message: 'Required' })}),
  mdStatusNonPro: z.boolean().optional().default(true),
  meetAmlStandard: z.string().optional().default('true'),
  directTradingAccess: z.boolean().optional().default(true),
}).refine((data) => {
  if (data.type === 'INDIVIDUAL' && !data.accountHolder) return false;
  if (data.type === 'JOINT' && !data.jointHolders) return false;
  if (data.type === 'ORG' && !data.organization) return false;
  return true;
}, {
  message: 'Customer information does not match account type',
});

export const account_schema = z.object({
  externalId: z.string({errorMap: () => ({ message: 'Required' })}),  
  margin: z.string({errorMap: () => ({ message: 'Required' })}),
  investmentObjectives: z.array(z.string()).min(1, { message: 'Required' }),
  tradingPermissions: z.array(trading_permission_schema).min(1, { message: 'Required' }),
  baseCurrency: z.string({errorMap: () => ({ message: 'Required' })}),
  tradingLimits: trading_limits_schema.optional().nullable(),
  multiCurrency: z.boolean().default(true),
  alias: z.string().optional().nullable(),
  feesTemplateName: z.string().optional().nullable(),
  capabilities: z.array(z.string()).optional().nullable()
});

export const user_schema = z.object({
  externalUserId: z.string({errorMap: () => ({ message: 'Required' })}),
  externalIndividualId: z.string().min(1, { message: 'Required' }),
  prefix: z.string({errorMap: () => ({ message: 'Required' })}).max(6, { message: 'Prefix must be less than 6 characters' }),
  userPrivileges: z.array(user_privilege_schema).optional().nullable(),
});

export const application_schema = z.object({
  customer: customer_schema,
  accounts: z.array(account_schema).optional().nullable(),
  users: z.array(user_schema).optional().nullable(),
  documents: z.array(ibkr_document_schema).optional().nullable(),
  additionalAccounts: z.array(add_additional_account_schema).optional().nullable(),
  inputLanguage: z.enum(['en', 'zh-Hans', 'ja', 'ru', 'fr', 'pt', 'es', 'it', 'ar-AE', 'de', 'he-IL', 'hu']).optional().nullable(),
  translation: z.boolean().optional().nullable(),
  paperAccount: z.boolean().optional().nullable(),
  masterAccountId: z.string().optional().nullable(),
  id: z.string().optional().nullable()
});
