/*
 * Which goal a page shows is written after the "?", and only the device looks
 * at it. The server hands out the same empty page for every goal.
 */
export const goalPath = (id: string) => `/plans/goal?id=${id}`;
export const editPath = (id: string) => `/plans/edit?id=${id}`;

/** Opens a page with a full load, so that nothing of the plans or the account before stays in memory. */
export const openFresh = (path: "/" | "/settings") => window.location.assign(path);
