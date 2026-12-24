import { describe, expect, it } from 'vitest';
import { parseCommentBody, tokenizeInline } from '../commentFormat';

describe('parseCommentBody', () => {
	it('splits paragraphs on blank lines and keeps single line breaks', () => {
		const blocks = parseCommentBody('First line\nsecond line\n\nNext paragraph');
		expect(blocks).toEqual([
			{ type: 'paragraph', lines: ['First line', 'second line'] },
			{ type: 'paragraph', lines: ['Next paragraph'] },
		]);
	});

	it('groups dash, star and bullet lines into one bullet list', () => {
		const blocks = parseCommentBody('Done:\n- one\n* two\n• three');
		expect(blocks).toEqual([
			{ type: 'paragraph', lines: ['Done:'], label: true },
			{ type: 'list', ordered: false, items: ['one', 'two', 'three'] },
		]);
	});

	it('groups numbered lines into an ordered list', () => {
		const blocks = parseCommentBody('1. first\n2) second');
		expect(blocks).toEqual([{ type: 'list', ordered: true, items: ['first', 'second'] }]);
	});

	it('marks a one line paragraph that ends with a colon as a label', () => {
		expect(parseCommentBody('Things to check')[0].label).toBeUndefined();
		expect(parseCommentBody('Things to check:')[0].label).toBe(true);
		expect(parseCommentBody('Two lines\nof text:')[0].label).toBeUndefined();
	});

	it('returns nothing for empty or blank text and handles Windows line breaks', () => {
		expect(parseCommentBody('')).toEqual([]);
		expect(parseCommentBody('  \n \n')).toEqual([]);
		expect(parseCommentBody('a\r\n\r\nb')).toHaveLength(2);
	});

	it('does not treat a dash inside a sentence as a list', () => {
		expect(parseCommentBody('well - maybe')).toEqual([{ type: 'paragraph', lines: ['well - maybe'] }]);
	});
});

describe('tokenizeInline', () => {
	it('turns http and https URLs into links and keeps the text around them', () => {
		expect(tokenizeInline('see https://example.com/a?b=1 now')).toEqual([
			{ type: 'text', value: 'see ' },
			{ type: 'link', href: 'https://example.com/a?b=1', value: 'https://example.com/a?b=1' },
			{ type: 'text', value: ' now' },
		]);
	});

	it('leaves trailing punctuation outside the link', () => {
		const tokens = tokenizeInline('(https://example.com/x).');
		expect(tokens[1]).toEqual({ type: 'link', href: 'https://example.com/x', value: 'https://example.com/x' });
		expect(tokens[2]).toEqual({ type: 'text', value: ').' });
	});

	it('never links other schemes', () => {
		expect(tokenizeInline('javascript:alert(1) and ftp://x.com')).toEqual([
			{ type: 'text', value: 'javascript:alert(1) and ftp://x.com' },
		]);
	});

	it('returns one text token when there is no URL', () => {
		expect(tokenizeInline('plain')).toEqual([{ type: 'text', value: 'plain' }]);
		expect(tokenizeInline('')).toEqual([]);
	});
});
