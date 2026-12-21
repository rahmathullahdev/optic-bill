/** A page's searchParams prop, as Next.js passes it to a server page. */
export type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * The page's search params as URLSearchParams, the same shape useSearchParams() gives in the browser, so one parse
 * function can read the URL state on the server and in the client component.
 */
export async function readSearchParams(searchParams: PageSearchParams): Promise<URLSearchParams> {
  const out = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (Array.isArray(value)) value.forEach((v) => out.append(key, v));
    else if (value !== undefined) out.append(key, value);
  }
  return out;
}
