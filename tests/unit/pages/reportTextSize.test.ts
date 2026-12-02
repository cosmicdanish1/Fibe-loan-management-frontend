import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  REPORT_TEXT_SIZES, REPORT_TEXT_SIZE_KEY, DEFAULT_REPORT_TEXT_SIZE,
  getReportTextSize, setReportTextSize, reportTextScale, isReportTextSizeId, startReportTextSizeSync,
} from '../../../src/components/reports/views/reportTextSize';

const scaleVar = () => document.documentElement.style.getPropertyValue('--report-text-scale');

describe('report text size', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.style.removeProperty('--report-text-scale');
  });

  it('offers Normal at exactly 100% and sizes in increasing order', () => {
    expect(reportTextScale('normal')).toBe(1);
    const scales = REPORT_TEXT_SIZES.map((s) => s.scale);
    expect([...scales].sort((a, b) => a - b)).toEqual(scales);
    expect(scales[0]).toBeLessThan(1);
    expect(scales[scales.length - 1]).toBeGreaterThan(1.5);
  });

  it('defaults to Normal when nothing is saved or the saved value is not valid', () => {
    expect(getReportTextSize()).toBe(DEFAULT_REPORT_TEXT_SIZE);
    localStorage.setItem(REPORT_TEXT_SIZE_KEY, 'gigantic');
    expect(getReportTextSize()).toBe('normal');
    expect(isReportTextSizeId('gigantic')).toBe(false);
  });

  it('saves the choice and puts the scale on the document', () => {
    setReportTextSize('large');
    expect(localStorage.getItem(REPORT_TEXT_SIZE_KEY)).toBe('large');
    expect(getReportTextSize()).toBe('large');
    expect(scaleVar()).toBe('1.2');
  });

  it('applies the saved size when a window starts', () => {
    localStorage.setItem(REPORT_TEXT_SIZE_KEY, 'small');
    const stop = startReportTextSizeSync();
    expect(scaleVar()).toBe('0.9');
    stop();
  });

  it('survives a browser without storage', () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    expect(getReportTextSize()).toBe('normal');
    spy.mockRestore();
  });
});
