import { Fragment } from 'react';
import { parseCommentBody, tokenizeInline } from './commentFormat';

const Inline = ({ text }) =>
	tokenizeInline(text).map((token, index) =>
		token.type === 'link' ? (
			<a key={index} href={token.href} target="_blank" rel="noopener noreferrer">
				{token.value}
			</a>
		) : (
			<Fragment key={index}>{token.value}</Fragment>
		)
	);

// Renders the text of one ticket comment: paragraphs with space between them,
// bullet and numbered lists, and clickable links. Plain text in, React elements
// out (no HTML is ever injected).
const CommentBody = ({ body }) => {
	const blocks = parseCommentBody(body);
	return (
		<div className="requests-comments__body">
			{blocks.map((block, index) => {
				if (block.type === 'list') {
					const ListTag = block.ordered ? 'ol' : 'ul';
					return (
						<ListTag key={index} className="requests-comments__list">
							{block.items.map((item, itemIndex) => (
								<li key={itemIndex}>
									<Inline text={item} />
								</li>
							))}
						</ListTag>
					);
				}
				const className = block.label
					? 'requests-comments__paragraph requests-comments__paragraph--label'
					: 'requests-comments__paragraph';
				return (
					<p key={index} className={className}>
						{block.lines.map((line, lineIndex) => (
							<Fragment key={lineIndex}>
								{lineIndex > 0 && <br />}
								<Inline text={line} />
							</Fragment>
						))}
					</p>
				);
			})}
		</div>
	);
};

export default CommentBody;
