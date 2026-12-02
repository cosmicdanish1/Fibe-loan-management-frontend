import React from 'react';
import MemberBalanceTransferForm from '../components/MemberBalanceTransferForm';
import { useMemberBalanceTransfer } from '../hook/useMemberBalanceTransfer';

const MemberBalanceTransfer: React.FC = () => {
  const props = useMemberBalanceTransfer();
  return <MemberBalanceTransferForm {...props} />;
};

export default MemberBalanceTransfer;
