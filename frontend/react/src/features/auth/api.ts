import axios from 'axios'

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:8000/api',
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
  withCredentials: false,
})

// Request interceptor
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('auth_token')
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

// Response interceptor for 401 handling
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const { response } = error
    if (response?.status === 401 || (response?.status === 403 && response?.data?.error?.code === 'UNAUTHENTICATED')) {
      // Clear auth state
      localStorage.removeItem('auth_token')
      localStorage.removeItem('auth_user')
      delete api.defaults.headers.common['Authorization']

      // Redirect to login if not already on auth pages
      const publicPaths = ['/login', '/register', '/verify-email', '/reset-password', '/forgot-password']
      const isPublicPath = publicPaths.some(path => window.location.pathname.startsWith(path))

      if (!isPublicPath) {
        window.location.href = `/login?redirect=${encodeURIComponent(window.location.pathname)}`
      }
    }
    return Promise.reject(error)
  }
)

export default api