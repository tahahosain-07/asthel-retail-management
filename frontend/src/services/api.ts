import axios from 'axios'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  timeout: 15000,
})

export function errorText(error: unknown) {
  if (!axios.isAxiosError(error)) return 'Something went wrong.'
  const payload = error.response?.data?.error
  if (payload?.fields?.length) {
    return payload.fields.map((item: { field: string; message: string }) =>
      `${item.field.replace(/^body\./, '').replaceAll('_', ' ')}: ${item.message}`).join(' ')
  }
  if (payload?.message) return payload.message
  if (error.code === 'ECONNABORTED') return 'The request timed out. Check the API and Oracle connection before retrying.'
  if (!error.response || [502, 504].includes(error.response.status)) {
    return 'The API could not be reached. Check that FastAPI is running on port 8000.'
  }
  return `The request could not be completed (HTTP ${error.response.status}).`
}
