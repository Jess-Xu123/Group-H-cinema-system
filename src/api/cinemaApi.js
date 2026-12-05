const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:3000";

async function getJson(endpoint, signal) {
  let response;

  try {
    response = await fetch(`${API_BASE_URL}${endpoint}`, { signal });
  } catch (error) {
    if (error.name === "AbortError") {
      throw error;
    }

    throw new Error("Unable to connect to the cinema server.", {
      cause: error,
    });
  }

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(
      result?.error || `Cinema server request failed (${response.status}).`,
    );
  }

  return result;
}

export function getMovies(signal) {
  return getJson("/api/movies", signal);
}

export function getShowtimes({ city, date } = {}, signal) {
  const params = new URLSearchParams();
  if (city) params.set("city", city);
  if (date) params.set("date", date);

  const query = params.toString();
  return getJson(`/api/showtimes${query ? `?${query}` : ""}`, signal);
}

export function getShowtimeSeats(showtimeId, signal) {
  return getJson(`/api/showtimes/${showtimeId}/seats`, signal);
}

export async function joinShowtimeWaitlist(showtimeId, customerEmail) {
  const response = await fetch(`${API_BASE_URL}/api/showtimes/${showtimeId}/waitlist`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customer_email: customerEmail }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || data.error || "Failed to join waitlist.");
  }
  return data;
}

export async function fetchAdminWaitlist() {
  const response = await fetch(`${API_BASE_URL}/api/bookings/admin/waitlist`, {
    credentials: "include",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Failed to load waiting list.");
  return data;
}

export async function notifyAdminWaitlistEntry(waitlistId) {
  const response = await fetch(`${API_BASE_URL}/api/bookings/admin/waitlist/${waitlistId}/notify`, {
    method: "POST",
    credentials: "include",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Failed to notify recipient.");
  return data;
}

export async function assignAdminWaitlistSeat(waitlistId) {
  const response = await fetch(`${API_BASE_URL}/api/bookings/admin/waitlist/${waitlistId}/assign`, {
    method: "POST",
    credentials: "include",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Failed to assign seat.");
  return data;
}

export async function removeAdminWaitlistEntry(waitlistId) {
  const response = await fetch(`${API_BASE_URL}/api/bookings/admin/waitlist/${waitlistId}`, {
    method: "DELETE",
    credentials: "include",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Failed to remove waitlist entry.");
  return data;
}

export function getEffectiveBasePriceCents(basePrice, isPremiere = false) {
  if (basePrice === null || basePrice === undefined || basePrice === "") {
    return null;
  }
  const rawCents = Math.round(Number(basePrice) * 100);
  if (!Number.isFinite(rawCents)) return null;
  return isPremiere ? Math.round(rawCents * 1.15) : rawCents;
}

export function formatEffectivePrice(basePrice, isPremiere = false) {
  const cents = getEffectiveBasePriceCents(basePrice, isPremiere);
  if (cents === null) return null;
  return (cents / 100).toFixed(2);
}