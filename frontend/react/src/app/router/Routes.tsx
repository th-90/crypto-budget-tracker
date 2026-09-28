import { Routes as RouterRoutes, Route, Navigate } from 'react-router-dom'
import { useAuth } from '../../features/auth/AuthContext'
import { Layout } from '../layout/Layout'
import { LoginPage } from '../../features/auth/pages/LoginPage'
import { RegisterPage } from '../../features/auth/pages/RegisterPage'
import { DashboardPage } from '../../features/portfolio/pages/DashboardPage'
import { WalletsPage } from '../../features/wallet/pages/WalletsPage'
import { BudgetPage } from '../../features/budget/pages/BudgetPage'
import { AlertsPage } from '../../features/alerts/pages/AlertsPage'
import { SettingsPage } from '../../features/settings/pages/SettingsPage'

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent" />
      </div>
    )
  }

  return isAuthenticated ? <>{children}</> : <Navigate to="/login" replace />
}

function PublicRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-primary-500 border-t-transparent" />
      </div>
    )
  }

  return isAuthenticated ? <Navigate to="/" replace /> : <>{children}</>
}

export function Routes() {
  return (
    <RouterRoutes>
      <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />
      <Route path="/register" element={<PublicRoute><RegisterPage /></PublicRoute>} />
      <Route path="/verify-email" element={<PublicRoute><div>Verify Email</div></PublicRoute>} />
      <Route path="/forgot-password" element={<PublicRoute><div>Forgot Password</div></PublicRoute>} />
      <Route path="/reset-password" element={<PublicRoute><div>Reset Password</div></PublicRoute>} />

      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/wallets" element={<WalletsPage />} />
        <Route path="/budget" element={<BudgetPage />} />
        <Route path="/alerts" element={<AlertsPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </RouterRoutes>
  )
}