import { BrowserRouter, Routes, Route } from "react-router-dom";

import { AuthProvider } from "../context/AuthContext";
import ProtectedRoute from "../components/ProtectedRoute";
import HomePage from "../pages/HomePage";
import LoginPage from "../pages/LoginPage";
import RegisterPage from "../pages/RegisterPage";
import CustomerDashboard from "../pages/CustomerDashboard";
import MechanicDashboard from "../pages/MechanicDashboard";
import AdminDashboard from "../pages/AdminDashboard";
import RequestPage from "../pages/RequestPage";
import SuccessPage from "../pages/SuccessPage";
import ForgotPasswordPage from "../pages/ForgotPassword";
import MechanicApplicationPage from "../pages/MechanicApplicationPage";
import NearbyServicesPage from "../pages/NearbyServicesPages";
import NotFoundPage from "../pages/NotFoundPage";

function AppRoutes() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/nearby" element={<NearbyServicesPage />} />
          <Route path="/success" element={<SuccessPage />} />

          <Route
            path="/request"
            element={
              <ProtectedRoute allowedRoles={["customer"]}>
                <RequestPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/become-mechanic"
            element={
              <ProtectedRoute allowedRoles={["customer"]}>
                <MechanicApplicationPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/customer"
            element={
              <ProtectedRoute allowedRoles={["customer"]}>
                <CustomerDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/mechanic"
            element={
              <ProtectedRoute allowedRoles={["mechanic"]}>
                <MechanicDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={["admin"]}>
                <AdminDashboard />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default AppRoutes;