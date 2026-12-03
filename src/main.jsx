import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider } from "./context/AuthContext";
import { CinemaLocationProvider } from "./context/CinemaLocationContext";
import "bootstrap/dist/css/bootstrap.min.css";
import "./index.css";
import App from "./App.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AuthProvider>
      <CinemaLocationProvider>
        <App />
      </CinemaLocationProvider>
    </AuthProvider>
  </StrictMode>,
);
