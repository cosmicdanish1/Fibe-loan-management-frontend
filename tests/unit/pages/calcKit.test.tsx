import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { DataTable, Explainer, Facts, Field, Group, Hero, More, Notice, NumberBox, Reveal, Seg, SplitBar, Status, Steps, TabSeg, Waiting } from '../../../src/components/calc/CalcKit';

const clean = (kind: 'int' | 'decimal', v: string) => (kind === 'int' ? v.replace(/[^0-9]/g, '') : v.replace(/[^0-9.]/g, ''));

describe('Calculator kit: the eye', () => {
  it('a field hides its explanation until the eye is pressed, and hides it again', () => {
    render(<Field id="f" label="Slot" explain="The day of the month decides the slot."><input id="f" /></Field>);
    expect(screen.queryByText(/decides the slot/)).toBeNull();
    const eye = screen.getByRole('button', { name: /Show explanation of Slot/ });
    expect(eye).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(eye);
    expect(screen.getByText(/decides the slot/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hide explanation of Slot/ })).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Hide explanation of Slot/ }));
    expect(screen.queryByText(/decides the slot/)).toBeNull();
  });

  it('a field without an explanation has no eye', () => {
    render(<Field id="f" label="Amount"><input id="f" /></Field>);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('an explainer is a label with an eye and nothing to type', () => {
    render(<Explainer label="Grace period">Still inside its grace period.</Explainer>);
    expect(screen.queryByText(/Still inside/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Show explanation of Grace period/ }));
    expect(screen.getByText(/Still inside/)).toBeInTheDocument();
  });

  it('a revealed block is closed by default, opens on the eye, and can start open', () => {
    const { unmount } = render(<Reveal title="How this is worked out" meta="3"><Steps steps={['one', 'two']} /></Reveal>);
    expect(screen.queryByText('one')).toBeNull();
    expect(screen.getByText('3')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /How this is worked out/ }));
    expect(screen.getByText('one')).toBeInTheDocument();
    unmount();
    render(<Reveal title="Open" defaultOpen><p>shown</p></Reveal>);
    expect(screen.getByText('shown')).toBeInTheDocument();
  });

  it('optional inputs stay behind their button until asked for', () => {
    render(<More title="More options"><input aria-label="Carried" /></More>);
    expect(screen.queryByLabelText('Carried')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /More options/ }));
    expect(screen.getByLabelText('Carried')).toBeInTheDocument();
  });
});

describe('Calculator kit: inputs', () => {
  it('a number box keeps only what the caller allows while typing and shows its unit marks', () => {
    const onChange = vi.fn();
    render(<NumberBox id="a" label="Rate per year" value="12" onChange={onChange} suffix="%" prefix="₹" clean={clean} />);
    fireEvent.change(screen.getByLabelText('Rate per year'), { target: { value: '1a2.5x' } });
    expect(onChange).toHaveBeenCalledWith('12.5');
    expect(screen.getByText('%')).toBeInTheDocument();
    expect(screen.getByText('₹')).toBeInTheDocument();
  });

  it('a disabled number box cannot be typed in', () => {
    render(<NumberBox id="a" label="Rate" value="12" onChange={() => undefined} disabled clean={clean} />);
    expect(screen.getByLabelText('Rate')).toBeDisabled();
  });

  it('a segmented choice marks the chosen one and reports a change', () => {
    const onChange = vi.fn();
    render(<Seg label="Slot" value="1" onChange={onChange} options={[{ value: '1', label: 'Slot 1' }, { value: '2', label: 'Slot 2' }]} />);
    expect(screen.getByRole('radio', { name: 'Slot 1' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Slot 2' })).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(screen.getByRole('radio', { name: 'Slot 2' }));
    expect(onChange).toHaveBeenCalledWith('2');
  });

  it('tabs report the chosen one and mark it selected', () => {
    const onChange = vi.fn();
    render(<TabSeg label="View" value="a" onChange={onChange} options={[{ value: 'a', label: 'Schedule' }, { value: 'b', label: 'Compare' }]} />);
    expect(screen.getByRole('tab', { name: 'Schedule' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Compare' }));
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('a group shows its title only when it has one', () => {
    const { rerender } = render(<Group title="Dates"><span>x</span></Group>);
    expect(screen.getByText('Dates')).toBeInTheDocument();
    rerender(<Group><span>x</span></Group>);
    expect(screen.queryByRole('heading')).toBeNull();
  });
});

describe('Calculator kit: results', () => {
  it('the hero shows the label, the one figure and the line under it', () => {
    render(<Hero label="Monthly EMI" value="₹9,113.00" sub="₹7,500.00 principal + ₹1,613.00 interest" />);
    expect(screen.getByText('Monthly EMI')).toBeInTheDocument();
    expect(screen.getByText('₹9,113.00')).toBeInTheDocument();
    expect(screen.getByText(/principal/)).toBeInTheDocument();
  });

  it('facts list every label with its figure', () => {
    render(<Facts items={[{ label: 'Total payable', value: '₹3,64,520.00', sub: '40 × ₹9,113.00' }, { label: 'Total interest', value: '₹64,520.00' }]} />);
    expect(screen.getByText('Total payable')).toBeInTheDocument();
    expect(screen.getByText('₹64,520.00')).toBeInTheDocument();
    expect(screen.getByText('40 × ₹9,113.00')).toBeInTheDocument();
  });

  it('the split bar sizes its two parts from the figures and survives a zero total', () => {
    const { container, rerender } = render(<SplitBar ariaLabel="Principal versus interest" a={{ label: 'Principal', value: 75, text: '75' }} b={{ label: 'Interest', value: 25, text: '25' }} />);
    expect((container.querySelector('.cx-bar-a') as HTMLElement).style.width).toBe('75%');
    expect((container.querySelector('.cx-bar-b') as HTMLElement).style.width).toBe('25%');
    rerender(<SplitBar ariaLabel="x" a={{ label: 'A', value: 0, text: '0' }} b={{ label: 'B', value: 0, text: '0' }} />);
    expect((container.querySelector('.cx-bar-a') as HTMLElement).style.width).toBe('0%');
  });

  it('a table keeps its figures right aligned, can end with a total row, and labels its region', () => {
    render(<DataTable label="Schedule" rows={[{ n: 1, amt: '₹10.00' }, { n: 2, amt: '₹20.00' }]}
      cols={[{ key: 'n', label: '#' }, { key: 'amt', label: 'Amount', num: true }]} foot={['Total', '₹30.00']} />);
    expect(screen.getByRole('region', { name: 'Schedule' })).toBeInTheDocument();
    expect(screen.getByText('₹30.00').className).toContain('is-num');
    expect(screen.getByText('Amount').className).toContain('is-num');
  });

  it('a notice says what is wrong in the right role', () => {
    const { rerender } = render(<Notice>Amount is above the limit.</Notice>);
    expect(screen.getByRole('status')).toHaveTextContent('above the limit');
    rerender(<Notice tone="error">Refused.</Notice>);
    expect(screen.getByRole('alert')).toHaveTextContent('Refused.');
  });

  it('the status line shows the spinner while working and the refusal with its field problems', () => {
    const { rerender } = render(<Status loading error={null} />);
    expect(screen.getByRole('status')).toHaveTextContent('Calculating');
    rerender(<Status loading={false} error="The calculation failed." fieldErrors={[{ message: 'Rate must be a number.' }]} />);
    expect(screen.getByRole('alert')).toHaveTextContent('The calculation failed.');
    expect(screen.getByText('Rate must be a number.')).toBeInTheDocument();
  });

  it('the waiting state shows its text', () => {
    render(<Waiting icon={<span />} text="Enter the amount, rate and months to see the EMI." />);
    expect(screen.getByText(/Enter the amount/)).toBeInTheDocument();
  });
});
