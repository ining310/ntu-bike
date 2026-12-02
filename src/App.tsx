import { Navigate, Route, Routes } from 'react-router-dom'
import { AdminShell, RequireAdmin, RequireUser, StackShell, TabShell } from './components/Shells'
import LoginPage from './pages/LoginPage'
import RegisterPage from './pages/RegisterPage'
import MapPage from './pages/MapPage'
import SlotDetailPage from './pages/SlotDetailPage'
import RentalPage from './pages/RentalPage'
import ReturnPage from './pages/ReturnPage'
import ReviewsPage from './pages/ReviewsPage'
import MyBikesPage from './pages/MyBikesPage'
import BikeFormPage from './pages/BikeFormPage'
import BikeManagePage from './pages/BikeManagePage'
import SlotFormPage from './pages/SlotFormPage'
import RecordsPage from './pages/RecordsPage'
import AccountPage from './pages/AccountPage'
import LeaderboardPage from './pages/LeaderboardPage'
import ReportsPage from './pages/ReportsPage'
import ReportFormPage from './pages/ReportFormPage'
import AdminReportsPage from './pages/admin/AdminReportsPage'
import AdminUsersPage from './pages/admin/AdminUsersPage'
import AdminLandmarksPage from './pages/admin/AdminLandmarksPage'
import AdminSchedulesPage from './pages/admin/AdminSchedulesPage'

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      {/* 公開（唯讀）：訪客可瀏覽地圖、車輛詳情、評價、榮譽榜 */}
      <Route element={<TabShell />}>
        <Route index element={<MapPage />} />
        <Route element={<RequireUser />}>
          <Route path="bikes" element={<MyBikesPage />} />
          <Route path="records" element={<RecordsPage />} />
          <Route path="account" element={<AccountPage />} />
        </Route>
      </Route>
      <Route element={<StackShell />}>
        <Route path="slot/:slotId" element={<SlotDetailPage />} />
        <Route path="users/:userId/reviews" element={<ReviewsPage />} />
        <Route path="leaderboard" element={<LeaderboardPage />} />
        {/* 需登入（寫入／個人資料） */}
        <Route element={<RequireUser />}>
          <Route path="rental/:rentalId" element={<RentalPage />} />
          <Route path="rental/:rentalId/return" element={<ReturnPage />} />
          <Route path="bikes/new" element={<BikeFormPage />} />
          <Route path="bikes/:bikeId" element={<BikeManagePage />} />
          <Route path="bikes/:bikeId/open" element={<SlotFormPage />} />
          <Route path="slots/:slotId/edit" element={<SlotFormPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="reports/new" element={<ReportFormPage />} />
        </Route>
      </Route>

      <Route element={<RequireAdmin />}>
        <Route path="admin" element={<AdminShell />}>
          <Route index element={<AdminReportsPage />} />
          <Route path="users" element={<AdminUsersPage />} />
          <Route path="landmarks" element={<AdminLandmarksPage />} />
          <Route path="schedules" element={<AdminSchedulesPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
