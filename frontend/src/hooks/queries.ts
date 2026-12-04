import { useQuery } from '@tanstack/react-query'
import { api } from '../services/api'

export function useApi<T>(path: string, enabled = true) {
  return useQuery({
    queryKey: [path], enabled,
    queryFn: async ({ signal }) => (await api.get<T>(path, { signal })).data,
  })
}
