import { CreateAccount, UpdateAccountByAccountID } from './account'

type ApplicationContext = {
  advisorCode: string | null
  providerId: string | null
  estimatedDeposit: number | null
  referrer: string | null
}

export async function persistApplication(accountId: string | null, application_json: Record<string, unknown>, context: ApplicationContext): Promise<string> {
  if (accountId) {
    await UpdateAccountByAccountID(accountId, {
      application_json,
      ...(context.estimatedDeposit !== null ? { estimated_deposit: context.estimatedDeposit } : {}),
      ...(context.referrer !== null ? { referrer: context.referrer } : {}),
    })
    return accountId
  }
  const created = await CreateAccount({
    ibkr_account_number: null, ibkr_username: null, temporal_email: null,
    application_json, advisor_code: context.advisorCode, master_account: null, date_sent_to_ibkr: null,
    estimated_deposit: context.estimatedDeposit, application_provider_id: context.providerId,
    management_type: null, referrer: context.referrer, emailed_credentials: false,
  })
  if (!created?.id) throw new Error('Account creation did not return an ID. Please retry.')
  return created.id
}
