import { Tag, Tooltip } from 'antd';
import {
	US_TARIFF_BADGE_LABEL,
	usTariffTooltip,
	getUsTariffRate,
} from '../utils/usTariff';

// Orange informational badge rendered next to a SKU when the product's `part`
// field matches a tariff-sensitive part label. Renders nothing otherwise.
const UsTariffBadge = ({ part, style }) => {
	const rate = getUsTariffRate(part);
	if (rate === null) return null;

	return (
		<Tooltip title={usTariffTooltip(rate)}>
			<Tag color="orange" style={{ margin: 0, ...style }}>
				{US_TARIFF_BADGE_LABEL}
			</Tag>
		</Tooltip>
	);
};

export default UsTariffBadge;
