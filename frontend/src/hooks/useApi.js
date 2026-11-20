import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, getPage } from '../lib/api';

/** GET helper: key is an array used for caching/invalidation. */
export const useGet = (key, url, params, options = {}) =>
  useQuery({ queryKey: [...key, params ?? null], queryFn: () => get(url, params), ...options });

/** Same, but for paginated endpoints (returns { items, meta }). */
export const useGetPage = (key, url, params, options = {}) =>
  useQuery({ queryKey: [...key, params ?? null], queryFn: () => getPage(url, params), ...options });

/** Mutation that invalidates the given query keys on success. */
export function useMutate(mutationFn, { invalidate = [], onSuccess, onError } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: (...args) => {
      invalidate.forEach((queryKey) => queryClient.invalidateQueries({ queryKey }));
      onSuccess?.(...args);
    },
    onError,
  });
}
