// types/dayend.ts

export interface CashFigures { opening: number; receipts: number; payments: number; closing: number }
  export interface CashReconciliation { ledger: CashFigures; cashBook: CashFigures; difference: CashFigures; balanced: boolean }

  export interface DayendData {
    reconciliation?: CashReconciliation; // ES-963
    date: string;
    openingBalance: number;
    totalCredit: number;
    totalDebit: number;
    closingBalance: number;
    paymentVouchers?: number;
    receiptVouchers?: number;
    journalVouchers?: number;
    dayendFlag?: string;
    noWorkingDateSet?: boolean;
  }
  
  export interface DayendDisplayProps {
    label: string;
    value: string | number;
    isAmount?: boolean;
    isDate?: boolean;
    className?: string;
  }
  
  export interface DayendSummaryProps {
    data: DayendData;
    isProcessing?: boolean;
    onProcess?: () => void;
    onRefresh?: () => void;
    className?: string;
  }
  
  export interface UseDayendReturn {
    dayendData: DayendData;
    isProcessing: boolean;
    isLoading: boolean;
    error: string | null;
    processDayend: (nextWorkingDate?: string) => Promise<void>;
    refreshData: () => Promise<void>;
    formatAmount: (amount: number) => string;
    formatDate: (date: string) => string;
    initializeWorkingDate: (workingDate: string) => Promise<void>;
    isInitializing: boolean;
  }
