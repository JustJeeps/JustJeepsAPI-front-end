import { describe, it, expect } from 'vitest';
import { shouldShowDrawerSpinner } from '../drawerLoading';

// REQ-177 (David, 2026-11-05): adding an image to a request wiped the comment
// being typed. The drawer swapped its whole body for a spinner on every
// reload (after an upload, a delete or a comment), which unmounted the comment
// box and lost its draft. The spinner is only for the first load now.

describe('shouldShowDrawerSpinner', () => {
	it('shows the spinner while the first load is running', () => {
		expect(shouldShowDrawerSpinner({ loading: true, detail: null })).toBe(true);
	});

	it('keeps the request on screen while it reloads after an upload or a comment', () => {
		expect(shouldShowDrawerSpinner({ loading: true, detail: { id: 177 } })).toBe(false);
	});

	it('hides the spinner when nothing is loading', () => {
		expect(shouldShowDrawerSpinner({ loading: false, detail: null })).toBe(false);
		expect(shouldShowDrawerSpinner({ loading: false, detail: { id: 177 } })).toBe(false);
	});
});
