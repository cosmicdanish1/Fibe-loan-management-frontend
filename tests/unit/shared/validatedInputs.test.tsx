import React, { useState } from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AmountInput, PercentInput, WholeNumberInput, LimitedText } from '../../../src/components/shared/kit/ValidatedInputs';

// ES-469 / ES-475: each shared input keeps bad characters out and tells the user why, next to the box.

function Host({ kind, initial = '', ...rest }: { kind: 'amount' | 'percent' | 'whole' | 'text'; initial?: string } & Record<string, unknown>) {
  const [v, setV] = useState(initial);
  const common = { id: 'f', value: v, onChange: setV, ...rest } as any;
  return kind === 'amount' ? <AmountInput label="Amount" {...common} />
    : kind === 'percent' ? <PercentInput label="Rate" {...common} />
    : kind === 'whole' ? <WholeNumberInput label="Installments" kind="installments" {...common} />
    : <LimitedText limit="narration" label="Narration" {...common} />;
}
const box = () => document.getElementById('f') as HTMLInputElement;
const type = (value: string) => fireEvent.change(box(), { target: { value } });

describe('AmountInput', () => {
  it('pasting letters keeps only the digits', () => {
    render(<Host kind="amount" />);
    type('abc12x3');
    expect(box().value).toBe('123');
  });
  it('pasting a negative drops the minus sign', () => {
    render(<Host kind="amount" />);
    type('-50');
    expect(box().value).toBe('50');
  });
  it('3 decimals are cut to 2', () => {
    render(<Host kind="amount" />);
    type('10.987');
    expect(box().value).toBe('10.98');
  });
  it('over the maximum shows the sentence and a red border at once', () => {
    render(<Host kind="amount" />);
    type('1000000000');
    expect(screen.getByRole('alert').textContent).toBe('Amount cannot be more than 99,99,99,999.99.');
    expect(box().className).toContain('is-invalid');
    expect(box().getAttribute('aria-invalid')).toBe('true');
  });
  it('a valid amount has no message', () => {
    render(<Host kind="amount" />);
    type('250000.50');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(box().className).not.toContain('is-invalid');
  });
  it('a backend sentence for the field is shown instead of ours', () => {
    render(<Host kind="amount" initial="100" error="Loan amount is above the member's limit." />);
    expect(screen.getByRole('alert').textContent).toBe("Loan amount is above the member's limit.");
  });
  it('required shows its sentence after leaving the empty box', () => {
    render(<Host kind="amount" required />);
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(box());
    expect(screen.getByRole('alert').textContent).toBe('Amount is required.');
  });
  it('positive refuses 0', () => {
    render(<Host kind="amount" positive />);
    type('0');
    fireEvent.blur(box());
    expect(screen.getByRole('alert').textContent).toBe('Amount must be more than 0.');
  });
  it('read-only shows no message', () => {
    render(<Host kind="amount" initial="999999999999" readOnly />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('PercentInput', () => {
  it('105 is above 100', () => {
    render(<Host kind="percent" />);
    type('105');
    expect(screen.getByRole('alert').textContent).toBe('Rate cannot be more than 100.00.');
  });
  it('12.5 is fine', () => {
    render(<Host kind="percent" />);
    type('12.5');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('WholeNumberInput', () => {
  it('a decimal point cannot be typed', () => {
    render(<Host kind="whole" />);
    type('6.5');
    expect(box().value).toBe('65');
  });
  it('601 installments is over the maximum', () => {
    render(<Host kind="whole" />);
    type('601');
    expect(screen.getByRole('alert').textContent).toBe('Installments cannot be more than 600.');
  });
  it('0 installments is under the minimum', () => {
    render(<Host kind="whole" />);
    type('0');
    expect(screen.getByRole('alert').textContent).toBe('Installments cannot be less than 1.');
  });
});

describe('LimitedText', () => {
  it('has the column size as maxLength and cuts a long paste', () => {
    render(<Host kind="text" />);
    expect(box().maxLength).toBe(100);
    type('y'.repeat(140));
    expect(box().value).toHaveLength(100);
  });
  it('shows a counter on a long field', () => {
    render(<Host kind="text" initial="hello" />);
    expect(screen.getByText('5/100')).toBeTruthy();
  });
  it('no counter on a short column', () => {
    render(<LimitedText id="g" limit="formNo" value="abc" onChange={() => undefined} />);
    expect(screen.queryByText('3/10')).toBeNull();
    expect((document.getElementById('g') as HTMLInputElement).maxLength).toBe(10);
  });
});
