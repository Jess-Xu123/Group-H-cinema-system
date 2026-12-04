import { Link, useLocation } from "react-router-dom";
import { useState, useRef, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import { useCinemaLocation } from "../context/CinemaLocationContext";
import { logoutUser } from "../api/authApi";
import "../css/Navbar.css";
import { Button } from "./Buttons";
import { ChevronDownIcon, MapPinIcon } from "./Icons";

const CITIES = ["Oulu", "Tampere"];

export default function Navbar() {
  const { pathname } = useLocation();
  const { user, setUser, isLoading } = useAuth();
  const { currentLocation, setCurrentLocation } = useCinemaLocation();

  const [isLocationOpen, setIsLocationOpen] = useState(false);
  const locationRef = useRef(null);

  const userDestination =
    user?.role === "admin" || user?.role === "staff"
      ? "/admin"
      : "/account/profile";

  useEffect(() => {
    function handleClickOutside(event) {
      if (locationRef.current && !locationRef.current.contains(event.target)) {
        setIsLocationOpen(false);
      }
    }

    function handleEscape(event) {
      if (event.key === "Escape") {
        setIsLocationOpen(false);
      }
    }

    document.addEventListener("pointerdown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);

    return () => {
      document.removeEventListener("pointerdown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, []);

  async function handleLogout() {
    try {
      await logoutUser();
      setUser(null);
    } catch (error) {
      console.error("Logout failed:", error);
    }
  }

  return (
    <nav className="rio-navbar">
      <div className="rio-container rio-navbar-content">
        <Link className="rio-logo" to="/" aria-label="RIO Cinema home">
          <img
            className="rio-logo-image"
            src="/assets/rio-marquee-logo.png"
            alt=""
          />
        </Link>

        <div className="rio-nav-links" aria-label="Main navigation">
          <Link
            to="/"
            className={pathname === "/" ? "active" : ""}
            aria-current={pathname === "/" ? "page" : undefined}
          >
            Home
          </Link>
          <Link
            to="/movies"
            className={pathname === "/movies" ? "active" : ""}
            aria-current={pathname === "/movies" ? "page" : undefined}
          >
            Movies
          </Link>
          <Link
            to="/showtimes"
            className={pathname === "/showtimes" ? "active" : ""}
            aria-current={pathname === "/showtimes" ? "page" : undefined}
          >
            Showtimes
          </Link>
          <Link
            to="/private-screenings"
            className={pathname === "/private-screenings" ? "active" : ""}
            aria-current={
              pathname === "/private-screenings" ? "page" : undefined
            }
          >
            Private Screenings
          </Link>
        </div>

        <div className="rio-nav-actions">
          <div className="location-picker" ref={locationRef}>
            <button
              type="button"
              className="location-picker-trigger"
              aria-label="Cinema location"
              aria-haspopup="listbox"
              aria-expanded={isLocationOpen}
              aria-controls="cinema-location-options"
              onClick={() => setIsLocationOpen((open) => !open)}
            >
              <MapPinIcon />
              <span>{currentLocation}</span>
              <span
                className={`location-chevron ${isLocationOpen ? "rotate" : ""}`}
              >
                <ChevronDownIcon />
              </span>
            </button>

            {isLocationOpen && (
              <div
                id="cinema-location-options"
                className="location-dropdown-menu"
                role="listbox"
                aria-label="Choose cinema location"
              >
                {CITIES.map((city) => {
                  const isActive = currentLocation === city;
                  return (
                    <button
                      key={city}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`location-dropdown-item ${
                        isActive ? "active" : ""
                      }`}
                      onClick={() => {
                        setCurrentLocation(city);
                        setIsLocationOpen(false);
                      }}
                    >
                      <span>{city}</span>
                      {isActive && <span className="location-dot" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!isLoading && (
            <>
              <span className="location-divider" aria-hidden="true" />
              {!user ? (
                <>
                  <Button variant="login" to="/login">
                    Login
                  </Button>
                  <Button variant="register" to="/register">
                    Sign Up
                  </Button>
                </>
              ) : (
                <>
                  <Link to={userDestination} className="navbar-user">
                    Hi, {user.full_name}
                  </Link>
                  <Button variant="login" icon={false} onClick={handleLogout}>
                    Logout
                  </Button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </nav>
  );
}
