export function safeTutorHref(href: string) {
  return /^#\/(?:lectures(?:\/[a-z\d_-]+(?:\.[a-z\d_-]+)*){0,3}(?:\?(?:line=l?\d+|pack=[a-f\d]{64}))?|practice(?:\/[a-z\d_-]+(?:\.[a-z\d_-]+)*){0,2}|mistakes|workshop(?:\/[a-z\d_-]+(?:\.[a-z\d_-]+)*){0,3})$/iu.test(href);
}
