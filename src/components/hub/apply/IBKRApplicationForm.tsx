'use client'
import { ReadApplicationReferences } from '@/utils/clients/read-batches'

import React, { useEffect, useRef, useState } from 'react'
import { FieldErrors, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useSearchParams } from 'next/navigation'
import { Form } from '@/components/ui/form'
import { application_schema } from '@/lib/clients/schemas/application'
import { Application } from '@/lib/clients/application';
import { toast } from '@/hooks/use-toast'
import PersonalInfoStep from './PersonalInfoStep'
import { persistApplication } from '@/utils/clients/application-persistence'
import DocumentsStep from './DocumentsStep'
import AccountTypeStep from './AccountTypeStep'
import { Button } from '@/components/ui/button'
import ApplicationSuccess from './ApplicationSuccess'
import { useTranslationProvider } from '@/utils/providers/TranslationProvider'
import FinancialInfoStep from './FinancialInfoStep'
import RegulatoryInfoStep from './RegulatoryInfoStep'
import AgreementsStep from './AgreementsStep'
import { getApplicationDefaults } from '@/utils/clients/application'
import { sanitizeApplication, buildApplicationJsonForStorage } from '@/utils/clients/application-preparation'
import ProgressMeter from './ProgressMeter'
import { BusinessAndOccupation, FinancialRange, FormDetails } from '@/lib/clients/account'
import { ReconcileApplicationContacts, CreateContactScreening, ReadContactDocuments, ReadContactScreenings, UploadContactDocument } from '@/utils/clients/contact'
import { getCanonicalDocumentCategory } from '@/lib/clients/documents'
import { Loader2 } from 'lucide-react'
import Confetti from '@/components/ui/confetti'
import { createApplicationSyncQueue } from '@/utils/clients/application-sync-queue'
import { applicationSyncFailure, ApplicationSyncError, ApplicationSyncFailure, ApplicationSyncOperation } from '@/utils/clients/application-sync-feedback'

export enum FormStep {
  ACCOUNT_TYPE = 0,
  PERSONAL_INFO = 1,
  FINANCIAL_INFO = 2,
  REGULATORY_INFO = 3,
  DOCUMENTS = 4,
  AGREEMENTS = 5,
  SUCCESS = 6,
}

type PrefetchedData = {
  financialRangesResult: any;
  businessResult: any;
  agreementsResult: any;
};

type Props = {
  prefetchedData?: PrefetchedData | null;
};

type LinkedContact = {
  name: string;
  contact_id: string;
  type: 'company' | 'person';
  externalId?: string | null;
  entityId?: string | null;
};

const sendClientLog = async (
  event: string,
  payload: Record<string, unknown>,
  severity: 'INFO' | 'WARNING' | 'ERROR' = 'WARNING',
) => {
  // Routine step progress is already represented by the confirmed account
  // save. Avoid three extra browser/server round trips per successful step.
  if (severity === 'INFO') return;
  try {
    await fetch('/api/client-logs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: 'IBKRApplicationForm',
        event,
        severity,
        timestamp: new Date().toISOString(),
        payload,
      }),
    });
  } catch (error) {
    // Local fallback in case the log endpoint fails.
    console.error('Failed to send client log', error);
  }
};

const flattenValidationErrors = (errors: FieldErrors<Application>) => {
  const collected: { field: string; message: string; type?: string }[] = [];

  const walk = (node: unknown, path: string) => {
    if (!node || typeof node !== 'object') return;

    const nodeAsRecord = node as Record<string, unknown>;
    const message = typeof nodeAsRecord.message === 'string' ? nodeAsRecord.message : null;
    const type = typeof nodeAsRecord.type === 'string' ? nodeAsRecord.type : undefined;

    if (message || type) {
      collected.push({
        field: path || 'form',
        message: message ?? 'Validation error',
        type,
      });
    }

    if (Array.isArray(node)) {
      node.forEach((item, index) => {
        walk(item, path ? `${path}.${index}` : String(index));
      });
      return;
    }

    Object.entries(nodeAsRecord).forEach(([key, value]) => {
      if (key === 'ref' || key === 'message' || key === 'type') return;
      walk(value, path ? `${path}.${key}` : key);
    });
  };

  walk(errors as unknown, '');
  return collected;
};

const redactFormValuesForLogs = (values: Application) => ({
  customerType: values.customer?.type,
  documentCount: values.documents?.length || 0,
  uploadCount: (values.documents || []).filter(document => document?.attachedFile && document?.payload).length,
});

async function ensureContactScreenings(linkedContacts: LinkedContact[]) {
  for (const linkedContact of linkedContacts) {
    const screenings = await ReadContactScreenings(linkedContact.contact_id);
    if (!screenings || screenings.length === 0) {
      await CreateContactScreening(linkedContact.contact_id);
    }
  }
}

async function ensureContactDocuments(
  accountIdForDocuments: string,
  values: Application,
  linkedContacts: LinkedContact[]
) {
  const documents = values.documents || [];
  // Reuse one saved-file inventory per holder for this attempt only. Update it
  // after confirmed uploads so repeated files do not trigger extra reads/writes.
  const holderChecksums = new Map<string, Set<string>>();

  for (const document of documents) {
    if (!document?.attachedFile || !document?.payload) continue;
    const signers = document.signedBy || [];
    if (signers.length === 0) throw new Error('An uploaded document has no confirmed signer. Review the document before submitting.');

    const category = getCanonicalDocumentCategory(document.formNumber === 5001
      ? 'Tax'
      : document.formNumber === 8001
        ? 'Proof of Identity'
        : 'Proof of Address')

    const type = document.formNumber === 5001
      ? 'W8 Form'
      : document.formNumber === 8001
        ? (document.proofOfIdentityType || 'Document')
        : (document.proofOfAddressType || 'Document');

    for (const signerName of signers) {
      const sameName = (name: string) => name.trim().replace(/\s+/g, ' ') === signerName.trim().replace(/\s+/g, ' ');
      const candidates = document.externalIndividualId
        ? linkedContacts.filter(contact => contact.externalId === document.externalIndividualId && sameName(contact.name))
        : linkedContacts.filter(contact => sameName(contact.name));
      if (candidates.length !== 1) throw new Error('A document signer cannot be resolved to one saved holder. Please review the document and retry.');
      const contactId = candidates[0].contact_id;

      let checksums = holderChecksums.get(contactId);
      if (!checksums) {
        const existing = await ReadContactDocuments(contactId);
        checksums = new Set<string>((existing?.documents || []).map(doc => doc.sha1_checksum).filter(Boolean));
        holderChecksums.set(contactId, checksums);
      }
      const checksum = document.attachedFile.sha1Checksum;
      if (checksum && checksums.has(checksum)) continue;

      await UploadContactDocument(
        accountIdForDocuments,
        contactId,
        document.attachedFile.fileName ?? '',
        document.attachedFile.fileLength ?? 0,
        document.attachedFile.sha1Checksum ?? '',
        document.payload?.mimeType || '',
        document.payload?.data || '',
        category,
        type,
        'en',
        (document as any).issuedDate || '',
        (document as any).expiryDate || '',
        null,
      );
      if (checksum) checksums.add(checksum);
    }
  }
}


const IBKRApplicationForm = ({ prefetchedData = null }: Props) => {

  const { t } = useTranslationProvider();
  const searchParams = useSearchParams();
  const advisorCode = searchParams.get('ad')
  const providerId = searchParams.get('provider_id') || searchParams.get('provider') || searchParams.get('application_provider') || searchParams.get('id')
  const applicationProviderId = providerId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(providerId) ? providerId : null

  const [currentStep, setCurrentStep] = useState<FormStep>(FormStep.ACCOUNT_TYPE);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'auto' }); }, [currentStep]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const advancing = useRef(false);
  const persistedAccount = useRef<string | null>(null);
  const syncQueue = useRef(createApplicationSyncQueue());
  const syncGeneration = useRef(0);
  const mounted = useRef(true);
  const [contactSync, setContactSync] = useState<'pending' | 'ready' | 'failed'>('pending');
  const [syncFailure, setSyncFailure] = useState<ApplicationSyncFailure | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [accountId, setAccountId] = useState<string | null>(null);

  const [financialRanges, setFinancialRanges] = useState<FinancialRange[]>([]);
  const [businessAndOccupations, setBusinessAndOccupations] = useState<BusinessAndOccupation[]>([]);
  const [estimatedDeposit, setEstimatedDeposit] = useState<number | null>(null);
  const [estimatedDepositError, setEstimatedDepositError] = useState<string | null>(null);
  const [referrer, setReferrer] = useState<string | null>(null);

  const [agreementForms, setAgreementForms] = useState<FormDetails[] | null>(null);
  const [userSignature, setUserSignature] = useState<string | null>(null);

  const agreementFormNumbers = [
    '3230', '3024', '4070', '3044', '3089', '4304', '4404', '5013', '5001', '4024', '9130', '3074', '3203',
    '3070', '3094', '3071', '4587', '2192', '2191', '3077', '4399', '4684', '2109', '4016', '4289',
  ];

  const form = useForm<Application>({
    resolver: zodResolver(application_schema),
    defaultValues: getApplicationDefaults(application_schema),
    mode: 'onChange',
    shouldUnregister: false,
  });


  useEffect(() => {
    const fetchData = async () => {
      try {
        const bootstrap = prefetchedData
          ? prefetchedData
          : await ReadApplicationReferences(agreementFormNumbers);

        setFinancialRanges(bootstrap.financialRangesResult?.jsonData ?? []);
        setAgreementForms(bootstrap.agreementsResult?.formDetails ?? null);
        setBusinessAndOccupations(bootstrap.businessResult?.jsonData ?? []);

      } catch {
        toast({ title: 'Error', description: 'Failed to load financial ranges, business and occupations, and agreements.', variant: 'destructive' });
      }
    };
    fetchData();
  }, [prefetchedData]);

  function queueReconciliation(values: Application, id: string, finalize: boolean) {
    const snapshot = structuredClone({ ...values, documents: [] }) as Application;
    snapshot.documents = (values.documents || []).map(document => {
      if (!document) return document;
      const { payload, ...metadata } = document;
      return { ...structuredClone(metadata), payload: payload ? { ...payload } : payload };
    });
    const generation = ++syncGeneration.current;
    setContactSync('pending');
    setSyncFailure(null);
    return syncQueue.current.enqueue(async () => {
      let operation: ApplicationSyncOperation = 'contacts_and_links';
      try {
        const linked = await ReconcileApplicationContacts(id, snapshot);
        // A newer confirmed save owns the next document attempt. Never upload
        // files from an obsolete snapshot against a newer saved application.
        if (!finalize && generation !== syncGeneration.current) return linked;
        // Screening stays at finalization, after financial/regulatory inputs
        // are complete; earlier steps must not freeze an incomplete risk score.
        if (finalize) {
          operation = 'screenings';
          await ensureContactScreenings(linked);
        }
        operation = 'documents';
        await ensureContactDocuments(id, snapshot, linked);
        if (mounted.current && generation === syncGeneration.current) setContactSync('ready');
        return linked;
      } catch (error) {
        const failure = applicationSyncFailure(error, operation);
        if (mounted.current && generation === syncGeneration.current) {
          setContactSync('failed');
          setSyncFailure(failure);
          if (!finalize) toast({ title: t('forms.application_sync.title'),
            description: t(`forms.application_sync.${failure.kind}`), variant: 'destructive' });
        }
        const context = { accountId: id, customerType: snapshot.customer.type, operation,
          failureKind: failure.kind, requestId: failure.requestId };
        console.error('Application reconciliation failed', context);
        await sendClientLog('application_reconciliation_failed', context, 'ERROR');
        throw new ApplicationSyncError(failure);
      }
    });
  }

  const handlePreviousStep = () => {
    const prev = currentStep - 1;
    if (prev === FormStep.ACCOUNT_TYPE && persistedAccount.current) return;
    setCurrentStep(prev as FormStep);
  };

  const handleNextStep = async () => {
    if (advancing.current) return;
    advancing.current = true;
    setIsSaving(true);
    try {
      await advanceStep();
    } finally {
      advancing.current = false;
      setIsSaving(false);
    }
  };

  async function advanceStep() {
    let isValid = true;
    let validatedFieldsLog: string[] = [];
    const currentValues = form.getValues();
    void sendClientLog(
      'form_step_attempt',
      {
        step: FormStep[currentStep],
        currentStep,
        estimatedDeposit,
        estimatedDepositError,
        applicationValues: redactFormValuesForLogs(currentValues),
      },
      'INFO',
    );

    if (currentStep === FormStep.ACCOUNT_TYPE) {
      validatedFieldsLog = ['customer.type'];
      isValid = await form.trigger('customer.type');
    }

    if (
      currentStep === FormStep.PERSONAL_INFO ||
      currentStep === FormStep.FINANCIAL_INFO ||
      currentStep === FormStep.REGULATORY_INFO ||
      currentStep === FormStep.AGREEMENTS
    ) {
      const accountType = form.getValues('customer.type');
      let fieldsToValidate: any[] = [];

      if (currentStep === FormStep.PERSONAL_INFO) {
        fieldsToValidate = [
          'customer.email',
          'customer.prefix',
          'customer.externalId',
          'customer.legalResidenceCountry',
          'accounts.0.margin',
          'accounts.0.externalId',
          'users'
        ];

        if (accountType === 'INDIVIDUAL') {
          fieldsToValidate.push('customer.accountHolder.accountHolderDetails');
        } else if (accountType === 'JOINT') {
          fieldsToValidate.push('customer.jointHolders.firstHolderDetails');
          fieldsToValidate.push('customer.jointHolders.secondHolderDetails');
          fieldsToValidate.push('customer.jointHolders.type');
        } else if (accountType === 'ORG') {
          fieldsToValidate.push('customer.organization.identifications');
          fieldsToValidate.push('customer.organization.accountSupport');
          fieldsToValidate.push('customer.organization.associatedEntities');
          fieldsToValidate.push('customer.organization.beneficialOwnership');
        }
      } else if (currentStep === FormStep.FINANCIAL_INFO) {
        fieldsToValidate = [
          'accounts.0.baseCurrency',
          'accounts.0.tradingPermissions',
          'accounts.0.investmentObjectives'
        ];

        if (accountType === 'INDIVIDUAL') {
          fieldsToValidate.push('customer.accountHolder.financialInformation');
        } else if (accountType === 'JOINT') {
          fieldsToValidate.push('customer.jointHolders.financialInformation');
        } else if (accountType === 'ORG') {
          fieldsToValidate.push('customer.organization.financialInformation');
        }
      } else if (currentStep === FormStep.REGULATORY_INFO) {
        if (accountType === 'INDIVIDUAL') {
          fieldsToValidate.push('customer.accountHolder.regulatoryInformation');
        } else if (accountType === 'JOINT') {
          fieldsToValidate.push('customer.jointHolders.regulatoryInformation');
        } else if (accountType === 'ORG') {
          fieldsToValidate.push('customer.organization.regulatoryInformation');
        }
      }

      if (fieldsToValidate.length > 0) {
        validatedFieldsLog = fieldsToValidate;
        isValid = await form.trigger(fieldsToValidate);
      } else if (currentStep === FormStep.AGREEMENTS) {
        isValid = true;
      }

      if (currentStep === FormStep.FINANCIAL_INFO) {
        if (estimatedDeposit === null || estimatedDeposit === undefined) {
          setEstimatedDepositError('Required');
          isValid = false;
        } else {
          setEstimatedDepositError(null);
        }
      }
    }

    if (!isValid) {
      const validationErrors = flattenValidationErrors(form.formState.errors);
      const currentValues = form.getValues();

      void sendClientLog(
        'form_validation_failed',
        {
          step: FormStep[currentStep],
          currentStep,
          validatedFields: validatedFieldsLog,
          validationErrors,
          estimatedDeposit,
          estimatedDepositError,
          applicationValues: redactFormValuesForLogs(currentValues),
        },
        'WARNING',
      );

      toast({
        title: t('forms.form_errors_title'),
        description: t('forms.form_errors_description'),
        variant: 'destructive'
      });
      return;
    }

    void sendClientLog(
      'form_step_validation_passed',
      {
        step: FormStep[currentStep],
        currentStep,
        validatedFields: validatedFieldsLog,
        applicationValues: redactFormValuesForLogs(form.getValues()),
      },
      'INFO',
    );

    if (currentStep === FormStep.ACCOUNT_TYPE) {
      const next = currentStep + 1;
      setCurrentStep(next as FormStep);
      return;
    }

    if (currentStep === FormStep.AGREEMENTS) {
      try {
        setIsSubmitting(true);
        await saveProgress({ finalizeApplication: true });
        void sendClientLog(
          'form_submission_success',
          {
            step: FormStep[currentStep],
            currentStep,
            applicationValues: redactFormValuesForLogs(form.getValues()),
          },
          'INFO',
        );
        toast({
          title: "Application Submitted",
          description: "Your IBKR application has been successfully submitted.",
          variant: "success"
        });
        setCurrentStep(FormStep.SUCCESS);
        setAccountId(null);
      } catch (error) {
        void sendClientLog(
          'form_submission_failed',
          {
            step: FormStep[currentStep],
            currentStep,
            error: error instanceof Error ? error.message : String(error),
            applicationValues: redactFormValuesForLogs(form.getValues()),
          },
          'ERROR',
        );
        toast({
          title: "Submission Failed",
          description: error instanceof ApplicationSyncError ? t(`forms.application_sync.${error.failure.kind}`)
            : error instanceof Error ? error.message : 'There was an error submitting your application. Please try again.',
          variant: "destructive"
        });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    try {
      await saveProgress();
      void sendClientLog(
        'form_step_save_success',
        {
          step: FormStep[currentStep],
          currentStep,
          nextStep: FormStep[currentStep + 1],
          applicationValues: redactFormValuesForLogs(form.getValues()),
        },
        'INFO',
      );
      const next = currentStep + 1;
      setCurrentStep(next as FormStep);
      toast({
        title: 'Saved',
        description: 'Progress saved.',
        variant: 'success'
      });
    } catch (error) {
      void sendClientLog(
        'form_step_save_failed',
        {
          step: FormStep[currentStep],
          currentStep,
          error: error instanceof Error ? error.message : String(error),
          applicationValues: redactFormValuesForLogs(form.getValues()),
        },
        'ERROR',
      );
      toast({
        title: 'Error',
        description: error instanceof Error ? error.message : 'Failed to save progress.',
        variant: 'destructive'
      });
    }
  }

  async function saveProgress(
    options: { finalizeApplication?: boolean } = {},
  ): Promise<{ persistedAccountId: string; linkedContacts: LinkedContact[] }> {
    const finalizeApplication = options.finalizeApplication === true;
    const sanitizedValues = sanitizeApplication(form.getValues());
    const storageValues = buildApplicationJsonForStorage(sanitizedValues);
    const persistedAccountId = await persistApplication(persistedAccount.current, storageValues, {
      advisorCode, providerId: applicationProviderId, estimatedDeposit, referrer,
    });
    persistedAccount.current = persistedAccountId;
    setAccountId(persistedAccountId);
    const attempt = queueReconciliation(sanitizedValues, persistedAccountId, finalizeApplication);
    let linkedContacts: LinkedContact[] = [];
    if (finalizeApplication) linkedContacts = await attempt;
    else void attempt.catch(() => undefined);
    return { persistedAccountId, linkedContacts };
  }

  if (currentStep === FormStep.SUCCESS) {
    const documents = form.getValues('documents') || [];
    const uploadedDocs = documents.filter(d => d && d.formNumber !== 5001);
    const documentsUploaded = uploadedDocs.length > 0;
    return (
      <>
        <Confetti
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 h-full w-full"
          options={{
            particleCount: 120,
            spread: 70,
            origin: { x: 0.5, y: 0.6 },
            disableForReducedMotion: true,
          }}
        />
        <ApplicationSuccess documentsUploaded={documentsUploaded} />
      </>
    );
  }

  return (
    <div className="flex flex-col justify-center items-center my-8 sm:my-14 gap-6 px-4 sm:px-6">
      <div className="text-center">
        <h1 className="text-3xl font-bold ">{t('apply.account.header.title')}</h1>
        <p className="text-lg">{t('apply.account.header.description')}</p>
      </div>
      <ProgressMeter currentStep={currentStep} />
      <div className="w-full min-w-0 max-w-4xl application-form">
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(
              () => handleNextStep(),
              (errors) => {
                void sendClientLog(
                  'form_submit_blocked_by_validation',
                  {
                    step: FormStep[currentStep],
                    currentStep,
                    validationErrors: flattenValidationErrors(errors),
                    applicationValues: redactFormValuesForLogs(form.getValues()),
                  },
                  'WARNING',
                );
              },
            )}
            className="space-y-8"
          >
            {currentStep === FormStep.ACCOUNT_TYPE && (
              <>
                <AccountTypeStep form={form} />
                <div className="flex flex-wrap justify-between gap-3">
                  <div></div>
                  <Button
                    type="button"
                    onClick={handleNextStep}
                    className="bg-primary text-background hover:bg-primary/90"
                  >
                    Next
                  </Button>
                </div>
              </>
            )}
            {currentStep === FormStep.PERSONAL_INFO && (
              <>
                <PersonalInfoStep form={form} businessAndOccupations={businessAndOccupations} referrer={referrer} setReferrer={setReferrer} />
                <div className="flex flex-wrap justify-between gap-3">
                  <Button type="button" variant="outline" onClick={handlePreviousStep} disabled={isSaving || Boolean(persistedAccount.current)}>Previous</Button>
                  <Button type="button" onClick={handleNextStep} disabled={isSaving} className="bg-primary text-background hover:bg-primary/90">Next</Button>
                </div>
              </>
            )}

            {currentStep === FormStep.FINANCIAL_INFO && (
              <div className="space-y-8">
                <FinancialInfoStep
                  form={form}
                  setEstimatedDeposit={(val) => {
                    setEstimatedDeposit(val);
                    if (val !== null) setEstimatedDepositError(null);
                  }}
                  estimatedDeposit={estimatedDeposit}
                  financialRanges={financialRanges}
                  estimatedDepositError={estimatedDepositError}
                />
                <div className="flex flex-wrap justify-between gap-3">
                  <Button type="button" variant="outline" onClick={handlePreviousStep} disabled={isSaving}>Previous</Button>
                  <Button type="button" onClick={handleNextStep} disabled={isSaving} className="bg-primary text-background hover:bg-primary/90">Next</Button>
                </div>
              </div>
            )}

            {currentStep === FormStep.REGULATORY_INFO && (
              <div className="space-y-8">
                <RegulatoryInfoStep form={form} />
                <div className="flex flex-wrap justify-between gap-3">
                  <Button type="button" variant="outline" onClick={handlePreviousStep} disabled={isSaving}>Previous</Button>
                  <Button
                    type="button"
                    onClick={handleNextStep}
                    disabled={isSaving}
                    className="bg-primary text-background hover:bg-primary/90"
                  >
                    {isSaving ? (
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Saving...
                      </span>
                    ) : 'Next'}
                  </Button>
                </div>
              </div>
            )}

            {currentStep === FormStep.DOCUMENTS && (
              <>
                <DocumentsStep form={form} accountId={accountId} contactSync={contactSync} syncFailure={syncFailure}
                  onReviewPersonalInfo={() => setCurrentStep(FormStep.PERSONAL_INFO)}
                  onRetryContacts={() => {
                    if (!persistedAccount.current) return;
                    const values = sanitizeApplication(form.getValues());
                    void queueReconciliation(values, persistedAccount.current, false).catch(() => undefined);
                  }} />
                <div className="flex flex-wrap justify-between gap-3">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handlePreviousStep}
                    disabled={isSaving}
                  >
                    Previous
                  </Button>
                  <Button type="button" onClick={handleNextStep} disabled={isSaving} className="bg-primary text-background hover:bg-primary/90">
                    Next
                  </Button>
                </div>
              </>
            )}

            {currentStep === FormStep.AGREEMENTS && (
              <AgreementsStep
                form={form}
                forms={agreementForms}
                userSignature={userSignature}
                onSignatureChange={setUserSignature}
                onPrevious={handlePreviousStep}
                onNext={form.handleSubmit(() => handleNextStep())}
                isSubmitting={isSubmitting}
              />
            )}
          </form>
        </Form>
      </div>
    </div>
  );

}

export default IBKRApplicationForm;
