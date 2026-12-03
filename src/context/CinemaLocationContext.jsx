import { createContext, useContext, useState } from "react";

const CinemaLocationContext = createContext(null);

export function CinemaLocationProvider({ children }) {
  const [currentLocation, setCurrentLocation] = useState("Oulu");

  return (
    <CinemaLocationContext.Provider
      value={{ currentLocation, setCurrentLocation }}
    >
      {children}
    </CinemaLocationContext.Provider>
  );
}

export function useCinemaLocation() {
  const context = useContext(CinemaLocationContext);
  if (!context) {
    throw new Error(
      "useCinemaLocation must be used within a CinemaLocationProvider.",
    );
  }
  return context;
}
