// interface/PassTransactionsInterfaces.ts

export interface TransactionEntry {
    key: string;
    id?: number;
    trNo: string;        // Tr. No
    voucherNo: string;   // Vchr No.
    memberNo: string;    // MB No.
    memberName: string;  // Name
    noOfAcc: string;     // No.Of Acc
    head: string;        // Head
    transType: string;   // Trans Type (e.g., Receipt/Payment)
    amount: number;      // Trans Amount
    vchrType: string;    // Vchr Typ
    chequeNo: string;    // Cheque No.
    chequeDate: string;  // Cheque Date
    chequeAmount: number; // Cheque Amount
    bankName: string;    // Bank Name
    passFlag: string;    // Pass Flag (Status)
    narration: string;   // Narration
    loanCaseNo?: string; // Internal mapping
    /** 'REAGREEMENT' for a loan re-agreement voucher (a receipt of NR interest + penalty, no payout). */
    kind?: 'VOUCHER' | 'REAGREEMENT' | 'EARLY_CLOSURE' | 'REPAYMENT';
    /** Full re-agreement summary (old vs new terms, amounts) when kind is REAGREEMENT. */
    reagreement?: any;
    /** The voucher's own total (the row's `amount` is the single line). */
    voucherAmount?: number;
    /** Every line of the voucher (head, name, Dr/Cr, amount) for the details view. */
    breakdown?: Array<{ srNo: string; code: string; headName?: string; name?: string; trNo?: string; transType?: string; accNo?: string; accType?: string; rp: string; amount: number }>;
}

/** ES-635: a voucher that was rejected in Pass Transactions (kept for the record). */
export interface RejectedVoucher {
    voucherNo: string;
    voucherType: string;
    voucherDate: string | null;
    amount: number;
    loanCaseNo: string;
    memberNo: string;
    description: string;
    rejectedBy: string;
    rejectedAt: string;
    reason: string;
    lineCount: number;
}

export interface PassTransactionsHookReturn {
    rejectedVouchers: RejectedVoucher[];
    rejectedLoading: boolean;
    loadRejected: () => Promise<void>;
    transactionData: TransactionEntry[];
    isLoading: boolean;
    /** Voucher numbers with a Pass/Reject request currently in flight (their buttons are disabled). */
    busyVouchers: string[];
    handleRefresh: () => void;
    handlePass: (voucherNo: string) => Promise<void>;
    handleDelete: (voucherNo: string, reason: string) => Promise<void>;
    handleExport: () => void;
    handleExit: () => void;
    /** Set after a re-agreement is passed, so the screen can show the result and the saved agreement. */
    reagreementResult: any | null;
    clearReagreementResult: () => void;
}
