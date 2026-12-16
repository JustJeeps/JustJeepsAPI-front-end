/**
 * The request drawer shows a spinner only while it has nothing to show yet.
 * Reloads after an upload, a delete or a comment keep the request on screen,
 * so the comment being typed is not unmounted and lost (REQ-177).
 * @param {{ loading: boolean, detail: object|null }} state
 * @returns {boolean}
 */
export const shouldShowDrawerSpinner = ({ loading, detail }) => Boolean(loading && !detail);
