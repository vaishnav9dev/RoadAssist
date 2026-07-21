import { BrowserRouter, Routes, Route } from "react-router-dom";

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

function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/request" element={<RequestPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/customer" element={<CustomerDashboard />} />
        <Route path="/mechanic" element={<MechanicDashboard />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/success" element={<SuccessPage />}/>
        <Route path="/forgot-password" element={<ForgotPasswordPage />}/>
        <Route path="/become-mechanic"element={<MechanicApplicationPage />  }/>

        
      </Routes>
    </BrowserRouter>
  );
}

export default AppRoutes;