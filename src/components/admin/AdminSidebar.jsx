import { NavLink } from "react-router-dom";
import {
  LayoutGrid,
  Film,
  Calendar,
  Armchair,
  Ticket,
  Users,
  Lock,
  Settings,
} from "lucide-react";

function AdminSidebar({ userRole }) {
  const menuItems = [
    { label: "Dashboard", path: "/admin", icon: <LayoutGrid size={16} /> },
    {
      label: "Rooms & Halls",
      path: "/admin/halls",
      icon: <Armchair size={16} />,
    },
    {
      label: "Bookings",
      path: "/admin/bookings",
      icon: <Ticket size={16} />,
    },
    {
      label: "Private Screenings",
      path: "/admin/private-screenings",
      icon: <Lock size={16} />,
    },
    { label: "Movies", path: "/admin/movies", icon: <Film size={16} /> },
    {
      label: "Showtimes",
      path: "/admin/showtimes",
      icon: <Calendar size={16} />,
    },

    {
      label: "Settings",
      path: "/admin/settings",
      icon: <Settings size={16} />,
    },
  ];

  // Only Owner (admin) can manage users
  if (userRole === "admin") {
    menuItems.splice(7, 0, {
      label: "Users",
      path: "/admin/users",
      icon: <Users size={16} />,
    });
  }

  return (
    <aside className="admin-sidebar">
      <div className="admin-sidebar-header">
        <span className="admin-sidebar-eyebrow">ADMIN SYSTEM</span>
        <span className="admin-sidebar-role">
          {userRole === "admin"
            ? "Owner · All locations"
            : "Staff · Operations"}
        </span>
      </div>

      <nav className="admin-sidebar-nav">
        {menuItems.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === "/admin"}
            className={({ isActive }) =>
              `admin-sidebar-link ${isActive ? "active" : ""}`
            }
          >
            {item.icon}
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}

export default AdminSidebar;
