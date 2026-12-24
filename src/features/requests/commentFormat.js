// Pure helpers that turn the plain text of a ticket comment into blocks the
// UI can render: paragraphs, bullet or numbered lists and clickable links.
// Nothing here builds HTML. The component renders React elements, so a comment
// can never inject markup. Only http and https URLs become links.

const BULLET = /^\s*[-*\u2022]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;
const URL_PATTERN = /https?:\/\/[^\s<>"']+/g;
const TRAILING_PUNCTUATION = /[.,;:!?)\]}]+$/;

const listItemOf = (line) => {
	const bullet = BULLET.exec(line);
	if (bullet) return { ordered: false, text: bullet[1].trim() };
	const numbered = NUMBERED.exec(line);
	if (numbered) return { ordered: true, text: numbered[1].trim() };
	return null;
};

const finishParagraph = (blocks, lines) => {
	if (lines.length === 0) return;
	const block = { type: 'paragraph', lines: [...lines] };
	// A short line that ends with a colon introduces what follows ("Context:").
	if (lines.length === 1 && lines[0].trimEnd().endsWith(':')) block.label = true;
	blocks.push(block);
};

export const parseCommentBody = (body) => {
	const lines = String(body ?? '').replace(/\r\n?/g, '\n').split('\n');
	const blocks = [];
	let paragraph = [];
	let list = null;

	const flushParagraph = () => {
		finishParagraph(blocks, paragraph);
		paragraph = [];
	};
	const flushList = () => {
		if (list) blocks.push(list);
		list = null;
	};

	lines.forEach((rawLine) => {
		const line = rawLine.trimEnd();
		if (line.trim() === '') {
			flushParagraph();
			flushList();
			return;
		}
		const item = listItemOf(line);
		if (item) {
			flushParagraph();
			if (list && list.ordered !== item.ordered) flushList();
			if (!list) list = { type: 'list', ordered: item.ordered, items: [] };
			list.items.push(item.text);
			return;
		}
		flushList();
		paragraph.push(line.trim());
	});
	flushParagraph();
	flushList();
	return blocks;
};

export const tokenizeInline = (text) => {
	const source = String(text ?? '');
	const tokens = [];
	let cursor = 0;
	for (const match of source.matchAll(URL_PATTERN)) {
		const raw = match[0];
		const trailing = TRAILING_PUNCTUATION.exec(raw);
		const url = trailing ? raw.slice(0, raw.length - trailing[0].length) : raw;
		if (match.index > cursor) tokens.push({ type: 'text', value: source.slice(cursor, match.index) });
		tokens.push({ type: 'link', href: url, value: url });
		cursor = match.index + url.length;
	}
	if (cursor < source.length) tokens.push({ type: 'text', value: source.slice(cursor) });
	return tokens;
};
