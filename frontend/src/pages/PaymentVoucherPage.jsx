import TreasuryVoucherForm from '../components/TreasuryVoucherForm';

export default function PaymentVoucherPage({ canEditDatetime = true, onSaved }) {
  return <TreasuryVoucherForm mode="out" canEditDatetime={canEditDatetime} onSaved={onSaved} />;
}