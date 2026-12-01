import { redirect } from 'next/navigation'

export default async function GreetingsRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const params = await searchParams
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (Array.isArray(value)) value.forEach((entry) => query.append(key, entry))
    else if (value !== undefined) query.set(key, value)
  }
  const search = query.toString()
  redirect(`/en/greetings${search ? `?${search}` : ''}`)
}
