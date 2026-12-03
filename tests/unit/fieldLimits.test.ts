import { describe, it, expect } from 'vitest';
import {
  MAX_AMOUNT, NUMBER_LIMITS, TEXT_LIMITS, sanitizeNumberText, validateNumberText, amountError, percentError, wholeError,
  businessDateBounds, isRealDate, validateDate, validateDateRange, validateMonthYear, formatIndian, clampText,
} from '../../src/utils/fieldLimits';

// ES-469 / ES-474 / ES-475: the one table of limits and the pure checks behind every shared input.

describe('field limit table', () => {
  it('matches the backend rules', () => {
    expect(MAX_AMOUNT).toBe(999_999_999.99);
    expect(NUMBER_LIMITS.amount).toMatchObject({ min: 0, max: 999_999_999.99, decimals: 2 });
    expect(NUMBER_LIMITS.percent).toMatchObject({ min: 0, max: 100, decimals: 2 });
    expect(NUMBER_LIMITS.installments).toMatchObject({ min: 1, max: 600, decimals: 0 });
  });
  it('holds the database column sizes named in ES-474', () => {
    expect(TEXT_LIMITS.narration).toBe(100);
    expect(TEXT_LIMITS.formNo).toBe(10);
    expect(TEXT_LIMITS.purpose).toBe(50);
    expect(TEXT_LIMITS.title).toBe(200);
    expect(TEXT_LIMITS.bankName).toBeLessThanOrEqual(100);
  });
});

describe('sanitizeNumberText (typed or pasted)', () => {
  it('drops letters and symbols', () => expect(sanitizeNumberText('12abc34', 2)).toBe('1234'));
  it('keeps one decimal point only', () => expect(sanitizeNumberText('1.2.3', 2)).toBe('1.23'));
  it('cuts to two decimals', () => expect(sanitizeNumberText('10.12345', 2)).toBe('10.12'));
  it('removes commas and spaces from a pasted amount', () => expect(sanitizeNumberText(' 1,00,000.50 ', 2)).toBe('100000.50'));
  it('removes a minus sign (no negatives)', () => expect(sanitizeNumberText('-500', 2)).toBe('500'));
  it('whole numbers lose the decimal point', () => expect(sanitizeNumberText('12.5', 0)).toBe('125'));
  it('words never get in', () => expect(sanitizeNumberText('one lakh', 2)).toBe(''));
});

describe('validateNumberText', () => {
  it('empty is fine unless required', () => {
    expect(amountError('')).toBeNull();
    expect(amountError('', 'Amount', { required: true })).toBe('Amount is required.');
  });
  it('3 decimals is refused', () => expect(amountError('10.123')).toMatch(/at most 2 decimal places/));
  it('over the maximum says the limit in Indian grouping', () => {
    expect(amountError('1000000000')).toBe('Amount cannot be more than 99,99,99,999.99.');
    expect(amountError('999999999.99')).toBeNull();
  });
  it('positive refuses 0', () => expect(amountError('0', 'Sanction amount', { positive: true })).toBe('Sanction amount must be more than 0.'));
  it('rate above 100', () => expect(percentError('100.01', 'Rate')).toBe('Rate cannot be more than 100.00.'));
  it('rate 100 and 0 are fine', () => { expect(percentError('100')).toBeNull(); expect(percentError('0')).toBeNull(); });
  it('installments 1..600, whole only', () => {
    expect(wholeError('0', 'installments', 'Installments')).toMatch(/cannot be less than 1/);
    expect(wholeError('601', 'installments', 'Installments')).toMatch(/cannot be more than 600/);
    expect(wholeError('60', 'installments', 'Installments')).toBeNull();
    expect(wholeError('6.5', 'installments', 'Installments')).toMatch(/whole number/);
  });
  it('not a number', () => expect(validateNumberText('abc', { label: 'Age' })).toBe('Age must be a number.'));
});

describe('dates', () => {
  it('business bounds: 1950 .. today + 31 days', () => {
    const b = businessDateBounds(new Date(2026, 11, 4));
    expect(b.min).toBe('1950-01-01');
    expect(b.max).toBe('2027-01-04');
  });
  it('rejects 31 February', () => {
    expect(isRealDate('2026-02-31')).toBe(false);
    expect(isRealDate('2028-02-29')).toBe(true);
    expect(isRealDate('2026-13-01')).toBe(false);
  });
  it('validateDate', () => {
    const b = businessDateBounds(new Date(2026, 11, 4));
    expect(validateDate('1949-12-31', 'Date', b)).toBe('Date cannot be before 01-01-1950.');
    expect(validateDate('2027-02-01', 'Date', b)).toBe('Date cannot be after 04-01-2027.');
    expect(validateDate('2026-12-04', 'Date', b)).toBeNull();
    expect(validateDate('', 'Date', { required: true })).toBe('Date is required.');
    expect(validateDate('2026-02-30', 'Date')).toMatch(/not a real date/);
  });
  it('report range: From must not be after To', () => {
    expect(validateDateRange('2026-05-02', '2026-05-01')).toBe('From date cannot be after To date.');
    expect(validateDateRange('2026-05-01', '2026-05-01')).toBeNull();
    expect(validateDateRange('', '2026-05-01')).toBe('From date is required.');
    expect(validateDateRange('2026-05-01', '')).toBe('To date is required.');
  });
  it('month filter', () => {
    expect(validateMonthYear('', 2026)).toBe('Month is required.');
    expect(validateMonthYear(13, 2026)).toBe('Month is required.');
    expect(validateMonthYear(5, 1900)).toMatch(/Year must be between 1950/);
    expect(validateMonthYear(5, 2026)).toBeNull();
  });
});

describe('text', () => {
  it('clampText cuts a paste to the column size', () => expect(clampText('x'.repeat(150), TEXT_LIMITS.narration)).toHaveLength(100));
  it('formatIndian', () => expect(formatIndian(1234567.5)).toBe('12,34,567.50'));
});
