import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

const post = vi.fn(); const get = vi.fn();
vi.mock('../../../src/services/api', () => ({ apiService: { post: (...a: unknown[]) => post(...a), get: (...a: unknown[]) => get(...a) } }));
vi.mock('react-i18next', async (orig) => ({ ...(await orig<typeof import('react-i18next')>()), useTranslation: () => ({ t: (s: string) => s }) }));

import { KovaImportBlock } from '../../../src/service/Utility/KovaAI/components/KovaImportBlock';
import { checkImportFolder, startModelImport } from '../../../src/service/Utility/KovaAI/lib/kovaApi';

const okScan = { ok: true, folder: 'E:\\models', model: 'qwen2.5:3b', files: 3, totalBytes: 2 * 1024 ** 3, problems: [] };
const running = { state: 'running', percent: 40, completedBytes: 800 * 1024 ** 2, totalBytes: 2 * 1024 ** 3, message: 'Copying the model…', error: null, startedBy: 'ann', startedAt: null, finishedAt: null };

describe('offline model import (ES-1187 phase 4)', () => {
  beforeEach(() => { post.mockReset(); get.mockReset(); });

  it('api calls go to the import endpoints and report errors instead of throwing', async () => {
    post.mockResolvedValueOnce(okScan);
    expect((await checkImportFolder('E:\\models')).scan?.files).toBe(3);
    expect(post).toHaveBeenLastCalledWith('/ai-chat/kova/setup/import/check', { folder: 'E:\\models' });
    post.mockRejectedValueOnce({ response: { data: { message: 'That folder was not found on this server.' } } });
    expect((await startModelImport('Z:\\')).error).toMatch(/not found/);
  });

  it('administrator checks a folder, sees what was found, imports, and the card re-checks when done', async () => {
    const onDone = vi.fn();
    post.mockResolvedValueOnce(okScan).mockResolvedValueOnce(running);
    get.mockResolvedValue({ ...running, state: 'done', percent: 100 });
    render(<KovaImportBlock onDone={onDone} />);
    fireEvent.click(screen.getByRole('button', { name: /No internet on the server/ }));
    fireEvent.change(screen.getByLabelText('Folder on the server'), { target: { value: 'E:\\models' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check folder' }));
    await screen.findByText(/Found qwen2.5:3b: 3 files, 2(\.0)? GB/);
    fireEvent.click(screen.getByRole('button', { name: 'Import now' }));
    expect((await screen.findByRole('progressbar')).getAttribute('aria-valuenow')).toBe('40');
    await waitFor(() => expect(onDone).toHaveBeenCalled(), { timeout: 4000 });
  });

  it('a folder with problems shows each reason and offers no import button', async () => {
    post.mockResolvedValueOnce({ ...okScan, ok: false, files: 0, problems: ['A model file is missing: sha256-abc…'] });
    render(<KovaImportBlock onDone={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /No internet on the server/ }));
    fireEvent.change(screen.getByLabelText('Folder on the server'), { target: { value: 'E:\\x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check folder' }));
    await screen.findByText(/A model file is missing/);
    expect(screen.queryByRole('button', { name: 'Import now' })).toBeNull();
  });
});
