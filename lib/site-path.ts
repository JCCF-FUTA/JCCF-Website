/**
 * The page's path as visitors see it. When Vercel regenerates the home page in the background (ISR), the
 * server renders it as "/index", while the browser is on "/". Anything that renders differently on Home
 * (the Back button, the current menu item) must treat both as "/", or the server HTML and the browser
 * disagree and React throws a hydration error (#418).
 */
export function sitePath(pathname: string | null | undefined): string {
  if (!pathname || pathname === '/index' || pathname === '/index/') return '/';
  return pathname;
}
