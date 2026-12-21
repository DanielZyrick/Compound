export { cn } from "cn"

/**
 * A link inside a sentence: underlined, so it isn't told apart by colour alone
 * (WCAG 1.4.1). Links that stand on their own can go without the underline.
 */
export const inlineLink = "text-primary underline underline-offset-2 hover:no-underline"

/** A count with its word: "1 reading", "3 readings". `many` defaults to `one` plus "s". */
export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
