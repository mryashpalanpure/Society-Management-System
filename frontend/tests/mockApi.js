import { vi } from 'vitest';

/** Mock factory for src/lib/api. Kept free of app imports to avoid a circular import inside vi.mock. */
export const mockApiModule = async () => {
  const actual = await vi.importActual('../src/lib/api');
  return {
    ...actual,
    get: vi.fn(),
    getPage: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
    fetchBlob: vi.fn(),
    downloadFile: vi.fn(),
  };
};
