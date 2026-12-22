
import TreasuryVoucherForm from '../components/TreasuryVoucherForm';

export default function ReceiptVoucherPage({ canEditDatetime = true, onSaved }) {
  return <TreasuryVoucherForm mode="in" canEditDatetime={canEditDatetime} onSaved={onSaved} />;
}