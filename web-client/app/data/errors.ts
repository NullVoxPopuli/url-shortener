/**
 * The message about one attribute, for a form to show on its field.
 */
export function messageFor(error: unknown, attribute: string): string | null {
  const { errors } = (error ?? {}) as {
    errors?: Array<{ detail?: string; source?: { pointer?: string } }>;
  };
  const pointer = `/data/attributes/${attribute}`;

  return errors?.find(({ source }) => source?.pointer === pointer)?.detail ?? null;
}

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
