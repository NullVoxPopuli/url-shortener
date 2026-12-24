/**
 * The message from a JSON:API error document. Any other error is
 * internal: its text is for developers, so it goes to the console.
 */
export function messageFrom(error: unknown): string {
  const { errors } = (error ?? {}) as { errors?: Array<{ title?: string; detail?: string }> };
  const message = errors?.[0]?.detail ?? errors?.[0]?.title;

  if (message) return message;

  console.error(error);

  return 'Something went wrong. Try again.';
}
