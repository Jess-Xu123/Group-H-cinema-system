import { Link, useNavigate } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { logoutUser } from "../../api/authApi";

function AdminNavbar({ userRole }) {
  const { setUser } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    try {
      await logoutUser();
      setUser(null);
      navigate("/login");
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  return (
    <header className="admin-navbar">
      <div className="admin-navbar-title">
        <Link to="/" className="auth-brand">
          <img
            className="rio-logo-image"
            src="/assets/rio-marquee-logo.png"
            alt=""
          />
        </Link>
      </div>

      <div className="admin-navbar-actions">
        <Link to="/" className="admin-view-website">
          <span>View movie site</span>
          <ArrowUpRight size={14} />
        </Link>

        <span className="admin-navbar-divider" aria-hidden="true" />

        <span className="admin-role-label">
          {userRole === "admin" ? "Owner" : "Staff"}
        </span>

        <button
          type="button"
          className="admin-logout-button"
          onClick={handleLogout}
        >
          <span>Logout</span>
        </button>
      </div>
    </header>
  );
}

export default AdminNavbar;
