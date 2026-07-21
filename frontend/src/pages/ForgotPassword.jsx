import { useState } from "react";

function ForgotPasswordPage() {
  const [email, setEmail] = useState("");

  const handleSubmit = () => {
    alert(
      "Password reset link sent to email"
    );
  };

  return (
    <div className="login-page">

      <div className="login-card">

        <h2>Forgot Password</h2>

        <input
          type="email"
          placeholder="Enter Email"
          value={email}
          onChange={(e) =>
            setEmail(e.target.value)
          }
        />

        <button onClick={handleSubmit}>
          Send Reset Link
        </button>

      </div>

    </div>
  );
}

export default ForgotPasswordPage;