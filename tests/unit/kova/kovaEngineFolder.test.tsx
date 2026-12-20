import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

const post = vi.fn();
vi.mock('../../../src/services/api', () => ({ apiService: { post: (...a: unknown[]) => post(...a), get: vi.fn() } }));
vi.mock('react-i18next', async (orig) => ({ ...(await orig<typeof import('react-i18next')>()), useTranslation: () => ({ t: (s: string) => s }) }));

import { KovaEngineFolderBlock } from '../../../src/service/Utility/KovaAI/components/KovaEngineFolderBlock';
import { checkEngineFolder, startEngineInstall } from '../../../src/service/Utility/KovaAI/lib/kovaApi';

describe('offline engine install (ES-1208)', () => {
  beforeEach(() => post.mockReset());

  it('the api sends the folder only when one is given', async () => {
    post.mockResolvedValue({ state: 'running' });
    await startEngineInstall();
    expect(post).toHaveBeenLastCalledWith('/ai-chat/kova/setup/engine', {});
    await startEngineInstall('E:\\');
    expect(post).toHaveBeenLastCalledWith('/ai-chat/kova/setup/engine', { folder: 'E:\\' });
    post.mockResolvedValueOnce({ ok: false, size: 0, problem: 'x' });
    expect((await checkEngineFolder('E:\\')).problem).toBe('x');
    expect(post).toHaveBeenLastCalledWith('/ai-chat/kova/setup/engine/check', { folder: 'E:\\' });
  });

  it('check the folder, then install from it; a bad folder shows why and offers no install', async () => {
    const onInstall = vi.fn();
    post.mockResolvedValueOnce({ ok: false, size: 0, problem: 'ollama-windows-amd64.zip is not in that folder.' });
    render(<KovaEngineFolderBlock onInstall={onInstall} />);
    fireEvent.click(screen.getByRole('button', { name: /No internet on the server/ }));
    fireEvent.change(screen.getByLabelText('Folder with the engine zip'), { target: { value: 'E:\\' } });
    fireEvent.click(screen.getByRole('button', { name: 'Check folder' }));
    await screen.findByText(/is not in that folder/);
    expect(screen.queryByRole('button', { name: /Install from this folder/ })).toBeNull();
    post.mockResolvedValueOnce({ ok: true, size: 1784363396, problem: null });
    fireEvent.click(screen.getByRole('button', { name: 'Check folder' }));
    fireEvent.click(await screen.findByRole('button', { name: /Install from this folder/ }));
    expect(onInstall).toHaveBeenCalledWith('E:\\');
  });
});
