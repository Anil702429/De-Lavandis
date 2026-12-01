/**
 * A request path that's safe to write to logs: no query string, and customers' private
 * booking links (/manage/<secret>) blanked out.
 */
export function safePath(path: string) {
  return path.split(/[?#]/)[0].replace(/\/manage\/[^/]+/g, "/manage/[link]");
}
