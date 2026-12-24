import { tLabel } from '../../../../../i18n';
// utils.ts
export const formatDate = (date: string): string => {
    if (!date) return '';
    const d = new Date(date);
    return d.toLocaleDateString('en-GB'); // DD/MM/YYYY format
  };
  
  export const formatCurrency = (amount: string | number): string => {
    if (!amount) return '';
    const num = typeof amount === 'string' ? parseFloat(amount) : amount;
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 0
    }).format(num);
  };
  
  export const calculateMaturityAmount = (
    amount: string,
    rate: string,
    period: string,
    unit: string
  ): string => {
    const principal = parseFloat(amount) || 0;
    const annualRate = parseFloat(rate) || 0;
    const periodValue = parseFloat(period) || 0;
  
    if (principal === 0 || annualRate === 0 || periodValue === 0) return '';
  
    let timeInYears = periodValue;
    switch (unit.toLowerCase()) {
      case 'months':
        timeInYears = periodValue / 12;
        break;
      case 'days':
        timeInYears = periodValue / 365;
        break;
    }
  
    // Simple interest calculation: A = P(1 + rt)
    const maturityAmount = principal * (1 + (annualRate / 100) * timeInYears);
    return maturityAmount.toFixed(2);
  };
  
  export const generateUniqueId = (): number => {
    return Date.now() + Math.random();
  };
  
  export const validateRequired = (value: string): boolean => {
    return value.trim().length > 0;
  };
  
  export const validateNumber = (value: string): boolean => {
    return !isNaN(Number(value)) && Number(value) >= 0;
  };
  
  export const validateDate = (dateString: string): boolean => {
    const date = new Date(dateString);
    return date instanceof Date && !isNaN(date.getTime());
  };
  
  export const getRelationOptions = () => [
    { value: 'spouse', label: tLabel('Spouse') },
    { value: 'son', label: tLabel('Son') },
    { value: 'daughter', label: tLabel('Daughter') },
    { value: 'father', label: tLabel('Father') },
    { value: 'mother', label: tLabel('Mother') },
    { value: 'brother', label: tLabel('Brother') },
    { value: 'sister', label: tLabel('Sister') },
    { value: 'other', label: tLabel('Other') }
  ];
  
  export const getLoanTypeOptions = () => [
    { value: 'ALN', label: 'EMERGENCY LOAN' },
    { value: 'ELN', label: 'LOAN AGAINST RD' },
    { value: 'RLN', label: 'REGULAR LOAN' }
  ];
  
  export const getUnitOptions = () => [
    { value: 'years', label: tLabel('Years') },
    { value: 'months', label: tLabel('Months') },
    { value: 'days', label: tLabel('Days') }
  ];
  
  export const classNames = (...classes: (string | undefined | null | false)[]): string => {
    return classes.filter(Boolean).join(' ');
  };

/**
 * ES-1243: the Loan Amount pre-filled for a Regular / Emergency loan - the room left under the loan type's Max Amount
 * (Business Rules card) after the member's existing outstanding of that type. Never negative; '' when there is no usable limit.
 */
export const defaultLoanAmountFromEligibility = (
  status?: { maxLimit?: number | string | null; existingOutstanding?: number | string | null } | null,
): string => {
  const max = Number(status?.maxLimit);
  if (!Number.isFinite(max) || max <= 0) return '';
  const used = Number(status?.existingOutstanding);
  const room = Math.floor(max - (Number.isFinite(used) && used > 0 ? used : 0));
  return room > 0 ? String(room) : '';
};
